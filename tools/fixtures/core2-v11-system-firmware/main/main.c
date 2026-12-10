#include <inttypes.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include "driver/gpio.h"
#include "driver/i2c.h"
#include "driver/uart.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#define I2C I2C_NUM_0
#define SDA 21
#define SCL 22
#define PCA 0x42

static const uart_port_t left = UART_NUM_1;
static const uart_port_t right = UART_NUM_2;
static const TickType_t serial_timeout = pdMS_TO_TICKS(65);

static void install_i2c(int sda, int scl)
{
    i2c_config_t config = {
        .mode = I2C_MODE_MASTER,
        .sda_io_num = sda,
        .scl_io_num = scl,
        .sda_pullup_en = GPIO_PULLUP_ENABLE,
        .scl_pullup_en = GPIO_PULLUP_ENABLE,
        .master.clk_speed = 100000,
    };
    ESP_ERROR_CHECK(i2c_param_config(I2C,&config));
    ESP_ERROR_CHECK(i2c_driver_install(I2C,I2C_MODE_MASTER,0,0,0));
}

static esp_err_t i2c_read(uint8_t address, uint8_t reg, uint8_t *data, size_t length)
{
    return i2c_master_write_read_device(I2C,address,&reg,1,data,length,pdMS_TO_TICKS(90));
}

static esp_err_t pca_write(const uint8_t *bytes, size_t length)
{
    return i2c_master_write_to_device(I2C,PCA,bytes,length,pdMS_TO_TICKS(90));
}

static void configure_pwm(void)
{
    esp_err_t err = pca_write((uint8_t[]){0x00,0x31},2);
    if (err == ESP_OK) err = pca_write((uint8_t[]){0xfe,121},2);
    if (err == ESP_OK) err = pca_write((uint8_t[]){0x00,0x21},2);
    vTaskDelay(pdMS_TO_TICKS(15));
    for (unsigned channel = 0; err == ESP_OK && channel < 14; channel++) {
        unsigned counts = 250 + 10 * channel;
        uint8_t values[] = {0x06 + channel * 4,0,0,counts & 255,counts >> 8};
        err = pca_write(values,sizeof(values));
    }
    printf("CORE2SYS_PWM_INIT result=%d\n",err);
}

static uint8_t crc8(const uint8_t *bytes, size_t length)
{
    uint8_t crc = 0;
    for (size_t i = 0; i < length; i++) {
        crc ^= bytes[i];
        for (int bit = 0; bit < 8; bit++) crc = (crc >> 1) ^ ((crc & 1) ? 0x8c : 0);
    }
    return crc;
}

static void write_i32(uint8_t *data, int32_t value)
{
    uint32_t bits = (uint32_t)value;
    for (int i = 0; i < 4; i++) data[i] = bits >> (8 * i);
}

static int32_t read_i32(const uint8_t *data)
{
    uint32_t bits = 0;
    for (int i = 0; i < 4; i++) bits |= (uint32_t)data[i] << (8 * i);
    return (int32_t)bits;
}

static void install_uart(uart_port_t port, int tx, int rx)
{
    uart_config_t config = {
        .baud_rate = 115200, .data_bits = UART_DATA_8_BITS, .parity = UART_PARITY_DISABLE,
        .stop_bits = UART_STOP_BITS_1, .flow_ctrl = UART_HW_FLOWCTRL_DISABLE, .source_clk = UART_SCLK_APB,
    };
    ESP_ERROR_CHECK(uart_param_config(port,&config));
    ESP_ERROR_CHECK(uart_set_pin(port,tx,rx,UART_PIN_NO_CHANGE,UART_PIN_NO_CHANGE));
    ESP_ERROR_CHECK(uart_driver_install(port,256,0,0,NULL,0));
}

static void command(uart_port_t port, uint8_t id, uint8_t op, int32_t value, int32_t limit)
{
    const bool read = op == 0x40 || op == 0x41;
    uint8_t request[15] = {op,id,0};
    uint8_t response[20] = {0};
    size_t tx = read ? 4 : 15;
    int rx = read ? 20 : 17;
    if (op == 0x20) {
        write_i32(&request[2],value);
        write_i32(&request[6],limit);
    } else if (!read) {
        request[2] = value;
    }
    request[tx-1] = crc8(request,tx-1);
    ESP_ERROR_CHECK(uart_flush_input(port));
    uart_write_bytes(port,request,tx);
    int count = uart_read_bytes(port,response,rx,serial_timeout);
    bool valid = count == rx && response[0] == 0xaa && response[1] == 0x55
        && response[2] == op+0x10 && response[3] == id && crc8(&response[2],rx-3) == response[rx-1];
    printf("CORE2SYS_RS485 port=%u id=%u op=%02x bytes=%d valid=%u",
        port,id,op,count,valid);
    if (valid && op == 0x40) {
        printf(" rpm100=%" PRIi32 " angle100=%" PRIi32 " ma100=%" PRIi32 " mode=%u status=%u error=%u",
            read_i32(&response[4]),read_i32(&response[8]),read_i32(&response[12]),response[16],response[17],response[18]);
    } else if (valid && op == 0x41) {
        printf(" voltage100=%" PRIi32 " temperature=%" PRIi32,read_i32(&response[4]),read_i32(&response[8]));
    } else if (valid && op == 0x20) {
        printf(" target100=%" PRIi32 " limit100=%" PRIi32,read_i32(&response[4]),read_i32(&response[8]));
    } else if (valid) {
        printf(" ack=%u",response[4]);
    }
    putchar('\n');
}

static void each(uint8_t op, int32_t value)
{
    command(right,1,op,value,20000);
    command(left,2,op,value,20000);
    int32_t reversed = op == 0x20 ? -value : value;
    command(left,3,op,reversed,20000);
    command(right,4,op,reversed,20000);
}

static void probe_i2c(void)
{
    uint8_t pca = 0;
    uint8_t ina[2] = {0};
    uint8_t imu = 0;
    esp_err_t a = i2c_read(PCA,0,&pca,1);
    esp_err_t b = i2c_read(0x40,0xfe,ina,2);
    esp_err_t c = i2c_read(0x68,0x75,&imu,1);
    printf("CORE2SYS_I2C pca=%d/%02x ina=%d/%02x%02x imu=%d/%02x\n",a,pca,b,ina[0],ina[1],c,imu);
}

void app_main(void)
{
    setvbuf(stdout,NULL,_IONBF,0);
    install_i2c(32,33);
    uint8_t absent = 0;
    printf("CORE2SYS_I2C_WRONG_PINS result=%d\n",i2c_read(PCA,0,&absent,1));
    ESP_ERROR_CHECK(i2c_driver_delete(I2C));
    install_i2c(SDA,SCL);
    probe_i2c();
    configure_pwm();
    install_uart(left,14,13);
    install_uart(right,32,33);
    ESP_ERROR_CHECK(uart_driver_install(UART_NUM_0,256,0,0,NULL,0));
    each(0x40,0);
    puts("CORE2SYS_READY");
    for (;;) {
        uint8_t input;
        if (uart_read_bytes(UART_NUM_0,&input,1,pdMS_TO_TICKS(250)) != 1) continue;
        switch (input) {
            case 'r': each(0x40,0); each(0x41,0); break;
            case 'd': each(0x01,1); each(0x20,1749); each(0x00,1); break;
            case 's': each(0x20,0); each(0x00,0); break;
            case 'i': probe_i2c(); break;
            case 'p': configure_pwm(); break;
            case 'x': command(right,2,0x40,0,0); command(left,4,0x40,0,0); break;
            case 'b':
                ESP_ERROR_CHECK(uart_set_baudrate(right,9600));
                command(right,1,0x40,0,0);
                ESP_ERROR_CHECK(uart_set_baudrate(right,115200));
                break;
            case 't':
                ESP_ERROR_CHECK(gpio_reset_pin(32));
                ESP_ERROR_CHECK(uart_set_pin(right,26,33,UART_PIN_NO_CHANGE,UART_PIN_NO_CHANGE));
                command(right,1,0x20,7123,20000);
                ESP_ERROR_CHECK(gpio_reset_pin(26));
                ESP_ERROR_CHECK(uart_set_pin(right,32,33,UART_PIN_NO_CHANGE,UART_PIN_NO_CHANGE));
                break;
            default: break;
        }
        printf("CORE2SYS_COMMAND_DONE %c\n",input);
    }
}
