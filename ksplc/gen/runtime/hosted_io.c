/* Part of the C runtime for an environment with an OS.
   Caution: **It does not build on its own** — it
 * joins behind hosted.c (the preamble) to make one translation unit. The joining order is held by
 * write_impl in ksplc/gen/runtime.kspl. */
/* ============================================================
 * Writing when nobody is left to read it (SIGPIPE)
 *
 * POSIX sends a SIGPIPE where a write goes to a pipe or socket whose reader has closed. The
 * default handling **ends the process**. Left bare, a program is dragged down merely because its
 * partner has gone. It **puts nothing out**, so not one clue to the cause appears anywhere.
 *
 * **The decision: ignore it and return it to the writer as EPIPE.** Every writing call
 * returns a failure as a value (`kspl_proc_send` returns -2, `kspl_net_send` send's return value).
 * So the side receiving it can treat it as a refusal.
 *
 * Caution: **But do not let the output vanish unnoticed.** Where standard output is joined to
 * `head`, Unix's promise is **to finish quietly**. Merely ignored, the program runs on with its
 * output silently thrown away (a common complaint). So **where a write sees EPIPE,
 * the default is put back and the signal sent again** (kspl_io_broken_pipe below; the same shape
 * as Go).
 *
 * Caution: **Only while the runtime's own "ignore" is still set.** A program that set its own
 * handler (std/sys's set_signal_handler) has it run at every delivery. Its handler already ran at
 * the write, so the runtime leaves the signal alone. The failed write is then reported as any
 * other is: standard output fails the exit (below).
 *
 * Caution: **Do not carry it over to a child.** The ignoring setting **is inherited** across
 * execve. So a child (`git`, `clang`, a shell's pipeline) stops dying too, and `yes | head -1`
 * never ends. It is put back after the fork and before the exec (kspl_child_restore_signals below,
 * called by kspl_proc_start in hosted_spawn.c).
 * ============================================================ */
#include <errno.h> /* the EPIPE judgement below */

/* Whether a refused write met a closed pipe, from errno and, on Windows, the OS's own code.
 * **Windows's C library names two of the three pipe codes EINVAL**: ERROR_NO_DATA (232) and
 * ERROR_PIPE_NOT_CONNECTED (233). Only `_doserrno` keeps the code, while ERROR_BROKEN_PIPE (109)
 * becomes EPIPE. EPIPE and EINVAL have the same numbers in both C libraries.
 * It touches no OS and is not static, so std's io_test checks the Windows answers on every OS. */
KSPL_LINK Bool kspl_closed_pipe_on(I32 err, I32 os_code, Bool windows) {
    if (err == EPIPE) return 1;
    if (!windows || err != EINVAL) return 0;
    return os_code == 109 || os_code == 232 || os_code == 233;
}

/* errno after a refused write, EPIPE where it met a closed pipe on any OS. */
static int kspl_write_errno(void) {
#ifdef _WIN32
    return kspl_closed_pipe_on(errno, (I32)_doserrno, 1) ? EPIPE : errno;
#else
    return errno;
#endif
}

/* Why std/io's last write was refused, kept for the check at exit (below).
 * Caution: **Relaxed atomics, not a plain int.** Two threads' writes can fail at once, and a plain
 * store would be a data race. The value orders nothing, so relaxed is enough. */
static int kspl_last_write_errno = 0;

static void kspl_keep_write_errno(void) {
    __atomic_store_n(&kspl_last_write_errno, kspl_write_errno(), __ATOMIC_RELAXED);
}

#ifndef _WIN32
#include <signal.h>
/* No include after this section is leaned on (the preamble comes first). */

/* Caution: **Make it take effect before `main`.** Called from the generated `main`, it would miss
 * the `main` the LLVM backbone writes by hand (gen/llvm/module.kspl). Both join this runtime.
 * **A library leaves the signal to the program that links it** (KSPL_LIBRARY). Its handling is
 * process-wide, and that program has chosen it for its own writes. */
#if !defined(KSPL_LIBRARY)
__attribute__((constructor)) static void kspl_signals_init(void) {
    signal(SIGPIPE, SIG_IGN);
    /* **An ignored SIGCHLD passes from the parent through exec.** The kernel then drops each
     * child's exit code, and a failed child would have none to give. */
    if (kspl_signal_is(SIGCHLD, SIG_IGN)) signal(SIGCHLD, SIG_DFL);
}

/* **A standard stream that is closed at the start gets the null device.** Its number would go to
 * the first file the program opens, and a line printed to the stream would land in that file. The
 * device is opened the wrong way round, so a read or a print fails as on the closed stream. */
__attribute__((constructor)) static void kspl_streams_init(void) {
    int fd;
    for (fd = 0; fd <= 2; fd++) {
        if (fcntl(fd, F_GETFD) < 0) (void)open("/dev/null", fd == 0 ? O_WRONLY : O_RDONLY);
    }
}
#endif

/* Puts it back to the default on the child's side, after the fork and before the exec
 * (the caution above). */
static void kspl_child_restore_signals(void) {
    signal(SIGPIPE, SIG_DFL);
}

/* In a library a failed write stays a failure: ending the process is the program's choice. */
KSPL_LINK void kspl_io_broken_pipe(void) {
    kspl_keep_write_errno();
#if !defined(KSPL_LIBRARY)
    /* Caution: **Do nothing for anything but EPIPE.** A write also comes out short on a full disk
     * or a removed device. Killing the process there takes away the refusal returned as a
     * value. */
    if (kspl_write_errno() != EPIPE) return;
    /* Caution: **Do not override the program's own handler** (the caution above). */
    if (!kspl_signal_is(SIGPIPE, SIG_IGN)) return;
    signal(SIGPIPE, SIG_DFL);
    raise(SIGPIPE);
#endif
}
#else
/* Windows has no SIGPIPE. A write to a closed named pipe merely returns a failure; the reason is
 * kept for the check at exit (below). */
KSPL_LINK void kspl_io_broken_pipe(void) {
    kspl_keep_write_errno();
}
#endif

/* ============================================================
 * Standard output that could not be written fails the exit
 *
 * A write to standard output that the OS refuses for another reason than a closed pipe (a full
 * disk, a removed device) returns no value: a `Writer` cannot report it (std/io.kspl). Left so,
 * `prog > out.txt` on a full disk exits 0 with the file empty or cut, and the caller takes the
 * cut file as whole.
 *
 * **The decision: check standard output once, at the exit.** On a normal return from `main` and on
 * `sys.exit`, this flushes standard output and asks the stream whether a write failed. If one did,
 * it writes one line to standard error and ends with 1.
 *
 * Caution: **A closed pipe stays quiet**, as "Writing when nobody is left to read it" above
 * decides: on POSIX it ends by SIGPIPE, on Windows with the program's own code. Where the program
 * set its own SIGPIPE handler, the closed pipe is reported as any other refused write.
 * Caution: **End with `_exit`, not `exit`.** This runs inside `exit` already, and C does not allow a
 * second call there. The flush is done, so nothing waits for `exit`'s own.
 * A panic or a crash does not come here: abort() and the crash handler skip atexit.
 * ============================================================ */
#include <string.h> /* strerror */
#ifdef _WIN32
#include <io.h> /* _exit */
#include <process.h>
#else
#include <unistd.h> /* _exit */
#endif

static void kspl_check_stdout_at_exit(void) {
    errno = 0;
    int flushed = fflush(stdout) == 0;
    if (flushed && !ferror(stdout)) return;
    /* A write refused earlier left its reason with kspl_io_broken_pipe; this flush has none. That
     * reason may be another stream's, which changes the words of the line, or on Windows where
     * that one was a closed pipe, keeps the line back. */
    int err = flushed ? __atomic_load_n(&kspl_last_write_errno, __ATOMIC_RELAXED) :
        kspl_write_errno();
    if (err == EPIPE) {
        /* On POSIX this ends the process by SIGPIPE, unless the program set its own handler. */
        kspl_io_broken_pipe();
#ifdef _WIN32
        return;
#endif
    }
    fprintf(stderr, "[Kanso] Error: standard output could not be written%s%s%s\n",
        err != 0 ? " (" : "", err != 0 ? strerror(err) : "", err != 0 ? ")" : "");
    _exit(1);
}

/* ============================================================
 * The modes std/io's open takes
 *
 * kspl_fopen_cstr (hosted_fs.c and hosted_fs_win.c) opens a file on each OS from the one answer
 * below, so a mode cannot mean one thing on POSIX and another on Windows.
 * ============================================================ */
/* What an open asks of the file for a mode, in KSPL_OPEN_* bits; -1 where std/io's open does not
 * take the mode. It takes `r`, `w` or `a`, then any of `+` and `b`, and `x` after `w` alone (C11).
 * Caution: **Refuse any other letter, on both sides**, so a mode means one thing everywhere.
 * glibc skips a letter it does not know, while Windows reads `t`, `N` and `ccs=` as its own.
 * **Both sides open by these bits**, so `r+` creates nothing and `wx` replaces nothing on either.
 * It touches no OS and is not static, so std's tests check every mode on every OS (io_test). */
#define KSPL_OPEN_READ 1
#define KSPL_OPEN_WRITE 2
#define KSPL_OPEN_CREATE 4 /* create the file where it is missing */
#define KSPL_OPEN_TRUNCATE 8 /* empty the file where it exists */
#define KSPL_OPEN_APPEND 16 /* every write goes to the end */
#define KSPL_OPEN_NEW 32 /* fail where the file exists */
KSPL_LINK I32 kspl_fopen_plan(const U8 *mode_cstr) {
    const char *mode = (const char *)mode_cstr;
    I32 plan;
    if (mode[0] == 'r') plan = KSPL_OPEN_READ;
    else if (mode[0] == 'w') plan = KSPL_OPEN_WRITE | KSPL_OPEN_CREATE | KSPL_OPEN_TRUNCATE;
    else if (mode[0] == 'a') plan = KSPL_OPEN_WRITE | KSPL_OPEN_CREATE | KSPL_OPEN_APPEND;
    else return -1;
    for (const char *p = mode + 1; *p != '\0'; p++) {
        if (*p == '+') plan |= KSPL_OPEN_READ | KSPL_OPEN_WRITE;
        else if (*p == 'x' && mode[0] == 'w') plan |= KSPL_OPEN_NEW;
        else if (*p != 'b') return -1;
    }
    return plan;
}

/* ============================================================
 * Standard input read with a time limit (std/io's read_stdin_for)
 *
 * It answers the bytes read (more than 0), 0 at the input's end, -1 where a read failed, and -2
 * where nothing came within the wait (kspl_wait_ms reads its sign).
 * Caution: **It reads beneath C's `stdin` buffer.** Bytes `getchar` or `fread` took ahead sit in
 * that buffer, where this read cannot see them. A program that uses it reads standard input
 * through it alone.
 *
 * POSIX waits on descriptor 0 with poll(), then reads what is there. **Windows cannot wait so on
 * every kind of standard input**: a console's handle is signalled by a mouse move or a focus
 * change too, and a pipe's is never signalled. So one thread of the runtime reads it, blocking,
 * into a buffer, and a call waits for that buffer with the time limit. A console keeps its echo
 * and line editing, since that thread reads as any program does.
 * ============================================================ */
#ifdef _WIN32
#define KSPL_STDIN_HOLD 65536
static U8 kspl_stdin_held[KSPL_STDIN_HOLD];
static Sz kspl_stdin_start = 0; /* the first byte held, within kspl_stdin_held */
static Sz kspl_stdin_len = 0; /* how many bytes are held */
static int kspl_stdin_state = 0; /* 0 reading, 1 at the end, 2 a read failed */
static CRITICAL_SECTION kspl_stdin_lock;
static HANDLE kspl_stdin_ready; /* set while bytes are held, or once the end or a failure came */
static HANDLE kspl_stdin_room; /* set while the buffer has room for the reader */
static INIT_ONCE kspl_stdin_once = INIT_ONCE_STATIC_INIT;

static DWORD WINAPI kspl_stdin_reader(LPVOID arg) {
    HANDLE in = GetStdHandle(STD_INPUT_HANDLE);
    U8 chunk[4096];
    (void)arg;
    for (;;) {
        DWORD got = 0;
        WaitForSingleObject(kspl_stdin_room, INFINITE);
        EnterCriticalSection(&kspl_stdin_lock);
        Sz room = KSPL_STDIN_HOLD - kspl_stdin_len;
        LeaveCriticalSection(&kspl_stdin_lock);
        Sz want = room < (Sz)sizeof(chunk) ? room : (Sz)sizeof(chunk);
        BOOL ok = ReadFile(in, chunk, (DWORD)want, &got, NULL);
        EnterCriticalSection(&kspl_stdin_lock);
        if (!ok || got == 0) {
            /* A pipe whose writer is gone ends as the end of input, as POSIX's read gives 0. */
            kspl_stdin_state = (ok || GetLastError() == ERROR_BROKEN_PIPE) ? 1 : 2;
            SetEvent(kspl_stdin_ready);
            LeaveCriticalSection(&kspl_stdin_lock);
            return 0;
        }
        for (DWORD i = 0; i < got; i++) {
            kspl_stdin_held[(kspl_stdin_start + kspl_stdin_len) % KSPL_STDIN_HOLD] = chunk[i];
            kspl_stdin_len++;
        }
        if (kspl_stdin_len == KSPL_STDIN_HOLD) ResetEvent(kspl_stdin_room);
        SetEvent(kspl_stdin_ready);
        LeaveCriticalSection(&kspl_stdin_lock);
    }
}

static BOOL CALLBACK kspl_stdin_start_reader(PINIT_ONCE once, PVOID arg, PVOID *ctx) {
    (void)once;
    (void)arg;
    (void)ctx;
    InitializeCriticalSection(&kspl_stdin_lock);
    kspl_stdin_ready = CreateEventW(NULL, TRUE, FALSE, NULL);
    kspl_stdin_room = CreateEventW(NULL, TRUE, TRUE, NULL);
    if (kspl_stdin_ready == NULL || kspl_stdin_room == NULL) return FALSE;
    HANDLE t = CreateThread(NULL, 0, kspl_stdin_reader, NULL, 0, NULL);
    if (t == NULL) return FALSE;
    CloseHandle(t);
    return TRUE;
}

KSPL_LINK I64 kspl_stdin_read_for(U8 *buf, Sz cap, I32 timeout_ms) {
    if (!InitOnceExecuteOnce(&kspl_stdin_once, kspl_stdin_start_reader, NULL, NULL)) return -1;
    if (WaitForSingleObject(kspl_stdin_ready, (DWORD)kspl_wait_ms(timeout_ms)) != WAIT_OBJECT_0)
        return -2;
    EnterCriticalSection(&kspl_stdin_lock);
    Sz n = 0;
    while (n < cap && kspl_stdin_len > 0) {
        buf[n++] = kspl_stdin_held[kspl_stdin_start];
        kspl_stdin_start = (kspl_stdin_start + 1) % KSPL_STDIN_HOLD;
        kspl_stdin_len--;
    }
    I64 r = n > 0 ? (I64)n : (kspl_stdin_state == 1 ? 0 : kspl_stdin_state == 2 ? -1 : -2);
    if (kspl_stdin_len == 0 && kspl_stdin_state == 0) ResetEvent(kspl_stdin_ready);
    if (n > 0) SetEvent(kspl_stdin_room);
    LeaveCriticalSection(&kspl_stdin_lock);
    return r;
}
#else
KSPL_LINK I64 kspl_stdin_read_for(U8 *buf, Sz cap, I32 timeout_ms) {
    struct pollfd p;
    p.fd = 0;
    p.events = POLLIN;
    p.revents = 0;
    int r = kspl_poll_whole(&p, 1, kspl_wait_ms(timeout_ms));
    if (r < 0) return -1;
    if (r == 0) return -2;
    /* POLLHUP without POLLIN is a pipe's end; read() then gives 0, as wanted. */
    for (;;) {
        ssize_t n = read(0, buf, cap);
        if (n >= 0) return (I64)n;
        if (errno != EINTR) return -1;
    }
}
#endif
