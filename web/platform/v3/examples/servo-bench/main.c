// AIESP joint and wheel bench. ESP-IDF v5.5.3, ESP32-S3.
// StopWatch Grove I2C (SDA 10, SCL 11). No display library is required.
// UART0: L/R tilt, C center, W wheel on, S stop wheel, I re-initialize.
// Edit the pulse widths here, rebuild and compare the encoder readings.
#include <stdint.h>
#include <stdio.h>
#include <ctype.h>
#include "driver/i2c.h"
#include "driver/uart.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#define TILT_LEFT_US    1100
#define TILT_RIGHT_US   1800
#define CENTER_US       1500
#define WHEEL_RUN_US    1680

#define BUS I2C_NUM_1
#define PWM_ADDR 0x40
#define ENCODER_ADDR 0x36
#define TIMEOUT pdMS_TO_TICKS(100)

static esp_err_t configure_pwm(void)
{
    const uint8_t registers[][2] = {
        {0x00, 0x31},  // sleep, auto-increment
        {0xfe, 121},   // 25 MHz / 122 / 4096 = 50.03 Hz
        {0x00, 0x21},  // wake
    };
    for (int i = 0; i < 3; ++i) {
        esp_err_t err = i2c_master_write_to_device(BUS, PWM_ADDR, registers[i], 2, TIMEOUT);
        if (err != ESP_OK) return err;
    }
    vTaskDelay(pdMS_TO_TICKS(20));
    return ESP_OK;
}

static esp_err_t pulse(unsigned channel, unsigned us)
{
    if (us < 950 || us > 2050) return ESP_ERR_INVALID_ARG;
    const uint16_t counts = (us * 25u + 61u) / 122u;
    const uint8_t data[] = {0x06 + 4 * channel, 0, 0, counts & 255, counts >> 8};
    return i2c_master_write_to_device(BUS, PWM_ADDR, data, sizeof(data), TIMEOUT);
}

static void command(int key)
{
    esp_err_t err;
    switch (key) {
    case 'I':
        err = configure_pwm();
        if (err == ESP_OK) err = pulse(1, CENTER_US);
        if (err == ESP_OK) err = pulse(0, TILT_RIGHT_US);
        break;
    case 'L': err = pulse(0, TILT_LEFT_US); break;
    case 'R': err = pulse(0, TILT_RIGHT_US); break;
    case 'C': err = pulse(0, CENTER_US); break;
    case 'W': err = pulse(1, WHEEL_RUN_US); break;
    case 'S': err = pulse(1, CENTER_US); break;
    case '\n': case '\r': return;
    default: puts("Use L R C for tilt, W S for wheel, I to reset PWM"); return;
    }
    printf("BENCH PWM %c %s\n", key, esp_err_to_name(err));
}

static void feedback(void)
{
    const uint8_t status_reg = 0x0b;
    uint8_t data[3];
    esp_err_t err = i2c_master_write_read_device(BUS, ENCODER_ADDR, &status_reg, 1, data, 3, TIMEOUT);
    if (err != ESP_OK || !(data[0] & 0x20)) {
        printf("BENCH encoder unavailable %s\n", esp_err_to_name(err));
        return;
    }
    int raw = ((data[1] & 15) << 8) | data[2];
    int signed_angle = raw >= 2048 ? raw - 4096 : raw;
    printf("BENCH angle=%d deg raw=%d\n", signed_angle * 360 / 4096, raw);
}

void app_main(void)
{
    setvbuf(stdout, NULL, _IONBF, 0);
    const uart_config_t uart = {
        .baud_rate = 115200, .data_bits = UART_DATA_8_BITS, .parity = UART_PARITY_DISABLE,
        .stop_bits = UART_STOP_BITS_1, .source_clk = UART_SCLK_DEFAULT,
    };
    ESP_ERROR_CHECK(uart_param_config(UART_NUM_0, &uart));
    ESP_ERROR_CHECK(uart_driver_install(UART_NUM_0, 1024, 0, 0, NULL, 0));
    const i2c_config_t config = {
        .mode = I2C_MODE_MASTER, .sda_io_num = 10, .scl_io_num = 11,
        .sda_pullup_en = GPIO_PULLUP_ENABLE, .scl_pullup_en = GPIO_PULLUP_ENABLE,
        .master.clk_speed = 100000,
    };
    ESP_ERROR_CHECK(i2c_param_config(BUS, &config));
    ESP_ERROR_CHECK(i2c_driver_install(BUS, I2C_MODE_MASTER, 0, 0, 0));
    puts("BENCH ready: L/R/C tilt, W/S wheel, I reset PWM");
    command('I');
    for (;;) {
        uint8_t byte;
        int count = uart_read_bytes(UART_NUM_0, &byte, 1, pdMS_TO_TICKS(200));
        if (count == 1) command(toupper(byte));
        else feedback();
    }
}
