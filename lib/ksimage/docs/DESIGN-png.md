# How ksimage writes and reads a PNG file

## What is written in KSPL, and what zlib does

**A PNG file is a signature and a list of chunks.** IHDR holds the size and the kind of pixels, IDAT the compressed rows, and IEND closes the file. Each chunk carries its length, its kind and a CRC. That is a few lines of KSPL, with std's `crc32` and its byte writers.

**The compression is the part not written here.** IDAT holds a zlib stream. A writer of deflate's stored blocks, which do not compress, is short. But it makes files as large as the pixels. A real deflate is a large piece of code, and every system Kanso builds on packages zlib, so it costs one install. So `ksimage/png` calls zlib's `deflate`, and `ksimage/png_read` its `inflate`, as `kscrypt` calls OpenSSL.

* **Why it stays outside `std`**: `std` needs nothing outside the toolchain. A program pays for zlib only where it imports one of the two.

## Each row is filtered with None

**A row opens with its filter byte, and ksimage writes 0, None.** The other filters (Sub, Up, Average, Paeth) make some images smaller. zlib already finds the repeats in a plot or a map of values. So ksimage offers no choice of filter. One can be added without a change to the API.

## How zlib's `unsigned long` crosses

**`deflate` takes a `z_stream`, a struct whose layout follows C's `unsigned long`**: 8 bytes on Linux and macOS, 4 on Windows. KSPL has no type that follows C's `long`. It crosses this way:

* **zlib says the size itself**: `zlibCompileFlags()` gives it in bits 2 and 3.
* **One struct is declared**, with zlib's fields in zlib's order, and it takes the number type that `unsigned long` is as its type parameter: `Z_stream<|U64|>` or `Z_stream<|U32|>`. The one that matches is used, and zlib checks its size in `deflateInit_`.
* **`deflateBound` is not called**: its result is an `unsigned long` too. Its formula for zlib's default window is worked out in KSPL instead.

## How an image past 4 GiB is written

**The rows can pass 4 GiB.** Each row is its pixels and one filter byte, so a 65536 by 65536 grey image at depth 8 is 4,295,032,832 bytes, and RGB nearly three times that. Two limits stand in the way, and neither refuses an image:

* **zlib takes at most 1 GiB, and room for at most 1 GiB, in one call** (`ZLIB_PIECE`). Its `avail_in` and `avail_out` are C's `unsigned int`, 4 bytes everywhere. `deflate` is called again until the stream ends, so the pieces make one zlib stream.
* **One IDAT holds at most 2^31 - 1 bytes**, PNG's limit for a chunk's length (`IDAT_MAX`). A longer stream goes into several IDATs in a row, which a decoder joins.
* **The CRC of each chunk is std's `crc32`**, written in KSPL over a slice, so no length reaches C there.

**The test sets both limits small**: zlib is fed 7 bytes at a time, and each IDAT holds 5. The joined IDATs must inflate to the same rows as one IDAT does. An image of 4 GiB would take too much memory and time for a test.

## How a PNG file is read

**A PNG file can come from anyone, so nothing in it is believed before it is checked.** `ksimage/png_read` reads it in four steps:

1. **The chunks.** Each length must stay inside the file, and each CRC must match. IHDR comes first, the IDATs stand together, and IEND closes the file. A critical chunk not known is refused, since the image cannot be shown right without it.
2. **The rows unpack into a buffer of the size IHDR gives.** A zlib stream that would make more, or less, is refused as `bad_data`. The size is checked against `Limits.bytes` before anything is unpacked. So is the size of the pixels given back, which can be 32 times the rows: a 1-bit palette comes back as RGBA at 8 bits. So a small file that claims a huge image costs nothing.
3. **The filters are undone**, all five of them, row by row in place.
4. **The samples are given out.** A palette is looked up into RGB or RGBA. Other samples keep the file's depth, so 16-bit data loses nothing.

**An interlaced image is refused** (`interlaced`). Adam7 splits an image into seven passes. Reading it is about as much code again, and an encoder writes it only when asked. A caller that meets one gets an error that names it, not a wrong image.

**A `tRNS` chunk on a grey or RGB image is ignored.** It names one colour as transparent. A caller that needs that can compare the pixels with it. A `tRNS` chunk on a palette image gives the alpha, so that image comes back as RGBA.

**The reader is tested against files another encoder made**: small images from Pillow, one of each colour type and depth. It is also tested against ksimage's own writer, and with each of the five filters.

**The fuzzing damages an image before its CRCs are written, too.** A changed byte in a finished file fails its chunk's CRC, so damaged files alone never reach the palette or the filters. So the second kind of input is a short form: the header's values, the palette and the rows. The program under test builds the PNG around it (`tests/make_png.kspl`). An image that reads must have pixels of the length its size gives. A grey or RGB one is written again, and must read back as the same image.

## Why the package is named for images, not for PNG

**A later format is one more file here** (`ksimage/<format>`), not one more package. The request for zlib stands in `png.kspl` and `png_read.kspl` (`##link`), so a program that imports another format's file does not link zlib.

**It holds only what a program uses today**: one format, and no pixel type shared between formats. Each is added when its first user is.
