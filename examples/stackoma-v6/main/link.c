// SPDX-License-Identifier: MIT
#include "link.h"
#include <stdio.h>
#include <string.h>
#include "driver/uart.h"
#include "esp_random.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "stackoma-profile.h"

#ifndef CONFIG_STACKOMA_SIMULATOR
#include "esp_event.h"
#include "esp_netif.h"
#include "esp_now.h"
#include "esp_wifi.h"
#include "nvs.h"
#include "nvs_flash.h"
#endif

static QueueHandle_t received;
static bool console_open, link_open;
static char input[128];
static size_t input_length;
static bool overflow;
static const char command_prefix[] = "STACKOMA ";

uint32_t stackoma_nonce(void) {
    const uint32_t value = esp_random();
    return value ? value : 1;
}

static void enqueue(const uint8_t *bytes, size_t length) {
    if (!length || length > STACKOMA_STATUS_BYTES) return;
    stackoma_packet_t packet = { .length = length };
    memcpy(packet.bytes, bytes, length);
    xQueueSend(received, &packet, 0);
}

#ifdef CONFIG_STACKOMA_SIMULATOR
static const char radio_prefix[] = "~AIESP_RADIO:";

static int hex_value(char ch) {
    if (ch >= '0' && ch <= '9') return ch - '0';
    if (ch >= 'a' && ch <= 'f') return ch - 'a' + 10;
    if (ch >= 'A' && ch <= 'F') return ch - 'A' + 10;
    return -1;
}

static void receive_hex(const char *hex, size_t length) {
    uint8_t bytes[STACKOMA_STATUS_BYTES];
    if (!length || length > sizeof(bytes) * 2 || length % 2) return;
    for (size_t index = 0; index < length / 2; ++index) {
        const int hi = hex_value(hex[index * 2]), lo = hex_value(hex[index * 2 + 1]);
        if (hi < 0 || lo < 0) return;
        bytes[index] = (hi << 4) | lo;
    }
    enqueue(bytes, length / 2);
}
#else
static uint8_t peer_mac[ESP_NOW_ETH_ALEN];

static void radio_receive(const esp_now_recv_info_t *info, const uint8_t *bytes, int length) {
    if (length > 0 && memcmp(info->src_addr, peer_mac, sizeof(peer_mac)) == 0) enqueue(bytes, length);
}

static bool read_blob(nvs_handle_t data, const char *key, void *value, size_t length) {
    size_t actual = length;
    return nvs_get_blob(data, key, value, &actual) == ESP_OK && actual == length;
}

static esp_err_t open_radio(void) {
    esp_err_t err = nvs_flash_init();
    if (err != ESP_OK) return err;
    nvs_handle_t data;
    err = nvs_open("stackoma", NVS_READONLY, &data);
    if (err != ESP_OK) return err;

    uint8_t pmk[ESP_NOW_KEY_LEN];
    esp_now_peer_info_t peer = { .ifidx = WIFI_IF_STA, .encrypt = true };
    const bool provisioned = read_blob(data, "peer_mac", peer_mac, sizeof(peer_mac)) &&
                             read_blob(data, "pmk", pmk, sizeof(pmk)) &&
                             read_blob(data, "lmk", peer.lmk, sizeof(peer.lmk)) &&
                             nvs_get_u8(data, "channel", &peer.channel) == ESP_OK;
    nvs_close(data);
    static const uint8_t zero_mac[ESP_NOW_ETH_ALEN];
    if (!provisioned || (peer_mac[0] & 1) || memcmp(peer_mac, zero_mac, sizeof(peer_mac)) == 0 ||
        peer.channel == 0 || peer.channel > 13) return ESP_ERR_INVALID_STATE;
    memcpy(peer.peer_addr, peer_mac, sizeof(peer_mac));

    wifi_init_config_t wifi = WIFI_INIT_CONFIG_DEFAULT();
    if ((err = esp_netif_init()) != ESP_OK ||
        (err = esp_event_loop_create_default()) != ESP_OK ||
        (err = esp_wifi_init(&wifi)) != ESP_OK ||
        (err = esp_wifi_set_storage(WIFI_STORAGE_RAM)) != ESP_OK ||
        (err = esp_wifi_set_mode(WIFI_MODE_STA)) != ESP_OK ||
        (err = esp_wifi_start()) != ESP_OK ||
        (err = esp_wifi_set_channel(peer.channel, WIFI_SECOND_CHAN_NONE)) != ESP_OK ||
        (err = esp_now_init()) != ESP_OK) return err;

    err = esp_now_set_pmk(pmk);
    memset(pmk, 0, sizeof(pmk));
    if (err == ESP_OK) err = esp_now_add_peer(&peer);
    memset(peer.lmk, 0, sizeof(peer.lmk));
    return err == ESP_OK ? esp_now_register_recv_cb(radio_receive) : err;
}
#endif

esp_err_t stackoma_link_open(void) {
    esp_err_t err = uart_driver_install(UART_NUM_0, 512, 0, 0, NULL, 0);
    if (err != ESP_OK) return err;
    console_open = true;
    uart_set_rx_full_threshold(UART_NUM_0, 32);
    uart_set_rx_timeout(UART_NUM_0, 2);
    received = xQueueCreate(8, sizeof(stackoma_packet_t));
    if (!received) return ESP_ERR_NO_MEM;
#ifndef CONFIG_STACKOMA_SIMULATOR
    err = open_radio();
#endif
    link_open = err == ESP_OK;
    return err;
}

static void handle_line(stackoma_console_t console) {
    if (input_length && input[input_length - 1] == '\r') --input_length;
    input[input_length] = '\0';
#ifdef CONFIG_STACKOMA_SIMULATOR
    const size_t prefix = sizeof(radio_prefix) - 1;
    if (link_open && input_length > prefix && memcmp(input, radio_prefix, prefix) == 0) {
        receive_hex(input + prefix, input_length - prefix);
        return;
    }
#endif
    const size_t command = sizeof(command_prefix) - 1;
    if (console && input_length > command && memcmp(input, command_prefix, command) == 0) {
        console(input + command);
    }
}

void stackoma_link_pump(stackoma_console_t console) {
    if (!console_open) return;
    uint8_t bytes[256];
    int length = uart_read_bytes(UART_NUM_0, bytes, sizeof(bytes), 0);
    for (int index = 0; index < length; ++index) {
        const uint8_t ch = bytes[index];
        if (ch == '\n') {
            if (!overflow) handle_line(console);
            input_length = 0;
            overflow = false;
        } else if (input_length >= sizeof(input) - 1 || (ch != '\r' && (ch < 32 || ch > 126))) {
            overflow = true;
        } else if (!overflow) {
            input[input_length++] = ch;
        }
    }
}

bool stackoma_link_receive(stackoma_packet_t *packet) {
    return received && xQueueReceive(received, packet, 0) == pdTRUE;
}

bool stackoma_link_send(const uint8_t *bytes, size_t length) {
    if (!link_open || !length || length > STACKOMA_STATUS_BYTES) return false;
#ifdef CONFIG_STACKOMA_SIMULATOR
    static const char hex[] = "0123456789abcdef";
    char line[sizeof(radio_prefix) - 1 + STACKOMA_STATUS_BYTES * 2 + 1];
    size_t cursor = sizeof(radio_prefix) - 1;
    memcpy(line, radio_prefix, cursor);
    for (size_t index = 0; index < length; ++index) {
        line[cursor++] = hex[bytes[index] >> 4];
        line[cursor++] = hex[bytes[index] & 15];
    }
    line[cursor++] = '\n';
    return fwrite(line, 1, cursor, stdout) == cursor;
#else
    return esp_now_send(peer_mac, bytes, length) == ESP_OK;
#endif
}
