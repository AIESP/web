# Tab5 C145: ILI9881C and ST7121 digital runtimes

Tab5 has two explicitly selected ESP32-P4 profiles, each with 16 MiB Flash,
32 MiB PSRAM and virtual revision 1.0 (the rev < 3 ABI):

| Catalog product | Board | Selected physical batch |
| --- | --- | --- |
| `m5stack-c145` | `m5stack-tab5` | Original ILI9881C + GT911; identity and default selection unchanged |
| `m5stack-c145-st7121` | `m5stack-tab5-st7121` | C145 ST7121 display with FW1 touch protocol at `0x55` |

Choose **M5Stack → Core 系列 → M5Stack Tab5 · C145 ST7121批次** for the
ST7121 batch. It is a runnable hardware choice, not a visual preview or a new
manufacturer SKU. Both products reuse the existing C145 model and documented
connector facts. Firmware contents or hashes never switch the selected batch.
ST7123 remains unsupported; the ST profile does not impersonate Goodix or add a
GT911 address alias. Factory entries, including the ST product's explicitly shared
C145 firmware catalog, remain unverified trials. Exact-image display acceptance
below does not establish complete factory, Linux or physical-hardware compatibility.

The earlier [blocker audit](m5stack-tab5-runtime-blockers-20261126.md) and core
baseline `905e9eb7f74c309040a5201aa279e907b70c8b83` remain historical records.
Their missing DSI/DMA features and original-image failures are superseded only
where the implementation and evidence below say so. The original ILI source
contract is M5Tab5-UserDemo
[`fe8aa051beb9385468f7e46b909e764169df3f7a`](https://github.com/m5stack/M5Tab5-UserDemo/blob/fe8aa051beb9385468f7e46b909e764169df3f7a/platforms/tab5/components/m5stack_tab5/m5stack_tab5.c),
M5GFX [`28d47949bdc84f30881623476f555398e2194313`](https://github.com/m5stack/M5GFX/tree/28d47949bdc84f30881623476f555398e2194313)
and ESP-IDF v5.4.2.
[Earlier clock/LDO/PHY/DMA source receipts](evidence/m5stack-tab5-dsi-20261126/source-receipts.json)
retain URLs, fetch times, byte counts and SHA-256 values. The Linux image audited
below uses ESP-IDF **v5.5.3**, commit
[`2c211b236707889e8400c4dc5644dd5c4ee071e0`](https://github.com/espressif/esp-idf/tree/2c211b236707889e8400c4dc5644dd5c4ee071e0);
its register and driver behavior is checked against that version separately.

| Layer | Implemented path | Limit |
| --- | --- | --- |
| PHY | Host `0x500A0000`; test address on falling TESTCLK, data on rising TESTCLK; programmed PLL, lane stop/ULPS status | Ideal 32-cycle lock transition; no analog signal integrity or silicon PLL calibration |
| Supply/clocks | PMU VO3 nominal 2500 mV selector and XPD; SYSCLK/PHY/DPI gates and digital reset | No analog charging, rail transients or brownout timing |
| DCS | Virtual channel 0; short/long packet FIFO; separate ILI `ff 98 81 page` and ST `60 71 21 page` vendor pages; sleep/on/off and panel-specific MADCTL | Vendor analog/gamma writes do not simulate optical behavior; unknown reads remain unsupported |
| Pixel stream | DW-GDMA at `0x50081000` reads actual guest memory/64-byte LLIs into DSI destination `0x50105000`; bridge `0x500A0800` publishes complete frames | SAR/STATUS advance only with timed memory reads; service payload bounded to 256 KiB; no CSI/ISP, ECC injection or calibrated AXI arbitration |
| DMA continuation | Interrupt generation/propagation/masks/W1C, LLI writeback and software rearm; source/destination automatic reload (`CFG0=5`) continues without ISR rearm | Only supported memory-to-DSI block/list modes; suspend, disable, abort, reset and lost clocks cannot publish an incomplete frame |
| Drawing | Shared DMA2D at `0x50088000` and PPA at `0x50087000` use the P4 MMU-backed DMA view | Supported copy/PPA operations only; unsupported conversions refused; 32 MiB service-pass bound |
| Board I²C/reset | PI4IO `0x43/0x44` and the selected touch endpoint share physical SDA31/SCL32 across hardware-controller and GPIO bit-bang access; LCD reset P4, touch reset P5 | Resolved open-drain GPIO levels, shared pointer/report state and reset NACKs; no analog pull-up/rise-time model |
| ILI touch | GT911 at `0x14`, ready/count `0x814E`, coordinates `0x8150`, report acknowledgement and GPIO23 level | One contact, ideal 10 ms scanning; no programmable address strap or full Goodix firmware/configuration |
| ST touch | ST at `0x55`, FW1, BE16 pointers, one advertised contact and 7-byte report; final-coordinate read acknowledges GPIO23 active-low IRQ | One contact, ideal 10 ms scanning; revision bytes unknown/zero; no proximity, gestures, multitouch or ST7123 acceptance |
| Visibility | GPIO22 or routed LEDC backlight, panel sleep/off/reset and DSI link state; P4 static-duty START/latch semantics | No calibrated brightness curve or general LEDC fade/ramp implementation |

The ST panel follows the pinned
[M5GFX ST7121 profile](https://github.com/m5stack/M5GFX/blob/28d47949bdc84f30881623476f555398e2194313/src/lgfx/v1/platforms/esp32p4/Panel_ST7121.hpp)
and the image's
[vendored ST7121 driver](https://github.com/tsuyoshi-otake/m5stack-tab5-linux/blob/a378170a4230562b7981fca39e4f1c7f013e9170/linux/boot-shim/components/esp_lcd_st7121/esp_lcd_st7121.c).
Its MADCTL GS/SS mirror bits are 0/1 and BGR is bit 3. This driver configures
16-bit RGB565 DPI without a COLMOD write: the profile accepts the DSI bridge's
normalized RGB565 stream without fabricating a COLMOD reset readback. Explicit
unsupported pixel-mode requests still fail.

The [Linux DTS](https://github.com/tsuyoshi-otake/m5stack-tab5-linux/blob/a378170a4230562b7981fca39e4f1c7f013e9170/linux/dts/esp32p4-tab5.dts)
uses `i2c-gpio` on SDA31/SCL32 with a 5 µs delay. Its
[GPIO direction writes](https://github.com/tsuyoshi-otake/m5stack-tab5-linux/blob/a378170a4230562b7981fca39e4f1c7f013e9170/linux/tab5/0097-gpio-esp32p4-single-bit-direction.patch)
now reach the same endpoints used by the shim's hardware I²C controller.
The [kernel touch driver](https://github.com/tsuyoshi-otake/m5stack-tab5-linux/blob/a378170a4230562b7981fca39e4f1c7f013e9170/linux/tab5/0096-touchscreen-st7123.patch)
name covers both FW1 and FW3, but this profile advertises FW1 only. No-touch idle
keeps INT high with no pending empty report; contact and release produce reports,
and reading their final coordinate byte clears INT. This corrects the earlier
idle-low state that could precede Linux's falling-edge IRQ registration. It follows
the idle/report/read-ack sequence in the
[Sitronix TDDI V01.11 protocol](https://dl.espressif.com/AE/esp-iot-solution/ST7123%2BTDDI%2BInterface%2BProtocol%2BV01.11.pdf),
pages 5 and 18. Actual RV32 GPIO-I²C tests cover idle, Linux-style probe, press,
release and acknowledgement; browser evdev and reset acceptance are recorded below.

The original ILI tests in `esp32p4/tests/tab5.rs` execute RV32 instructions to generate all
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
original ILI SRAM diagnostic acceptance, retained separately from the ST7121
Linux-image results below.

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

The earlier real Chromium Worker check using the unchanged image returned
`7.2.11` for `uname -r` and `0-1` for
`cat /sys/devices/system/cpu/online`. Separate 25-, 205- and 24-byte command
submissions returned their exact generated result lines, covering short input,
four USB packets and a following command without reset. The result token was
constructed by `printf` and was absent from the submitted text, so terminal
echo alone could not pass. Unit tests also drain 150 bytes as 64/64/22-byte
packets, clearing each interrupt before reading its count, and retain the
existing Arduino HWCDC packet test. The original BIN remains unchanged and is
not distributed with this platform.

## Linux v0.7.1: exact-image display acceptance

The caller-supplied `m5stack-tab5-linux-smp-v0.7.1-16mb.bin` is a complete
16,777,216-byte image, SHA-256
`13ef3e8e19c25de30932edcad8a801d0ea14216f64585f8c6a5bbf2eca6cdbab`.
It is unchanged, is not bundled or redistributed by this platform, and requires
explicit local import into `m5stack-c145-st7121`. Its boot log identifies boot-shim
`a378170a4230`; the source audit pins
[`a378170a4230562b7981fca39e4f1c7f013e9170`](https://github.com/tsuyoshi-otake/m5stack-tab5-linux/tree/a378170a4230562b7981fca39e4f1c7f013e9170).
This identifies the audited source and image, not a reproducible-build claim.
No image patch, app-direct bypass, substituted self-test or host-generated
framebuffer is used for the following results.

### Timed DMA and Linux handoff

The shim's
[`tab5_display.c`](https://github.com/tsuyoshi-otake/m5stack-tab5-linux/blob/a378170a4230562b7981fca39e4f1c7f013e9170/linux/boot-shim/main/tab5_display.c)
now runs its original scanout self-test on the explicitly selected ST7121 profile.
The native run reports 17 frame wraps in 300 ms with ISR continuation, stops after
interrupts are disabled, then reports **35 wraps in 600 ms after rearm**, exceeding
its required 30. These are guest observations of the DMA source register during
actual reads, not a host acknowledgement or progress value advanced by polling.
The subsequent `scanout_start_reload()` source/destination automatic-reload mode
continues scanning after Linux takes over. ESP-IDF v5.5.3
[`dw_gdma_types.h`](https://github.com/espressif/esp-idf/blob/2c211b236707889e8400c4dc5644dd5c4ee071e0/components/hal/include/hal/dw_gdma_types.h)
and
[`dw_gdma_ll.h`](https://github.com/espressif/esp-idf/blob/2c211b236707889e8400c4dc5644dd5c4ee071e0/components/hal/esp32p4/include/hal/dw_gdma_ll.h)
define and program these RELOAD fields. The model paces memory consumption from
guest cycles and programmed DPI totals; average scanout timing does not establish
physical AXI burst/FIFO phase or signal-level timing accuracy.

### LEDC backlight

The shim leaves the LEDC gamma RAM in the ordinary static-duty form used by
ESP-IDF v5.5.3
[`ledc.c`](https://github.com/espressif/esp-idf/blob/2c211b236707889e8400c4dc5644dd5c4ee071e0/components/esp_driver_ledc/src/ledc.c)
and
[`ledc_ll.h`](https://github.com/espressif/esp-idf/blob/2c211b236707889e8400c4dc5644dd5c4ee071e0/components/hal/esp32p4/include/hal/ledc_ll.h):
one range, one step, one cycle and zero scale (`0x00200003` for range 0).
The model recognizes that static configuration while continuing to reject
unsupported nonzero-scale/multiple-step fades. The
[Linux PWM driver](https://github.com/tsuyoshi-otake/m5stack-tab5-linux/blob/a378170a4230562b7981fca39e4f1c7f013e9170/linux/kernel-patches/0101-pwm-esp32p4-ledc.patch)
writes CONF0.PARA_UP before CONF1.DUTY_START. Both this order and the IDF order
now request a duty update that latches at the actual timer wrap and clears START.

P4 uses its 40 MHz adapter reference and the HP_SYS_CLKRST function-clock gate;
`LEDC_CONF` bit 31 only force-opens the register clock. The v5.5.3
[clock/reset register definition](https://github.com/espressif/esp-idf/blob/2c211b236707889e8400c4dc5644dd5c4ee071e0/components/soc/esp32p4/register/hw_ver1/soc/hp_sys_clkrst_reg.h)
and
[clock-tree constants](https://github.com/espressif/esp-idf/blob/2c211b236707889e8400c4dc5644dd5c4ee071e0/components/soc/esp32p4/include/soc/clk_tree_defs.h)
separately define the selected 40 MHz XTAL and 17.5 MHz RC_FAST sources; no
unsupported revision-specific clock split is inferred. In the unchanged image's
8.000-second native run, DUTY_R is `0x1320`, START is clear, backlight is active
and 291 complete DMA frames have arrived. GPIO-I²C activity no longer clears a
valid routed PWM backlight; reset or an invalid/absent PWM source still blanks it.

### Real browser framebuffer

A real Chromium production Worker runs the original Linux processes and their
`/dev/fb0` writes. Linux `dd`/`tr` commands produced three full-width horizontal
RGB565 bands: words `0xf8f8`, `0x0707` and `0x1f1f`, on rows 0–425, 426–851 and
852–1279. The final touch-corrected build paused at 40.72 guest seconds with 2,164
accepted frames (an earlier run recorded 83.46 seconds and 4,611 frames). Its
720×1280 RGBA capture was compared against all 921,600 expected pixels.
There were **zero mismatched bytes** across the 3,686,400-byte RGBA result;
actual and independently computed expected SHA-256 were both:

```text
ee3ef3b322ebd70b894d9a0792c2be3947ddd75c86662dd842ba78d6e5a469d4
```

The expected buffer is used only for comparison. Guest Linux framebuffer writes,
DMA reads, DSI completion and the modeled panel/backlight produce the captured
pixels. An initial black host surface or a static product photo does not satisfy
this check. This proves the exact image's full-frame Linux drawing path.
The touch-corrected build also passed Linux evdev press `(120,350)`, move
`(220,500)` and release through the real GPIO-I²C/controller path. A separate
platform reset cleared execution progress, repeated the unchanged shim self-test
and produced 133 fresh frames with 93,749 nonblack pixels at 5.24 guest seconds.
The ILI-only Worker diagnostic was rerun on that same WASM and passed its
full-frame, touch, reset and four negative cases.

For a fresh production WASM and caller-supplied original image, reproduce the
Linux checks with:

```sh
node tools/probe-tab5-linux.mjs --firmware "$TAB5_LINUX_BIN" --timeout-ms 240000
```

The probe verifies the input hash, runs ROM boot without stubs, obtains real USB
command results, compares every pixel, parses aligned RV32 evdev records in
press/move/release order and repeats boot after platform reset. It retains only
compact numeric/hash results, excluding serial credentials and framebuffer QR
captures. Bands are checked before touch because the running Linux UI can
legitimately redraw its framebuffer in response to input. The older ILI
Worker020 result alone does not establish ST7121 support. Physical hardware has not been validated. C6 networking,
camera/audio, RTC/IMU/current monitoring, charging, guest SD transport and USB
Host remain outside the accepted subset. Factory catalog entries retain trial
status.

### Preserved baseline failures

At baseline `905e9eb7f74c309040a5201aa279e907b70c8b83`, the same unchanged image
published zero accepted guest display frames. The ILI-only board attached GT911
at `0x14`, whereas the shim probed ST at `0x55` and Goodix at `0x5d`; the model
correctly did not invent either identity. Its DMA also lacked timed SAR progress
and rejected source/destination automatic reload. Those failures explain the
original audit; they do not describe the current ST7121 profile. The original ILI
profile still keeps its genuine `0x14` identity, and no claim is made that this
ST7121 image is a verified ILI-batch firmware.

The shim's
[`tab5_board.c`](https://github.com/tsuyoshi-otake/m5stack-tab5-linux/blob/a378170a4230562b7981fca39e4f1c7f013e9170/linux/boot-shim/main/tab5_board.c)
resets GPIO23 with its pull-up before TP_RST. The
[pinned manufacturer BSP](https://github.com/m5stack/M5Tab5-UserDemo/blob/fe8aa051beb9385468f7e46b909e764169df3f7a/platforms/tab5/components/m5stack_tab5/m5stack_tab5.c)
also probes Goodix's `0x14` backup address. Programmable GT911 address strapping,
analog pull contention and alternate panel identities remain unimplemented;
adding an address alias is not used to conceal those limits.

The [curated validation receipt](tab5-st7121-validation-20261208.json) binds the
unchanged firmware, production WASM and local check results. The
[paired CPU receipt](tab5-st7121-cpu-20261208.json) retains all five measured
pairs and both warmups for each of six workloads, including Pocket Tank.
Shared-host timing does not establish a universal performance guarantee.
