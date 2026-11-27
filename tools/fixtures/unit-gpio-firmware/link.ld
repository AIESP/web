ENTRY(_start)
SECTIONS {
  /* S3 shares the I/D cache MMU: DROM page2 must not alias IROM page0.
     DRAM stack 0x3fcc0000 aliases IRAM0x403b0000, clear of code0x40380000. */
  . = 0x40380000;
  .text : { *(.text.start) *(.literal*) *(.text*) }
  . = 0x3c020020;
  .rodata : { KEEP(*(.flash.appdesc)) *(.rodata*) }
  . = 0x42000020;
  .flash.text : { *(.flash.text) }
  . = 0x3fcc0000;
  .data ALIGN(4) : { *(.data*) }
  .bss ALIGN(16) (NOLOAD) : { bss_start = .; *(.bss*) *(COMMON) bss_end = .; . += 8192; stack_top = .; }
}
