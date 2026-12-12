# kszip

kszip reads zip files from memory. It lists the entries, and gives one entry's bytes, unpacked. A Word or Excel file (`.docx`, `.xlsx`) is a zip of XML parts, so a program reads such a file through kszip.

The file's form is read in KSPL, and the deflate decoding is zlib's. A program links zlib where it imports `kszip/zip`. zlib is not part of the toolchain, so kszip stays outside `std`, as `ksimage` does ([`lib/kszip/docs/DESIGN-zip.md`](docs/DESIGN-zip.md)).

## Use it

```kspl
import "kszip/zip"
import "std/io"
import "std/mem" { Arena }

fn main(): I32
    defer arena: = Arena(1 << 20)
    data: = io.read_file("report.docx", arena) catch
        return 1
    z: = zip.open(data, arena) catch
        return 2
    for e in z.entries
        io.out().s(e.name).s("\n")
    part: = z.find("word/document.xml") catch
        return 3
    xml: = part.read(arena) catch
        return 4
    io.out().s(xml)
    return 0
```

| Call | What it gives |
| :-- | :-- |
| `zip.open(data, arena)` | The central directory as a `Zip`, read within `DEFAULT_LIMITS` |
| `zip.open_within(data, limits, arena)` | The same, within the caller's caps |
| `z.entries` | Every `Entry`, in the zip's order: `name`, `size`, `packed_size`, `method`, `crc`, `utf8`, `encrypted` |
| `z.find(name)` | The entry of exactly that name, or none |
| `entry.read(arena)` | The entry's bytes, unpacked, with their size and CRC-32 checked |
| `zip.method_name(method)` | A method's name for a message, such as `bzip2` |

* **What cannot be read is refused** as a `Zip_error`, never read wrong. That covers a damaged file, a zip64 or split zip, and an encrypted entry. It also covers a method other than stored or deflate, and each cap passed.
* **The caps are `Limits`**: one entry's size (64 MiB), all the reads' total (256 MiB), the number of entries (10,000), and the ratio of unpacked to packed size (200). Start from `zip.DEFAULT_LIMITS` and change a field.

## Run it

Run `make test` from this folder with `ksplc`, a C compiler, and zlib installed ([`lib/kszip/Makefile`](Makefile)). [`lib/kszip/ksplc.toml`](ksplc.toml) declares the package name. A copy of this folder runs the same tests independently.

`make test-kszip-fuzz` from the root, or `make test-fuzz` here, reads damaged zips on a fixed seed ([`lib/kszip/tests/fuzz_main.kspl`](tests/fuzz_main.kspl)). The reader is built with the address sanitizer where the C compiler holds its runtime.

## What is here

| File | Content | What it needs installed |
| :-- | :-- | :-- |
| [`lib/kszip/zip.kspl`](zip.kspl) | The reader: the end record, the central directory, each local header, and zlib's inflate | zlib (`zlib1g-dev`; on MSYS2 UCRT64, `mingw-w64-ucrt-x86_64-zlib`; in macOS already) |
| [`lib/kszip/tests/`](tests/) | Zips written with zlib's deflate, then read back, damaged and refused | zlib |

Run `ksplc doc lib/kszip/zip.kspl` to list the published API.

## Pitfalls

* **A name is bytes, not a path.** kszip writes nothing to the disk, so a name such as `../x` or `C:\x` does no harm here. A program that writes entries to files must check each name itself. kszip does not offer that step today.
* **`utf8` says only what the zip claims.** Without flag bit 11, the name's encoding is unknown: old tools wrote CP437, Japanese Windows Shift_JIS. An ASCII name, as every Office part has, reads the same either way.
* **What `read` gives lives in the arena it was given.** The names, by contrast, are views into the zip's bytes, so keep those bytes while the names are in use.
* **Each read counts against the total cap**, a refused one too. A program that reads one large part twice spends the cap twice. The count is shared by the zip's entries and has no lock, so read one zip's entries from one thread.
* **A missing zlib fails at the link, after compilation.** The linker's message names `-lz`. If the library is outside the search path, set `LIBRARY_PATH`.

## Further reading

* [`lib/kszip/docs/DESIGN-zip.md`](docs/DESIGN-zip.md) explains each cap and refusal, how zlib's `z_stream` crosses, and what is left out.
* [`lib/kszip/SURFACE.txt`](SURFACE.txt) records the published API. `make surface` writes it. `make test-surface` checks it. See [`docs/SPEC-gates.md`](../../docs/SPEC-gates.md).
* [std](../../std/README.md) introduces kszip's only KSPL dependency.
