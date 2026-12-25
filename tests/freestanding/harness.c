// ==========================================
// This hosted C program calls std/math's cfg(freestanding) side (a software implementation with
// zero dependencies). It compares it against a real libm, which the harness can use freely.
// The steps for building and running it have their one source in `make test-freestanding-math`
// (mk/test.mk).
// ==========================================
#define _POSIX_C_SOURCE 200809L /* alarm(), which -std=c99 alone hides */
#include <stdio.h>
#include <math.h>
#include <stddef.h>
#include <string.h>
#ifdef _WIN32
#define __USE_MINGW_SETJMP_NON_SEH /* a jump back that unwinds nothing: see `hook_exit` */
#include <setjmp.h>
#include <windows.h>
#else
#include <setjmp.h>
#include <signal.h>
#include <sys/time.h>
#include <unistd.h>
#endif

double probe_sqrt(double x);
double probe_exp(double x);
double probe_log(double x);
double probe_sin(double x);
double probe_cos(double x);
double probe_tan(double x);
double probe_pow(double a, double b);
double probe_atan2(double y, double x);
// std/strfmt's formatting (its own implementation, not using libc's snprintf).
size_t probe_format_float(char* out, size_t cap, double v, int precision);
size_t probe_format_ptr(char* out, size_t cap, void* p);
size_t probe_exact_precision(void);
// A run-time check's breach going through the program's panic hook.
void probe_install_hook(void);
int probe_index(ptrdiff_t i);
int probe_divide(int a, int b);
void probe_panic(int which);
size_t probe_stop_line(void);
// The freestanding heap's lock, met again by an interrupt handler.
void probe_heap_churn(ptrdiff_t rounds);
void probe_heap_once(void);

static int fails = 0;
// A relative error of 1e-9, well tighter than inference's F32 (~1e-7).
static const double kTol = 1e-9;

static double rel_err(double got, double want) {
    return fabs(want) > 1e-12 ? fabs(got - want) / fabs(want) : fabs(got - want);
}

static int misses(double got, double want) { return rel_err(got, want) > kTol; }

static void check1(const char* name, double got, double want, double x) {
    double e = rel_err(got, want);
    if (misses(got, want)) {
        printf("FAIL %s(%.10g) got=%.17g want=%.17g rel_err=%.3g\n", name, x, got, want, e);
        fails++;
    }
}

static void check2(const char* name, double got, double want, double a, double b) {
    double e = rel_err(got, want);
    if (misses(got, want)) {
        printf("FAIL %s(%.10g,%.10g) got=%.17g want=%.17g rel_err=%.3g\n", name, a, b, got, want, e);
        fails++;
    }
}

// Where libm's answer is NaN, an infinity or a zero, the answer must be exactly the same. That is a
// NaN for a NaN, and an infinity or a zero with the same sign (`1/x` tells -0 from +0).
static int same_edge(double got, double want) {
    return isnan(want) ? isnan(got)
        : got == want && (want != 0.0 || (1.0 / got > 0.0) == (1.0 / want > 0.0));
}

static void check_same(const char* name, double got, double want, double a, double b) {
    if (!same_edge(got, want)) {
        printf("FAIL %s(%.17g,%.17g) got=%.17g want=%.17g (an edge answer differs)\n", name, a, b,
            got, want);
        fails++;
    }
}

// The edges of the range, where libm answers NaN, an infinity or a zero (C99 Annex F). Also the
// largest and smallest finite answers, which must stay finite.
static void check_edges(void) {
    const double inf = INFINITY, nan = NAN;
    double specials[] = { inf, -inf, nan, 0.0, -0.0, -1.0, -1e-300 };
    for (size_t i = 0; i < sizeof(specials) / sizeof(specials[0]); i++) {
        double x = specials[i];
        if (isnan(sqrt(x)) || isinf(sqrt(x)) || sqrt(x) == 0.0)
            check_same("sqrt", probe_sqrt(x), sqrt(x), x, 0.0);
        if (isnan(log(x)) || isinf(log(x)))
            check_same("log", probe_log(x), log(x), x, 0.0);
        if (isnan(exp(x)) || isinf(exp(x)) || exp(x) == 0.0)
            check_same("exp", probe_exp(x), exp(x), x, 0.0);
        if (isnan(sin(x))) {
            check_same("sin", probe_sin(x), sin(x), x, 0.0);
            check_same("cos", probe_cos(x), cos(x), x, 0.0);
            check_same("tan", probe_tan(x), tan(x), x, 0.0);
        }
    }
    // exp past F64's range, and the finite answers at its two ends (subnormal at the low one).
    static const double exp_xs[] = { 710.0, 1000.0, -746.0, -1000.0, 709.0, -708.0, -740.0, -745.0 };
    for (size_t i = 0; i < sizeof(exp_xs) / sizeof(exp_xs[0]); i++) {
        double x = exp_xs[i];
        if (isinf(exp(x)) || exp(x) == 0.0)
            check_same("exp", probe_exp(x), exp(x), x, 0.0);
        else
            check1("exp", probe_exp(x), exp(x), x);
    }
    // sqrt and log at F64's largest and smallest (subnormal) values.
    static const double ends[] = { 1.7976931348623157e308, 2.2250738585072014e-308, 5e-324 };
    for (size_t i = 0; i < sizeof(ends) / sizeof(ends[0]); i++) {
        check1("sqrt", probe_sqrt(ends[i]), sqrt(ends[i]), ends[i]);
        check1("log", probe_log(ends[i]), log(ends[i]), ends[i]);
    }
    // pow: Annex F's cases, a negative base under a whole and a fractional exponent included.
    double bases[] = { -2.0, -0.5, -1.0, -0.0, 0.0, 0.5, 1.0, 2.0, inf, -inf, nan };
    double exps[] = { -1024.0, -3.0, -2.0, -0.5, 0.0, 0.5, 2.0, 3.0, 1024.0, inf, -inf, nan };
    for (size_t i = 0; i < sizeof(bases) / sizeof(bases[0]); i++) {
        for (size_t j = 0; j < sizeof(exps) / sizeof(exps[0]); j++) {
            double a = bases[i], b = exps[j], want = pow(a, b);
            if (isnan(want) || isinf(want) || want == 0.0)
                check_same("pow", probe_pow(a, b), want, a, b);
            else
                check2("pow", probe_pow(a, b), want, a, b);
        }
    }
    // atan2: every pair of these, so each quadrant, axis, signed zero and pair of infinities.
    double sides[] = { -inf, -1e300, -3.0, -1.0, -5e-324, -0.0, 0.0, 5e-324, 0.4, 0.42, 1.0, 1e300, inf,
        nan };
    for (size_t i = 0; i < sizeof(sides) / sizeof(sides[0]); i++) {
        for (size_t j = 0; j < sizeof(sides) / sizeof(sides[0]); j++) {
            double y = sides[i], x = sides[j], want = atan2(y, x);
            if (isnan(want) || want == 0.0)
                check_same("atan2", probe_atan2(y, x), want, y, x);
            else
                check2("atan2", probe_atan2(y, x), want, y, x);
        }
    }
}

// std/strfmt's equivalent of `%.*f` is compared **as a string** against a real libc's snprintf.
// A relative error misses a rounding one step out (ties to even: 0.5 under `%.0f` as "1" or "0").
static void check_float_format(void) {
    static const double vals[] = {
        0.0, -0.0, 1.0, -1.0, 0.5, -0.5, 1.5, 2.5, 3.5, 0.125, 0.375, 0.0625,
        42.0, -42.0, 3.14159265358979, 2.718281828459045, 1.0 / 3.0, 2.0 / 3.0,
        1e-7, 1e-3, 123456.789, 999999.9999, 0.999999999, 1e6, 1e15, 1e17,
        1.386294, 0.016988, 2.479055, -0.280846,
        // Integer parts past a U64, and both ends (the digits are multiple precision).
        1e18, 1e22, 1e23, 1e300, 1.7976931348623157e308, 5e-324, 2.2250738585072014e-308,
        0.1 + 0.2, 9.995, 0.045, 1.0e21, 123456789012345680000.0,
    };
    size_t pmax = probe_exact_precision();
    char got[512];
    char want[512];
    for (size_t i = 0; i < sizeof(vals) / sizeof(vals[0]); i++) {
        for (size_t p = 0; p <= pmax; p++) {
            size_t n = probe_format_float(got, sizeof(got) - 1, vals[i], (int)p);
            got[n] = 0;
            snprintf(want, sizeof(want), "%.*f", (int)p, vals[i]);
            if (strcmp(got, want) != 0) {
                printf("FAIL fmt %%.%zuf of %.17g: got=\"%s\" want=\"%s\"\n", p, vals[i], got, want);
                fails++;
            }
        }
    }
    // libc puts "nan"/"inf" out for NaN / Inf as well (a signed infinity is "-inf").
    struct { double v; const char* want; } specials[] = {
        { 1.0 / 0.0, "inf" }, { -1.0 / 0.0, "-inf" }, { 0.0 / 0.0, "nan" },
    };
    for (size_t i = 0; i < sizeof(specials) / sizeof(specials[0]); i++) {
        size_t n = probe_format_float(got, sizeof(got) - 1, specials[i].v, 6);
        got[n] = 0;
        if (strcmp(got, specials[i].want) != 0) {
            printf("FAIL fmt special: got=\"%s\" want=\"%s\"\n", got, specials[i].want);
            fails++;
        }
    }
}

// What the hook was handed, and how many times. **The hook leaves by a jump back**, as a port's
// hook would reset the board: a breach does not return, and the harness has more to check.
// Caution: **On Windows, the mark holds no frame (`__USE_MINGW_SETJMP_NON_SEH`).** With a frame,
// `longjmp` unwinds the frames between (RtlUnwindEx), and the probe's frames have no unwind data,
// as bare-metal code has none (clang leaves it out under `-ffreestanding`). The unwind then fails
// and the process dies with nothing printed. Without one, it puts back every register the caller
// keeps, `xmm6` to `xmm15` included, and unwinds nothing.
// Caution: **Do not use `__builtin_setjmp` on Windows.** Where a function's frame pointer sits
// above its stack pointer, clang's mark keeps an address below it, and the jump back loads that as
// the frame pointer. All the function reads through it is then off, the `xmm6` to `xmm15` it gives
// back to its caller included: the run crashed or hung at the seventh stop. **Elsewhere,
// `sigsetjmp`.**
// Caution: **Keep the signal mask out of the jump (`sigsetjmp(buf, 0)`).** A hook reached from the
// timer's handler jumps out with the timer's signal blocked. macOS's `setjmp` unblocks it again, so
// a signal already waiting runs the handler at once, which panics and jumps back, before the timer
// can be stopped: the round hung there. Linux's `setjmp` keeps the mask, so only macOS showed it.
#ifdef _WIN32
static jmp_buf hook_exit;
#define JUMP_MARK(buf) setjmp(buf)
#define JUMP_BACK(buf) longjmp(buf, 1)
#else
static sigjmp_buf hook_exit;
#define JUMP_MARK(buf) sigsetjmp(buf, 0)
#define JUMP_BACK(buf) siglongjmp(buf, 1)
#endif
static int hook_calls = 0;
static char hook_msg[160];

void harness_panic_seen(const unsigned char* msg, size_t len) {
    size_t n = len < sizeof(hook_msg) - 1 ? len : sizeof(hook_msg) - 1;
    memcpy(hook_msg, msg, n);
    hook_msg[n] = 0;
    hook_calls++;
    JUMP_BACK(hook_exit);
}

// A breach that never reaches the hook stops in std/lang's `panic` loop. **A time limit turns
// that hang into a failure** with its own line, on Windows as on POSIX.
#define BREACH_LIMIT_S 60
static const char breach_hung[] = "FAIL a breach did not reach the hook within 60 s\n"
                                  "RESULT: SOME FAILED (1)\n";
#ifdef _WIN32
static DWORD WINAPI breach_watch(LPVOID unused) {
    DWORD wrote;
    (void)unused;
    Sleep(BREACH_LIMIT_S * 1000);
    WriteFile(GetStdHandle(STD_OUTPUT_HANDLE), breach_hung, sizeof(breach_hung) - 1, &wrote, NULL);
    ExitProcess(1);
    return 0;
}
static void arm_breach_limit(void) {
    HANDLE t = CreateThread(NULL, 0, breach_watch, NULL, 0, NULL);
    if (t != NULL) CloseHandle(t);
}
#else
static void breach_timed_out(int sig) {
    (void)sig;
    if (write(STDOUT_FILENO, breach_hung, sizeof(breach_hung) - 1) < 0) _exit(2);
    _exit(1);
}
static void arm_breach_limit(void) {
    signal(SIGALRM, breach_timed_out);
    alarm(BREACH_LIMIT_S);
}
#endif

// Runs stop `which` (`probe_index`, `probe_divide`, then `probe_panic`'s cases) and returns 1 when
// the hook ran once. Its message is then in `hook_msg`.
static int run_stop(const char* name, int which) {
    hook_calls = 0;
    hook_msg[0] = 0;
    if (JUMP_MARK(hook_exit) == 0) {
        int got = which == 0 ? probe_index(7) : which == 1 ? probe_divide(1, 0) : 0;
        if (which >= 2) probe_panic(which - 2);
        printf("FAIL %s: the stop did not stop (it gave %d)\n", name, got);
        fails++;
        return 0;
    }
    if (hook_calls != 1) {
        printf("FAIL %s: the hook ran %d time(s); want once\n", name, hook_calls);
        fails++;
        return 0;
    }
    return 1;
}

// The reason is hosted's (`kspl_bounds_fail` in ksplc/gen/runtime/hosted.c) without `panic: `.
// The place is the file's last two path parts and the line; a line of 0 means probe.kspl's stop.
static void check_stop(const char* name, int which, const char* reason, const char* place,
    size_t line) {
    char want[200];
    if (!run_stop(name, which)) return;
    if (place == NULL) {
        snprintf(want, sizeof(want), "%s", reason);
    } else {
        snprintf(want, sizeof(want), "%s at %s:%zu", reason, place,
            line != 0 ? line : probe_stop_line());
    }
    if (strcmp(hook_msg, want) != 0) {
        printf("FAIL %s: the hook got '%s'; want '%s'\n", name, hook_msg, want);
        fails++;
    }
}

// A reason too long for the record's 128 bytes is cut; the place is kept whole. A cut never ends
// inside a UTF-8 character. `unit` is the reason's character width, after its ASCII `head`.
static void check_cut(const char* name, int which, const char* head, size_t unit) {
    char tail[64];
    if (!run_stop(name, which)) return;
    snprintf(tail, sizeof(tail), " at freestanding/probe:%zu", probe_stop_line());
    size_t len = strlen(hook_msg), tail_len = strlen(tail), room = 128 - tail_len;
    size_t want_kept = strlen(head) + (room - strlen(head)) / unit * unit;
    if (len != want_kept + tail_len || strcmp(hook_msg + want_kept, tail) != 0
        || strncmp(hook_msg, head, strlen(head)) != 0) {
        printf("FAIL %s: the hook got '%s' (%zu bytes); want %zu bytes of the reason, then '%s'\n",
            name, hook_msg, len, want_kept, tail);
        fails++;
    }
}

static void check_breaches(void) {
    // What is printed so far is kept if a breach ends the process instead of the hook.
    fflush(stdout);
    arm_breach_limit();
    probe_install_hook();
    check_stop("index out of range", 0, "index out of bounds in array (idx: 7, len: 4)",
        "freestanding/probe", 0);
    check_stop("division by zero", 1, "division by zero", "freestanding/probe", 0);
    check_stop("panic", 2, "probe: a reason", "freestanding/probe", 0);
    check_stop("Slice.at", 3, "index out of bounds in Slice.at (idx: 0, len: 0)",
        "freestanding/probe", 0);
    check_cut("a long reason", 4, "long reason: ", 1);
    check_cut("a long reason in UTF-8", 5, "", 3);
    check_stop("a path of one part", 6, "one part", "probe.kspl", 7);
    check_stop("a path with \\", 7, "back slash", "app\\motor.kspl", 9);
    // The buffer is 8 words; the chunk's header of 3 words, rounded up to 8 bytes, comes off it.
    char ran_out[96];
    size_t header = (3 * sizeof(size_t) + 7) / 8 * 8;
    snprintf(ran_out, sizeof(ran_out), "arena ran out: 0 of %zu bytes used, asked for 100; the "
        "arena was made", 8 * sizeof(size_t) - header);
    check_stop("a fixed arena that ran out", 8, ran_out, "freestanding/probe", 0);
    check_stop("no file", 9, "no place", NULL, 0);
}

// An interrupt handler that allocates while the code it interrupted holds the heap's lock. On one
// core that code cannot let the lock go before the handler returns, so the handler must stop with
// the reason rather than spin for ever. A CPU-time timer's signal stands in for the interrupt:
// most of probe_heap_churn's time is spent holding the lock, so an early signal finds it taken.
// **It runs last**: the jump out of the handler leaves the heap locked, half-way through a walk.
// Before the spin had a limit, the handler spun until the 60 s limit of check_breaches.
#ifndef _WIN32
static volatile sig_atomic_t heap_interrupts = 0;

static void heap_interrupt(int sig) {
    (void)sig;
    heap_interrupts++;
    probe_heap_once();
}

static void heap_timer(long usec) {
    struct itimerval every;
    memset(&every, 0, sizeof(every));
    every.it_interval.tv_usec = usec;
    every.it_value.tv_usec = usec;
    setitimer(ITIMER_PROF, &every, NULL);
}

static void check_heap_from_interrupt(void) {
    // The reason is cut to make room for the place, whose line moves with std/freestanding.kspl.
    const char* want = "mem: heap locked; alloc from an interrupt handler, or from a preempting task";
    const char* place = " at std/freestanding:";
    struct sigaction sa;
    memset(&sa, 0, sizeof(sa));
    sa.sa_handler = heap_interrupt;
    sigemptyset(&sa.sa_mask);
    sigaction(SIGPROF, &sa, NULL);
    hook_calls = 0;
    hook_msg[0] = 0;
    if (JUMP_MARK(hook_exit) == 0) {
        heap_timer(500);
        probe_heap_churn(1 << 22);
        heap_timer(0);
        printf("FAIL heap from an interrupt: no interrupt found the lock taken (%d interrupts)\n",
            (int)heap_interrupts);
        fails++;
        return;
    }
    heap_timer(0);
    if (hook_calls != 1 || strncmp(hook_msg, want, strlen(want)) != 0
        || strstr(hook_msg, place) == NULL) {
        printf("FAIL heap from an interrupt: the hook ran %d time(s) with '%s'; want once with "
            "'%s...%s'\n", hook_calls, hook_msg, want, place);
        fails++;
    }
}
#else
// Windows has no signal that interrupts a thread where it runs.
static void check_heap_from_interrupt(void) {
    printf("SKIP heap from an interrupt: Windows has no timer signal to stand in for one\n");
}
#endif

// The host libc's `%p` differs per implementation (glibc, MSVC UCRT), so what is checked is **its
// own contract of "0x" plus lower-case hex**.
static void check_ptr_format(void) {
    char got[64];
    int dummy = 0;
    struct { void* p; const char* want; } cases[] = {
        { NULL, "0x0" }, { (void*)(size_t)0x1, "0x1" }, { (void*)(size_t)0xdeadbeef, "0xdeadbeef" },
        { (void*)(size_t)0x10, "0x10" },
        // The top bit set: on a 32-bit target this address is negative as a signed size.
        { (void*)(size_t)0x80000000u, "0x80000000" }, { (void*)(size_t)0xd0000000u, "0xd0000000" },
    };
    for (size_t i = 0; i < sizeof(cases) / sizeof(cases[0]); i++) {
        size_t n = probe_format_ptr(got, sizeof(got) - 1, cases[i].p);
        got[n] = 0;
        if (strcmp(got, cases[i].want) != 0) {
            printf("FAIL ptr fmt: got=\"%s\" want=\"%s\"\n", got, cases[i].want);
            fails++;
        }
    }
    // A real pointer too must begin with "0x" and put out no character but hex.
    size_t n = probe_format_ptr(got, sizeof(got) - 1, &dummy);
    got[n] = 0;
    if (n < 3 || got[0] != '0' || got[1] != 'x') {
        printf("FAIL ptr fmt: real pointer produced \"%s\"\n", got);
        fails++;
    }
    for (size_t i = 2; i < n; i++) {
        if (!((got[i] >= '0' && got[i] <= '9') || (got[i] >= 'a' && got[i] <= 'f'))) {
            printf("FAIL ptr fmt: non-hex digit in \"%s\"\n", got);
            fails++;
            break;
        }
    }
}

// **The two judgments show they can fail**: an answer 1e-6 off, and -0 for +0 or a number for
// NaN, are refused; the exact answer is not. A judgment that passed all would pass any libm.
static void check_fires(void) {
    int ok = misses(1.0 + 1e-6, 1.0) && !misses(1.0, 1.0) && !same_edge(-0.0, 0.0)
        && !same_edge(1.0, NAN) && same_edge(NAN, NAN) && same_edge(-0.0, -0.0);
    if (!ok) {
        printf("FAIL the judgments pass an answer that is off\n");
        fails++;
        return;
    }
    printf("# an answer 1e-6 off, and a wrong edge, are refused\n");
}

int main(void) {
    check_fires();
    // sqrt/exp/log/sin/cos/tan: sampled over a wide range including the boundaries
    // (sqrt_reduce's base-4 boundary, log's base-2 boundary, and around sin/cos's quadrant
    // boundaries).
    double xs[] = {
        0.0001,  0.1,     0.25,    0.5,     0.9999,  1.0,     1.0001,
        1.5,     2.0,     3.99999, 4.0,     4.00001, 7.5,     10.0,
        100.0,   1000.0,  1e6,     1e-6,    3.14159, 6.28318,
        // Where a reduction to [1,2) or by one F64 of pi/2 cancels the answer's digits away.
        0.999999999, 0.99999999999, 1.4142135623730951, 0.7071067811865476,
        1.5707963267948966, 3.141592653589793, 6.283185307179586,
    };
    int n = (int)(sizeof(xs) / sizeof(xs[0]));
    for (int i = 0; i < n; i++) {
        double x = xs[i];
        check1("sqrt", probe_sqrt(x), sqrt(x), x);
        check1("exp", probe_exp(x), exp(x), x);
        check1("exp(-x)", probe_exp(-x), exp(-x), -x);
        check1("log", probe_log(x), log(x), x);
        check1("sin", probe_sin(x), sin(x), x);
        check1("cos", probe_cos(x), cos(x), x);
        check1("tan", probe_tan(x), tan(x), x);
        check1("sin(-x)", probe_sin(-x), sin(-x), -x);
        check1("cos(-x)", probe_cos(-x), cos(-x), -x);
    }

    // A whole power of a whole number is exact where the result fits an F64: ksmd's page shows
    // 15 digits, and `=3^10 = 59049` must be true there as it is on a hosted build.
    for (int base = 2; base <= 100; base++) {
        double want = 1.0;
        for (int e = 0; want <= 9007199254740992.0; e++, want *= base) {
            if (probe_pow(base, e) != want || probe_pow(-base, e) != (e % 2 ? -want : want)) {
                printf("FAIL pow(%d,%d) got=%.17g want=%.17g\n", base, e, probe_pow(base, e), want);
                fails++;
            }
        }
    }
    // The largest exp that is finite, and no rounding lost in taking out the multiple of ln 2.
    double tops[] = { 709.782712893384, 700.0, 500.3, -500.3, 300.7, -700.0 };
    for (size_t i = 0; i < sizeof(tops) / sizeof(tops[0]); i++) {
        double got = probe_exp(tops[i]), want = exp(tops[i]);
        if (!(rel_err(got, want) < 2e-15)) {
            printf("FAIL exp(%.17g) got=%.17g want=%.17g\n", tops[i], got, want);
            fails++;
        }
    }

    // RoPE's practical range: position (0..4096) * theta^(-2i/d), theta=10000 (ksai's
    // default).
    for (int pos = 0; pos < 4096; pos += 137) {
        for (int i = 0; i < 8; i++) {
            double freq = pow(10000.0, -2.0 * i / 16.0);
            double angle = pos * freq;
            check1("sin(rope)", probe_sin(angle), sin(angle), angle);
            check1("cos(rope)", probe_cos(angle), cos(angle), angle);
        }
    }

    // pow: the base>0 range ksai's apply_rope uses (including negative and non-integer
    // exponents).
    double bases[] = {0.5, 1.0, 2.0, 10.0, 10000.0};
    double exps[] = {-2.0, -0.5, 0.0, 0.3333, 1.0, 2.5};
    for (size_t i = 0; i < sizeof(bases) / sizeof(bases[0]); i++) {
        for (size_t j = 0; j < sizeof(exps) / sizeof(exps[0]); j++) {
            check2("pow", probe_pow(bases[i], exps[j]), pow(bases[i], exps[j]), bases[i], exps[j]);
        }
    }

    check_edges();
    check_float_format();
    check_ptr_format();
    check_breaches();
    check_heap_from_interrupt();

    if (fails == 0) {
        printf("RESULT: ALL PASS (freestanding std/math vs libm, rel_err < %.0e; std/str fmt vs snprintf; check breaches and panics reach the panic hook with their place; the heap's lock met again stops)\n",
            kTol);
        return 0;
    }
    printf("RESULT: SOME FAILED (%d)\n", fails);
    return 1;
}
