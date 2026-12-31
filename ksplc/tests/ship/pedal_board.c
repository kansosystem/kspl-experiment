/* The board `pedal` runs on: a Cortex-M0 with no C library, which QEMU stands in for.
 * It holds what the manual says that a part takes from its image ("A part of a firmware" in
 * `ksplc/docs/SPEC-tools.md`), and nothing else. So a part that needs another name fails to link.
 * `pedal` holds `memset` itself, written in KSPL.
 * No interrupt runs here, so an atomic is a plain access. */
#include "pedal.h"

/* --- What the part takes from its image --- */
void *memcpy(void *dest, const void *src, size_t n) {
    volatile uint8_t *d = dest;
    const uint8_t *s = src;
    while (n-- > 0) {
        *d++ = *s++;
    }
    return dest;
}

ptrdiff_t kspl_atomic_add(ptrdiff_t *ptr, ptrdiff_t delta) {
    ptrdiff_t before = *ptr;
    *ptr = before + delta;
    return before;
}

ptrdiff_t kspl_atomic_cas(ptrdiff_t *ptr, ptrdiff_t expected, ptrdiff_t new_val) {
    ptrdiff_t before = *ptr;
    if (before == expected) {
        *ptr = new_val;
    }
    return before;
}

void kspl_atomic_store(ptrdiff_t *ptr, ptrdiff_t val) {
    *ptr = val;
}

/* The part supplies this one on Arm, for the calls that clang writes. */
void __aeabi_memmove(void *dest, const void *src, size_t n);

/* --- The board --- */

/* A request to the emulator (semihosting): 4 prints the text at `with`, 0x18 ends the run. */
static void ask(int request, const void *with) {
    register int r0 __asm__("r0") = request;
    register const void *r1 __asm__("r1") = with;
    __asm__ volatile("bkpt 0xab" : "+r"(r0) : "r"(r1) : "memory");
}

static void stop(const char *text, int passed) {
    ask(4, text);
    ask(0x18, (const void *)(passed ? 0x20026 : 0x20023));
}

/* Whether a move keeps its bytes where the two places overlap, up and down. */
static int moves_right(void) {
    static char row[] = "abcdef";
    __aeabi_memmove(row + 1, row, 4);
    __aeabi_memmove(row + 2, row + 3, 3);
    return row[0] == 'a' && row[1] == 'a' && row[2] == 'c' && row[3] == 'd' && row[4] == 'f';
}

/* Whether `memset` fills as many bytes as it is asked to, and then returns. */
static int fills_right(void) {
    static char row[] = "abcdef";
    return memset(row + 1, 'x', 4) == row + 1 && row[0] == 'a' && row[1] == 'x' &&
           row[4] == 'x' && row[5] == 'f';
}

static void reset(void) {
    if (!moves_right() || !fills_right()) {
        stop("board: a move or a fill is wrong\n", 0);
    }
    if (pedal_speed(40, 2) != 50) {
        stop("board: a wrong speed\n", 0);
    }
    if (pedal_tune() != 103.5f) {
        stop("board: a wrong curve\n", 0);
    }
    if (pedal_free_slot(3) != 3) {
        stop("board: a wrong slot\n", 0);
    }
    stop("board: all is right\n", 1);
}

static void fault(void) {
    stop("board: HardFault\n", 0);
}

/* The core reads its first stack pointer and its handlers from address 0. */
__attribute__((section(".vectors"), used)) static void (*const vectors[4])(void) = {
    (void (*)(void))0x20004000, reset, fault, fault
};
