// SPDX-License-Identifier: MIT
#include "protocol.h"
#include <assert.h>
#include <stdio.h>

static stackoma_intent_t intent(uint32_t sequence, uint32_t challenge, uint8_t flags) {
    return (stackoma_intent_t){
        .session = 7, .sequence = sequence, .challenge = challenge, .flags = flags, .lease_ms = 250,
    };
}

static void wire_formats(void) {
    const uint8_t motor_status_request[] = { 0x40, 0, 0 };
    assert(stackoma_crc8(motor_status_request, sizeof(motor_status_request)) == 0x31);
    stackoma_intent_t value = intent(0x12345678, 0xabcdef, 0), decoded;
    value.vx_mm_s = -100;
    uint8_t data[STACKOMA_INTENT_BYTES];
    stackoma_encode_intent(&value, data);
    assert(data[0] == 1 && data[1] == 1 && data[8] == 0x78 && data[11] == 0x12);
    assert(data[18] == 0x9c && data[19] == 0xff);
    assert(stackoma_decode_intent(data, sizeof(data), &decoded));
    assert(decoded.sequence == value.sequence && decoded.vx_mm_s == -100 && decoded.lease_ms == 250);
    assert(!stackoma_decode_intent(data, sizeof(data) - 1, &decoded));
    data[18] ^= 1;
    assert(!stackoma_decode_intent(data, sizeof(data), &decoded));

    const stackoma_status_t sample = {
        .state = STACKOMA_DRIVING, .session = 7, .sequence = 3, .challenge = 42, .sample_us = UINT32_MAX,
        .speed_crpm = { 1749, -1749, 0, INT16_MIN }, .current_ma = { 20, -10, 19, 0 },
        .accel = { 1, 2, 16384 }, .gyro = { -3, 0, 17 }, .wheel_valid = 0x0f, .wheel_fault = 0x08,
        .sensor_flags = STACKOMA_IMU_VALID | STACKOMA_PWM_ACK,
    };
    uint8_t status_bytes[STACKOMA_STATUS_BYTES];
    stackoma_status_t status;
    stackoma_encode_status(&sample, status_bytes);
    assert(stackoma_decode_status(status_bytes, sizeof(status_bytes), &status));
    assert(status.sample_us == UINT32_MAX && status.speed_crpm[3] == INT16_MIN && status.current_ma[1] == -10);
    assert(status.accel[2] == 16384 && status.gyro[0] == -3 && status.wheel_valid == 0x0f && status.wheel_fault == 8);
    status_bytes[54] = 1;
    status_bytes[55] = stackoma_crc8(status_bytes, sizeof(status_bytes) - 1);
    assert(!stackoma_decode_status(status_bytes, sizeof(status_bytes), &status));
}

static void drive_lifecycle(void) {
    stackoma_drive_t drive = { 0 };
    stackoma_lock(&drive, STACKOMA_REASON_BOOT, 42);
    assert(!stackoma_is_armed(&drive) && drive.challenge == 42);
    stackoma_intent_t request = intent(1, 42, STACKOMA_ARM);
    request.vx_mm_s = 100;
    assert(stackoma_accept(&drive, &request, 100, true, 44) == STACKOMA_REJECTED);
    request.vx_mm_s = 0;
    assert(stackoma_accept(&drive, &request, 100, false, 44) == STACKOMA_REJECTED);
    assert(stackoma_accept(&drive, &request, 100, true, 44) == STACKOMA_ARMED);
    assert(drive.state == STACKOMA_ARMED_IDLE);

    request = intent(2, 42, 0);
    request.vx_mm_s = 100;
    request.vy_mm_s = 1;
    assert(stackoma_accept(&drive, &request, 1000, true, 44) == STACKOMA_REJECTED);
    request.vy_mm_s = 0;
    request.yaw_mrad_s = 255;
    assert(stackoma_accept(&drive, &request, 1000, true, 44) == STACKOMA_REJECTED);
    request.vx_mm_s = STACKOMA_ARC_MM_S;
    request.yaw_mrad_s = STACKOMA_MAX_YAW_MRAD_S + 1;
    assert(stackoma_accept(&drive, &request, 1000, true, 44) == STACKOMA_REJECTED);
    request.yaw_mrad_s = -255;
    stackoma_drive_t turning = drive;
#ifdef CONFIG_STACKOMA_SIMULATOR
    assert(stackoma_accept(&turning, &request, 1000, true, 44) == STACKOMA_SETPOINT);
    assert(turning.yaw_mrad_s == -255 && turning.state == STACKOMA_DRIVING);
    assert(stackoma_expire(&turning, 251000, 44) && turning.yaw_mrad_s == 0);
#else
    assert(stackoma_accept(&turning, &request, 1000, true, 44) == STACKOMA_REJECTED);
#endif
    request.vx_mm_s = 100;
    request.yaw_mrad_s = 0;
    assert(stackoma_accept(&drive, &request, 1000, true, 44) == STACKOMA_SETPOINT);
    assert(drive.state == STACKOMA_DRIVING && drive.vx_mm_s == 100);
    assert(stackoma_accept(&drive, &request, 4000, true, 44) == STACKOMA_REJECTED);
    assert(drive.deadline_us == 251000 && !stackoma_expire(&drive, 250999, 44));
    assert(stackoma_expire(&drive, 251000, 44));
    assert(drive.state == STACKOMA_LOCKED && drive.reason == STACKOMA_REASON_TIMEOUT && drive.vx_mm_s == 0);
    request.sequence = 3;
    assert(stackoma_accept(&drive, &request, 251001, true, 45) == STACKOMA_REJECTED);
    request.challenge = 44;
    assert(stackoma_accept(&drive, &request, 251001, true, 45) == STACKOMA_REJECTED);

    request = intent(4, 44, STACKOMA_ARM);
    assert(stackoma_accept(&drive, &request, 251002, true, 45) == STACKOMA_ARMED);
    request = intent(5, 44, STACKOMA_STOP);
    assert(stackoma_accept(&drive, &request, 251003, false, 45) == STACKOMA_STOPPED);
    assert(drive.state == STACKOMA_DISARMED && drive.reason == STACKOMA_REASON_STOP && drive.challenge == 45);

    request = intent(6, 45, STACKOMA_ARM);
    assert(stackoma_accept(&drive, &request, 251004, true, 46) == STACKOMA_ARMED);
    request.session++;
    request.sequence = 1;
    assert(stackoma_accept(&drive, &request, 251005, true, 46) == STACKOMA_STOPPED);
    assert(drive.state == STACKOMA_LOCKED && drive.reason == STACKOMA_REASON_SESSION && drive.challenge == 46);
    request.challenge = 46;
    assert(stackoma_accept(&drive, &request, 251006, true, 47) == STACKOMA_ARMED);
    request.flags = 0;
    request.sequence++;
    assert(stackoma_accept(&drive, &request, 251007, false, 47) == STACKOMA_STOPPED);
    assert(drive.reason == STACKOMA_REASON_PERIPHERAL);
}

static void hill_start(void) {
    stackoma_drive_t drive = { 0 };
    stackoma_lock(&drive, STACKOMA_REASON_BOOT, 42);
    stackoma_intent_t park = intent(1, 42, STACKOMA_STOP);
    park.posture = STACKOMA_PARK_POSE;
    // An older receiver treats PARK as STOP. A hardware build stays neutral.
    assert(stackoma_accept(&drive, &park, 0, true, 43) == STACKOMA_STOPPED);
    assert(drive.state == STACKOMA_DISARMED && !drive.deadline_us && drive.challenge == 43);
    assert(stackoma_accept(&drive, &park, 1, true, 44) == STACKOMA_REJECTED);
#ifdef CONFIG_STACKOMA_SIMULATOR
    assert(drive.posture == STACKOMA_PARK_POSE);
#else
    assert(drive.posture == 0);
#endif
    stackoma_intent_t arm = intent(2, 43, STACKOMA_ARM);
    arm.posture = STACKOMA_PARK_POSE;
    assert(stackoma_accept(&drive, &arm, 2, true, 44) == STACKOMA_REJECTED);
    arm.posture = 0;
    arm.wheel_mode = STACKOMA_CLIMB_MODE;
    assert(stackoma_accept(&drive, &arm, 2, true, 44) == STACKOMA_REJECTED);
    arm.wheel_mode = 0;
    assert(stackoma_accept(&drive, &arm, 2, true, 44) == STACKOMA_ARMED);
    stackoma_intent_t climb = intent(3, 43, 0);
    climb.wheel_mode = STACKOMA_CLIMB_MODE;
    climb.vx_mm_s = 100;
    assert(stackoma_accept(&drive, &climb, 3, true, 44) == STACKOMA_REJECTED);
    climb.vx_mm_s = STACKOMA_ARC_MM_S;
    climb.posture = 1;
    assert(stackoma_accept(&drive, &climb, 3, true, 44) == STACKOMA_REJECTED);
    climb.posture = 0;
    climb.yaw_mrad_s = STACKOMA_MAX_YAW_MRAD_S + 1;
    assert(stackoma_accept(&drive, &climb, 3, true, 44) == STACKOMA_REJECTED);
    climb.yaw_mrad_s = 0;
    climb.wheel_mode = 2;
    assert(stackoma_accept(&drive, &climb, 3, true, 44) == STACKOMA_REJECTED);
    climb.wheel_mode = STACKOMA_CLIMB_MODE;
    uint8_t bytes[STACKOMA_INTENT_BYTES];
    stackoma_intent_t decoded;
    stackoma_encode_intent(&climb, bytes);
    assert(stackoma_decode_intent(bytes, sizeof(bytes), &decoded));
    assert(decoded.wheel_mode == STACKOMA_CLIMB_MODE);
#ifdef CONFIG_STACKOMA_SIMULATOR
    assert(drive.posture == STACKOMA_PARK_POSE);
    assert(stackoma_accept(&drive, &decoded, 3, true, 44) == STACKOMA_SETPOINT);
    assert(drive.state == STACKOMA_DRIVING && drive.wheel_mode == STACKOMA_CLIMB_MODE && !drive.posture);
    decoded.sequence++;
    decoded.yaw_mrad_s = -STACKOMA_MAX_YAW_MRAD_S;
    assert(stackoma_accept(&drive, &decoded, 4, true, 44) == STACKOMA_SETPOINT);
    stackoma_drive_t lost = drive;
    assert(stackoma_expire(&lost, 250004, 44) && !lost.wheel_mode && !lost.vx_mm_s && !lost.posture);
    park.sequence = 5;
    park.challenge = 43;
    assert(stackoma_accept(&drive, &park, 5, true, 44) == STACKOMA_STOPPED);
    assert(!stackoma_is_armed(&drive) && !drive.wheel_mode && drive.posture == STACKOMA_PARK_POSE);
    stackoma_intent_t stop = intent(6, 44, STACKOMA_STOP);
    assert(stackoma_accept(&drive, &stop, 6, false, 45) == STACKOMA_STOPPED);
    assert(!drive.posture && drive.state == STACKOMA_DISARMED);
#else
    assert(stackoma_accept(&drive, &decoded, 3, true, 44) == STACKOMA_REJECTED);
#endif
}

int main(void) {
    wire_formats();
    drive_lifecycle();
    hill_start();
    puts("Stackoma wire layout, CRC and guarded drive lifecycle passed");
    return 0;
}
