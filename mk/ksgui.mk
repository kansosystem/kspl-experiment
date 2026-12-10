# ==========================================
# mk/ksgui.mk — ksgui's examples as programs, their check in a browser, and what its parts cost
# Taken in by the root Makefile after mk/ksmd.mk, whose browser lookup the check shares.
# ==========================================

# $(call ksgui_program,<stem>,<source>,<what it is>): `out/<stem>.exe`, built from `<source>`.
# **A file with the sources it was built from**, so a second run of the gate builds nothing.
define ksgui_program
$(OUT_DIR)/$(1).exe: $$(STAGE1_EXE) $$(call kspl_unrecorded,$$(GEN_DIR)/$(1))
	@echo "# BUILDING $(3) (out/$(1).exe)"
	$$(call kspl_build,$(2),$(1),--emit-deps=$$(GEN_DIR)/$(1).deps)
	$$(call kspl_dep_rules,$$@,$$(GEN_DIR)/$(1))
-include $$(GEN_DIR)/$(1).d
endef

KSGUI_PANEL_EXE := $(OUT_DIR)/ksgui_panel.exe
KSGUI_BENCH_EXE := $(OUT_DIR)/ksgui_bench.exe
KSGUI_FLOOD_EXE := $(OUT_DIR)/ksgui_flood.exe
$(eval $(call ksgui_program,ksgui_panel,lib/ksgui/examples/panel/main.kspl,ksgui's example panel))
$(eval $(call ksgui_program,ksgui_bench,lib/ksgui/examples/bench/main.kspl,ksgui's example valve bench))
$(eval $(call ksgui_program,ksgui_flood,lib/ksgui/tests/flood.kspl,ksgui's fixture that floods a window))

# **Each program runs as a program and prints its URL** (`KSGUI_SHOW`), and a headless Chromium
# opens its page. `tools/tests/ksgui_page.mjs` uses the panel, and `tools/tests/ksgui_bench.mjs`
# the valve bench and the fixture, with the checks of `tools/tests/ksgui_commands.mjs`. The
# browser is the one ksmd's checks take. Without one, the gate fails or is a SKIP, as
# `browser-verdict` in ksmd/Makefile decides.
KSGUI_BROWSER_WORK := $(TMP_DIR)/ksgui_browser_test
# Where every section's seconds are written (`sectionTimes` in ksmd/tests/browser/times.mjs), as
# `test-ksmd-browser` does; each script has a file of its own.
KSGUI_BROWSER_TIMES := $(abspath $(SUITE_LOG_DIR))/ksgui-browser-sections.times
KSGUI_BENCH_TIMES := $(abspath $(SUITE_LOG_DIR))/ksgui-bench-sections.times

## Gates|test-ksgui-browser|Use ksgui's examples in a headless Chromium: each part by real presses and keys, an input method's text, a timer, a worker's post, an image's sharp pixels, a table, a log that follows, tabs, a splitter, menus, a dialog, a saved file, a copy, a reload, and the program's end
test-ksgui-browser: $(KSGUI_PANEL_EXE) $(KSGUI_BENCH_EXE) $(KSGUI_FLOOD_EXE)
	@rm -rf "$(KSGUI_BROWSER_WORK)"; \
	$(MAKE) -s --no-print-directory -C ksmd browser-verdict || exit 1; \
	b="$$($(MAKE) -s --no-print-directory -C ksmd browser-path)"; \
	[ -n "$$b" ] || exit 0; \
	KANSO_SECTION_TIMES="$(KSGUI_BROWSER_TIMES)" \
	  node tools/tests/ksgui_page.mjs "$$b" "$(KSGUI_PANEL_EXE)" "$(KSGUI_BROWSER_WORK)/panel" || exit 1; \
	KANSO_SECTION_TIMES="$(KSGUI_BENCH_TIMES)" \
	  node tools/tests/ksgui_bench.mjs "$$b" "$(KSGUI_BENCH_EXE)" "$(KSGUI_FLOOD_EXE)" \
	    "$(KSGUI_BROWSER_WORK)/bench"
# Where the browser's whole log is copied when it never answers (`launch` in ksmd/tests/browser/cdp.mjs).
test-ksgui-browser: export KANSO_BROWSER_LOG := $(abspath $(LOG_DIR))/browser/test-ksgui-browser.log

## Run|measure-ksgui|Print what ksgui's parts cost in a headless Chromium: an image 20 times a second, lamps that blink, a table of 500 rows, a log of 100,000 lines
measure-ksgui: $(KSGUI_FLOOD_EXE)
	@b="$$($(MAKE) -s --no-print-directory -C ksmd browser-path)"; \
	[ -n "$$b" ] || { echo "measure-ksgui: no Chromium was found (ksmd/Makefile's browser-path)"; exit 1; }; \
	node tools/tests/ksgui_measure.mjs "$$b" "$(KSGUI_FLOOD_EXE)" "$(TMP_DIR)/ksgui_measure"

.PHONY: test-ksgui-browser measure-ksgui
