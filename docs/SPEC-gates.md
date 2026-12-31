# The specification for the gates

This file says what CI runs, what every gate promises, and what the checks count. CI (continuous integration) is the automatic build-and-test run on GitHub's machines. "Gate" is defined in "Terms of art" in [`SPEC-documents.md`](SPEC-documents.md). How to run the gates yourself is in [`HOWTO-build.md`](HOWTO-build.md).

## How CI runs

CI runs the gates on Linux and Windows (`.github/workflows/ci.yml`): four jobs on Linux, and two on Windows. Each job runs one *section* of the gates, and the chart in "How the gates are arranged" below shows them. **No job runs macOS, and no release ships for it**: nobody maintains it now. `make ci-macos` stays, so a person on a Mac can run its set by hand, and the macOS column below says what that set holds. "What each platform runs" below says which job runs which gate. It is written from the gates' table, so it names every gate.

**CI runs only once a week, on Saturday evening in UTC (`cron` in `.github/workflows/ci.yml`), and when someone launches it by hand from the Actions screen.** So "CI is green" does not mean a given commit is green. After 60 days with no activity, GitHub stops the scheduled run; re-enable it from the Actions screen.

**Each job names its runner by the image's version** (`ubuntu-24.04`, `windows-2025`), never by a `-latest` label. GitHub moves a `-latest` label on its own schedule, so a round could turn red with no commit behind it. `make test-conventions` refuses `-latest` in a workflow (`tests/support/conventions_ci.kspl`). Dependabot does not propose the next image: edit both workflows by hand, and start `ci.yml` on that branch.

**Each outside action is named by its 40-hex commit, and the Linux image's base by its `@sha256:` digest.** Whoever holds an action's repository can move a tag to other code, and the next round would run it with the round's token. A comment after the hash names the release (`@<hash> # v7.0.1`). A local action (`./`) comes with the commit, so it needs none. `make test-conventions` refuses an action or a base image named any other way (`tests/support/conventions_ci.kspl`). Dependabot proposes the next hash.

**Two parts of a runner still float, by choice**:

* **The Linux image's packages.** `.devcontainer/Dockerfile` pins its base image by digest, but `apt-get` takes each package as Ubuntu's archive holds it that day. The image is rebuilt only when the Dockerfile changes.
* **The Windows jobs' MSYS2 packages** (`tools/msys2-packages.txt`) come as MSYS2's repository holds them that day; pinning would mean naming every package file by hand. A Windows round that turns red with no commit behind it is read against the job's log of what was installed.

**A manual launch can choose which jobs run.** "Run workflow" shows a checkbox per job, all ticked by default. An unticked job starts no runner and is not billed. GitHub bills each job's wall-clock time, rounded up to the minute, times the runner's factor:

| Job (its checkbox) | Platform | Factor on each minute |
| :-- | :-- | :-- |
| `linux` | Linux | ×1 |
| `windows-ucrt64` | Windows, in MSYS2's UCRT64 environment | ×2 |

A green run with a job unticked covers only the jobs that ran. A scheduled run runs every job (`inputs` is empty).

**Every job in `.github/workflows/ci.yml` and `.github/workflows/release.yml` states `timeout-minutes:`.** Without one, GitHub waits 360 minutes, so one hung test bills six hours of the runner. Each value is about three times the job's longest recent run, so a slow runner or the image's rebuild still fits. Raise it when a job's runs grow toward it. **Each value in `ci.yml` also stays above a gate's own cap (below) by about the time the job's other gates take.** So a hung gate is stopped and named before the job is cancelled.

**Every gate has a time cap of its own, inside the job's** (`CI_GATE_CAP` in `mk/ci.mk`, in seconds; its comment gives its value and why). A gate past its cap is stopped with every process it started, and its log ends `# gate <gate> ran over <N> s and was stopped`. The round goes on unless `STOP=1` ends it. On a slow machine, raise it (`make ci CI_GATE_CAP=3600`).

Caution: **When adding a job, give it `timeout-minutes:`, an input of the same name, and an `if:` that reads that input.** Without `timeout-minutes:`, the job falls back to the 360 minutes silently. The input alone is a checkbox with no effect, and the job alone runs whatever is ticked. `make test-conventions` checks that the inputs and the jobs match.

## How a run is read

**Every gate ends with one verdict line**, in one notation for all gates, starting at the head of the line.

| Line | Meaning |
| --- | --- |
| `RESULT: ALL PASS[ (breakdown)]` | At least one check ran, and everything passed; the parentheses hold a breakdown such as a count. A run that reported no check fails instead, with `no check ran` (`finish` in `std/verdict.kspl`) |
| `RESULT: SOME FAILED (count)[ -> name]` | It failed |
| `RESULT: TO LOOK AT (count)[ -> name]` | Nothing failed, but a person must decide some checks (`verdict.look`). The exit code is 0. No gate prints it, and CI fails a gate that does |
| `RESULT: SKIPPED (reason)` | It passed silently, for want of a tool or the like |

CI looks for `RESULT: ALL PASS`, or `RESULT: SKIPPED` from a gate skipped whole (`said_verdict` in `tools/ci_gates.kspl`), which passes only where a row of `EXPECTED_SKIPS` holds its reason.

Caution: **When adding a gate, make it print one line in this notation.** A notation per gate needs a reader per gate on the CI side, and a bug in such a reader stays green.

**Do not begin anything but a verdict with `RESULT:`.** Other lines take their own word (`finish` and `run_child` in `std/verdict.kspl`):

| A line that starts with | Holds |
| :-- | :-- |
| `RESULT:` | The gate's verdict, and nothing else |
| `OUTPUT:` | The path of a built file |
| `NOTE:` | A refusal along the way, or a child that took three quarters of its time cap |

**One gate's full log is in the run's Artifacts**, since the screen's log merges a whole job. `tools/ci.kspl` writes each gate's log to `out/log/ci/<name>.log`. The workflow uploads it as `log-<job>-<section>`, on a failing run too (`if:always()`).

**The log's tail lists the gates that ran and the seconds each took** (`gate seconds:` is the total), read from `out/log/ci/` itself. A gate that passed on an expected SKIP stays `PASS`, with the count of its `SKIP` lines beside it. Examples are `test-ksos-link` off Linux, and `test-ship`'s run under Wine on Linux.

**A browser gate's log lists its sections' seconds before its verdict.** `test-ksmd-browser`, both halves of `test-ksagent-chat` and `test-kspanel-browser` print their fifteen slowest sections, then a total (`sectionTimes` in `ksmd/tests/browser/times.mjs`):

```
# section seconds, slowest first (the 15 slowest of 187; tabs, wait and quiet are parts of a section's seconds, and rest is what is left):
#     20.4s    11 checks  tabs   0.4  wait  19.8  quiet   0.2  rest   0.1  served watched
#      8.9s     1 checks  tabs   2.1  wait   1.0  quiet   5.7  rest   0.0  served manyTabs
# section wall total: 229.0s, 1516 checks in 187 sections (tabs 37.2s, wait 75.1s, quiet 67.9s)
```

| Column | The seconds of |
| :-- | :-- |
| `tabs` | A tab opened or closed, a page loaded, and the browser's start |
| `wait` | A wait for a state of the page, or for a time |
| `quiet` | The wait after each key or press, until the page is quiet |
| `rest` | What is left: the other calls to the page, the work in Node, and a wait a section wrote by hand |

* **Each line starts with `#`**, so no reader takes one for a verdict.
* **Every section is in a file under `out/log/suite/`**, beside the suites' times: `ksmd-browser-sections.times`, `ksagent-chat-launch-sections.times`, `ksagent-chat-page-sections.times`, `kspanel-browser-sections.times`, `kspanel-bench-sections.times`, and one for each extract suite, such as `extract-rest-sections.times`. The workflow uploads them with the gates' logs.
* **The seconds decide nothing.** They are recorded so that a section's cost is judged on a number ("No fixed time bound in a test").

**An extract suite lists each package's seconds the same way**, one section for each package, before its verdict (`write_times` in `tests/support/extract.kspl`). A row holds the wall seconds alone. Where a suite checks more than one package, they run side by side, so the total is more than the suite's own wall time.

**A round with a fallen gate ends with `# why it failed:`**: each cause on a line opening with the gate's name, then the path of its log. The causes come from the gate's log (`causes` in `tools/ci_gates.kspl`), in this order, each once, up to `CAUSES_SHOWN`:

| A line of the log that | Is shown |
| :-- | :-- |
| Is the runner's own `# gate <gate> ran over <N> s and was stopped`, naming this gate | As it is |
| Starts with `panic: ` | As it is |
| Starts with `FAIL ` or `[FAIL]` | As it is |
| Holds `SKIP`, and no row of `EXPECTED_SKIPS` holds it for the platform | After `UNEXPECTED`; the round's last line says to bring the tool back, or add the row |
| Starts with `RESULT: SOME FAILED` | As it is |
| Holds make's `*** [`, which names the target that stopped | As it is, in the language make prints in |

**Where none of the first five is found, the log's last lines follow**, each after `| `. A gate that printed no `RESULT: ALL PASS` it owed says `NO VERDICT` first. On GitHub, the first cause is the gate's error mark.

### Ending a round at the first fall

**`make ci STOP=1` ends the round at the first gate that fails**, for a quicker answer while you work; it is not the verdict for a push. By default only a gate with `stops` in `tools/ci_gates.kspl` (the self-host) ends a round, since the later gates build on it. CI's jobs never set it.

**With `STOP=1`, the gates that fail most often for their time run first.** The gates with `stops` come first, then those with `early`, then the rest, each part in the table's order. `early` marks `lint`, `surface` and `suites_text`. Why those three is "Where CI's time goes, and what shrinks it" in [`DESIGN-repository.md`](DESIGN-repository.md).

**A round that ends early says so in its last two lines**, after the list of the gates that ran:

```
# not run (23): debug_tools, suites_a, …
# ended early at lint: STOP=1 ends the round at the first gate that fails, so this round is not a full verdict
```

A gate that did not run is never shown as `PASS`, and the round returns failure. A round the self-host's fall ended prints the same two lines with its own reason.

## How the gates are arranged

**Which gates run, and in which job, is one table: `GATES` in `tools/ci_gates.kspl`.** Each make target below only names its set, and the seed runs the table, so a compiler under check never decides what is checked. So to change which gates run, fix the table, not `ci.yml`.

| Target | What it runs |
| :-- | :-- |
| `ci` | Every gate this host can answer, for a person checking all on one machine. Linux: `ci-shard-a`, `ci-shard-b`, `ci-shard-linux` and `ci-shard-linux-race`; Windows and macOS: those too, but for the gates that cannot answer there |
| `ci-shard-a`, `ci-shard-b` | The two shared sections the Linux and Windows jobs run. A gate marked `linux_only` runs only in the Linux job of its section |
| `ci-shard-linux` | Most of the gates that only Linux runs, `test-sanitize` among them; it refuses to run elsewhere |
| `ci-shard-linux-race` | `test-race`, and the rest of the gates that only Linux runs; it refuses to run elsewhere |
| `quick` | About a minute's checks on any change, side by side: names and links, conventions, layout, lint, and each generated page or record. It then names the other gates the changed files need, and says where the full `ci` is needed. It is no verdict for a push. Its list is `QUICK_GATES` in `mk/ci.mk`, not `GATES` |
| `ci-macos` | The macOS set, run by hand on a Mac: what differs on macOS. No CI job runs it |

**`make ci` needs no Docker anywhere.** The Linux-only section's tools (the sanitizers, QEMU and the rest) are in the dev container's image, with a browser. Off Linux, `make ci` uses the ones the machine has. macOS also needs GNU make 4 (`brew install make`); the runner selects `gmake` when available.

**`make ci` checks as much as one machine can.** CI runs a check that cannot differ by platform on Linux alone; `make ci` runs it on your Windows or macOS machine too. It leaves out three gates where they cannot give a true answer, and one whose answer another gate gives (`Gate.not_on` in `tools/ci_gates.kspl`):

* `test-ksos-posix` on Windows: the POSIX port switches tasks with ucontext, which Windows does not have.
* `test-ksmd-desktop` on Windows and macOS: a `.desktop` entry is what Linux desktops read.
* `perf-log` on Windows and macOS: its baselines were measured on Linux CI's hardware (note 16).
* `LLVM=1 debug` on Linux: `test-sanitize` builds the same tests through LLVM there (note 28).

It also leaves out macOS's stand-ins for the copied packages (`debug`, `run` and the rest), since `test-extract` tests the same packages from their copies.

**In `make ci`, a SKIP passes, and the round lists each one last** under `# not checked on this machine`, so you know what to install. Caution: **Some gates fail rather than skip when their tool is missing** (`test-blas` without OpenBLAS); read such a failure as "not checked here". On Windows, `tools/msys2-packages-full.txt` lists every tool these gates use ("The environment for each platform" in [`HOWTO-build.md`](HOWTO-build.md)).

**A running gate prints its name, elapsed time and log path every fifteen seconds.** Each gate's record carries its platform, so a Linux log read on Windows keeps Linux's expected skips.

The chart shows one run, from the workflow down to the logs.

```mermaid
flowchart TD
    W["ci.yml"] --> LX["linux: four jobs in parallel, a section each<br/>ci-shard-a<br/>ci-shard-b<br/>ci-shard-linux<br/>ci-shard-linux-race"]
    W --> WN["windows-ucrt64: two jobs in parallel, a section each<br/>ci-shard-a<br/>ci-shard-b"]
    LX --> T["the seed reads the table<br/>gates in tools/ci_gates.kspl"]
    WN --> T
    T --> G["the gates run one after another;<br/>each ends with one RESULT line"]
    G --> O["each gate's log, out/log/ci/name.log,<br/>uploaded to the run's Artifacts"]
```

**The gates that only Linux runs are dealt over the four Linux jobs**, so the four end at about the same time. Most stand in `ci-shard-linux`. **`test-race` stands in `ci-shard-linux-race`, apart from `test-sanitize`.** `test-sanitize` takes longer, so the other long gates of Linux alone stand with `test-race`. A few stand in a shared section instead, marked `linux_only` in the table (`Gate.linux_only` in `tools/ci_gates.kspl`), and the Windows job of that section leaves them out. Why the two sanitizer gates stay apart is "Where CI's time goes, and what shrinks it" in [`DESIGN-repository.md`](DESIGN-repository.md). It also says why a move between the Linux jobs costs nothing.

**The common gates run as two sections, in parallel, as separate jobs.** The two hold no difference in importance; their gates are dealt so they take about as long. The Linux column of "What each platform runs" names each gate's section. Why each browser gate stands where it does is "Where CI's time goes, and what shrinks it" in [`DESIGN-repository.md`](DESIGN-repository.md). `SUITES_B` in `mk/test.mk` assigns the root suites. The compiler's extraction checks deal its suite list between the jobs, longest first, in opposite directions for successive pairs. They use separate copies and scratch folders, and `make test-extract-ksplc` runs both shares. std's copy (`extract-std`) runs in job b, and every other package's copy (`extract-rest`) in job a. The number of sections is set by the job start-ups that can be paid for.

**"Everything ran" rests on a chain of three checks**, since a job sees only its own section:

1. Every set refuses to start while a gate of the table is in no set.
2. `make test-conventions` checks that every section is in the `.yml`'s matrix (`tests/support/conventions_ci.kspl`).
3. GitHub checks that each job is green.

**Do not remove `fail-fast: false`**: without it the first failing job cancels the rest, and their results are lost.

**The gates run one after another, in the table's order, each with the machine to itself.** Another gate's load would slow a gate that spreads its own work over the cores, such as `test-race`, and can upset a browser's timing. Inside a gate whose `par` in `tools/ci_gates.kspl` is `parallel` or `synced`, the items run in parallel (`-j<jobs>`). `lint` / `test-suites` / `test-ksos-link` / `test-ksos-posix` / `test-ksos-qemu` each split into one target per item, so a failing item is named by its target.

**Every demo run of `test-ksos-posix` and `test-ksos-qemu` has two time caps** in `lib/ksos/Makefile`. CPU time stops a run that spins (`KSOS_RUN_CAP`), and the clock one blocked on nothing (`KSOS_WALL_CAP`). Past either, it fails with `[FAIL] … it hung`. `test-ksos-posix` first checks that a run spinning for ever, and one blocked for ever, are stopped that way. **Windows has no CPU-time limit**, so there the clock alone stops a run, and `test-ksos-qemu` says so in one SKIP line.

**Such a demo run passes only on three things at once** (`ksos_run_gate` in `lib/ksos/Makefile`):

* it exits with 0;
* its log holds no failure mark (`[FAIL]`, `RESULT: SOME FAILED`);
* **its log holds a `RESULT: ALL PASS` line**, which a demo prints only once its checks have run.

**Items that hold a fixed resource are listed as serial** (`KSOS_QEMU_SERIAL_DEMOS` / `KSOS_POSIX_SERIAL_DEMOS` in `lib/ksos/Makefile`; their comments say which resources).

## What each platform runs

**The table is written from the gates' table, `GATES` in `tools/ci_gates.kspl`, by `make ci-table`.** Do not edit it here: change the gate's row, then run `make ci-table`. `make test-conventions` fails while the two differ.

**The macOS column says what `make ci-macos` runs on a Mac.** **The other columns say what CI runs, not what passed**: ✅ runs, ➖ does not, and a note number points at the note below. The Linux column names the job. "In `test-extract`" means the check runs there as part of its package's copy, which macOS does not test. A ➖ in the macOS column with no note is note 2. The Linux job runs in an image built from `.devcontainer/Dockerfile`, cached at `ghcr.io/<owner>/<repository>/devcontainer` (`imageName` in `.github/workflows/ci.yml`). Only a run on main writes the cache. The first run after the Dockerfile changes rebuilds it, several minutes longer.

| Gate | What it checks | Linux | Windows | macOS, by hand | Note |
| :-- | :-- | :-- | :-: | :-: | :-- |
| `self-host` | self-hosting through the C backend: stage1 and stage2 emit the same C | ✅ `ci-shard-a` | ✅ | ✅ | |
| `debug` | every package's tests in one program, but those note 27 names | ✅ in `test-extract` | ✅ in `test-extract` | ✅ | note 27 |
| `debug-tools` | the tests of `tools/`, the one folder of tests without a `Makefile` | ✅ `ci-shard-b` | ➖ | ➖ | note 27 |
| `lint` | static analysis of every entry point; ksai's tests again with `#cfg(blas)` on | ✅ `ci-shard-b` | ➖ | ➖ | note 26 |
| `test-suites-a` | half A of the regression suites (`SUITES_A` in `mk/test.mk`) | ✅ `ci-shard-a` | ✅ | ➖ | |
| `test-ksos-link test-llvm-abi` | bare-metal linking, `test-ksos-ramtext` first; the calling conventions agree in the IR | ✅ `ci-shard-a` | ✅ | ➖ | note 6 |
| `test-seed-sum` | the seed was re-baked after the last compiler change (`ksplc/seed.sum`) | ✅ `ci-shard-linux` | ➖ | ➖ | note 26 |
| `test-freestanding-math` | the math functions without an OS answer as the hosted ones | ✅ `ci-shard-a` | ✅ | ✅ | note 3 |
| `test-simd` | the loops that should vectorize are vectorized | ✅ `ci-shard-a` | ✅ | ✅ | |
| `test-surface` | the published API matches its record | ✅ `ci-shard-linux` | ➖ | ➖ | note 26 |
| `test-docs` | each of the language's tutorials matches its program and output | ✅ `ci-shard-linux` | ➖ | ➖ | note 26 |
| `test-suites-b` | half B of the regression suites (`SUITES_B` in `mk/test.mk`) | ✅ `ci-shard-b` | ✅ | ➖ | |
| `test-suites-text` | the suites that read the tree's text (`SUITES_TEXT` in `mk/test.mk`) | ✅ `ci-shard-linux-race` | ➖ | ➖ | note 26 |
| `run` | the AI engine, a smoke test | ✅ in `test-extract` | ✅ in `test-extract` | ✅ | note 25 |
| `LLVM=1 self-host` | self-hosting through the LLVM backend | ✅ `ci-shard-b` | ✅ | ✅ | |
| `LLVM=1 debug` | the tests of `debug`, built through the LLVM backend | ➖ | ✅ | ✅ | note 28 |
| `perf-log` | peak memory, the tree types' sizes and counted instructions | ✅ `ci-shard-linux` | ➖ | ➖ | note 16 |
| `test-lsp` | the language server, on ksplc's folder as its workspace | ✅ in `test-extract` | ✅ in `test-extract` | ✅ | |
| `test-negative` | the programs ksplc must refuse fail with the expected error | ✅ in `test-extract` | ✅ in `test-extract` | ✅ | |
| `test-equiv` | a program built on the C and the LLVM backend runs alike | ✅ in `test-extract` | ✅ in `test-extract` | ✅ | note 1 |
| `test-emit-runtime` | `ksplc emit-runtime` writes the runtime the generated C holds | ✅ in `test-extract` | ✅ in `test-extract` | ✅ | note 4 |
| `test-ksos-posix` | ksos's demos on the POSIX host port | ✅ `ci-shard-linux-race` | ➖ | ➖ | note 5 |
| `test-ksos-qemu` | ksos's bare-metal demos under QEMU | ✅ `ci-shard-linux-race` | ➖ | ➖ | note 7 |
| `test-ksmd-browser` | ksmd's page edited in a browser and served by ksmd's server; axe-core on it | ✅ `ci-shard-b` | ✅ | ➖ | note 31 |
| `test-ksmd-desktop KSMD_REQUIRE_DESKTOP=1` | the `.desktop` entry `make ksmd` writes is valid, starts its program and installs | ✅ `ci-shard-linux` | ➖ | ➖ | note 23 |
| `test-ksmd-open` | the ksmd launcher | ✅ `ci-shard-a` | ➖ | ➖ | note 32 |
| `test-ksagent-chat` | the launcher's model server, then ksagent's chat page in a browser; axe-core on it | ✅ `ci-shard-a` | ✅ | ➖ | note 33 |
| `test-kspanel-browser` | kspanel's examples and a fixture, each used through its page in a browser; axe-core on them | ✅ `ci-shard-b` | ✅ | ➖ | note 37 |
| `test-blas` | ksai's unit tests with `BLAS=1` | ✅ `ci-shard-linux` | ➖ | ➖ | note 15 |
| `test-race` | no data race that the tests reach, under ThreadSanitizer | ✅ `ci-shard-linux-race` | ➖ | ➖ | note 17 |
| `test-sanitize` | the packages' tests are clean under the memory and undefined-behaviour sanitizers | ✅ `ci-shard-linux` | ➖ | ➖ | note 29 |
| `test-holes` | each known way to break memory or threads keeps its verdict | ✅ `ci-shard-linux-race` | ➖ | ➖ | note 34 |
| `test-random-equiv` | generated programs run alike on every build, and print what they were written to | ✅ `ci-shard-linux-race` | ➖ | ➖ | note 35 |

**A suite runs where the gate that holds it runs.** `test-suites-a`, `test-suites-b` and `test-suites-text` deal out `SUITES` in `mk/test.mk`. So every suite runs on Linux and Windows, except those of `SUITES_TEXT`, which run on Linux alone (note 26).

* **`test-extract` is one of those suites.** It tests every package with a `Makefile` from a copy of its folder alone: its own `make test`, and its `test-fuzz` on a fixed seed. kscrypt's, ksimage's, kszip's and ksoffice's tests run only there (note 27).
* **The compiler's own suites run from copies.** On Linux and ucrt64, the two compiler extraction shares copy ksplc's folder alone, rebuild the compiler there, and split `SUITES` in `ksplc/Makefile` between them. The core share also runs the copy's unit tests and fuzzing. It checks that the copy does not build without its `ksplc.toml`.
* **On a Mac, `ci-macos` runs only the suites with a gate of their own** (`test-lsp`, `test-negative`, `test-equiv` and `test-emit-runtime`), from the repository.
* **Some suites check less on one platform.** The notes say where: `debug-line` (note 10), `split` (note 11), `ast-cache` (note 12), `broken-pipe` (note 14), kscrypt's tests (note 18), `ship` (note 19), the fuzzers (note 21), `cli` (note 22), `layout-targets` (note 24) and `server-claims` (note 36).
* **One check runs in no CI job**: `self-host-ship` (note 20).

**The lint gate passes only when `ksplc lint` exits with 0 and its tally counts 0 of every kind, hints included.** It analyses every entry point in `LINT_TARGETS` in `mk/lint.mk`, each with every file it reads. A source with a line opening `fn main(` outside a string is one; `mk/lint.mk` names the rest by hand. A generic is analysed only where it is instantiated. So code that only one entry point instantiates escapes the gate unless that file is an entry point (`tests/debug/main.kspl`, say). `make test-lint-gate` checks two files that must each make `make lint` exit non-zero. One holds one information diagnostic. The other holds ten errors, and its tally ends in the clean tally's text.

### Gates that pass silently where a tool is missing

**Some gates need a tool or a library that not every machine has. Without it, the gate says `SKIP` and passes silently.** **In a CI job, a SKIP that its platform does not expect fails its gate.** `make ci` on your machine passes it, and lists it last. `EXPECTED_SKIPS` in `tools/ci_gates.kspl` holds, per platform, the reasons a round can skip for. So a runner that loses a tool fails rather than going green. **`make test-conventions` holds every reason the tree can print against those rows** (`tests/support/conventions_skip.kspl`), before a platform meets it. The devcontainer holds every tool below.

| Gate | What it needs | Required on Linux by | Without it, unchecked |
| :-- | :-- | :-- | :-- |
| `test-ksos-link` (note 6) | The `arm-none-eabi` toolchain | `KSOS_REQUIRE_ARM` | That ksos's bare-metal demos link (on Linux, the RP2040 ones), and that each window function sits in RAM. It prints `SKIPPED (no ARM toolchain)`, as on ucrt64 |
| `test-ship`'s part on a Cortex-M0, in `test-extract` (note 19) | The `arm-none-eabi` toolchain and `qemu-system-arm` | `KSOS_REQUIRE_ARM` | That a bare-metal part built by a board's own gcc runs |
| `test-ksmd-browser` (note 31), `test-ksagent-chat` (note 33) and `test-kspanel-browser` (note 37) | A Chromium: the image's pinned amd64 build, or one on `PATH` that is not a snap. Windows takes Chrome from its usual folders. All three take the one `ksmd/Makefile` finds | `KSMD_REQUIRE_BROWSER`, for each gate run alone too. CI's Windows job sets it as well | ksmd's editing page in a browser, served by `kssrv --local`, ksagent's chat page, and a kspanel program's window. Each prints `SKIPPED (no browser - see docs/SPEC-gates.md)` |
| `test-race` (note 17) and `test-holes` (note 34) | Clang's ThreadSanitizer runtime | `KANSO_REQUIRE_TSAN` | Data races that the tests of the programs that start threads reach. Windows has no ThreadSanitizer, so ucrt64 does not run it |
| `test-sanitize` (note 29), `test-holes` (note 34) and `test-random-equiv` (note 35) | Clang's address, leak and undefined-behaviour sanitizer runtimes (`libclang-rt-<version>-dev`) | `KANSO_REQUIRE_ASAN` | Memory errors and undefined behaviour in the packages' tests and in generated programs. ucrt64's clang holds no address sanitizer |
| The fuzzers of std, kssrv, ksai, ksos, ksmd, kspeg, ksdb, kscrypt, ksimage, kssound, ksoffice, kszip and ksxml, in `test-extract` (note 21) | Clang's address sanitizer runtime | `KANSO_REQUIRE_ASAN` | A read past the end, since the fuzzing runs on a plain build, as on ucrt64 |
| `test-c-warnings`, `test-equiv`, `test-random-equiv` and `test-stack-frame` | Both gcc and clang: each warns about code the other passes, and fills in what C leaves open its own way. gcc alone reports the frames `test-stack-frame` measures | `KANSO_REQUIRE_BOTH_CC` | The generated C under the missing family: its warnings, and that it means the same. The windows-ucrt64 runner installs clang alone |
| kscrypt's own tests, in `test-extract` and `test-race` (note 18), and its fuzzer, in `test-extract` | OpenSSL (`libssl-dev`) | `KSCRYPT_REQUIRE_LIBS` | The binding, linked and run, as on macOS. kssrv's tests, `serve_folder` and ksagent do not build at all without it |
| `cli`'s two cases on a cache folder (note 22) | Root, or `sudo` without a password, to hand a folder to another user | `KANSO_REQUIRE_CHOWN` | That ksplc refuses a cache folder another user owns. Windows runs neither case |
| `test-ship`'s Windows half, in `test-extract` (note 19) | `x86_64-w64-mingw32-gcc` and its `ar` (`gcc-mingw-w64-x86-64-win32`), and Wine to run the result | `KANSO_REQUIRE_MINGW`, for the cross compiler alone. The image leaves Wine out for its size | That the shipped libraries build and link for Windows, static and DLL. A green Linux run has not run them |
| `test-ksmd-desktop` (note 23) | `desktop-file-validate`, `update-desktop-database` (`desktop-file-utils`), `update-mime-database` (`shared-mime-info`), `gio` (`libglib2.0-bin`) | The gate's row sets `KSMD_REQUIRE_DESKTOP=1` | The part whose tool is missing |
| `test-layout-targets`'s wasm32 run (note 24) | `wasm-ld`, `node` and clang's wasm32 builtins (`libclang-rt-<version>-dev-wasm32`) | No switch: the image holds them | The wasm32 run; the C checks for every machine still run |
| `pytools`, in `test-suites-text` | `python3`, and `numpy` for ksai's weight tools | No switch: no row holds its SKIP, so every round that lacks `numpy` fails | The Python tools' self-tests. Without `python3` they fail rather than skip |
| `test-vscode`'s run of the extension's client side | `node` | No switch: the image holds it | That run; the checks on the extension's files still run |
| std's two tests over the IPv6 loopback (`std/tests/net_test.kspl`) | `::1` on the loopback | No switch (below) | Those two tests. A Mac and the Windows runner have `::1` |

**A kernel with no IPv6 at all (`ipv6.disable=1`) stays an expected skip, on Linux alone.** Docker gives a container's loopback `::1` unless IPv6 is turned off. No image or container option changes the host's kernel. The test asks the kernel (`/proc/sys/net/ipv6`), not `std/net` under test.

### The switches that require a tool

**On Linux each switch in the table above is 1, so a gate whose tool is missing fails rather than skips.** CI's Linux image holds every one of these tools, so a skip there would mean that the image lost one. On macOS and Windows each is 0, and the gate says `SKIP`. They are set in one place, `REQUIRE_SWITCHES` in `mk/test.mk`, and each reads `0` or `1` alone. Any other value stops `make`, since reading it as "not 1" would turn the requirement off silently.

**On a Linux machine of your own that lacks a tool, set its switch to 0** (`make ci KANSO_REQUIRE_CHOWN=0`, or in the environment). The gate then skips, and `make ci` lets that skip through (`SWITCH_SKIPS` in `tools/ci_gates.kspl`). **Such a round is not CI's verdict**, so it ends by naming each switch turned off. CI's Linux job never turns one off. Every failure a switch causes names the switch and the `=0` that turns it off.

`KSMD_REQUIRE_DESKTOP` is not a switch of this kind: only the gate's row in `ci-shard-linux` sets it. `make ksmd` checks its desktop entry too, and needs none of these tools for it.

A tool with no switch and no Linux row of `EXPECTED_SKIPS` (`wasm-ld` and `node`, say) has no way off. CI's Linux job fails where it is missing, since only the image is promised to hold it; `make ci` lists the skip last. The devcontainer (`.devcontainer/`) gives every tool at once.

### The notes

The suite a note names says what it checks in its opening comment; a note adds why a platform runs it or not. A number that is missing belonged to a gate that is gone.

* **note 1**: `test-equiv` has no platform branch, so macOS runs it too, beside `self-host` / `debug` under `LLVM=1`.
* **note 2**: `ci-macos` runs only what is worth running on real macOS hardware (`Gate.macos` in `tools/ci_gates.kspl`); the rest is judged not to depend on the platform.
* **note 3**: on macOS, `ld64` drops unused code with `-dead_strip` (`GC_SECTIONS_FLAG`), and Mach-O needs the "segment,section" form for `#section("...")` (`KSPL_SECTION` in `ksplc/gen/runtime/core.h`). **Such differences show only when a gate runs on real hardware.**
* **note 4**: a program built by the LLVM backend holds no runtime; `ksplc emit-runtime` writes it as a separate C file to link with. A runtime of another ksplc version must not link silently. So the runtime ends with an empty function named after a hash of its source (`kspl_runtime_abi_` and 16 hex digits), which `main` calls first. The gate checks that a runtime with that function renamed fails to link. Each platform's own linker resolves the symbol, so each platform runs it.
* **note 5**: `test-ksos-posix` runs demos of ksos's POSIX host port, which runs ksos's tasks inside one Linux process, switching with ucontext. **Nothing else exercises the host-side port layer or task liveness management.** It needs `<ucontext.h>`, which Windows lacks and macOS deprecates, so it is Linux-only.
  * A demo joins its gate by its file alone (`KSOS_POSIX_TEMPLATED` in `lib/ksos/Makefile`). `KSOS_CM_DEMOS`, `KSOS_NRF51_DEMOS` and `KSOS_RP2040_DEMOS` come from their folders the same way. `KSOS_CM0_DEMOS` is written by hand; its comment says which demos fit the Cortex-M0.
* **note 6**: `test-ksos-link` links ksos's bare-metal demos under `lib/ksos/demo/<port>/` (`demo_stems` in `lib/ksos/Makefile`). **On Linux it links only the RP2040 demos**, which QEMU does not model. There `test-ksos-qemu` builds every Cortex-M and nRF51 demo with the same flags and linker script. On Windows and macOS, where `test-ksos-qemu` does not run, it links every port's demos. It needs the `arm-none-eabi` toolchain, whose libgcc defines soft-float and 64-bit integer division. **`test-ksos-ramtext` runs first, as its prerequisite**, so the two are green or absent together. It checks that each window function sits in RAM rather than flash (`rp2040_flash_in_window`, `rp2040_ws2812_send_window`). Such a function must finish within a tight deadline, or run while flash cannot be read. In flash it links fine and freezes only on the real chip. The windows-ucrt64 runner holds no ARM toolchain, so there the gate says `SKIPPED`.
* **note 7**: `test-ksos-qemu` runs ksos's bare-metal demos under `qemu-system-arm` on two boards. `mps2-an385` (a Cortex-M3) runs `lib/ksos/port/cortex_m/`. `microbit` (a Cortex-M0) runs `lib/ksos/port/cortex_m0/`, the CPU layer of the RP2040, which QEMU does not model. A demo ends QEMU by semihosting, which says only "it ended" or "it failed" (exit 1). The Windows runner has no qemu, and `ci-macos` leaves the gate out.
* **note 10**: `ksplc/tests/suite/debug_line_test.kspl` has two tiers. The first, a text comparison of the generated C's `#line`, runs everywhere. **The second tier is Linux-only**: the `.kspl` name must survive in an executable built with `-g`. Compiling and linking in one command, macOS leaves the DWARF in the `.o` / `.dSYM`, and Windows (MSYS2) is unverified. The LLVM backend emits no debug information.
  * Before widening it, confirm **both directions** on the platform's real hardware: the name appears with `-g` and disappears without. Without that contrast the check goes green while inspecting nothing.
* **note 11**: `ksplc/tests/suite/split_test.kspl` has no platform branch (`harness_build.build_exe` asks `ksplc info link-libs` for the libraries). Splitting is C-backend-only.
* **note 12**: `ksplc/tests/suite/ast_cache_test.kspl` has no platform branch. It checks that the C matches with and without the cache, and that a changed source rebuilds. A corrupted entry must be discarded, and old generations must not pile up.
* **note 14**: `test-broken-pipe` checks POSIX's handling of SIGPIPE. **Windows has nothing to check**: a write to a closed named pipe merely fails. The suite reads the C compiler's target triple (`-dumpmachine`) and prints a `SKIP` line there. Only its check "a launched child holds SIGPIPE's default" reads `/proc/self/status`, so it runs only on Linux.
* **note 15**: `make test-blas` runs ksai's unit tests with `BLAS=1`; ksai is the one package holding `#cfg(blas)`. It needs libopenblas, which the windows-ucrt64 runner lacks; `ci-macos` leaves it out too. **`make lint` cannot replace it**, since only a real build shows whether the FFI is right: argument order, types, the library linked. So this is also where a library named by `##link` is seen linked.
* **note 16**: `tests/checkers/perf_baseline.json` holds baselines (with tolerance factors) taken on the Linux CI's hardware, which would mislead elsewhere.
  * The verdict rests on the peak memory, the exact sizes of `Ast_node` and its list of children, and four counts of instructions. The build time is only recorded, as a ratio to the baseline (`tests/checkers/perf_guard.kspl` says why).
  * **The counts stand in for speed.** Cachegrind counts the instructions of `tests/checkers/perf_work.kspl`, a fixed workload: once as stage1 translates it on an empty cache, once as the program built from it runs. The third count is kssrv's tests' server, built as a shipped server is, answering the fixed requests of `lib/kssrv/tests/workload.kspl`. Only the server runs under Cachegrind, and the workload stops it with `POST /api/stop`. The fourth count is stage1's language server worker, started directly, answering the fixed editor session of `tests/checkers/perf_lsp.kspl`. The worker holds all the analysis. The supervisor is left out: it kills the worker right after `shutdown`, so the worker's count would be lost at random. Each count may be at most 1.1 times its baseline. GitHub's runners give no hardware counter to `perf stat`, so the gate needs `valgrind`, which the image holds. Without it, the gate fails.
  * **Re-taking the baseline**: where a change costs more on purpose, run `make perf-log PERF_UPDATE=1` and commit the file with the change. It rewrites every value, the times among them, so take it on CI's image where you can. A change to `perf_work.kspl`, `lib/kssrv/tests/workload.kspl` or `perf_lsp.kspl` itself needs a new baseline too. To add one key alone, write it into the file by hand.
* **note 17**: `test-race` builds the programs that start threads with clang's `-fsanitize=thread` and runs their tests (`tests/suite/race_test.kspl`). **Only Linux runs it**: Windows has no ThreadSanitizer, and `ci-macos` keeps to what depends on a Mac's hardware (note 2).
  * **Only the C backend is built.** Through LLVM, `-fsanitize=thread` watches only the functions `--sanitize=thread` marks in the IR.
  * **It runs each program's tests once, on the schedule that run happens to take.** What it finds and what it does not:

    | It finds | It does not find |
    | :-- | :-- |
    | A data race between two accesses that the tests make, with no order between them | A race on a path the tests do not take, or one that this run's schedule happens to order. Apart from the two stress checks below, it does not stress a program or shuffle its schedule |
    | Two `Mutex` locks taken in opposite orders, even where the two never overlapped in the run | A wait that never ends, such as a lost wakeup. It does not check liveness |
    | A thread never joined | A race in a build through the LLVM backend, or on a platform other than Linux |
  * **Two stress checks press on the hand-written protocols.** ksai's thread pool runs thousands of short rounds back to back. A watchdog fails with a message when no round ends for 10 s. The language server takes a burst of 40 edits with no wait between them. A lost wakeup in the pool is caught only in some runs: its window is a few microseconds.
* **note 18**: kscrypt's own `make test` links OpenSSL. Its post-quantum tests need OpenSSL 3.5, and each says `SKIP` on an older one, on Linux alone. kssrv's tests link it too, for HTTPS, and ksagent for an https model server. So the windows-ucrt64 job installs it with `tools/msys2-packages.txt`, and the three packages' tests run there. `ci-macos` runs none of them (note 27).
* **note 19**: `test-ship` builds both forms with the host's own toolchain, natively on ucrt64. **Elsewhere it also cross-builds them for Windows where `x86_64-w64-mingw32-gcc` is installed**, and runs them only under Wine.
  * **The cross compiler alone also shows that the C compiles where a header declares the C runtime's argv calls.** Only mingw's newer headers do, so a header of the test's own stands for them.
  * **No CI job runs the check "the Windows programs run under Wine".** The Linux image leaves Wine out for its size. The Windows job builds natively, and macOS runs no `test-ship`.
  * **To run it by hand, put Wine on a Linux machine or in the dev container (the `wine` package on Debian and Ubuntu), then run `make test-ship`.** The check's two `pass` lines then stand where its `SKIP` line stood.
  * **One bare-metal part is built as a board's maker builds it**: by `arm-none-eabi-gcc` at `-Os` and `-O2`, and by clang, for a Cortex-M0. QEMU's `microbit` runs it. A fault of gcc for that core shows in no other gate, since ksos's demos are built by clang.
* **note 20**: **CI does not run `self-host-ship`.** `make install` runs it before it installs anything, and the release runs it on each of its two platforms (`.github/workflows/release.yml`). Why it is not a CI gate is "Where CI's time goes, and what shrinks it" in [`DESIGN-repository.md`](DESIGN-repository.md).
* **note 21**: these packages fuzz their readers: std, kssrv, ksai, ksos, ksmd, kspeg, ksdb, kscrypt, ksimage, kssound, ksoffice, kszip and ksxml. **The address sanitizer watches the reader where the C compiler holds it**, and each prints which build it made. ksplc's fuzz runs the compiler unsanitized, and builds the reader of its settings file (`ksplc.toml`) with the sanitizer where it can.
* **note 22**: two of `cli`'s cases check that ksplc refuses a cache folder that others could plant entries in. Windows's permissions are an ACL, which ksplc does not read, so neither case runs there.
* **note 23**: `test-ksmd-desktop` writes the entry and its MIME declaration, building nothing, and installs them into a scratch data folder as `make install-desktop` does. It also writes an entry for a probe program in a folder whose name holds a space, and starts it. `desktop-file-validate` accepts an Exec that splits at that space. macOS and Windows associate a file with a program another way.
* **note 24**: `ksplc/tests/suite/layout_targets_test.kspl` needs only clang, which builds for every machine in `MACHINES` in `ksplc/base/target.kspl`. A machine clang has no target for (RX) is built for one that lays values out alike (`STAND_INS`). The C is only checked, not built, since clang fails to write an object for the ESP32-S3. The wasm32 build also needs `wasm-ld`, `node` and clang's wasm32 builtins, for a 128-bit product that links only with them. A folded size decides through a static `if`, a constant chain, a `case` label and reflection; each must answer as wasm32 lays values out.
* **note 25**: Linux and Windows run the same check through `test-extract`, where ksai's own `make test` trains `llama_engine` (`lib/ksai/tests/examples_main.kspl`). macOS runs `make run` instead.
* **note 26**: these read the tree's text, or the C it translates to, so the answer cannot differ by platform, and a Windows minute costs double. So they run on Linux alone: in `ci-shard-linux` (`Shard.linux` in `tools/ci_gates.kspl`), in job b's Linux run (`Gate.linux_only`), or, for the suites among them (`SUITES_TEXT` in `mk/test.mk`), in `ci-shard-linux-race`. Windows keeps building, linking and running, `lsp-tree` and `c-warnings`.
  * **`lint` and `test-seed-sum` leave macOS too.** The tree holds no `#cfg` branch for an operating system, and `.gitattributes` keeps every text file's line ends LF.
* **note 27**: `make debug` runs the tests of every package but kscrypt, ksimage, kszip, ksoffice and ksagent in one program, and kssrv's unit tests without its server's. Three of them link OpenSSL, and ksimage, kszip, ksoffice and ksagent link zlib, so they run only as their package's own `make test`. Linux and Windows run every package's own `make test` from a copy (`test-extract`), which also proves it stands alone. So there `make debug-tools` runs only `tools/`, which has no `Makefile`. macOS runs `make debug` instead, leaving kssrv's, kscrypt's, ksimage's, kszip's, ksoffice's and ksagent's tests unrun.
  * **Windows leaves `debug-tools` out**: `make LLVM=1 debug` runs the same tests of `tools/` there, against the same Windows calls. Only the backend differs, and the C backend is checked on Windows on every package's copy. Linux runs `debug-tools` alone (note 28).
* **note 28**: **Linux leaves `make LLVM=1 debug` out.** There `test-sanitize` builds every package's tests through LLVM, kssrv's, kscrypt's and ksagent's included (note 29). Only `tools/` is left, whose tests `debug-tools` runs on the C backend. `make ci` on Linux leaves it out too.
* **note 29**: `test-sanitize` builds the tests of every package in `PKG_TESTS` (`tests/suite/sanitize_test.kspl`) with clang's address, leak and undefined-behaviour sanitizers. kssrv's tests start a server built the same way. In this build, std frees or marks the memory that a container or an arena leaves. A test that reads through a stale view is then reported. ucrt64's clang holds no address sanitizer. macOS's runtime has no leak sanitizer on Apple silicon, and refuses to start when asked for one. So the suite says `SKIP` on both.
* **note 31**: `test-ksmd-browser` drives ksmd's editing page in a headless Chromium (`ksmd/tests/browser/main.mjs`), then serves it with ksmd's server (`ksmd/tests/browser/served.mjs`).
  * **axe-core, an automated accessibility checker, runs inside the page** in a few states (`ksmd/tests/browser/axe.mjs`). Any violation fails the gate, naming the rule and the element.
    * **The checker is bundled** (`ksmd/tests/browser/axe.min.js`, listed in [`../THIRD-PARTY-NOTICES.md`](../THIRD-PARTY-NOTICES.md)), so Linux and Windows run the same bytes with no download and no npm. Its SHA-256 is checked before it runs.
    * **Its failure case runs first**: a button with no name, planted in the page, must be named by its rule and its element.
  * **The Windows job runs it in the Chrome that GitHub's runner image installs**, in Program Files. Its version moves with the image, while Linux's Chromium is pinned. `make ci` on a person's Windows takes Chrome from Program Files or the user's own folder.
* **note 32**: `test-ksmd-open` runs the cases its driver's header lists (`tools/tests/ksmd_launch.kspl`), with `--show`, so no browser starts. The launcher's lock is `flock` on Linux and macOS, and `LockFileEx` on Windows (`open_or_start` in `tools/opener.kspl`). **Only Linux runs the gate**, so launching and that lock are unchecked on Windows and macOS. The file association is checked on no platform.
* **note 33**: `test-ksagent-chat` checks the launcher's model server with no browser (`tools/tests/chat_launch.mjs`), then drives ksagent's chat page in a headless Chromium (`tools/tests/chat_page.mjs`). Without a browser, only the second half is skipped. **Linux and Windows run the gate**, in the browser of note 31; macOS does not.
  * axe-core runs on the chat page as on ksmd's (note 31): with its planted failure first, then empty, then with a checked answer and its source.
  * **On Windows, the launcher's cases that start a model server say `SKIP`**: their stand-in is a shell script, which Windows does not start as a program. A real `llama-server` checks them by hand.
* **note 34**: `test-holes` checks that each known way to break memory or threads keeps its verdict today (`tests/suite/holes_test.kspl`). It needs the same sanitizers as `test-sanitize` and `test-race`, so only Linux runs it.
* **note 35**: `make test-random-equiv` builds programs written from seeds with clang, gcc and LLVM, and checks that every build runs alike (`ksplc/tests/suite/random_equiv_test.kspl`). Some programs are about numbers. The others are about counted values (`Rc`), and each of those must also print what the generator worked out for it.
  * **The gate's seeds are fixed**, so a red round is never a matter of luck. New seeds are drawn by hand: `make fuzz-long`, or `RANDOM_EQUIV_ARGS="--counted=1000 --seed=<n>"`.
  * **Only Linux runs it.** What it looks for is ksplc's own translation, which does not differ by platform, and Windows has neither gcc nor the address sanitizer.
* **note 36**: `test-server-claims` builds kssrv's tests' server, and starts the run `claims` (`kssrv/tests/claims.kspl`) on `docs/SPEC-local-server.md`, then on kssrv's own specification ("kssrv — what a client can ask for").
  * **That run reads the specification's tables and sentences**, so neither side keeps a copy of the other. The specification also says which mode its rows start from: for local use, or facing outward. The run goes only with `--spec=`, since a copy of kssrv's folder alone does not hold the local server's specification (note 27).
  * **Its failure case is a copy of each specification with one answer changed**, on which the run must fail and name that line.
  * **ksmd, ksagent and ksos have runs of the same kind inside their own tests** (`ksmd/tests/claims.kspl`, `ksagent/tests/claims_test.kspl`, `lib/ksos/tests/board_claims_test.kspl`), so they need no gate of their own. Each reads the rows of its package's specification, and runs wherever that package's tests run. Each failure case judges one row of each form again with its answer changed.
  * **The address it listens on is checked through `127.0.0.2`**, a second loopback address. A server for every address takes that connection, and one for `127.0.0.1` alone refuses it.
  * Where kssrv does not link, it says `SKIP`, unless `KSCRYPT_REQUIRE_LIBS` is 1 (note 18).
* **note 37**: `test-kspanel-browser` builds kspanel's two examples and a fixture, runs each as a program, and uses its window in a headless Chromium. `tools/tests/kspanel_page.mjs` uses the panel. `tools/tests/kspanel_bench.mjs` uses the valve bench, and the fixture `lib/kspanel/tests/flood.kspl` for a full log and a large table. `tools/tests/kspanel_commands.mjs` holds the bench's checks of tabs, menus, dialogs and the clipboard. Each program prints its URL and starts no browser of its own (`KSPANEL_SHOW`). **Linux and Windows run the gate**, in the browser of note 31; macOS does not.
  * **Every part is used by the browser's own presses and keys.** An input method's composition is made through the DevTools protocol, since no real input method runs there.
  * axe-core runs on the window's page as on ksmd's (note 31), with its planted failure first.
  * **It waits once for the grace time**: the program must end by itself once its last page has gone.

## What every gate and test holds

### Every gate shows that it can fail

**A gate that cannot fail stays green while what it checks breaks**, so each gate runs a failure case: an input its check must reject. Examples are the race gate's race written on purpose, and a unit-test run's failed check, which `std/verdict` must count.

* **Each row of `GATES` in `tools/ci_gates.kspl` names its failure case** as `.fails = "<file>#<name>"`.
* **A row that runs a set of suites names none.** Each suite's header names its own instead, after `Its failure case: `.
* `make test-conventions` checks that the file is there and holds the name, and that something runs it (`tests/support/conventions_gates.kspl`). A make file runs itself, a suite is listed, and another file must be named by a second file.
* **The check sees names, not runs.** That the gate itself reaches its case is held by review.

### No fixed time bound in a test

**A test compares an elapsed time with a constant only as a lower bound**: the run waited at least as long as it asked. A busy machine makes a run slower, never faster, so a lower bound holds on any machine. An upper bound fails there while the code is right.

* **No upper bound is set on a time, not even as a ratio to another time of the same run.** A busy spell slows one side more than the other. One such check failed 1 run in 10 on a loaded machine while the code was right.
* **A check that one input costs no more than another counts work instead**, such as comparisons, steps or system calls. A count is the same on every machine; a time is not. In a browser, the engine's precise coverage counts the blocks a page's code runs.
* **Or the test checks an order instead of a time.** For example, a child that sleeps for 30 s is still running when the call returns, so the call did not wait for the child's end.
* **A hang is the suite's time limit's to stop**, not a bound inside the test.
* **A limit that stops a hang counts CPU time where it can.** A busy runner stretches the clock threefold, and a program's CPU time hardly at all. The clock then stops only a program blocked on nothing, with room for the slowest platform. The race gate does so (note 17).
* **A budget that the check is not about cannot decide it.** A handshake's time budget in a test of which error comes back is set far past any run.
* **A wait's own cap is no verdict**: a `for` that polls until a deadline may stop there, and the check is on what arrived.
* **Time itself is the perf gate's** (`perf-log`), which records it and judges memory and counted instructions instead.
* **A gate may record a time and print it**, as a browser gate does for each section ("How a run is read"). Such a time is compared with nothing.

`make test-conventions` refuses a test source that compares an elapsed time with a constant (`tests/support/conventions_gates.kspl`). The test sources are every package's tests, and ksos's demos under `lib/ksos/demo/posix/`, which a gate runs as tests. **It follows names**: a value read from `sys.mono_us()` or `sys.wall_seconds()`, one subtracted from it, and a function that returns one. An upper bound on such a time is refused against a constant or against another time. An `if` on such a time is refused either way, since either branch can fail the test. Its list of exceptions (`time_allowed`) holds three files, each with its reason; an exception that no longer bounds a time fails too. The check reads literal text, so an elapsed time it cannot follow is still under the rule.

### No fixed wait in a browser test

**A browser test waits for what the page does, never for a time.** A step can end after the call that started it returns. A check that sleeps a fixed time and then looks passes here, and fails on a busy machine.

* **A test waits for a state**: `until` for one the page shows, `waitFor` for one Node sees, or the page's own event. Each has a cap, and the check is on what arrived.
* **The cap is the driver's `CAP_MS`, 60 s.** A wait ends once its state holds, so a long cap costs a passing run nothing. A shorter cap would let a slow machine decide a check that is not about time. A call names a shorter cap only where the time is the point, with a comment beside it that holds the words "short cap".
* **A fixed wait is right in two cases only**: it proves that something does not happen, or it holds a step back on purpose. A comment beside it says which, with the words "fixed wait" or "fixed time".

`make test-conventions` refuses a fixed sleep in the test scripts (`tests/support/conventions_wait.kspl`). It reads `*.mjs` under `ksmd/tests/browser/`, `tools/tests/` and each library's `tests/`, and `tests/support/*.js`. A sleep is a call of `wait(` or `sleep(`, or a promise that a timer resolves. It may stand in four places:

* in a poll: a `for` or a `while` on its line or in the three lines above;
* as the time limit in a race of promises on those lines;
* with a comment on those lines that holds one of the two marks above;
* in the definition of a sleep helper, and in the driver `ksmd/tests/browser/drive.mjs`, whose helpers are the waits.

The page's own code in a template string is not read: a step of the page is not a wait of the test.

`make test-conventions` also refuses a call of `until`, `waitFor` or `reload` in those scripts whose last argument is a number below `CAP_MS` in `ksmd/tests/browser/drive.mjs`. A comment with "short cap" on the call's lines, or on the three lines above, lets it stand. Strings and comments are not read.

### No fixed sleep in a test source

**A KSPL test sleeps a fixed time only where the time is the point**, as in a browser test. It proves that something does not happen, it holds a step back on purpose, or the sleep is what the test measures. Otherwise it waits for an event or polls for a state.

`make test-conventions` refuses a call of `sleep_ms(` in the test sources that the time-bound rule reads (`tests/support/conventions_wait.kspl`). It may stand in two places:

* inside a `for` of its own function: a poll;
* with a comment on its line, or among the three lines of code above, that holds "fixed wait" or "fixed time".

A child program's source in a `"""` text is not read: its sleep is that program's.

## The shape of a per-item pass/fail line

**Every place inside `make ci` that prints a verdict for one item prints one line in the order marker, label, content.**

```
pass lsp-tree: a workspace query does not stay silent longer than the supervisor's window
FAIL conventions: the letters by which the compiler names std really exist: std/ring.kspl:17: …
SKIP kssrv: a link inside the root cannot get outside: a link cannot be made with `ln -s` in this environment
```

| Part | What it is |
| :-- | :-- |
| **The marker** | Four characters: `pass` / `FAIL` / `SKIP`, never the pair `OK` / `NG` (why, and why only the passing one is lower case, is at `MARK_OK` in `tests/support/conventions_line.kspl`). A program outside the gates can print two more through `std/verdict`: `LOOK` for a check a person decides (`verdict.look`), and `runs` before a long test (`verdict.show_starts`). No gate prints them |
| **The label** | For a suite, its name in the table in `mk/test.mk`; for a browser check, the section's name. Do not have the suite write its own label: the table is the one source |
| **The content** | What was confirmed |

**The failing marker is `FAIL`**, which `tools/ci_gates.kspl` shows at the round's end and on GitHub's page.

**Do not add new places that build the line.** The canonical source is the table in [`../tests/support/conventions_line.kspl`](../tests/support/conventions_line.kspl); a file outside it that writes the shape fails `make test-conventions`.

Caution: **Put the code that reads a marker in the table too.** Otherwise, the day the marker changes, a reader still looking for the old one finds that no item ran.

**Send output line by line** (`io.set_line_buffered()` in KSPL, `reconfigure(line_buffering=True)` in Python), or a half line joins another suite's line in one pipe.

**`make debug`'s tests take the same shape**, assembled in [`../std/verdict.kspl`](../std/verdict.kspl) (the comments at `start` / `pass` / `skip`).

* **This family has no failing marker**: a failure is `std/lang`'s panic, and `panic: <reason> at <file>:<line>` names the test.
* Caution: **To skip, go through `verdict.skip`.** A silent skip looks exactly like a pass, and a degraded environment then looks like "everything passed".
* **A SKIP says this machine lacks something, and nothing else.** A check that cannot run because an earlier check failed fails too, naming that check.

## The record of a published API

**Each package that publishes an API carries a `SURFACE.txt`**, which enrolls it: one line per `pub` declaration, with its name and shape. `make surface` regenerates them, and `make test-surface` refuses a drift.

**The record holds no `//<` text, but the gate checks that each entry has one.** So rewording a summary changes no record, and a `pub` declaration with no summary still fails `make test-surface`.

**Each source is read on its own by `ksplc doc --emit-surface`**, subfolders included, with nothing compiled. So the gate does not show that each file builds alone.

Caution: **Do not edit a record by hand.** The next `make surface` overwrites the edit.

**Adding, changing or removing a `pub` shows in the record's diff.** A declaration split by `#cfg` appears for both branches, since the record reads the raw syntax tree.

## What the convention checks count

### Executable scripts

**Every tracked regular file beginning with `#!` must have mode `100755` in Git's index**, on Windows too. Set it with `git update-index --chmod=+x -- <path>`, after staging a new file; on Unix, also run `chmod +x <path>`. Symbolic links are excluded.

### Principle 3 - what is counted, and how

**Every file written by hand has at most 1000 lines and is measured for size** (`.kspl`, `.c` / `.h`, the page's `.html` / `.css` / `.js`, and Python, make and shell files). Only the generated `ksplc/seed.c` is left out.

**A Markdown document has no line cap.** A reader looks a rule up by its heading, so a cap would split a specification by its count, not by its subject. Its sentences and headings are capped instead (Principle 7).

**A function's length is lint's to measure** ([H0803], 300 lines), in KSPL source alone; C relies on the C compiler's warnings and on review. **Block nesting is limited to 8 levels**, with the function body at level 0 ([H0805]).

**In C, splitting only the definitions by subject is enough.** The definition files are joined into one translation unit, so `static` helpers stay visible (`ksplc/gen/runtime/hosted*.c` and `write_impl` in `ksplc/gen/runtime.kspl`).

### Principle 7 - how long a comment is

**A comment's length is lint's to measure** ([H0806]), in KSPL source alone, and so is a `//<` summary's final full stop ([H0809]). The caps are "Comment notation and limits" in [`SPEC-plain-language.md`](SPEC-plain-language.md), and `ksplc explain H0806` says what counts. A file that no entry point of the lint gate reads is not measured.

### Principle 7 - how long a sentence is

**A sentence in a published document holds at most 25 words, and a heading at most 10.** The rule is "Length" in [`SPEC-plain-language.md`](SPEC-plain-language.md).

* **The count sees the length alone**, so it holds an instruction to 25 too. Review holds an instruction to 20.
* **Code and link targets count no words.** A code block, a span in backquotes and a link's target are left out. A link counts as its text.
* **A unit is a heading, a table cell, a list item or a paragraph.** A unit splits into sentences after a `.`, `!` or `?` and a space.
