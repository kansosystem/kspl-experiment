# How ksimage writes a PNG file

## What is written in KSPL, and what zlib does

**A PNG file is a signature and a list of chunks.** IHDR holds the size and the kind of pixels, IDAT the compressed rows, and IEND closes the file. Each chunk carries its length, its kind and a CRC. That is a few lines of KSPL, with std's `crc32` and its byte writers.

**The compression is the part not written here.** IDAT holds a zlib stream. A writer of deflate's stored blocks, which do not compress, is short. But it makes files as large as the pixels. A real deflate is a large piece of code, and zlib is on every system already. So `ksimage/png` calls zlib's `deflate`, as `kscrypt` calls OpenSSL.

* **Why it stays outside `std`**: `std` needs nothing outside the toolchain. A program pays for zlib only where it imports `ksimage/png`.

## Each row is filtered with None

**A row opens with its filter byte, and ksimage writes 0, None.** The other filters (Sub, Up, Average, Paeth) make some images smaller. zlib already finds the repeats in a plot or a map of values. So the first version leaves the choice out, and can add it later with the same API.

## How zlib's `unsigned long` crosses

**`deflate` takes a `z_stream`, a struct whose layout follows C's `unsigned long`**: 8 bytes on Linux and macOS, 4 on Windows. KSPL has no type that follows C's `long`. It crosses as kszip's `inflate` call does:

* **zlib says the size itself**: `zlibCompileFlags()` gives it in bits 2 and 3.
* **Two structs are declared**, one for each size, with zlib's fields in zlib's order. The one that matches is used, and zlib checks its size in `deflateInit_`.
* **`deflateBound` is not called**: its result is an `unsigned long` too. Its formula for zlib's default window is worked out in KSPL instead.

## How an image past 4 GiB is written

**The rows can pass 4 GiB.** Each row is its pixels and one filter byte, so a 65536 by 65536 grey image at depth 8 is 4,295,032,832 bytes, and RGB nearly three times that. Two limits stand in the way, and neither refuses an image:

* **zlib takes at most 1 GiB, and room for at most 1 GiB, in one call** (`ZLIB_PIECE`). Its `avail_in` and `avail_out` are C's `unsigned int`, 4 bytes everywhere. `deflate` is called again until the stream ends, so the pieces make one zlib stream.
* **One IDAT holds at most 2^31 - 1 bytes**, PNG's limit for a chunk's length (`IDAT_MAX`). A longer stream goes into several IDATs in a row, which a decoder joins.
* **The CRC of each chunk is std's `crc32`**, written in KSPL over a slice, so no length reaches C there.

**The test sets both limits small**: zlib is fed 7 bytes at a time, and each IDAT holds 5. The joined IDATs must inflate to the same rows as one IDAT does. An image of 4 GiB would take too much memory and time for a test.

## Why the package is named for images, not for PNG

**A later format is one more file here** (`ksimage/<format>`), not one more package. The request for zlib stands in `png.kspl` (`##link`), so a program that imports another format's file does not link zlib.

**It holds only what a program uses today**: one format, and no pixel type shared between formats. Each is added when its first user is.
