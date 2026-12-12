// These are virtual I²C controllers. The board routes are also exercised by the
// two bundled examples. Only numbers from a validated spec enter generated C.
const pins = {
  stopwatch: {bus:1, sda:10, scl:11, name:'StopWatch'},
  'core2-v11': {bus:0, sda:21, scl:22, name:'Core2 v1.1'},
};

export function actuatorControlRoute(system) {
  const {electronics,plant}=system ?? {};
  if (!electronics || !Object.hasOwn(pins,electronics.board) || plant?.actuators?.length!==1) return null;
  const [drive]=plant.actuators;
  const pwm=drive?.pwm, frequency=25e6/122/4096;
  if (!pwm || !(pwm.frequencyRangeHz?.[0]<=frequency && pwm.frequencyRangeHz[1]>=frequency)) return null;
  const dc=drive.kind==='dual-pwm-dc';
  if (dc ? drive.reversePwm?.instanceId!==pwm.instanceId :
      !['pwm-position','pwm-continuous'].includes(drive.kind) || pwm.pulseWidthsUs?.length!==3) return null;
  const device=electronics.devices.find(item=>item.kind==='pca9685' && item.instanceId===pwm.instanceId);
  if (!device) return null;
  const angle=plant.sensors?.find(sensor=>sensor.jointId===drive.jointId && sensor.kind==='angle');
  const encoder=electronics.devices.find(item=>item.kind==='as5600' && item.instanceId===angle?.instanceId);
  const channel=pwm.channel, reverse=dc?drive.reversePwm.channel:null;
  const route={...pins[electronics.board],port:electronics.port,address:device.address,
    channel,reverse,encoder:encoder?.address??null,kind:drive.kind,direction:drive.direction??1};
  if (!dc) {
    const [low,center,high]=pwm.pulseWidthsUs;
    route.pulses=[Math.round((low+center)/2),Math.round(center),Math.round((center+high)/2)];
    if (route.pulses[0]<=low || route.pulses[2]>=high ||
      Math.min(center-route.pulses[0],route.pulses[2]-center)<=(drive.deadbandUs??0)) return null;
  }
  return route;
}

export function actuatorControlExample(system) {
  const route=actuatorControlRoute(system);
  if (!route) throw new TypeError('Apply a single PCA9685 drive with a 50 Hz channel to use this example.');
  const {bus,sda,scl,channel,reverse,address,encoder,direction,pulses}=route;
  const position=route.kind==='pwm-position';
  const commands=(position
    ? [['负角度','Negative','L'],['回中','Center','C'],['正角度','Positive','R']]
    : [['反转','Reverse','L'],['停转','Stop','C'],['正转','Forward','R']])
    .map(([label,labelEn,data])=>({label,labelEn,data,port:'uart0'}));
  const control=reverse===null ? `// Edit the pulse widths in microseconds to change the motion.
#define LOW_US    ${pulses[0]}
#define CENTER_US ${pulses[1]}
#define HIGH_US   ${pulses[2]}

static esp_err_t drive(int sign)
{
    unsigned us = sign < 0 ? LOW_US : sign > 0 ? HIGH_US : CENTER_US;
    return pwm(CHANNEL, (us * 25u + 61u) / 122u);
}` : `// Dual PWM H-bridge. Release both outputs before changing direction.
#define REVERSE_CHANNEL ${reverse}
#define DUTY_COUNTS 1024   // 25% of 4096

static esp_err_t drive(int sign)
{
    esp_err_t a = pwm(CHANNEL, 0);
    esp_err_t b = pwm(REVERSE_CHANNEL, 0);
    if (a != ESP_OK || b != ESP_OK || sign == 0) return a != ESP_OK ? a : b;
    return pwm(sign > 0 ? CHANNEL : REVERSE_CHANNEL, DUTY_COUNTS);
}`;
  const feedback=encoder===null ? '' : String.raw`
static void read_angle(void)
{
    uint8_t reg = 0x0b, data[3];
    esp_err_t err = i2c_master_write_read_device(BUS, 0x${encoder.toString(16)}, &reg, 1, data, 3, WAIT);
    if (err != ESP_OK || !(data[0] & 0x20)) {
        printf("AS5600 unavailable (%s)\n", esp_err_to_name(err));
        return;
    }
    int raw = ((data[1] & 15) << 8) | data[2];
    int signed_angle = raw >= 2048 ? raw - 4096 : raw;
    printf("AS5600 angle=%d deg raw=%d\n", signed_angle * 360 / 4096, raw);
}
`;
  const source=String.raw`// AIESP virtual ${route.name}, ESP-IDF 5.5.3. Test in simulation.
// UART0 at 115200 baud. L = negative, C = ${position?'center':'stop'}, R = positive.
#include <stdint.h>
#include <stdio.h>
#include <ctype.h>
#include "driver/i2c.h"
#include "driver/uart.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#define BUS       I2C_NUM_${bus}
#define PWM_ADDR  0x${address.toString(16)}
#define CHANNEL   ${channel}
#define DIRECTION (${direction})
#define WAIT      pdMS_TO_TICKS(100)

static esp_err_t pwm(unsigned channel, unsigned counts)
{
    if (channel >= 16 || counts > 4095) return ESP_ERR_INVALID_ARG;
    uint8_t data[] = {0x06 + channel * 4, 0, 0, counts & 255, counts ? counts >> 8 : 0x10};
    return i2c_master_write_to_device(BUS, PWM_ADDR, data, sizeof(data), WAIT);
}

${control}
${feedback}
void app_main(void)
{
    setvbuf(stdout, NULL, _IONBF, 0);
    const uart_config_t serial = {
        .baud_rate = 115200, .data_bits = UART_DATA_8_BITS, .parity = UART_PARITY_DISABLE,
        .stop_bits = UART_STOP_BITS_1, .source_clk = UART_SCLK_DEFAULT,
    };
    ESP_ERROR_CHECK(uart_param_config(UART_NUM_0, &serial));
    ESP_ERROR_CHECK(uart_driver_install(UART_NUM_0, 1024, 0, 0, NULL, 0));
    const i2c_config_t config = {
        .mode = I2C_MODE_MASTER, .sda_io_num = ${sda}, .scl_io_num = ${scl},
        .sda_pullup_en = GPIO_PULLUP_ENABLE, .scl_pullup_en = GPIO_PULLUP_ENABLE,
        .master.clk_speed = 100000,
    };
    ESP_ERROR_CHECK(i2c_param_config(BUS, &config));
    ESP_ERROR_CHECK(i2c_driver_install(BUS, I2C_MODE_MASTER, 0, 0, 0));

    // Sleep, set the PCA9685 prescaler for 50 Hz, then wake with auto-increment.
    const uint8_t init[][2] = {{0x00, 0x31}, {0xfe, 121}, {0x00, 0x21}};
    for (int i = 0; i < 3; ++i) {
        ESP_ERROR_CHECK(i2c_master_write_to_device(BUS, PWM_ADDR, init[i], 2, WAIT));
    }
    vTaskDelay(pdMS_TO_TICKS(20));
    ESP_ERROR_CHECK(drive(0));
    puts("AIESP ready (UART0 L C R)");
    for (;;) {
        uint8_t byte;
        if (uart_read_bytes(UART_NUM_0, &byte, 1, pdMS_TO_TICKS(200)) == 1) {
            int key = toupper(byte);
            if (key != 'L' && key != 'C' && key != 'R') continue;
            int sign = key == 'L' ? -1 : key == 'R' ? 1 : 0;
            printf("PWM %c %s\n", key, esp_err_to_name(drive(DIRECTION * sign)));
        }${feedback ? ' else read_angle();' : ''}
    }
}
`;
  return {route,commands,source};
}
