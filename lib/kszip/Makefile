# kszip -- testing this package on its own, from a `ksplc`, a C compiler and zlib
#   make test [KSPLC=/path/to/ksplc]      # kszip's tests
#   make test-fuzz                        # damaged zips opened and read, on a fixed seed
# Caution: **Keep this file standing alone.** A copy of this folder alone is tested by it.
# zlib is asked of ksplc through the source's `##link`; a machine without it fails at the link,
# and the linker's message names `-lz`.

KSPLC ?= ksplc
OUT ?= out
# The C compiler ksplc picks (`CC`, or clang), exported so ksplc's link words fit it.
ifeq ($(origin CC),default)
CC := clang
endif
export CC
# Handed to the fuzz as they stand: `--trials=N`, `--seed=N`.
FUZZ_ARGS ?=
# 1 fails a reader built without the address sanitizer (Linux CI holds its runtime); else a SKIP.
KANSO_REQUIRE_ASAN ?=

.PHONY: test test-fuzz
test:
	"$(KSPLC)" run tests/main.kspl

# Damaged zips opened and read (`tests/fuzz_main.kspl`).
test-fuzz:
	rm -rf "$(OUT)/fuzz/work"
	@"$(KSPLC)" run tests/fuzz_main.kspl "$(OUT)/fuzz/read_prog.exe" "$(OUT)/fuzz/work" \
		--ksplc="$(KSPLC)" --build=tests/read_prog.kspl \
		$(if $(filter 1,$(KANSO_REQUIRE_ASAN)),--require-asan) $(FUZZ_ARGS)
