# The KSPL development tools specification

This document tells you how to use `ksplc`, the KSPL compiler, and the tools built into it. These are the formatter, the editor support and the checker for likely mistakes (the linter). **No other tool is needed**, so no two tools can disagree over how to read the grammar.

A term is explained where it first appears. Shared technical terms are defined in "Words used throughout" in [`../../docs/SPEC-documents.md`](../../docs/SPEC-documents.md).

---

## 1. Introduction: ksplc is one binary holding every subcommand

Every KSPL development tool is a subcommand of one executable, `ksplc`: you type `ksplc fmt`, `ksplc run` and so on. Only turning the generated C into a program needs a C compiler. `ksplc` translates KSPL into C, and a C compiler turns that C into a program. `ksplc run` takes both steps for you, as does a compile whose output names an executable.

| How it is called | What it does | See |
| :-- | :-- | :-- |
| `ksplc <input.kspl> <output>` | compiles (the default, with no subcommand). The output's name chooses what is made: C (`.c`), LLVM IR (`.ll`) or an executable (any other name) | [2.1 Basic use](#21-basic-use) |
| `ksplc run <script.kspl> [args...]` | builds and runs, caching the result | [2.5 Running as a script](#25-running-as-a-script-ksplc-run) |
| `ksplc fmt <files...>` | formats the code | [3. The formatter](#3-the-formatter-ksplc-fmt) |
| `ksplc lsp` | the language server, normally started by the editor | [4. The language server](#4-the-language-server-ksplc-lsp) |
| `ksplc lint <input.kspl>` | static analysis (checking the code without running it): it stops after semantic analysis, before Lower, and prints only the diagnostics | [5. Static analysis and the linter](#5-static-analysis-and-the-linter-ksplc-lint) |
| `ksplc info <subject>` | prints one answer ksplc holds (where the standard library is, the link conditions, where the cache is, the reserved words) | [7. Querying and tidying up](#7-querying-and-tidying-up-ksplc-info--ksplc-clean) |
| `ksplc clean` | empties the disk cache ksplc made | [7. Querying and tidying up](#7-querying-and-tidying-up-ksplc-info--ksplc-clean) |
| `ksplc emit-runtime <output.c>` | writes only the C runtime's source, as one translation unit, for LLVM IR to link | [2.10.5 Writing the runtime for LLVM IR](#2105-writing-the-runtime-for-llvm-ir-ksplc-emit-runtime) |
| `ksplc explain [<code>]` | prints that code's section of the diagnostics specification: what it means and what to do. With no code it lists every code and its title. Any other word is refused | [`SPEC-diagnostics.md`](SPEC-diagnostics.md) |
| `ksplc doc <file>[.<name>]` | prints what a file, one entry or a folder publishes, rendered from the source. `--imported-by` lists where the file is imported, and `--used-by` where the entry is used | [7.4 ksplc doc](#74-ksplc-doc-what-a-file-publishes-as-a-reference) |

The words in the table: *semantic analysis* works out every type and name, and *Lower* prepares the code for output. A *diagnostic* is a message about your code: an error, a warning, an information or a hint ([§5.2](#52-the-diagnostics-four-weights)). A *translation unit* is one `.c` file as the C compiler reads it.

**The input is a `.kspl` file.** Indentation marks the blocks, as in Python, and the compiler turns it into braces right after reading it. **A file named `.ksplb` is refused**: braces are what the parser reads, not a notation a file is written in. A name with no extension, as an `import` writes it, is opened as `.kspl`. Diagnostics, `#line` and the hover name it with `.kspl` and use the line numbers of the file as written.

`lsp-worker` is not a subcommand for a person to call. It is the analysis process that `ksplc lsp` starts for itself ([§4](#4-the-language-server-ksplc-lsp)).

**Each subcommand has its own options.** Giving a subcommand an option it does not act on is an error. Silently ignored, it would look like an option that took effect. The message names the subcommands it does act on, and `ksplc --help` lists them, generated from the declarations.

```
$ ksplc fmt --define=x a.kspl
ksplc fmt: '--define' does not take effect on this subcommand. It takes effect on: compile run lint
```

---

## 2. The compiler (ksplc)

### 2.1 Basic use

Give `ksplc` an input file and an output file, and it compiles one to the other. **The output's name chooses what is made:**

| The output's name | What is made |
| :-- | :-- |
| ends in `.c` | C99, the 1999 C standard, which nearly every C compiler accepts |
| ends in `.ll` | LLVM IR: the text form of code that LLVM, the toolkit behind clang, turns into machine code ([§2.2](#22-choosing-the-language-of-the-output---to)) |
| any other name (none, `.exe`, …) | an executable, which the C compiler builds from the C ([§2.12](#212-building-one-executable-an-output-named-neither-c-nor-ll)) |

```sh
# an executable, in one step
ksplc main.kspl main

# C99, for a C compiler of your own choice
ksplc main.kspl main.c
clang -fno-strict-aliasing main.c -o main

# LLVM IR
ksplc main.kspl main.ll
```

**Give the C compiler `-fno-strict-aliasing` each time it compiles the generated C.** Without it, clang assumes that an `I64@` and an `F64@` never hold the same address. A pointer cast can make them, and a read then gives the value from before a store. For gcc, a pragma in the C does the same, so a build without the option is right too.

**At `-O1` and above, give clang `-fno-delete-null-pointer-checks` too.** Without it, clang drops a read through a pointer it can prove null. The program then goes on with 0, instead of stopping with `crash: null pointer dereference`.

**The ending is read without regard to letter case**: `OUT.C` is C, as Windows and macOS read it. **A name that suggests another kind of file is refused**, not built as an executable. A program named `x.o` would be found where an object file was expected. Each refusal says what to write instead.

| The output's name ends in | It names | Instead |
| :-- | :-- | :-- |
| `.h` | a C header | `--library=<name>.h` beside an output ending in `.c` ([§2.10.2](#2102-writing-its-interfaces---libraryfile)) |
| `.o`, `.obj` | an object file | write C, and compile it with the C compiler's `-c` |
| `.s`, `.asm` | assembly | write C or LLVM IR, and give it to the C compiler with `-S` |
| `.a`, `.lib`, `.so`, `.dylib`, `.dll` | a library | write C with `--library=<name>.h`, and build the library with the C compiler ([§2.10.3](#2103-shipping-a-library-and-using-it)) |
| `.libs` | the list of C files and libraries a program names | `--emit-libs=<file>` beside an output ending in `.c` |
| `.kspl`, `.ksplb` | a KSPL source | name the output after what it holds |

A name that ends in a separator (`out/`) names a folder, and is refused too. **A device named as the output (`/dev/null`) has no name to read**: it gets C, or what `--to` names.

**A debugger shows the generated C's names.** A name C reserves carries a `_kw` suffix ("2.2 Identifiers and naming rules" in [`../../docs/SPEC-programming-language.md`](../../docs/SPEC-programming-language.md)). A local that hides another of its name, or is spelled as a global's C name (`Slice_U8`), shows as `__k_shadow<N>_<name>`.

**A failed or interrupted compile leaves the older output as it was.** The output is written beside it under a temporary name (`main.c.tmp<digits>`), and renamed onto it once every byte was written. **So is every other file the compile writes**: the `--emit-deps`, `--emit-libs` and `--library=` files. They are all renamed once the last is whole, so a compile that fails partway changes none of them. A write the disk refuses fails the compile with `io/write_failed`, which names the folder where it does not exist. A device named as the output (`/dev/null`) is written where it is.

**No file the compile writes may be its input, and no two of them may be one file.** Every file it reads is an input: an import, an embedded file, a C file of `##compile`, a `ksplc.toml`. A compile that names such a file writes nothing and ends with 1: the source would be replaced, or one output by another. The paths are compared as written, with `.` and `..` folded. A device takes any number of writes.

### 2.2 Choosing the language of the output (`--to`)

The output's name chooses the language ([§2.1](#21-basic-use)), and so the backend that writes it. Portable C99 suits an existing C/C++ project, a legacy OS or an embedded target. LLVM IR suits an LLVM toolchain such as Clang or LLC.

**`--to=c` or `--to=llvm` is needed only where the name says nothing**: a device such as `/dev/null`. Elsewhere `--to` must agree with the name, or the compile is refused; one silently winning over the other would hide a typo in either.

**The IR holds only the language's core.** The `kspl_*` functions that touch the OS are only declared in it. Their bodies come from linking the C runtime (the C code every program needs besides its own) that `ksplc emit-runtime` writes ([§2.10.5](#2105-writing-the-runtime-for-llvm-ir-ksplc-emit-runtime)):

```sh
ksplc main.kspl main.ll
ksplc emit-runtime kspl_runtime.c
clang main.ll kspl_runtime.c -o main
```

**LLVM IR is refused beside `--freestanding`.** The IR calls the hosted runtime's helpers (`kspl_bounds_check` and the like), which no bare-metal build has, and the LLVM backend has no freestanding runtime yet. A bare-metal program is written in C.

#### 2.2.1 Naming the machine the output is for (`--machine`)

`--machine=<triple>` names the machine the program will run on, by the triple its C compiler names that machine by (clang's `-target`). Without it, the output is laid out for the machine ksplc itself runs on.

```sh
ksplc --freestanding --machine=thumbv7m-none-eabi app.kspl app.c
clang -target thumbv7m-none-eabi -ffreestanding -fno-strict-aliasing -c app.c
```

**Name the same machine to both.** ksplc lays every value out by the machine's widths: a pointer's, `Sz`'s, a function pointer's, and where an `I64`, `U64` or `F64` sits in a struct. It writes some sizes and offsets into the C as numbers (an array's length, a static `if`, a `case` label and the like). Each such number comes with a compile-time check against the C compiler's own layout, at the source line that asked for it:

```
app.kspl:14:49: error: 'kspl_folded_for_x86_64_linux_gnu_3' declared as an array with a negative size
```

The name after `kspl_folded_for_` is the machine ksplc laid the number out for. So C compiled for another layout stops there, rather than building with wrong sizes.

| The case | What happens |
| :-- | :-- |
| A machine ksplc has no widths for | refused, with the machines it knows listed. They are the rows of `MACHINES` in [`../base/target.kspl`](../base/target.kspl) |
| No `--machine`, on a machine ksplc has no widths for | every subcommand that lays values out refuses at its start: a compile, `lint`, `lsp` and `run`. The message names the machine ksplc runs on, as the triple its C compiler's macros give. It lists the known ones, and asks for `--machine=<triple>` on a compile or a lint. `fmt`, `doc`, `explain`, `info`, `emit-runtime` and `clean` read no type, and run |
| LLVM IR for a machine with 4-byte pointers (Cortex-M, the ESP32-S3, wasm32, RX) | refused: the LLVM backend lays out only 8-byte pointers. Write C for it |
| LLVM IR for any other machine | the IR names the machine's `target triple`, so an LLVM tool builds for it |

**It takes effect on a compile and on `ksplc lint`**, so lint judges the same program the compile does. `ksplc run` and a compile to an executable refuse it: they build for the machine ksplc runs on. The parse cache ([§2.7](#27-the-cache-of-the-parse-result)) holds nothing a machine decides, and serves every machine.

#### 2.2.2 Watching a program with a sanitizer (`--sanitize`)

`--sanitize=<names>` builds the program with clang's sanitizers: checks the C compiler builds in, which stop the program at a fault and report where. The names are the C compiler's own (`-fsanitize=`), separated by commas:

| Name | What stops the program |
| :-- | :-- |
| `address` | an access outside an allocation, through a raw pointer too (`(p + n)$`), a use after free, and at exit a leak |
| `thread` | a data race |
| `memory` | a read of memory never written |
| `undefined` (an executable alone) | an operation C leaves undefined, such as a misaligned access |

Two kinds of output take it, and each does what the C compiler cannot do by itself:

| Where | What it does |
| :-- | :-- |
| LLVM IR (`.ll`) | **marks every function the IR defines** (`sanitize_address`, and so on), the program's and the ones ksplc writes by hand alike. clang's `-fsanitize=` instruments only a marked function; for C its front end marks them, and IR passes through none |
| an executable ([§2.12](#212-building-one-executable-an-output-named-neither-c-nor-ll)) | hands the C compiler `-fsanitize=<names>` |

```sh
# LLVM IR: ksplc marks it, and clang instruments and links it
ksplc --sanitize=address main.kspl main.ll
ksplc emit-runtime kspl_runtime.c
clang -fsanitize=address main.ll kspl_runtime.c -o main

# one step through C
ksplc --sanitize=address,undefined main.kspl main
```

**Name the same sanitizers to both** when building the IR yourself, as with `--machine` ([§2.2.1](#221-naming-the-machine-the-output-is-for---machine)): the marks alone change nothing. **Nothing is marked by default**: a mark keeps LLVM from some optimisations, so every program would run slower.

| Refused | Why |
| :-- | :-- |
| an output of C (`.c`) | its C compiler marks the C it reads; give that compiler `-fsanitize=<names>` |
| `undefined` for LLVM IR | its checks are written into C by clang's front end, which LLVM IR does not pass through. KSPL's own checks stop an index, a shift, a divisor or an enum's tag out of range in either backend ("13. Conditions that stop execution at run time" in [`../../docs/SPEC-programming-language.md`](../../docs/SPEC-programming-language.md)); a misaligned access is watched only through C |
| `--freestanding` | a sanitizer's runtime maps its shadow memory and writes its reports through the OS, and none is built for bare metal |
| a `--cflags` that holds `-fsanitize=` | `--sanitize` is the one way to ask there |
| `ksplc run` | it caches one program a script; a compile to an executable makes a sanitized one |

**Which machine has which sanitizer is the C compiler's to say** (clang refuses `-fsanitize=thread` for Windows). **A report through LLVM names the function, not the `.kspl` line**, since the IR carries no debug information.

#### 2.2.3 Bare-metal C for a compiler without GNU C

**The C that `--freestanding` writes builds with a C99 compiler that has no GNU extensions**, such as Renesas CC-RX for the RX family. No clang builds for RX. Each GNU form stands behind the macro `KSPL_GNU_C`, which is 1 under gcc and clang only. Elsewhere the C takes a plain path:

| What GNU C gives | Without GNU C |
| :-- | :-- |
| `KSPL_NORETURN`, `KSPL_NOINLINE`, `KSPL_WEAK`, `KSPL_UNUSED` (a function's marks) | empty. Each function that returns a value ends in `KSPL_UNREACHABLE()` where no `return` ends it, so C sees no path that leaves it without one |
| `KSPL_UNREACHABLE()` | an endless loop, which no path leaves |
| `KSPL_SECTION(name)` (`#section`) | empty. The port's `KSPL_SECTION_OPEN` and `KSPL_SECTION_CLOSE` place the definition instead (below). Without them, it stays in the compiler's own section, and std's panic record is cleared at every start |
| `KSPL_NAKED` (`#naked`) | not defined, so such a function fails to compile at the name. C99 cannot write a function with no prologue |
| `asm_volatile(…)` | not available: it is written as GNU C's `__asm__` |
| The atomics, on the builtins | not defined: the port defines them (below) |
| The stack's place (`kspl_stack_here`) | the address of a local in that function's frame, a few bytes from the frame's own address |
| The stack pointer for the panic record (`kspl_get_sp`) | 0, so the record holds no stack words, unless the port supplies its own (below) |

Define `KSPL_NO_GNU` to take the plain path on gcc or clang too. `make test-c-warnings` builds bare-metal C that way.

**The C of a whole program draws no warning there that the empty `KSPL_UNUSED` lets through.** Nothing needs to be turned off. The C of a part does draw some ([§2.10.1](#2101-building-a-library---library)).

**Name the machine** with `--machine`. For RX, `rx-none-elf` gives CC-RX's layout with `-dbl_size=8`: pointers, function pointers and `Sz` take 4 bytes, and an `I64`, `U64` or `F64` inside a struct is aligned to 4. RX runs little-endian by default; a big-endian build changes only how a value reads as bytes ([§2.2.1](#221-naming-the-machine-the-output-is-for---machine)).

```sh
ksplc --freestanding --machine=rx-none-elf app.kspl app.c
ccrx -isa=rxv3 -dbl_size=8 -lang=c99 -utf8 -output=obj app.c
```

**Give the compiler the source's encoding.** KSPL's string literals hold UTF-8 bytes. Give CC-RX `-utf8`, or it reads them in another encoding.

**The port defines each atomic the program uses.** On one core, disable the interrupts around the access. The link names each one that is missing:

| Function | What it does, all of it at once |
| :-- | :-- |
| `Sz kspl_atomic_add(Sz *ptr, Sz delta)` | adds `delta` to `*ptr` and returns the value before |
| `Sz kspl_atomic_cas(Sz *ptr, Sz expected, Sz new_val)` | stores `new_val` where `*ptr` is `expected`, and returns the value before, either way |
| `Sz kspl_atomic_load(Sz *ptr)` | returns `*ptr` |
| `void kspl_atomic_store(Sz *ptr, Sz val)` | stores `val` in `*ptr` |
| `Sz kspl_atomic_add_relaxed(Sz *ptr, Sz delta)` | as `kspl_atomic_add`, ordering no other access |
| `Sz kspl_atomic_cas_relaxed(Sz *ptr, Sz expected, Sz new_val)` | as `kspl_atomic_cas`, ordering no other access |
| `Sz kspl_atomic_load_relaxed(Sz *ptr)` | as `kspl_atomic_load`, ordering no other access |

`Sz` is C's `ptrdiff_t`. A port with several cores needs a lock between them as well.

**The port places each `#section` definition with its compiler's pragmas.** genc writes `KSPL_SECTION_OPEN(kind, name, ident, sym)` on the line before such a definition. It writes `KSPL_SECTION_CLOSE()` on the line after it. Each is empty unless the port defines it before the generated C, for example in a header that the compiler's include option reads first.

| Argument | What it holds |
| :-- | :-- |
| `kind` | One letter: `P` for a function, `C` for a `const`, `D` for a variable with a value, `B` for a variable left all zeros |
| `name` | The section's name as a string, as `#section` writes it: `".ram_text"` |
| `ident` | The name as one identifier: a leading `.` is dropped, and every other `.` becomes `_`: `ram_text` |
| `sym` | The C symbol that the definition declares |

* **Only a definition is placed.** A function's prototype and an `extern` declaration get no pair.
* **A variable is left all zeros** where it has no value, or its value is `::{}` or a whole number that folds to 0. A floating-point zero takes `D`.
* **An `embed` defines two constants**, its bytes and its slice. Each gets a pair of its own.
* Caution: **`ident` is a bare word, so a macro of that name replaces it** where the port passes it on to another macro. `name` is a string, which no macro replaces.

CC-RX takes the bare name alone and works out each kind itself. It puts the kind's letter before the name, and adds a suffix such as `_1` for data aligned to 1 byte. A kind letter written in the pragma would instead become the whole name, so its port passes `ident` without `kind`:

```c
#define KSPL_PRAGMA_(text) _Pragma(#text)
#define KSPL_SECTION_OPEN(kind, name, ident, sym) KSPL_PRAGMA_(section ident)
#define KSPL_SECTION_CLOSE() KSPL_PRAGMA_(section)
```

`#section(".ram_text")` on a function then becomes `#pragma section ram_text`, which CC-RX places in `Pram_text`. std's panic record becomes `#pragma section noinit_panic`, placed in `Bnoinit_panic`. The linker's section list names these. `kind` serves a compiler whose pragma differs by kind, such as TI's `CODE_SECTION` and `DATA_SECTION`. A compiler whose pragma takes a string uses `name` instead, and one whose pragma names the object uses `sym`.

**A port that reads its own stack for the panic record** defines `kspl_panic_stack_words` and compiles the generated C with `KSPL_PORT_PANIC_STACK_WORDS` defined. Without GNU C, the runtime's default is not weak, so two definitions would meet at the link.

**A port supplies `kspl_get_sp` the same way, with `KSPL_PORT_GET_SP` defined.** Without GNU C the runtime cannot read the stack pointer, so its own returns 0, and the record holds no stack words. CC-RX's port reads it with an intrinsic, `get_usp` or `get_isp` by the stack its code runs on:

```c
#include <machine.h>
Sz kspl_get_sp(void) { return (Sz)get_usp(); }
```

### 2.3 The other compiler options

This table lists every option of a compile. Most have a section of their own, linked from their row.

| The option | Description |
| :-- | :-- |
| `--to=<c\|llvm>` | the language of the output where its name does not say it, as for a device; elsewhere it must agree with the name ([§2.2](#22-choosing-the-language-of-the-output---to)). |
| `--cflags=<words>` | flags for the C compiler, where the output is an executable ([§2.12](#212-building-one-executable-an-output-named-neither-c-nor-ll)). |
| `--stats` | prints a report on standard error: grammar-rule attempts (`[KSPEG Rule]`), analysis costs per declaration (`[Sema Body]`), stage costs (`[Layer]`), cache hits and misses (`[AST Cache]`), and totals (`[Overall]`). `[Short Fn]` gives what the function literals that leave out types cost. A detail table whose phase took under 5% of the compile time is replaced by one line that says so. |
| `--freestanding` | generates code for bare metal (a chip with no operating system), depending on neither an OS nor the C library, and sets the `#cfg()` flag `freestanding`. |
| `--machine=<triple>` | the machine the output is for, whose widths every size is laid out by; the default is the machine ksplc runs on ([§2.2.1](#221-naming-the-machine-the-output-is-for---machine)). |
| `--sanitize=<names>` | builds with the sanitizers named: it marks LLVM IR for them, or hands an executable's C compiler `-fsanitize=`. Refused where the output is C ([§2.2.2](#222-watching-a-program-with-a-sanitizer---sanitize)). |
| `--define=<flag>` | defines a flag for `#cfg()` conditional compilation, which keeps or drops code by flag (`ksplc --define=debug main.kspl main.c`); it can be repeated. A flag is a name alone, so `--define=debug=1` is refused. |
| `--std-dir=<DIR>` | where to look for the standard library (`import std/...`) ([§2.9.1](#291-locating-the-standard-library---std-dir)). |
| `--pkg-src-dir=<DIR>` | where to look for the **source** of a package other than `std` ([§2.9.2](#292-the-source-of-a-package-other-than-std---pkg-src-dir)). |
| `--split=<N>` | splits the generated C into N translation units to compile in parallel (the default 1 is no split) ([§2.6](#26-splitting-the-generated-c-into-several-translation-units---split)). |
| `--program` | says the output becomes a program, so an input with no `main` is refused with a diagnostic rather than left to the linker. `ksplc run` and a compile to an executable pass it to the compile they start. It cannot be combined with `--library`. |
| `--closed=<package>` | refuses, in the files of `<package>`, every way to C: `extern` in either direction, `##link`, `##compile`, the `__kspl_` built-ins, `#section`, `#naked` and `#raw_address`. Those reach the C compiler, the assembler and the linker, which the package rules do not watch. It is for code the build does not trust, such as a page's own functions; the standard library and the other packages stay open. A package no file of the compile is in is refused. |
| `--library=<FILE>` | builds a library, whose `extern` functions alone are visible outside it, and writes its interface to `<FILE>`; it can be repeated ([§2.10.1](#2101-building-a-library---library), [§2.10.2](#2102-writing-its-interfaces---libraryfile)). |
| `--emit-deps=<FILE>` | on success, writes the list of the sources read to `<FILE>` ([§2.9.3](#293-writing-out-the-list-of-sources-read---emit-deps)). |
| `--emit-libs=<FILE>` | on success, writes the C and assembly files the program names with `##compile`, then the libraries it names with `##link` as `-l<name>` words, to `<FILE>` as one line. It is a response file for the C compiler (`@<FILE>`) ([§2.10.4](#2104-writing-out-the-files-and-libraries-the-program-names---emit-libs)). |
| `--lint=<CODE>=<level>` | sets one diagnostic's level, `off`, `on` or `error`, on a compile as on `ksplc lint`; it can be repeated, and the later one wins ([§5.3](#53-enabling-disabling-or-promoting-a-diagnostic-to-an-error-lint----lint--ksplctoml)) |
| `--diagnostic-format=<text\|json>` | how the diagnostics are written to standard error: `text` (the default), for a person, or `json`, one object per line, for a program ([§2.11](#211-diagnostics-a-program-reads---diagnostic-format)). |
| `--help` | prints the usage on standard output and exits with 0. |

**An option's value follows `=` (`--std-dir=std`) or a space (`--std-dir std`).** A value that starts with `-` takes the `=` form (`--cflags=-O0`). An option has no short spelling, `--help` included. [`std/argparse`](../../std/README.md) parses them. It refuses a second subcommand where no operand is due (`ksplc clean fmt`). Where one is due, a subcommand's name is an operand: `ksplc fmt lint` formats a file named `lint`.

**Standard output holds only what was asked for, and every line about the run goes to standard error.** What is asked for is a program's own output under `ksplc run`, `info`'s answer, `fmt`'s text, `doc`'s Markdown, `explain`'s text and `--help`'s usage. Everything else is about the run:

* a refused command line: the reason, and exit code 1. The usage follows where the option is unknown or the number of operands is wrong. A subcommand left out or misspelled gets one line instead, naming the likely command (`ksplc hello.kspl` names `ksplc run hello.kspl`) and `--help`;
* a compile's diagnostics, its summary (`Finished with 1 error(s), 0 warning(s).`) and the line closing a compile that printed its diagnostics (`Compilation stopped. Fix the errors above, then run the command again.`). **Every compile that fails on a diagnostic ends with both**, a syntax error's included. The summary counts the diagnostics written above it;
* an error with no diagnostic before it (a file that cannot be read);
* `--stats`'s report, and the folder `ksplc clean` emptied.

So `ksplc run script.kspl > out.txt` leaves in `out.txt` what the script printed and nothing else. A script reading an answer (`$(ksplc info std-dir)`) never takes a refusal for it.

**A wrong argument is an error**: an unknown option (an argument beginning with `-`), or the wrong number of input files (a compile takes `<input.kspl> <output.c>`, and `ksplc lint` one).

Caution: **Quote a path that a script or a Makefile passes from a variable.** Unquoted, a path holding a space (a folder such as `OneDrive - Kanso System`) is split by the shell, and the pieces arrive as file names.

`ksplc fmt`'s own options (`--in-place`, `--style`) are in [§3.1](#31-basic-use) and [§3.2](#32-the-formatting-settings---style), `--lint`'s levels in [§5.3](#53-enabling-disabling-or-promoting-a-diagnostic-to-an-error-lint----lint--ksplctoml), and lint's own `--fail-on` in [§5.4](#54-ending-with-1-on-a-lighter-weight---fail-on).

### 2.4 Compilation stops at 50 errors

One early mistake often causes many later errors (they *cascade*), and a long list would push the first cause off the screen. When the errors reach 50, the compiler prints "Too many errors (>= 50). Further errors are suppressed." as an error (itself one of the 50) and reports no more. A compile and `ksplc lint` both do this.

**A failed compile shows none of ksplc's insides**: only the diagnostic and one line of `<category>/<variant>`.

To chase an unexpected failure while developing ksplc, set the environment variable `KSPLC_INTERNAL_TRACE` to any non-empty value. The failing path is then added as `stack backtrace:`, in the language server's analysis process (`lsp-worker`) too. **An unexpected breakdown of ksplc itself is always reported**, with the tree as the analysis left it, whatever this setting.

### 2.5 Running as a script (ksplc run)

`ksplc run` builds a KSPL file and starts it in one command, as `python script.py` does. **The build is cached.**

```sh
ksplc run [ksplc's options] <script.kspl> [the script's arguments...]
```

What it rebuilds depends on what changed:

| The situation | What runs |
| :-- | :--- |
| the input (the script and every file it imports) is unchanged | nothing is rebuilt; the cached executable starts |
| the input changed but the generated C did not (a comment edited, say) | `ksplc` alone; compiling the C and linking are skipped |
| part of the generated C changed | `ksplc`, and **the C compiler on the changed translation units alone** |

**Reuse is decided by the contents of the files read** ([§2.9.3](#293-writing-out-the-list-of-sources-read---emit-deps)), and by these:
* `ksplc`'s own identity, the `--define` flags, and what `--std-dir` and `--pkg-src-dir` resolve to;
* the C compiler's name;
* whether a copy in the current folder, or in the folder `--pkg-src-dir` names, now hides a package ([§2.9.2](#292-the-source-of-a-package-other-than-std---pkg-src-dir)).

**The generated C is split into translation units and compiled in parallel** ([§2.6](#26-splitting-the-generated-c-into-several-translation-units---split)).

**Each file a `##compile` names is compiled beside them, into an object of its own** ("11.6 Compiling the C and assembly files a file needs (`##compile`)" in [`../../docs/SPEC-programming-language.md`](../../docs/SPEC-programming-language.md)). It takes the same C compiler and flags. A `.s` file takes no C flags, since the assembler reads none. Its object's name comes from its path, its bytes and that compiler with its flags. So an edited file is compiled again, and an unchanged one is not.

* Caution: **A header the C file includes is not in the key.** After editing such a header alone, edit the `.c` file too, or run `ksplc clean`.
* **A C file that fails to compile is named**: `ksplc run: the C compiler failed on <path>`.
* **A `.src` file stops the run before any compile**, since no C compiler assembles it: `ksplc run: '<path>' needs its own assembler, and the C compiler is not one`. A compile to an executable stops the same way.

**Arguments**: `ksplc`'s own options go **before** the script name. Everything after it goes to the script uninterpreted, even an option such as `--stats`; no `--` is needed.

**A program with no file**: in place of the script's path, `-` reads the program from standard input, and `--eval=<source>` takes it from the command line.

```sh
ksplc run --eval='import std/io; fn main() { io.out().s("hi\n") }'
```

* **It is read as a file named `-` in the current folder.** A relative import resolves from there, and a diagnostic names it `-` (`-:1:22: error: …`). `sys.script_path()` returns `-`.
* **Every argument after it goes to the program.** With `--eval=`, that is every argument after ksplc's own options. Put `--` before a first one that starts with `-`, which would otherwise be read as an option of ksplc's.
* **Its cache slot is keyed by its text** and the current folder, so running the same text again starts at once.
* **A compile refuses `--eval=`**; it reads a program from standard input with `-` as its input instead (`ksplc - out.c`).

**The shebang line**: with a `#!` first line and the execute permission set, the script starts as `./script.kspl`.

```kspl
#!/usr/bin/env -S ksplc run
import std/io

fn main()
    io.out().s("hello\n")
```

**Only a `#!` on the first line** is special. It is read as a line comment, so line numbers do not shift, and `ksplc fmt` keeps it; an editor's unsaved buffer reads it the same way.

Windows's native shell does not read a shebang; call `ksplc run <script.kspl>` there. Elsewhere, starting it this way needs two things:

* **`ksplc` on the PATH**, and an `env` that takes `-S` (GNU coreutils 8.30 and later, BSD's and macOS's).
* **A standard library `ksplc` finds with no option given**, since the shebang line passes none: any of the places after `--std-dir=` in [§2.9.1](#291-locating-the-standard-library---std-dir). An unpacked release or an installation finds its own; a `ksplc` built elsewhere needs `KSPLC_STD_DIR`.

**The script's own path**: `sys.script_path()` returns the started script's path (Python's `__file__`), while index 0 of `sys.args()` is the cached executable's. In an executable not started by `ksplc run`, it returns `.none`.

**The exit code** is the script's own. A script sets it by `main`'s return value, a failure path or `sys.exit()`; how each takes effect is the table in [`docs/SPEC-programming-language.md`](../../docs/SPEC-programming-language.md) §8.2.

**On POSIX the program takes `ksplc`'s place**, in the same process. So a signal sent to `ksplc run` reaches the program, and stopping the run stops the program. On Windows the program is a process of its own, and stopping `ksplc` alone leaves it running.

**`ksplc run` takes no option that changes how it builds** ([§1](#1-introduction-ksplc-is-one-binary-holding-every-subcommand)).

**The libraries linked** follow from the OS and the C compiler's target triple (`x86_64-linux-gnu`, say), as `ksplc info link-libs` answers. The libraries the program names (`##link`) go before them, after the objects ([§2.10.4](#2104-writing-out-the-files-and-libraries-the-program-names---emit-libs)). Changing only those relinks without rebuilding any object.

**The executable's build options** are four: `-fno-strict-aliasing`, `-fno-delete-null-pointer-checks`, removing the unreferenced sections, and asking for a stack size on Windows. `ksplc info exe-flags` gives the same answer. Every compile of the generated C takes the first two, the objects `ksplc run` caches included.

**Where the cache lives**: deleting the cache folder is safe, except that a `ksplc run` building at that moment fails. Of the places below, the first that is set wins:

| Order | The cache folder |
| :-- | :-- |
| 1 | `KSPLC_CACHE_DIR` |
| 2 | `XDG_CACHE_HOME/ksplc` |
| 3 | `%LOCALAPPDATA%/ksplc/cache` (Windows) |
| 4 | `$HOME/.cache/ksplc` |

`ksplc info cache-dir` prints it. `ksplc clean` empties it, and leaves a slot that a `ksplc run` builds in at that moment.

**A cache folder another user (or group) could write is refused** on POSIX, since whoever could plant a file there could run code as you. `ksplc run` and `ksplc clean` stop and name the fix (`chmod go-w <folder>`, or `KSPLC_CACHE_DIR` set to a folder of your own). A compile says `not using the cache` once and goes on without it. A folder ksplc made itself never trips this. **The folders inside it are judged the same way**: each kind's folder (`run`, `ast`, `fmt`), each generation and each script's slot. One of these may already hold a planted file, so the fix named is to remove it, not `chmod`.

**The size**: each script has one slot (the executable, the shared header, the objects), keyed by the script's path from the root and `ksplc`'s identity. Making a new slot keeps the 64 most recently used and every slot used within the last hour, and removes the rest.

**A failed build leaves the cache as it was**: the generated C, the executable and the list of inputs are replaced only together. The C the C compiler refused is left as `prog.new.c` for inspection.

**Runs of one script at once are safe.** One run builds while the others wait, printing `ksplc run: waiting for another run of this script to finish building it` on standard error. Then they start what it built, and the programs run side by side. A run that dies releases the lock. A program still running when a newer build replaces it keeps running.

### 2.6 Splitting the generated C into several translation units (`--split`)

`--split=<N>` (N > 1) writes **one shared header plus N unit `.c` files** instead of a single `.c`. Several copies of the C compiler can then work on them at once.

```sh
ksplc --split=4 main.kspl out/prog.c
# => out/prog.h  out/prog.0.c  out/prog.1.c  out/prog.2.c  out/prog.3.c
clang -fno-strict-aliasing -c out/prog.0.c -o out/prog.0.o &   # the four can be compiled in parallel
...
clang out/prog.*.o -lm -o out/prog
```

The output path serves **only as the base for the names**, which are built from its `<stem>` (the path without its last extension). **The output path itself (`out/prog.c` above) is not written.**

| The file | The contents |
| :-- | :-- |
| `<stem>.h` | the declarations every unit `#include`s (the types, the prototypes, the `extern` declarations). **Not compiled on its own.** |
| `<stem>.0.c` … `<stem>.<N-1>.c` | the bodies. **All** N are linked. |

Caution: **Keep the shared header in the same directory as the unit `.c` files**; they `#include` it by file name, not by path.

**The guide for N is the core count**. The cap of 256 stops a mistyped order of magnitude and is not a recommendation.

Caution: **Pass `-flto=thin` to clang on every compile line and on the link line, where the program's speed counts.** Without it, no function of one unit is inlined into another: ksplc itself then takes 1.4 times as long.

**It cannot be combined with LLVM IR** (an error): the LLVM backend cannot split translation units. Nor with `--library`, whose functions the units would need to reach in each other ([§2.10.1](#2101-building-a-library---library)).

### 2.7 The cache of the parse result

ksplc **stores each file's parse result on disk and skips parsing it next time**. (*Parsing* is reading the text into a tree the compiler works on.) There is nothing to configure, and no option. A second compile of a small input then takes far less time, since it no longer parses std.

| Question | Answer |
| :-- | :-- |
| Where it lives | where `ksplc run`'s cache does ([§2.5](#25-running-as-a-script-ksplc-run)) |
| The unit | one file, so `std/io`'s entry, once made, serves other programs too |
| The key | the file's contents, the `--define` flags and `ksplc`'s identity, so rebuilding `ksplc` remakes it automatically |
| The size | the files read, per generation of `ksplc`. Each new combination of flags adds to the generation. Making a new generation keeps the 8 newest by modification time and removes the rest |
| What is not cached | an editor's unsaved buffer, since the language server analyses it after each edit. Files read from disk (`std/` and the like) are, so the language server answers faster too |

`--stats`'s `[AST Cache] N hit / M miss / K stored` line shows whether the cache is working.

### 2.8 What crosses an artifact's boundary (a map)

An *artifact* is one thing a build makes: a program or a library. The rest of this chapter covers **what crosses an artifact's boundary**: code you take from elsewhere, and code you hand to others.

| | Source (a `.kspl`) | Binary (a `.a` / `.so` / `.dll` plus its interface) |
| :-- | :-- | :-- |
| **Receiver** | `--std-dir` / `--pkg-src-dir` (telling it a place, mainly through `KSPLC_STD_DIR` / `KSPLC_PKG_SRC_DIR`) | none: a C program includes the header, a KSPL program imports the `extern` declarations |
| **Provider** | none (a folder is simply placed) | `--library=` (the library, its insides private, and its interfaces) |
| **Record** (neither side) | `--emit-deps` (the sources read → the rebuild verdict, `run`'s cache), `ksplc doc --emit-surface` (the published API → comparing versions) | `--emit-libs` (the C files and libraries the program names → the link line) |

Note: `ksplc emit-runtime` stands apart from both: it writes the runtime that LLVM IR links ([§2.10.5](#2105-writing-the-runtime-for-llvm-ir-ksplc-emit-runtime)).

### 2.9 Source crossing the boundary: its place, and what is recorded

#### 2.9.1 Locating the standard library (`--std-dir=`)

**An import beginning with `std/` (`import std/io`) is read from the one folder that holds the standard library. ksplc never searches several**, so a project's own `std/` folder cannot hide the real one with no message, or the reverse. That folder is the first of these, strongest first:

| # | Where it comes from | The use assumed |
| :-- | :-- | :-- |
| 1 | `--std-dir=<DIR>` | a temporary override from CI or a build system, for that process alone. |
| 2 | the environment variable `KSPLC_STD_DIR` | a standard library kept apart from the compiler: one being worked on, or the language server's for a project elsewhere. It is inherited by child processes. |
| 3 | the `std/` beside the `ksplc` executable | **the usual way**: an unpacked release zip, which holds `ksplc` and `std/` side by side. |
| 4 | `../lib/kspl/std` from the executable's folder | an installation: `make install` puts `<prefix>/bin/ksplc` and `<prefix>/lib/kspl/std`. |
| 5 | the default value `std` | with none of the above, the `std/` directly under the current directory. |

**The executable is its real file**, links followed (on Linux and macOS). So a `ksplc` linked onto the PATH from an unpacked folder takes that folder's `std/`. **A folder counts in 3 and 4 only where it holds `lang.kspl`**, which every standard library has. **Where the folder taken holds no `lang.kspl`**, the compile stops. It names that folder and the row it was taken from, and each row above with the path it stands for on this machine.

```sh
# installed as /usr/local/bin/ksplc, with /usr/local/lib/kspl/std beside it
ksplc src/main.kspl out/main.c        # there is no need to place a std/ in the project
ksplc info std-dir                     # => /usr/local/lib/kspl/std
```

**This setting does not go in `ksplc.toml`, and `--std-dir=` is an error with the language server.** Set `KSPLC_STD_DIR` instead. The language server the VS Code extension carries has no `std/` beside it, so for a project with no `std/` of its own it reads the variable.

#### 2.9.2 The source of a package other than `std` (`--pkg-src-dir=`)

Any other import (`import mylib/thing`) names a package by its first segment. **The package is read from the first of these places that holds a folder of its name**:

| # | The place | The use assumed |
| :-- | :-- | :-- |
| 1 | the current folder | a copy the writer put there (a vendored copy), or a project's own folder |
| 2 | `--pkg-src-dir=<DIR>`, else the environment variable `KSPLC_PKG_SRC_DIR` | packages the writer keeps in one place of their own |
| 3 | the `lib/` folder beside the standard library's folder ([§2.9.1](#291-locating-the-standard-library---std-dir)) | the libraries that come with that `std`: the repository's `lib/`, or an installation's `<prefix>/lib/kspl/lib`. The release zip carries no `lib/` |

**Where no place holds a folder of its name, the package is looked for in the current folder.** The diagnostic names the path tried there. **A folder here hides the places after it, even one with no source left in it.** A package that moved under `lib/` can leave its old folder behind, holding only files git ignores. Where a later place holds the missing file, the diagnostic's note names it. The name says `src` because the option points at a package's source, not at anything built.

```sh
export KSPLC_PKG_SRC_DIR=/home/me/kspl        # the parent of mylib/ and other packages
ksplc run main.kspl                        # one's own project can be placed anywhere
ksplc run uses_ksai.kspl                   # ksai comes from the lib/ beside the std taken
```

**The place is decided once per package, and a local copy wins.** Every file of the package is read from the place taken. So one package never comes half from one place and half from another.

**A diagnostic and the generated C's `#line` name the file where it was read.** A file of `ksai` taken from the third place is named `lib/ksai/tensor.kspl` from the repository's root, so the place taken can always be read. Its settings are the `ksplc.toml` files above that file ([§6.2](#62-the-search-and-the-range-it-applies-to)).

**Putting a copy in place also remakes `ksplc run`'s cache entry.** The file at the named place is unchanged, so ksplc also checks whether a copy in a place before it now hides it ([§2.5](#25-running-as-a-script-ksplc-run)).

**This setting does not go in `ksplc.toml` either**, since a place belongs to the environment and the way of installing. A package's name does go there. A package that names itself ([§6.4](#64-a-package-that-names-itself-package)) finds its own files in its own folder, not in any place above.

**Paths in diagnostics**: inside the standard library, a diagnostic names the file by its logical name (`std/io.kspl`), not its actual place. A file that was not found, in `std` or in a package, is named by the path ksplc actually tried to open.

#### 2.9.3 Writing out the list of sources read (`--emit-deps`)

On success, `--emit-deps=<FILE>` writes one line per source the compile read to `<FILE>`, as `<64 hex digits of sha256> <path>`. A build tool compares the list with the files on disk to decide whether to rebuild. The list holds:

* the files read from `std/` or the named place;
* every file an `embed` read (its bytes are in the output);
* every C or assembly file a `##compile` the compile kept names (its code is compiled into the program);
* every `ksplc.toml` read, since a `[package]` decides where the sources are read from ([§6.4](#64-a-package-that-names-itself-package));
* **each `ksplc.toml` looked for and not found**, with 64 `-` in place of the digest. One placed there later is read instead of the one further up ([§6.2](#62-the-search-and-the-range-it-applies-to)), so its appearing has to count as a change.

**Each digest is of the bytes the compile read**, not of the file as it stands when the list is written. A file saved during the compile then shows as changed on the next comparison. Where one file was read twice with different bytes, no list is written.

**A list that cannot be written fails the compile** with `io/write_failed`, as a libs file or an interface does ([§2.1](#21-basic-use)). A build tool would otherwise read an older list and take a changed source as unchanged.

#### 2.9.4 Writing out the published API (`--emit-surface`)

`ksplc doc --emit-surface=<FILE> <file>` writes the declarations the file publishes to `<FILE>`, **one per line**, and prints nothing. Keep the file from one version and write it again for the next. Comparing the two lines up **what was added, changed and deleted**, by name.

```sh
ksplc doc --emit-surface=tensor.surface ksai/tensor
```

**The record needs the source alone**, as the rest of `ksplc doc` does ([§7.4](#74-ksplc-doc-what-a-file-publishes-as-a-reference)): no analysis, so it does not show that the file compiles. `<file>` is a file's logical name; an entry or a folder is refused, since a record covers one whole file. A `<FILE>` that ends in `.kspl` is refused too, since the record would replace a source.

```
ksai/tensor	Tensor<|T|>.matmul	pub fn matmul(r: Self$@, rhs: Tensor<|T|>): Tensor<|T|>!Tensor_error	the matrix product, in a newly allocated tensor
```

The columns are separated by tabs, and the lines are sorted by key:

| Column | What it holds | Example above |
| :-- | :-- | :-- |
| 1. the file | the file's logical name, as an `import` writes it | `ksai/tensor` |
| 2. the key | the declaration's identity | `Tensor<\|T\|>.matmul` |
| 3. the spelling | the source, with its whitespace folded | `pub fn matmul(...)...` |
| 4. the documentation | what its `//<` says; left off where there is none | `the matrix product, in a newly allocated tensor` |

* **The key is a declaration's identity**: `<the enclosing type>.<the name>`, or the name alone where nothing encloses it. An `impl`'s enclosing type is its target type as spelled (a `Box<|T|>` and a `Box<|I32|>` are different APIs), and a conformance to a trait is `<the target>:<the trait>`.
* **The attributes are part of the key**: `#cfg` is the only way to write one name twice.
* **A member the compiler adds to an enum is a row too** (`variant_name()` and the others, [§7.4](#74-ksplc-doc-what-a-file-publishes-as-a-reference)). A payload added to a variant takes `variants()` away, and the record shows it.
* **A `pub extern` declaration is a row like any other.** An item of a `#cfg` group carries the group's attributes in its key too, as a method's carries its `impl`'s.
* **The spelling is the source with its whitespace folded**: each run of whitespace becomes one, and line comments are dropped. **The inside of a string is not folded** (a default argument's literal is part of the spelling).
* **The documentation holds the declaration's `//<` run**, its summary and the detail below it, joined by spaces. A parameter's `//<`, and the one on the return's line, each get a row of their own.
  * Note: **`SURFACE.txt` leaves this column out.** It also leaves out the rows of the parts and of the file (below), which serve a reference, not the matching of versions. A package's record keeps the first three columns, so rewording a `//<` changes no record. `make test-surface` still reads the column, to refuse a `pub` declaration that has none. A reader that shows the text uses it as well, such as ksmd's help for a formula's functions.

**A file's own description is a row too**, keyed by the mark alone (`~`). It is the `//<` run before the file's first line of code, with nothing but blank lines above it. It stands above the imports, since an `import` is code. A file that says nothing gets no row.

**A parameter and the return are keyed as parts of their declaration**: `<the key>~<its place>.<its name>` and `<the key>~~`. No name contains `~`, so a key holding one is always a part. The place is padded so that parameters sort in the order the signature writes them. A part that says nothing gets no row. **A part does not always sort right after its declaration**: `~` sorts after `_`, so `sub`'s parts land after `sub_from`. `ksplc doc` shows these rows ([§7.4](#74-ksplc-doc-what-a-file-publishes-as-a-reference)).

**The scope decides which declarations are written** (`--surface-scope`, [§7.4](#74-ksplc-doc-what-a-file-publishes-as-a-reference)). The record that versions are matched by is made at `pub`; `all` serves an application, whose files reach one another with visibility unset. Any other name is refused.

**Only `pub` declarations come out**: unset visibility (inside the package alone) and `priv` are not API. A `trait`'s required methods come out even when `priv`, since a conforming type has to provide them. Of a `struct`'s fields only the `pub` ones come out. Of an `enum`, every variant comes out with its tag value, since a `switch` can take them apart. **The record holds every `#cfg` branch, not only the one this build keeps** (`sqrt` in `std/math.kspl` is two lines).

Note: How a package's records are joined into its `SURFACE.txt`, and the gate that holds it, are "The record of a published API" in [`docs/SPEC-gates.md`](../../docs/SPEC-gates.md).

### 2.10 Binaries crossing the boundary: a library behind its C interface

**You can hand someone a library built from KSPL without its source, as C libraries are handed over.** You hand over its object or shared library, plus its interface. Its callers reach it through its `extern` functions alone. KSPL's own types (a slice, a `Result`, a trait value, a generic, a method) do not cross a binary, and travel as source ([§2.9](#29-source-crossing-the-boundary-its-place-and-what-is-recorded)).

#### 2.10.1 Building a library (`--library`)

With `--library=`, **only the `extern` functions have external linkage** in the generated C: only they are visible to other files at link time. Every other definition is `static` (visible only inside its own file). That holds for the program's own, std's and the runtime's, data as well as functions. So any number of libraries built from KSPL link into one program, statically or as shared libraries, and none can see another's runtime or std.

| Under `--library=` | What happens | The reason |
| :-- | :-- | :-- |
| a `main` in the input | refused (a compile error) | the program that links the library has its own; the library is entered through its `extern` functions |
| an `extern` variable or `const` | refused (a compile error) | a DLL's data needs a mark on the caller's side that no one header can choose for every build; publish a function returning it |
| no `extern` function at all | refused (a compile error) | the library would hold nothing a caller can reach |
| `--split` | refused | the units reach each other's functions, which a library makes `static` |
| LLVM IR (`.ll`) | refused | the IR links its runtime from another file ([§2.10.5](#2105-writing-the-runtime-for-llvm-ir-ksplc-emit-runtime)), which cannot be one library's own |
| `--freestanding` | builds a part for a firmware; a few names stay visible ([below](#a-part-of-a-firmware---library-with---freestanding)) | the image supplies some of them, and the C compiler calls others by name |
| `ksplc run` | not accepted | it builds a program |

**A library runs none of the start-up a KSPL program's `main` makes**, since each step sets up the whole process:

| The step in a KSPL program | In a library |
| :-- | :-- |
| ignoring SIGPIPE, and ending quietly when standard output loses its reader | left to the program: a write to a pipe that finds no reader is a failed write, unless the program's own handling ends it. A write to a socket whose peer has gone is a failed write either way |
| a crash (a bad memory access, a stack run out) naming what happened in one line on standard error | left to the program: the fault ends it as the program's own handling says, with no line from the library |
| storing `argc` / `argv` (as UTF-8 on Windows) | `sys.args()` is empty |
| the Windows console's code page and attaching to a parent console | left to the program |
| binary mode on Windows's standard output | left to the program, so `\n` lands as the program's own output does |

The rest behaves as in a program:
* allocation;
* formatting numbers, which reads no C locale;
* writing to standard output: the C runtime's `stdout`, the program's own where both link one C runtime;
* a panic: standard output flushed, the message on standard error, then `abort`. The library has a `panic_hook` of its own, called before the `abort`. The program can hand it a function that saves its work.

**On Windows an `extern` function is marked `__declspec(dllexport)`** in a library, which every toolchain needs to export it from a DLL. Linked statically, the functions are exported from the program's executable too.

##### A part of a firmware (`--library` with `--freestanding`)

**Together with `--freestanding`, `--library=` writes a part for an existing firmware**: the C to compile into it, and the header that calls the part. A C or C++ project can so take in KSPL one function at a time:

```sh
ksplc --freestanding --machine=xtensa-esp32s3-elf --library=motor.h motor.kspl motor.c
xtensa-esp32s3-elf-gcc -std=c99 -ffreestanding -fno-strict-aliasing -c motor.c
```

Where clang builds the firmware, its build must hold `-fno-strict-aliasing` for each part ([§2.1](#21-basic-use)). gcc builds a part right without it.

**Any number of parts link into one image**, each with a runtime of its own. Only these names stay visible beside the `extern` functions:

| The name | Who defines it |
| :-- | :-- |
| `kspl_get_sp`, `kspl_panic_stack_words` | each part, as *weak*: the linker keeps one copy, and prefers the port's own. The port defines each once for every part |
| `__aeabi_memcpy`, `__aeabi_memmove`, `__aeabi_memset`, `__aeabi_memclr` and their `4` and `8` forms, on Arm only | each part, as weak. clang calls them by name from any object |
| `memcpy`, `memmove`, `memset` | the image's C library; a part only calls them |
| the atomics, on a core without them ([§2.2.3](#223-bare-metal-c-for-a-compiler-without-gnu-c)) | the port; a part only calls them |

gcc also calls C's `strlen` for `str.from_cstr`, and for a loop of your own that looks for a zero byte.

**An image without a C library defines the memory functions itself**, in C or in a part. Caution: **Write each byte there through a `volatile` pointer**, in KSPL with `__kspl_write_volatile`. Otherwise gcc can turn the function's loop into a call of the function itself, which then never returns.

**Each part starts with nothing set up, and shares no state with another**:

* Caution: **Set `panic_hook` in every part that can panic**, for example in an `extern` function that takes the function to call. A part without a hook stops in an endless loop, with the motors still turning.
* **A part that allocates calls `mem.init_freestanding_heap()` itself**, on a buffer of its own.
* **Each part keeps its own panic record.** `take_panic_record()` reads the record of the part that calls it.
* Caution: **Give the section `.noinit.panic` a place in RAM.** A panic writes its record there before it calls `panic_hook`. Where the linker puts the section in the flash, that write is a fault, and the hook never runs. A linker script that takes `.noinit.*`, as ESP-IDF's does, needs nothing more.

Without GNU C nothing is weak. Two parts then need `KSPL_PORT_GET_SP` and `KSPL_PORT_PANIC_STACK_WORDS` defined, and the port's own functions. Such a compiler also warns of each function and variable of the runtime that a part leaves unused.

#### 2.10.2 Writing its interfaces (`--library=<FILE>`)

`--library=<FILE>` writes, on success, the library's interface to `<FILE>`: the file a caller needs in order to call the library. **The extension picks the form**, and any other is refused. **Repeat the option for the second form**: one compilation writes every interface it names, and a path named twice is refused. A library is always built with an interface.

| `<FILE>` | The form | Read by |
| :-- | :-- | :-- |
| `.h` | a C header: an include guard, `<stdbool.h>` / `<stddef.h>` / `<stdint.h>`, each `//<` summary as a `/** */` comment, and `extern "C"` for C++ | a C program (`#include`) |
| `.kspl` | a KSPL file: the types, the library's own libraries as one `##link`, then an `extern` declaration per function | a KSPL program (`import`); its `--emit-libs` then names the libraries the library needs ([§2.10.4](#2104-writing-out-the-files-and-libraries-the-program-names---emit-libs)) |

**What it holds**: every `extern` function, in source order, and the types their signatures name. Each kind of type is written as C can take it:

| The type in KSPL | How the interface writes it |
| :-- | :-- |
| a `struct` passed by value | **with its fields**, under its own name; C needs its layout |
| a `struct` reached only through a pointer | **as a handle** (C's incomplete `struct`, KSPL's `extern struct`), unless every field is `pub` and can cross to C. An `extern struct` always is one: C's own header holds its fields |
| an `enum` with no payload | **its base type** (`int32_t` where none is written), with one constant per variant, `<Enum>_<variant>`. A C enumerator is an `int`, so an enum with a tag past `I32` names its constants as macros of its own type instead |
| a pointer to a type C cannot name (a slice, a generic's instance) | `void *` |

**A parameter or a field named with a word that C or C++ reserves gets `_kw` in the header** (`new_kw`).

Caution: **Pass an enum only one of its constants.** Take a number from a wire or a register as an integer, and turn it into the enum with `E.from_tag(n)`.

**One C file can include the headers of two libraries that name one type.** Each type stands in a guard of its own, whose name holds a hash of its text. So two unlike structs of one name still stop the C compiler. **Two unlike handles do not**: a header holds a handle's name alone. Two unlike 64-bit enums draw only a warning.

**Refused, naming the function**:
* a generic's instance passed by value (C99 cannot state its name);
* two declarations of one C name (C names a function, a type and a constant in one space). A type that cannot cross to C at all never reaches it: the signature check refuses it ("Types that cannot cross the C boundary" in [`../../docs/SPEC-programming-language.md`](../../docs/SPEC-programming-language.md)).

**A C header does not name the libraries the library needs**: C has no portable way to. The vendor ships that line, as `--emit-libs` writes it.

**A C file the library's source names with `##compile` is compiled into the library.** It stands in the library's `--emit-libs` file, before the libraries, and the vendor's build compiles it with the library's C. Neither interface names it, since a caller links the library as a whole.

#### 2.10.3 Shipping a library and using it

Here a vendor, `greet`, ships a library built from KSPL, and a C program and a KSPL program use it. One compilation writes the library's C and both interfaces. The first block is the vendor's source, which is not shipped.

```kspl
// greet.kspl (the vendor's; not shipped)
import std/str { Str }
pub struct Greet_point
    pub x: I32
    pub y: I32
pub extern fn greet_hello(times: I32): I32 //< the length of the text `hello <i>` for each i below times
    defer $b: = Str()
    for i in Range(Sz::times)
        b.s("hello \{i\}\n")
    return I32::b.slice().len
```

```sh
# the vendor: the library and its two interfaces, from one source
ksplc --library=greet.h --library=greet_api.kspl greet.kspl greet.c
clang -std=c99 -fno-strict-aliasing -c greet.c -o greet.o && ar rcs libgreet.a greet.o
clang -std=c99 -fno-strict-aliasing greet.c -fPIC -shared -o libgreet.so $(ksplc info link-libs)

# a C customer: the header and the library
clang -std=c99 main.c -L. -lgreet $(ksplc info link-libs) -o main

# a KSPL customer: the interface file and the library, without greet.kspl
ksplc --emit-libs=app.libs app.kspl app.c
clang -std=c99 -fno-strict-aliasing app.c -L. -lgreet @app.libs $(ksplc info link-libs) -o app
```

The KSPL customer imports the interface file as if it were the library's source:

```kspl
// app.kspl (the KSPL customer; greet_api.kspl is beside it)
import greet_api
import std/io
fn main()
    io.out().s("\{greet_api.greet_hello(3)\}\n")
```

* **A running program can load the shared library too**, with no C between: `dlopen` or `LoadLibrary` finds each `pub extern fn` by its name, and so does Python's `ctypes`.
* **The libraries `ksplc info link-libs` answers go on every link line** that holds a library built from KSPL: its runtime needs them. A shared library takes them when it is linked.
* **On Windows a DLL comes with its import library, and holds the compiler's helpers itself**: `-shared -static-libgcc -o greet.dll -Wl,--out-implib,libgreet.dll.a`, and the program finds `greet.dll` beside it. Without `-static-libgcc` a DLL links MinGW's `libgcc_s_seh-1.dll` (the runtime's thread-local data calls into it), which a customer's machine without MinGW cannot load. An executable takes these helpers in by default.

#### 2.10.4 Writing out the files and libraries the program names (`--emit-libs`)

A program names the C libraries it needs with `##link` ("11.5 Naming the libraries a file needs (`##link`)" in [`../../docs/SPEC-programming-language.md`](../../docs/SPEC-programming-language.md)). It names the C and assembly files it needs compiled with `##compile` (11.6 in the same document). On success, `--emit-libs=<FILE>` writes both to `<FILE>` as **one line of words**: each file's path, then one `-l<name>` per library, the shape `ksplc info link-libs` answers in. Where the program names nothing, the line is empty.

```sh
ksplc --define=blas --emit-libs=prog.libs main.kspl prog.c
clang -fno-strict-aliasing prog.c @prog.libs $(ksplc info link-libs) -o prog
```

* **Hand the file to the C compiler as a response file (`@prog.libs`)**. The compiler reads its words as if typed on its command line, with no shell between. So the same line works in a Makefile, PowerShell and a VS Code task. A shell reads it as words too (`$(cat prog.libs)`), except a quoted path.
* **The files come first, so the same step compiles them with the same flags.** gcc and clang assemble a `.s` or `.S` file in that step too. A `.src` file is for CC-RX's assembler (`asrx`), so a build for the RX passes that file to `asrx` instead. Each path is the one the compile read the file from, relative to the folder the compile ran in. `/` separates its folders. A path holding a space or a quote is written in `"…"`, with `\"` and `\\` inside, as clang and gcc read a response file. A path opening with `-` takes `./`.
* **The program's libraries go before `info link-libs`'s**: a library the program names can itself need `-lm`, and GNU ld resolves only from the left.
* **The libraries every program needs are not in the file**: they follow the C compiler's target, which the compile never asks about; `ksplc info link-libs` answers them.
* **The order**: a file's C files and libraries before those of the files it imports, and within a file as written. One named twice is written once. A library stands before every one that a kept `##link` names after it, whichever file is read first. Two that name each other have no such order. A `##compile` or a `##link` in a group `#cfg` dropped names nothing.
* **LLVM IR takes the same file** (`--to=llvm`): the C files are compiled beside the IR and its runtime ([§2.10.5](#2105-writing-the-runtime-for-llvm-ir-ksplc-emit-runtime)).
* **A failed compile writes no file, and a file that cannot be written fails the compile.** A build reading a stale or missing one would link the wrong libraries.
* `ksplc run` does the same internally ([§2.5](#25-running-as-a-script-ksplc-run)).

#### 2.10.5 Writing the runtime for LLVM IR (ksplc emit-runtime)

```sh
ksplc emit-runtime [--freestanding] <output.c>
```

It writes the C runtime's source to `<output.c>` as one translation unit and exits. LLVM IR holds no runtime, and is linked beside this file ([§2.2](#22-choosing-the-language-of-the-output---to)). **It analyses no source**, so it takes no `.kspl`. A source named by mistake is refused, and stays as it was.

**`--freestanding` changes the contents**, so emit it with the same setting as the IR it is linked with. No IR is written under `--freestanding` yet ([§2.2](#22-choosing-the-language-of-the-output---to)).

**Emit it with the `ksplc` that wrote the IR.** The runtime defines a symbol named after its whole source, and the IR's `main` calls it. So a runtime of another version stops the link with `undefined symbol`.

### 2.11 Diagnostics a program reads (`--diagnostic-format`)

`--diagnostic-format=json` makes the compiler's messages easy for another program (an editor, a script, an AI agent) to read. A compile and `ksplc lint` then write **each diagnostic as one JSON object on one line of standard error**, in the order they are found. Once the compile reaches its verdict, they write **a closing object as the last line**, in place of the text form's summary and closing line. The exit code is as in the text form.

```sh
$ ksplc lint --diagnostic-format=json main.kspl
{"severity":"warning","code":"W0207","kind":null,"message":"Nothing reads local variable or parameter 'v'. Prefix with '_' to ignore.","file":"main.kspl","line":5,"column":3,"end_column":4}
{"result":"succeeded","errors":0,"warnings":1,"informations":0,"hints":0}
```

A diagnostic's keys:

| Key | What it holds |
| :-- | :-- |
| `severity` | `error`, `warning`, `information` or `hint` ([§5.2](#52-the-diagnostics-four-weights)) |
| `code` | the diagnostic's code (`W0207`), which `ksplc explain` expands; `null` for an error, which has none |
| `kind` | `"syntax"` for a syntax error: the text could not be read, so nothing after it was analysed and the run reports nothing else. `null` for every other diagnostic. A syntax error is an error and has no code, so this key is what tells it apart |
| `message` | the text the text form prints after the severity, **without the `[CODE]` in front**; it can run over several lines |
| `file` | the file as the text form names it; `null` for an error placed in no file |
| `line` | the line, counted from 1; `null` where no place is known |
| `column`, `end_column` | where the underline starts and where it stops (not included), counted in characters from 1 on that line. This is **the place the text form's carets mark**, at least one character wide. `null` where only a line is known (a mistake in `ksplc.toml`) or none |

The closing object's keys:

| Key | What it holds |
| :-- | :-- |
| `result` | `failed` where the compile or the lint failed (exit code 1), `succeeded` otherwise |
| `errors`, `warnings`, `informations`, `hints` | how many diagnostic objects of each severity came before it |

* **The closing object is told apart by its `result`**, a key no diagnostic has. It comes once, last, even for a clean compile.
* **A run that stops before its verdict writes no closing object.** Its reason is a line of text: a refused command line, an input or output that cannot be read or written, a breakdown of `ksplc` itself.
* **`--stats` is refused beside it**: its report is text on standard error.

### 2.12 Building one executable (an output named neither `.c` nor `.ll`)

```sh
ksplc [--cflags="<words>"] [--sanitize=<names>] [--define=...] <input.kspl> <output>
```

It does in one step what `ksplc <input> <output.c>`, `--emit-libs`, `info exe-flags` and `info link-libs` do in four. **There is no cache**: the caller (a Makefile, say) decides when to build, and `ksplc run` is the command that caches ([§2.5](#25-running-as-a-script-ksplc-run)).

| Where it comes from, in the order the C compiler sees it | What goes |
| :-- | :-- |
| ksplc: the C it writes is C99, and a program is built as it ships, `-g` included, without which no crash is located | `-std=c99 -O2 -g` |
| the caller's `--sanitize` ([§2.2.2](#222-watching-a-program-with-a-sanitizer---sanitize)), the one way to ask: `--cflags` does not take `-fsanitize=` | `-fsanitize=<names>` |
| the caller, split at spaces; **after ksplc's, so the last one wins** (`--cflags=-O0`) | the words of `--cflags` |
| the C just written | `<output>.ksplc.c` |
| `##compile` ([§2.10.4](#2104-writing-out-the-files-and-libraries-the-program-names---emit-libs)) | the C files the program names, compiled in the same step |
| `##link` ([§2.10.4](#2104-writing-out-the-files-and-libraries-the-program-names---emit-libs)), then `info link-libs` | the libraries the program names, then the common ones |
| `info exe-flags` | the executable's build options |

**It takes `--cflags`, `--sanitize`, `--define`, `--std-dir` and `--pkg-src-dir` alone.** The executable is built as one translation unit, with `main` required, for the machine that the C compiler builds for ([§2.2.1](#221-naming-the-machine-the-output-is-for---machine)). So every other option of a compile would change nothing, and is refused. They are `--emit-deps`, `--emit-libs`, `--machine`, `--split`, `--lint`, `--diagnostic-format`, `--stats`, `--freestanding`, `--program`, `--library` and `--closed`. **`--cflags` is refused where the output is C or LLVM IR**, which no C compiler of ksplc's reads. **Standard input (`-`) is refused as the input**: the C is written beside the executable, under its name.

**No subcommand builds an executable.** `ksplc build a.kspl a`, the form of earlier versions, answers in one line with the form above and exits with 1.

**The C compiler is `CC`'s, or `clang`** where `CC` is not set or empty, as `ksplc run`'s is. An output ending in `.c` or `.libs` would be overwritten by its own C, and is refused. The output's folder is made where it is missing.

**The C and the libraries stay beside the executable** (`out/x.c` and `out/x.libs` for `out/x.exe`). **They never replace a C file that ksplc did not write.** Where another file stands under either name, both files stay as they are, and the build keeps no C. ksplc's own C opens with this line: ``// The C of a KSPL source, written by `ksplc`.``

**A build works under names of its own** (`out/x.exe.ksplc.c`), and its files take their last names once the program is built. So a failed build leaves the older program, and `out/app.demo` and `out/app.full` can be built at once. Two builds of one output take turns, by a lock in the cache folder. The C that the C compiler refused stays under the build's own name, which the message gives.

**The exit code** is 0, or the failing step's own: ksplc's on an error in the program, the C compiler's on a failed compile. A refused command line, a refused output name included, exits with 1 ([§2.3](#23-the-other-compiler-options)).

---

## 3. The formatter (ksplc fmt)

`ksplc fmt` rewrites your source into the one agreed layout. **It parses the source fully and writes the tree back, rather than editing characters**, so formatting cannot change the meaning.

### 3.1 Basic use

```sh
# put the formatting result out to standard output
ksplc fmt src/main.kspl

# format the file in place
ksplc fmt --in-place src/main.kspl src/utils.kspl

# write nothing, and name each file that is not laid out
ksplc fmt --check src/main.kspl src/utils.kspl
```

**`--check` is for a hook or a build server.** Standard output holds the name of each file that `--in-place` would change, one to a line, and nothing else. The exit code is 1 where there is one, and 0 where every file is laid out. It does not go with `--in-place`.

**`-` in place of the files formats standard input** (`ksplc fmt - < main.kspl`), for an editor or a pipe holding text that is not saved. It takes no other file and no `--in-place`. `ksplc lint -` likewise analyses standard input. A diagnostic names the text `-`.

**In-place formatting writes a temporary file before replacing the source**, keeping its permission bits, so a failed write leaves the original intact. Symbolic links are refused; format the target directly. Replacement changes only the named file, not other hard links to its old content.

**Standard output holds the formatted text alone. Every line about the run goes to standard error**: a file's diagnostics, the list of the files that failed and the closing `fmt/failed: …` line. The exit code says whether every file was formatted; with `--check`, whether every file was laid out already.

**A comment line past the column limit is cut at its last space that fits.** The words cut off go to the start of the paragraph's next line, or onto a line of their own. A line within the limit is not touched. These lines are never cut, and never joined by carried words:
* a trailing comment, a `///` or `//!` line;
* an aligned sub-line (two spaces after the mark), a table row (`|`), a divider (`---`, `===`);
* a marker (`EXPECT:`), a list item (`- `, `* `, `1. `);
* a line whose first word alone crosses the limit;
* the first line of a `//<` summary.

A summary is its run's first line, so it runs past the width instead of being cut. An empty `//<` right below a summary is removed. An empty `//<` further down, between two paragraphs of the detail, stays. A line opening with `Caution:` or `Note:` takes no carried words. Widths are display columns.

**`fmt` never meets a bare block**: a `{ … }` standing as a statement does not parse. A labelled block (`while_locked: { … }`) keeps its label, and an empty `{}` is written as it stands.

### 3.2 The formatting settings (`--style`)

`--style` changes the two layout choices that are open: the indent width and the line width. Everything else in this section is fixed and has no switch. So a block that holds a statement is always written across lines; only an empty block stays on one line, as `{}`.

`--style="..."` takes comma-separated settings (`ksplc fmt --in-place --style="IndentWidth: 2, ColumnLimit: 120" main.kspl`).

| The option's name | The default | Description |
| :-- | :-- | :-- |
| **`IndentWidth`** | `4` | the number of spaces per indentation level. |
| **`ColumnLimit`** | `100` | the maximum width of a line, in display columns (a CJK character or `✅` takes two). An argument list, a method chain and the like that exceed it are broken at a safe position. |

**A key not in the table is an error**, so a typo such as `IndentWith` cannot succeed while the default stays in effect unnoticed. **A value the key does not take is an error too.** `IndentWidth` and `ColumnLimit` take a whole number of 1 or more, written in digits alone. So `IndentWidth: two` and `ColumnLimit: 0` are refused. **A key given twice is an error as well**, as a second `--style` is: `IndentWidth: 2, IndentWidth: 8` would otherwise format with 8 and report success. No setting switches the trailing comma: the formatter follows the source.

**A comment inside braces stays inside the block, at its level**, a comment right before the `}` included. A block holding a comment is never folded onto one line.

**A `//<` continuing a run is indented one step in from the line that opened the run**. (`//<` is KSPL's mark for documentation: it describes the thing on its own line.) Where that line ends in a `{`, that step is the contents' own level.

**A file keeps its line terminator** (`\n` on Unix, `\r\n` on Windows). The formatter works on lines ending `\n`; `to_lf` in `../../ksplc/parse/source_fix.kspl` does that on the way in, for the compiler and the formatter alike. It writes `\r\n` back where the file used it, as it does the BOM. A file with mixed terminators comes back with the one its first line used.

**A blank line separating nothing is dropped**: at a block's head (after the `{`), at a block's tail (before the `}`) and at the file's tail. A run of blank lines is folded into one.

* **A blank line *after* a `}` stays.**
* **A file ends with exactly one newline**, added where missing and folded where doubled.

**A description too long for its line moves below its mark, one step in.** `name //< a long description` becomes `name //<` with the description on the next line, whole even where it is still too long there (it is the summary, which is never cut). Three shapes stay as they are:

* **One that fits stays on its line**; the width alone decides.
* **One already below its mark is left alone**, so one pass of formatting reaches the final shape.
* **A mark after a return type, on the line where a wrapped head closes, is not touched.** It speaks for the return, and left bare it would read as the declaration's own run.

**A string literal too long for its line is continued on the next** with a `\` at the line's end. The `\` stands for no byte, so the text is the same however it is broken ("Escape sequences" in [`../../docs/SPEC-programming-language.md`](../../docs/SPEC-programming-language.md)). The literal is joined before it is broken, so formatting twice moves nothing. The continuation stands one step in from the line that opened it, as a `//<` run does; the mark swallows the indent. Widths are display columns, as `ColumnLimit`'s are. Four rules place the break:

| Where the break goes | Why |
| :-- | :-- |
| **after a space**, the one the writer typed | nothing is added or removed |
| **never inside a run of spaces**; it goes after the run's last space | the mark would swallow the rest of the run, and the literal would come back a space short |
| **never inside a `\{ … \}`** | its spaces belong to an expression the compiler reads as code, where a mark is no continuation |
| a word longer than the line **goes out whole**, up to the first space after it. Only that line stands over the width | there is no space to break at inside the word |

**A line breaks only where the indentation notation joins it back.** That is inside a bracket, after a mark or word that continues a line, or before one that continues the line above. The cases are "2.5 Blocks and statement ends" in [`../../docs/SPEC-programming-language.md`](../../docs/SPEC-programming-language.md). Elsewhere the line runs past the width. Broken after `fn` or `switch`, the next line would read as a statement of its own.

**A line is never broken after a `catch`** either, although the word continues a line. After `catch` or `catch <name>`, only the next line's column tells a handler from a continued line, so the handler would be read as the block's first statement.

**Each arm of a `switch` starts a line at the `switch`'s column**, an empty one (`case .a {}`) included. The first goes below the `switch`, each later one after the arm before it. **A closure's body inside a call's brackets is laid out alike**: one statement a line, each arm starting a line. A body of one statement stays on the closure's line ([§3.2](#32-the-formatting-settings---style)), written without its `;`, unless the statement holds a block or a comment.

**The `import`s are sorted by name**, with no `--style` switch:

* **Only the `import`s at the file's head** are sorted, up to the first other declaration. A directive above them (`##lint(…)`) stays above them. A `#cfg` group is another declaration, and the `import`s inside it stay as written.
* **A blank line separates groups**, and nothing moves across one; a comment at a group's head stays, as its heading.
* Each `import` moves **with the comments and attributes (`#cfg` and so on) directly above it and the comment ending its line**.
* Two lines importing the same path (an `as` and a `{ }` written together) stay adjacent in their written order (the sort is stable).
* **A path is written bare**: one written in quotes, as before this rule, is written without them.
* **A folder's imports in a group join one statement** (`import std/{fs, io}`), its files in name order. A file keeps its `as` and the comment ending its line, inside the group. An import with a `{ }`, an attribute or a comment line above it keeps its line. One with a comment line above it never comes first in its group: the comment would then read as the group's heading.
  * **A group that fits within the column limit, and holds no comment, is one line.** Else each file takes a line of its own, four columns in, with a `,` after it and its comment after that. The source's trailing `,` decides nothing.
  * An import of a file beside this one (`import ctx`) names no folder, so it keeps its line.
  * The group sorts by its first file.
* **A `{ }` of names fills its lines**: as many names as fit, the next line four columns in. One holding a comment stays as written.
* **A file's heading does not move**: sorting starts at the first `import`, so nothing before it (the shebang, the heading's comments) is touched.

### 3.3 Skipping what is already formatted

**`ksplc fmt` records each file that formatting leaves unchanged, and the next `ksplc fmt` of the same bytes skips it.**

* **The record's key** is the file's bytes, every `--style` setting and `ksplc`'s identity, so rebuilding `ksplc` or changing the style formats everything again.
* **Only a text that came out unchanged is recorded.** A file that changed is formatted again next time.
* **It lives** where `ksplc run`'s cache does ([§2.5](#25-running-as-a-script-ksplc-run)), as one empty file per text, named by the key, under `fmt/`. Each rebuilt `ksplc` starts a generation of its own, and the 8 newest are kept. `ksplc clean` removes it ([§7.2](#72-ksplc-clean-removing-what-was-built)); where no cache folder can be used, every file is formatted.
* **`--stats` prints `[Fmt Cache] N hit / M miss / K stored`** on standard error.

---

## 4. The language server (ksplc lsp)

`ksplc lsp` gives your editor types on hover, jumps to definitions and red underlines for errors. It speaks the Language Server Protocol (LSP), a standard way for an editor and a language tool to talk. **A person does not start it**; the editor's extension does.

**The analysis runs in a separate process** (`lsp-worker`), watched by the front one. The front one restarts it after a crash or a hang, and restores the documents that were open. So a crash in the analysis does not take the editor's connection down. What the editor sees after such a recovery:

* **The request in flight answers nothing** (`null`).
* **The next answer waits for its own document only**, however many are open: that one is analysed again first.
* **The other documents' diagnostics stay on screen**, and are replaced one document at a time as each is analysed again, while the editor sends nothing.
* **A document whose analysis brings the analysis process down again is set aside.** It answers nothing until it is edited, and the server's log (its standard error) names it.

**An analysis process that sends nothing for 10 s counts as hung.** Its log line then says how much it sent, and for how long, before it fell silent. The environment variable `KSPLC_LSP_SILENCE_MS` sets another limit, in whole milliseconds from 1 to 600,000. It is meant for a test that runs the server in a slow build, such as one under a sanitizer; an editor sets none.

**Quick edits are analysed as one.** Where the editor sends a change while an earlier one is still waiting, only the newest text of that document is analysed. A request sent between two changes is answered against the text the editor had when it asked. The diagnostics end matching the final text.

**An edit to one open document refreshes the diagnostics of the others** too, one document at a time, while the editor sends nothing. An edit can break or mend a file that imports the edited one. **So do a close, a change on disk, and an open with unsaved text**, as an editor sends when it restores its last session. A closed document is read from the disk again, which may differ from the text discarded. A file changed on disk (a checkout, `make fmt`) is told by the editor's watcher (`workspace/didChangeWatchedFiles`). A `ksplc.toml` that appears or changes takes effect the same way ([§6](#6-the-project-settings-file-ksplctoml)). **A closed document's diagnostics are cleared.**

**A refused line of a `ksplc.toml` is shown on the first line of each open file that it applies to**, with its own place (`ksplc.toml:4: …`). It is the only diagnostic then, as in a compile. Hover, the outline and the other answers go on.

**A message whose header holds no valid `Content-Length` ends the server** with exit code 1, and its log says why. Past such a header, where the next message starts is not known.

```mermaid
flowchart LR
    ED["the editor<br/>(VS Code)"] <-->|"LSP messages"| FRONT["ksplc lsp<br/>the supervisor"]
    FRONT <--> W["lsp-worker<br/>the analysis"]
    FRONT -.->|"after a crash: restart it,<br/>hand the documents back"| W
```

### 4.1 The features supported

* **Hover**: on a variable or a function, it shows the inferred type, the function's signature and a struct's fields. Below them it shows the declaration's own description: the `//<` on its line and the run below it.
  * **A name the description points at links to its declaration** (`` `Map.set` `` opens `std/map.kspl` at that line), resolved as [W0211] resolves it. The completion list's descriptions carry the same links. A link is an absolute `file://` URI with the line after `#L`.
  * **On a literal it shows the literal's type**, the one it takes where it stands: `4` in `size: Sz = 4` shows `Sz`, `'a'` shows `U8`, `null` the pointer or `Option` it fills in. Where the compiler gives that literal no type (an array's length, an enum's tag value) the hover is empty.
  * **On a constant it shows what the constant stands for**, each on a line of its own below the head. The first line is the right-hand side as written; the second is the value it comes to:
    ```text
    const STEP_US: I64
    = 50 * time.US_PER_MS
    = 50000 (0xC350)
    ```
    * The right-hand side is cut to its first line, ending in `…`. A compound literal shows only its head (`::{ … }`).
    * The value follows every constant the right-hand side names, in this file or another. An integer from 10 up also shows in hex, a negative one with its sign: `-50000 (-0xC350)`. A float shows as an interpolation writes it, and a `Bool` or an enum value by its name.
    * A string or an array has no value line. Nor has a value that reads as the right-hand side does (`= 4`).
  * **Where a name is bound it shows what a use of it shows**: `words: std.list.List<|U8[]|>` on `$words: = List<|U8[]|>(arena)` as on a later `words`. The same holds for a parameter, a `for`'s item, `if v: = opt`, `catch e` and a pattern's payload.
  * **On a mark it answers nothing.** A bracket, a comma, an operator, `::`, `<|` and `|>`, and a keyword such as `priv` or `fn` name no declaration. A position at a name's end still answers that name: with the caret on the `(` of `free()`, it shows `free`.
* **Completion**: while you type a name, it lists the names that can stand there.
  * **After a value and a `.`** (`cup.`) it lists the fields and methods of the value's type. A read-only value (`r: Self@`, a `for`'s item) gets the same list. **It holds what compiles there**: only `is_err` after a result (`p: = load()`), only `len` after an array, and after a trait value the methods with no default body. A value whose type is a type parameter (`item: T@`) gets the methods of the parameter's bound. **After an import's alias or a type name** (`io.`, `Cup.`, `List.`) it lists what can be called from outside. After an enum's name (`Color.`) the list holds its variants too, and the functions the compiler writes for it (`variants`, `from_variant_name`). **In a struct's literal** (`Cup::{ .`) it lists the fields not written yet. **For a bare name** it lists the declarations before it in the enclosing scopes, the file's own declarations and the imports' aliases.
  * Each item shows a function's signature or a field's type, and the declaration's own description, as the hover does.
  * **No trigger characters are declared**: the editor decides when to ask. Text that is still missing a closing bracket or the end of a statement gets an empty list.
* **Jump to definition**: from a use to its declaration, including a typedef or an enum variant in another file.
  * **Where the server finds nothing, nothing happens**; the VS Code extension does not search the text instead.
  * On a name where it is declared, it jumps to the definition of the variable's type.
  * On a call of a method that an `impl` takes from its trait's default body, it jumps to that body, in the trait. The call hierarchy answers for the trait's method there too, and hover shows the description written there. The signature in the hover is this type's own.
  * **On an import's path it opens the file the compiler reads for it** (`import std/io` opens `std/io.kspl`), found as the compiler finds it.
* **Finding references**: every place in the project that uses the name. It matches on the declaration a name points at, not on its spelling. The results are ordered by file name, line, then column. `context.includeDeclaration` is followed exactly as asked, and the declaration counts where the option is absent.
* **Renaming**: renames a function or a variable across the project, without confusing it with a same-named declaration hidden further in. It changes the same places finding references returns. **A name a selective import brings in is renamed on the import line too** (`import lib { helper }`). An enum's variant is renamed where it is written after the enum's name (`Color.red`) too. Caution: **A `.red` in the body of a generic nothing calls stays as it is**, since its type is not known there.
  * **The files searched are those that spell the declaration's name**, wherever the cursor stands. Started on `Self`, the type is renamed in every file that uses it.
  * **It refuses, with a message, rather than write a program that no longer compiles or means something else.** It refuses:
    * a new name the grammar does not read as one identifier (`1bad name`), or a keyword (`return`, `I32`, `true`);
    * a name declared in a file outside the workspace: the standard library, or a package read from another folder. The workspace is the files under the folder the editor opened, outside the folders `.gitignore` names and those starting with a dot. Asked first (`textDocument/prepareRename`), the editor says so before a new name is typed;
    * a new name already declared in a scope around a place the name is written bare. The scope is the same block, an enclosing block, the function's parameters, or the file's own declarations and imports. **A name an import line lists** (`import lib { helper }`) must be free in that whole file, a local of any function included. A field, a variant or a method is compared with the other members of its type instead;
    * a function that a type call selects (`Vector(1, 2)` selects `Vector.new`): the calls name the type, not the function, so a rename would break them;
    * a method a trait declares, or one that implements a trait (`Shape.area`, or the `add` behind `+`). The trait and its implementations are matched by name, so renaming one alone breaks the program.
    * a field or a method whose declaration is not known where the rename starts, as in the body of a generic nothing calls. Start at its declaration instead;
    * a name the source does not spell where it is declared, since only its uses would change. An import's name where no `as` is written (`lib` of `import lib`) is one: the message says to write `as <name>` on the import line. A closure's `call` is another: the compiler declares it.
* **The call hierarchy**: a function's callers and callees across files, as a tree. It follows the operators, the type calls and the methods to the plain calls the compiler rewrites them to. Passing a function as a function pointer is an edge too, marked `(as fn pointer)` in `detail`. **Where an error stops the analysis before the function, the answer is an error**, not an empty list that reads as "no callers".
* **Formatting**: "Format Document" and format-on-save give the text `ksplc fmt` writes, from the same code ([§3](#3-the-formatter-ksplc-fmt)). The editor's tab size is not read: the layout has one form. **Text that does not parse gets no edit**, and no error pop-up; its diagnostic says why.
* **The outline**: it answers `textDocument/documentSymbol` with what the file declares, nested as written. It lists functions, types with their fields and variants, an `impl` and a trait with their functions, constants and global variables. An `impl` is named by its header as written (`impl Editor`, `impl Align: Formattable`). It is read from the syntax tree already kept for the document, so it parses nothing again and resolves no import. Nothing inside a body is listed. A document that does not parse lists the declarations parsed around the error.
* **Folding**: it answers `textDocument/foldingRange` with the lines the editor can fold. Each range is whole lines, and a range of one line is not sent.
  * **The imports and embeds at the top are one range of kind `imports`.** A comment or a blank line between two of them is inside it; the file's `//<` summary above them is not. VS Code folds this range when a file opens where `editor.foldingImportsByDefault` is set.
  * **Each declaration with a body is one range**: a function, a struct, an enum, a trait and an `impl`. So is each method inside an `impl` or a trait. Each block inside a function is one too: an `if`'s, an `else`'s, a loop's and a `case`'s.
  * **Each run of two or more `//<` lines is one range of kind `comment`.**
  * It reads the same tree as the outline. A document that does not parse folds what parsed around the error.
* **Diagnostics**: the analysis runs as you type, and errors and warnings show as wavy underlines ([5. Static analysis and the linter](#5-static-analysis-and-the-linter-ksplc-lint)).
  * **A standard library that cannot be found is reported on the document's first line**, with every place looked in ([§2.9.1](#291-locating-the-standard-library---std-dir)). Nothing else can be answered until it is found.

**Hover lays a signature out as the source does.** It stays on one line where it fits the formatter's width and no parameter has a description. Otherwise each parameter takes a line of its own, followed by its own `//<`, and the return type closes the last line:

```text
fn Row.put(
    r: Row@,
    at: Sz, //< which column it starts in
    times: Sz,
): Sz
```

A parameter whose name already says it has nothing after it. The width hover breaks at and the indent of a parameter's line are the formatter's own (`column_limit` and `indent_width` in [`fmt/style.kspl`](../fmt/style.kspl)), and `make test-conventions` holds each pair together.

**Past 16 parameters the middle ones are given as a count, and the last line still comes out**, since it holds the return type.

### 4.2 The settings in the VS Code extension

The `.vscode/extensions/kspl` extension provides these settings.

| The setting | What it does |
| :-- | :-- |
| `kspl.serverPath` | the executable to start as the LSP server; empty means the one bundled with the extension for this OS and processor (`bin/<platform>-<arch>/`). It has `machine` scope, so a workspace's `.vscode/settings.json` cannot set it: opening a repository must not run any program |
| `kspl.trace.server` | how much of the traffic with the server to log in the "Kanso LSP" output panel (`off` by default, `messages`, `verbose`). The panel comes forward by itself only on an error and when this setting is turned up |
| `kspl.defines` | the `#cfg()` flags to raise during the analysis, as the compiler's `--define` does (for example `["blas"]`) |

**A change to `kspl.serverPath` or `kspl.defines` starts the server again**, since the server reads both only as it starts. **So does a server that stops by itself**, up to four times in three minutes. After that, the extension tells you so and waits. The command "Kanso: Restart the language server" then starts it again.

**The editor colours the code by its spelling alone**, with the extension's TextMate grammar (`tmLanguage.json`). The language server sends no colours. `tmLanguage.json` cannot import ksplc, so it holds a copy of the reserved words. The canonical source is `ksplc info keywords`'s output, and `make test-conventions` holds the copy to it, in both directions.

### 4.3 How code covered by `#cfg()` is handled

**Code under a `#cfg(flag)` the editor has not been told about is dropped before the analysis**, as in the compiler (`--define`, [§2.3](#23-the-other-compiler-options)). So hover, jumps and the call hierarchy find nothing there. To edit code under `#cfg(blas)`, add the flag to `kspl.defines`.

**Hover inside a dropped range gives the reason** (`#cfg(blas) is not satisfied, so this declaration is not analyzed`), naming the flag to raise.

Caution: A dropped declaration leaves nothing in the AST (the syntax tree), so a query at its position looks exactly like one where nothing stands. **An empty answer would make the editor's features look dead in that one file.** Jump to definition and the call hierarchy do stay empty; hover is where the reason is given.

The extension passes the list to the server in the environment variable `KSPLC_DEFINES`, separated by commas or whitespace, for the same reason as `KSPLC_STD_DIR` ([§2.9.1](#291-locating-the-standard-library---std-dir)). Set it when running `ksplc lsp` without an editor.

---

## 5. Static analysis and the linter (ksplc lint)

Besides errors, the compiler points out code that is legal but probably wrong, or departs from the agreed style. `ksplc lint` stops before code generation and prints the diagnostics, errors included. Each code, and the errors that have none, is listed in [`SPEC-diagnostics.md`](SPEC-diagnostics.md).

### 5.1 Basic use

```sh
# analyse a single file (its dependencies are type-checked too, so every reachable file is in scope)
ksplc lint src/main.kspl

# enable a code that is off by default / raise a severity (§5.3)
ksplc lint --lint=W0601=on src/main.kspl
ksplc lint --lint=I0307=off --lint=W0105=error src/main.kspl

# end with 1 where a warning or an error is reported, for a script or CI (§5.4)
ksplc lint --fail-on=warning src/main.kspl
```

**The exit code is 1 where an error is reported, and 0 otherwise**, unless `--fail-on` says more ([§5.4](#54-ending-with-1-on-a-lighter-weight---fail-on)).

### 5.2 The diagnostics' four weights

Every diagnostic has one of four weights, from "it does not run" down to "it runs, but could be written better". The weight's first letter starts the diagnostic's code.

| Weight | What it tells you | Examples | Notes |
| :-- | :-- | :-- | :-- |
| **Error (E)** | it does not run: compilation stops | the types disagree, a name is missing | it carries no code (below) |
| **Warning (W)** | it runs, but an error is likely | unreachable code, an expression that does nothing | it carries a code, as do the two below |
| **Information (I)** | no direct bearing on running or safety, but it ought to be fixed | naming, a declaration shadowing an outer one of the same name, an unneeded `::` cast or `return` | the name is LSP's `DiagnosticSeverity.Information`, and the language server passes that level on unchanged |
| **Hint (H)** | a better way of writing is proposed | unneeded brackets, an early exit | VS Code and similar editors dim the text. The editor offers no one-press fix for it; it is fixed by hand, which keeps the language server stable |

**A compile hides information diagnostics and hints**; `ksplc lint` and the editor show them.

**A compile prints only the warnings of the checks it makes anyway**, and `ksplc run` and a compile to an executable print the same. Those are the checks its own analysis needs, such as [W0207]'s unread local. [W0101] and [W0110] are printed too. A constant index outside its array panics at run time, and a container that keeps a pointer into a block reads freed memory then. **Every other check runs under `ksplc lint` alone**, or where a code is set to `error` ([§5.3.1](#531-the-levels)), since each costs time on every build.

Only warnings, information and hints carry a code: a fixed number such as `W0201`, used to point at one or to narrow the output to it. **An error has no number**: with one, the mechanism of §5.3 could silence it.

**The four digits are a class and an item.** The top two give the class. The bottom two number that weight's items within the class, each weight from 01. So `W0106` is class 01's warning number 6, and `I0301` and `H0301` are both first in class 03. **The letter is part of the code**: `I0310` and a later `H0310` would name different findings. **A removed code's number is not given again**, so an old setting or note never names a new finding. A number can thus be missing (`I0311`).

| | The class | What the reader is being told |
| :-- | :-- | :-- |
| **01** | The answer changes | it compiles and runs, but does something other than what is written |
| **02** | It has no effect | code or a value that never does anything |
| **03** | The spelling says nothing | it works; deleting the notation changes nothing |
| **04** | What is reached from outside | imports, and what a `pub` exposes |
| **05** | Names | shadowing, conventions, a name colliding with a meaning |
| **06** | Ownership and mutability | who frees it, and what can be written |
| **07** | The contract at a boundary | what a caller must handle, and what a signature promises |
| **08** | The shape of the writing | layout and length, where the meaning is not at issue |

**The class and the weight are independent axes**: class 07 holds a warning, an information and a hint.

**Some advice is not reported inside a generic** (a function or type with a type parameter, such as `List<|T|>`). Where the answer changes with the type argument ([I0301]'s unneeded cast, [I0307]'s empty block), it is not reported while an instantiation is analysed.

### 5.3 Enabling, disabling or promoting a diagnostic to an error (`##lint` / `--lint` / `ksplc.toml`)

You can turn each coded diagnostic off, turn on one that is off by default, or make it an error. You set it per file, on the command line, or for a folder in `ksplc.toml`.

#### 5.3.1 The levels

| The level | The meaning |
| :-- | :-- |
| `off` | not reported |
| `on` | reported at its default severity (**this enables a code that is off by default**). A compile still hides an information diagnostic or a hint ([§5.2](#52-the-diagnostics-four-weights)) |
| `error` | promoted to an error, and checked and refused even on an ordinary build outside lint mode |

**`error` works only toward more refusals.** An error has no code ("An error has no number" in [§5.2](#52-the-diagnostics-four-weights)), so this mechanism cannot turn a genuine defect `off`.

#### 5.3.2 The three ways to set it

Strongest first: inside the file > the command line > the settings file > the default. The narrower the setting, the stronger, except that the command line beats the settings file so that CI can override it for one run.

| Strength | Where | How it is written | What it covers |
| :-- | :-- | :-- | :-- |
| 1 (strongest) | **per file** | `##lint(W0601 = on, I0305 = off)` near the file's head; settings are comma-separated | the whole file, from any position (it takes effect before any diagnostic) |
| 2 | **the CLI** | `ksplc lint --lint=I0307=off --lint=W0601=on src/main.kspl`; it can be repeated, and the later one wins | that one run |
| 3 | **the project settings file** | the `[lint]` section of the nearest `ksplc.toml` above the source ([§6.2](#62-the-search-and-the-range-it-applies-to); [§6.1](#61-how-to-write-it) shows one) | part of the directory tree |
| 4 | the default | nothing written | everywhere else |

**Both the code and the level are checked against the canonical source, `ksplc/base/lint_codes.kspl`. An unknown one is a compile error**, so a typo such as `##lint(I004 = off)` never silently does nothing. `ksplc.toml` is checked the same way ([§6.3](#63-an-invalid-setting-is-refused)).

#### 5.3.3 The codes off by default

A code off by default is advice that matters only for one kind of system, and is reported only once turned `on`.

| The code | The meaning | Enable it for |
| :-- | :-- | :-- |
| [W0601] | points out where ARC's hidden `retain`/`release` makes timing invisible | a system putting determinism first — an OS, embedded, real-time control |
| [I0402] | points out a `pub` used only inside its package | an artifact closed at that unit, such as an executable |
| [W0602] | lists each place whose memory safety the compiler cannot check (pointer arithmetic, a hand-built slice, a call into C and the like) | a review of the code that works with raw memory |

**There are no named combinations (presets)**: a name enabling one code would only be a second way to write the per-code setting. To cover a directory tree, list the codes in `ksplc.toml` (for example `kssrv/ksplc.toml`).

### 5.4 Ending with 1 on a lighter weight (`--fail-on`)

**`ksplc lint --fail-on=<weight>` ends with 1 where a diagnostic of that weight or a heavier one is reported.** The weight is `warning`, `information` or `hint` ([§5.2](#52-the-diagnostics-four-weights)). Without the option, only an error ends a lint with 1, so a script or CI that tests the exit code lets every warning through. So `--fail-on=hint` ends with 1 on any diagnostic.

```
$ ksplc lint --fail-on=warning main.kspl
main.kspl:5:5: warning: [W0207] Nothing reads local variable or parameter 'x'. Prefix with '_' to ignore.
Finished with 0 error(s), 1 warning(s), 0 information(s), and 0 hint(s).
The codes above are explained by `ksplc explain <code>`: W0207.
Lint failed: --fail-on=warning counts the 1 diagnostic(s) above at the weight 'warning' or heavier.
```

* **Every diagnostic keeps its weight.** Only the exit code changes, and the last line says why. A compile is not affected; to refuse one code in every build, set it to `error` ([§5.3.1](#531-the-levels)).
* **It counts what is reported.** A code set `off` is not counted, and a code off by default only once it is `on`.
* **`--fail-on=error` is refused**: an error ends a lint with 1 already, so the word would change nothing.
* Under `--diagnostic-format=json`, the closing object says `failed` ([§2.11](#211-diagnostics-a-program-reads---diagnostic-format)).

## 6. The project settings file (ksplc.toml)

`ksplc.toml` applies one setting to a whole folder instead of copying it into every source. It holds four tables:

* `[lint]`, the diagnostics' levels ([§5.3](#53-enabling-disabling-or-promoting-a-diagnostic-to-an-error-lint----lint--ksplctoml));
* `[package]`, a package naming itself ([§6.4](#64-a-package-that-names-itself-package));
* `[folders]`, which of its folders may import each folder ([§6.5](#65-which-folders-may-import-a-folder-folders));
* `[stack]`, the largest value a bare-metal build lets stand on the stack ([§6.6](#66-the-largest-value-on-the-stack-stack)).

### 6.1 How to write it

**The format is TOML**, the settings format of Cargo's `Cargo.toml` and Python's `pyproject.toml`. ksplc reads a subset of it, and every value it reads means what TOML says.

```toml
# a comment runs from '#' to the end of the line
[lint]
W0601 = "on"
I0307 = "off"
W0105 = "error"
```

| What is written | What it means |
| :-- | :-- |
| `[table]` | opens a table; the `key = value` lines after it belong to it. The name is a bare key |
| a key | a bare key (`A`-`Z`, `a`-`z`, `0`-`9`, `_`, `-`), or a string in quotes (`"screen/widgets"`) |
| `"..."` | a basic string, with TOML's escapes: `\b \t \n \f \r \" \\ \uXXXX \UXXXXXXXX` |
| `'...'` | a literal string: no escapes |
| `42`, `-7`, `1_000` | a decimal integer |
| `true`, `false` | a boolean |
| `["a", 'b']` | an array of strings. It may span lines, hold comments, and end with a comma |
| blank lines, comments from `#` to the end of the line, whitespace around a key or a value | ignored |

**The rest of TOML is refused with its line, never misread.** The message names the form and says that `ksplc.toml` does not use it. The forms are:

* a floating-point number, a date or a time;
* a hexadecimal, octal or binary integer;
* a multi-line string;
* an inline table (`{ ... }`) or an array of tables (`[[...]]`);
* a dotted key or table name;
* an array of anything but strings.

```
ksplc.toml:2: error: a date or a time is TOML that ksplc.toml does not use
```

**Each setting takes one kind of value**, and another kind is refused. A lint level and `name` take a string; `uses`, `order` and a row of `[folders]` take an array of strings. `max_value_bytes` takes an integer.

**A `ksplc.cfg` is not read.** A folder that holds one and no `ksplc.toml` is refused, so its settings never stop applying unnoticed:

```
ksplc.cfg:1: error: ksplc.cfg is no longer read: rename it to ksplc.toml and write it in TOML (name = "pkg", uses = ["a", "b"], I0307 = "off")
```

### 6.2 The search and the range it applies to

The search walks upward from the directory the compiled source is read from, that directory included, and **the first `ksplc.toml` found applies, whole**. Files further up are not read for that source, so settings never merge; an empty file still counts as the one found.

**The search ends at the current folder** for a source under it that no named package holds. So `ksplc lint m.kspl` run in `up/in/` does not read `up/ksplc.toml`, and `ksplc lint in/m.kspl` run in `up/` does. A file that names a package ([§6.4](#64-a-package-that-names-itself-package)) applies from any folder. Give the file a `[package]` where its settings must hold wherever a command runs.

**`..` in the path is folded first**, by spelling, as when a package's top is looked for ("9.1 import syntax and path resolution" in [`../../docs/SPEC-programming-language.md`](../../docs/SPEC-programming-language.md)). `pkg/../x.kspl` is walked from `pkg`'s parent, so `pkg`'s file never reaches it.

```
ksplc.toml            ← it applies where no nearer file stands
lib/ksos/ksplc.toml    ← everything that applies under lib/ksos/; the file above is not read there
lib/ksos/kernel/task.kspl
```

Caution: **An outer file's setting does not reach a folder that has its own file.** To keep it there, repeat it in that folder's file.

**A package takes the same settings wherever it is put.** Its top holds a `ksplc.toml` (the one naming it, [§6.4](#64-a-package-that-names-itself-package)), so the search from any of its files ends there at the latest.

### 6.3 An invalid setting is refused

An unknown table, key (diagnostic code) or value (level name) is refused as `ksplc.toml:<line>: error: ...`, and compilation stops. A key set twice in one table is refused too, in `[lint]`, `[package]` and `[folders]` alike, and so is a table written twice: TOML defines each once. The file is named by its path from the current folder. The check runs for every source read, so a typo shows even in a file with no finding at all.

```
ksplc.toml:3: error: unknown diagnostic code 'W9999'. The codes are listed under "Diagnostic codes, and the errors that have none" in ksplc/docs/SPEC-diagnostics.md. 'ksplc explain' lists them and 'ksplc explain <code>' prints what one means
```

### 6.4 A package that names itself (`[package]`)

A *package* is a folder of code distributed as one unit, such as `std` or `lib/ksos`. A `ksplc.toml` holding `[package]` marks **a package's top folder**, and names the package.

```toml
[package]
name = "ksos"              # the package's name: its files import each other as "ksos/..."
uses = ["ksai", "ksdb"]    # the packages it imports besides itself and std (none: leave it out)
```

* **Its own files are found in this folder**, wherever it stands, whatever it is called, and from whichever folder `ksplc` runs. A file under it is named `<name>/<the path from here>`, as a run from the workspace's root names it. A diagnostic and the generated C's `#line` name the file by its path from the current folder, so a debugger started there shows the source.
* **What it uses is named here and placed elsewhere.** A package listed in `uses` is found like any other ([§2.9.2](#292-the-source-of-a-package-other-than-std---pkg-src-dir)). An import of an unlisted package is refused at the import, before the file it names is read.
* **A package's settings come from inside it** ([§6.2](#62-the-search-and-the-range-it-applies-to)). A folder inside it can hold a `ksplc.toml` of its own for its settings; it still belongs to the package named here.
* **An editor opened on this folder sees the package as a run from the root does.** The language server ([§4](#4-the-language-server-ksplc-lsp)) names each document the same way, so a jump or a rename lands on the file in this folder.
* `ksplc info package` answers which package the current folder belongs to ([§7.1](#71-ksplc-info-reporting-what-ksplc-resolved)).

These are refused on reading, with the line:

* an unknown key;
* a `[package]` with no `name`;
* `std` or the package itself in `uses`;
* a folder reached as one package that names itself another.

```
probe/main.kspl:1:1: error: the package 'ksdb' does not say it uses 'ksai' (add it to 'uses' in the [package] table of ksplc.toml)
ksplc.toml:3: error: unknown key in [package] (known keys: 'name', 'uses')
```

### 6.5 Which folders may import a folder (`[folders]`)

**A `[folders]` table limits which of the package's own folders may import each folder.** It stands in the `ksplc.toml` that holds the `[package]` table. Without it, any folder of a package imports any other.

```toml
[package]
name = "fw"

[folders]
order = ["tests", "app", "screen", "media", "pwb", "base", "tools"]
media = ["screen", "tests"]         # not app, though app stands above media
pwb = ["tests", "app", "screen", "media", "base"]  # base imports pwb from below
tools = []                          # no folder imports tools/
```

* **`order` lists the package's folders, top layer first.** It is required, and a folder stands in it once.
* **A row `X = [...]` lists the folders that may import `X`, and only those.** A folder with no row is imported by every folder above it in `order`. So every written row is an exception to the layers.
* **A row can also name a folder below its own**, as an exception to the layers: the row of `pwb` above lets `base` import it.
* **A file always imports the files of its own folder.** A folder's row never names that folder.
* **A folder in `order` is a path from the package's top**, its parts joined by `/`. `.` stands for the files in the top folder itself, not for the folders below it. A row's key holding `/` or `.` is written in quotes.
* **A file belongs to the longest folder in `order` that is its folder or a folder above it.** With `screen` and `screen/widgets` in `order`, `screen/widgets/list.kspl` belongs to `screen/widgets`, and `screen/menu/top.kspl` to `screen`.
* **It limits only imports of the same package.** `std` and the packages under `uses` are imported as before. An `embed` is limited as an `import` is.
* **An import that the table does not allow is a compile error at the import.** It names both folders and the change that allows it. The language server marks the same line.
* **A folder in `order` may be missing on disk**, as `tests/` is from an installed copy. A misspelt name is still caught: the folder meant is then missing from `order`.
* **Every folder that imports or is imported must be in `order`.** A file under no folder of `order` is refused at the import that reaches it, so a new folder cannot pass the table unnoticed.
* **A folder named `order` takes the default row**, since the key `order` holds the layers.

These are refused on reading, with the line:

* a `[folders]` with no `order`;
* a folder in `order` that is not a folder's path, or stands twice;
* a row for a folder that is not in `order`;
* a row that names a folder not in `order`, or its own folder;
* a `[folders]` in a `ksplc.toml` with no `[package]`.

```
base/main.kspl:2:1: error: the folder 'screen' may not be imported by 'base' (move "screen" below "base" in 'order', or add the row '"screen" = ["tests", "app", "base"]' to [folders] of ksplc.toml)
app/main.kspl:3:1: error: the folder 'media' may not be imported by 'app' (add "app" to the row of "media" on line 6 of ksplc.toml)
gen/tool.kspl:1:1: error: the folder 'gen' is not in 'order' of [folders] in ksplc.toml (add "gen" to 'order' on line 5, above the folders it imports)
```

`ksplc info folders` shows the table turned round ([§7.1](#71-ksplc-info-reporting-what-ksplc-resolved)).

### 6.6 The largest value on the stack (`[stack]`)

**A `[stack]` table sets the size [W0603] lets one value on the stack have**, in bytes. Without one, the size is 1024 bytes.

```toml
[stack]
max_value_bytes = 4096    # a local, a parameter or a temporary over 4096 bytes is reported
```

* **It applies to a build with `--freestanding` alone**, where [W0603] is reported. A build with an OS reads the table and checks it, but reports nothing.
* **The size is one value's**: a local's, a parameter's passed by value, or a temporary's. The whole frame is the C compiler's to measure.
* **`max_value_bytes` is the only key.** Another key is refused, as is a value that is not an integer from 1 to 1073741824 (1 GiB).

```
ksplc.toml:2: error: unknown key in [stack] (known keys: 'max_value_bytes')
```

---

## 7. Querying and tidying up (ksplc info / ksplc clean)

### 7.1 ksplc info: reporting what ksplc resolved

```bash
ksplc info <subject>
ksplc info std-dir [--std-dir=DIR]
```

It gives callers one verdict ksplc makes internally, **so callers need not copy it** and let the copy go stale.

| The subject | What it answers |
| :-- | :-- |
| `std-dir` | the resolved standard library directory ([§2.9.1](#291-locating-the-standard-library---std-dir)). Only this subject takes a `--std-dir=`, answering what that setting would resolve to; on any other subject the option is refused, as it would change nothing. |
| `link-libs` | the libraries needed to link the artifact (`-lm -lpthread` and the like), judged from the OS and the target triple. **The libraries the program itself names are not among them**: the compile writes those ([§2.10.4](#2104-writing-out-the-files-and-libraries-the-program-names---emit-libs)). |
| `exe-flags` | the options ksplc itself passes to `CC` when building an executable (`-fno-strict-aliasing`, `-fno-delete-null-pointer-checks`, removing unreferenced sections, the stack size requested on Windows). Without them it still builds, but under changed conditions, so a script building an executable passes both subjects. |
| `cache-dir` | the disk cache's location (the normalized AST, `ksplc run`'s build results and the texts `ksplc fmt` already formats). The default is the OS's cache area, which cannot otherwise be found from outside. |
| `keywords` | the reserved words gathered automatically from the grammar ([§7.3](#73-ksplc-info-keywords-the-list-of-reserved-words)). |
| `package` | the package the current folder belongs to: its name on the first line, what it `uses` on the second ([§6.4](#64-a-package-that-names-itself-package)). **It can answer two empty lines**: outside every package there is nothing to name. |
| `folders` | per folder in the `order` of the package's `[folders]` ([§6.5](#65-which-folders-may-import-a-folder-folders)), the folders it may import, then its row as written. It prints nothing where the package has no `[folders]`. |

**No other option takes effect on `info`, and each is refused** ([§1](#1-introduction-ksplc-is-one-binary-holding-every-subcommand)). That includes `--to`: `link-libs` and `exe-flags` follow the C compiler's target triple (`CC -dumpmachine`), which the language of the output does not change.

With no subject, or an unknown one, it refuses and lists the subjects.

```
$ ksplc info
usage: ksplc info <std-dir|link-libs|exe-flags|cache-dir|keywords|package|folders>
```

**`info folders` marks a name that a row writes out but that never uses the row.** The folder named imports no file of the row's folder, so the row allows more than the package needs:

```
$ ksplc info folders
app
  imports: screen pwb base
  no row: every folder above imports it
media
  imports: pwb base
  row: ["screen", "tests"], line 6
  named in the row, but never importing it: "tests"
```

* **The mark is a hint, not a diagnostic.** Only the whole package shows that no file imports a folder, and a compile or a lint reads one file and what it imports. `info folders` reads every source file of the package.
* **It reads only the lines that start with `import ` or `embed "`**, outside a `"""` string, and a group on to its `}`. It parses nothing: a file with a syntax error still counts, and no error is printed.

### 7.2 ksplc clean: removing what was built

```bash
ksplc clean
```

It empties the disk cache and reports the location it emptied on standard error. **It takes no subject**: a word after it is refused with the reason, then the usage. It is safe at any time: the cache is made afresh next time. A slot that a `ksplc run` builds in at that moment stays. It removes only the hex-named directories ksplc made; anything else in `KSPLC_CACHE_DIR` is left alone.

### 7.3 ksplc info keywords: the list of reserved words

`ksplc info keywords` lists every reserved word of KSPL (a word such as `if` or `fn` that cannot be used as a name). It prints them to standard output, one word per line, sorted by byte value, each word once. **The list is written nowhere**: it is read from the grammar `ksplc/kspl.kspeg` each time, so a keyword added there needs no second list. A single-quoted string in the grammar (`'if'`) is a reserved word, unlike a double-quoted one (`"0x"`). The notation is kspeg's specification, reached from [`lib/kspeg/README.md`](../../lib/kspeg/README.md).

### 7.4 ksplc doc: what a file publishes, as a reference

```bash
ksplc doc <file>[.<name>] [--surface-scope=pub|all] [--std-dir=DIR] [--pkg-src-dir=DIR]
ksplc doc <folder>
ksplc doc --emit-surface=<FILE> <file> [--surface-scope=pub|all]
ksplc doc --imported-by <file>
ksplc doc --used-by <file>.<name>
```

It prints, as Markdown on standard output, each declaration that a file, an entry or a folder publishes. It reads them straight from the source. With it comes what its `//<` says of it, of its parameters and of what it returns. **The reference is never written to disk**: the description in the source is the one copy. `--emit-surface=` writes the file's record instead, for comparing versions ([§2.9.4](#294-writing-out-the-published-api---emit-surface)).

| Asked for | What comes back |
| :-- | :-- |
| a file's logical name, as an `import` writes it (`std/io`) | the file's own description, a list of its entries, and every entry |
| a file, a `.`, and an entry's key (`std/mem.Arena.alloc`) | that entry alone; asked for a type (`std/mem.Arena`), the type and its members |
| a folder (`std`, `ksai`) | every file under it that publishes something, one line each with how many entries it holds and its summary; `tests/` and build output are not read |
| `--imported-by` and a file (`std/io`) | each place that imports the file, as `path:line: the import's first line`, in name order |
| `--used-by` and an entry (`std/mem.Arena.dup_str`) | each line that uses it, as `path:line: the line`, in name order |

* **A name resolves as an `import` resolves it**: a `std/` name against `--std-dir` / `KSPLC_STD_DIR`, any other against `--pkg-src-dir` / `KSPLC_PKG_SRC_DIR` or the current folder ([§2.9](#29-source-crossing-the-boundary-its-place-and-what-is-recorded)).
* **A name is made logical first**, as a compile makes its input's name. Each `\` is read as `/`. A `./` in front, a `/` at the end and each `.` part are dropped. So `lib/kspeg/`, `./lib/kspeg` and `lib/kspeg` list one folder, and its files are named `kspeg/engine` in each.
* **The entry begins at the first `.` after the last `/`**, since a logical name holds no `.`. **A name written with its extension (`std/io.kspl`) is the file `std/io`**, as a shell's completion writes it; no entry called `kspl` is looked for. A last part of `.` or `..` is a folder, not an entry: `ksplc doc .` lists the current folder, its files named from it.
* **An entry is named as code calls it**, with no type arguments: `std/list.List.push` finds the method keyed `List<|T|>.push`, and `std/list.List` brings it with the type. A name written with them finds the same entry.
* **It reads what the record reads** ([§2.9.4](#294-writing-out-the-published-api---emit-surface)): the source alone, with no analysis. So it answers in a fraction of a second and cannot disagree with `SURFACE.txt`. `--surface-scope=all` shows what is not `pub` as well.
* **A name that resolves to nothing is an error** (exit 1), naming what was looked for, and so is an entry the file does not publish. Where the standard library has that name, the error gives the command for it: `ksplc doc List` names `std/list.List`. A file in a folder that cannot be read is named in the listing, not dropped.
* **What is declared without `pub` names `--surface-scope=all`**: a file that publishes nothing, an entry declared without `pub`, and a folder where no file publishes. An application's files publish nothing, so an empty answer would leave its reader nowhere to go. An entry declared nowhere does not name it.
* **An enum lists the members the compiler adds to it**, each with a one-line description ending `(made by the compiler)`. Every enum has `variant_name()`. One with no type parameters and no payload also has `variants()`, `from_variant_name()` and `from_tag()`, and a row saying that it can be a `Map`'s key. A member the file writes itself is shown as written. The record holds the same rows.
* **`--imported-by` resolves each import as the compiler does**, from its own file. So it finds a file inside a group (`import std/{fs, io}`) and one a relative path names, which a text search for `import std/io` misses. It reads every `.kspl` under the current folder, `tests/` included, and std's folder where that stands elsewhere. A name that is not one file is an error (exit 1).
* **`--used-by` finds the declaration's uses, not its spelling.** A text search for `.put(` finds every type's `put`; `--used-by shop.Till.put` lists the calls on a `Till` alone.
  * It asks the question that the editor's "Find all references" asks ([§4](#4-the-language-server-ksplc-lsp)), so the two lists agree. The declaration itself is left out.
  * It takes what the file declares, `pub` or not: a function, a type, a method, a field, an enum's variant or a constant.
  * It analyses each file under the current folder whose text holds the name, so a common name takes seconds.
  * Caution: **Code under a `#cfg` flag that is not given is not seen.** Give the flag with `--define=`.
* **A link in a description resolves from the source's folder**, as it does in the source. A dotted name of an entry of the same file becomes a link to it; another file's stays text, and `ksplc doc` on that file shows it.
