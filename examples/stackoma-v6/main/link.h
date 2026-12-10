// SPDX-License-Identifier: MIT
#ifndef STACKOMA_LINK_H
#define STACKOMA_LINK_H

#include "esp_err.h"
#include "protocol.h"

typedef struct {
    uint8_t length;
    uint8_t bytes[STACKOMA_STATUS_BYTES];
} stackoma_packet_t;

typedef void (*stackoma_console_t)(const char *command);

esp_err_t stackoma_link_open(void);
void stackoma_link_pump(stackoma_console_t console);
bool stackoma_link_receive(stackoma_packet_t *packet);
bool stackoma_link_send(const uint8_t *bytes, size_t length);
uint32_t stackoma_nonce(void);

#endif
