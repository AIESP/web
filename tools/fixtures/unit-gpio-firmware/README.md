# Internal U025/U023 GPIO fixture

Build with the ESP-IDF v5.5.1 recommended `xtensa-esp-elf` GCC 14.2.0
`esp-14.2.0_20241119` and `python3 -m esptool` 5.1.0:

```sh
XTENSA_GCC=xtensa-esp32s3-elf-gcc ./build.sh
node ../../probe-unit-gpio.mjs --build .
```

Run the Node command from this directory, or supply its path from repository root.
The probe uses the retained StopWatch ESP-IDF bootloader/partition images and real
S3 ROM. `probe.bin` configures both Grove pads as inputs. `probe-relay.bin` additionally
drives G10 high in guest code after power initialization, allowing connection-only
recording/replay to exercise a powered relay without pretending UART commands are
portable recording events. This is freestanding C/Xtensa, not a FreeRTOS/Arduino app.

UART0 commands always produce a fresh `GPIO_READ` from GPIO_IN:

| Command | Guest action |
| --- | --- |
| `o` / `i` | PMIC Grove supply off / on |
| `u` / `d` | GPIO10/11 pull up / pull down |
| `1` / `0` / `z` | GPIO10 output high / low / disabled |
| `w` | GPIO12 output high (wrong wire negative control) |
| `a` / `p` | GPIO10 open drain / push pull |
| `m` / `g` | GPIO10 UART0 TX matrix signal / GPIO latch signal |
| `x` / `y` | GPIO10 wrong IO_MUX / GPIO IO_MUX |
| `h` / `n` | PMIC hold Grove 5 V / clear hold |
| `s` | PMIC shutdown request |
| `r` | RTC software system reset, followed by actual ROM boot |

The linker deliberately separates shared S3 DROM/IROM MMU page indices and avoids
IRAM/DRAM alias overlap between the stack and code. GPIO/IOMUX/UART/RTC addresses
and fields cite the v5.5.1 official headers in the retained source receipt. No output
stub, host echo, guessed register values or fabricated peripheral response is used.

See `docs/platform/unit-gpio-runtime.md` for exact scope and limitations.
