# ksimage

ksimage writes image files from a program's pixels. Today it writes one format, PNG (`ksimage/png`): grey at depths 1 to 16, or RGB at 8 bits a colour. A program writes its image to a file: a plot, or a map of a sensor's values. ksmd or a browser then shows it.

The file's form is written in KSPL, and the compression is zlib's. A program links zlib where it imports `ksimage/png`. zlib is not part of the toolchain, so ksimage stays outside `std`, as `kscrypt` does for OpenSSL ([`lib/ksimage/docs/DESIGN-png.md`](docs/DESIGN-png.md)).

## Use it

```kspl
import "ksimage/png"
import "std/io"
import "std/mem" { Arena }

fn main(): I32
    defer arena: = Arena(1 << 16)
    pixels: U8[] = ::{ 0, 128, 255, 255, 128, 0 } // 3 by 2, the rows from the top
    file: = png.encode_gray(pixels, 3, 2, 8, arena) catch
        return 1
    io.write_file("out.png", file) catch
        return 2
    return 0
```

* `encode_gray(pixels, width, height, bit_depth, arena)` takes one byte a pixel at depths 1, 2, 4 and 8, and two bytes a pixel, most significant first, at depth 16.
* `encode_rgb(pixels, width, height, arena)` takes three bytes a pixel: red, green, blue.
* **What cannot be an image is refused** as a `Png_error`. That is a wrong depth, or a value too big for the depth. So is a length other than width times height pixels, and a side of 0 or past 65536.

## Run it

Run `make test` from this folder with `ksplc`, a C compiler, and zlib installed ([`lib/ksimage/Makefile`](Makefile)). [`lib/ksimage/ksplc.toml`](ksplc.toml) declares the package name. A copy of this folder runs the same tests independently.

## What is here

| File | Content | What it needs installed |
| :-- | :-- | :-- |
| [`lib/ksimage/png.kspl`](png.kspl) | The writer: the signature, the chunks with their CRCs, and the rows compressed by zlib | zlib (`zlib1g-dev`; on MSYS2 UCRT64, `mingw-w64-ucrt-x86_64-zlib`; in macOS already) |
| [`lib/ksimage/tests/`](tests/) | Each chunk and CRC checked, and the rows read back through zlib | zlib |

Run `ksplc doc lib/ksimage/png.kspl` to list the published API.

## Pitfalls

**A missing zlib fails at the link, after compilation.** The linker's message names `-lz`. If the library is outside the search path, set `LIBRARY_PATH`.

## Further reading

* [`lib/ksimage/docs/DESIGN-png.md`](docs/DESIGN-png.md) explains why zlib, how its `unsigned long` crosses, and what is left out.
* [`lib/ksimage/SURFACE.txt`](SURFACE.txt) records the published API. `make surface` writes it. `make test-surface` checks it. See [`docs/SPEC-gates.md`](../../docs/SPEC-gates.md).
* [std](../../std/README.md) introduces ksimage's only KSPL dependency.
