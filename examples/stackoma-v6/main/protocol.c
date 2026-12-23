// SPDX-License-Identifier: MIT
#include "protocol.h"
#ifdef ESP_PLATFORM
#include "stackoma-profile.h"
#endif
#include <string.h>

enum { WIRE_VERSION = 1, DRIVE_INTENT = 1, CHASSIS_STATUS = 2 };

uint8_t stackoma_crc8(const uint8_t *bytes, size_t length) {
    uint8_t crc = 0;
    for (size_t index = 0; index < length; ++index) {
        crc ^= bytes[index];
        for (unsigned bit = 0; bit < 8; ++bit) crc = (crc >> 1) ^ ((crc & 1) ? 0x8c : 0);
    }
    return crc;
}

static void u16le(uint8_t *bytes, uint16_t value) {
    bytes[0] = value;
    bytes[1] = value >> 8;
}

static void u32le(uint8_t *bytes, uint32_t value) {
    u16le(bytes, value);
    u16le(bytes + 2, value >> 16);
}

static uint16_t read_u16(const uint8_t *bytes) {
    return bytes[0] | ((uint16_t)bytes[1] << 8);
}

static int16_t read_i16(const uint8_t *bytes) {
    const uint16_t value = read_u16(bytes);
    return value < 0x8000 ? value : (int32_t)value - 65536;
}

static uint32_t read_u32(const uint8_t *bytes) {
    return read_u16(bytes) | ((uint32_t)read_u16(bytes + 2) << 16);
}

static void header(uint8_t *bytes, uint8_t type, uint8_t flags, uint8_t mode,
                   uint32_t session, uint32_t sequence, uint32_t challenge) {
    bytes[0] = WIRE_VERSION;
    bytes[1] = type;
    bytes[2] = flags;
    bytes[3] = mode;
    u32le(bytes + 4, session);
    u32le(bytes + 8, sequence);
    u32le(bytes + 12, challenge);
}

static bool valid(const uint8_t *bytes, size_t length, uint8_t type) {
    return bytes[0] == WIRE_VERSION && bytes[1] == type &&
           stackoma_crc8(bytes, length - 1) == bytes[length - 1];
}

void stackoma_encode_intent(const stackoma_intent_t *value, uint8_t bytes[STACKOMA_INTENT_BYTES]) {
    header(bytes, DRIVE_INTENT, value->flags, value->wheel_mode, value->session,
           value->sequence, value->challenge);
    u16le(bytes + 16, value->lease_ms);
    u16le(bytes + 18, value->vx_mm_s);
    u16le(bytes + 20, value->vy_mm_s);
    u16le(bytes + 22, value->yaw_mrad_s);
    bytes[24] = value->posture;
    bytes[25] = DRIVE_INTENT;
    bytes[26] = 0;
    bytes[27] = stackoma_crc8(bytes, 27);
}

bool stackoma_decode_intent(const uint8_t *bytes, size_t length, stackoma_intent_t *value) {
    if (length != STACKOMA_INTENT_BYTES || !valid(bytes, length, DRIVE_INTENT) ||
        bytes[25] != DRIVE_INTENT || bytes[26] != 0) return false;
    *value = (stackoma_intent_t){
        .flags = bytes[2], .wheel_mode = bytes[3], .session = read_u32(bytes + 4),
        .sequence = read_u32(bytes + 8), .challenge = read_u32(bytes + 12),
        .lease_ms = read_u16(bytes + 16), .vx_mm_s = read_i16(bytes + 18),
        .vy_mm_s = read_i16(bytes + 20), .yaw_mrad_s = read_i16(bytes + 22),
        .posture = bytes[24],
    };
    return true;
}

void stackoma_encode_status(const stackoma_status_t *value, uint8_t bytes[STACKOMA_STATUS_BYTES]) {
    header(bytes, CHASSIS_STATUS, 0, value->state, value->session, value->sequence, value->challenge);
    u32le(bytes + 16, value->sample_us);
    for (size_t wheel = 0; wheel < STACKOMA_WHEELS; ++wheel) {
        u16le(bytes + 20 + wheel * 2, value->speed_crpm[wheel]);
        u16le(bytes + 28 + wheel * 2, value->current_ma[wheel]);
    }
    for (size_t axis = 0; axis < 3; ++axis) {
        u16le(bytes + 36 + axis * 2, value->accel[axis]);
        u16le(bytes + 42 + axis * 2, value->gyro[axis]);
    }
    bytes[48] = value->wheel_valid;
    bytes[49] = value->wheel_fault;
    bytes[50] = value->sensor_flags;
    bytes[51] = value->reason;
    bytes[52] = value->posture;
    bytes[53] = CHASSIS_STATUS;
    bytes[54] = 0;
    bytes[55] = stackoma_crc8(bytes, 55);
}

bool stackoma_decode_status(const uint8_t *bytes, size_t length, stackoma_status_t *value) {
    if (length != STACKOMA_STATUS_BYTES || !valid(bytes, length, CHASSIS_STATUS) ||
        bytes[2] != 0 || bytes[3] > STACKOMA_LOCKED || bytes[53] != CHASSIS_STATUS || bytes[54] != 0) return false;
    *value = (stackoma_status_t){
        .state = bytes[3], .session = read_u32(bytes + 4), .sequence = read_u32(bytes + 8),
        .challenge = read_u32(bytes + 12), .sample_us = read_u32(bytes + 16),
        .wheel_valid = bytes[48], .wheel_fault = bytes[49], .sensor_flags = bytes[50],
        .reason = bytes[51], .posture = bytes[52],
    };
    for (size_t wheel = 0; wheel < STACKOMA_WHEELS; ++wheel) {
        value->speed_crpm[wheel] = read_i16(bytes + 20 + wheel * 2);
        value->current_ma[wheel] = read_i16(bytes + 28 + wheel * 2);
    }
    for (size_t axis = 0; axis < 3; ++axis) {
        value->accel[axis] = read_i16(bytes + 36 + axis * 2);
        value->gyro[axis] = read_i16(bytes + 42 + axis * 2);
    }
    return true;
}

bool stackoma_is_armed(const stackoma_drive_t *drive) {
    return drive->state == STACKOMA_ARMED_IDLE || drive->state == STACKOMA_DRIVING;
}

void stackoma_lock(stackoma_drive_t *drive, stackoma_reason_t reason, uint32_t challenge) {
    if (!challenge || challenge == drive->challenge) {
        challenge = drive->challenge == UINT32_MAX ? 1 : drive->challenge + 1;
    }
    drive->challenge = challenge;
    drive->state = reason == STACKOMA_REASON_BOOT || reason == STACKOMA_REASON_STOP ? STACKOMA_DISARMED : STACKOMA_LOCKED;
    drive->reason = reason;
    drive->deadline_us = 0;
    drive->vx_mm_s = 0;
    drive->yaw_mrad_s = 0;
    drive->posture = 0;
    drive->wheel_mode = 0;
}

bool stackoma_expire(stackoma_drive_t *drive, int64_t now_us, uint32_t new_challenge) {
    if (!stackoma_is_armed(drive) || now_us < drive->deadline_us) return false;
    stackoma_lock(drive, STACKOMA_REASON_TIMEOUT, new_challenge);
    return true;
}

stackoma_result_t stackoma_accept(stackoma_drive_t *drive, const stackoma_intent_t *intent,
                                 int64_t now_us, bool peripherals_ready, uint32_t new_challenge) {
    if (stackoma_expire(drive, now_us, new_challenge)) return STACKOMA_STOPPED;
    if (!intent->session || !intent->sequence || intent->challenge != drive->challenge ||
        (intent->session == drive->session && intent->sequence <= drive->sequence)) return STACKOMA_REJECTED;

    if (intent->flags == STACKOMA_STOP) {
        drive->session = intent->session;
        drive->sequence = intent->sequence;
        stackoma_lock(drive, STACKOMA_REASON_STOP, new_challenge);
#ifdef CONFIG_STACKOMA_SIMULATOR
        // A STOP always cuts drive. Only a zero-motion PARK requests X steering.
        if (intent->posture == STACKOMA_PARK_POSE && !intent->wheel_mode &&
            !intent->vx_mm_s && !intent->vy_mm_s && !intent->yaw_mrad_s) drive->posture = STACKOMA_PARK_POSE;
#endif
        return STACKOMA_STOPPED;
    }
    if (intent->flags > STACKOMA_ARM || intent->posture > 1 ||
        intent->vx_mm_s > STACKOMA_MAX_SPEED_MM_S || intent->vx_mm_s < -STACKOMA_MAX_SPEED_MM_S ||
        intent->vy_mm_s || intent->lease_ms < 50 ||
        intent->lease_ms > STACKOMA_MAX_LEASE_MS) return STACKOMA_REJECTED;
    if (intent->yaw_mrad_s || intent->wheel_mode) {
#ifdef CONFIG_STACKOMA_SIMULATOR
        // Higher current is available only for a forward, neutral-pose climb.
        if (intent->wheel_mode && (intent->wheel_mode != STACKOMA_CLIMB_MODE || intent->posture)) return STACKOMA_REJECTED;
        if (intent->flags || intent->vx_mm_s != STACKOMA_ARC_MM_S ||
            intent->yaw_mrad_s > STACKOMA_MAX_YAW_MRAD_S ||
            intent->yaw_mrad_s < -STACKOMA_MAX_YAW_MRAD_S) return STACKOMA_REJECTED;
#else
        return STACKOMA_REJECTED;
#endif
    }

    const bool armed = stackoma_is_armed(drive);
    if (armed && intent->session != drive->session) {
        stackoma_lock(drive, STACKOMA_REASON_SESSION, new_challenge);
        return STACKOMA_STOPPED;
    }
    if (!peripherals_ready) {
        if (!armed) return STACKOMA_REJECTED;
        stackoma_lock(drive, STACKOMA_REASON_PERIPHERAL, new_challenge);
        return STACKOMA_STOPPED;
    }
    if (intent->flags == STACKOMA_ARM) {
        if (armed || intent->posture || intent->vx_mm_s) return STACKOMA_REJECTED;
    } else if (!armed) {
        return STACKOMA_REJECTED;
    }

    drive->session = intent->session;
    drive->sequence = intent->sequence;
    drive->deadline_us = now_us + (int64_t)intent->lease_ms * 1000;
    drive->state = intent->vx_mm_s ? STACKOMA_DRIVING : STACKOMA_ARMED_IDLE;
    drive->reason = STACKOMA_REASON_BOOT;
    drive->vx_mm_s = intent->vx_mm_s;
    drive->yaw_mrad_s = intent->yaw_mrad_s;
    drive->wheel_mode = intent->wheel_mode;
    // Hold the parked steering through the arm handshake until the first motion.
    if (drive->posture != STACKOMA_PARK_POSE || intent->vx_mm_s) drive->posture = intent->posture;
    return intent->flags == STACKOMA_ARM ? STACKOMA_ARMED : STACKOMA_SETPOINT;
}
