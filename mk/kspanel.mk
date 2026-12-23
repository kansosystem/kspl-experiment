# ==========================================
# mk/kspanel.mk — kspanel's examples as programs, their check in a browser, and what its parts cost
# Taken in by the root Makefile after mk/ksmd.mk, whose browser lookup the check shares.
# ==========================================

# $(call kspanel_program,<stem>,<source>,<what it is>): `out/<stem>.exe`, built from `<source>`.
# **A file with the sources it was built from**, so a second run of the gate builds nothing.
define kspanel_program
$(OUT_DIR)/$(1).exe: $$(STAGE1_EXE) $$(call kspl_unrecorded,$$(GEN_DIR)/$(1))
	@echo "# BUILDING $(3) (out/$(1).exe)"
	$$(call kspl_build,$(2),$(1),--emit-deps=$$(GEN_DIR)/$(1).deps)
	$$(call kspl_dep_rules,$$@,$$(GEN_DIR)/$(1))
-include $$(GEN_DIR)/$(1).d
endef

KSPANEL_PANEL_EXE := $(OUT_DIR)/kspanel_panel.exe
KSPANEL_BENCH_EXE := $(OUT_DIR)/kspanel_bench.exe
KSPANEL_FLOOD_EXE := $(OUT_DIR)/kspanel_flood.exe
$(eval $(call kspanel_program,kspanel_panel,lib/kspanel/examples/panel/main.kspl,kspanel's example panel))
$(eval $(call kspanel_program,kspanel_bench,lib/kspanel/examples/bench/main.kspl,kspanel's example valve bench))
$(eval $(call kspanel_program,kspanel_flood,lib/kspanel/tests/flood.kspl,kspanel's fixture that floods a window))

# **Each program runs as a program and prints its URL** (`KSPANEL_SHOW`), and a headless Chromium
# opens its page. `tools/tests/kspanel_page.mjs` uses the panel, and `tools/tests/kspanel_bench.mjs`
# the valve bench and the fixture, with the checks of `tools/tests/kspanel_commands.mjs`. The
# browser is the one ksmd's checks take. Without one, the gate fails or is a SKIP, as
# `browser-verdict` in ksmd/Makefile decides.
KSPANEL_BROWSER_WORK := $(TMP_DIR)/kspanel_browser_test
# Where every section's seconds are written (`sectionTimes` in ksmd/tests/browser/times.mjs), as
# `test-ksmd-browser` does; each script has a file of its own.
KSPANEL_BROWSER_TIMES := $(abspath $(SUITE_LOG_DIR))/kspanel-browser-sections.times
KSPANEL_BENCH_TIMES := $(abspath $(SUITE_LOG_DIR))/kspanel-bench-sections.times

## Gates|test-kspanel-browser|Use kspanel's examples in a headless Chromium: each part by real presses and keys, an input method's text, a timer, a worker's post, an image's sharp pixels, a table, a log that follows, tabs, a splitter, menus, a dialog, a saved file, a copy, a reload, and the program's end
test-kspanel-browser: $(KSPANEL_PANEL_EXE) $(KSPANEL_BENCH_EXE) $(KSPANEL_FLOOD_EXE)
	@rm -rf "$(KSPANEL_BROWSER_WORK)"; \
	$(MAKE) -s --no-print-directory -C ksmd browser-verdict || exit 1; \
	b="$$($(MAKE) -s --no-print-directory -C ksmd browser-path)"; \
	[ -n "$$b" ] || exit 0; \
	KANSO_SECTION_TIMES="$(KSPANEL_BROWSER_TIMES)" \
	  node tools/tests/kspanel_page.mjs "$$b" "$(KSPANEL_PANEL_EXE)" "$(KSPANEL_BROWSER_WORK)/panel" || exit 1; \
	KANSO_SECTION_TIMES="$(KSPANEL_BENCH_TIMES)" \
	  node tools/tests/kspanel_bench.mjs "$$b" "$(KSPANEL_BENCH_EXE)" "$(KSPANEL_FLOOD_EXE)" \
	    "$(KSPANEL_BROWSER_WORK)/bench"
# Where the browser's whole log is copied when it never answers (`launch` in ksmd/tests/browser/cdp.mjs).
test-kspanel-browser: export KANSO_BROWSER_LOG := $(abspath $(LOG_DIR))/browser/test-kspanel-browser.log

## Run|measure-kspanel|Print what kspanel's parts cost in a headless Chromium: an image 20 times a second, lamps that blink, a table of 500 rows, a log of 100,000 lines
measure-kspanel: $(KSPANEL_FLOOD_EXE)
	@b="$$($(MAKE) -s --no-print-directory -C ksmd browser-path)"; \
	[ -n "$$b" ] || { echo "measure-kspanel: no Chromium was found (ksmd/Makefile's browser-path)"; exit 1; }; \
	node tools/tests/kspanel_measure.mjs "$$b" "$(KSPANEL_FLOOD_EXE)" "$(TMP_DIR)/kspanel_measure"

.PHONY: test-kspanel-browser measure-kspanel
