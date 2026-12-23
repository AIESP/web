// SPDX-License-Identifier: MIT
#include <inttypes.h>
#include <stdio.h>
#include "actuators.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "link.h"
#include "stackoma-profile.h"

enum { CONTROL_MS = 20, STATUS_US = 100000, LOG_US = 500000 };

static stackoma_actuators_t parts;
static stackoma_drive_t drive;
static bool publish_now;

static void stop_motion(void) {
    const uint8_t ack = stackoma_actuators_stop(&parts, drive.posture);
#ifdef CONFIG_STACKOMA_SIMULATOR
    if (drive.posture == STACKOMA_PARK_POSE && (ack != 0x0f || !parts.pwm_ack)) {
        stackoma_lock(&drive, STACKOMA_REASON_PERIPHERAL, stackoma_nonce());
        stackoma_actuators_stop(&parts, 0);
    }
#endif
    printf("STACKOMA CHASSIS STOP reason=%u sequence=%" PRIu32 " disable_ack=0x%x\n",
           drive.reason, drive.sequence, ack);
    publish_now = true;
}

static void accept_packet(const stackoma_packet_t *packet, int64_t now) {
    stackoma_intent_t intent;
    if (!stackoma_decode_intent(packet->bytes, packet->length, &intent)) return;
#ifdef CONFIG_STACKOMA_SIMULATOR
    const bool ready = stackoma_actuators_ready(&parts, now);
#else
    // Assembly documentation requires measured calibration and independent drive cut-off.
    const bool ready = false;
#endif
    const stackoma_result_t result = stackoma_accept(&drive, &intent, now, ready, stackoma_nonce());
    if (result == STACKOMA_STOPPED) {
        stop_motion();
    } else if (result == STACKOMA_ARMED) {
        if (stackoma_actuators_arm(&parts)) {
            printf("STACKOMA CHASSIS ARM sequence=%" PRIu32 "\n", drive.sequence);
            publish_now = true;
        } else {
            stackoma_lock(&drive, STACKOMA_REASON_PERIPHERAL, stackoma_nonce());
            stop_motion();
        }
    } else if (result == STACKOMA_SETPOINT && !stackoma_actuators_apply(&parts, &drive)) {
        stackoma_lock(&drive, STACKOMA_REASON_PERIPHERAL, stackoma_nonce());
        stop_motion();
    }
}

static void publish_status(int64_t now, bool log) {
    stackoma_status_t status = {
        .session = drive.session, .sequence = drive.sequence, .challenge = drive.challenge, .sample_us = now,
        .state = drive.state, .reason = drive.reason, .posture = drive.posture,
    };
    stackoma_actuators_measure(&parts, now, &status);
    uint8_t bytes[STACKOMA_STATUS_BYTES];
    stackoma_encode_status(&status, bytes);
    stackoma_link_send(bytes, sizeof(bytes));
    if (log) {
        printf("STACKOMA CHASSIS STATUS state=%u reason=%u sequence=%" PRIu32
               " valid=0x%x faults=0x%x sensors=0x%x posture=%u"
               " crpm=%d,%d,%d,%d accel=%d,%d,%d"
#ifdef CONFIG_STACKOMA_SIMULATOR
               " guided=1 park=1"
#endif
               "\n",
               status.state, status.reason, status.sequence, status.wheel_valid, status.wheel_fault,
               status.sensor_flags, status.posture, status.speed_crpm[0], status.speed_crpm[1],
               status.speed_crpm[2], status.speed_crpm[3], status.accel[0], status.accel[1], status.accel[2]);
    }
}

void app_main(void) {
    setvbuf(stdout, NULL, _IONBF, 0);
    const esp_err_t radio = stackoma_link_open();
#ifdef CONFIG_STACKOMA_SIMULATOR
    stackoma_lock(&drive, STACKOMA_REASON_BOOT, stackoma_nonce());
    const char *transport = "simulated-peer";
    puts("STACKOMA CHASSIS GUIDED ARC v1");
#else
    stackoma_lock(&drive, STACKOMA_REASON_HARDWARE_LOCK, stackoma_nonce());
    const char *transport = "esp-now";
#endif
    stackoma_actuators_open(&parts);
    printf("STACKOMA CHASSIS BOOT transport=%s link=%s pwm=%u imu=%u uart1=%u uart2=%u\n",
           transport, esp_err_to_name(radio), parts.pwm_ready, parts.imu_ready, parts.wheel_bus[0], parts.wheel_bus[1]);

    TickType_t tick = xTaskGetTickCount();
    int64_t send_at = 0, log_at = 0;
    for (;;) {
        stackoma_link_pump(NULL);
        int64_t now = esp_timer_get_time();
        if (stackoma_expire(&drive, now, stackoma_nonce())) stop_motion();
        stackoma_actuators_sample(&parts, now);
        if (stackoma_is_armed(&drive) && !stackoma_actuators_ready(&parts, now)) {
            stackoma_lock(&drive, STACKOMA_REASON_PERIPHERAL, stackoma_nonce());
            stop_motion();
        }
        stackoma_packet_t packet;
        while (stackoma_link_receive(&packet)) accept_packet(&packet, esp_timer_get_time());
        now = esp_timer_get_time();
        if (stackoma_expire(&drive, now, stackoma_nonce())) stop_motion();

        if (publish_now || now >= send_at) {
            const bool log = publish_now || now >= log_at;
            publish_status(now, log);
            publish_now = false;
            send_at = now + STATUS_US;
            if (log) log_at = now + LOG_US;
        }
        xTaskDelayUntil(&tick, pdMS_TO_TICKS(CONTROL_MS));
    }
}
