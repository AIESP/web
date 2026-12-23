// SPDX-License-Identifier: MIT
#include "actuators.h"
#include <limits.h>
#include <math.h>
#include "driver/i2c.h"
#include "driver/uart.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "stackoma-profile.h"

enum {
    SERVO2 = 0x42, IMU6886 = 0x68, PRESCALE_50_HZ = 121,
    ROLLER_ENABLE = 0x00, ROLLER_MODE = 0x01, ROLLER_SPEED = 0x20, ROLLER_READ = 0x40,
    ROLLER_WRITE_BYTES = 15, ROLLER_STATUS_BYTES = 18, ROLLER_MAX_CURRENT_CMA = 20000,
    ALL_WHEELS = 0x0f, WHEEL_FRESH_US = 150000,
};

// Wheel IDs 1–4 are right front, left front, left rear and right rear.
static const uart_port_t wheel_uart[STACKOMA_WHEELS] = { UART_NUM_2, UART_NUM_1, UART_NUM_1, UART_NUM_2 };

// Keep a simulated chassis supported while it waits for a fresh arm request.
#ifdef CONFIG_STACKOMA_SIMULATOR
static const bool hold_disarmed_pose = true;
#else
static const bool hold_disarmed_pose = false;
#endif

static TickType_t wait_ticks(unsigned ms) {
    // The Workbench build can use coarser ticks than the standalone profile.
    return (ms * configTICK_RATE_HZ + 999) / 1000;
}

static bool register_write(uint8_t address, uint8_t reg, uint8_t value) {
    const uint8_t bytes[] = { reg, value };
    return i2c_master_write_to_device(I2C_NUM_0, address, bytes, sizeof(bytes), wait_ticks(5)) == ESP_OK;
}

static bool register_read(uint8_t address, uint8_t reg, uint8_t *bytes, size_t length) {
    return i2c_master_write_read_device(I2C_NUM_0, address, &reg, 1, bytes, length, wait_ticks(5)) == ESP_OK;
}

static bool open_i2c(void) {
    const i2c_config_t bus = {
        .mode = I2C_MODE_MASTER, .sda_io_num = 21, .scl_io_num = 22,
        .sda_pullup_en = GPIO_PULLUP_ENABLE, .scl_pullup_en = GPIO_PULLUP_ENABLE,
        .master.clk_speed = 100000,
    };
    return i2c_param_config(I2C_NUM_0, &bus) == ESP_OK &&
           i2c_driver_install(I2C_NUM_0, I2C_MODE_MASTER, 0, 0, 0) == ESP_OK;
}

static bool open_uart(uart_port_t port, int tx, int rx) {
    const uart_config_t serial = {
        .baud_rate = 115200, .data_bits = UART_DATA_8_BITS, .parity = UART_PARITY_DISABLE,
        .stop_bits = UART_STOP_BITS_1, .flow_ctrl = UART_HW_FLOWCTRL_DISABLE, .source_clk = UART_SCLK_DEFAULT,
    };
    return uart_param_config(port, &serial) == ESP_OK &&
           uart_set_pin(port, tx, rx, UART_PIN_NO_CHANGE, UART_PIN_NO_CHANGE) == ESP_OK &&
           uart_driver_install(port, 256, 0, 0, NULL, 0) == ESP_OK;
}

static bool pwm_init(void) {
    if (!register_write(SERVO2, 0x00, 0x30) || !register_write(SERVO2, 0xfe, PRESCALE_50_HZ) ||
        !register_write(SERVO2, 0x01, 0x04) || !register_write(SERVO2, 0x00, 0x20)) return false;
    vTaskDelay(wait_ticks(1));
    return register_write(SERVO2, 0x00, 0xa0);
}

static bool pwm_pose(bool on, uint8_t pose, const int16_t *steering_us) {
#ifdef CONFIG_STACKOMA_SIMULATOR
    // About ±35 degrees in RF, LF, LR, RR order. Keep the arms neutral.
    static const int16_t park_us[STACKOMA_WHEELS] = { 1889, 1111, 1889, 1111 };
    if (pose == STACKOMA_PARK_POSE) {
        steering_us = park_us;
        pose = 0;
    }
#endif
    const int16_t pulse[14] = {
        1500, 1500, 1500, 1500, 1500, 1500, 1500, 1500,
        pose ? 1680 : 1500, pose ? 1320 : 1500, 1500, 1500, pose ? 1580 : 1500, pose ? 1420 : 1500,
    };
    for (unsigned first = 0; first < 16; first += 4) {
        uint8_t data[17] = { 0x06 + first * 4 };
        for (unsigned lane = 0; lane < 4; ++lane) {
            const unsigned channel = first + lane;
            uint8_t *value = data + 1 + lane * 4;
            if (!on || channel >= 14) {
                value[3] = 0x10;
            } else {
                const int16_t width = steering_us && channel >= 4 && channel < 8 ? steering_us[channel - 4] : pulse[channel];
                const unsigned count = (width * 25 + 61) / (PRESCALE_50_HZ + 1);
                value[2] = count;
                value[3] = count >> 8;
            }
        }
        if (i2c_master_write_to_device(I2C_NUM_0, SERVO2, data, sizeof(data), wait_ticks(5)) != ESP_OK) return false;
    }
    return true;
}

static bool imu_init(void) {
    uint8_t who;
    return register_read(IMU6886, 0x75, &who, 1) && who == 0x19 &&
           register_write(IMU6886, 0x6b, 0x01) && register_write(IMU6886, 0x1c, 0x00) &&
           register_write(IMU6886, 0x1b, 0x00);
}

static int16_t from_big_endian(const uint8_t *value) {
    const uint16_t raw = ((uint16_t)value[0] << 8) | value[1];
    return raw < 0x8000 ? raw : (int32_t)raw - 65536;
}

static bool imu_sample(stackoma_actuators_t *parts) {
    uint8_t bytes[14];
    if (!register_read(IMU6886, 0x3b, bytes, sizeof(bytes))) return false;
    for (unsigned axis = 0; axis < 3; ++axis) {
        parts->accel[axis] = from_big_endian(bytes + axis * 2);
        parts->gyro[axis] = from_big_endian(bytes + 8 + axis * 2);
    }
    return true;
}

static void little_endian(uint8_t *bytes, uint32_t value) {
    for (unsigned index = 0; index < 4; ++index) bytes[index] = value >> (index * 8);
}

static int32_t signed_le(const uint8_t *bytes) {
    uint32_t value = 0;
    for (unsigned index = 0; index < 4; ++index) value |= (uint32_t)bytes[index] << (index * 8);
    return value <= INT32_MAX ? (int32_t)value : INT32_MIN + (int32_t)(value & INT32_MAX);
}

static bool roller_exchange(const stackoma_actuators_t *parts, unsigned wheel, uint8_t *send,
                            size_t send_length, uint8_t *reply, size_t reply_length) {
    const uart_port_t port = wheel_uart[wheel];
    if (!parts->wheel_bus[port - UART_NUM_1]) return false;
    send[1] = wheel + 1;
    send[send_length - 1] = stackoma_crc8(send, send_length - 1);
    uart_flush_input(port);
    if (uart_write_bytes(port, send, send_length) != (int)send_length) return false;

    uint8_t response[2 + ROLLER_STATUS_BYTES];
    const int length = uart_read_bytes(port, response, reply_length + 2, wait_ticks(4));
    if (length != (int)reply_length + 2 || response[0] != 0xaa || response[1] != 0x55 ||
        response[2] != send[0] + 0x10 || response[3] != send[1]) return false;
    if (stackoma_crc8(response + 2, reply_length - 1) != response[reply_length + 1]) return false;
    for (size_t index = 0; index < reply_length; ++index) reply[index] = response[index + 2];
    return true;
}

static bool roller_set(const stackoma_actuators_t *parts, unsigned wheel, uint8_t command,
                       int32_t first, int32_t second) {
    uint8_t send[ROLLER_WRITE_BYTES] = { command }, reply[ROLLER_WRITE_BYTES];
    little_endian(send + 2, first);
    little_endian(send + 6, second);
    return roller_exchange(parts, wheel, send, sizeof(send), reply, sizeof(reply)) &&
           signed_le(reply + 2) == first && signed_le(reply + 6) == second;
}

static bool roller_speed(const stackoma_actuators_t *parts, unsigned wheel, int16_t crpm) {
    return roller_set(parts, wheel, ROLLER_SPEED, crpm, ROLLER_MAX_CURRENT_CMA);
}

static void roller_read(stackoma_actuators_t *parts, unsigned wheel, int64_t now_us) {
    uint8_t send[4] = { ROLLER_READ }, reply[ROLLER_STATUS_BYTES];
    if (!roller_exchange(parts, wheel, send, sizeof(send), reply, sizeof(reply))) return;
    const int32_t speed = signed_le(reply + 2), current = signed_le(reply + 10) / 100;
    const bool in_range = speed >= INT16_MIN && speed <= INT16_MAX && current >= INT16_MIN && current <= INT16_MAX;
    parts->wheels[wheel] = (stackoma_wheel_t){
        .sampled_us = now_us, .speed_crpm = in_range ? speed : 0, .current_ma = in_range ? current : 0,
        .fault = !in_range || reply[15] == 2 || reply[16] != 0,
    };
}

void stackoma_actuators_open(stackoma_actuators_t *parts) {
    parts->bus_ready = open_i2c();
    parts->wheel_bus[0] = open_uart(UART_NUM_1, 14, 13);
    parts->wheel_bus[1] = open_uart(UART_NUM_2, 32, 33);
    parts->pwm_ready = parts->bus_ready && pwm_init();
    parts->imu_ready = parts->bus_ready && imu_init();
    if (parts->pwm_ready) parts->pwm_ack = pwm_pose(hold_disarmed_pose, 0, NULL);
    for (unsigned wheel = 0; wheel < STACKOMA_WHEELS; ++wheel) roller_set(parts, wheel, ROLLER_ENABLE, 0, 0);
}

void stackoma_actuators_sample(stackoma_actuators_t *parts, int64_t now_us) {
    parts->imu_valid = parts->imu_ready && imu_sample(parts);
    roller_read(parts, parts->next_wheel, now_us);
    parts->next_wheel = (parts->next_wheel + 1) % STACKOMA_WHEELS;
}

void stackoma_actuators_measure(const stackoma_actuators_t *parts, int64_t now_us, stackoma_status_t *status) {
    for (unsigned wheel = 0; wheel < STACKOMA_WHEELS; ++wheel) {
        const stackoma_wheel_t *sample = &parts->wheels[wheel];
        if (sample->sampled_us && now_us - sample->sampled_us <= WHEEL_FRESH_US) {
            status->wheel_valid |= 1 << wheel;
            status->speed_crpm[wheel] = sample->speed_crpm;
            status->current_ma[wheel] = sample->current_ma;
            if (sample->fault) status->wheel_fault |= 1 << wheel;
        }
    }
    if (parts->imu_valid) {
        status->sensor_flags |= STACKOMA_IMU_VALID;
        for (unsigned axis = 0; axis < 3; ++axis) {
            status->accel[axis] = parts->accel[axis];
            status->gyro[axis] = parts->gyro[axis];
        }
    }
    if (parts->pwm_ack) status->sensor_flags |= STACKOMA_PWM_ACK;
}

bool stackoma_actuators_ready(const stackoma_actuators_t *parts, int64_t now_us) {
    stackoma_status_t status = { 0 };
    stackoma_actuators_measure(parts, now_us, &status);
    if (status.wheel_valid != ALL_WHEELS || status.wheel_fault || !parts->imu_valid || !parts->pwm_ack) return false;
    if (!parts->enabled) {
        for (unsigned wheel = 0; wheel < STACKOMA_WHEELS; ++wheel) {
            if (status.speed_crpm[wheel] > 100 || status.speed_crpm[wheel] < -100) return false;
        }
    }
    return true;
}

bool stackoma_actuators_arm(stackoma_actuators_t *parts) {
    parts->pwm_ack = pwm_pose(true, parts->pose, NULL);
    if (!parts->pwm_ack) return false;
    for (unsigned wheel = 0; wheel < STACKOMA_WHEELS; ++wheel) {
        if (!roller_set(parts, wheel, ROLLER_MODE, 1, 0) || !roller_speed(parts, wheel, 0) ||
            !roller_set(parts, wheel, ROLLER_ENABLE, 1, 0)) return false;
    }
    parts->enabled = true;
    return true;
}

bool stackoma_actuators_apply(stackoma_actuators_t *parts, const stackoma_drive_t *drive) {
    if (!parts->enabled) return false;
    const int16_t vx_mm_s = drive->vx_mm_s, yaw_mrad_s = drive->yaw_mrad_s;
    const uint8_t posture = drive->posture;
    if (parts->target_speed == vx_mm_s && parts->target_yaw == yaw_mrad_s &&
        parts->pose == posture && parts->target_mode == drive->wheel_mode) return true;
    // Wheel order RF, LF, LR, RR. Each hub is 101.477 mm from both axes.
    // Project one yaw rate onto four rolling directions about the same centre.
    // The rear axle counter-steers. Positive yaw turns left (about +Y).
    int16_t steering_us[4], speed_crpm[4];
    for (unsigned wheel = 0; wheel < STACKOMA_WHEELS; ++wheel) {
        const float delta = 0.101477f * yaw_mrad_s;
        const float forward = vx_mm_s + ((wheel == 0 || wheel == 3) ? delta : -delta);
        const float left = wheel < 2 ? delta : -delta;
        const float angle = yaw_mrad_s ? atan2f(left, forward) : 0;
        const float speed = yaw_mrad_s ? sqrtf(forward * forward + left * left) : vx_mm_s;
        // 500 us per 45 degrees. Wheel radius is 54.61 mm.
        steering_us[wheel] = 1500 + lroundf(angle * 636.61977f);
        speed_crpm[wheel] = lroundf(speed * 17.486f);
    }
    if (parts->pose != posture || parts->target_yaw != yaw_mrad_s) {
        parts->pwm_ack = pwm_pose(true, posture, steering_us);
        if (!parts->pwm_ack) return false;
        parts->pose = posture;
    }
    int32_t current_cma = vx_mm_s == STACKOMA_ARC_MM_S ? 62000 : ROLLER_MAX_CURRENT_CMA;
#ifdef CONFIG_STACKOMA_SIMULATOR
    if (drive->wheel_mode == STACKOMA_CLIMB_MODE) current_cma = 73000;
#endif
    for (unsigned wheel = 0; wheel < STACKOMA_WHEELS; ++wheel) {
        if (!roller_set(parts, wheel, ROLLER_SPEED, speed_crpm[wheel], current_cma)) return false;
    }
    parts->target_speed = vx_mm_s;
    parts->target_yaw = yaw_mrad_s;
    parts->target_mode = drive->wheel_mode;
    return true;
}

uint8_t stackoma_actuators_stop(stackoma_actuators_t *parts, uint8_t posture) {
    uint8_t acknowledged = 0;
    for (unsigned wheel = 0; wheel < STACKOMA_WHEELS; ++wheel) {
        roller_speed(parts, wheel, 0);
        if (roller_set(parts, wheel, ROLLER_ENABLE, 0, 0)) acknowledged |= 1 << wheel;
        // A stationary reading from before drive disable cannot confirm PARK.
        if (posture == STACKOMA_PARK_POSE) parts->wheels[wheel].sampled_us = 0;
    }
    parts->enabled = false;
    parts->target_speed = parts->target_yaw = 0;
    parts->target_mode = 0;
    parts->pose = posture;
    if (parts->pwm_ready) parts->pwm_ack = pwm_pose(hold_disarmed_pose, posture, NULL);
    return acknowledged;
}
