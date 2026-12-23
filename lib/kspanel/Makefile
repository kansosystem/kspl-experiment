# kspanel -- testing this package on its own, from a `ksplc`, the `std` it carries and `kssrv`
#   make test [KSPLC=/path/to/ksplc]      # kspanel's tests, the panel's among them; no browser
#   make panel [KSPLC=/path/to/ksplc]     # build the example panel (`$(OUT)/panel.exe`)
#   make bench [KSPLC=/path/to/ksplc]     # build the example valve bench (`$(OUT)/bench.exe`)
# Caution: **Keep this file standing alone.** A copy of this folder alone is tested by it.
# kssrv is found in a folder of its name beside this one, as it stands under `lib/`. kspanel takes
# its guard and its browser window alone, so it links no OpenSSL.

KSPLC ?= ksplc
OUT ?= out

.PHONY: test panel bench
test:
	"$(KSPLC)" run tests/main.kspl

panel:
	@mkdir -p "$(OUT)"
	"$(KSPLC)" examples/panel/main.kspl "$(OUT)/panel.exe"

bench:
	@mkdir -p "$(OUT)"
	"$(KSPLC)" examples/bench/main.kspl "$(OUT)/bench.exe"
