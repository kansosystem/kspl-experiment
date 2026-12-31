/* The memories of the emulated board (QEMU's `microbit`): the flash at 0, 16 KB of RAM.
 * The emulator loads both, so nothing copies the starting values of `.data`. */
SECTIONS {
    .text 0 : { KEEP(*(.vectors)) *(.text*) *(.rodata*) }
    .data 0x20000000 : { *(.data*) *(.bss*) *(COMMON) *(.noinit*) }
}
