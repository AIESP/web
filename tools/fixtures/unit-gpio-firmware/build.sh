#!/bin/sh
# Internal freestanding Xtensa fixture. Register contract: ESP-IDF v5.5.1.
set -eu
cd "$(dirname "$0")"
: "${XTENSA_GCC:=xtensa-esp32s3-elf-gcc}"
: "${PYTHON:=python3}"
"$XTENSA_GCC" -mabi=call0 -Os -ffreestanding -fno-builtin -fno-pic -fno-use-linker-plugin -mtext-section-literals -nostdlib -Wl,--build-id=none -Wl,-T,link.ld start.S probe.c -o probe.elf
"$PYTHON" -m esptool --chip esp32s3 elf2image --flash-size 16MB -o probe.bin probe.elf
"$XTENSA_GCC" -DDEFAULT_RELAY=1 -mabi=call0 -Os -ffreestanding -fno-builtin -fno-pic -fno-use-linker-plugin -mtext-section-literals -nostdlib -Wl,--build-id=none -Wl,-T,link.ld start.S probe.c -o probe-relay.elf
"$PYTHON" -m esptool --chip esp32s3 elf2image --flash-size 16MB -o probe-relay.bin probe-relay.elf
