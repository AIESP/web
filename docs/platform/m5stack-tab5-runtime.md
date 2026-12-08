# Tab5 C145: ILI9881C + GT911 digital runtime

The `m5stack-tab5` board runs the ESP32-P4 main controller with 16 MiB Flash,
32 MiB PSRAM and a rev < 3 virtual ABI. It selects the **ILI9881C + GT911 batch**.
ST7121/ST7123 are separate physical variants and are not identified as Goodix or
enabled by this profile. No factory-image or physical-hardware acceptance is claimed.

The earlier [blocker audit](m5stack-tab5-runtime-blockers-20261126.md) remains a
historical baseline. Its missing DSI/DMA blocks are implemented in this revision;
its hardware batch distinctions, official source hashes and unverified analog
boundaries remain relevant. The source contract is M5Tab5-UserDemo
`fe8aa051beb9385468f7e46b909e764169df3f7a`, M5GFX
`28d47949bdc84f30881623476f555398e2194313` and ESP-IDF v5.4.2.
[Additional clock/LDO/PHY/DMA source receipts](evidence/m5stack-tab5-dsi-20261126/source-receipts.json)
retain actual URLs, fetch timestamps, byte counts and SHA-256 values.

| Layer | Implemented path | Limit |
| --- | --- | --- |
| PHY | Host 0x500A0000; test address on falling TESTCLK, data on rising TESTCLK; programmed PLL, lane stop/ULPS status | Ideal 32-cycle lock transition; no analog signal integrity or silicon PLL calibration |
| Supply/clocks | PMU VO3 nominal 2500 mV selector and XPD; SYSCLK/PHY/DPI gates and digital reset | No analog charging, rail transients or brownout timing |
| DCS | Virtual channel 0; short/long packet FIFO, ILI9881C page selection, base-page sleep/on/off/COLMOD/MADCTL | Vendor analog/gamma registers are accepted without optical simulation; unknown read replies are unsupported |
| Pixel stream | DW-GDMA at 0x50081000 consumes actual 64-byte LLIs and guest PSRAM; fixed destination 0x50105000; bridge 0x500A0800 publishes completed frames | Memory-to-DSI flow, bounded descriptors/bytes; no CSI/ISP, ECC injection or arbitration timing |
| Drawing | Shared DMA2D at 0x50088000 and PPA at 0x50087000 use the P4 MMU-backed DMA view | Supported shared copy/PPA operations only; unsupported conversions are refused; 32 MiB service-pass bound |
| Board | PI4IO 0x43/0x44 on physical SDA31/SCL32, LCD reset P4 and touch reset P5 | LCD reset releases through input pull-up, not a fabricated high output; charging/USB/C6 nets are not emulated merely by register writes |
| Touch | GT911 at 0x14; ready/count 0x814E, coordinates 0x8150, report acknowledgement, GPIO23 level | Single contact, ideal 10 ms scanning; address strap changes and full Goodix configuration/firmware are not modeled |
| Visibility | Physical GPIO22 or routed LEDC backlight, panel sleep/off/reset and DSI link state | No calibrated optical brightness curve |

`esp32p4/tests/tab5.rs` executes original RV32 instructions to generate all
921,600 RGB565 pixels, copy the 1,843,200-byte drawing buffer through DMA2D,
then scan it through the DW descriptor and DSI bridge. The test compares all
pixels through a full-frame FNV hash and four distinct corners. A real GT911
I2C report is read by the guest and changes a pixel in its next DMA frame.
The negative probes cover wrong SDA, TP reset/NACK, bad DMA memory, invalid
LLI ownership, disabled LDO3, panel sleep, backlight and MCU reset. A host
framebuffer fixture cannot satisfy those guest instruction and DMA checks.
After link loss or panel reset, retained pixels remain hidden until a complete
fresh DMA frame arrives. Restoring the link, toggling the backlight or presenting
a short/invalid frame cannot revive stale output. Backlight changes on a still
active link retain the last complete frame.

Reproduce the native probes with:

```sh
cargo test -p esp32p4 --test tab5
```

After rebuilding the production WASM, `node tools/probe-tab5.mjs` runs the
same classes of guest operations through the platform API and actual worker,
checks a complete 720×1280 RGBA SHA-256, injects touch and checks the second
frame, then recreates the machine through platform reset. The 7,888-byte
original SRAM application is generated deterministically in memory by
`tools/fixtures/tab5-guest.mjs`; it is not an official binary or a ROM-boot test.
The diagnostic polls the read-only PHY lock before sending DCS commands.
Production Worker/WASM020 (`0cc18d96042c0b2707afbe3b80102cabcbdd6868fccfcc84504cabed8b3179a2`)
passed the complete-frame, touch, pause and reset checks. Four separately
generated faulty guests use SDA30, lose LDO3, supply an unmapped DMA source
or clear LLI validity; each publishes zero accepted panel frames and an
entirely black RGBA surface. The [actual Worker receipt](evidence/m5stack-p4-worker-20261126/tab5-worker020.json)
records exact guest, harness, fixture-module and Worker hashes. This remains
original SRAM diagnostic acceptance, with final released-batch verification separate.

Camera/CSI, ES8388/ES7210 audio, BMI270, RX8130CE, INA226, PMS150G/charging,
USB applications, the Tab5 SD socket and ESP-Hosted/C6 remain outside this
verified subset. The prepared TF card remains local when no verified guest
transport is attached. Official factory and UIFlow entries retain unverified
trial status and remote-only original download sources.

## Linux v0.7.1 USB console

The unchanged image identified below boots Linux 7.2.11 in NOMMU mode, brings
both HP cores online, mounts its squashfs root and starts `/sbin/init`. The shim
logs on UART0, but Linux uses USB Serial/JTAG (`ttyGS1`). Its two UART0 `U`
markers come from the kernel entry code; they are not a boot-failure message.
Select **USB** in the serial panel, or click **USB 有新输出** when it appears.
Sending a command uses that selected port.

The Linux [`esp32_acm` driver](https://github.com/tsuyoshi-otake/m5stack-tab5-linux/blob/a378170a4230562b7981fca39e4f1c7f013e9170/linux/kernel-patches/0000-esp32-serial-resurrect.patch)
clears the receive interrupt and reads OUT_EP1_ST before draining EP1. The model
previously returned zero there even with bytes waiting, so displayed boot output
and a host input acknowledgement did not establish an interactive console.
The shared USB peripheral now exposes its active packet's unread byte count at
`0x3c[22:16]`, ignoring writes to this read-only status. The offset, field and
access type match ESP-IDF **v5.5.3**, the shim's version:
[P4 hw_ver1 header](https://github.com/espressif/esp-idf/blob/v5.5.3/components/soc/esp32p4/register/hw_ver1/soc/usb_serial_jtag_reg.h),
[S3 header](https://github.com/espressif/esp-idf/blob/v5.5.3/components/soc/esp32s3/register/soc/usb_serial_jtag_reg.h).
Endpoint state and physical FIFO address fields remain unmodeled; this does not
implement USB OTG/Host.

A real Chromium worker using the unchanged image and candidate WASM
SHA-256 `221767576323da613982f16525e2a7cfb655a16624eed825dcaa9445085ed69c`
(9,336,788 bytes, local build) returned `7.2.11` for `uname -r` and `0-1` for
`cat /sys/devices/system/cpu/online`. Separate 25-, 205- and 24-byte command
submissions returned their exact generated result lines, covering short input,
four USB packets and a following command without reset. The result token was
constructed by `printf` and was absent from the submitted text, so terminal
echo alone could not pass. Unit tests also drain 150 bytes as 64/64/22-byte
packets, clearing each interrupt before reading its count, and retain the
existing Arduino HWCDC packet test. The original BIN remains unchanged and is
not distributed with this platform.

## Linux v0.7.1 display boundary

The caller-supplied `m5stack-tab5-linux-smp-v0.7.1-16mb.bin` is a complete
16,777,216-byte image, SHA-256
`13ef3e8e19c25de30932edcad8a801d0ea14216f64585f8c6a5bbf2eca6cdbab`.
Its boot log identifies boot-shim `a378170a4230`; the source audit pins
[`a378170a4230562b7981fca39e4f1c7f013e9170`](https://github.com/tsuyoshi-otake/m5stack-tab5-linux/tree/a378170a4230562b7981fca39e4f1c7f013e9170).
This identifies the audited source and image; it is not a reproducible-build
claim. The image is not bundled or modified by this platform.

Booting this image and initializing its screen are separate checks. Its
[`tab5_display.c`](https://github.com/tsuyoshi-otake/m5stack-tab5-linux/blob/a378170a4230562b7981fca39e4f1c7f013e9170/linux/boot-shim/main/tab5_display.c)
was brought up on an **ST7121** unit and also includes ST7123 and ILI9881C
branches. The current board remains the ILI9881C + GT911 batch. Source review
found two independent limits for the unchanged image:

| Layer | Exact source contract | Current model / consequence |
| --- | --- | --- |
| Batch detection | The shim's [`tab5_board.c`](https://github.com/tsuyoshi-otake/m5stack-tab5-linux/blob/a378170a4230562b7981fca39e4f1c7f013e9170/linux/boot-shim/main/tab5_board.c) probes ST712x at `0x55`, then GT911 at `0x5d`. It does not probe `0x14`. | The selected board attaches GT911 only at `0x14`, so the shim reports `display skipped`. No ST712x identity or second-address alias is fabricated to pass detection. |
| Reset and GT911 address | The shim calls `gpio_reset_pin(GPIO23)` before pulsing TP_RST. [ESP-IDF v5.5.3 `gpio_reset_pin`](https://github.com/espressif/esp-idf/blob/v5.5.3/components/esp_driver_gpio/src/gpio.c) enables the pull-up and disables output. [GT911 address selection](https://www.topwaydisplay.com/sites/default/files/2025-05/GT911.pdf) uses INT high for 7-bit `0x14`, low for `0x5d`. | The reset sequence does not explicitly drive INT low to select `0x5d`. Correct address-strapping support alone cannot justify adding a `0x5d` response for this image. The model still does not implement programmable strapping or analog pull contention. The [pinned manufacturer BSP](https://github.com/m5stack/M5Tab5-UserDemo/blob/fe8aa051beb9385468f7e46b909e764169df3f7a/platforms/tab5/components/m5stack_tab5/m5stack_tab5.c) uses the same reset pattern and probes the GT911 backup address `0x14`. |
| Scanout self-test and handoff | `scanout_self_test()` in the shim samples the DW-GDMA source-address register to count frame wraps, requiring at least 30 wraps in 600 ms after re-arm. Before Linux, `scanout_start_reload()` selects source and destination automatic reload. [IDF v5.5.3 `dw_gdma_types.h`](https://github.com/espressif/esp-idf/blob/v5.5.3/components/hal/include/hal/dw_gdma_types.h) defines RELOAD as 1; [`dw_gdma_ll.h`](https://github.com/espressif/esp-idf/blob/v5.5.3/components/hal/esp32p4/include/hal/dw_gdma_ll.h) writes it to both CFG0 fields. | [The current DW-GDMA model](../../esp32p4/src/dw_gdma.rs) supports contiguous direct blocks and linked lists, rejects CFG0 source/destination reload (`0x5` in the low nibble), and does not advance the source-address register during a block. Merely adding a truthful ST7121 touch identity would not satisfy this self-test; the shim keeps the backlight off on failure. Progress timing and continuous reload require separate implementation and actual-image validation. |

These are source-derived limits, not an ST7121 execution or hardware acceptance
result. The unchanged image currently yields zero accepted guest display frames.
The API may expose an initial 720×1280 black surface before any DMA frame arrives;
that surface is a placeholder and is not evidence of guest drawing. USB console
boot or command execution does not establish screen, touch, C6 networking or
complete Linux compatibility.
