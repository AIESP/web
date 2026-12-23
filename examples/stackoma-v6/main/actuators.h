// SPDX-License-Identifier: MIT
#ifndef STACKOMA_ACTUATORS_H
#define STACKOMA_ACTUATORS_H

#include "protocol.h"

typedef struct {
    int64_t sampled_us;
    int16_t speed_crpm, current_ma;
    bool fault;
} stackoma_wheel_t;

typedef struct {
    stackoma_wheel_t wheels[STACKOMA_WHEELS];
    int16_t accel[3], gyro[3];
    uint8_t next_wheel, pose, target_mode;
    int16_t target_speed, target_yaw;
    bool bus_ready, wheel_bus[2], pwm_ready, pwm_ack, imu_ready, imu_valid, enabled;
} stackoma_actuators_t;

void stackoma_actuators_open(stackoma_actuators_t *parts);
void stackoma_actuators_sample(stackoma_actuators_t *parts, int64_t now_us);
void stackoma_actuators_measure(const stackoma_actuators_t *parts, int64_t now_us, stackoma_status_t *status);
bool stackoma_actuators_ready(const stackoma_actuators_t *parts, int64_t now_us);
bool stackoma_actuators_arm(stackoma_actuators_t *parts);
bool stackoma_actuators_apply(stackoma_actuators_t *parts, const stackoma_drive_t *drive);
uint8_t stackoma_actuators_stop(stackoma_actuators_t *parts, uint8_t posture);

#endif
