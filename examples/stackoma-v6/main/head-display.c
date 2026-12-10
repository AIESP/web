// SPDX-License-Identifier: MIT
#include "head-display.h"
#include "protocol.h"
#include "driver/gpio.h"
#include "driver/i2c.h"
#include "driver/spi_master.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

static spi_device_handle_t lcd;
static uint16_t row[320];
static int displayed = -1;

static bool lcd_data(bool data, const void *bytes, size_t length) {
    if (!length) return true;
    gpio_set_level(35, data);
    spi_transaction_t transaction = { .length = length * 8, .tx_buffer = bytes };
    return spi_device_polling_transmit(lcd, &transaction) == ESP_OK;
}

static bool lcd_command(uint8_t command, const void *data, size_t length) {
    return lcd_data(false, &command, 1) && lcd_data(true, data, length);
}

static bool rect(int x, int y, int width, int height, uint16_t color) {
    for (int pixel = 0; pixel < width; ++pixel) row[pixel] = (color << 8) | (color >> 8);
    const int right = x + width - 1, bottom = y + height - 1;
    const uint8_t columns[] = { x >> 8, x, right >> 8, right }, rows[] = { y >> 8, y, bottom >> 8, bottom };
    if (!lcd_command(0x2a, columns, sizeof(columns)) || !lcd_command(0x2b, rows, sizeof(rows)) ||
        !lcd_command(0x2c, NULL, 0)) return false;
    for (int line = 0; line < height; ++line) {
        if (!lcd_data(true, row, width * 2)) return false;
    }
    return true;
}

bool stackoma_display_open(void) {
    // Board startup follows the existing K151 ESP-IDF example and its pinned BSP.
    static const uint8_t enable[][3] = {
        {0x58, 0x04, 0x18}, {0x58, 0x05, 0x0c}, {0x58, 0x11, 0x10}, {0x58, 0x12, 0xff},
        {0x58, 0x13, 0xff}, {0x58, 0x02, 0x05}, {0x58, 0x03, 0x03}, {0x34, 0x90, 0xbf}, {0x34, 0x99, 28},
    };
    const i2c_config_t bus = {
        .mode = I2C_MODE_MASTER, .sda_io_num = 12, .scl_io_num = 11,
        .sda_pullup_en = GPIO_PULLUP_ENABLE, .scl_pullup_en = GPIO_PULLUP_ENABLE, .master.clk_speed = 100000,
    };
    if (i2c_param_config(I2C_NUM_0, &bus) != ESP_OK ||
        i2c_driver_install(I2C_NUM_0, I2C_MODE_MASTER, 0, 0, 0) != ESP_OK) return false;
    for (unsigned step = 0; step < sizeof(enable) / sizeof(enable[0]); ++step) {
        if (i2c_master_write_to_device(I2C_NUM_0, enable[step][0], enable[step] + 1, 2,
                                       pdMS_TO_TICKS(20)) != ESP_OK) return false;
    }

    const gpio_config_t dc = { .pin_bit_mask = 1ULL << 35, .mode = GPIO_MODE_OUTPUT };
    const spi_bus_config_t spi = {
        .sclk_io_num = 36, .mosi_io_num = 37, .miso_io_num = -1,
        .quadwp_io_num = -1, .quadhd_io_num = -1, .max_transfer_sz = 640,
    };
    const spi_device_interface_config_t panel = {
        .clock_speed_hz = 10000000, .mode = 0, .spics_io_num = 3, .queue_size = 1,
    };
    if (gpio_config(&dc) != ESP_OK || spi_bus_initialize(SPI2_HOST, &spi, SPI_DMA_CH_AUTO) != ESP_OK ||
        spi_bus_add_device(SPI2_HOST, &panel, &lcd) != ESP_OK || !lcd_command(0x11, NULL, 0)) return false;
    vTaskDelay(pdMS_TO_TICKS(120));
    const uint8_t format = 0x55, madctl = 0x00;
    return lcd_command(0x3a, &format, 1) && lcd_command(0x36, &madctl, 1) &&
           lcd_command(0x21, NULL, 0) && lcd_command(0x29, NULL, 0) && rect(0, 0, 320, 240, 0x0842);
}

void stackoma_display_status(bool seen, uint8_t state) {
    static const uint16_t colors[] = { 0xfdc6, 0x44b9, 0x6f6e, 0xf2a6 };
    const int current = seen ? state : 4;
    if (displayed == current) return;
    const uint16_t color = current < 4 ? colors[current] : 0x8c91;
    if (rect(72, 65, 42, 42, color) && rect(206, 65, 42, 42, color) &&
        rect(118, 146, 84, 12, color) && rect(108, 196, 104, 8, color)) displayed = current;
}
