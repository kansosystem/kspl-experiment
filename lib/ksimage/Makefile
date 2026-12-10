# ksimage -- testing this package on its own, from a `ksplc`, a C compiler and zlib
#   make test [KSPLC=/path/to/ksplc]      # ksimage's tests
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

.PHONY: test
test:
	"$(KSPLC)" run tests/main.kspl
