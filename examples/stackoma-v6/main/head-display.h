// SPDX-License-Identifier: MIT
#ifndef STACKOMA_HEAD_DISPLAY_H
#define STACKOMA_HEAD_DISPLAY_H

#include <stdbool.h>
#include <stdint.h>

bool stackoma_display_open(void);
void stackoma_display_status(bool seen, uint8_t state);

#endif
