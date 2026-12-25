# ksimage

ksimage writes image files from a program's pixels, and reads them back into pixels. Today it handles one format, PNG. `ksimage/png` writes grey at depths 1 to 16, or RGB at 8 bits a colour. A program writes its image to a file: a plot, or a map of a sensor's values. ksmd or a browser then shows it. `ksimage/png_read` reads a PNG that is not interlaced, up to 65,536 pixels a side. It refuses a critical chunk it does not know.

The file's form is written in KSPL, and the compression is zlib's. A program links zlib where it imports `ksimage/png` or `ksimage/png_read`. zlib is not part of the toolchain, so ksimage stays outside `std`, as `kscrypt` does for OpenSSL ([`lib/ksimage/docs/DESIGN-png.md`](docs/DESIGN-png.md)).

## Use it

```kspl
import ksimage/png { ., Png_error }
import std/io
import std/mem { Arena }

priv enum Failure // `!` puts each error in the variant that holds its type
    png(why: Png_error)
    io(why: io.Io_error)

fn main(): Void!Failure
    defer arena: = Arena(1 << 16)
    pixels: U8[] = ::{ 0, 128, 255, 255, 128, 0 } // 3 by 2, the rows from the top
    file: = png.encode_gray(pixels, 3, 2, 8, arena)!
    io.write_file("out.png", file)!
```

* `encode_gray(pixels, width, height, bit_depth, arena)` takes one byte a pixel at depths 1, 2, 4 and 8, and two bytes a pixel, most significant first, at depth 16.
* `encode_rgb(pixels, width, height, arena)` takes three bytes a pixel: red, green, blue.
* **What cannot be an image is refused** as a `Png_error`. That is a wrong depth, or a value too big for the depth. So is a length other than width times height pixels, and a side of 0 or past 65536.

## Read an image

```kspl
import ksimage/png_read { ., Decode_error }
import std/io
import std/mem { Arena }

priv enum Failure
    io(why: io.Io_error)
    png(why: Decode_error)

fn main(): Void!Failure
    defer arena: = Arena(1 << 16)
    file: = io.read_file("in.png", arena)!
    image: = png_read.decode(file, arena)!
    // `image.pixels` holds `image.channels` samples a pixel, rows from the top.
    io.out().s("\{image.width\} by \{image.height\}\n")
```

* `decode(data, arena)` gives an `Image`: its `width`, `height`, `channels` (1 to 4), `depth` and `pixels`.
* **Each colour type PNG has is read**: grey, grey with alpha, RGB, RGBA, and a palette. A palette image comes back as RGB, or as RGBA where it gives alpha.
* **The samples keep the file's depth.** At 16 bits a sample is two bytes, most significant first. Below 8 bits, it is one byte, as `encode_gray` takes it.
* **What cannot be read right is refused** as a `Decode_error`. That is a wrong CRC, a chunk past the file's end, a bad zlib stream, or an interlaced image.
* **A file from anyone is safe to read.** `decode` caps the unpacked rows at 64 MiB, and the pixels it gives back at 64 MiB too. `decode_within(data, limits, arena)` takes the caller's cap.

## Run it

Run `make test` from this folder with `ksplc`, a C compiler, and zlib installed ([`lib/ksimage/Makefile`](Makefile)). [`lib/ksimage/ksplc.toml`](ksplc.toml) declares the package name. A copy of this folder runs the same tests independently.

`make test-ksimage-fuzz` from the root, or `make test-fuzz` here, reads damaged PNG files on a fixed seed ([`lib/ksimage/tests/fuzz_main.kspl`](tests/fuzz_main.kspl)). The reader is built with the address sanitizer where the C compiler holds its runtime.

## What is here

| File | Content | What it needs installed |
| :-- | :-- | :-- |
| [`lib/ksimage/png.kspl`](png.kspl) | The writer: the signature, the chunks with their CRCs, and the rows compressed by zlib | zlib (`zlib1g-dev`; on MSYS2 UCRT64, `mingw-w64-ucrt-x86_64-zlib`; in macOS already) |
| [`lib/ksimage/png_read.kspl`](png_read.kspl) | The reader: the chunks and CRCs checked, the rows unpacked by zlib, the filters undone | zlib |
| [`lib/ksimage/tests/`](tests/) | Each chunk and CRC checked, and the rows read back through zlib. Files made by another encoder read, and damaged ones refused. The fuzz target | zlib |

Run `ksplc doc lib/ksimage/png.kspl` and `ksplc doc lib/ksimage/png_read.kspl` to list the published API.

## Pitfalls

**A missing zlib fails at the link, after compilation.** The linker's message names `-lz`. If the library is outside the search path, set `LIBRARY_PATH`.

## Further reading

* [`lib/ksimage/docs/DESIGN-png.md`](docs/DESIGN-png.md) explains why zlib, how its `unsigned long` crosses, how a file is read safely, and what is left out.
* [`lib/ksimage/SURFACE.txt`](SURFACE.txt) records the published API. `make surface` writes it. `make test-surface` checks it. See [`docs/SPEC-gates.md`](../../docs/SPEC-gates.md).
* [std](../../std/README.md) introduces ksimage's only KSPL dependency.
