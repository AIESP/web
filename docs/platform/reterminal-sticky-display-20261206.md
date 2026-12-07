# Sticky SSD1677 X-decrement pixel order

Before the pixel-order fix, the unmodified official Sticky factory 1.2.0 image
passed the sourced Winbond/32 MiB Flash path but showed broken glyphs and a long bar.
This change fixes RAM pixel placement for decreasing X. It leaves display
presentation, RAM windows/counters, AM byte traversal, refresh/LUTs and firmware
bytes unchanged.

## Evidence and scope

The image is 33,292,288 bytes, SHA-256
`5cd55031ddee26cf32ed9e01dd89ed8d820bdbfe752d0140b136177fab26a2a2`.
Its official pinned [firmware README](https://github.com/Seeed-Projects/OSHW-reTerminal-Sticky/blob/53b67d8536bb187f5a456912ef1a6912155e01d3/firmware/README.md)
links the public release. No guest image, filesystem or user storage was edited.

The pre-fix native observation at source `7d4418840693a5417500c1d7ff8b8dfd6e7d6466`
ran that unique image for 15 guest seconds, with the existing ROM, 32 MiB Flash
and 8 MiB PSRAM. It reproduced the broken glyphs. The bounded trace captured
128 summaries /15,708 bytes, SHA-256
`67557a7b0766acb893de28bbe3c2b213f9b4bbc29eec2998fbb735206b33c4ea`:

| Actual factory setting | Value |
| --- | --- |
| Data entry 11h | `02`: X decrement, Y increment, AM=0 |
| Initial X/Y window | `799..0`, `0..479` |
| Each initial 24h/26h bank | 48,000 bytes |
| Progress region | X `679..600`, Y `83..396`, 3,140 bytes |
| Glyph region | X `679..656`, Y `133..176`, 132 bytes |

Only 11h/44h/45h/4Eh/4Fh parameters and 24h/26h length/first16 bytes plus
entry/window/cursors were observed. There was no PC/full-SPI trace. The temporary
patch was saved then removed, restoring the original source SHA-256
`f0eee4b9fbf68ecaef6eb8869d3e8402fc634444eba3cb3e4ab1eb8b59e59192`.
The retained diagnostic is a pre-fix observation, not post-fix execution evidence.

[SSD1677 Rev1.0](https://www.e-paper-display.com/SSD1677Specification.pdf),
November2018, sections6.1.2,8.2–8.5 (printed pp12,38–40), defines MSB-first
SPI data, independently selected X/Y direction and pixel-coordinate windows.
The 2,576,883-byte source PDF SHA-256 is
`4b5cc241f410722e54c4d756424907b90ed988502216ed5ed864dd0df78b7e0c`.
The fixed official [panel conversion](https://github.com/Seeed-Projects/OSHW-reTerminal-Sticky/blob/53b67d8536bb187f5a456912ef1a6912155e01d3/examples/esp-idf/components/seeed_epaper/epaper_panel.c)
uses MSB-first mono rasters, excluding SSD1677 from software X mirroring; its
[driver](https://github.com/Seeed-Projects/OSHW-reTerminal-Sticky/blob/53b67d8536bb187f5a456912ef1a6912155e01d3/examples/esp-idf/components/seeed_epaper/driver/ssd1677.c)
uses X decrement for mirror-X. This newer example is corroborating source;
the old factory command values above were measured, rather than assumed equal.

Previously `write_ram` decremented the cursor by eight but stored the byte
unchanged: D7 remained at the lower physical X, even when the first stream
pixel was at the higher X. Reversing the byte bits for X decrement fixes the
within-byte order. The default X-increment path is identical. The bit direction
applies to either bank; AM continues to choose the next byte's cursor traversal.
No AM, gate/SM/GD, analog waveform or timing expansion is claimed.

An offline counterfactual of the original raw frame, reversing only each
8-source group, makes the broken glyphs readable as “Starting” and resolves
the bar into a rounded progress indicator. That transformed image is only a
diagnostic and is not post-fix guest evidence. Rotation is not the fix.

## Regression and execution boundary

Two tests construct a non-symmetric logical raster, pack it MSB-first, and
independently place each logical pixel at its physical X/Y coordinate. Expected
pixels are not derived by byte reversal or by the production cursor helper.
They compare every RAM pixel, bank isolation, window wrap and the published
frame for all four AM=0 X/Y directions, both banks, a partial window, the actual
800x480 full window, and the actual 24x44 glyph window. Both new tests fail
against the pre-fix implementation, including factory entry02 at RAM(0,0).

`cargo test -p esp-soc --lib devices::ssd1677::tests` passes all11 tests,
including existing gray/LUT, BUSY, mode2 bank swaps, segmented update, reset and
malformed-command coverage.

## Actual post-fix display

Production source `b66ce88d30a14090b6d0c0e649c1df5178141f01` produced the
9,335,956-byte WASM with SHA-256
`165a4ecb1d264d00eaae1ff8a1956826b4044593fff1491d4c9cf4cb37680560`.
The same unmodified official image produced these actual 800x480 RGBA frames;
each matched the independently expected source-pixel placement exactly.

| Guest seconds | Non-white pixels | Raw RGBA SHA-256 |
| --- | --- | --- |
| 8.10 | 6,064 | `886dcb6b8cb733c570901d11ae2beecda2f90de67c0e27e7cdfe5cf4609e003b` |
| 16.04 | 7,264 | `8cbe2f887fafc86f02bd0ac754c7054d10f9883139ed95f3c5029b283a4b61ba` |
| 30.04 | 7,264 | `8cbe2f887fafc86f02bd0ac754c7054d10f9883139ed95f3c5029b283a4b61ba` |

The actual browser showed readable Starting text and a rounded progress indicator.
Default and Reset view were visually checked upright. Serial confirmed Winbond,
font initialization and UI initialization; the old unsupported-high-address and
LittleFS corruption messages were absent in this execution. These are actual
outputs, separate from the transformed counterfactual above.

The browser used the exact official bytes through a read-only local transport;
public-source CORS was not inferred. The isolated 64 MiB FAT32 card remained
pristine with zero changed pages; user Flash/TF was not read, cleared or replaced.
At 184.64 guest seconds the UI still showed Starting with networking disabled.
An AI pulse held for 0.3 guest seconds followed by 3 guest seconds produced no
new observed serial or framebuffer output. This does not accept button behavior,
complete factory startup, touch, cloud/network, sensors or physical hardware.
The catalog remains trial/partial. No performance result is claimed here.

## Final Flash-boundary rebuild

Source `871fdaa37ce1fce975d1fb7806fc3c5119154673` also includes the
[bounded Flash dirty notification fix](reterminal-sticky-flash-boundary-20261206.json).
Its actual production WASM is 9,336,662 bytes, SHA-256
`adf707ed464d99db94a9d7a36faba4a150547bdb70a0bd100124c45312bd9712`.
A fresh run of the same unmodified official image at 8/16/30 guest seconds
produced all three raw frames byte-for-byte identical to the table above, with
Winbond/font/UI initialization confirmed and no LittleFS corruption message.
This is a new execution, rather than a reassignment of the earlier WASM proof.
The complete factory interaction remains unaccepted.

## Native CPU regression

Compared fixed `f62eae497536a590a987de0e5965baa6f4e28963` with
`871fdaa37ce1fce975d1fb7806fc3c5119154673`, using three alternating pairs
per workload, 30 virtual seconds and identical inputs from the committed demo
manifests. Every pair had identical instruction counts and UART bytes.

| Workload | Baseline median user s | Candidate median user s | Difference |
| --- | ---: | ---: | ---: |
| hello | 0.236373 | 0.235532 | -0.356% |
| c3-hello | 2.503670 | 2.503021 | -0.026% |
| c6-hello | 1.565031 | 1.574843 | +0.627% |
| pocket-tank | 39.998832 | 40.515790 | +1.292% |

No speed improvement is claimed. Desktop load was not controlled; these small
differences alone do not establish a performance regression. The earlier
comparison at b66ce88d remains historical evidence. Final measured inputs,
CPU samples, work counts and limits are in the
[release record](sticky-lcd13-release-20261206.json).
