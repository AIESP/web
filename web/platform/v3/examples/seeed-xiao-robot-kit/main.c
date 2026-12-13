// XIAO Robot Board V1.0 signal bench for AIESP. ESP-IDF 5.5.3, ESP32-S3.
// The robot starts on a virtual stand. This program energizes both motors.
// Do not flash to an assembled physical robot without securing its wheels.
// Source: https://wiki.seeedstudio.com/xiao_robot_kit_getting_started/
#include <ctype.h>
#include <stdio.h>
#include <stdint.h>
#include "driver/ledc.h"
#include "driver/uart.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

enum { M1_A, M1_B, M2_A, M2_B, SERVO1, SERVO2, CHANNELS };
static const int gpio[CHANNELS] = {2, 3, 11, 12, 42, 8};
static const ledc_mode_t mode = LEDC_LOW_SPEED_MODE;

static void setup_pwm(void)
{
    const ledc_timer_config_t motors = {
        .speed_mode = mode, .timer_num = LEDC_TIMER_0, .freq_hz = 20000,
        .duty_resolution = LEDC_TIMER_10_BIT, .clk_cfg = LEDC_USE_APB_CLK
    };
    const ledc_timer_config_t arms = {
        .speed_mode = mode, .timer_num = LEDC_TIMER_1, .freq_hz = 50,
        .duty_resolution = LEDC_TIMER_14_BIT, .clk_cfg = LEDC_USE_APB_CLK
    };
    ESP_ERROR_CHECK(ledc_timer_config(&motors));
    ESP_ERROR_CHECK(ledc_timer_config(&arms));
    for (int i = 0; i < CHANNELS; ++i) {
        const ledc_channel_config_t channel = {
            .gpio_num = gpio[i], .speed_mode = mode, .channel = i,
            .timer_sel = i < SERVO1 ? LEDC_TIMER_0 : LEDC_TIMER_1,
            .intr_type = LEDC_INTR_DISABLE, .duty = 0, .hpoint = 0
        };
        ESP_ERROR_CHECK(ledc_channel_config(&channel));
    }
}

static void duty(ledc_channel_t channel, unsigned value)
{
    ESP_ERROR_CHECK(ledc_set_duty(mode, channel, value));
    ESP_ERROR_CHECK(ledc_update_duty(mode, channel));
}

static void motor(ledc_channel_t first, int percent)
{
    // One GC9112 input is driven at a time. Disable the other input first.
    if (percent > 100) percent = 100;
    if (percent < -100) percent = -100;
    duty(first + (percent >= 0), 0);
    duty(first + (percent < 0), (percent < 0 ? -percent : percent) * 1023 / 100);
}

static void arm(ledc_channel_t channel, unsigned us)
{
    // 50 Hz, 20 ms period. Keep this bench close to the 1500 us neutral.
    if (us >= 1100 && us <= 1900) duty(channel, (us * 16384u + 10000u) / 20000u);
}

static void drive(int m1, int m2, int offset)
{
    motor(M1_A, m1);
    motor(M2_A, m2);
    arm(SERVO1, 1500 + offset);
    arm(SERVO2, 1500 - offset);
    printf("XIAO PWM M1=%d%% M2=%d%% S1=%dus S2=%dus\n", m1, m2, 1500 + offset, 1500 - offset);
}

// A finite test, followed by an idle state. Each manual command interrupts it.
static void step(unsigned index)
{
    switch (index) {
    case 0: drive(40, 0, 0); break;
    case 1: drive(0, 40, 0); break;
    case 2: drive(0, 0, 220); break;
    case 3: drive(-35, -35, -220); break;
    default: drive(0, 0, 0); puts("XIAO self-test complete: outputs idle, servos centered"); break;
    }
}

void app_main(void)
{
    setvbuf(stdout, NULL, _IONBF, 0);
    const uart_config_t uart = {
        .baud_rate = 115200, .data_bits = UART_DATA_8_BITS, .parity = UART_PARITY_DISABLE,
        .stop_bits = UART_STOP_BITS_1, .source_clk = UART_SCLK_DEFAULT
    };
    ESP_ERROR_CHECK(uart_param_config(UART_NUM_0, &uart));
    ESP_ERROR_CHECK(uart_driver_install(UART_NUM_0, 1024, 0, 0, NULL, 0));
    setup_pwm();
    puts("XIAO Robot Kit | UART0: T test, F/B wheels, L/R single, U/D arms, S stop");
    unsigned phase = 0;
    step(phase);
    TickType_t next = xTaskGetTickCount() + pdMS_TO_TICKS(1200);
    for (;;) {
        uint8_t byte;
        if (phase != 4 && (int32_t)(xTaskGetTickCount() - next) >= 0) {
            if (phase < 4) step(++phase);
            else if (phase == 5) { drive(0, 0, 0); phase = 4; }
            next = xTaskGetTickCount() + pdMS_TO_TICKS(1200);
        }
        if (uart_read_bytes(UART_NUM_0, &byte, 1, pdMS_TO_TICKS(50)) != 1) continue;
        switch (toupper(byte)) {
        case 'T': phase = 0; step(phase); break;
        case 'F': drive(45, 45, 0); break;
        case 'B': drive(-45, -45, 0); break;
        case 'L': drive(0, 45, 0); break;
        case 'R': drive(45, 0, 0); break;
        case 'U': drive(0, 0, 220); break;
        case 'D': drive(0, 0, -220); break;
        case 'S': drive(0, 0, 0); phase = 4; continue;
        default: continue;
        }
        next = xTaskGetTickCount() + pdMS_TO_TICKS(1200);
        if (toupper(byte) != 'T') phase = 5; // Stop after 1.2 s without another command.
    }
}
