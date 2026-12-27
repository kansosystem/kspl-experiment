/* The "declaration half" of the C runtime's preamble header (common to both targets).
 * **Only macros, typedefs, extern declarations and static inline functions.** This enters every
 * generated unit, so a definition with external linkage would be doubled (it goes in core.c).
 * **The five run-time checks** (`kspl_bounds_check`, `kspl_div_check`, `kspl_sdiv` / `kspl_smod`,
 * `kspl_shift_check`, `kspl_tag_check` / `kspl_tag_range_check`) are all below. Each target's
 * header gives only what a breach does. **Signed `/` `%` never go out bare**: a minimum by -1 is undefined in C, so
 * `a / -1` wraps to -a and `a % -1` is 0.
 * **Widths are `int64_t`, not `ptrdiff_t`**: a 32-bit target truncates an `I64`, and a non-zero
 * divisor would read as 0. A shift's `width` is counted at the portable lower bound. The signed
 * pair has a 32-bit twin for types of 32 bits and fewer. Genc picks it by the operand's type.
 * Caution: **Take `file` / `line` in the same order on both sides**: genc puts one call out.
 * **A comment line reading `helper: <name>` marks each static inline function**, here and in each
 * target's header. The helper runs from its mark to the next empty line or mark. A generated unit
 * holds only the helpers it calls (`write_called_helpers` in ksplc/gen/runtime.kspl). One unused
 * draws a warning from a compiler without GNU C's `unused`. */

/* Whether the C compiler takes GNU C: gcc and clang do. Every GNU form the generated C or the
 * runtime writes stands behind it, mostly in the macros below. Elsewhere each is plain C99 or
 * nothing, so a C compiler without GNU extensions builds bare-metal C (`--freestanding`).
 * `KSPL_NO_GNU` takes the plain path on gcc and clang too: `make test-c-warnings` checks it so.
 * The hosted runtime needs GNU C all the same (`__thread`, signals, the asm labels).
 * Caution: **Write no GNU form outside such a guard.** A compiler without GNU C refuses it. */
#if (defined(__GNUC__) || defined(__clang__)) && !defined(KSPL_NO_GNU)
#define KSPL_GNU_C 1
#else
#define KSPL_GNU_C 0
#endif

/* The function marks genc writes and the runtime uses. Without GNU C each is empty, but for two:
 * - `KSPL_UNREACHABLE()` is an endless loop, valid C99 that no path leaves.
 * - `KSPL_NAKED` is left undefined. A function with no prologue cannot be written in C99, so
 *   `#naked` fails to compile there, at its name. */
#if KSPL_GNU_C
#define KSPL_UNUSED __attribute__((unused))
#define KSPL_NORETURN __attribute__((noreturn))
#define KSPL_NOINLINE __attribute__((noinline))
#define KSPL_WEAK __attribute__((weak))
#define KSPL_NAKED __attribute__((naked))
#define KSPL_UNREACHABLE() __builtin_unreachable()
#else
#define KSPL_UNUSED
#define KSPL_NORETURN
#define KSPL_NOINLINE
#define KSPL_WEAK
#define KSPL_UNREACHABLE() for (;;) {}
#endif

/* The linkage of the runtime's own functions and data. Under `--library` the generated C defines
 * KSPL_LIBRARY before this file. They are then `static`, as is every symbol of the library but
 * those published with `extern "C"`: each library in a program keeps its own runtime. Elsewhere the
 * word is empty.
 * Caution: **Put it on every declaration and definition of a runtime symbol.** C refuses a `static`
 * definition after a declaration without it (genc writes std's `extern` declarations with it). */
#if defined(KSPL_LIBRARY)
#define KSPL_LINK static KSPL_UNUSED
#else
#define KSPL_LINK
#endif

/* Whether the runtime defines the atomic operations (core.c), or leaves them to the port.
 * Caution: On a core holding no LDREX/STREX (Armv6-M: Cortex-M0+, the RP2040) it does **not**.
 * The builtin would become a library call, and only the port layer knows the chip's inter-core
 * exclusion. POINTER_LOCK_FREE judges it (Sz is pointer-wide; 2 = always lock-free). It is **asked
 * by both names**: clang targeting MSVC leaves the GCC one undefined. **A compiler without GNU C
 * has no builtins, so the port defines them too.** std declares each one, so a missing one is a
 * link error that names it. A library declares one the port defines as `extern`, its own as
 * `static`: genc writes `KSPL_ATOMIC_LINK` there. */
#if KSPL_GNU_C && (__GCC_ATOMIC_POINTER_LOCK_FREE == 2 || __CLANG_ATOMIC_POINTER_LOCK_FREE == 2)
#define KSPL_HAS_ATOMICS 1
#define KSPL_ATOMIC_LINK KSPL_LINK
#else
#define KSPL_HAS_ATOMICS 0
#define KSPL_ATOMIC_LINK extern
#endif

/* The mark on a function published with `extern "C"`. On wasm it is `export_name`. In a library
 * built for Windows it is `dllexport`, which a DLL needs to export it. Elsewhere it is empty.
 * Caution: **On wasm it is itself the list of functions exported to the host.** Without it,
 * wasm-ld's `--gc-sections` drops the function, and a forgotten `--export=` passes in silence. */
#if defined(__wasm__)
#define KSPL_EXPORT(name) __attribute__((export_name(#name)))
#elif defined(_WIN32) && defined(KSPL_LIBRARY)
#define KSPL_EXPORT(name) __declspec(dllexport)
#else
#define KSPL_EXPORT(name)
#endif

/* The symbol a C function binds to when a file outside std brings it in with `extern` (genc's
 * `binds_by_asm_label`). genc declares the function under a private C name: a standard header can
 * declare the same function with other types, and C refuses two declarations that disagree.
 * Mach-O and 32-bit Windows put `_` before a C name, so the label opens with
 * `__USER_LABEL_PREFIX__`. The name is a string, so a header's macro of that name stays out.
 * Caution: **Keep the middle step.** `#` takes its argument unexpanded: without the step, the
 * label would hold the word `__USER_LABEL_PREFIX__` itself.
 * Without GNU C it is not defined: only hosted C uses it, which needs GNU C anyway. */
#if KSPL_GNU_C
#define KSPL_SYMBOL(name) KSPL_SYMBOL_AT_(__USER_LABEL_PREFIX__, name)
#define KSPL_SYMBOL_AT_(prefix, name) KSPL_SYMBOL_STR_(prefix, name)
#define KSPL_SYMBOL_STR_(prefix, name) __asm__(#prefix name)
#endif

// `#section("...")`'s output target. ELF takes the name as it is; Mach-O accepts only
// "segment,section", so the segment is filled in (a named section inside the data area).
// Without GNU C it is empty, and the port places the object by the pair below. Without that
// pair, it stays in the compiler's own section, and std/lang's panic record is cleared at start.
#if !KSPL_GNU_C
#define KSPL_SECTION(name)
#elif defined(__APPLE__)
#define KSPL_SECTION(name) __attribute__((section("__DATA," name)))
#else
#define KSPL_SECTION(name) __attribute__((section(name)))
#endif

/* The pair genc writes around each definition with `#section`, on lines of their own. A port for
 * a compiler without GNU C defines them before this file, as its section pragmas. Else each is
 * empty. The arguments, in order:
 * - the kind: `P` code, `C` a constant, `D` data with a value, `B` data left all zeros;
 * - the name as a string, as written;
 * - the name as one identifier: a leading `.` dropped, every other `.` made `_`;
 * - the C symbol. */
#ifndef KSPL_SECTION_OPEN
#define KSPL_SECTION_OPEN(kind, name, ident, sym)
#endif
#ifndef KSPL_SECTION_CLOSE
#define KSPL_SECTION_CLOSE()
#endif

#define null NULL

typedef int8_t I8;
typedef int16_t I16;
typedef int32_t I32;
typedef int64_t I64;
typedef uint8_t U8;
typedef uint16_t U16;
typedef uint32_t U32;
typedef uint64_t U64;
typedef ptrdiff_t Sz;
typedef float F32;
typedef double F64;
typedef bool Bool;

/* What is recorded is the `!` propagation route one error followed, **one route per thread**
 * (the storage is core.c's, as each target spells KSPL_PER_THREAD). std/lang.kspl reads it back.
 * func is the name a person reads (`ksxml.tree.read`), not `__func__`, the C name.
 * Caution: **Begin the chain at a `throw` and extend it by `!` alone.** Guessed by "did it return
 * a success", it keeps the frames of failures that `catch` handled. A later route rides on them. */
KSPL_LINK void kspl_trace_start(const char* file, const char* func, int line);
KSPL_LINK void kspl_trace_record(const char* file, const char* func, int line);
KSPL_LINK int kspl_trace_keep(void);
KSPL_LINK void kspl_trace_resume(int before);

#define KSPL_RECORD_TRACE(func) kspl_trace_record(__FILE__, func, __LINE__)
#define KSPL_START_TRACE(func) kspl_trace_start(__FILE__, func, __LINE__)

/* What a breach does is each target's, defined after this file: hosted.h reports it and ends the
 * program, freestanding.h panics through std/lang (the hook runs, then it stops). */
/* helper: kspl_bounds_breach */
static inline KSPL_UNUSED KSPL_NORETURN void kspl_bounds_breach(int64_t idx, int64_t len,
    const char* file, int line);
/* helper: kspl_div_breach */
static inline KSPL_UNUSED KSPL_NORETURN void kspl_div_breach(const char* file, int line);
/* helper: kspl_shift_breach */
static inline KSPL_UNUSED KSPL_NORETURN void kspl_shift_breach(int64_t amount, int64_t width,
    int amount_unsigned, const char* file, int line);
/* helper: kspl_tag_breach */
static inline KSPL_UNUSED KSPL_NORETURN void kspl_tag_breach(int64_t value, int value_unsigned,
    const char* enum_name, const char* file, int line);

/* **One unsigned comparison**: a negative index becomes larger than any length. As two signed
 * ones inside a loop, the check led LLVM 22 at -O1 to make the loop's end test constant. */
/* helper: kspl_bounds_check */
static inline KSPL_UNUSED ptrdiff_t kspl_bounds_check(ptrdiff_t idx, ptrdiff_t len, const char* file, int line)
{
    if ((size_t)idx >= (size_t)len) {
        kspl_bounds_breach(idx, len, file, line);
    }
    return idx;
}

/* helper: kspl_div_check */
static inline KSPL_UNUSED int64_t kspl_div_check(int64_t divisor, const char* file, int line)
{
    if (divisor == 0) {
        kspl_div_breach(file, line);
    }
    return divisor;
}

/* `amount_unsigned` says the amount's own type is unsigned, so its 64 bits are printed as a `U64`:
 * read as `int64_t`, 2^64-1 would be reported as -1. Either way such an amount is out of range. */
/* helper: kspl_shift_check */
static inline KSPL_UNUSED int64_t kspl_shift_check(int64_t amount, int64_t width, int amount_unsigned,
    const char* file, int line)
{
    if (amount < 0 || amount >= width) {
        kspl_shift_breach(amount, width, amount_unsigned, file, line);
    }
    return amount;
}

/* A cast to an enum from a number: the value must be one of the enum's `count` tags. The tags come
 * as an array, so the cast's operand is evaluated once. `value_unsigned` says the operand is a
 * `U64`: one above INT64_MAX arrives negative here, so it matches no tag (every tag fits `I64`),
 * and a stop prints it unsigned. */
/* helper: kspl_tag_check */
static inline KSPL_UNUSED int64_t kspl_tag_check(int64_t value, int value_unsigned,
    const int64_t* tags, int64_t count, const char* enum_name, const char* file, int line)
{
    int64_t i = (value_unsigned && value < 0) ? count : 0;
    while (i < count && tags[i] != value) {
        i++;
    }
    if (i == count) {
        kspl_tag_breach(value, value_unsigned, enum_name, file, line);
    }
    return value;
}

/* The same check where the tags are every number from `low` to `high`: two comparisons do the
 * scan's work. ksplc chooses this form where the tags leave no gap. */
/* helper: kspl_tag_range_check */
static inline KSPL_UNUSED int64_t kspl_tag_range_check(int64_t value, int value_unsigned,
    int64_t low, int64_t high, const char* enum_name, const char* file, int line)
{
    if ((value_unsigned && value < 0) || value < low || value > high) {
        kspl_tag_breach(value, value_unsigned, enum_name, file, line);
    }
    return value;
}

/* Signed division and remainder go through these (the meaning is settled at the head).
 * Caution: Put out bare, x86 stops with SIGFPE and ARM does not. */

/* helper: kspl_sdiv */
static inline KSPL_UNUSED int64_t kspl_sdiv(int64_t a, int64_t b, const char* file, int line)
{
    if (kspl_div_check(b, file, line) == -1) {
        /* The unary minus goes through unsigned (so as not to hand signed overflow to C bare). */
        return (int64_t)((uint64_t)0 - (uint64_t)a);
    }
    return a / b;
}

/* helper: kspl_smod */
static inline KSPL_UNUSED int64_t kspl_smod(int64_t a, int64_t b, const char* file, int line)
{
    if (kspl_div_check(b, file, line) == -1) {
        return 0;
    }
    return a % b;
}

/* The pair at 32 bits, for `I32` and narrower (and a 32-bit target's `Sz`).
 * Caution: **Keep it apart from the `int64_t` pair.** A 32-bit core has no 64-bit divide: there
 * every `I32` division would become a call to a software one (`__aeabi_ldivmod` on Arm). */
/* helper: kspl_sdiv32 */
static inline KSPL_UNUSED int32_t kspl_sdiv32(int32_t a, int32_t b, const char* file, int line)
{
    if (kspl_div_check(b, file, line) == -1) {
        return (int32_t)((uint32_t)0 - (uint32_t)a);
    }
    return a / b;
}

/* helper: kspl_smod32 */
static inline KSPL_UNUSED int32_t kspl_smod32(int32_t a, int32_t b, const char* file, int line)
{
    if (kspl_div_check(b, file, line) == -1) {
        return 0;
    }
    return a % b;
}

/* Fills a large value's place with zeros, where genc writes `::{}` into it. A compound literal
 * `(T){0}` there is built on the stack first by a compiler that merges no copies. The loop needs no
 * `memset` declaration, which bare metal does not include. */
/* helper: kspl_zero_fill */
static inline KSPL_UNUSED void kspl_zero_fill(void *at, size_t size)
{
    unsigned char *p = (unsigned char *)at;
    while (size > 0) {
        *p++ = 0;
        size--;
    }
}

/* A cast from floating point to an integer **saturates**. NaN gives 0, a value below the type's
 * range its minimum, one above its maximum. Anything else is truncated toward zero. genc
 * calls `kspl_<F32|F64>_to_<I|U><bits>` for a value known only at run time; a constant is folded.
 * Caution: **Never cast bare.** C leaves a value the type cannot hold undefined: x86 answers the
 * minimum, Arm saturates, and an optimizer can answer anything. The bounds are powers of two, so
 * `F32` holds them exactly. genllvm's `llvm.fpto[su]i.sat` gives the same answers. */
#define KSPL_FLOAT_TO_INT(F, T, LO, HI, MIN, MAX)                                                   \
    static inline KSPL_UNUSED T kspl_##F##_to_##T(F x)                                              \
    {                                                                                               \
        if (x != x) {                                                                               \
            return 0;                                                                               \
        }                                                                                           \
        if (x <= (F)(LO)) {                                                                         \
            return MIN;                                                                             \
        }                                                                                           \
        if (x >= (F)(HI)) {                                                                         \
            return MAX;                                                                             \
        }                                                                                           \
        return (T)x;                                                                                \
    }
/* Each integer type's four bounds: the values of F at and past which the answer is the type's
 * minimum or maximum, then those two. `KSPL_FLOAT_TO` hands them to `KSPL_FLOAT_TO_INT`.
 * Caution: **Keep the middle macro.** Only an argument is expanded before it is put in, so the
 * four bounds become four arguments there alone. */
#define KSPL_BOUNDS_I8 -0x1p7, 0x1p7, INT8_MIN, INT8_MAX
#define KSPL_BOUNDS_I16 -0x1p15, 0x1p15, INT16_MIN, INT16_MAX
#define KSPL_BOUNDS_I32 -0x1p31, 0x1p31, INT32_MIN, INT32_MAX
#define KSPL_BOUNDS_I64 -0x1p63, 0x1p63, INT64_MIN, INT64_MAX
#define KSPL_BOUNDS_U8 0, 0x1p8, 0, UINT8_MAX
#define KSPL_BOUNDS_U16 0, 0x1p16, 0, UINT16_MAX
#define KSPL_BOUNDS_U32 0, 0x1p32, 0, UINT32_MAX
#define KSPL_BOUNDS_U64 0, 0x1p64, 0, UINT64_MAX
#define KSPL_FLOAT_TO(F, T) KSPL_FLOAT_TO_BOUNDED(F, T, KSPL_BOUNDS_##T)
#define KSPL_FLOAT_TO_BOUNDED(F, T, BOUNDS) KSPL_FLOAT_TO_INT(F, T, BOUNDS)
/* helper: kspl_F32_to_I8 */
KSPL_FLOAT_TO(F32, I8)
/* helper: kspl_F32_to_I16 */
KSPL_FLOAT_TO(F32, I16)
/* helper: kspl_F32_to_I32 */
KSPL_FLOAT_TO(F32, I32)
/* helper: kspl_F32_to_I64 */
KSPL_FLOAT_TO(F32, I64)
/* helper: kspl_F32_to_U8 */
KSPL_FLOAT_TO(F32, U8)
/* helper: kspl_F32_to_U16 */
KSPL_FLOAT_TO(F32, U16)
/* helper: kspl_F32_to_U32 */
KSPL_FLOAT_TO(F32, U32)
/* helper: kspl_F32_to_U64 */
KSPL_FLOAT_TO(F32, U64)
/* helper: kspl_F64_to_I8 */
KSPL_FLOAT_TO(F64, I8)
/* helper: kspl_F64_to_I16 */
KSPL_FLOAT_TO(F64, I16)
/* helper: kspl_F64_to_I32 */
KSPL_FLOAT_TO(F64, I32)
/* helper: kspl_F64_to_I64 */
KSPL_FLOAT_TO(F64, I64)
/* helper: kspl_F64_to_U8 */
KSPL_FLOAT_TO(F64, U8)
/* helper: kspl_F64_to_U16 */
KSPL_FLOAT_TO(F64, U16)
/* helper: kspl_F64_to_U32 */
KSPL_FLOAT_TO(F64, U32)
/* helper: kspl_F64_to_U64 */
KSPL_FLOAT_TO(F64, U64)

/* A string literal as the slice `type` (the node's own C type: each `Slice<|U8|>` instance is its
 * own struct). The literal is written once; `sizeof` counts its bytes, a NUL inside included. */
#define KSPL_STR(type, lit) ((type){ .ptr = (uint8_t*)(lit), .len = (ptrdiff_t)(sizeof(lit) - 1) })
/* The same slice where an initializer's braces stand alone (a file-scope initializer or a member of
 * one). C99 takes no compound literal there, as it is no constant expression. */
#define KSPL_STR_INIT(lit) { .ptr = (uint8_t*)(lit), .len = (ptrdiff_t)(sizeof(lit) - 1) }

/* A function carried as a `Void$@` (a thread's entry, say) and back. **ISO C converts between a
 * function and an object pointer by no cast.** Every target ksplc builds for gives the two one
 * representation (POSIX's `dlsym` and Windows's `GetProcAddress` rely on it). So a union carries
 * the bits across. Any function pointer converts to and from `kspl_any_fn` in ISO C. */
typedef void (*kspl_any_fn)(void);
union kspl_fn_obj { kspl_any_fn fn; void *obj; };
/* helper: kspl_fn_to_ptr */
static inline KSPL_UNUSED void *kspl_fn_to_ptr(kspl_any_fn fn) {
    union kspl_fn_obj u;
    u.fn = fn;
    return u.obj;
}
/* helper: kspl_ptr_to_fn */
static inline KSPL_UNUSED kspl_any_fn kspl_ptr_to_fn(void *obj) {
    union kspl_fn_obj u;
    u.obj = obj;
    return u.fn;
}

