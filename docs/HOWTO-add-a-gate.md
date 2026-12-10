# Adding a gate or a suite

**This guide adds a check that CI runs.** That is a gate (a make target that the CI table names) or a suite (one KSPL program that runs many checks). You need a clone that builds ([`HOWTO-build.md`](HOWTO-build.md)).

**Every list here is checked**: a place left out fails loudly, and the step says what it prints.

## A gate

1. **Write the make target** in the root `Makefile` or a file under `mk/`, with its help line on the line above and the name in `.PHONY`:

   ```make
   ## Gates|test-foo|What it checks, in one line
   test-foo: $(STAGE1_EXE)
   	...
   	@echo "RESULT: ALL PASS (what passed)"
   ```

   The group must be one of `HELP_GROUPS` in `mk/help.mk`. A target missing from `.PHONY` or the help line fails `make test-recipe-bytes`. The CI runner reads the closing `RESULT: ALL PASS` line ("How a run is read" in [`SPEC-gates.md`](SPEC-gates.md)).
2. **Add its row** to `GATES` in `tools/ci_gates.kspl`. The row's place is its order in the run. Where it runs follows from three fields:

   | `shard` | `linux_only` | `macos` | Where it runs |
   | :-- | :-- | :-- | :-- |
   | `.a` or `.b` | `false` | either | Linux and Windows, in that job; macOS too if `macos` is true |
   | `.a` or `.b` | `true` | either | That job's Linux run alone; macOS too if `macos` is true |
   | `.linux` | `false` | either | Linux alone (its tool is only in Linux's image, or the answer cannot differ by platform) |
   | `.linux_race` | `false` | either | Linux alone, in the job that holds `test-race`: a gate that must not share a runner with `test-sanitize`, or a long one that `linux` has no time for |
   | `.none` | `false` | `true` | macOS alone |

   A gate for Linux alone goes in `.linux` or `.linux_race`, whichever ends sooner. If both would then end after the others, it goes in the shorter shared job, with `linux_only`.

   The runner refuses at start a row no set runs, and `macos` with `par = .synced` (macOS's `make` has no `--output-sync`).

   **Name its failure case** as `.fails = "<file>#<name>"`: an input its check must reject, which the gate runs. Without one, `make test-conventions` fails with "every gate names a failure case that holds" ("Every gate shows that it can fail" in [`SPEC-gates.md`](SPEC-gates.md)).
3. **Name every SKIP it can print** in an `Expected_skip` row in the same file: the platforms that expect it, and a piece of its line. An unnamed SKIP fails the gate with "a SKIP no row of `EXPECTED_SKIPS` holds". **A tool that Linux's image holds is required there instead**, through a switch in `REQUIRE_SWITCHES` in `mk/test.mk`. Its skip lines go in `SWITCH_SKIPS` ("The switches that require a tool" in [`SPEC-gates.md`](SPEC-gates.md)).
4. **Write its row of the platform table**, "What each platform runs" in [`SPEC-gates.md`](SPEC-gates.md). In the gate's row, `.what` says what it checks in a few words. Where a platform leaves it out for a reason, `.note` gives the number of the note that says why; write that note below the table. Then run `make ci-table`, which writes the table from `GATES`, and commit the document with the row. Until then, `make test-conventions` fails with "the platform table is written from `GATES`".
5. **A new shard** also needs a `Shard` and a `Set` variant, and the job's matrix in `.github/workflows/ci.yml`. `make test-conventions` holds them together ("the CI's shards agree with the workflow's matrix").

## A suite

**A suite is added by "Adding a suite, step by step"** in [`tests/docs/HOWTO-write-a-suite.md`](../tests/docs/HOWTO-write-a-suite.md).
