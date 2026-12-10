# How ksimage writes a PNG file

## What is written in KSPL, and what zlib does

**A PNG file is a signature and a list of chunks.** IHDR holds the size and the kind of pixels, IDAT the compressed rows, and IEND closes the file. Each chunk carries its length, its kind and a CRC. That is a few lines of KSPL, with std's `crc32` and its byte writers.

**The compression is the part not written here.** IDAT holds a zlib stream. A writer of deflate's stored blocks, which do not compress, is short. But it makes files as large as the pixels. A real deflate is a large piece of code, and zlib is on every system already. So `ksimage/png` calls zlib's `compress2`, as `kscrypt` calls OpenSSL.

* **Why it stays outside `std`**: `std` needs nothing outside the toolchain. A program pays for zlib only where it imports `ksimage/png`.
* **Why not libpng**: its interface is larger, built around C callbacks and `setjmp` for its errors. What it would add here is the chunks, which are short.

## Each row is filtered with None

**A row opens with its filter byte, and ksimage writes 0, None.** The other filters (Sub, Up, Average, Paeth) make some images smaller. zlib already finds the repeats in a plot or a map of values. So the first version leaves the choice out, and can add it later with the same API.

## How zlib's `unsigned long` crosses

**zlib's lengths are C's `unsigned long`**: 8 bytes on Linux and macOS, 4 on Windows. KSPL has no type that follows C's `long`.

* **A length passed by value is declared `Sz`.** Windows reads its low 4 bytes, the whole value below 4 GiB.
* **`compress2` writes its length back through a pointer.** It points at a `U64` set beforehand. Windows reads and writes its low 4 bytes, the whole value on a little-endian machine.
* **So no length may reach 4 GiB.** A side is capped at 65536 pixels, so a whole image stays below it.
* **`compressBound` is not called**: its result is an `unsigned long` too. Its documented formula is worked out in KSPL instead.

## Why the package is named for images, not for PNG

**A later format is one more file here** (`ksimage/<format>`), not one more package. The request for zlib stands in `png.kspl` (`##link`), so a program that imports another format's file does not link zlib.

**It holds only what a program uses today**: one format, and no pixel type shared between formats. Each is added when its first user is.
