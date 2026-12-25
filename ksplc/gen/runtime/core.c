/* The "substance half" of the C runtime's preamble header (common to both targets).
 *
 * This side **enters one translation unit only**. The declarations are on core.h, and that
 * one enters every translation unit, so a substance with external linkage is placed here. */


#ifndef KSPL_MAX_TRACE_DEPTH
#define KSPL_MAX_TRACE_DEPTH 64
#endif

typedef struct {
    const char* file;
    const char* func;
    int line;
} kspl_trace_frame;

/* The error route core.h describes.
 * Caution: **Keep it per thread** (KSPL_PER_THREAD). If it were shared, two threads failing at
 * once would write over each other's route. print_trace would then show a mix of the two. */
static KSPL_PER_THREAD kspl_trace_frame kspl_error_trace_data[KSPL_MAX_TRACE_DEPTH];
static KSPL_PER_THREAD int kspl_error_trace_count;
static KSPL_PER_THREAD int kspl_error_trace_first; /* the route's first frame; those below it wait */

KSPL_LINK void kspl_trace_record(const char* file, const char* func, int line) {
    if (kspl_error_trace_count < KSPL_MAX_TRACE_DEPTH) {
        kspl_error_trace_data[kspl_error_trace_count].file = file;
        kspl_error_trace_data[kspl_error_trace_count].func = func;
        kspl_error_trace_data[kspl_error_trace_count].line = line;
        kspl_error_trace_count++;
    }
}

KSPL_LINK void kspl_trace_start(const char* file, const char* func, int line) {
    kspl_error_trace_count = kspl_error_trace_first;
    kspl_trace_record(file, func, line);
}

/* The cleanups a failure runs on its way out (`defer`) can fail and handle that themselves, which
 * starts a route. So the failure's own route is kept below theirs, and taken up again after them. */
KSPL_LINK int kspl_trace_keep(void) {
    int before = kspl_error_trace_first;
    kspl_error_trace_first = kspl_error_trace_count;
    return before;
}

KSPL_LINK void kspl_trace_resume(int before) {
    kspl_error_trace_count = kspl_error_trace_first;
    kspl_error_trace_first = before;
}

/* The two readers std/lang.kspl declares, which gives them their prototypes.
 * Caution: **Spell the types as it does** (`U8@$@` is `const U8**`), or it is `conflicting types`. */
KSPL_LINK int kspl_error_trace_depth(void) {
    return kspl_error_trace_count - kspl_error_trace_first;
}

KSPL_LINK void kspl_get_trace_frame_info(int index, const U8** out_file, const U8** out_func, int* out_line) {
    index += kspl_error_trace_first;
    *out_file = (const U8*)kspl_error_trace_data[index].file;
    *out_func = (const U8*)kspl_error_trace_data[index].func;
    *out_line = kspl_error_trace_data[index].line;
}

/* Where the calling thread's stack is now, for std/stack_limit to compare with kspl_stack_floor.
 * Caution: **Not a local's address where GNU C gives the frame's.** The address sanitizer moves a
 * local whose address is taken onto a stack of its own on the heap, to catch a use after return.
 * So that address says nothing of how deep the thread's stack is. A frame's own address is always
 * on the thread's stack.
 * Without GNU C, a local's address stands in: it lies inside this frame, a few bytes from the
 * frame's address. Such a compiler has no address sanitizer to move it. */
KSPL_LINK Sz kspl_stack_here(void) {
#if KSPL_GNU_C
    return (Sz)(intptr_t)__builtin_frame_address(0);
#else
    /* Read back through `volatile`, so no compiler takes it for a local's address returned. */
    char here = 0;
    volatile Sz at = (Sz)(intptr_t)&here;
    return at;
#endif
}

/* The atomic operations (std/mem.kspl's Arc<T> and the freestanding heap's spinlock,
 * std/thread.kspl's Atomic_sz, and the relaxed forms after them) on the clang/gcc builtins.
 * They need no <stdatomic.h> at -std=c99.
 * Caution: On a core holding no LDREX/STREX (Armv6-M: Cortex-M0+, the RP2040) they are **not
 * defined**. The builtin would become a library call, and only the port layer knows the chip's
 * inter-core exclusion. POINTER_LOCK_FREE judges it (Sz is pointer-wide; 2 = always lock-free).
 * It is **asked by both names**: clang targeting MSVC leaves the GCC one undefined.
 * **A compiler without GNU C has no builtins, so the port defines them too.** std declares each
 * one, so a missing one is a link error that names it. */
#if KSPL_GNU_C && (__GCC_ATOMIC_POINTER_LOCK_FREE == 2 || __CLANG_ATOMIC_POINTER_LOCK_FREE == 2)
KSPL_LINK Sz kspl_atomic_add(Sz *ptr, Sz delta) {
    return __atomic_fetch_add(ptr, delta, __ATOMIC_SEQ_CST);
}

/* Returns what was in *ptr either way (success is the return value == expected). Weak_arc<T>'s
 * upgrade() adds 1 only while strong is not 0, which fetch-add cannot do without a race. */
KSPL_LINK Sz kspl_atomic_cas(Sz *ptr, Sz expected, Sz new_val) {
    Sz actual = expected;
    __atomic_compare_exchange_n(ptr, &actual, new_val, 0, __ATOMIC_SEQ_CST, __ATOMIC_SEQ_CST);
    return actual;
}

KSPL_LINK Sz kspl_atomic_load(Sz *ptr) {
    return __atomic_load_n(ptr, __ATOMIC_SEQ_CST);
}

KSPL_LINK void kspl_atomic_store(Sz *ptr, Sz val) {
    __atomic_store_n(ptr, val, __ATOMIC_SEQ_CST);
}

/* The relaxed forms, for a counter that is only a statistic (the heap counters, std/fs's
 * lookups). Each update is still whole, but it orders nothing else.
 * Why: **a sequentially consistent update orders the two threads for ThreadSanitizer.** Every
 * mem.alloc adds to the heap counters, so any two threads that allocate looked ordered, and the
 * race gate missed the race between them. Caution: Never use them where a value guards memory. */
KSPL_LINK Sz kspl_atomic_add_relaxed(Sz *ptr, Sz delta) {
    return __atomic_fetch_add(ptr, delta, __ATOMIC_RELAXED);
}

KSPL_LINK Sz kspl_atomic_cas_relaxed(Sz *ptr, Sz expected, Sz new_val) {
    Sz actual = expected;
    __atomic_compare_exchange_n(ptr, &actual, new_val, 0, __ATOMIC_RELAXED, __ATOMIC_RELAXED);
    return actual;
}

KSPL_LINK Sz kspl_atomic_load_relaxed(Sz *ptr) {
    return __atomic_load_n(ptr, __ATOMIC_RELAXED);
}
#endif /* POINTER_LOCK_FREE == 2 */
