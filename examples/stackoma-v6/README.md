# Stackoma V6 dual-controller firmware

This ESP-IDF project builds two applications from the same source tree. Select `esp32s3` for the StackChan CoreS3 head and `esp32` for the Core2 v1.1 chassis. The V6 assembly archive provides the CAD, parts list and wiring. The chassis-control document provides the roles, safety requirements and electrical interfaces used here. [V6 assembly](https://stackchan-v6-assembly.zhuzhe1983.chatgpt.site/) · [Chassis control design](https://stackchan-v6-assembly.zhuzhe1983.chatgpt.site/firmware/Core2_Chassis_Control.md)

## Build

Activate ESP-IDF **v5.5.3** and run these commands from this directory. Each target uses a separate build directory and configuration.

```sh
mkdir -p build/head build/chassis
idf.py -B build/head -DIDF_TARGET=esp32s3 -DSDKCONFIG="$PWD/build/head/sdkconfig" \
  '-DSDKCONFIG_DEFAULTS=sdkconfig.defaults;sdkconfig.simulator' build
idf.py -B build/chassis -DIDF_TARGET=esp32 -DSDKCONFIG="$PWD/build/chassis/sdkconfig" \
  '-DSDKCONFIG_DEFAULTS=sdkconfig.defaults;sdkconfig.simulator' build
```

Import `flasher_args.json` with its bootloader, partition table and application files for each target. Both layouts use 16 MiB flash. The head uses the `stackchan` runtime and the chassis uses `core2-v11`.

The built-in workbench project uses a compact portable ZIP. To rebuild it, export the current release CAD to the pinned Y-up GLB, build the two simulator profiles above and run this command from the repository root. The tool validates the GLB digest, target layouts and complete ZIP round trip.

```sh
node tools/make-stackoma-v6-project.mjs /path/to/stackoma-v6.glb \
  examples/stackoma-v6/build/head examples/stackoma-v6/build/chassis \
  web/platform/v3/examples/stackoma-v6/stackoma-v6.aiesp.zip
```

The AIESP Workbench seed selects the simulator profile in each target's scoped source tree with an optional `main/stackoma-config.h` containing `#define CONFIG_STACKOMA_SIMULATOR 1`. The standalone project reads the selected SDK profile directly. The chassis rounds short peripheral waits up to the next FreeRTOS tick, including when the Workbench's tick rate is 100 Hz.

The hardware-transport builds use the same commands with fresh output directories and `-DSDKCONFIG_DEFAULTS=sdkconfig.defaults`. They initialize encrypted ESP-NOW when both devices have been provisioned externally. Provision the `stackoma` NVS namespace on each board with `peer_mac` as a 6-byte blob, `channel` as a `u8`, and `pmk` and `lmk` as 16-byte blobs. The link stays idle on absent or invalid provisioning. The hardware chassis stays locked while it can report actual input and motor status. Physical operation requires the calibration, independent drive cutoff and bench acceptance specified in the assembly design. [ESP-NOW in ESP-IDF 5.5.3](https://docs.espressif.com/projects/esp-idf/en/v5.5.3/esp32/api-reference/network/esp_now.html)

## Connections and demo exercise

| Target | Connection | Use |
| --- | --- | --- |
| CoreS3 | Internal I²C SDA12/SCL11, LCD SPI MOSI37/SCLK36/CS3/DC35 | Configure display power and draw the face/status with the guest LCD driver. |
| Core2 v1.1 | Internal I²C SDA21/SCL22 | Servo2 PCA9685 at `0x42`, 50 Hz, and MPU6886 at `0x68`. |
| Core2 v1.1 | UART1 TX14/RX13 via left ISO485 | Roller485 Lite IDs 2 and 3. |
| Core2 v1.1 | UART2 TX32/RX33 via right ISO485 | Roller485 Lite IDs 1 and 4. |

The simulator profile uses a project-declared logical peer link for application packets. Both guests use UART0 with an ASCII `~AIESP_RADIO:` prefix, 1–56 hexadecimal bytes and a newline. Each complete redirected line fits in the 128-byte guest UART RX input. The link models delivery of the application payload. RF conditions, ESP-NOW hardware behavior and USB transport still require separate validation. The name `STACKOMA ` is reserved for local console commands, separate from routed packets.

- In the workbench's Simulation view, use **Forward** and **Stop** below the assembly. Forward requests a neutral arm and 100 mm/s forward travel for up to 10 seconds of guest time. The **Short demo** uses the demo arm pose and stops after 2.4 seconds.
- The equivalent head UART0 commands are `STACKOMA FORWARD` and `STACKOMA DEMO`, each terminated by a newline. Both wait for live chassis feedback before driving and refresh the intent every 50 ms.
- Send `STACKOMA STOP` to stop the demonstration. Confirmation requires a disarmed report and fresh readings showing the four wheels at rest.
- Send `STACKOMA CUT` during active movement to stop sending fresh intent in the simulator profile. The chassis lease expires after 250 ms of guest time and the chassis requests zero speed and drive disable. Restarting the link requires another explicit arm.

The nominal simulator geometry uses a 54.61 mm wheel radius and maps positive wheel rate to the forward rolling axis in the initial stance. A 100 mm/s request produces `1749` centi-RPM commands with a 200 mA motor-current limit. The simulator profile holds the neutral 1500 µs pose on boot and ordinary stops, with the wheel drives disabled. The explicit PARK command changes only the steering angles. The hardware profile keeps all PWM outputs off while disarmed. CH08/09 switch to 1680/1320 µs and CH12/13 to 1580/1420 µs for the demonstration. CH10/11 stay neutral and CH14/15 stay off. The chassis uses actual guest I²C writes and Roller485 RS485 responses. It reports pulse-write acknowledgement separately from wheel and IMU readback. Joint calibration and physical sign verification are hardware work. [V6 channel and axis map](https://stackchan-v6-assembly.zhuzhe1983.chatgpt.site/firmware/Core2_Chassis_Control.md) · [Roller485 RS485 protocol](https://m5stack-doc.oss-cn-shenzhen.aliyuncs.com/776/Unit-Roller485-RS485-Protocol-EN.pdf)

## Guided driving in the simulator

Open [the Stackoma proving-ground series](https://aiesp.github.io/web/platform/?workbench=pro&lang=en&demo=stackoma-road-series) or select **Simulate → Scene → Run all 9**. The two firmware images run lane keeping, lead braking, pedestrian yielding, uphill launch, upper deck, tunnel, S-bends, double lane change and the [mountain hairpin](https://aiesp.github.io/web/platform/?workbench=pro&lang=en&demo=stackoma-mountain) in sequence. Each test starts at a separate point on the proving ground. Inspect the results and download the report before closing the temporary project. Each result identifies its trial, checkpoint measurements, scale, simulation time and stop acknowledgements. The simulator supplies pose and traffic information. Camera recognition is outside these tests.

Select **Simulate → Scene → Flat hairpin → Run test** for the [flat right turn](https://aiesp.github.io/web/platform/?workbench=pro&lang=en&demo=stackoma-hairpin). Two 16 m straights connect through a 5.25 m radius semicircle at 10× scale. The driver checks entry, apex and exit, then stops at a separate finish. It uses the same UART protocol as the circular course. The within-lane measurement tracks the chassis centre. The test does not certify tyre clearance, vision or hill starts. See [course measurements](../../docs/platform/playgrounds.md).

Select **Simulate → Scene → Circle → Run test** in the current example. The browser uses the measured chassis pose to request a yaw rate. Only the paused start is placed by the host. The head firmware transmits the motion request, and Core2 drives the steering servos on channels 4–7 and the four roller speeds about a common turning centre. The 54.61 mm wheel radius and full-width visual tyres are preserved. A 12 mm contact band approximates the loaded tyre crown. These are simulator estimates.

The simulator build accepts newline-terminated `STACKOMA LEFT`, `STACKOMA RIGHT`, `STACKOMA REVERSE` and `STACKOMA ARC <mrad/s>`. The automatic driver sends `STACKOMA STEER <mrad/s>` while the arc is active. Steering is bounded to ±600 mrad/s at 140 mm/s with a 620 mA drive limit. The simulator-only `STACKOMA CLIMB <mrad/s>` uses the same steering commands with a 730 mA limit per drive. Each guided run stops after two guest seconds without a steering update or 600 guest seconds from arm confirmation, whichever comes first. The chassis packet lease remains 250 ms. The uncalibrated hardware build keeps the drive lock.

For a simulated hill start, first check for `STACKOMA HEAD PARK v1` at boot or in the reply to `STACKOMA HELP` and `park=1` in a fresh chassis status. The latter indicates support for the command. To engage parking, send `STACKOMA PARK` and wait for `STACKOMA HEAD PARK confirmed by wheel feedback`. The chassis disables all four wheel drives and commands an X steering pattern on CH4–7 (1889, 1111, 1889, 1111 µs before PCA9685 quantization). The arms remain neutral. Confirmation requires a disarmed parking status, four drive-disable acknowledgements, acknowledged PWM writes, valid IMU and fresh, fault-free wheel readings within ±1 RPM after disable. Check the simulated chassis displacement separately to detect sliding.

From this pose send `STACKOMA CLIMB 0` to start straight uphill, then renew steering. The wheels stay in the X pattern during the zero-speed arm handshake until the first motion command. `STACKOMA ARC 0` starts straight at the normal limit. `STACKOMA STOP` returns to a neutral stop, including when already parked. Older chassis builds handle a parking request as a normal stop and reject the higher-current mode. Existing examples can continue to use their original guided commands.

For circle practice, the workbench checks three intermediate gates, measured travel, the finish crossing and a stationary pose near the start. It requires the head's fresh four-wheel acknowledgement before reporting a pass. The trial report includes controller digests, samples and the course assessment. See [course controls and API](../../docs/platform/playgrounds.md).

## Application packet format

All integers on the wire are little-endian. Both packets use version 1, a source identifier, and CRC-8/MAXIM with initial value `0` and reflected polynomial `0x8c`, applied to all prior bytes. There are no credentials in the payload or simulator profile.

| Offset | DriveIntent (28 bytes) | ChassisStatus (56 bytes) |
| --- | --- | --- |
| 0–3 | version, type `1`, flags (`1` arm, `2` stop), wheel mode (`0` normal, `1` simulator climb) | version, type `2`, reserved `0`, state (`0` disarmed, `1` armed idle, `2` driving, `3` locked) |
| 4–15 | source session, sequence, current chassis challenge (three `u32`) | last accepted session and sequence, current chassis challenge (three `u32`) |
| 16–27 | lease in ms (`u16`); vx/vy in mm/s and yaw in mrad/s (three `i16`); posture, source `1`, reserved `0`, CRC | chassis sample time modulo 2³² in µs (`u32`); four measured centi-RPM values (`i16`) |
| 28–47 | | four measured currents in mA (`i16`), raw acceleration XYZ (`i16` at ±2 g), angular rate XYZ (`i16` at ±250 °/s) |
| 48–55 | | wheel-valid mask, wheel-fault mask, sensor flags (`1` IMU, `2` PWM-write acknowledgement), stop reason, commanded posture, source `2`, reserved `0`, CRC |

Posture `0` selects neutral arms and `1` selects the demo pose. Posture `2` requests simulator parking only on a zero-motion STOP with wheel mode `0`. The chassis reports this posture while parked and during the following zero-speed arm handshake. Climb mode requires a forward setpoint at 140 mm/s and posture `0`.

The chassis supports longitudinal travel at up to 150 mm/s. It requires fresh zero wheel readback, working I²C peripherals and a neutral command when arming. Duplicate, expired and wrong-challenge packets cannot renew permission to drive. A session change during motion or a local peripheral fault revokes permission. The reported wheel samples are valid only with their corresponding bit set. Wheel-only motion, configured nominal geometry, and command acknowledgement do not establish calibrated physical posture, wheel load or terrain performance.

## Run the protocol test

```sh
mkdir -p .host-tests
cc -std=c11 -Wall -Wextra -Werror -Imain main/protocol.c tests/protocol-test.c -o .host-tests/protocol
.host-tests/protocol
cc -std=c11 -Wall -Wextra -Werror -DCONFIG_STACKOMA_SIMULATOR=1 -Imain main/protocol.c tests/protocol-test.c -o .host-tests/protocol-simulator
.host-tests/protocol-simulator
```

With a built WASM runtime and the mask ROMs available, run `node tests/probe-boot.mjs ../.. build/head build/chassis`. The probe boots both real images in isolated workers, relays an actual chassis status packet to the head, checks the SPI framebuffer and verifies the unwired chassis cannot arm.

Run `node tests/probe-road.mjs ../.. build/head build/chassis` for the wired digital path. It steps both images over the workbench's logical radio, checks the PCA9685 and Roller485 outputs through parking, climbing, steering and stopping, and tests both lease expirations and a missing drive. This probe omits mechanical dynamics. Use the assembled workbench project for tyre contact, stopping distance and hill-start measurements.

The display initialization uses the same pin map and operations as the existing [K151 internal protocol fixture](../platform-stackchan/README.md). This example source is MIT and builds with ESP-IDF's Apache-2.0 runtime and vendor Wi-Fi components.
