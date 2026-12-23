// SPDX-License-Identifier: MIT
#ifndef STACKOMA_PROTOCOL_H
#define STACKOMA_PROTOCOL_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

enum {
    STACKOMA_INTENT_BYTES = 28,
    STACKOMA_STATUS_BYTES = 56,
    STACKOMA_WHEELS = 4,
    STACKOMA_MAX_LEASE_MS = 250,
    STACKOMA_MAX_SPEED_MM_S = 150,
    STACKOMA_ARC_MM_S = 140,
    STACKOMA_MAX_YAW_MRAD_S = 600,
    STACKOMA_ARM = 1,
    STACKOMA_STOP = 2,
    STACKOMA_PARK_POSE = 2,
    STACKOMA_CLIMB_MODE = 1,
    STACKOMA_IMU_VALID = 1,
    STACKOMA_PWM_ACK = 2,
};

typedef enum {
    STACKOMA_DISARMED,
    STACKOMA_ARMED_IDLE,
    STACKOMA_DRIVING,
    STACKOMA_LOCKED,
} stackoma_state_t;

typedef enum {
    STACKOMA_REASON_BOOT,
    STACKOMA_REASON_STOP,
    STACKOMA_REASON_TIMEOUT,
    STACKOMA_REASON_SESSION,
    STACKOMA_REASON_PERIPHERAL,
    STACKOMA_REASON_HARDWARE_LOCK,
} stackoma_reason_t;

typedef enum {
    STACKOMA_REJECTED,
    STACKOMA_SETPOINT,
    STACKOMA_ARMED,
    STACKOMA_STOPPED,
} stackoma_result_t;

typedef struct {
    uint32_t session, sequence, challenge;
    uint16_t lease_ms;
    int16_t vx_mm_s, vy_mm_s, yaw_mrad_s;
    uint8_t flags, wheel_mode, posture;
} stackoma_intent_t;

typedef struct {
    uint32_t session, sequence, challenge, sample_us;
    int16_t speed_crpm[STACKOMA_WHEELS], current_ma[STACKOMA_WHEELS];
    int16_t accel[3], gyro[3];
    uint8_t state, wheel_valid, wheel_fault, sensor_flags, reason, posture;
} stackoma_status_t;

typedef struct {
    uint32_t session, sequence, challenge;
    int64_t deadline_us;
    int16_t vx_mm_s, yaw_mrad_s;
    uint8_t state, reason, posture, wheel_mode;
} stackoma_drive_t;

uint8_t stackoma_crc8(const uint8_t *bytes, size_t length);
void stackoma_encode_intent(const stackoma_intent_t *value, uint8_t bytes[STACKOMA_INTENT_BYTES]);
bool stackoma_decode_intent(const uint8_t *bytes, size_t length, stackoma_intent_t *value);
void stackoma_encode_status(const stackoma_status_t *value, uint8_t bytes[STACKOMA_STATUS_BYTES]);
bool stackoma_decode_status(const uint8_t *bytes, size_t length, stackoma_status_t *value);
bool stackoma_is_armed(const stackoma_drive_t *drive);
void stackoma_lock(stackoma_drive_t *drive, stackoma_reason_t reason, uint32_t challenge);
bool stackoma_expire(stackoma_drive_t *drive, int64_t now_us, uint32_t new_challenge);
stackoma_result_t stackoma_accept(stackoma_drive_t *drive, const stackoma_intent_t *intent,
                                 int64_t now_us, bool peripherals_ready, uint32_t new_challenge);

#endif
