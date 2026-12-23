// SPDX-License-Identifier: MIT
#include <inttypes.h>
#include <stdio.h>
#include <string.h>
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "head-display.h"
#include "link.h"
#include "stackoma-profile.h"

enum { INTENT_US = 50000, STATUS_FRESH_US = 350000, DEMO_US = 2400000,
       FORWARD_US = 10000000, ARM_TIMEOUT_US = 5000000, ARC_LEASE_US = 2000000 };
typedef enum { HEAD_IDLE, HEAD_ARM, HEAD_DRIVE, HEAD_STOP } head_stage_t;

static stackoma_status_t status;
static uint32_t session, sequence, first_request;
static int64_t last_status_us, stage_until_us, next_send_us, drive_duration_us;
static uint8_t drive_posture;
static int16_t drive_speed, drive_yaw;
#ifdef CONFIG_STACKOMA_SIMULATOR
enum { GUIDED_LIMIT_US = 600000000 };
static bool guided, climbing, parking;
static int64_t guided_until_us;

// Strict, bounded decimal input. The test runner renews steering using the
// measured vehicle pose. Missing updates cause a normal stop in guest time.
static bool read_yaw(const char *input, int16_t *out) {
    const bool negative = *input == '-';
    if (negative) ++input;
    if (!*input) return false;
    int value = 0;
    for (; *input; input++) {
        if (*input < '0' || *input > '9') return false;
        value = value * 10 + *input - '0';
        if (value > STACKOMA_MAX_YAW_MRAD_S) return false;
    }
    *out = negative ? -value : value;
    return true;
}
#endif
static head_stage_t stage;

static void begin(head_stage_t next, int64_t until) {
    stage = next;
    stage_until_us = until;
    next_send_us = 0;
    first_request = 0;
#ifdef CONFIG_STACKOMA_SIMULATOR
    parking = false;
#endif
}

static void command(const char *value) {
    const int64_t now = esp_timer_get_time();
    if (strcmp(value, "STOP") == 0) {
        begin(HEAD_STOP, now + ARM_TIMEOUT_US);
        puts("STACKOMA HEAD STOP requested");
#ifdef CONFIG_STACKOMA_SIMULATOR
    } else if (strcmp(value, "PARK") == 0) {
        begin(HEAD_STOP, now + ARM_TIMEOUT_US);
        parking = true;
        puts("STACKOMA HEAD PARK requested");
    } else if (strncmp(value, "STEER ", 6) == 0) {
        int16_t yaw;
        if (stage == HEAD_DRIVE && guided && now < stage_until_us && read_yaw(value + 6, &yaw)) {
            drive_yaw = yaw;
            stage_until_us = now + ARC_LEASE_US;
            if (stage_until_us > guided_until_us) stage_until_us = guided_until_us;
        }
    } else if (strcmp(value, "FORWARD") == 0 || strcmp(value, "DEMO") == 0 ||
               strcmp(value, "LEFT") == 0 || strcmp(value, "RIGHT") == 0 ||
               strcmp(value, "REVERSE") == 0 || strncmp(value, "ARC ", 4) == 0 ||
               strncmp(value, "CLIMB ", 6) == 0) {
        if (stage != HEAD_IDLE) {
            puts("STACKOMA HEAD busy; stop first");
            return;
        }
        const bool demo = strcmp(value, "DEMO") == 0;
        climbing = strncmp(value, "CLIMB ", 6) == 0;
        guided = climbing || strncmp(value, "ARC ", 4) == 0;
        drive_yaw = strcmp(value,"LEFT") == 0 ? 255 : (strcmp(value,"RIGHT") == 0 ? -255 : 0);
        if (guided && !read_yaw(value + (climbing ? 6 : 4), &drive_yaw)) {
            puts("STACKOMA HEAD invalid arc");
            return;
        }
        drive_speed = guided || drive_yaw ? STACKOMA_ARC_MM_S : (strcmp(value,"REVERSE") == 0 ? -100 : 100);
        drive_duration_us = guided ? ARC_LEASE_US : (demo ? DEMO_US : FORWARD_US);
        drive_posture = demo ? 1 : 0;
        begin(HEAD_ARM, now + ARM_TIMEOUT_US);
        printf("STACKOMA HEAD %s requested\n", value);
    } else if (strcmp(value, "CUT") == 0) {
        begin(HEAD_IDLE, 0);
        puts("STACKOMA HEAD CUT lease refresh stopped");
#endif
    } else if (strcmp(value, "HELP") == 0) {
#ifdef CONFIG_STACKOMA_SIMULATOR
        puts("STACKOMA HEAD GUIDED ARC v1");
        puts("STACKOMA HEAD PARK v1");
        puts("STACKOMA HEAD commands: STACKOMA FORWARD | REVERSE | LEFT | RIGHT | DEMO | ARC <mrad/s> | CLIMB <mrad/s> | STEER <mrad/s> | PARK | STOP | CUT | HELP");
#else
        puts("STACKOMA HEAD commands: STACKOMA STOP | STACKOMA HELP");
#endif
    }
}

static bool at_rest(const stackoma_status_t *value) {
    if (value->wheel_valid != 0x0f || value->wheel_fault) return false;
    for (unsigned wheel = 0; wheel < STACKOMA_WHEELS; ++wheel) {
        if (value->speed_crpm[wheel] > 100 || value->speed_crpm[wheel] < -100) return false;
    }
    return true;
}

static void receive(const stackoma_packet_t *packet, int64_t now) {
    stackoma_status_t sample;
    if (!stackoma_decode_status(packet->bytes, packet->length, &sample) || !sample.challenge) return;
    if (status.challenge == sample.challenge && last_status_us) {
        const uint32_t age = sample.sample_us - status.sample_us;
        if (!age || age >= UINT32_C(0x80000000)) return;
    }
    const bool changed = !last_status_us || status.state != sample.state || status.reason != sample.reason;
    status = sample;
    last_status_us = now;
    if (changed) {
        printf("STACKOMA HEAD STATUS state=%u reason=%u sequence=%" PRIu32 " valid=0x%x sensors=0x%x\n",
               status.state, status.reason, status.sequence, status.wheel_valid, status.sensor_flags);
    }
    const bool confirmed = first_request && status.session == session && status.sequence >= first_request;
    if (stage == HEAD_ARM && confirmed && status.state == STACKOMA_ARMED_IDLE) {
        begin(HEAD_DRIVE, now + drive_duration_us);
#ifdef CONFIG_STACKOMA_SIMULATOR
        guided_until_us = now + GUIDED_LIMIT_US;
#endif
        puts("STACKOMA HEAD ARM confirmed");
    } else if (stage == HEAD_DRIVE && (status.session != session || status.state == STACKOMA_LOCKED ||
                                     status.state == STACKOMA_DISARMED)) {
        begin(HEAD_IDLE, 0);
        puts("STACKOMA HEAD drive interrupted; rearm required");
    } else if (stage == HEAD_STOP && confirmed && status.state == STACKOMA_DISARMED && at_rest(&status)) {
#ifdef CONFIG_STACKOMA_SIMULATOR
        if (parking) {
            // An older chassis understands the stop flag, but cannot park.
            if (status.reason != STACKOMA_REASON_STOP || status.posture != STACKOMA_PARK_POSE ||
                status.sensor_flags != (STACKOMA_IMU_VALID | STACKOMA_PWM_ACK)) return;
            begin(HEAD_IDLE, 0);
            puts("STACKOMA HEAD PARK confirmed by wheel feedback");
            return;
        }
#endif
        begin(HEAD_IDLE, 0);
        puts("STACKOMA HEAD STOP confirmed by wheel feedback");
    }
}

static void send_intent(int64_t now, bool live) {
    if (stage == HEAD_IDLE) return;
    if (now >= stage_until_us) {
        if (stage == HEAD_DRIVE) begin(HEAD_STOP, now + ARM_TIMEOUT_US);
        else {
            begin(HEAD_IDLE, 0);
            puts("STACKOMA HEAD command timed out; rearm required");
            return;
        }
    }
    if (stage == HEAD_DRIVE && !live) {
        begin(HEAD_IDLE, 0);
        puts("STACKOMA HEAD link expired; rearm required");
        return;
    }
    if (!live || now < next_send_us) return;
    if (stage == HEAD_ARM && (!at_rest(&status) || status.sensor_flags != (STACKOMA_IMU_VALID | STACKOMA_PWM_ACK))) return;
    if (stage == HEAD_STOP && first_request && status.session == session && status.sequence >= first_request &&
        status.state == STACKOMA_DISARMED) return;

    stackoma_intent_t intent = {
        .session = session, .sequence = ++sequence, .challenge = status.challenge, .lease_ms = STACKOMA_MAX_LEASE_MS,
        .flags = stage == HEAD_ARM ? STACKOMA_ARM : (stage == HEAD_STOP ? STACKOMA_STOP : 0),
        .vx_mm_s = stage == HEAD_DRIVE ? drive_speed : 0, .posture = stage == HEAD_DRIVE ? drive_posture : 0,
        .yaw_mrad_s = stage == HEAD_DRIVE ? drive_yaw : 0,
    };
#ifdef CONFIG_STACKOMA_SIMULATOR
    if (stage == HEAD_DRIVE && climbing) intent.wheel_mode = STACKOMA_CLIMB_MODE;
    if (stage == HEAD_STOP && parking) intent.posture = STACKOMA_PARK_POSE;
#endif
    uint8_t bytes[STACKOMA_INTENT_BYTES];
    stackoma_encode_intent(&intent, bytes);
    if (stackoma_link_send(bytes, sizeof(bytes)) && !first_request) first_request = intent.sequence;
    next_send_us = now + INTENT_US;
}

void app_main(void) {
    setvbuf(stdout, NULL, _IONBF, 0);
    session = stackoma_nonce();
    const esp_err_t radio = stackoma_link_open();
    const bool display = stackoma_display_open();
#ifdef CONFIG_STACKOMA_SIMULATOR
    const char *transport = "simulated-peer";
#else
    const char *transport = "esp-now";
#endif
    printf("STACKOMA HEAD BOOT transport=%s link=%s lcd=%u\n", transport, esp_err_to_name(radio), display);
#ifdef CONFIG_STACKOMA_SIMULATOR
    puts("STACKOMA HEAD MANUAL FORWARD available");
    puts("STACKOMA HEAD GUIDED ARC v1");
    puts("STACKOMA HEAD PARK v1");
#endif

    for (;;) {
        stackoma_link_pump(command);
        const int64_t now = esp_timer_get_time();
        stackoma_packet_t packet;
        while (stackoma_link_receive(&packet)) receive(&packet, now);
        const bool live = last_status_us && now - last_status_us < STATUS_FRESH_US;
        send_intent(now, live);
        if (display) stackoma_display_status(live, status.state);
        vTaskDelay(pdMS_TO_TICKS(10));
    }
}
