# Kanso Programming Language (KSPL)

<img src="docs/kspl-icon.svg" alt="" width="112" align="right">

> [!CAUTION]
> **This repository is an experiment.** The language, standard library and tools can change without a deprecation period. These changes can break existing code. The repository can be deleted or replaced without notice. Do not depend on it.

**KSPL is a statically typed language for code that runs close to the machine.** Examples include microcontroller operating systems, web servers and artificial intelligence (AI) models. It gives programmers C-like control over memory and speed, and its compiler checks every type before the program runs.

**Only what you write happens.** No garbage collector frees unused memory in the background. Memory allocation requires an explicit request. No exception skips your code. A function that can fail declares that in its type.

**To start, follow the three [Quick start](#-quick-start-write-and-run-your-first-program) steps below**, then learn the language in short steps with [`docs/TUTORIAL-programming-language.md`](docs/TUTORIAL-programming-language.md).

"Kanso" (簡素, simplicity) names the project’s design philosophy. KSPL, Kanso OS, Kanso Server, the AI engine, Kanso DataBase, the document editor and the folder agent follow it.

**The compiler turns KSPL into C99**, the 1999 edition of C that nearly every C compiler accepts, and a C compiler then builds the program. A new platform therefore needs a C compiler rather than a port of the whole toolchain. [Where it is supported](#where-it-is-supported) lists the confirmed environments.

The diagram shows the path from a KSPL file to a program you can run.

```mermaid
flowchart LR
    KSPL[Your .kspl file] --> Compiler[ksplc, the KSPL compiler]
    Compiler -->|writes| C[C99 source]
    C -->|clang compiles| Bin[Program, OS image or AI engine]
```

**The compiler is written in KSPL** (*self-hosting*). `make` *bootstraps* it from a *seed*, the compiler already translated to C (`ksplc/seed.c`), and the result rebuilds itself to check it.

## 🚀 Getting started

### ⚡ Quick start (write and run your first program)

Put the C compiler `clang` on your PATH before starting. `ksplc` passes its generated C to clang.

1. **Get `ksplc`**

  **Build it from source** with `make`. It needs a clone of this repository, a C compiler and Make. On Windows, run these in the MSYS2 UCRT64 shell ("The environment for each platform" in [`docs/HOWTO-build.md`](docs/HOWTO-build.md)).

  ```sh
  make                               # builds ksplc from the seed written in C
  make install                       # puts ksplc into ~/.local/bin, std/, lib/ and ksmd into ~/.local/lib/kspl
  ```

  **`make` alone leaves the compiler at `out/ksplc_stage1.exe`.** Run from the repository's top folder, it finds the standard library in the `std/` there. In any other folder it finds none, so run `make install`, or set `KSPLC_STD_DIR` to the repository's `std/`.

  Installation requirements and failures are in "Putting `ksplc` on the PATH" in [`docs/HOWTO-build.md`](docs/HOWTO-build.md).

  **Alternatively, download a zip** from the Releases page if one exists for your system.

  | Your system | The zip |
  | :-- | :-- |
  | Linux x64 | `ksplc-<version>-linux-x64.zip` |
  | Windows x64 | `ksplc-<version>-windows-x64.zip` |

  **Check the download first**, against the `SHA256SUMS` file beside the zips ("Checking a downloaded zip" in [`docs/HOWTO-set-up-a-project.md`](docs/HOWTO-set-up-a-project.md)).

  Unpack the zip, which places `ksplc` beside the standard library, `std/`. On Linux, run `chmod +x ksplc`. macOS has no release; build it from the source ([Where it is supported](#where-it-is-supported)). To run it from anywhere, read "Working in another folder" in [`docs/HOWTO-set-up-a-project.md`](docs/HOWTO-set-up-a-project.md).

2. **Write your first program**

  Save this program as `hello.kspl`, inside the unpacked folder if you downloaded `ksplc`. `import std/io` provides the standard library’s input and output functions. The program starts at `main`.

  ```kspl
  import std/io

  fn main()
      io.out().s("Hello, Kanso!\n")
  ```

3. **Run it**

  ```sh
  ksplc run hello.kspl      # inside the unpacked folder: ./ksplc run hello.kspl
                            # built with make alone, in the repository: out/ksplc_stage1.exe run hello.kspl
  ```

  `run` compiles, links and runs the program in one command. It prints `Hello, Kanso!`.

Next, [`docs/HOWTO-set-up-a-project.md`](docs/HOWTO-set-up-a-project.md) covers arguments, working folders, executables, programs with several files and VS Code.

## 🧭 How it is designed

| Idea | What it means |
| :-- | :-- |
| **No hidden work** | Failures return as ordinary values; no exception unwinds the stack. You choose how memory is released: `defer`, an arena, or reference counting. |
| **Failure and absence appear in the type** | A function that can fail returns `T!E`: a `T` or an error `E`. The caller handles it with `!`, `catch` or `fallback`. `T?` is a possibly missing value (`std/lang`’s `Option<\|T\|>`), and a `switch` on it must handle `none`. |
| **Immutable by default** | A name without a mark cannot be changed after it is set. `$` marks the places where changing is allowed. |
| **Bounds and initialization are guarded** | A slice, a view of part of an array, checks every index at run time. The compiler rejects reads of variables that have no value yet. Raw pointers remain for low-level work. |
| **Offered as parts, not imposed** | Networking, scheduling and the like belong to the standard library, not the language, and only imported features add cost. |
| **One means to one purpose** | Each purpose has one form. Command-line options have no aliases. Three fixed rules resolve each `import` path, with no search by relative path. |
| **A compiler a tool can read** | `--diagnostic-format=json` gives error messages as JSON, and `ksplc explain <code>` explains each message code, for editors, scripts and AI models. |
| **AI runs in it** | KSPL runs and trains AI models (`lib/ksai/`) with no second implementation language, on microcontrollers and servers alike. |

The reasons are in [`docs/DESIGN-principles.md`](docs/DESIGN-principles.md); its section "Models write it, and AI runs in it" covers the last two rows. [`docs/SPEC-programming-language.md`](docs/SPEC-programming-language.md) defines imports in "The three strict rules of path resolution", and memory management in "8.4 Memory management". Words such as *arena* and *reference counting* are defined in "Words used throughout" in [`docs/SPEC-documents.md`](docs/SPEC-documents.md).

## 📊 What works, and how far

A row counts only what actually ran.

| Target | What it can do | How far it is confirmed |
| :-- | :-- | :-- |
| **The compiler** (`ksplc/`) | Writes C99, with generics, `T!E` and `defer`. Includes a formatter, a linter, and a Language Server for editors. | **Self-hosting produces identical output** from the compiler the seed builds and the one it builds. CI builds on Linux and Windows ([below](#where-it-is-supported)). Language Server tests cover VS Code only. |
| **The LLVM IR backend** (LLVM’s intermediate representation, an output format besides C) | The language features pass | **Not shipped.** Why it exists is "The backends (Genc / Genllvm) and the runtime ABI" in [`ksplc/docs/DESIGN-backends.md`](ksplc/docs/DESIGN-backends.md). |
| **The standard library** (`std/`) | Files, time, environment variables, signals, hashing and randomness, thread synchronization, TCP, HTTP/1.1, asynchronous I/O, JSON, URLs, regular expressions, collection operations | No dependencies: it builds wherever the toolchain does |
| **The bindings** (`lib/kscrypt/`) | TLS over OpenSSL: a client, and the server half kssrv's HTTPS uses. OpenSSL's post-quantum key exchange and signatures | **Run on Linux** in CI. The Windows job runs the tests too; no run there has confirmed them yet |
| **The AI engine** (`lib/ksai/`) | Tensor operations, inference, training by backpropagation, fine-tuning with low-rank adaptation (LoRA), tokenization and safetensors weight files | KSPL alone, with no external library, including continued training on the device |
| **Kanso OS** (`lib/ksos/`) | Cooperative and preemptive scheduling, mutual exclusion, waiting, a heap, memory-mapped I/O drivers, and a minimal ARP/IPv4/TCP stack | Ports for Cortex-M, Armv6-M, RP2040 and POSIX. **Runs on real RP2040 hardware** and in QEMU. Wireless is out of scope: its license does not fit this repository’s attribution. |
| **Kanso Server** (`lib/kssrv/`) | A server library: static files over HTTP or HTTPS, and the file endpoints a local page uses. ksmd and ksagent each build their own server on it. Its example `serve_folder` serves the policy file of the car in the next row | Many connections on one thread, in constant resident memory. HTTPS is checked on Linux alone |
| **Edge AI** (AI on the device) | A policy trained on a PC runs on a microcontroller alone | **A closed loop on a palm-sized four-wheeled car** (a Freenove kit with a Raspberry Pi Pico W), deciding with the PC disconnected. Measured timings are under "What has been checked on real hardware" in [ksos](lib/ksos/README.md). |
| **The folder agent** (`ksagent/`) | Answers questions about a folder's files through a model server on the same machine, citing lines it checks | **Only against a stand-in model server**; no real model runs in CI |
| **The document editor** (`ksmd/`) | Prose, lists, formatting, calculating tables with resizable columns, images and included files, in a `.ksmd` source a person can read. Opens and saves a folder's files through its own server, built on kssrv, and opens a document on a double-click. | Runs in a browser with wasm32. Browser tests drive headless Chromium on Linux. Other browsers, a real input method editor (IME) and screen readers are untested. The double-click was checked by hand on Windows only. [ksmd](ksmd/README.md) lists what works and its limits. |

**The car demonstrates that the mechanism runs on a microcontroller.** It decides with a policy trained on the PC, and trains nothing while it drives ("The AI on bare metal" in [`lib/ksos/docs/DESIGN-rtos.md`](lib/ksos/docs/DESIGN-rtos.md)). [`lib/ksos/docs/TUTORIAL-bring-up.md`](lib/ksos/docs/TUTORIAL-bring-up.md) brings it up. It is a commercial car kit, not a passenger vehicle.

**Current work improves the existing parts** rather than adding features. [`docs/PLAN.md`](docs/PLAN.md) lists the remaining work by package.

### Where it is supported

**Only the first level is supported.** Each environment combines an operating system, a processor architecture and a C compiler, which processes KSPL’s output. "'Supported' means someone uses it" in [`docs/DESIGN-repository.md`](docs/DESIGN-repository.md) explains these levels.

| Level | What stands behind it | Environments |
| :-- | :-- | :-- |
| **Supported** | CI runs the gates: checks that can fail the build. Daily development also exposes problems that gates do not check. | Linux x86-64 (glibc) with clang, configured by [`.devcontainer/`](.devcontainer/). Windows x64 with MSYS2 UCRT64’s clang, which builds the released Windows `ksplc.exe`. |
| **Untested** | No tests run there. C99 output makes these environments possible, but none is confirmed. | macOS arm64 with Xcode’s clang: its code stays, and `make ci-macos` runs its gates by hand. No CI job runs it, and no release ships it. GCC. Windows x64 with LLVM’s clang targeting MSVC. MSVC’s `cl.exe` and `clang-cl`. Bare-metal C compilers without GNU C, such as Renesas CC-RX: gcc and clang build that C as such a compiler would, but none runs here. Clang older than version 22, the one the Linux image holds. Linux on arm64, on musl, or outside the image above. Intel Macs. Windows on Arm. 32-bit hosts. The BSDs. |

**A supported environment does not carry every package**: each package's row in [the table above](#-what-works-and-how-far) says how far it is confirmed. Which gate runs where is "What each platform runs" in [`docs/SPEC-gates.md`](docs/SPEC-gates.md).

## 📁 Repository layout

A package is a folder built and shipped as one unit, and its row links to its `README.md`. **A program stands at the top, as does `std`, which ships with the compiler. Every other library stands under `lib/`.**

| Directory / file | Description |
| :--- | :--- |
| **`ksplc/`** | The self-hosting compiler, the bootstrap seed (`seed.c`) and the canonical grammar `kspl.kspeg` ([entry point](ksplc/README.md) / [internal design](ksplc/docs/DESIGN-compiler.md)). |
| **`std/`** | The standard library, which the compiler itself depends on; flat, with no folders ([introduction](std/README.md) / [design policy](std/docs/DESIGN-core.md)). |
| **`ksmd/`** | The document editor: prose, calculating tables and included documents in its own `.ksmd` language, edited and saved through its own server, built on kssrv ([ksmd](ksmd/README.md)). |
| **`ksagent/`** | Answers questions about the files in one folder through a model server on your machine, citing and checking its lines ([introduction](ksagent/README.md) / [design](ksagent/docs/DESIGN-agent.md)). |
| **`lib/`** | The libraries: packages a program imports, one folder each. The compiler finds a library here with no setting ("The source of a package other than `std`" in [`ksplc/docs/SPEC-tools.md`](ksplc/docs/SPEC-tools.md)). |
| **`lib/ksai/`** | The KSPL-native AI engine: matrix computation, training, a tokenizer and weight files. Its `examples/` train and run models, including a server for ksagent, and `benches/` compares speed and energy with Python and C ([introduction](lib/ksai/README.md) / [design](lib/ksai/docs/DESIGN-learning.md)). |
| **`lib/kspeg/`** | A parser that directly executes a parsing expression grammar (PEG), KSPL’s grammar `ksplc/kspl.kspeg` included ([introduction](lib/kspeg/README.md) / [notation](lib/kspeg/docs/SPEC-notation.md)). |
| **`lib/ksdb/`** | Kanso DataBase, a device database with no dependencies: an append-only record on flash that survives power loss ([introduction](lib/ksdb/README.md) / [design](lib/ksdb/docs/DESIGN-storage.md)). |
| **`lib/kscrypt/`** | TLS and post-quantum keys and signatures over OpenSSL, a binding to an external C library, kept outside `std` so that `std` needs no other installation ([introduction](lib/kscrypt/README.md) / [design](lib/kscrypt/docs/DESIGN-bindings.md)). |
| **`lib/ksimage/`** | Image files, written from a program's pixels and read back into pixels: PNG today, compressed with zlib. It stands outside `std` as kscrypt does ([introduction](lib/ksimage/README.md) / [design](lib/ksimage/docs/DESIGN-png.md)). |
| **`lib/kssound/`** | Sounds made from a program's own recipes: tones, struck things, noise, strings and rooms. They are brought to one loudness and written as WAV files ([introduction](lib/kssound/README.md) / [design](lib/kssound/docs/DESIGN-sound.md)). |
| **`lib/kszip/`** | Zip files read and written in memory, as Word and Excel files need: one entry is unpacked, or replaced while the rest is copied. Every cap a zip bomb meets is set ([introduction](lib/kszip/README.md) / [design](lib/kszip/docs/DESIGN-zip.md)). |
| **`lib/ksxml/`** | XML read from memory, one event at a time or as a tree, with namespaces resolved, as Word's and Excel's parts need. The places it reports let a program change a part and copy the rest. It reads no DTD, so no entity can grow a document ([introduction](lib/ksxml/README.md) / [design](lib/ksxml/docs/DESIGN-xml.md)). |
| **`lib/ksoffice/`** | The parts of a Word or Excel file, found by their relationships, over kszip and ksxml. A program changes one part and keeps every other as it was ([introduction](lib/ksoffice/README.md) / [design](lib/ksoffice/docs/DESIGN-office.md)). |
| **`lib/kssrv/`** | Kanso Server, a server library on `std/net` and `std/http`. A program serves a folder, or its own page on this machine, through it. HTTPS stands in one file, so only a program that asks for it links OpenSSL ([introduction](lib/kssrv/README.md) / [design](lib/kssrv/docs/DESIGN-server.md)). |
| **`lib/kspanel/`** | A window for a native program, shown as a page in a browser that the program starts. It holds labels, buttons, fields, an image, a table, a log, tabs, menus and dialogs, and a test drives it with no browser ([introduction](lib/kspanel/README.md) / [design](lib/kspanel/docs/DESIGN-gui.md)). |
| **`lib/ksos/`** | Kanso OS, a lightweight real-time OS: one kernel on bare-metal microcontrollers and on Linux hosts ([introduction](lib/ksos/README.md) / [design](lib/ksos/docs/DESIGN-rtos.md)). |
| **`data/`** | The large files that Git ignores and `make clean` keeps: the downloaded models, and the weights made here that take long to make again ([entry point](data/README.md)). |
| **`docs/`** | Documents that cover the whole project, such as the [design rationale](docs/DESIGN-principles.md), [document rules](docs/SPEC-documents.md) and [remaining work](docs/PLAN.md). [`docs/README.md`](docs/README.md) lists their readers. |
| **`tests/`** | The tests that walk the whole repository or build a child process, such as the checks of the documents' rules. Each package's own tests stand in its own `tests/` ([entry point](tests/README.md)). |
| **`tools/`** | Programs that use more than one package: the CI's tools, document generators, and the launchers for ksmd and ksagent's chat ([entry point](tools/README.md)). |
| **`.vscode/`** | Editor settings, syntax highlighting for `.kspl` and `.kspeg`, and the Language Server Protocol (LSP) extension. |
| **`.github/`** | GitHub Actions: `ci.yml` and `release.yml` (per-OS binaries on a tag push). |
| **`.devcontainer/`** | The same environment for Dev Containers and Codespaces. |
| **`out/`** | Build artifacts: the programs a person runs at the top, and `gen/`, `test/`, `log/`, `tmp/` and target-specific `ksos_*/` inside ("What goes where in `out/`" in [`docs/DESIGN-repository.md`](docs/DESIGN-repository.md)). A package’s own `Makefile` builds into its own `out/`. `make clean` removes these output folders and nothing else. |
| **`Makefile`** | Bootstrapping and building. It loads `mk/` with `include`. How to use it is in [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md). |

## 📜 License

Kanso is published under the [MIT License](LICENSE.md).

Note: **Some files under `lib/ksos/`, `lib/ksai/` and `ksagent/` owe a notice to the work they follow.** Among them are the Raspberry Pi pico-sdk (BSD-3-Clause) and llama.cpp (MIT). [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md) lists each file with its notice. It also covers third-party artifacts that are not bundled, including Qwen weights and vendor materials.

## 📖 Further reading

A document’s name identifies its kind: `TUTORIAL-` teaches, `HOWTO-` gives task instructions, `SPEC-` defines rules, and `DESIGN` explains their reasons ("Document naming" in [`docs/SPEC-documents.md`](docs/SPEC-documents.md)).

| Document | What it is for | Who reads it |
| :-- | :-- | :-- |
| [`docs/TUTORIAL-programming-language.md`](docs/TUTORIAL-programming-language.md) | Learning KSPL by walking through one small program, one declaration at a time | Whoever knows another language and starts with KSPL |
| [`docs/TUTORIAL-kspl-for-c-programmers.md`](docs/TUTORIAL-kspl-for-c-programmers.md) | Learning KSPL by what C already does: each step shows the C, then the KSPL, then what differs | Whoever knows C well and starts with KSPL |
| [`docs/HOWTO-port-a-python-tool.md`](docs/HOWTO-port-a-python-tool.md) | Writing a small tool: strings, lists, dictionaries, files and the command line, each beside its Python form | Whoever has read a tutorial and writes a first program |
| [`docs/SPEC-programming-language.md`](docs/SPEC-programming-language.md) | The language, rule by rule. Its Appendix A lists the habits from other languages that KSPL refuses | Whoever writes KSPL and needs a rule exactly |
| [`ksagent/docs/TUTORIAL-ask-about-your-files.md`](ksagent/docs/TUTORIAL-ask-about-your-files.md) | Asking questions about a folder of Word, Excel and text files, with a model on your own computer | Whoever wants answers from their own documents, with the sources checked |
| [`docs/README.md`](docs/README.md) | Every document that belongs to no single package, and who each is for: the tutorial, the language specification, building from source and changing Kanso | Whoever writes KSPL, builds it or changes Kanso |
| Each package's `README.md` | That package's entry point, linked from its row in "Repository layout" above | Whoever uses or changes that package |
