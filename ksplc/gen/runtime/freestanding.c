/* The C runtime definitions for bare metal, included in one translation unit only.
 * freestanding.h holds the macros and static functions that generated code calls directly. */

/* On Arm, clang inserts these AAPCS calls where the C fills, copies or moves a struct or an array.
 * libgcc does not provide them. Every freestanding compilation includes this runtime.
 * **They are weak, not `static` in a library**: the C compiler calls them by name from any object.
 * So the libraries of one image share the first copy the linker meets, and all copies are alike.
 * Caution: Keep these helpers out of std/mem.kspl. Clang's implicit calls are absent from KSPL's
 * call graph. If std/mem is unreachable, ksplc omits it and the linker cannot find the helpers. */
/* **Each byte goes through a volatile pointer.** A plain loop is what clang turns into a memset or
 * memcpy at -O1 and up without -ffreestanding, lowered on ARM to the helper itself: a call that
 * never ends. */
#if defined(__arm__)
KSPL_NOINLINE static void kspl_fill_bytes(void *dest, Sz n, int value) {
    volatile unsigned char *d = (volatile unsigned char *)dest;
    for (Sz i = 0; i < n; i++) {
        d[i] = (unsigned char)value;
    }
}

/* It serves memcpy and memmove both. With dest above src it starts at the last byte, so where the
 * two overlap, each byte is read before it is overwritten. */
KSPL_NOINLINE static void kspl_move_bytes(void *dest, const void *src, Sz n) {
    volatile unsigned char *d = (volatile unsigned char *)dest;
    const unsigned char *s = (const unsigned char *)src;
    if ((uintptr_t)dest <= (uintptr_t)src) {
        for (Sz i = 0; i < n; i++) {
            d[i] = s[i];
        }
        return;
    }
    for (Sz i = n; i > 0; i--) {
        d[i - 1] = s[i - 1];
    }
}

KSPL_WEAK void __aeabi_memclr(void *dest, Sz n) { kspl_fill_bytes(dest, n, 0); }
KSPL_WEAK void __aeabi_memclr4(void *dest, Sz n) { kspl_fill_bytes(dest, n, 0); }
KSPL_WEAK void __aeabi_memclr8(void *dest, Sz n) { kspl_fill_bytes(dest, n, 0); }
KSPL_WEAK void __aeabi_memset(void *dest, Sz n, int value) { kspl_fill_bytes(dest, n, value); }
KSPL_WEAK void __aeabi_memset4(void *dest, Sz n, int value) { kspl_fill_bytes(dest, n, value); }
KSPL_WEAK void __aeabi_memset8(void *dest, Sz n, int value) { kspl_fill_bytes(dest, n, value); }
KSPL_WEAK void __aeabi_memcpy(void *dest, const void *src, Sz n) { kspl_move_bytes(dest, src, n); }
KSPL_WEAK void __aeabi_memcpy4(void *dest, const void *src, Sz n) { kspl_move_bytes(dest, src, n); }
KSPL_WEAK void __aeabi_memcpy8(void *dest, const void *src, Sz n) { kspl_move_bytes(dest, src, n); }
KSPL_WEAK void __aeabi_memmove(void *dest, const void *src, Sz n) { kspl_move_bytes(dest, src, n); }
KSPL_WEAK void __aeabi_memmove4(void *dest, const void *src, Sz n) { kspl_move_bytes(dest, src, n); }
KSPL_WEAK void __aeabi_memmove8(void *dest, const void *src, Sz n) { kspl_move_bytes(dest, src, n); }
#endif /* __arm__ */

/* Reads the stack pointer (SP) for std/lang.kspl's panic record in .noinit.panic.
 * KSPL's __kspl_asm_volatile accepts no operands on the LLVM target, so this helper uses C.
 * A register variable bound to "sp" does not reliably read its value. Use an output operand.
 * The freestanding tests also compile this file for the host, so each architecture needs its
 * own assembly. Unsupported architectures, and a compiler without GNU C, return 0.
 * **A port can supply its own** (CC-RX's `get_usp()`, say): it defines KSPL_PORT_GET_SP when it
 * compiles the generated C, and this one is left out. Nothing is weak without GNU C.
 * It and kspl_panic_stack_words stay visible in a library (`PORT_HOOKS` in gen/c/decl.kspl): a
 * port supplies each once for every library of the image. */
#ifndef KSPL_PORT_GET_SP
KSPL_WEAK Sz kspl_get_sp(void) {
#if !KSPL_GNU_C
    return 0;
#elif defined(__arm__)
    Sz sp;
    __asm__ volatile ("mov %0, sp" : "=r" (sp));
    return sp;
#elif defined(__x86_64__)
    Sz sp;
    __asm__ volatile ("mov %%rsp, %0" : "=r" (sp));
    return sp;
#else
    return 0;
#endif
}
#endif

/* A port supplies the readable word count, capped at capacity. Unknown bounds mean no read.
 * Without GNU C nothing is weak, so a port that supplies its own defines
 * KSPL_PORT_PANIC_STACK_WORDS when it compiles the generated C, and this one is left out. */
#if KSPL_GNU_C || !defined(KSPL_PORT_PANIC_STACK_WORDS)
KSPL_WEAK Sz kspl_panic_stack_words(Sz sp, Sz capacity) {
    (void)sp;
    (void)capacity;
    return 0;
}
#endif

/* Returns the calling thread's lowest stack address for std/stack_limit, or 0 if unknown.
 * wasm32's linker places the stack between __stack_low and __stack_high. Without --stack-first,
 * the page's memory lies below the stack. Recursive code must stop before crossing that boundary.
 * Bare-metal linker scripts define their stack bounds, but this helper does not read them. */
#if defined(__wasm__)
extern unsigned char __stack_low;
KSPL_LINK Sz kspl_stack_floor(void) { return (Sz)&__stack_low; }
#else
KSPL_LINK Sz kspl_stack_floor(void) { return 0; }
#endif

/* std/mem.kspl's Arena marks the bytes it has not handed out, for the address sanitizer
 * (hosted.c). Bare metal has no sanitizer, so the marks do nothing. */
KSPL_LINK void kspl_mem_poison(void *ptr, Sz len) {
    (void)ptr;
    (void)len;
}
KSPL_LINK void kspl_mem_unpoison(void *ptr, Sz len) {
    (void)ptr;
    (void)len;
}
KSPL_LINK Bool kspl_mem_poisons(void) {
    return false;
}
