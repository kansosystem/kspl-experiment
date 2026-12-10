# ksmd -- building and testing this package on its own
# `make test` wants only a `ksplc` and the `std` it carries (or `KSPLC_STD_DIR`); the page and its
# browser checks want more, named above each.
#   make test [KSPLC=/path/to/ksplc]  # the model, reader, writer, editing and calculation tests
#   make web [KSSRV_PAGE=<folder>]    # the editing page, out/web/ksmd.html, and its wasm;
#                                     # it takes kssrv's page folder, ../lib/kssrv/page by default
#   make server                       # ksmd's server, out/ksmd_server.exe
#   make test-browser                 # the page in a headless Chromium, driven by real input
#   make test-fuzz                    # the reader fed broken documents, on a fixed seed
#   make measure                      # the time to open, edit and save a typical and a large document
# Caution: **Keep this file standing alone**: a copy of the folder, nothing more, is tested by it.
# **Keep a recipe to ASCII, and quote every path**: MSYS2's shell rereads a line outside UTF-8, and
# a folder whose name holds a space splits an unquoted path.

SHELL := bash
# **A recipe that fails leaves no target**: a page cut short would otherwise count as current.
.DELETE_ON_ERROR:

KSPLC ?= ksplc
OUT ?= out
# Where the page is written: one file, `ksmd.html`, with its style, its scripts and its wasm (as base64) inside.
WEB ?= $(OUT)/web
# Handed to the fuzz as they stand: `--trials=N`, `--seed=N`.
FUZZ_ARGS ?=
# 1 fails a reader built without the address sanitizer (Linux CI holds its runtime); else a SKIP.
KANSO_REQUIRE_ASAN ?=

.PHONY: test test-fuzz functions web web-tools server test-browser measure browser-path \
	browser-verdict

# **The function table is checked first**: a signature changed in `calc/functions.kspl` without
# `make ksmd-functions` would otherwise show only as a formula reading its arguments wrongly.
# **Then ksmd's server, started for real**: the endpoints of a page's own functions
# (`tests/server_main.kspl`). Caution: **Empty its workshop first**: `rm -rf` follows no link.
test: server
	"$(KSPLC)" run port/table_writer.kspl "$(KSPLC)" check "$(OUT)/functions"
	"$(KSPLC)" run tests/main.kspl
	rm -rf "$(OUT)/server-test"
	"$(KSPLC)" run tests/server_main.kspl "$(OUT)/ksmd_server.exe" "$(OUT)/server-test"

# ksmd's server: kssrv's local server and the endpoints of a page's own functions. It links no
# OpenSSL. ksplc compiles and links it, optimised by default, with the C compiler `CC` names.
server:
	"$(KSPLC)" port/server.kspl "$(OUT)/ksmd_server.exe"

# The reader fed broken documents, on a fixed seed (`tests/fuzz_main.kspl`); `FUZZ_ARGS` hands it
# `--trials=N` and `--seed=N` as they stand.
test-fuzz:
	rm -rf "$(OUT)/fuzz/work"
	@"$(KSPLC)" run tests/fuzz_main.kspl "$(OUT)/fuzz/read_prog.exe" "$(OUT)/fuzz/work" \
		--ksplc="$(KSPLC)" --build=tests/read_prog.kspl \
		$(if $(filter 1,$(KANSO_REQUIRE_ASAN)),--require-asan) $(FUZZ_ARGS)

# Writes `calc/functions_table.kspl` again from the signatures in `calc/functions.kspl`.
functions:
	"$(KSPLC)" run port/table_writer.kspl "$(KSPLC)" write "$(OUT)/functions"

# ==========================================
# The page, for the browser (wasm32)
# ==========================================
# **The steps stand in `port/wasm.kspl`**, which a person's own functions are built through too
# (`port/wasm_build.kspl` runs them here). It wants a clang that targets wasm32, `wasm-ld`, and
# clang's builtins for wasm32, which `web-tools` checks.
WEB_SRC := port/web
# kssrv's page folder: the local server's client, which the page holds, and the bundling step.
# **The page alone reaches outside this folder**; `make test` does not build it.
KSSRV_PAGE ?= ../lib/kssrv/page
WASM_BUILTINS := $(shell clang --target=wasm32-wasi -rtlib=compiler-rt -print-libgcc-file-name 2>/dev/null)

# Whether the tools the page needs are installed. `make install` at the root asks this before it
# ties `.ksmd` to its launcher, which needs the page.
web-tools:
	@test -f "$(WASM_BUILTINS)" || { \
	  echo "clang's wasm32 builtins are not installed. The link needs them."; \
	  printf 'clang reported: %s\n' "$(WASM_BUILTINS)"; \
	  echo "Debian/Ubuntu: install libclang-rt-<version>-dev-wasm32 for your clang version"; \
	  exit 1; }
	@command -v wasm-ld >/dev/null 2>&1 || { \
	  echo "wasm-ld is not installed. The link needs it."; \
	  echo "Debian/Ubuntu: install lld"; \
	  exit 1; }

# **The page and its wasm are files with the sources they are built from**, so a second gate that
# wants the page builds nothing. The wasm's sources are what ksplc read (`--emit-deps`) inside this
# folder. A whole path, std's, is left out, as a drive's colon would break the rule; the compiler
# stands for std. So is a `ksplc.toml` not found (dashes for its hash), which would rebuild it every
# time. Where `KSPLC` names no file make can see (a name on `PATH`, a path with a space), the page
# is built every time; so is a wasm with no record of its sources.
WEB_WASM := $(WEB)/ksmd.wasm
WEB_PAGE := $(WEB)/ksmd.html
BRIDGE := $(OUT)/gen/ksmd_bridge
KSPLC_FILE := $(or $(if $(word 2,$(KSPLC)),,$(wildcard $(KSPLC))),FORCE)

web: web-tools $(WEB_PAGE)
	@printf 'OUTPUT: %s (one file: open it in a browser, or serve it with ksmd_server --page)\n' \
		"$(WEB_PAGE)"

$(WEB_WASM): $(KSPLC_FILE) $(WEB_SRC)/bridge.kspl $(WEB_SRC)/imports.txt \
		$(if $(wildcard $(BRIDGE).d),,FORCE) | web-tools
	@echo "# BUILDING the ksmd page's wasm (wasm32, freestanding)"
	@mkdir -p "$(OUT)/gen" "$(WEB)"
	"$(KSPLC)" run port/wasm_build.kspl "$(KSPLC)" $(WEB_SRC)/bridge.kspl "$(WEB_WASM)" \
		$(WEB_SRC)/imports.txt "$(BRIDGE)" "$(BRIDGE).deps"
	awk '$$1 !~ /^-/ && $$2 !~ /^(\/|[A-Za-z]:)/ { print "$@: " $$2; print $$2 ":" }' \
		"$(BRIDGE).deps" > "$(BRIDGE).d"
-include $(BRIDGE).d

# The page is one file: `page.html` names the style and scripts that go inside it, from its folder
# and from kssrv's, which holds the local server's client and the step that bundles a page.
$(WEB_PAGE): $(WEB_WASM) $(KSPLC_FILE) $(KSSRV_PAGE)/bundle.kspl $(KSSRV_PAGE)/client.js \
		$(KSSRV_PAGE)/place.js \
		$(wildcard $(WEB_SRC)/*.html $(WEB_SRC)/*.js $(WEB_SRC)/*.css) port/desktop/ksmd.svg
	@echo "# BUNDLING the ksmd page into one file"
	"$(KSPLC)" run "$(KSSRV_PAGE)/bundle.kspl" $(WEB_SRC)/page.html "$(WEB_PAGE)" \
		--from="$(KSSRV_PAGE)" --base64=KSMD_WASM_BASE64="$(WEB_WASM)" \
		--base64=KSMD_ICON_BASE64="port/desktop/ksmd.svg"

FORCE:

# ==========================================
# The page in a real browser
# ==========================================
# Typing, composition, selection, undo and tables, driven through the browser's own input events
# (`tests/browser/main.mjs`). It wants `node` and a Chromium; the image's pinned build is taken first.
# Before its verdict it prints the slowest sections' seconds (`tests/browser/times.mjs`); every
# section's go to the file `KANSO_SECTION_TIMES` names, where the environment names one.
# Caution: **Not `BROWSER`**: VS Code and desktops set it to a script that opens a URL elsewhere.
# Caution: **Skip a snap.** Ubuntu's `chromium` runs confined and cannot read a page outside the
# home folder, so every check of a page opened from a file fails while the served ones pass.
# On Windows, Chrome stands outside `PATH`: in Program Files, or in the user's own folder for an
# install without administrator rights. Caution: **That path holds a space**, so it is looked up
# apart and never passes through `firstword`, which would cut it there.
KSMD_BROWSER := $(or $(firstword $(wildcard /opt/chrome-linux/chrome) \
    $(wildcard /opt/pw-browsers/chromium-*/chrome-linux/chrome) \
    $(wildcard /opt/pw-browsers/chromium-*/chrome-linux64/chrome) \
    $(shell for b in chromium google-chrome-stable google-chrome; do \
        p=$$(command -v $$b 2>/dev/null) || continue; \
        case "$$(readlink -f "$$p")" in (/snap/*) continue;; esac; \
        grep -qs snap "$$p" && continue; echo "$$p"; break; done)), \
    $(if $(filter Windows_NT,$(OS)),$(shell \
    for d in "$$PROGRAMFILES" "$$(printenv 'ProgramFiles(x86)')" "$$LOCALAPPDATA"; do \
        [ -n "$$d" ] || continue; p="$$(cygpath -m "$$d")/Google/Chrome/Application/chrome.exe"; \
        [ -f "$$p" ] && { echo "$$p"; break; }; done)))
# The browser found, on one line, empty where none is: one lookup for every gate that drives a page.
browser-path:
	@printf '%s\n' "$(KSMD_BROWSER)"
# Where it is 1, finding no browser is a failure rather than a SKIP, so a round that lost the tool
# does not stay green. From the root it is 1 on Linux, whose image holds a browser
# (`REQUIRE_SWITCHES` in the root's `mk/test.mk`), and in CI's Windows job, whose runner holds
# Chrome (`.github/workflows/ci.yml`); here it is off unless given.
KSMD_REQUIRE_BROWSER ?=
# ksmd's server, which serves the page to the checks that open and save files (`make server`
# builds it). It is passed in; from the root, `make test-ksmd-browser` builds it and passes it.
SERVER ?=

# What a gate that drives a page does without a browser: nothing where one is found; otherwise it
# fails where `KSMD_REQUIRE_BROWSER` is 1, and prints a SKIP line where it is not. One recipe for
# every such gate; the root's `test-ksagent-chat` calls it too.
browser-verdict:
	@if [ -z "$(KSMD_BROWSER)" ]; then \
	  if [ "$(KSMD_REQUIRE_BROWSER)" = 1 ]; then \
	    echo "RESULT: SOME FAILED (1) -> no browser found, and KSMD_REQUIRE_BROWSER=1 requires one." \
	      "On a machine without one, KSMD_REQUIRE_BROWSER=0 makes this a SKIP;" \
	      "such a round is not CI's verdict"; exit 1; fi; \
	  echo "RESULT: SKIPPED (no browser - see docs/SPEC-gates.md)"; fi

test-browser: web browser-verdict
	@echo "# CHECKING the ksmd page in a browser"
	$(if $(KSMD_BROWSER),node tests/browser/main.mjs "$(KSMD_BROWSER)" "$(WEB_PAGE)" "$(OUT)/browser" $(if $(SERVER),"$(SERVER)" $(if $(BUILDER),"$(BUILDER)")))

# ==========================================
# What a document costs
# ==========================================
# The model's own times, then the page's in a headless Chromium: opened from a file, and served by
# `SERVER` where it is given. It prints times and checks nothing, so no gate runs it.
measure: web
	@test -n "$(KSMD_BROWSER)" || { echo "no browser found: the page is not measured"; exit 1; }
	"$(KSPLC)" run tests/measure.kspl "$(OUT)/measure"
	node tests/browser/measure.mjs "$(KSMD_BROWSER)" "$(WEB_PAGE)" "$(OUT)/measure-browser" \
		"$(OUT)/measure" $(if $(SERVER),"$(SERVER)")
