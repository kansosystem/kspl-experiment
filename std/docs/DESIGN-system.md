# Processes, files, threads, networking and data formats

**This document says why the parts of `std` that reach outside the program work the way they do.** These parts are the process and its children, files and paths, threads, networking and the data formats. The words used across `std` and the table of what was inherited are in [`DESIGN-core.md`](DESIGN-core.md).

## The process: arguments, output, children and the clock

### An argument's destination is declared, and unknown ones are errors

With `std/argparse`, each declared item receives **a pointer to the caller's variable**, so the default is that variable's initial value. An argument that starts with `-` and that nothing declared is an error; it is never skipped.

```kspl
$out: U8[] = "out/result.jsonl" // the default is the variable's initial value itself
$vocab: I64 = 2000
$verbose: = false
$p: = argparse.Parser("build_corpus", "build a corpus", arena)
p.str_opt("--out", out@, "where to write")
p.int_opt("--vocab", vocab@, "the target vocabulary size")
p.flag("--verbose", verbose@, "show the progress")
p.parse_or_exit()
```

The destination carries `$` because argparse rewrites it, which also tells the reader that it changes later. Without it, the diagnostic is `expected 'Bool$@', but got 'Bool@'`. **There is no lookup by name** (`get_str("--out")`), so the compiler catches a misspelt name or a mismatched type.

| Command line | Result |
| :-- | :-- |
| `--out=result.jsonl` | `out` becomes `result.jsonl` |
| `--out=-7`, `--out=` | `out` becomes `-7`, or empty: the value is whatever follows the first `=` |
| `--out result.jsonl` | `out` becomes `result.jsonl`, as with `=` |
| `--out -7`, `--out --verbose` | Refused: "'-7' starts with '-', so it is not taken as one; if it is the value, write '--out=-7'" |
| `--out` as the last argument, or before `--` | Refused: "needs a value, written as '--out <value>' or '--out=<value>'" |
| `--outt=x` (declared nowhere) | Refused as an unknown option |
| `--out=a --out=b` | Refused as `repeated`: an item of one value takes one |
| `-5` as a positional argument | Refused as an unknown option |
| `-` | A positional argument, meaning standard input by convention |
| `-h` | Refused as an unknown option, and the refusal prints the usage |
| `-- -5 --help` | Two positional arguments, `-5` and `--help`. After a lone `--`, nothing is read as an option or a command |

Caution: **Anything that starts with `-` and that no declaration knows is an error.** Besides misspellings, this catches the pieces that the shell makes from a path with a space in it. Ignored, those pieces cause a failure that nobody can trace. The price: a negative number such as `-5`, or a file named `-x`, is positional only after a lone `--`, as POSIX has it.

**A value follows `=`, or is the next argument where that does not start with `-`.** `getopt_long`, Python's `argparse` and Rust's clap all take both spellings. So people type `--data out/x` from habit, and a refusal only made them stop once and type it again. Both spellings follow one rule: the value is the text right after the name.

Caution: **A next argument that starts with `-` is never taken as the value.** In `--root --show`, taking `--show` would serve a folder that does not exist. The refusal names the `=` form with the word as typed (`--offset=-5`), for when it is the value. A lone `--` is never a value either.

**The usage shows the `=` form alone** (`--out=<str>`), since it holds every value, one that starts with `-` too. Positional arguments are taken only where declared (`p.positional`, read from `p.rest`).

**An item of one value given twice is refused** (`repeated`). Taking the later one would let a word appended to a command line undo an earlier one without a trace. An item that can be given many times says so in its declaration (`str_list_opt`, which keeps every value in order). A flag given twice is taken. The price: a script cannot override a default by appending an option to a fixed line.

**Asking about an item declared nowhere stops the program** (`saw`, `saw_empty`). Answered false, a misspelt `saw("--outt")` would read as an item never given, and the check it guards would pass for good. The name is the program's own text, so the mistake is the program's.

**An item has one name, and there are no short names**: `--in-place` has no `-i` (Principle 6). A short letter also means different things per tool: `-i` is in place for `sed`, ignoring case for `grep`, and asking first for `cp`. The cost is typing, in build files and scripts that are written once. `--help` has no `-h` either, since a rule with one exception is two rules; a `-h` is refused, and the refusal prints the usage.

### An option names the subcommands it takes effect on

**An option given with a subcommand that does not act on it is refused.** `p.only_for("--in-place", "fmt")` limits `--in-place` to `fmt`, and the refusal (`not_for_command`) names the subcommands that take it. Accepted, the option would do nothing while the writer believed it took effect. An option without `only_for` takes effect on every subcommand.

**Where an option stands on the line does not matter**: `--std-dir=x info std-dir` and `info --std-dir=x std-dir` mean the same. The parser checks the scope once it has read the whole line, so nobody remembers which level of the line an option belongs to.

**One subcommand can be the default** (`default_command`), chosen when the line names none, as `ksplc a.kspl a.c` compiles. Its name is never typed, since two ways to ask for one thing are two spellings to learn. The name still stands in the usage, in `command` and in `only_for`.

**Each subcommand can carry its usage line** (`command_form`), and the usage lists the options each takes. `print_command_usage` writes one subcommand's line, for the refusal of its arguments. All of it comes from the declarations, so no copy kept by hand drifts.

**A command can take the positional arguments alone** (`command_positional`), as `tool btn OK` names a button and `tool live` takes nothing. Without a `positional` for every command, a word in the command's place that names none is `unknown_command`. `tool strat` is a misspelt `start`, not a file's name. With `positional` declared, the parser cannot tell the two apart, so the word goes to `rest`.

**`--help` after a command's name asks for that command alone** (`help_for`, `print_command_help`): its line, its help and the options that take effect on it. A tool of many commands then answers the one question asked.

The price: a scope is a string of names, separated by spaces. A name no declaration knows stops the program at the declaration, at the first run rather than at compile time.

### A program keeps its own output on an abnormal exit

`panic` (`std/lang`) flushes standard output before `abort()`. But into a pipe (CI's log collection, `| tee`), the C library writes only when its buffer is full. An abnormal exit, death by a signal included, loses everything not flushed. So **the log's last line is not necessarily where the program died**.

So a program whose main clue is how far it got, such as the test harness, calls `io.set_line_buffered()` (the next section).

### A freestanding panic leaves a record for the next start

On freestanding, `panic` sets its message, the stack pointer and a piece of the stack aside in RAM that start-up does not clear. After a warm reset, `std/panic_record` reads it once.

**The message ends with the place**: `index out of bounds in Slice.at (idx: 0, len: 0) at app/motor:41`. The place is the file's last two path parts, split at `/` or `\`. A run-time check's breach gets the same layout, since it stops through `panic`. The record holds 128 bytes, so `panic` cuts a long reason and keeps the place whole. The port's `panic_hook` gets the same text.

Why: on a board with no console, the record is the only report. A panic with no place costs more than the flash that the file names take.

Caution: **The code that keeps the record must not itself crash.** `kspl_get_sp` returns 0 where an architecture lacks it, and a read of address 0 would crash with no word about why. So when `sp == 0`, `panic` does not read the stack. Otherwise, `kspl_panic_stack_words` asks the port how many words are readable, by default zero. So a panic inside an interrupt cannot read past the end of RAM either.

### Standard output has one buffer, the C library's

`io.out()` writes through the C library's stream (`stdout`). Nothing in `std/io` keeps a second buffer above it.

| Where standard output goes | When the bytes are written |
| :-- | :-- |
| A terminal | At each newline (on Windows, at each call). Also before the program waits to read from a terminal, so a prompt shows |
| A pipe or a file | When the buffer is full, at `flush()`, and at a normal exit |
| Any of them, after `io.set_line_buffered()` | At each newline too |
| Any of them, at a `panic` or before a child is started | All that waits is written first |

Standard error waits for nothing: each call is written at once.

**Each `Writer` call is one call into C, the cheapest that does the job**: `s` hands the whole string to `fwrite`, and `c` one byte to `fputc`. A `fprintf` per byte would make printing numbers about four times slower than C.

**Why no buffer of its own**: a panic and the start of a child flush `stdout` in C, and cannot see a buffer above it. So a panic would lose the output before it. A child started with bytes still waiting would write its own output ahead of them.

**Why not unbuffered, or line-buffered everywhere**: into a pipe, that costs a system call per string or per line. Another program usually reads a program's output from a pipe, in blocks. A watched run that wants each line at once asks with `io.set_line_buffered()`.

**Reading does not flush standard output.** On a terminal, the C library already writes waiting output before a read waits. **Into a pipe** (`prog | tee log`), a program that prompts calls `io.out().flush()` before it reads. A flush at every read would cost a filter a system call per byte.

### A write to a freed file stream stops the program

**Its owner closes a `File_stream` with `free()`**, usually by declaring it with `defer` in front. `free()` closes the C stream and leaves the handle null, and the compiler refuses a use of that local after it. **A later write through a pointer stops the program with a message**, since a `Writer` call returns no failure. Otherwise the bytes would be lost, and the program would exit 0. `read` and `sync` can report a failure, so they refuse it as `invalid_arg`. `File_stream` conforms to `Move_only`, since a copy would keep the stream its original closes.

**Standard output and standard error are not `File_stream`s.** The whole program shares them, so `out()` / `err()` hand out a stream of another type. It holds which stream to write, not the C library's handle, so two threads that print first at once write nothing shared. It has no `free()`, so no part of the program can close the stream every other part writes to.

### A crash names what happened, in one line

The OS, not a check of the language, stops a write through a null pointer or a recursion that runs its stack out. Left there, the program ends without a word, and a parent sees only 139. **With an OS, the runtime writes one line to standard error. Then it lets the fault end the program as it would have.**

| What the fault's address says | The line (POSIX; Windows names the exception, such as `STATUS_ACCESS_VIOLATION`) |
| :-- | :-- |
| It lies in the first page: a null pointer, with a field's offset added | `crash: null pointer dereference (SIGSEGV at address 0x0)` |
| It lies at the end of the thread's stack | `crash: stack overflow (SIGSEGV at address 0x7ffc5d4b8ee8)` |
| Anywhere else | `crash: invalid memory access (SIGSEGV at address 0x…)`, or `crash: bus error (SIGBUS …)` |

* **The exit code stays the fault's own.** POSIX puts the signal back to its default and raises it again, so a parent reads 139, and a core dump is written where enabled. Windows ends with the exception's code, read as 139 ("A child's end is one code on every OS" below).
* **The prefix is `crash: `, not `panic: `.** A panic is the program's stop at a rule it checks ("Conditions that stop execution at run time" in [`../../docs/SPEC-programming-language.md`](../../docs/SPEC-programming-language.md)). A crash is the OS's stop, at an address.
* **No trace is printed.** A walk of the stack inside a fault handler is safe only with an unwinder, which the runtime does not carry on every OS. A debugger on a build with `-g`, as a compile to an executable makes, says where.
* **The handler calls only what is safe there** (write, signal, raise). It does not flush standard output, since the fault can strike while the C library holds its locks.
* **A handler already in place is kept** (a sanitizer's, a host program's). A library takes none, since its host owns the signals.
* **An overflow handler needs stack room reserved before the stack runs out.** POSIX uses a separate 64 KiB stack. Windows reserves 64 KiB on the thread's own stack with `SetThreadStackGuarantee`. The runtime prepares the main thread and each `std/thread` thread. A thread started by C code is not prepared, so its overflow can end with 139 and no line.
* **Freestanding has no OS to stop the access**, so nothing here applies to it.

The implementation is "A crash says what happened" in [`../../ksplc/gen/runtime/hosted.c`](../../ksplc/gen/runtime/hosted.c). The check is `make test-runtime` (the `crash_*` cases in `ksplc/tests/runtime/stops.kspl`).

### A signal handler stays set

`sys.set_signal_handler` sets a handler that runs at every delivery of its signal. C's `signal()` does not promise that. Under `-std=c99` on glibc, and always on Windows, the first delivery puts the default back. A second signal then ends the program, and setting the handler again inside it leaves a gap.

* **POSIX sets the handler with `sigaction`**, as glibc's and BSD's own `signal()` do by default. Windows has no `sigaction`, so the runtime sets the handler again before it calls the program's.
* **A read or write that the signal cuts short goes on** (`SA_RESTART`). The runtime makes its own calls again after a signal, but C code that the program calls is out of its reach. Without it, a signal would make `fread` or a C library's read fail.
* **`std/libc` does not publish C's `signal()`.** It would be a second way to set a handler, and the one that loses it.

The implementation is "A handler the program sets stays set" in [`../../ksplc/gen/runtime/hosted.c`](../../ksplc/gen/runtime/hosted.c). The check is `test_signal_handler_stays` in [`../tests/net_test.kspl`](../tests/net_test.kspl), which `make debug` runs.

### A run of checks goes past failures, naming them last

| Shape | Calls | Stops at the first failure? | Suits |
| :-- | :-- | :-- | :-- |
| Tests one at a time | `start` / `pass` / `skip` | Yes, at `std/lang`'s panic | Ordinary unit tests |
| **A run of checks** | `begin` / `check` / `finish` | No: it goes on past a `FAIL` line, and ends with one `RESULT:` line that names every check that failed | A run with something to stop before it ends, such as a server still on its port. Also many independent checks, where the first failure is not the only one worth reading |

The exit code is the verdict.

**The names on the `RESULT:` line are copied into the tally's own room** (`Names` in `std/verdict.kspl`). A caller often builds a name for `check` in its scratch arena and frees it straight after. An allocation instead would make the tally the one part of a failing run that can itself fail.

**A child's run is read here too** (`run_child` / `run_children`). Its stdout and stderr come back as one text, since a diagnostic appears on either. A run that could not start, or was killed, has no code, and says why in that text. `exited_with(code)` asks whether the run ended by itself with that code. Each run waits at most the limit the check passes, `DEFAULT_TIMEOUT_MS` where it has no reason for another. `run_children` runs `jobs()` children side by side, in the input's order, so the judging code is the same either way.

**A finding is indented on the lines below its `FAIL` line**, since the gates read a line by its head (`FAIL `, `RESULT:`).

Why a walk that walked nothing fails is at `check_list` in `std/verdict.kspl`. Why this stands in `std` is "What tests share stands in std" in [`../../docs/DESIGN-repository.md`](../../docs/DESIGN-repository.md). The check is `make debug`, which runs each shape as a child and holds its whole output.

### Fuzzing watches the program from outside

*Fuzzing* feeds a program many broken inputs to find crashes.

**A round of `std/fuzz` is one run of the program.** The driver judges it from outside by how it ended: its exit code, an announced stop, or no end within the wait. Nothing is built into the program: no coverage instrumentation, no entry point called in the fuzzer's own process.

**Why**: in another process, a crash is seen; inside the fuzzer's, it would take the tally down with it. With nothing built in, the same fuzzing runs on all three platforms with the C compiler as it is. `std/prng` is KSPL, so the same seed, seeds and count give the same rounds everywhere. A developer reproduces a gate's failure from the two numbers it prints.

**The program under test is built with the address sanitizer where the C compiler holds its runtime** (`fuzz.Sanitized`). The driver builds it (`fuzz.build`), so this choice is written once, not in each package's `Makefile`. Built plain, a read past an allocation's end that stays inside a mapped page returns a stale byte, and the round ends well. With the sanitizer, the read stops at its line. **The driver tells the sanitizer to end with a code of its own** (`exitcode=86` in `ASAN_OPTIONS`). Its default, 1, is the program's own refusal, so a stop it made would count as an answer. `report_asan` prints a check where the sanitizer is in or required, and a skip where the toolchain holds no runtime.

**A round past its wait runs again with five times the wait** before it counts as not ending. A crowded machine slows a finite round. `check_reach` keeps a run that tried nothing from passing. Without it, a mutation that broke every seed at the parser's entry would go green.

**What this gives up**: coverage and speed. A coverage-guided fuzzer reaches deep paths that a blind one reaches only by luck. Here the seeds carry the depth: real files, and seeds from each writer. A process per round is also far slower than a call.

**std's own fuzz (`make test-fuzz`) aims at each reader of outside bytes**, and checks a round trip wherever std holds a writer. `std/tests/read_prog.kspl` is told the kind of each input:

| Kind | What reads it | What must hold besides an end |
| :-- | :-- | :-- |
| `json` | `json.parse` | The value is written (`dump`, flat and indented) and read back. The result `equals` the one read, and is written the same again |
| `url` | `url.decode_component`, `url.parse_query` | A component, encoded (`url.encode`), decodes to itself. The pairs, encoded into a query, parse back to the same pairs in order |
| `regex` | `Regex.compile`, then matching | `is_match`, `find` and `find_all`'s first match agree. A search visits no more states per byte than the program holds, plus one |
| `http-req` | `http.parse_request` | None |
| `http-res` | `http.parse_response` | A response that the writer takes (`format_response`) reads back as the status, headers and body it was given, and is written the same again |
| `http-write` | `http.format_request` and `format_response`, given fields split at each 0 byte | What the writer takes reads back the same: the method and target or the status, the headers in order with the writer's `Content-Length`, and the body |
| `jsonrpc` | `jsonrpc.take_frame`, over a stream of frames | The frames before the first broken one are the same whether the bytes arrive at once, singly or seven at a time. Each body, framed again (`frame_into`), is taken back the same |
| `argv` | `argparse.Parser.parse_list`, with flags, values, a repeated item, positionals, `--`, a command chosen by name and by flag, and a command taking an uninterpreted rest | What it read, written back as a command line, parses to the same values, items given, command and positionals |

**Every seed is read once before any mutation** (`fuzz.check_seeds`). A seed that the program refuses is dropped, unless the program's own writer made it. A seed that stops the program fails, or it would hide a crash. **A broken round trip stops with `assert`**, so the driver counts it among the announced stops. Under the fuzz, the trip runs on every value a mutation reaches, beyond those a unit test thought of.

### Writing to a closed pipe returns an error value

POSIX ends a process that writes to a pipe whose reader has closed (SIGPIPE's default). So a server whose peer leaves, an ordinary event, dies **without printing anything**. **The runtime ignores SIGPIPE, and a function that writes returns the refusal as a value.**

| Where the write goes | What happens when the reader is gone |
| :-- | :-- |
| A child's standard input (`Piped_child.write`) | Fails as `Write_end.closed` |
| A socket (`std/net`'s send) | Returns a failure |
| The program's own standard output | The program ends quietly, as `prog \| head` expects, unless it set its own SIGPIPE handler |
| Anything, inside a child the program starts | SIGPIPE's default is back, so the child dies as usual |

**Standard output is the exception**, since Unix promises that `prog | head` ends quietly. Once a write comes up short, `std/io` restores SIGPIPE's default and raises it on itself. A buffered `fwrite` reports that it wrote, so the flush passes the same check.

**A SIGPIPE handler that the program sets stays in charge.** Its handler runs at every delivery ("A signal handler stays set"), and it ran at the failed write already. So `std/io` raises nothing and keeps the program running. Standard output then fails the exit, as any other refused write does.

Caution: **Do not stop at only ignoring it.** The output is then silently discarded, and the program runs on with its destination lost.

**A socket's write fails as a value even in a library**, where SIGPIPE stays with the host program. Otherwise a server library would kill its host the first time a client left. The runtime passes `MSG_NOSIGNAL` on each send, or sets `SO_NOSIGPIPE` where the OS has no such flag. A pipe's write stays the program's to handle.

**Do not carry the ignoring setting over to a child.** It survives exec, so `git`, `clang` or a shell pipeline would not die either, and `yes | head -1` would never finish. The runtime restores it between the fork and the exec.

The implementation is "Writing when nobody is left to read it" in [`../../ksplc/gen/runtime/hosted_io.c`](../../ksplc/gen/runtime/hosted_io.c). The check is `make test-broken-pipe`.

### Standard output that cannot be written fails the exit

**A program whose standard output was refused ends with 1 and one line on standard error**, even where `main` returned 0. A full disk under `prog > out.txt` refuses a write, and so does a removed device. A `Writer` call returns no failure, so without this the file stands empty or cut, and the caller takes it as whole.

The runtime checks once, as the program ends: on a return from `main` and on `sys.exit`. It flushes standard output and asks the C stream whether any write failed.

| How standard output ended | What the program does |
| :-- | :-- |
| Every write arrived | Ends with its own code |
| A closed pipe (`prog \| head`) | Ends quietly, as the section above decides |
| Any other refusal | Writes `[Kanso] Error: standard output could not be written (<reason>)` and ends with 1 |

**Why at the end, not at each write**: a `Writer` call cannot return a failure, and a buffered write is refused only at a flush. One check at the end catches every write the program made. A panic and a crash do not reach it: their own line is already the failure.

Caution: **The exit code becomes 1 even where the program chose another.** The check runs inside `exit`, after the code is given, and the C library has no way to read it there.

The implementation is "Standard output that could not be written fails the exit" in [`../../ksplc/gen/runtime/hosted_io.c`](../../ksplc/gen/runtime/hosted_io.c). The check is `make test-broken-pipe`.

### Parallel children's output comes through files, not pipes

`std/subproc`'s `run_each` and `run_many` start several children at once. They send each child's two output streams to files in the caller's directory, and read them once the child has ended and been reaped.

**Why not pipes**: a pipe fills before the parent reads it, and the child stops. Watching every child's pipe at once needs a `poll` set or threads, which only the C runtime could hold. A file does not fill, so starting and waiting in order is enough, and the scheduling stays in KSPL. The cost is the trip through the disk.

**Why not `run_capture` on threads**: each call copies its output into the caller's arena, which is not safe to share between threads.

**A child is reaped as it ends, whichever ends first.** Waiting on the oldest first would leave the slots that quicker children freed idle behind a slow one.

**Two functions hand the results over, by when the caller wants them:**

| Function | The results come | For |
| :-- | :-- | :-- |
| `run_each` | To a callback, each as its job ends, with the job's place in the list | A tool that reports progress: 200 compiles show each result at once, not minutes of silence |
| `run_many` | As one list in the jobs' order, once all have ended | A caller that reads them side by side and needs no mapping |

**`run_many` collects what `run_each` hands over**, so one implementation starts, limits and reaps the children. A job that cannot start reaches the callback as `spawn_failed` when it is tried.

**The callback is a `Callable2`**, since a caller needs captures: a counter for `[3/200]`, or the list it fills. Python's `as_completed` and Rust's `JoinSet::join_next` instead hand the caller a loop to drive. A loop needs an object that holds the running children between calls, which the caller must keep and free. With the callback, those children stay inside one call, and none outlives it.

**A result handed over is the callback's**: with a null arena, it frees the two outputs with `dealloc`. No child is reaped while the callback runs, so a slow callback holds a free slot.

**Each child has a time limit of its own**, counted from its start. Past it, the child is killed with all it started, and comes back with no exit code and what it wrote by then. A limit over the whole batch would grow too short as the batch grows. POSIX's `waitpid` takes no time limit, so a wait looks again after a pause that doubles from 1 ms up to 10 ms.

### Three ways to start a child process, by its output

`std/subproc` has one function per purpose, not one function with options: collect everything, keep it running, or talk back and forth. With this split, nobody can write the combinations that hang.

| What is wanted | The function | Where the output goes |
| :-- | :-- | :-- |
| Run it and collect everything | `run_capture(argv, cwd, timeout_ms, cap, arena)` | The parent's memory (cut at the cap) |
| Run it, collect its standard output, and fail on any exit but 0 | `run(argv, cwd, timeout_ms, cap, arena)` | The parent's memory (cut at the cap) |
| Run it where the parent writes, and wait | `spawn_wait(argv, cwd)` | Inherited (the terminal) |
| Start it where the parent writes, without waiting | `spawn_async(argv, cwd)` + `wait()` | Inherited (the terminal) |
| Run many side by side and collect everything | `run_many(jobs, …)` | Files in a directory (the section above) |
| Keep it running | `spawn_redirect(argv, cwd, out_path, err_path)` | Files the caller named |
| Run a helper only while the starter runs, stopped by the same Ctrl+C | `spawn_beside(argv, cwd, out_path, err_path)` | Files the caller named |
| Hand it input and let it write where the parent does | `spawn_feed(argv, cwd, input, idle_ms)` | Inherited (the terminal) |
| Let it write where the parent does, as it goes, and stop it with all it started at a time limit | `spawn_limited(argv, cwd, timeout_ms)` + `wait(wait_ms)` | Inherited (the terminal) |
| Talk back and forth | `spawn_piped(argv, cwd)` + `read(buf, timeout_ms)` | A pipe (with a timeout) |
| Talk back and forth with a helper that lives as long as the caller | `spawn_piped_shared_err(argv, cwd)` + `read(buf, timeout_ms)` | A pipe; standard error is inherited (the caller's log) |

Python's `subprocess` and Java's `ProcessBuilder` take options on one function, which is easier to start writing. But **that shape cannot stop the combinations that deadlock**. A wait for the child to finish, while the parent is still attached to its pipe, stalls once the buffer fills:

```mermaid
sequenceDiagram
    participant P as parent
    participant B as pipe buffer
    participant C as child
    P->>P: wait for the child to end
    C->>B: write output
    Note over B: the buffer fills
    C->>B: write more, and block until someone reads
    Note over P,C: the parent waits for the child, the child waits for the parent
```

**Why only the functions that use a pipe take a timeout**: only a pipe's buffer can fill. So the timeout is an argument of the read, of the write, and of `spawn_feed`, and its expiry comes back as a value. It also tells a slow child from a dead one, which returns 0. The time limit of `run_capture`, `run_many` and `spawn_limited` is another thing: it bounds the child's whole run.

**A helper that lives as long as its caller shares the caller's standard error** (`spawn_piped_shared_err`). The caller waits on the answer, so nothing would read a third pipe in that time. Once full, it would stop the helper, and a helper that dies would leave its last words in it. Shared, they reach the caller's log as they come.

**Inherited and file-directed children share `Child`**, with `wait`, `alive` and `kill`. Neither needs its outputs drained before a wait, so one type serves one lifetime. `Child` has no read method: inherited output goes to the terminal, and redirected output to files. `Piped_child` stays separate and has no blocking `wait`, because its pipes can fill.

**Both are `Move_only`, and a repeated `wait` or `kill` does nothing.** The runtime frees the child's record when it reaps the child, so each call clears its handle. A copy would still hold the freed record, so it is refused.

**A child with a time limit is a type of its own, `Limited_child`, also `Move_only`.** Its limit is fixed at the start and holds however the caller waits. `wait(wait_ms)` comes back with one of three answers:

* `ended(code)` when the child ended.
* `running` when its own wait passes first.
* `timed_out` once the limit has stopped the child with all it started.

After `ended` or `timed_out`, a wait gives none at once. It has no `kill`: its limit is its stop. `Child` takes no limit, since `spawn_redirect`'s child is meant to outlive its starter.

**Why `spawn_redirect` alone asks for no console window**: on Windows, its child would otherwise get a new window showing nothing, since it writes to files. The functions that collect must not ask, since Ctrl+C does not reach a detached child.

**Why `spawn_beside` is a function of its own**: its child writes to files too, yet stays on the starter's console. Ctrl+C at that console then stops both, so a helper such as a model server never outlives the command that started it. `spawn_redirect`'s child has no console on Windows, so it outlives its starter there, as a server opened by a double click must. On POSIX the two start a child the same way.

**A child that does not take all its input has no exit code to give** (`spawn_feed`'s `Feed_error.input_not_taken`). Its code would answer for part of the input, as a compiler fed half a program would. So the child is stopped and the call fails when it closed its input, ended early, or took none of it for `idle_ms`.

**Reading a finished child's output as one text is a way to read the result, not another function** (`Run_result.text`).

**The split is on the KSPL side.** C starts a child one way, `kspl_proc_start`, given the arguments, the working directory, and a pipe or a file for each standard stream. The functions combine it in KSPL with `kspl_proc_poll` / `kspl_proc_read` / `kspl_proc_wait` / `kspl_proc_kill`, for the cap, the timeout and the kill.

Caution: **Do not add a per-purpose way to start a child to C**, for the reason in "How std reaches the operating system" in [`DESIGN-core.md`](DESIGN-core.md). C keeps only what needs the OS's API: `fork` / `CreateProcessW`, pipes, Windows's command-line quoting, and the UTF-16 conversion.

### A bare program name is looked up in PATH alone

**`argv[0]` without a directory is looked up in PATH and nowhere else, on every OS.** `std/subproc` does the search itself on both.

| Where the OS looks, in order | POSIX `execvp` | Windows `CreateProcessW` | `std/subproc` |
| :-- | :-- | :-- | :-- |
| This executable's directory | — | 1 | — |
| The current directory | where PATH has an empty entry | 2 | — |
| The system directory | — | 3 | — |
| The Windows directory | — | 4 | — |
| The directories PATH names | 1 | 5 | 1 |

* **An empty PATH entry names no folder.** `execvp` reads one (`a::b`, or a `:` at either end) as the current directory, so a `cc` in a cloned repository would run in place of the compiler. An unset PATH finds nothing.
* **On POSIX, the rest is `execvp`'s search.** A folder that does not hold the name, or holds it as a file that cannot run, passes the search to the next folder. A file that the OS cannot start fails, as one named by its path does ("A child that cannot start fails the start everywhere" below).

Left to Windows, a `cc.exe` in a cloned repository would run in place of the compiler, and `bash` would start WSL's launcher. So on Windows too, `std/subproc` looks the name up in PATH itself. It puts the full path found in the command line, and a name not found fails to start with error 2, as POSIX gives `ENOENT`.

* **A name with no extension is tried with `.exe`, `.com`, `.bat` and `.cmd`**, in that order, in each folder before the next. These are the extensions `fs.can_run` accepts, so `npm` finds `npm.cmd`. `PATHEXT` is not read: whoever can change it could get something else started.
* **A batch file found this way is refused arguments that `cmd.exe` would read as commands**, as one named in full is.
* **A PATH entry in quotes can hold a `;`**: the entry ends at the first `;` outside quotes.

### A relative program path starts at the child's working directory

**A relative path with a directory part (`./tool`, `bin/tool`) is read from the child's working directory**, where the start is given one. POSIX reads it so: the child changes directory, then execs. `CreateProcessW` reads it from the parent's directory, so on Windows `std/subproc` joins it onto the working directory itself. Otherwise one call would run a different program, or none, per OS. Rust leaves this case "platform specific and unstable"; Go joins it, as here.

**On Windows, every program path reaches the OS full, with `\` alone.** `std/subproc` joins a relative one onto the child's working directory, then onto the parent's while it is still relative. Each `/` then becomes `\`. Left to `CreateProcessW`, a relative path is read by the OS's own rules: `out\tool.exe` started there, but `out/tool.exe` failed to start. A full path leaves the OS nothing to read or look up. **The child still reads its `argv[0]` as the caller wrote it**, as on POSIX. The full path goes to the OS beside the command line, not in it. `sys.script_path` compares `argv[0]`, and `sys.program_name` shows it. A batch file is the exception: cmd.exe reads the program from the line, so the line names its full path. **A program named with no extension takes `.exe`**, as the OS adds it to a program on the command line. MSYS2's `$(MAKE)` is `/usr/bin/make`. So a program path starts the same program with `/` or `\`, relative or absolute, with a working directory or without, as on POSIX. Every function that starts a child goes through this one place (`kspl_win_program_path` in [`../../ksplc/gen/runtime/hosted_spawn.c`](../../ksplc/gen/runtime/hosted_spawn.c)). It touches no OS, so its answers are checked on every OS.

* **A rooted path (`\tool`) and a drive's relative path (`C:tool`) are left to the OS.** POSIX has neither, so no meaning there has to be kept.

### On Windows, an argument is quoted only where needed

**Windows hands a child one command line, not a list**, and the child splits it again. `std/subproc` builds that line in one place (`kspl_win_build_cmdline` in [`../../ksplc/gen/runtime/hosted_spawn.c`](../../ksplc/gen/runtime/hosted_spawn.c)), by the rules of Microsoft's C runtime.

| Part of the line | In quotes |
| :-- | :-- |
| The program (`argv[0]`) | Always: its path can hold a space |
| An argument made of letters, digits, bytes past ASCII and `- _ . / \ : = + ,` alone, not starting with `@` | No: it is copied as it is |
| Any other argument, the empty one included | Yes. A `"` inside becomes `\"`, and the backslashes before a `"` are doubled |
| Every argument of a batch file | Always, for the reason below |

**Why not quote every argument**: a program with its own argument reader does not take a quoted switch. `attrib "+r" "x.txt"` marks nothing and still ends with 0. `cmd`, `findstr` and `net` read their switches the same way. A program that uses the C runtime's reader gets the same arguments either way.

**What this gives up**:

* **A program that splits its line by other rules can still read an argument differently.** No single line serves every reader. An argument with a space reaches `attrib` in quotes, as before.
* **Only a batch file is fully guarded against `cmd.exe`.** A caller can name `cmd.exe` itself as the program, as in `cmd /c echo <text>`. Nothing is refused there, so do not hand `cmd /c` a text from outside:
  * `%VAR%` in an argument still expands, and so does `!VAR!` under delayed expansion. Quotes stop neither.
  * A `"` in an argument is written as `\"`. `cmd.exe` does not know that form, so the `"` ends the quoting.
  * `echo` and the other commands built into `cmd.exe` show the quotes as part of the text.
  * A quoted argument right after `/c` loses its quotes: `cmd.exe` drops the first and last quote of the line, so a `&` there acts again.

**Why the rule lists what is safe, not what is not**: three readers stand behind one line, and each has signs of its own.

| Reader | What it does with a bare argument |
| :-- | :-- |
| Microsoft's C runtime | Splits at a space or a tab |
| `cmd.exe`, where the caller names it as the program | Reads `&`, `\|`, `<`, `>`, `^`, `(` and `)` as commands: `cmd /c echo a&b` would run `b` |
| A program built on Cygwin, MSYS2 or mingw-w64, such as `git` and `sh` | Expands `*`, `?`, `[`, `{` and `'` into file names, and reads a leading `@` as a file of arguments |

Inside quotes, each of the three takes these signs as they are. A list of the unsafe signs would miss the next reader's own. So an argument stays bare only where it holds nothing but the plain ones. A program that uses the C runtime's reader gets the same argument either way.

**A batch file (`.bat` / `.cmd`) refuses an argument that holds `"`, `%`, `!` or a line break.** Windows hands a batch file to `cmd.exe`, which parses the command line again. There, `\"` means nothing, so a `"` closes the quoting and the rest runs as a command, and `%` and `!` expand inside quotes. An escape would depend on settings the parent cannot see (delayed expansion is a registry switch). Without those characters, `cmd.exe` takes `&|<>^()` inside quotes as they are.

### A child that cannot start fails the start everywhere

**Every function in `std/subproc` gives `spawn_failed` for a program that cannot start**, never an exit code. That covers a program that is missing or cannot run, and one that cannot be given its working directory or output files. **A file named by its path that is not a program the OS can start fails too.** POSIX's `execvp` would hand such a file to `/bin/sh`, so a damaged or empty program would run as a shell script, or as nothing with exit 0. So every start goes to `execv`, which refuses it, a bare name too once the search has found it. `CreateProcessW` fails for each of those by itself. POSIX meets the failure in the forked child, after the fork has succeeded. So the child writes a byte on a pipe that the start already waits on, which closes by itself when `exec` succeeds (*close-on-exec*).

```mermaid
sequenceDiagram
    participant P as the start (parent)
    participant C as the child
    P->>P: open a close-on-exec pipe
    P->>C: fork
    C->>C: change directory, set up the three streams
    alt exec succeeds
        C-->>P: the pipe closes by itself at exec
        P->>P: return the running child
    else a step fails
        C-->>P: write one byte on the pipe, then exit
        P->>P: reap the child, fail with spawn_failed
    end
```

**Why not the shell's 127**: a program that runs and exits 127 gives it too, as does a missing shared library on POSIX. And Windows has no such code, so a caller reading 127 as "missing" would be right on POSIX alone.

### A child's end is one code on every OS

A *signal* is how POSIX tells a process about an event such as a crash (`SIGSEGV` for a bad memory access). **A child that crashed or was killed ends as 128 + the signal number, on every OS**, as in the shell. A segmentation fault is 139, and an abort is 134. Windows has no signals: a crash ends the process with the exception's NTSTATUS, and `__fastfail` with `STATUS_STACK_BUFFER_OVERRUN`. So on Windows, each is read as the signal that POSIX raises for the same fault:

| How the child ended on Windows | Read as | Code |
| :-- | :-- | :-- |
| `STATUS_ACCESS_VIOLATION`, `STATUS_STACK_OVERFLOW` | `SIGSEGV` | 139 |
| `STATUS_ILLEGAL_INSTRUCTION` | `SIGILL` | 132 |
| `STATUS_FLOAT_DENORMAL_OPERAND`, `STATUS_FLOAT_DIVIDE_BY_ZERO`, `STATUS_FLOAT_INEXACT_RESULT`, `STATUS_FLOAT_INVALID_OPERATION`, `STATUS_FLOAT_OVERFLOW`, `STATUS_FLOAT_STACK_CHECK`, `STATUS_FLOAT_UNDERFLOW`, `STATUS_INTEGER_DIVIDE_BY_ZERO`, `STATUS_INTEGER_OVERFLOW` | `SIGFPE` | 136 |
| `STATUS_STACK_BUFFER_OVERRUN` (`__fastfail`, UCRT's `abort()` by default, and every KSPL program's) | `SIGABRT` | 134 |
| `STATUS_CONTROL_C_EXIT` | `SIGINT` | 130 |
| `STATUS_DLL_NOT_FOUND` | the loader's 127, as on POSIX for a missing shared library | 127 |

Any other code is the child's own, a negative one included. The table's copy in the runtime is `kspl_win_status_code` in `ksplc/gen/runtime/hosted_proc.c`, and `make test-conventions` checks that the two agree. It touches no OS, so std's tests check it on every OS. A fault with no single POSIX signal stays as Windows gives it: an in-page error is `SIGBUS` on Linux and macOS, under different numbers.

**A KSPL program's own abnormal end is `STATUS_STACK_BUFFER_OVERRUN` on Windows, whatever the C runtime does.** A panic and the run-time checks end in `abort()`, which raises `SIGABRT` first. The runtime's handler ends the process there with that code (`kspl_end_on_abort` in `ksplc/gen/runtime/hosted.c`). Left alone, msvcrt's `abort()` exits 3, and UCRT's exits 3 or fails fast, by a setting.

**Exit code 3 is not read as an abort.** A program that ends normally with 3 gives it too (robocopy's "files copied, extra files present"). The cost: a program built against msvcrt, or UCRT without fault reporting, that calls `abort()` reads as 3.

**Whether the child has finished is not one of the codes.** `Piped_child.exit_code` returns an `I32?`, none while the child runs. A number set aside for "still running" is some child's exit code: Windows's `exit(-1)` ends with -1. A kill by `Child.kill` or `Piped_child.kill` reaps the child and gives no code.

### A time limit stops the child and all it started

**`run_capture`, `run`, `run_many` and `spawn_limited` stop a child at its time limit together with every process it started.** A child is often a shell or a compiler driver: `cc` starts the compiler proper and the assembler. Killed alone, the child leaves those running, writing files and holding its output open.

**So on POSIX these children lead a process group of their own. On Windows, they are put in a job object of their own.** The kill goes to the group, or ends the job. On Windows, the child starts suspended and runs only once it is in the job, so nothing it starts begins outside it.

**A terminal's signals are passed on.** A group of its own is outside the terminal's foreground group, so Ctrl+C and a hangup reach the starter alone. So while such a child runs, the runtime takes `SIGINT`, `SIGQUIT`, `SIGHUP` and `SIGTERM`. It passes each on to every group it holds, then ends by the signal as it would have by default. **It takes a signal only where the signal is still at its default**: a program that ignores or handles one has chosen how it ends. Windows needs none of this, since a console's Ctrl+C reaches every process attached to it.

**The other ways to start a child stay in the starter's group.** The OS stops a child outside the foreground group that reads the terminal. So the children of `spawn_wait` and `spawn_async`, which are on the terminal, would hang an interactive tool. `spawn_redirect`'s child is meant to outlive its starter. `Child.kill` and `Piped_child.kill` stop the child alone.

**The kill asks the group to end before it forces the group to.**

1. The kill sends `SIGTERM` to the group, with `SIGCONT`, since a stopped process takes no other signal.
2. It waits until every process in the group has ended, or until a grace of half a second has passed.
3. It sends `SIGKILL` to whatever is left.

The wait ends as soon as the group is empty. A KSPL program inside the group can lead groups of its own, and passes the `SIGTERM` on to them, which `SIGKILL` alone would prevent. The grace is the room for that hand-off. On Windows, a job made inside a job is nested in it.

**`spawn_limited`'s child writes on the terminal from a group of its own, and reads an empty standard input.** A write from outside the foreground group is allowed, so its output reaches the screen as it comes. A read would be stopped, so its standard input is a pipe closed at the start.

**The children of `run_capture`, `run` and `run_many` read an empty standard input too.** They are also in a group of their own. A child that read a terminal from there would be stopped by the OS (`SIGTTIN`) until its limit, with no word why. With a pipe closed at the start, it reads an end at once. **Input piped to the starter does not reach these children.** A child that must read the starter's input runs through `spawn_wait`, or gets its input through `spawn_feed`.

What this gives up:

| Case | What happens |
| :-- | :-- |
| A child stopped at its limit asks something on the terminal itself (a password prompt that opens `/dev/tty`), or changes the terminal's modes | The OS stops it until the limit ends it. Its standard input is empty, so only a read of the terminal itself does this. A tool that must ask runs through `spawn_wait` |
| The terminal is set to stop a background writer (`stty tostop`) | `spawn_limited`'s child is stopped at its first write until the limit ends it |
| A process that the child started leaves the group on purpose (a daemon that calls `setsid`) | It is not stopped |
| On POSIX, a process that the child started leads a group of its own. Its starter does not pass `SIGTERM` on (a shell's job control, another language's runner) | It runs until it ends. A KSPL starter at its default passes `SIGTERM` on. Windows nests a job inside the job, so there it is stopped either way |
| A process in the group handles or ignores `SIGTERM` | It has the grace, half a second, and is then killed. A KSPL starter that handles `SIGTERM` itself passes nothing on, as it chose |
| The members that ended are reaped late (a container whose first process reaps orphans slowly, or never) | An ended process counts as in the group until reaped, and nothing portable tells it from a live one. So the kill waits out the whole grace |
| The child has ended and been reaped | Nothing is stopped. On POSIX, the group's number was the child's process ID, which the OS can hand to a stranger. Windows keeps the job but stops nothing either, so the two agree |

**The job object does not kill on close.** With that setting, what the child left running at a normal end would die when the starter lets the job go, or crashes. On POSIX it runs on, so one call would end differently per OS.

### A child's outputs are read briefly past its end

**Once the child itself has ended, `run_capture` reads its outputs for `PIPE_GRACE_MS` (100 ms) more.** Then it closes them and returns the child's own exit code. A process the child started without redirecting its outputs (`server &` in a shell script) holds the pipes open. Waiting for them to close would run to the time limit, and report a child that ended in time as stopped.

**Nothing that the child itself wrote is lost**: once it has ended, all it wrote is in the pipes. When the grace or the time limit ends, what the pipes hold is still read, without waiting. The grace is counted on the clock, and this program can wait for the CPU past it with the child's output unread. That read stops at 1 MiB, more than a full pipe holds, so a process that writes for good cannot hold it. The grace can cut only what the processes it left behind write later. Those are not killed, since only a time limit stops what a child started. `run_many` collects through files, which a leftover process cannot hold open.

### A child holds only the streams it is handed

**A child gets its three standard streams and nothing else that the runtime opened.** Every socket, file and pipe end the runtime opens is closed on exec (POSIX) or not inheritable (Windows). A copy in a child keeps what it names alive for as long as the child runs:

* A server that started a helper could not bind its port again after it closed its listener.
* The server's client would never see the connection close.
* A reader would wait for a pipe's end until an unrelated child exits.

**The mark is given in the call that opens** (`SOCK_CLOEXEC`, `accept4`, `pipe2`, `O_CLOEXEC`, `WSA_FLAG_NO_HANDLE_INHERIT`). Given afterwards, a child started from another thread in between would take the copy. Some opens have no such call: a socket or a pipe on macOS, and an accepted socket on Windows. There the mark is given right after. On macOS, the starts take turns from their first pipe to the fork, so one start's pipes never reach another start's child.

**On Windows, each child is handed a list of exactly its three handles** (`PROC_THREAD_ATTRIBUTE_HANDLE_LIST`). Otherwise it would get every inheritable handle, such as another thread's start's pipe ends. A lock around the starts would make them wait on each other, and still pass a handle that some library made inheritable.

**A start returns once the child has exec'd.** Until then, the forked copy holds every descriptor of the parent, so a listener closed right after the start could not be bound again.

**`std/io`'s `open` takes C11's mode letters alone** (`r`, `w`, `a`, then `+`, `b`, and `x` after `w`), and refuses any other. It builds the open flags itself to give the mark. A letter that one C library reads and another skips would mean two things.

**What this gives up**:

* On POSIX, a descriptor that a foreign C library opens without the mark still reaches a child. Closing everything in the child would cost a walk over every possible descriptor per start, which is slow where the limit is high.
* **On a POSIX system other than Linux, such as macOS, a socket can still reach a child.** The turns cover only the starts' pipes. A socket opened or accepted on one thread is marked right after. A start on another thread can fork between the two calls.
  * What it costs: the child holds that socket until it ends. Until then, its peer does not see the connection close, or a closed listener's port cannot be bound again.
  * Why it is accepted: the window is two calls wide, and only a start on another thread at that moment meets it. To close it, every socket open and accept would have to take its turn with the starts. A server's accept waits for a connection, so it would hold up every start in the process for as long.

### The clock has separate functions for 'elapsed' and 'date-time'

| Function | The clock | Use it for |
| :-- | :-- | :-- |
| `std/sys`'s `mono_us()` | Monotonic: it only moves forward, and only differences mean anything | Elapsed time, timeouts |
| `std/sys`'s `wall_seconds()` | The wall clock, as epoch seconds | The date and time |

Caution: **Do not measure elapsed time with the wall clock.** NTP or a user can set it back, which gives a negative difference. A timeout reads that as "not yet", and waits a whole round.

**No function for CPU time is held.** CPU time does not advance during a wait, so as elapsed time it erases whole spans. If it is needed, add it under another name.

### A date and a time of day carry their offset

**`std/time` turns a time into a year, a month, a day and a time of day, and back.** `civil_utc` reads it in UTC, and `civil_local` in the OS's zone. `seconds_of` goes back to seconds. A `Civil` is written as ISO 8601 (`2026-12-01T10:30:00+09:00`).

* **Every `Civil` holds its offset from UTC**, 0 for UTC. A date with no offset cannot be made, so a local time is never read as a UTC one, nor the other way round. Python's "naive" times are the warning: `utcnow()` gave one, and was deprecated for it.
* **Months count from 1**, as people write them. C's `tm_mon` and Java's first `Calendar` count from 0, and a date one month off was the result.
* **The offset is worked out, not asked for.** The runtime gives the local fields (`localtime_r`, `_localtime64_s` on Windows). The offset is their difference from UTC. `tm_gmtoff` is in neither POSIX nor Windows.
* **The arithmetic is Howard Hinnant's**, for every year, before 1970 and year 0 included. Its days are counted down for a negative time, so the second before 1970 is 23:59:59 on the last day of 1969.
* Caution: **The local zone comes from `TZ` on POSIX**, read at each call. A C `setenv` in another thread at that moment can tear the read; Rust's `time` crate refused the local offset in threads for it. `sys.set_env` already stops while a thread runs, so only C code meets it. Windows's C runtime reads `TZ` once per process.

### A wait's sign means one thing everywhere

Every wait that std takes in milliseconds reads its number the same way. Such waits are a child's pipe, a socket, `std/reactor`'s `wait`, an HTTP read and a JSON-RPC call.

| The wait | What it does |
| :-- | :-- |
| a positive number | waits at most that long, then answers "timed out" |
| `0` | looks once, without waiting |
| a negative number | a time already up: it looks once, as `0` does |

**There is no "wait for good".** A wait exists so that a peer that goes silent comes back as a value. A deadline counted down (`deadline - now`) can go negative on a slow machine, and then means "the time is up", never "no limit".

Caution: **Read the sign in one place, the runtime's entry** (`kspl_wait_ms`). Each OS call reads a negative number its own way: `poll()` waits for good, and Windows's unsigned tick comparison waits 49 days.

## Files and paths

**Three files share the subject, split by what each one reads:**

| File | What it holds | What it reads |
| :-- | :-- | :-- |
| `std/filepath` | A path's text, taken apart (`get_dir_name`, `get_file_name`, `last_ext`, `strip_last_ext`, `is_absolute`, `root_len`, `is_safe_relative`, `outside_path_refusal`) and built (`join`, `absolute`, `lies_under`) | The text alone, save `absolute`, which reads the working directory |
| `std/fs` | The tree on disk: one entry (`stat`, `read_dir`, `mkdir`, `rename_path`), walks (`walk_files`, `mkdir_all`, `glob`), the link checks on the way (`join_under`, `stays_under`), safe writes (`replace_file`, `write_unique`, `copy_tree`) and `File_lock` | What stands at a path |
| `std/sys` | The process: its arguments, environment, working directory, clock and signals | The process's own state |

**The imports run one way: `std/fs` and `std/sys` import `std/filepath`, and it imports neither.** `sys.program_name` takes its name apart there. So `std/filepath` asks the C runtime itself which OS runs it and what the working directory is, and `absolute` fails with its own `Absolute_error`. `MAX_PATH_LEN` stands there too, since `absolute` and `std/fs` both read it.

### Paths are UTF-8, converted to the wide API on Windows

KSPL keeps every path, and every string, as UTF-8, like the source text and POSIX. On Windows, it calls only the *wide* functions, which take UTF-16, and converts at one place in the C runtime, in both directions. Windows offers most functions twice:

* The narrow form (`…A`, `_getcwd`, `fopen`) takes bytes in the current *code page*, a per-machine encoding such as CP932 for Japanese or CP1252.
* The wide form (`…W`, `_wgetcwd`) takes UTF-16, which holds every character.

**No Windows narrow (ANSI) API is used.** Under CP932, `_getcwd` returns CP932 bytes and `_mkdir` takes them. **Inside KSPL, the narrow API reads back what it wrote, so nothing shows until the bytes reach a child process.** CP932 bytes from `sys.cwd()` cannot be converted to UTF-16, so the command line for `CreateProcessW` cannot be built. The symptom is a failure to link or to start, far from its cause.

**It cannot be converted halfway.** A path that joins `sys.cwd()`'s result with a name from the source would mix two code pages, which neither API resolves. So the round trip goes through one boundary, `kspl_win_to_wide` / `kspl_win_from_wide` in `ksplc/gen/runtime/hosted.c`.

```mermaid
flowchart LR
    IN["from Windows, UTF-16:<br/>argv, environment, working directory, directory listings"] -->|"kspl_win_from_wide"| K["KSPL: UTF-8 everywhere"]
    K -->|"kspl_win_to_wide"| OUT["to Windows, UTF-16:<br/>CreateProcessW, file and directory calls"]
```

**The inbound side is converted too, since a fix of only the outbound side is worse than no fix.** Three things arrive from the OS narrow:

* `argv`. The CRT, the C library's start-up code, moves it to the current code page before the generated main receives it.
* The environment variables (`getenv`).
* `getcwd`, and directory enumeration.

With only the outbound calls wide, `sys.args()[0]` is invalid UTF-8 on a child's command line. So `argv` goes through `kspl_os_argv` once, inside the generated main, and the environment through `kspl_get_env` / `kspl_set_env`.

**One gap remains that the wide API cannot close: a receiving program with a narrow `main`.** Its CRT moves the UTF-16 command line to the current code page to build `argv`. A character that the code page cannot represent collapses into `?`, so the tool fails with `Invalid argument` (under CP1252, `かんそ` becomes `???`). KSPL's own calls are wide, but `cc` and `ld` are third-party tools, and mingw's GNU binutils takes a narrow `main`.

**So a third-party tool is given relative paths, with their base directory as `cwd`.** The OS sets `cwd` without going through `argv`, so non-ASCII in it survives. That is why every function that starts a child takes a `cwd`, `spawn_wait` / `spawn_async` included. CMake's Ninja generator makes the same move.

**Text that is not UTF-8 has no UTF-16 form, so Windows refuses it where POSIX hands the bytes on.** POSIX names, values and arguments are bytes; Windows's are UTF-16. The conversion uses `MB_ERR_INVALID_CHARS`, so a stray byte or a lone surrogate's encoding fails. It is not replaced with U+FFFD: a changed name would name another file. Windows also holds no environment value past 32,767 UTF-16 units.

| Text | POSIX | Windows |
| :-- | :-- | :-- |
| A path that is not UTF-8 | Handed on as bytes. Linux's ext4 and tmpfs take it; macOS's APFS refuses it | Refused before the OS, as "A path that reaches no file fails as a refusal" says |
| An environment value that is not UTF-8 | `sys.set_env` takes it, and `sys.get_env` gives it back whole | `sys.set_env` fails with `Env_error.refused` |
| An environment value past 32,767 UTF-16 units | Taken. Linux then starts no child while one variable is past 128 KiB (`MAX_ARG_STRLEN`) | `sys.set_env` fails with `Env_error.refused` |
| A program argument that is not UTF-8 | It reaches the child as bytes | The start fails with `spawn_failed`, and `subproc.start_error` gives 1113 (`ERROR_NO_UNICODE_TRANSLATION`) |

The Windows answers come from `kspl_win_to_wide` / `kspl_win_wide_dup` in `ksplc/gen/runtime/hosted.c`, and `kspl_win_command_line` in `ksplc/gen/runtime/hosted_spawn_win.c`.

**The C standard's path functions are not used.** `fopen` and `rename` are narrow, so `std/fs`'s `rename_path` and `std/io`'s `open` go through `kspl_rename_cstr` / `kspl_fopen_cstr`. `std/libc`'s `fopen` / `rename` carry a mark that says not to use them; they stay as companions of `fclose` / `fread`.

**An OS function is not declared directly with `extern`, because its declaration differs per environment.** `shutdown` is `int shutdown(int, int)` on POSIX and `int shutdown(SOCKET, int)` on Windows, where `SOCKET` is 64-bit unsigned. A declaration that matches one fails to compile on the other (winsock2.h: `conflicting types for 'shutdown'`).

Caution: **Nobody can notice it on POSIX.** What fails is the Windows job or a user's machine. `std/net`'s `shut_write` goes through `kspl_net_shutdown_write`, which keeps even the constant (`SHUT_WR` / `SD_SEND`) in one place in C.

**A new `kspl_*` function has its body in the compiler's C runtime (`ksplc/gen/runtime/`).** The seed must carry that body before `std/` calls it, or the compiler that the seed builds fails to link ("`std` cannot be separated from `ksplc`" in [`../../docs/DESIGN-repository.md`](../../docs/DESIGN-repository.md)).

**Where the environments answer one call differently, one answer is chosen for all.** `rename` onto an existing destination replaces it on POSIX, and fails with `EEXIST` in UCRT, which breaks "write under another name, then replace". `rename_path` is contracted to replace, through `MoveFileExW(MOVEFILE_REPLACE_EXISTING)` on Windows. `MOVEFILE_COPY_ALLOWED` is not added: POSIX fails with `EXDEV` across volumes, and a copy is not atomic.

Note: One difference remains. POSIX renames a directory over an empty one, while `MoveFileExW` fails if the destination exists; every caller replaces a file. **`make debug` pins the contract**, and the real Windows runner is what catches a break.

**A file opened to append (`a`, `a+`) takes each write at its end in one step, on every OS.** Two processes can then append to one log without writing over each other. POSIX gives this with `O_APPEND`. On Windows, `kspl_fopen_cstr` in `ksplc/gen/runtime/hosted_fs_win.c` asks for append access without the right to write elsewhere. The CRT's own append flag would seek to the end and then write, in two steps.

### A long path goes to Windows in the extended form

**On Windows, a path that resolves to 248 UTF-16 units or more goes to the OS with the `\\?\` prefix** (`\\?\C:\…`, or `\\?\UNC\server\…` on a share). The prefix lifts Windows's usual limit of 260, and KSPL code never sees it. A build cache inside a OneDrive folder easily passes that depth, and clang and lld write such files themselves.

**The OS's switch is not relied on.** It needs `LongPathsEnabled` for the whole machine, set by an administrator, and a manifest in every program.

**A long path that names a short one goes in its resolved form**, with no prefix. Windows measures the path as written, so a folder's name followed by thousands of `/` fails, though it names that folder.

**The prefix goes on in the one place where a path becomes UTF-16 for the OS**, so no function can miss it. The path is resolved first, and the form never comes back to KSPL (Rust's `fs::canonicalize` returns it, which not every tool reads). The rules are at `kspl_path_to_wide` in `ksplc/gen/runtime/hosted_fs_win.c`.

Note: **A child's working directory stays under 260**, since the OS keeps a process's current directory within MAX_PATH unless the program opts in. `kspl_proc_start` in `ksplc/gen/runtime/hosted_spawn_win.c` passes the directory as it is.

### An empty path is refused before the OS sees it

**Every file function refuses an empty path in std, the same way on every OS.** The OSes differ: POSIX finds nothing there, and Windows's `GetFullPathNameW` cannot resolve it at all. Left to them, one call answered differently on each OS.

| Function | Its answer to an empty path |
| :-- | :-- |
| A function of `std/fs` that fails with `Fs_error` | `invalid_path` |
| `fs.exists`, `fs.is_dir`, `fs.is_executable`, `fs.is_read_only`, `fs.can_run`, `fs.is_link` | false, since no file stands there |
| `fs.dir_trust`, `fs.secret_trust` | `missing` |
| `io.read_file`, `io.read_file_capped`, `io.open`, `io.write_file` | `invalid_arg` |

`check_path` in `std/fs.kspl` and `fopen_checked` in `std/io.kspl` make the check, each the one place its module checks a path. **A path holding a NUL gets the same answer**, since C would read only the part before it.

**Three places read an empty path as a folder, on purpose:**

* `filepath.absolute` reads it as the working directory.
* `fs.write_tree` reads an empty `dir` as the working directory.
* `fs.join_under` reads an empty `rel` as the root itself ("A path from outside goes through one door", below).

### A path that reaches no file fails as a refusal

**Two more kinds of path reach no file: one with a name too long, and on Windows one that is not UTF-8.** The limit is 255 bytes on Linux, and 255 UTF-16 units on Windows (`name_too_long_on` in `std/fs.kspl`). No variant of `Fs_error` or `Io_error` names these causes. Each function fails as it does when the OS refuses it:

| Function | Its answer |
| :-- | :-- |
| `fs.stat`, `fs.mtime_ns`, `fs.long_name`, `fs.read_dir`, `fs.walk_files`, the source of `fs.copy_tree` and of `fs.copy_file` | `not_found` |
| `fs.exists`, `fs.is_dir`, `fs.is_executable`, `fs.is_read_only`, `fs.can_run`, `fs.is_link` | false |
| `fs.dir_trust`, `fs.secret_trust` | `missing` |
| `fs.mkdir`, `fs.remove_path`, `fs.rename_path`, `fs.replace_file`, the destination of `fs.copy_file`, `File_lock.take` | `operation_failed` |
| `fs.mkdir_all` | `mkdir_failed`, naming the first level it could not make |
| `io.read_file`, `io.open` to read | `file_not_found`, naming the path |
| `io.write_file`, `io.open` to write | `write_failed`, naming the path |

**Why no variant of its own:** the runtime hands std a yes or no, not the OS's error number. The reason is at `Fs_error` in `std/fs.kspl`.

**A path the runtime cannot convert names no file.** No OS call can take it, so `kspl_is_link` answers "not a link" and `kspl_copy_file` "no source" on both sides of the runtime.

**`fs.is_link` gives false for a name too long where nothing stands.** `lstat` fails with `ENAMETOOLONG`, so the runtime cannot tell. The rule is in "A path stays under the root by refusal, not comparison", below.

### A path from outside goes through one door

**`fs.join_under(root, rel, dots, arena)` is the one way a path from outside reaches the file system.** Such a path is a URL's path, a query's `?path=`, or a path that a model or a document names. It returns `root/rel`, or the reason it refuses (`filepath.Path_refusal`). The text half is `filepath.outside_path_refusal`; the link check is `stays_under`'s, below.

**Every form is refused on every OS**, so a test on Linux holds for Windows as well. Each row is a way that Windows, or the file system, reads the text as another name:

| Refused | Example | Why |
| :-- | :-- | :-- |
| A `..` or `.` step | `a/../../x` | It leaves the root, or names the folder it stands in |
| A root or a drive | `/x`, `\x`, `C:x`, `\\server\x` | It starts outside the root |
| A `\` | `sub\.env` | Windows separates at it, so a check on the steps sees one name where the OS opens two |
| An empty step | `a//b`, `a/` | A check skips it, while the OS reads it; Windows also reads no long name for it |
| A control byte, DEL included | `x\0.html` | A NUL ends the name early in C; the others break a log or a terminal |
| A `:` | `key::$DATA` | It starts a drive, or an NTFS stream that gives the file's contents |
| A name ending in `.` or a space | `secret.key.` | Windows drops them, so the name opens another file |
| A Windows device name | `CON`, `nul.txt`, `COM1` | It is a device at any level, and a read on an empty port never returns |
| A short name's shape | `GIT~1`, `A~1.TXT` | Windows opens the file by its short name, so `.git` opens with no dot written |
| A wildcard | `*`, `?`, `<`, `>`, `"`, `\|` | Windows's lookups read it as a pattern, so `.g*` can find `.git` |
| A link or a junction on a step | | It can lead out of the root (the section below) |
| A name starting with a dot, if the caller asks | `.git/config` | The section "A hidden name is found by its long name too" below |

**A short name's shape is exact**: 1 to 6 ASCII characters, a `~` and digits, 8 characters at most in all, then perhaps a `.` and 1 to 3 ASCII characters. Only such a name can be a short name. So `budget~2024.md`, `日本語~1.md` and `第1四半期(4~6月).xlsx` are taken, and `PROGRA~1` and `x~10.md` are refused. The check reads the text alone, and gives the same answer on every OS.

**A form is refused, never rewritten.** The forms rewritten would be one more rule that must agree with the OS's. A name such as `A~1.TXT`, or one with a `\` or a `*`, is legal on Linux, so such a file cannot be reached through this door. That is the cost of one rule for every OS. A server that offers a listing leaves such names out by the same check.

**An empty path is the root itself.** A web server and a model's tools both name the root that way.

Caution: **Do not check the path's parts again in the caller.** A second check drifts from this one, and each caller then fixes each hole again. A form found later is added here once.

**`fs.lookups()` counts each time the process asks the OS what stands at a path**: a `stat`, a link check, a long name or a listing. So a test holds the door's cost to the path's names by a count, which is the same on every machine. A time is not.

`stays_under` keeps the milder text rule (`filepath.is_safe_relative`) for a path that the program's user writes, such as a file named on the command line. There a `\` separates on Windows, and an empty step is a slip.

### A path stays under the root by refusal, not comparison

`fs.stays_under(root, rel)` checks that a relative path stays inside a folder, and `join_under` calls the same link check. It reads the path's text and refuses any *link* along the way: a symbolic link, or on Windows also a junction. It does not work out the final path and compare it with the folder. A text check for `..` alone cannot block a link, since `link.txt` is a legitimate name.

**Resolving the path and comparing prefixes is not taken, because the answer splits on Windows.** "Is it a link" is one call on each system (`lstat`, `GetFileAttributesW`). But POSIX resolves with `realpath`, while Windows's `_fullpath` does not resolve reparse points. `GetFinalPathNameByHandleW` needs an open handle, so it would open first in order to refuse.

**Either way, a race remains**: a step swapped between the look and the open breaks the check. Stopping that needs the kernel's help (`openat2(RESOLVE_BENEATH)` / Go's `os.Root`). **`stays_under` defends against a party that can only send a path, not one that can write into the root.** An example is a web page asking a local server for `../secret.txt`.

Caution: **Do not look at `FILE_ATTRIBUTE_REPARSE_POINT` alone on Windows.** OneDrive's and Dropbox's files that are not yet downloaded carry it too, so every file under a root in OneDrive would be refused. `kspl_is_link` looks at the name-surrogate tag, which only a link and a junction carry. `FindFirstFileW`'s `dwReserved0` holds it, so it is read without an open.

**Do not merge "cannot tell" into "not a link".** A step that could not be inspected, let through, would open a path out of the root:

| `kspl_is_link` returns | Meaning | `stays_under` |
| :-- | :-- | :-- |
| 1 | A link | Refuses |
| 0 | Not a link, or a path no OS call can take | Goes on |
| -1 | Cannot tell | Refuses |

The LLVM backend's degenerate case is -1 too. Made 0, it would land on the unsafe side.

**A step longer than the file system holds is the one exception: it names nothing.** The OS cannot look it up, so `kspl_is_link` cannot tell. `fs.is_link` then asks whether anything stands there, and where nothing does, it answers false. So the path goes on, as absent, and a web server answers 404 for such a name, not 403. Every step below it names nothing either, and is passed the same way.

* **Each OS counts in its own unit** (`fs.name_too_long_on`): 255 bytes on Linux and macOS, 255 UTF-16 units on Windows. 100 kana are 300 bytes, too long on Linux but not on Windows. The count takes the OS as a parameter, so a test on Linux checks both answers.
* **The length alone does not let a step through.** A file system that holds longer names finds the link, and it is refused as before.

**`filepath.lies_under(root, path)` answers another question**: whether a path the program itself holds, such as a file named in its settings, lies in a folder. It compares the steps and follows no link, so it is no door for a path from outside.

### A hidden name is found by its long name too

`fs.join_under` with `dots` set to `.refused(shown)` is the one check that a path under a root names a hidden file: a segment whose name starts with a dot. A root that is a checkout or holds settings has `.git/` and `.env`, so a program that serves or reads a root for others keeps them back. The caller names the dot names it lets through in `shown`. A web server passes `.well-known` (RFC 8615), since certificate issuance reads under it.

**Each segment's long name is checked too** (`fs.long_name`), because Windows opens `.git` by its short name `GIT~1`. The name as written starts with no dot.

* **A `\` and an empty segment never reach the check.** The text rule above refuses both first. Windows opens `sub\.env` as `sub/.env`, and reads no long name for `a/`.
* **A long name that cannot be read hides what stands there.** Only where nothing stands is the path not hidden, and the walk ends there, since nothing deeper can stand. So a file that a program is about to write is not refused.

### A link test answers true when it cannot tell

| Function | Answers when it cannot tell |
| :-- | :-- |
| `is_link` | true |
| `is_dir` / `exists` | false |

**A path that names no file is not one it cannot tell.** An empty path, one std refuses, one the runtime cannot convert and one through a step too long all give false.

**Each answer is the one that makes the caller hold back.** The predicate asks "is it a link", but the caller needs "can it be followed". True from `is_link` means "do not follow it". So `stays_under` does not leave the root, and a check's clean-up does not remove beyond its workspace. False from `is_dir` and `exists` means "nothing usable is there", so the caller does not go into a path it could not see. Do not copy one function's choice into the other.

Caution: **Do not substitute `stat`.** It follows a link, and answers "a directory" for a link to one, so `rmdir` always fails and the link can never be removed. `remove_path` looks at the link itself on both systems (`kspl_remove_path` in `ksplc/gen/runtime/hosted_fs.c`).

### Creating refuses a taken name, and trees are not removed

**`std/fs` makes a new directory or file by an attempt to create it**, never by a check first. Another process could slip a link in between. `mkdir_unique` retries a taken name with another random tail, as Python's `mkdtemp` and Go's `os.MkdirTemp` do. `write_tree` refuses a name that climbs out before it writes anything, so names from outside cannot write beside the tree.

**`mkdir_unique` gives a directory mode 0700 as it creates the directory**, as `mkdtemp` and `os.MkdirTemp` do. Others on the machine then cannot list it, nor read a file that a plain write puts there. `mkdir` and `mkdir_all` keep 0755, as the `mkdir` command does under the usual umask. On Windows, the directory takes its folder's ACL, for the reason `write_unique` gives.

**`write_unique` gives a file its owner-only mode as it creates the file**, for what others on the machine must not read. A `chmod` after the creation leaves a moment in which another user can open the file and keep reading it. The creation also decides that the name is new, so a link planted there is not followed, as Python's `mkstemp` does. **On Windows, no ACL is set**: the file takes its folder's ACL, as `dir_trust` reads none there. Building a security descriptor for the current user is left until a caller needs it.

**`copy_tree` refuses a destination that already stands**, since a copy mixed with an earlier run's leftovers is not the tree copied. Python's `copytree` refuses the same by default, and Go's `CopyFS` refuses to overwrite a file.

**Each file that `copy_tree` copies has its source's permission bits from its first byte**, for the reason `write_unique` gives its mode as it creates. The umask can only narrow at the creation, so the exact bits are set on the open file once the contents are in. Each file is created as new, so a planted link is not followed, and a file that fails partway is removed. Only a regular file is copied, since a read of a FIFO would wait for good. **On Windows, the read-only mark is what is carried over.**

**Removing a tree is not offered.** Several removers were attacked through a check of whether an entry is a link, followed by a descent into it:

* Rust's `remove_dir_all` (CVE-2022-21658)
* libc++'s `remove_all`
* Python's `rmtree` before 3.3
* Go's `RemoveAll` (golang/go#52745)

Between the check and the removal, an attacker swaps a directory for a link, and the removal runs outside the tree. Each fixed it by removing relative to a directory it holds open, refusing to follow links. That needs the runtime to remove relative to a handle, on POSIX and Windows alike. Until then, removing is the caller's job, over a tree it made and nobody else writes into.

### A file is replaced durably, or not at all

**`fs.replace_file` writes the new content beside the file and flushes it to the disk.** Then it renames it over the file and flushes the folder. So a crash at any moment leaves the old content or the new, and a replacement reported done survives a power cut. A rename alone keeps a reader from seeing half a file, but not a crash. File systems that delay the data (XFS, btrfs, ext4 under some options) can put the rename on the disk first. After a power cut, the file then stands empty or cut short, though it was reported written.

| Step | POSIX | Windows |
| :-- | :-- | :-- |
| Write the part, beside the file | `open` with `O_CREAT \| O_EXCL`, mode 0600 | `CreateFileW` with `CREATE_NEW` |
| Flush the part | `fsync`; on macOS `fcntl(F_FULLFSYNC)` | `FlushFileBuffers` |
| Rename it over the file | `rename` | `MoveFileExW` with `MOVEFILE_REPLACE_EXISTING \| MOVEFILE_WRITE_THROUGH` |
| Flush the new name | `fsync` on the folder | Part of the step above |

**On macOS, the flush is `F_FULLFSYNC`**, since `fsync` there leaves the data in the drive's cache. It takes several times as long. A volume that refuses it (most network shares) gets `fsync`. A folder whose file system cannot be flushed (`fsync` answers `EINVAL`) is no failure.

**Who can read the result is the caller's choice** (`Replace_access`). Renamed over the file, the part's own mode would become the file's. A shared document would turn private, and a script would lose its execute bit:

* `kept` gives the result the replaced file's permission bits, and a new file the bits that a plain write gives one.
* `owner_only` gives 0600, for a file that holds a secret.

The part is 0600 while it is written, and takes its bits once its content is in. On Windows, the folder's ACL decides under either choice, as for `write_unique`, and `kept` carries the read-only mark.

**The part's name is new on every call** (`<name>.<16 hex digits>.part`), and the creation decides that it is new. Two replacements at once each write their own part, and the later rename wins whole. A link planted at the name is not followed.

**`io.write_file` and `fs.rename_path` wait for no disk**, since what a build writes is made again after a crash. A file that someone was told is saved goes through `replace_file`. A file written in pieces, or by another program, is flushed the same way with `File_stream.sync_to_disk()` before the caller renames it.

What this gives up:

| Case | What happens |
| :-- | :-- |
| The folder's flush fails, after the rename | The new content stands, but the call fails: nobody knows that it is on the disk |
| A crash between the creation of the part and the rename | The part stays beside the file; nothing removes it |
| The replaced file's owner, group, ACL, extended attributes | Not carried: the result is a new file, owned by whoever wrote it |
| A second hard link to the replaced file | It keeps the old content |
| A link at the path | It is replaced by the file, not followed |
| A drive that reports a flush it has not done | Nothing a program calls can help |
| A crash itself | Not tested. The tests check the result: the content, the mode, no part left. A test cannot make a power cut, nor see the flushes from inside one |

### A path's metadata names three kinds: file, directory, other

`fs.stat` reports what stands at a path as `File_kind`: `file`, `dir` or `other`. **What a caller decides is whether it can read the thing through to its end**, which only a regular file allows. A FIFO's read waits for a writer that may never come, and a device's read never ends. A server that served a FIFO would stop there silently. So `other` holds every kind not read as a file (a FIFO, a device, a socket), and no caller has to list them.

**Not taken: a variant per kind that the OS knows.** The kinds differ per OS, and no caller acts on one apart from the rest.

### A path is made absolute by its spelling alone

`filepath.absolute` joins a relative path onto the working directory and changes nothing else but the separators. `..` and links stay as written. A fold of `a/link/..` into `a` would name another place wherever `link` points elsewhere. Python's `os.path.abspath` does that fold, which is why Rust's `std::path::absolute` keeps `..` on Unix.

**On Windows the answer writes `/` throughout**, the working directory's `\` included. `filepath.join` writes `/` at each join, so an answer that kept the working directory's `\` held two separators: `c:\Work\x/out/a.obj`. A compiler keeps such a path in its debug information, and a tool that compares paths as text sees two spellings of one file.

| On Windows | Becomes | Why |
| :-- | :-- | :-- |
| `c:\Work\x` and `out/a.obj` | `c:/Work/x/out/a.obj` | Windows reads `/` as `\` |
| A share, `\\srv\sh\x` | `//srv/sh/x` | Windows reads `//srv/sh` as the share |
| `\\?\C:\x` or `\\.\pipe\x` | Unchanged | Windows reads the rest of a `\\?\` path as it stands, so a `/` there would be part of a name |
| A drive letter's case | Unchanged | Windows compares paths without case, and Python, Go and Rust leave it too |

On POSIX a `\` is a byte of a name, so it stays.

### A pattern of names finds files

`fs.glob(pattern, arena)` lists the files whose paths match a pattern, such as `src/*.c` or `src/**/*.h`. A build tool otherwise writes the walk itself over `fs.read_dir` and `fs.walk_files`.

| Written | Matches |
| :-- | :-- |
| `*` | Any run of characters within one name, none included; never a separator |
| `**` as a whole name | Any number of folders, none included; last in the pattern, every file below |
| Any other name | That name, as written |
| No `*` at all | The one file it names, where a file stands there |

**The walk keeps `fs.walk_files`' rules.** A wildcard enters no link to a folder, so `**` cannot loop or leave the tree. A folder is never listed, and a link to a file is. The paths come back sorted by their bytes, so two runs over one tree give one list.

**A name that starts with a dot matches only a pattern name that starts with one**, and `**` does not enter such a folder. So `**/*.c` keeps out of `.git`, as Python's `glob` does by default.

**Each path starts with the pattern's text before its first wildcard, as written.** The rest follows as `filepath.join` writes it. A pattern with no folder before its wildcard lists bare names, with no `./` in front. A missing folder matches nothing.

**`?`, `[` and `{`, and `**` inside a name, fail the pattern as `invalid_path`.** Read as text, a pattern written for a shell would quietly find nothing. Read as wildcards, each adds a second syntax to learn for a case the build tools did not ask for. A name holding such a character is reached through `fs.read_dir`.

**On Windows `\` separates as `/` does, and ASCII case is ignored**, as Windows ignores it when it opens a file. On POSIX a `\` fails the pattern, since std splits at it while POSIX reads it as a byte of a name. The match takes the OS as a parameter, so a test on Linux checks both answers.

**It is `fs.glob`, beside `walk_files`**: a pattern is one more way to walk the tree on disk, and it keeps the walk's rules.

### A cache folder that others can write is refused

**A build cache in a folder that another user could write is refused.** What the cache holds is built into the user's programs, so such a folder is a way to run code as the user. `std/fs`'s `dir_trust` says who, besides the current user, could have put something in a directory:

| Answer | Meaning |
| :-- | :-- |
| `own` | No one else |
| `foreign` | Another user owns it |
| `shared` | Its group or everyone can write it |
| `unchecked` | Windows: not looked at (below) |

A link is followed, so a cache moved to another disk by a link is judged by the folder it reaches.

**Group write counts as shared**, since a group can hold other users; OpenSSH refuses a key folder by the same rule. `std/fs` makes directories with `0755`, so only a folder made by hand under a loose `umask` trips it. The refusal names the `chmod` that fixes it.

**Windows answers `unchecked`.** Who can write there is an ACL (a per-file list of who can do what). `dir_trust` does not read it, and a guess either way would mislead.

### A file holding a secret must be private

**A private key or a password file that another user can read is no longer a secret.** `std/fs`'s `secret_trust` says who, besides the current user, could read or change a regular file. A server checks its key with it before it reads the key.

| Answer | Meaning |
| :-- | :-- |
| `own` | No one else |
| `foreign` | Another user owns it |
| `shared` | Its group or everyone can read or write it |
| `unchecked` | Windows: not looked at, as for `dir_trust` |
| `missing` | It is not a regular file, or cannot be read |

**Group read counts as shared**, by the rule OpenSSH applies to a private key. A key file that a group shares with the server's account fails too. A copy that the server's account owns, with mode `600`, passes.

**It is a separate question from `dir_trust`'s**: a folder is judged by who can write in it, a secret also by who can read it.

## Threads, networking and the data formats

### A mutex makes the lock and its data one thing

The only public lock is `thread.Mutex<|T|>`, which holds the data it protects. `value` is `priv`, so `lock()`'s return value is the only way to the content. The OS's lock itself (`Raw_mutex`) is a `priv` part of `std/thread`.

**Why**: with the lock and the data apart, the compiler cannot notice a caller who forgets `lock()`. Publishing the plain lock beside it would make that bypass writable again.

| Rust | KSPL |
| :-- | :-- |
| `Mutex<T>` (the lock plus the data) | `thread.Mutex<\|T\|>` |
| `MutexGuard<'a, T>` (the RAII guard) | None |
| The lock on its own (not in std) | `Raw_mutex` (priv) |

**`lock()` and `unlock()` take a read-only pointer (`Self@`)**, as do `Atomic_sz`'s methods. So threads share a lock through an `Arc`, whose `get()` gives a read-only pointer (`Arc<|Mutex<|T|>|>`). `lock()` casts its receiver to reach the data writable; the lock is what makes that write safe. Why an `Arc`'s value is read-only is "An `Arc` shares a read-only value" in [`../../docs/DESIGN-programming-language.md`](../../docs/DESIGN-programming-language.md#an-arc-shares-a-read-only-value).

**There is no guard type, because the release is already guaranteed.** A *guard* is an object that unlocks when it goes out of scope (RAII). `defer mx.unlock()` releases the lock on leaving the scope, and lint [W0106] catches a forgotten one. `Cond_var.wait`, `signal` and `broadcast` take a `Mutex<|T|>`, since a condition variable must be given the lock it works under. `Cond_var` is in the same file, so it can reach the handle inside.

### A count kept to be read orders nothing

`thread.Counter_sz` holds a count that threads add to and that is only read, such as the steps a tokenizer took. Its `add` and `load` are relaxed atomics: no count is lost, but no other access is ordered. std's own counters work the same way: the heap's usage, `fs.lookups()` and the count of running threads.

**Why not an `Atomic_sz`**: each of its operations is sequentially consistent, so it orders the two threads. Under ThreadSanitizer, two threads that both add to it look ordered, and a race between them goes unseen. Every `mem.alloc` adds to the heap counters, so with ordered counters the race gate missed most races.

| Rust | KSPL |
| :-- | :-- |
| `AtomicUsize` with `Ordering::SeqCst` | `thread.Atomic_sz` |
| `AtomicUsize` with `Ordering::Relaxed` | `thread.Counter_sz` (`add` and `load` only) |

A type of its own, not an ordering argument, keeps one meaning to each type: a `Counter_sz` cannot guard data by mistake.

### A mutex is locked once, by one thread

A second lock of a `Mutex<|T|>` on the thread that already holds it stops the program with a message, on every OS. So does an unlock, or a wait, signal or broadcast on a `Cond_var` with it, from a thread that does not hold it. So does any of them on a zero `Mutex` or `Cond_var`, a global never given `new()`. It holds no lock, so two threads would change the data at once.

A second lock on the holding thread is a bug: the second would see the first holder's change half-done. The OS's plain locks answer it differently, which is worse than either answer:

| A second lock on the thread that holds it | What happens |
| :-- | :-- |
| POSIX's default mutex | Deadlocks, with nothing said |
| Windows's `CRITICAL_SECTION` | Lets the second lock through, so the half-done data would be read on Windows alone |
| Rust's `std::sync::Mutex` | Promises only that such a lock never returns |
| Go | Stops a program whose goroutines all wait |
| KSPL's `Mutex<\|T\|>` | Stops the program with a message, on every OS |

**How**: the runtime keeps the holding thread beside the lock, on every OS, and checks it before each unlock and wait. POSIX's `PTHREAD_MUTEX_ERRORCHECK` mutex reports the second lock as `EDEADLK`. Windows's `SRWLOCK` reports nothing, so the kept holder is checked before each lock too. **No POSIX call asks whether this thread holds a lock**, which a check on a signal needs ("A wakeup is given under the lock" below). The price is an atomic read and write of the holder per call.

**A thread that ends while it holds a lock stops the program** with a message, on every OS. Otherwise the next lock waits for ever, and nothing says why: the thread that would unlock it is gone. The runtime counts the locks each thread holds. A lock adds one and an unlock takes one away. A wait on a `Cond_var` gives the lock back before it returns, so it leaves the count as it is. When the thread's function returns, a count above 0 stops the program. The price is one add per lock and unlock, in memory of the thread's own.

**Not offered: a re-entrant mutex** (one that the holding thread can lock again). Its use is code that calls itself while it holds the lock: the half-done read above, made legal.

### The lock and the condition variable are value types

`Raw_mutex` and `Cond_var` hold one number (`I64`) that names the OS-side object, so they need not stay at one address. `new()` returns a value with no heap allocation, and `Mutex<|T|>` holds it by value too (`Mutex<|I32|>()` adds 0 bytes to the heap). **Their owner destroys the OS-side object with `free()`.** A `Mutex<|T|>`'s `free()` destroys the lock; what its value owns is the owner's to free before. **As a value type, a copy could free twice**, so both conform to `Move_only`, and a `Mutex<|T|>` is move-only through its lock.

A lock kept in memory that the program allocated by hand is freed by hand too, before the block is given back.

### A thread is a value that `free()` waits for

`Thread.spawn` returns a `Thread` by value, which conforms to `Manual_free` and `Move_only`. **Its `free()` waits for the thread to end**, and is the one way to end it. So `defer $t: = Thread.spawn(work, x@) catch …` waits at the end of the block, and a local whose address the thread was handed outlives it. [W0109] reports a thread that some path never waits for.

| Not taken | Taken | Why |
| :-- | :-- | :-- |
| `spawn` returns a pointer to a heap block | A value holding the OS handle | Nothing to allocate, as with the lock ("The lock and the condition variable are value types") |
| A `join_and_free()` beside `free()` | `free()` alone waits for it | `defer` in front of a declaration and the free tracking call `free()` by the `Manual_free` contract. A second name for the same end would be two ways to do one thing (Principle 6) |
| The wait hands back the thread's result | `free()` returns nothing | `Manual_free`'s `free` returns nothing. The argument already goes both ways: the thread writes its result there, and `free()` makes the write visible |

* **A copy is refused** (`Move_only`): two copies would wait for one OS thread twice, which is undefined.
* **A zero value, or a thread already waited for, frees as nothing.** So an array or a list slot of threads can be freed whole.
* **Not offered: a thread that is never waited for** (a *detached* thread). A thread that runs to the program's end, as a pool's worker does, keeps its `Thread` in a field that nothing frees.
  * Inside std, only `net.Resolve` lets its thread go. Its caller can give up while the OS still looks a name up ("Looking a name up, with a wait or without" below).
* Caution: **The entry still returns `Void$@`**, because the OS's thread entry has that shape. Return `null`; the value is not read.

### A thread's number is never given twice

`thread.current_id()` answers the calling thread's number, an `Sz`. A library that one thread alone can use keeps the number when it is set up, and compares at each call. A screen toolkit is such a library: only the thread that made a window can change it.

| The rule | Why |
| :-- | :-- |
| No number is given to two threads in one run, not even after the first ended | A number kept past its thread's end would otherwise equal a later thread's, and the check would pass on the wrong thread |
| The number is never 0 | A field left at 0 then means "no thread yet", and equals no thread |
| One thread reads the same number at each call | The comparison is the whole use |
| Every thread has one: the main thread, and a thread that a C library started | A toolkit's callbacks arrive on threads that `Thread.spawn` did not start |

**How**: the runtime keeps one count for the program and one number per thread. A thread's first call takes the next count, and later calls read the thread's own copy. The price is one read of the thread's own memory per call. A count that came round to 0 would repeat numbers, so the runtime stops the program there.

| Not taken | Why |
| :-- | :-- |
| The OS's own identifier (`pthread_self()`, `GetCurrentThreadId()`) | The OS gives a thread's identifier to a later thread once the first has ended. The same kept value would then name two threads |
| A type of its own, with only a comparison | It needs a second call to write it to a log. A plain number compares with `==`, and a log line shows it as it is |
| A fixed number for the main thread, or `is_main()` | The thread a library belongs to need not be the main one. A program that needs the main thread's number reads it at the start of `main` |
| A method on `Thread` that answers the number of the thread it started | The thread can write its number to the argument it was handed. A second way would add nothing (Principle 6) |

* Caution: **The number is not the OS's.** A debugger or the OS's tools show another number for the same thread.
* Caution: **The numbers do not show the order the threads started in.** A thread takes its number when it first asks.
* **A freestanding build has none**, as it has none of `std/thread`: the OS it runs on names its own tasks.

### The environment changes only while no spawned thread runs

`sys.set_env` and `sys.unset_env` stop the program with a message while a thread that `Thread.spawn` started has not been waited for. `Thread` counts the threads it started and `free()` waited for. **A thread is counted before it starts**, so a thread that changes the environment at once is stopped too.

**Why**: the C library does not order a change of the environment against another thread reading it. A reader can then read memory the change has just freed, and the crash comes far from its cause. A lock inside `std` would cover only `std`'s own readers, not a C library's `getenv`.

* **Set it before the threads start, or after `free()` has waited for them.**
* **A pool's worker that runs to the program's end counts for good.** A program that starts such a pool sets the environment before it.
* Caution: **A thread a C library starts is not counted.** Changing the environment while one runs is still undefined.

### A wakeup is given under the lock

`Cond_var.signal(m)` and `broadcast(m)` take the lock the waiters take, and stop the program with a message when the calling thread does not hold it.

**Why**: a wakeup given without the lock can come between a waiter's check of its condition and its wait. That waiter misses it and sleeps on, with nothing said. A test finds this only when the timing falls just so. Holding the lock costs one lock per wakeup, and the code that changed the condition usually holds it already.

**Why the lock is an argument, not stored in the `Cond_var`**: both are values that move. A pointer to the lock, kept inside, would dangle after a move. The argument also names, at each call, the lock it is under, as `wait(m)` does.

### A bounded condition wait names how it ended

`Cond_var` wakes one waiter (`signal`) or all of them (`broadcast`). It waits for good (`wait`) or up to a limit (`wait_for(m, timeout_ms)`). The limited wait returns `Cond_wait.woken` or `.timed_out`, and holds the lock again either way.

* **Why an enum, not a `Bool`**: Java's `await` and Python's `wait` give true when woken, and Rust's `timed_out()` gives true when the time ran out. A `Bool` read the other way round makes a timeout look like a wakeup.
* **Why the limit is on the monotonic clock**: POSIX times waits by the wall clock by default, so setting the date back stretches them. The runtime creates each condition variable on `CLOCK_MONOTONIC`. macOS cannot set that clock, so it waits by a relative time, as Windows does.
* **The limit is read as every wait in std reads it** ("A wait's sign means one thing everywhere" above): 0 or less looks once.
* Caution: **Check the condition whatever comes back.** `woken` can be a spurious wakeup, and the condition can come true just as the limit passes.

`broadcast` is for a change that every waiter must see, such as a queue that closes. With `signal` alone, the others sleep on past it.

### A channel is bounded, and its close is a value

`channel.Channel<|T|>` passes values between threads. Any number of threads send, and any number receive. Each value goes to one receiver, in the order sent. It is built from one `Mutex` and two `Cond_var`s, so it adds nothing to the runtime. It stands in `std/channel`, apart from `std/thread`, so that a program using threads alone does not bring `std/mem` along.

| Call | What it does | How it can fail |
| :-- | :-- | :-- |
| `Channel<\|T\|>(capacity, arena)` | Takes the slots for `capacity` values, once | `Thread_error`, as a lock does; a capacity below 1 stops the program |
| `send(v)` / `send_for(v, timeout_ms)` | Stores `v`, waiting while the channel is full | `Send_refused.closed(v)` or `.timed_out(v)`, which give `v` back |
| `receive()` / `receive_for(timeout_ms)` | Takes the oldest value, waiting while there is none | `Receive_end.closed` once closed and empty, or `.timed_out` |
| `close()` | Ends sending, and wakes every waiter | Never; a second close does nothing |
| `free()` | Releases what is left, then the slots and the OS objects | Never |

**Why it is always bounded**: a queue with no limit lets a fast sender fill memory while a slow receiver falls behind. Nothing reports it until the program runs out. A full channel makes the sender wait, so the slow side sets the pace. A program that wants room for a burst names the size.

**Why the capacity is at least 1**: with no slot, every send waits for a receiver at that moment. A thread that sends and then receives on its own channel waits for ever, with nothing said.

**Why the slots are taken once, in `new`**: a send never allocates, and the memory a channel uses is known when it is made. The arena follows "A null arena is the heap, for every function" in [`DESIGN-core.md`](DESIGN-core.md#a-null-arena-is-the-heap-for-every-function). Only the creating thread touches it, so an arena that is not thread-safe still serves.

**Why the end is a `close()`, not the last sender's drop**: no KSPL type frees itself, so nothing can notice that the last sender has gone. The program says when sending ends.

* **Any thread can close it, and closing again does nothing.** A receiver can close it to stop the senders. A crash on a second close would make each side ask who closed first, which no check can answer before the next line runs.
* **A send after the close fails, and gives the value back.** A value that owns something is not lost on the way, and the sender decides what to do with it. A crash would turn a race between a close and a send into a stop.
* **A receive takes what is left before it fails as `closed`.** So a worker's loop ends when the work is done, with no marker value sent once per worker: `v: = ch.receive() catch` and then `break`.

**Why the timed forms are separate calls**: `send` and `receive` wait for good, as `Cond_var.wait` does, since the other side is a thread of this program. `send_for` and `receive_for` read their limit as every wait in std does ("A wait's sign means one thing everywhere" above), so 0 looks once. There is no third `try_` form for that. The limit is on the monotonic clock, as `wait_for`'s is.

**Why `closed` and `timed_out` share one enum for both forms**: the file then fails in one shape. A blocking call never answers `timed_out`, and its summary says so.

**What it may hold**:

* **A counted value (`Arc<|T|>`) moves in with its count and out with it.** `free()` releases each one left inside.
* **A move-only value** (a `Thread`, a `File_stream`) moves in and out, never copied. What such a value owns is not freed by `free()`: close, receive until `closed`, and free each one.
* **An `Rc<|T|>` is refused where the channel is handed to `Thread.spawn`**, by the check that refuses an `Rc` reaching another thread.

**Its owner frees it once no thread uses it**: join the threads first, then call `free()`. As a lock does, it is move-only, and threads share it through a pointer or an `Arc`.

**Not offered**:

* **A `select` over several channels.** It needs a waiter that more than one condition variable can wake, which the OS's condition variable does not give. Several producers can share one channel instead.
* **A count of values in flight beside the queue** (a `task_done` / `join` pair). One call too many or too few corrupts it with nothing said. Joining the workers, or a second channel for the answers, says the same.
* **`len()` for a decision.** Another thread can change the length at once, so it suits a report.

### Threads and the reactor are both kept

The *reactor* (`std/reactor.kspl`) is one thread that watches many non-blocking sockets, and runs the code for whichever is ready.

| | `std/thread.kspl` | `std/reactor.kspl` |
| :-- | :-- | :-- |
| Where it suits | CPU-bound parallel work. A call of a blocking API as it is. Few connections, a thread for each | Many connections (hundreds or more), without a stack for each. Waiting that is almost all I/O |
| The cost | A stack per connection. Shared state needs a lock | One thread, so no synchronization. But the caller must make the socket `set_nonblocking()`. Its failure comes back as `!Net_error`, which the compiler refuses to see dropped |

Both can work together: the reactor accepts, and a worker thread takes heavy work from a `channel.Channel`.

### A deep walk asks where its stack ends

Some walks recurse deeply, such as parsing nested JSON or compiling a regular expression. Such a walk checks how close it is to the end of its thread's stack, and refuses the input before the stack runs out.

| Way | Taken? | Why |
| :-- | :-- | :-- |
| A count of levels | Kept, together with the next | The same on every target, which the guaranteed depth needs. Alone, it fits only the build that it was measured on |
| Asking where the stack ends (`std/stack_limit`) | Taken | Works whatever one level costs |
| Growing the stack | Not taken | Needs a way of switching stacks the language lacks |
| A thread with a chosen stack size | Not taken | The size must still be guessed |

**A count of levels guards a recursion only on the build that it was measured on.** One level's stack cost moves with the backend, the toolchain, the optimization and the thread. A walk that fits in 8 MB from clang's C spends about twice that from the LLVM backend or MSVC's toolchain. A thread other than the main one can hold far less.

**`std/stack_limit` asks the OS where the calling thread's stack ends.** A walk calls `Stack_limit(margin)` once, and `near()` at each level. The per-OS calls are in `kspl_stack_floor` in [`../../ksplc/gen/runtime/hosted_thread.c`](../../ksplc/gen/runtime/hosted_thread.c). The margin is the caller's, since only the walk knows what runs after it refuses.

**The walk's position is its frame's address, not a local's** (`kspl_stack_here` in [`../../ksplc/gen/runtime/core.c`](../../ksplc/gen/runtime/core.c)). The address sanitizer moves a local whose address is taken onto a stack of its own on the heap. Measured by a local, every sanitized walk would read as past its stack's end, and refuse input of any depth.

**A walk that runs many times over mostly shallow input asks late** (`Stack_limit.later(margin)`, checked by the same `near()`). On Linux's main thread, the question costs a read of `/proc/self/maps`, far more than a shallow walk. So the walk asks only once it has gone a fixed amount of stack below its start (`UNASKED_ROOM` in `std/stack_limit.kspl`). `std/json`'s parse and `std/regex`'s compile take that shape. **That amount is counted in bytes, not levels**, since the address sanitizer's frames are several times the plain ones.

**A walk that reaches a limit refuses the whole input**, never one branch of it. A branch refused alone would read as absent, so a parse would return a tree with a part missing. So `std/json`'s parse ends the whole document as `too_deep`, and `std/regex`'s compile ends the whole pattern.

**The count stays too.** "Implementation limits" in [`../../docs/SPEC-programming-language.md`](../../docs/SPEC-programming-language.md) requires the guaranteed depth to be the same on every target, which only a count gives. The stack is watched so that a refusal beyond the count's reach is a diagnostic rather than a crash. So a walk refuses at whichever comes first.

### Connecting by name tries the candidates overlapped

`std/net`'s `Tcp_stream.connect` takes a host name or an address. `getaddrinfo` resolves a name with `AF_UNSPEC`, which can give several IPv4 and IPv6 addresses. A new attempt starts every 250ms without a wait for the earlier ones to fail, and the first that connects is taken. That is RFC 8305's §4 and §5, known as "Happy Eyeballs".

```mermaid
sequenceDiagram
    participant C as connect
    participant A as candidate 1 (IPv6)
    participant B as candidate 2 (IPv4)
    C->>A: start connecting
    Note over C: 250ms pass with no answer
    C->>B: start connecting, candidate 1 still pending
    B-->>C: connected
    Note over C: candidate 2 is returned
```

**The schedule is written in KSPL, in `std/net`** (`connect_over`), over what the C runtime offers one socket at a time:

* Start a non-blocking connect to one address.
* Wait on several sockets at once.
* Ask one socket whether it connected.

The runtime keeps name resolution, which hands each candidate back as address text with its scope (`fe80::1%eth0`), and putting the winner back to blocking. So the schedule reads and changes in one language, and a test hands `connect_over` candidates of its own.

Caution: **Do not wait for one candidate's reply before you try the next.** Where the IPv6 path is silently down, that stalls until the OS gives up, which can take minutes. A sequential connect, such as Python's `socket.create_connection`, is open to that failure.

**Do not re-order them as "IPv6 first".** The resolver orders them under RFC 6724 by the local connectivity. The order within a family is kept, and only the interleave is rebuilt, from whichever family came first. So a family that is down cannot block the other.

**RFC 8305's §3 is not taken.** It overlaps the queries themselves, A and AAAA apart, which needs a resolver asked per family; `getaddrinfo` answers both in one call. Name resolution itself has no timeout: glibc's default is 5 seconds twice, and a lookup in progress cannot be cancelled.

**Do not decide a connection's failure by `poll`'s reply.** Windows's `WSAPoll` does not report a failed connection, and curl does not rely on it either. The socket's own answer (`SO_ERROR`) decides a failure, checked every round. The wait is taken in slices, never with an infinite timeout.

**A success needs both answers**: the wait reported the socket writable, and `getpeername` succeeds on it. On Windows, an attempt still in flight can pass the socket's answer alone, and would win over the one that connected.

**Failures are split into "the name does not resolve" and "it resolved but does not connect".** Only the reasons per candidate are folded, into a fixed number of entries that allocate no buffer.

Caution: **Do not fold across that line.** It decides whether the caller fixes the name or checks the peer.

**`connect_for` takes one wait for all the attempts together, not one per candidate.** A wait given to each candidate in full would grow with their number; Go divides one timeout among them. `connect` gives 30 seconds.
* Why a caller sets it: a tool that tries several hosts in turn waited 30 seconds on each one that drops the packets.
* **The wait ends each round early, at the deadline**, so a wait shorter than the 250ms between attempts is kept too. The name's lookup is outside the wait, as above.

**An empty string is not a name, so the side that connects refuses it** as `resolve_failed`, before the OS sees it. Windows returns every address that the machine holds for it, so a program that forgot its destination would connect to itself. On the side that listens, an empty string still means "all interfaces".

**The side that listens takes only one candidate**, the one that the resolver put first. Whether a socket that listens on `"::"` accepts IPv4 clients differs per environment: Linux accepts them, Windows and OpenBSD do not. So the socket is fixed to IPv6 alone, and a server that needs both opens two sockets.

**A listening socket's options are chosen by meaning, per OS.** After a connection closes, its port stays reserved for a while (the TCP state TIME_WAIT).

| OS | The option | What it does |
| :-- | :-- | :-- |
| POSIX | `SO_REUSEADDR` | Lets a new run bind despite a previous run's TIME_WAIT. Never takes over a socket that somebody else listens on |
| Windows | `SO_EXCLUSIVEADDRUSE` | Cannot be taken over. Windows's option named `SO_REUSEADDR` instead lets a later socket cut in on one that somebody else listens on. After that, nobody knows which socket an incoming connection reaches |

**Do not pass the same option everywhere for uniform code.** It would share the socket on Windows. The exclusive option sometimes cannot bind again until accepted connections have fully closed, which is visible and fixable.

**KSPL caches no resolver answers**: each `connect` resolves its name again, so a changed address is not missed. An address buffer shorter than `ADDR_TEXT_MAX` is refused rather than truncated, since `2001:db8::1` cut short looks like another address.

### A connect that returns at once

**A program with one event loop cannot call `connect`.** It waits until a candidate answers, for up to 30 seconds. The same loop serves every other connection, as on a small board, so they all stop meanwhile.

`Tcp_stream.start_connect` starts the connect and returns at once. Its stream is non-blocking and still connecting. `finish_connect` answers without a wait:

| Where the connect stands | What `finish_connect` gives |
| :-- | :-- |
| Connected | It returns, and the stream stays non-blocking |
| Still in flight | `would_block` |
| Refused, or the peer cannot be reached | `connect_failed` |

The loop calls `finish_connect` when `std/reactor` reports the stream writable, or on each turn.

* **It takes an address, never a name.** A lookup through `getaddrinfo` waits and cannot be cancelled, as the section above says. A call that returns at once would hide that wait. So a name is refused as `resolve_failed`, before any lookup.
  * A program that knows only a name connects with `connect_for`, which waits up to the time it is given. A loop that must not wait looks the name up with `Resolve` first ("Looking a name up, with a wait or without" below).
* **One address gets one attempt.** The overlapped attempts are for a name's several candidates; one address has nothing to overlap.
* **No wait bounds it.** A peer that drops the packets leaves the connect in flight until the OS gives up, after minutes. The caller keeps its own deadline and frees the stream after it.
* **`connect` is built from the same two pieces.** Each of its attempts starts through the same call as `start_connect`. Each is settled by the same rule as `finish_connect`: the wait reported it writable, and the socket's own answer agrees. So that rule, which Windows's `WSAPoll` makes necessary, is written once.

**Each OS reports the end the same way after the start.** POSIX's `connect` gives `EINPROGRESS` and Windows's gives `WSAEWOULDBLOCK`. The socket becomes writable once the connect is settled. Then `getpeername` passes on a connected socket, and `SO_ERROR` holds the failure.

Caution: **Free the stream after `connect_failed`; do not ask again.** Reading `SO_ERROR` clears it, so a second `finish_connect` would give `would_block` for good.

### A datagram goes whole, to an address

**A program that asks a time server for the time sends one datagram and waits for one answer.** SNTP works so, as do DNS and many device protocols. TCP's streams do not fit: SNTP's server takes no connection.

`std/net`'s `Udp_socket` sends and receives datagrams:

| Call | What it does |
| :-- | :-- |
| `Udp_socket.bind(address, port)` | Opens a socket on a local address. Port 0 lets the OS choose, and `local_port()` tells which |
| `send_to(data, address, port)` | Sends one datagram, whole |
| `recv_from(buf)` | Takes the next datagram and its sender at once, or throws `would_block` |
| `recv_from_for(buf, timeout_ms)` | Waits once, at most `timeout_ms`, then takes a datagram as `recv_from` does. Past the wait it throws `timed_out` |
| `raw_handle()` | The handle that `std/reactor` registers, beside TCP sockets |

**The socket is non-blocking from `bind` on.** A receive that waits for good would stop a program with one event loop, as the section above says of `connect`. A program that waits uses `recv_from_for`, whose wait is bounded. So no `set_nonblocking` step can be forgotten.

* **Both calls take an address, never a name**, as `start_connect` does. A lookup waits and cannot be cancelled, and the socket promises not to wait. A name is refused as `resolve_failed`, before any lookup. `net.resolve` or `Resolve` turns a name into addresses (the next section).
  * An empty text is refused too, since `"0.0.0.0"` already says "every IPv4 interface".
* **The socket keeps the family of its address.** A socket on `"::"` takes IPv6 alone, for the reason under "Connecting by name tries the candidates overlapped". A send to an address of the other family fails as `io_failed`.
* **A datagram goes whole or not at all.** One longer than a datagram can carry fails as `datagram_too_large`, and nothing is sent. Over IPv4 the limit is 65507 bytes, and an OS can set a lower one.

**A datagram longer than the receive buffer fills it, and the result says `truncated`.** The rest of that datagram is lost; the next receive takes the next datagram. POSIX's `recvfrom` cuts the datagram with nothing said, so the runtime reads the cut from `recvmsg`'s `MSG_TRUNC` mark. Windows fails the receive with `WSAEMSGSIZE` after it fills the buffer, and the runtime turns that into the same result.

**The sender's address comes back inside the result** (`Udp_received`), in a buffer of `ADDR_TEXT_MAX` bytes held inline.
* An arena would grow with each receive in a loop.
* A buffer from the caller, as `Tcp_stream.peer` takes, adds a parameter and an error for a short buffer to every receive.
* An address in text form never exceeds `ADDR_TEXT_MAX` bytes, so the copy is small, and the answer goes back with `send_to(data, got.address(), got.port)`.

Caution: **Windows reports an earlier send's failure on a later receive, unless told not to.** A datagram to a port that nobody holds draws an ICMP "port unreachable" message. By default, Windows then fails the socket's next `recvfrom` with `WSAECONNRESET`. An SNTP client would read the server's answer as a failure. So the runtime turns that report off (`SIO_UDP_CONNRESET`) on each UDP socket. POSIX reports nothing to a socket with no fixed peer, so both OSes give the same answer.

**A UDP port stays the socket's own.** POSIX's `SO_REUSEADDR` on a UDP port lets a second socket share it, so the runtime does not set it. Windows claims the port with `SO_EXCLUSIVEADDRUSE`, as for a TCP listener.

### Looking a name up, with a wait or without

**A program that knows its server only by name could not send it a datagram.** `send_to` and `start_connect` take an address, so an SNTP client set to `ntp.nict.jp` had no call to make. `std/net` has two, as it has `connect` and `start_connect`:

| Call | What it does |
| :-- | :-- |
| `net.resolve(name)` | Asks the OS and waits for its answer. Gives the addresses, or `resolve_failed` |
| `Resolve.start(name)`, then `poll()` | Asks the OS on a thread of its own. `poll` returns at once: `would_block` while the OS works, then what `resolve` gives |

* **The answer is `net.Addresses`**, held inline, so no arena is needed. It holds up to 8 addresses as text, in the resolver's order, each with its scope. `count` says how many, and `get(i)` gives one.
* **An address given as text comes back as itself.** So a program that reads either from its settings takes one path.
* **`Tcp_stream.connect` looks the name up through `resolve`**, so the lookup is written once.
* **`Resolve.start` fails only where the OS cannot start the thread**, as `Thread_error`. A name that does not resolve fails at `poll`.

**Why a thread**: the OS's lookup (`getaddrinfo`) waits, and no call cancels it. glibc waits 5 seconds per try, twice per server, by default. A loop that called it would stop every other connection meanwhile.
* A DNS client inside std could be cancelled, but it would read the OS's settings itself. It would then miss what the OS adds, such as nsswitch's sources and mDNS, and answer differently from the other programs on the machine.
* The thread is one per lookup, not a shared pool. In a pool, one slow name holds up every lookup queued behind it, and a program looks a name up rarely: once per new server.

**What happens when the caller gives up**: the caller keeps the deadline, as with `start_connect`, and calls `free()` once it passes. `free()` never waits. The OS's lookup cannot be cancelled, so the thread runs on until the OS answers.
* The caller and the thread share one block: a copy of the name, the answer, and two atomic counts. `done` says the answer is written. `holders` starts at 2, and each side takes one away as it leaves.
* **Whichever side leaves second frees the block.** Where the caller is second, it waits for the thread's return, which has already come or comes at once. Where the thread is second, the caller has let it go (`detach`), and the thread takes itself out of the count of running threads.
* **Until the thread ends, it counts as running**, so `sys.set_env` refuses meanwhile ("The environment changes only while no spawned thread runs" above). `getaddrinfo` reads the environment too, such as glibc's `RES_OPTIONS`.
* Caution: **A program that starts lookups faster than the OS answers holds a thread for each.** A retry of a name after its deadline adds a thread while the one before still waits.

**The loop polls at its own cadence**, as it calls `finish_connect` on each turn. `std/reactor` cannot watch a lookup, since a lookup has no handle. A handle that wakes the reactor would add an OS object per lookup and runtime code per OS, for a call made once per server.

| Not taken | Why |
| :-- | :-- |
| A wait inside `resolve` | The OS's call takes none, so the thread would run on past it anyway. The caller's deadline is the one that matters |
| `send_to` and `start_connect` taking a name | They promise not to wait, and a lookup waits |
| A list of addresses in the caller's arena | A small board then needs an arena for each lookup. Eight addresses inline cost under 1 KiB, as `Udp_received` holds its address inline |

### A response's body is read piece by piece

`std/http_body` reads a response from a connection. `read_response` reads it whole, and `read_response_head` reads the head, then hands the body out as it arrives (`Body_reader.next`).

* **A streamed reply needs its pieces as they come.** A model server writes its answer token by token for minutes. A reader that waits for the whole body shows nothing until then.
* **A body comes by its length or in chunks, and in no other way.** A chunked body ends with a chunk of size 0, so one cut off early fails as `connection_closed`. A body that runs to the close cannot be told from one cut short, so it is refused.
* **Chunks are read in a response only.** A server behind a proxy reads requests, and a chunked request is the usual way to smuggle a second one in. No client here sends one. **A lone `chunked` in a request is refused as `chunked_request`**, apart from the codings no reader takes (`unsupported_transfer_encoding`). A server can then ask for a length with a 411, where RFC 9112 §6.3 requires a 400 for the others.
* **The buffer form, `parse_response`, reads a body by its length alone.** It serves a caller that cannot block, and none of those reads a stream. It refuses a chunked body by name, rather than read it as empty.
* **The answer to a HEAD is read by `parse_response_to_head`**, which ends it at its head. It names the length or the chunks of a body it does not carry (RFC 9110 §9.3.2). A reader not told of the HEAD waits for that body. A separate reader mirrors `format_response_to_head`, so no other caller passes an input it does not use. No caller reads a HEAD's answer from a stream yet, so `std/http_body` has no such reader.
* **A wait that brings nothing returns `waiting`**, so the caller can do other work between pieces, such as deciding to stop. The response's own time limit still holds over all the waits.
* **Each piece is a view of the reader's buffer until the next call**, so a body is never copied twice. A caller that keeps a piece copies it.
* **The connection is a `net.Byte_stream`, not a TCP socket by name.** `http.write_request` and both readers take any stream with a read and a whole send that each keep a wait. A `Tcp_stream` is one, and so is a stream with TLS on top from a library outside `std`. So `std` links no TLS library, and HTTPS still reads with the same code and the same limits.
* **The limits**: the body's limit counts the data alone, not the chunks' framing. A size line holds at most 4 KiB (`MAX_CHUNK_LINE`), and the trailers 64 KiB together. A trailer is checked as a header line is, then dropped: RFC 9110 §6.5.1 forbids merging one into the headers unasked.

**A server streams a body with `format_chunked_head`, a `format_chunk` per piece, and `format_last_chunk`.** `format_response_head` writes a head whose body runs to the close, which this reader refuses. That one serves a body that never ends, such as kssrv's keep-alive answer.

### An HTTP date is worked out from the seconds

**`http.Http_date` writes a time as RFC 9110's IMF-fixdate** (`Sun, 06 Nov 1994 08:49:37 GMT`), the one form a sender may write in `Date` or `Last-Modified`.

* **No C library is asked.** `strftime` names the day and month in the locale's language, and `gmtime` is not thread-safe on every OS. The date is worked out from the day count by arithmetic alone, so every OS writes the same text.
* **A time outside 1970 to 9999 is written as the nearer end.** The form has four digits for the year and no sign, so the text would not be a date at all.

### The frame is kept apart from the transport

`std/jsonrpc` handles JSON-RPC's frames, the message protocol that a language server speaks. Each message travels in a *frame*: a `Content-Length` header that gives the body's size in bytes, a blank line, then the JSON body.

```
Content-Length: 17\r\n
\r\n
{"jsonrpc":"2.0"}
```

`std/jsonrpc` holds the frame and JSON-RPC's id. **It starts no process and reads no pipe.** Whatever carries the bytes calls it, so the frame's rules hold over a pipe or a socket alike.

**Why a broken frame is returned as a value**: from "nothing comes back", nobody can tell slow from dead from broken.

Caution: **Drop the broken header from the buffer then.** Kept, it makes every later read return the same failure forever.

**Where a read ends must not change the frames.** A pipe splits a message anywhere, and the same bytes must give the same frames up to the first broken one. Two rules follow:

* **A head's limit counts the head's own bytes**: its end is looked for only within `MAX_HEAD_BYTES`. Otherwise a head past the limit would be read when it came in one read, and broken a byte at a time.
* **Two lengths that differ give no length.** Readers differ on which `Content-Length` line counts, so the peer could cut the frame elsewhere. The frame is `broken`, as `std/http` refuses the same head. The same length named twice is read.

**Why a frame's body is bound by a size**: otherwise a peer that declares 4GB starts an endless wait. A short timeout on each read does not prevent that.

**No second frame, writable by hand, is held.** KSPL assembles the frame in KSPL too (`frame_into`), so its tests need none.

### JSON's numbers hold integers and decimals separately

`json.Value` holds `int_val(I64)` and `float_val(F64)` as separate variants. All F64 would silently round an integer over 53 bits, such as a file offset in safetensors. Integers only could not read a decimal. The text's shape tells them apart:

| The text | Read as |
| :-- | :-- |
| `42` | `int_val` |
| `42.0`, `4.2e1` (a `.` or an `e`) | `float_val` |
| An integer with more digits than I64 holds | `float_val`: lost precision that shows in the type is better than a truncated value |

**The reader accepts only RFC 8259's shapes.** It refuses three things:

* A raw control character inside a string (`"a<newline>b"`).
* Bytes in a string that are not UTF-8 (RFC 8259 §8.1: an overlong form, a surrogate, a sequence cut short).
* A comma before the closing bracket (`[1,]`, `{"a":1,}`), as `trailing_comma`, which leads the writer to it.

KSPL holds no option to loosen these. A loose reader lets the sender's broken output take hold unseen.

**Two values are equal (`Value.equals`) when they hold the same JSON:**

* A number equals only one of its own kind, since the reader keeps `1` and `1.0` apart.
* A decimal equals only the same F64, bit for bit, since `==` would take `-0.0` for `0.0`.
* An object equals one with the same members in any order, as RFC 8259 has it. A repeated key counts each time it appears.

`dump` still writes the members in the order read.

**A write takes the shortest representation that reads back as the same F64**, the `F64`'s own `fmt`. An integral value keeps its `.0`, so it does not come back as the integer variant. The switch to the `1e+21` shape sits where JS's `Number::toString` puts it, so a round trip through JS does not move the text.

### A JSON read says when there is no value

**A read of a kind returns an option**: `as_str(): U8[]?`, `as_bool(): Bool?`, `as_int(): I32?`, `as_int64(): I64?`, `as_f64(): F64?`. A value of another kind, `null` and an absent member all give `.none`, while `""`, `false` and 0 are values. A reader that takes a default writes it once, with the option's own `unwrap_or`, so there is no default parameter on each read.

**A path reads an absent member as `null`.** `get(key)` and `get_at(index)` return `null_val` where there is none, so `msg.get("params").get("uri").as_str()` stays one line, and the read at the end gives `.none`. Only `find(key): Value?` tells an absent member from a `null` one; a `has_key` beside it would be a second way.

**An object is walked once, each key with its value** (`for m in v.obj_members()`, then `m.key` and `m.val`). `get` is a linear scan, so a walk of the keys that then calls `get` for each key is quadratic. A safetensors header or a request body holds keys from outside, and a few MB of them took minutes. The walk hands out the members where they stand, so it allocates nothing and takes no arena. It is the one way to walk an object: a separate list of the keys would only offer the quadratic walk again.

**An array's chain is hidden as an object's is.** `array_val` carries a `json.Array` whose chain is private, read through `arr_list` and `get_at`. A payload that held the first node would hand every `switch` a pointer that is null for `[]`.

**An array of strings is read in one call**: `v.get("srcs").str_list(arena)` gives `List<|U8[]|>?`. It is the shape of a configuration's list of names or flags.

* **It refuses rather than skips.** A value that is not an array, or an array with one element of another kind, gives `.none` (Principle 5 in [`../../docs/DESIGN-principles.md`](../../docs/DESIGN-principles.md)). A skipped name would be a file left out of a build with no message.
* **An option, not an error, since one reason covers every refusal.** The caller handles it in one line, as for `as_str`: `srcs: = v.get("srcs").str_list(arena) catch { throw .bad_config }`.
* **The strings are the document's own**, as `as_str` gives them: not copied, so they live as long as the document. Only the list is allocated.
* **A refusal allocates nothing.** It checks every element before it makes the list, so a caller given `.none` has nothing to free.
* **An empty array gives an empty list**, which is a value, not a refusal.
