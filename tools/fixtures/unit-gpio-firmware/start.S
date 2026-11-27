.section .text.start,"ax"
.global _start
_start:
    movi a1, stack_top
    movi a0, 0
    call0 main
1:  j 1b

// The IDF 5.5.1 bootloader configures both DROM and IROM cache mappings.
.section .flash.text,"ax"
.align 4
mapped_marker:
    nop
    ret.n
