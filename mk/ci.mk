# ==================================================================
# mk/ci.mk — the CI's entry points (ci / ci-macos / ci-shard-*)
# Taken in by the root Makefile; the rule for including is in the header of its `include mk/ci.mk`.
# **The gates, their order and which job runs each are `tools/ci_gates.kspl`'s table**; each
# target here only names its set, spelt as the target (`tools/ci.kspl`). The seed runs it, so a
# compiler the round is checking never decides what is checked.
# ==================================================================
TEST_JOBS ?= $(HOST_CORES)
# Native macOS's make 3.81 cannot keep the shared suites' output grouped; Homebrew names GNU make
# `gmake`. The smaller `ci-macos` set also works with the system make when gmake is absent.
ci_make = $(if $(filter darwin,$(PLATFORM)),$(shell command -v gmake 2>/dev/null || echo '$(MAKE)'),$(MAKE))

# --- The time cap on every gate, in seconds ---
# **A gate past it is stopped with all it started, and named as the cause** (`run_capped` in
# `tools/ci_gates.kspl`), where otherwise the CI job's `timeout-minutes` cancels the whole job
# naming no gate, and a local `make ci` waits for ever. 20 minutes is above a whole job's run and
# below each job's `timeout-minutes` in `.github/workflows/ci.yml` by about the time the job's other
# gates take ("How CI runs" in `docs/SPEC-gates.md`), so a hang is named first. A slower machine
# raises it on the command line (`make ci CI_GATE_CAP=3600`).
CI_GATE_CAP := 1200

# --- `STOP=1`: end the round at the first gate that fails ---
# For a quick answer while working: the gates most likely to fail run first, and the round's
# last lines name what did not run ("Ending a round at the first fall" in `docs/SPEC-gates.md`).
# Reads 0 or 1 alone, as Makefile's other switches do. CI's jobs never set it.
STOP ?= 0
$(if $(filter 0 1,$(STOP)),,$(error STOP=$(STOP): only 0 or 1 is read))

# `--platform`: a SKIP that platform's rows in `tools/ci_gates.kspl` do not expect fails its gate.
# `--relaxed`: the switches a person turned off where the platform requires them (`mk/test.mk`).
ci_run = ./$(SEED_EXE) run tools/ci.kspl --make='$(ci_make)' --jobs=$(TEST_JOBS) --platform=$(PLATFORM) \
  --relaxed='$(strip $(require_relaxed))' --cap=$(CI_GATE_CAP) \
  $(if $(filter 1,$(STOP)),--stop-at-first)

## Gates|ci|Every gate this host can run, the ones CI runs on Linux alone included; a missing tool's SKIP passes and is listed at the end; STOP=1 ends at the first failed gate
## Gates|ci-macos|Every gate run on macOS
ci ci-macos: $(SEED_EXE)
	@$(ci_run) $@

## Gates|ci-shard-*|One job's share of `ci` (the names are `Shard` in `tools/ci_gates.kspl`)
ci-shard-%: $(SEED_EXE)
	@$(ci_run) $@

# --- `make quick`: the quick checks, then what is left to run ---
# **The gates that find a slip in about a minute, side by side**, on any change: names and links in
# documents, conventions, layout, lint, and each generated page or record not made again. Then
# `tools/quick.kspl` prints the other gates the changed files reach (`tools/gate_rows.kspl`), also
# where one of these fell. `QUICK_BASE` is the commit the change is counted from. A clone's own make
# file adds its folders to `QUICK_ROWS`, as `<folder>/:<gate>`.
QUICK_GATES := test-docref test-conventions test-fmt-tree lint test-docs test-surface test-seed-sum
QUICK_BASE ?= origin/main
## Gates|quick|The quick checks side by side, then the names of the gates the changed files still need (`QUICK_BASE=`)
quick: $(STAGE1_EXE) $(SEED_EXE)
	@$(ci_make) --no-print-directory -k -j$(TEST_JOBS) --output-sync=target $(QUICK_GATES); r=$$?; \
	  ./$(SEED_EXE) run tools/quick.kspl --base='$(QUICK_BASE)' $(QUICK_ROWS) || r=$$?; \
	  if [ $$r -eq 0 ]; then echo "# quick: every quick gate passed"; \
	  else echo "# quick: FAILED (the gates that fell are above)"; fi; exit $$r

# Caution: **With no seed, say so and return 0**: the step runs after a fall, whose cause is the
# step above.
## Measure-and-inspect|ci-summary|Emit the previous round's gate listing again
ci-summary:
	@if [ -x $(SEED_EXE) ]; then $(ci_run) summary --title="$${TITLE:-ci}"; else \
	  echo "no gate log: the round fell before a gate ran (the cause is the step above)" \
	    >> "$${GITHUB_STEP_SUMMARY:-/dev/stdout}"; fi

# **The platform table is written, never edited by hand**: `make test-conventions` fails while it
# differs from the gates (`with_platform_table` in `tools/ci_gates.kspl`).
## Measure-and-inspect|ci-table|Rewrite the platform table of `docs/SPEC-gates.md` from the gates (`GATES` in `tools/ci_gates.kspl`)
ci-table: $(SEED_EXE)
	@./$(SEED_EXE) run tools/ci.kspl table

.PHONY: ci ci-macos ci-summary ci-table quick
