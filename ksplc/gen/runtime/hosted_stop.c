/* The stop part of the C runtime's preamble header (an environment with an OS).
 *
 * It holds the one way a program stops, the checks that stop it (an index out of bounds, a
 * division by zero, a bad shift or tag), and main's failure. It joins behind hosted.c (the
 * preamble) to make one translation unit. The joining order is held by write_impl in
 * ksplc/gen/runtime.kspl. */
#include <stdarg.h>

#define KSPL_STOP_TEXT_CAP 2048 /* the bytes of a stop's text that `panic_hook` is given */
#define KSPL_STOP_FILE_CAP 1024 /* those of the file's path in it */
#define KSPL_STOP_FLUSH_MS 1000 /* how long a stop writes out the open files */

KSPL_LINK I64 kspl_thread_spawn(void *(*entry)(void *arg), void *arg); /* hosted_thread.c's */

/* Ends the program where kspl_stop's last flush does not come back. */
static void *kspl_stop_late(void *unused) {
    (void)unused;
    kspl_sleep_ms(KSPL_STOP_FLUSH_MS);
    abort();
}

/* Every stop of a program goes through here: std/lang's `panic`, the checks below, a misused
 * lock. It writes `panic: <reason> at <file>:<line>` on standard error, hands the program's
 * `panic_hook` the same text without the `panic: `, and ends with abort(). Without a file the
 * place is left out.
 * Caution: **Flush every stream before abort()**, which drops what they hold: the last lines of a
 * piped output, and of a log that the hook wrote. **That flush takes each stream's lock**, which a
 * thread that waits for input holds, so another thread limits it.
 * Caution: **The hook is told once.** A stop inside it, or on another thread while it runs, ends
 * the program at once: to wait for a hook that waits for this thread would never end. */
KSPL_LINK KSPL_NORETURN void kspl_stop(const U8 *reason, Sz len, const U8 *file, Sz file_len,
    I64 line)
{
    static int told; /* 1 from the first stop that reaches the hook */
    char place[KSPL_STOP_FILE_CAP + 32] = "";
    char text[KSPL_STOP_TEXT_CAP];
    Sz keep = len, place_len;
    /* A long path keeps its end, where the file's name stands. Each cut below falls between two
     * UTF-8 characters, never inside one. */
    while (file_len > KSPL_STOP_FILE_CAP || (file_len > 0 && (file[0] & 0xC0) == 0x80)) {
        file++;
        file_len--;
    }
    if (file_len > 0) {
        snprintf(place, sizeof(place), " at %.*s:%lld", (int)file_len, (const char *)file,
            (long long)line);
    }
    fflush(stdout);
    fwrite("panic: ", 1, 7, stderr);
    fwrite(reason, 1, (size_t)len, stderr);
    fprintf(stderr, "%s\n", place);
    fflush(stderr);
    if (__atomic_exchange_n(&told, 1, __ATOMIC_SEQ_CST) == 0) {
        place_len = (Sz)strlen(place);
        if (keep > KSPL_STOP_TEXT_CAP - place_len) keep = KSPL_STOP_TEXT_CAP - place_len;
        while (keep < len && keep > 0 && (reason[keep] & 0xC0) == 0x80) keep--;
        memcpy(text, reason, (size_t)keep);
        memcpy(text + keep, place, (size_t)place_len);
        kspl_tell_stop((const U8 *)text, keep + place_len);
    }
    (void)kspl_thread_spawn(kspl_stop_late, NULL);
    fflush(NULL);
    abort();
}

/* A check's breach: its reason is written out by `format`. A null `file` names no place. */
static KSPL_NORETURN void kspl_check_fail(const char *file, int line, const char *format, ...)
{
    char reason[KSPL_STOP_TEXT_CAP];
    va_list args;
    va_start(args, format);
    vsnprintf(reason, sizeof(reason), format, args);
    va_end(args);
    kspl_stop((const U8 *)reason, (Sz)strlen(reason), (const U8 *)file,
        file == NULL ? 0 : (Sz)strlen(file), line);
}

KSPL_LINK __attribute__((noreturn)) void kspl_bounds_fail(int64_t idx, int64_t len, const char* file, int line)
{
    kspl_check_fail(file, line, "index out of bounds in array (idx: %lld, len: %lld)",
        (long long)idx, (long long)len);
}
KSPL_LINK __attribute__((noreturn)) void kspl_div_fail(const char* file, int line)
{
    kspl_check_fail(file, line, "division by zero");
}
KSPL_LINK __attribute__((noreturn)) void kspl_shift_fail(int64_t amount, int64_t width, int amount_unsigned, const char* file, int line)
{
    /* The formats are %lld and %llu. The argument being 64 bits, %td does not match. */
    if (amount_unsigned) {
        kspl_check_fail(file, line, "shift amount out of range (amount: %llu, width: %lld)",
            (unsigned long long)amount, (long long)width);
    } else {
        kspl_check_fail(file, line, "shift amount out of range (amount: %lld, width: %lld)",
            (long long)amount, (long long)width);
    }
}
KSPL_LINK __attribute__((noreturn)) void kspl_tag_fail(int64_t value, int value_unsigned, const char* enum_name, const char* file, int line)
{
    if (value_unsigned) {
        kspl_check_fail(file, line, "enum %s has no tag %llu", enum_name,
            (unsigned long long)value);
    } else {
        kspl_check_fail(file, line, "enum %s has no tag %lld", enum_name, (long long)value);
    }
}

/* The largest number a failure's exit status passes on as it is; any other gives 1. A POSIX shell
 * sees only the low 8 bits, so 256 would read as 0, success. **A failure always exits non-zero**,
 * and with one rule on every OS a program's status is the same everywhere. */
#define KSPL_EXIT_CODE_MAX 255

/* What the generated main does when `main` returns an error: it prints the failure line on
 * standard error and returns the exit status. The generated main then prints the propagation
 * trace and returns that status. Both backends call it, so a program fails alike on either.
 * `err_kind` says what the error is. The numbers are ksplc's `Main_err` (ksplc/gen/entry.kspl):
 * 0 any other type; 1 a signed integer in `code`; 2 an unsigned integer, `code` holding its bits;
 * 3 an enum, its variant's name in `variant`. */
KSPL_LINK int kspl_main_fail(int err_kind, int64_t code, const char* variant)
{
    switch (err_kind) {
    case 1:
        fprintf(stderr, "[Kanso] Error: main() failed with code %lld\n", (long long)code);
        return (code >= 1 && code <= KSPL_EXIT_CODE_MAX) ? (int)code : 1;
    case 2:
        fprintf(stderr, "[Kanso] Error: main() failed with code %llu\n", (unsigned long long)code);
        return ((uint64_t)code >= 1 && (uint64_t)code <= KSPL_EXIT_CODE_MAX) ? (int)code : 1;
    case 3:
        fprintf(stderr, "[Kanso] Error: main() failed with %s\n", variant);
        return 1;
    default:
        fprintf(stderr, "[Kanso] Error: main() failed.\n");
        return 1;
    }
}
