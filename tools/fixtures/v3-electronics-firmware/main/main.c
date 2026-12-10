/* ESP-IDF v5.5.3 guest for route, output and independent angle verification. */
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include "driver/i2c.h"
#include "driver/uart.h"
#include "esp_system.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

static const uint8_t primary = 0x40;
static const uint8_t secondary = 0x41;
static const uint8_t angle_sensor = 0x36;
static i2c_port_t active_bus = I2C_NUM_1;

static void install_i2c(i2c_port_t port, int sda, int scl)
{
    i2c_config_t config = {
        .mode = I2C_MODE_MASTER,
        .sda_io_num = sda,
        .scl_io_num = scl,
        .sda_pullup_en = GPIO_PULLUP_ENABLE,
        .scl_pullup_en = GPIO_PULLUP_ENABLE,
        .master.clk_speed = 100000,
    };
    ESP_ERROR_CHECK(i2c_param_config(port, &config));
    ESP_ERROR_CHECK(i2c_driver_install(port, I2C_MODE_MASTER, 0, 0, 0));
}

static void route(i2c_port_t port, int sda, int scl)
{
    ESP_ERROR_CHECK(i2c_driver_delete(active_bus));
    active_bus = port;
    install_i2c(port, sda, scl);
}

static esp_err_t write_register(uint8_t address, uint8_t reg, uint8_t value)
{
    uint8_t data[] = { reg, value };
    return i2c_master_write_to_device(active_bus, address, data, sizeof(data), pdMS_TO_TICKS(100));
}

static esp_err_t read_registers(uint8_t address, uint8_t reg, uint8_t *data, size_t len)
{
    return i2c_master_write_read_device(active_bus, address, &reg, 1, data, len, pdMS_TO_TICKS(100));
}

static esp_err_t write_pulse(uint8_t address, unsigned channel, uint16_t counts)
{
    uint8_t data[] = { 0x06 + channel * 4, 0, 0, counts & 0xff, counts >> 8 };
    return i2c_master_write_to_device(active_bus, address, data, sizeof(data), pdMS_TO_TICKS(100));
}

static esp_err_t configure_pwm(uint8_t address, uint16_t counts)
{
    esp_err_t err = write_register(address, 0x00, 0x31);
    if (err == ESP_OK) err = write_register(address, 0xfe, 121);
    if (err == ESP_OK) err = write_register(address, 0x00, 0x21);
    vTaskDelay(pdMS_TO_TICKS(20));
    if (err == ESP_OK) err = write_pulse(address, 0, counts);
    return err;
}

static void initialize_outputs(void)
{
    int a = configure_pwm(primary, 371);
    int b = configure_pwm(secondary, 256);
    int wheel = write_pulse(primary, 1, 375);
    printf("V3_PWM_INIT primary=%d secondary=%d wheel=%d\n", a, b, wheel);
}

static void read_angle(void)
{
    uint8_t data[3] = {0};
    esp_err_t err = read_registers(angle_sensor, 0x0b, data, sizeof(data));
    unsigned raw = ((data[1] & 0x0f) << 8) | data[2];
    printf("V3_ANGLE err=%d md=%u raw=%u\n", err, (data[0] >> 5) & 1, raw);
}

static void probe(void)
{
    uint8_t mode0 = 0, mode1 = 0, absent_mode = 0;
    int a = read_registers(primary, 0, &mode0, 1);
    int b = read_registers(secondary, 0, &mode1, 1);
    int absent = read_registers(0x42, 0, &absent_mode, 1);
    printf("V3_PROBE primary=%d/%02x secondary=%d/%02x absent=%d\n", a, mode0, b, mode1, absent);
    read_angle();
}

void app_main(void)
{
    setvbuf(stdout, NULL, _IONBF, 0);
    uart_config_t uart = {
        .baud_rate = 115200,
        .data_bits = UART_DATA_8_BITS,
        .parity = UART_PARITY_DISABLE,
        .stop_bits = UART_STOP_BITS_1,
        .source_clk = UART_SCLK_DEFAULT,
    };
    ESP_ERROR_CHECK(uart_param_config(UART_NUM_0, &uart));
    ESP_ERROR_CHECK(uart_driver_install(UART_NUM_0, 1024, 0, 0, NULL, 0));
    install_i2c(active_bus, 10, 11);
    // Probe before configuration, including after esp_restart().
    probe();
    initialize_outputs();
    puts("V3_ELECTRONICS_READY");
    while (true) {
        uint8_t command = 0;
        int bytes = uart_read_bytes(UART_NUM_0, &command, 1, pdMS_TO_TICKS(100));
        if (bytes == 0) {
            read_angle();
            continue;
        }
        switch (command) {
        case 'p':
            probe();
            break;
        case 'i':
            initialize_outputs();
            break;
        case 's':
            printf("V3_PWM_STEP primary=%d\n", write_pulse(primary, 0, 195));
            break;
        case 'w':
            route(I2C_NUM_1, 14, 15);
            probe();
            break;
        case 'c':
            route(I2C_NUM_1, 10, 11);
            probe();
            break;
        case 'a':
            route(I2C_NUM_0, 10, 11);
            probe();
            break;
        case 'g': {
            uint8_t reset = 6;
            int err = i2c_master_write_to_device(active_bus, 0, &reset, 1, pdMS_TO_TICKS(100));
            printf("V3_SWRST err=%d\n", err);
            break;
        }
        case 'r':
            puts("V3_REBOOT");
            esp_restart();
            break;
        default:
            break;
        }
    }
}
