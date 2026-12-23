# How kszip reads and writes a zip file

## What is read in KSPL, and what zlib does

**A zip file is a list of entries, and a central directory at its end that names each one.** The end record says where the directory starts and how many entries it holds. Each directory entry gives a name, a method, two sizes, a CRC-32 and where the entry's local header stands. The local header repeats most of this, and the entry's packed bytes follow it.

```
local header 1 | packed bytes 1
local header 2 | packed bytes 2
  ...
central directory: entry 1 -> where local header 1 starts
                   entry 2 -> where local header 2 starts
end record: how many entries, where the directory starts
```

A reader starts at the end and works back.

**Reading that form is a few hundred lines of KSPL.** The one hard part is deflate's decoding. Every system Kanso builds on packages zlib, so it costs one install, and it is the decoder most programs use. So `kszip/zip` calls zlib's `inflate`, and `kszip/write` its `deflate`.

* **Why it stays outside `std`**: `std` needs nothing outside the toolchain. A program pays for zlib only where it imports `kszip/zip`.

## The central directory is the record

**`open` reads the central directory, never a scan of the local headers.** The directory is what every major reader takes as the truth. A scan of the local headers can find entries the directory does not name, such as a file appended to a zip. Two readers that disagree on the list let one file pass a check and do something else.

**Each local header must agree with its central entry where a reader could differ.** The name, the method and the encryption flag must match. The CRC-32 and both sizes must match too, unless flag bit 3 moves them after the data. A header that disagrees is `damaged`. The check runs in `open`, so the list it gives holds only entries `read` can find.

**The entries must fill the directory exactly.** A count that leaves entries out, or a directory longer than its entries, is `damaged`. The end record is found from the file's end, and its comment must reach that end exactly. So a comment that holds the record's signature is never taken for it.

**Two entries of one name are refused** (`duplicate_name`). A zip that holds a name twice lets two readers pick different entries, which is how a forged file once passed a signature check. Office's own format forbids it too. The names are sorted to find a pair, so 10,000 long names cost no more than a sort.

## The caps a zip bomb meets

**A zip bomb is a small file that unpacks to far more than its size.** One entry of zeros packs about a thousand times smaller. Many entries can point at the same packed bytes, so the total grows with each entry. Nested zips multiply again.

**No entry can grow past the size its header gives.** `read` hands zlib a buffer one byte longer than that size. A header that lies small fills the buffer and fails as `size_mismatch`; one that lies large fails the same way. So a lie costs at most the cap, never more.

| Cap (`Limits`) | Default | Why |
| :-- | :-- | :-- |
| `entry_bytes`: one entry's unpacked size | 64 MiB | A Word or Excel part unpacks to a few MiB. 64 MiB is already a very large sheet |
| `total_bytes`: what all the reads of one zip unpack | 256 MiB | It bounds the memory one zip takes, however many entries point at the same bytes |
| `entries`: the entries in the directory | 10,000 | An Office file holds tens of parts. Each listed entry takes memory before anything is read |
| `ratio`: unpacked bytes for each packed byte | 200 | Real XML packs 5 to 150 times smaller. A run of one byte packs about 1,000 times |

* **The size and ratio caps are checked when an entry is read, not when the zip opens.** A large picture in a Word file then does not stop a program that reads only its text.
* **An entry of 1 MiB or less has no ratio cap.** A page of spaces packs hundreds of times smaller, and costs little memory. Without this, small files would be refused for no reason.
* **Each read counts against `total_bytes` before it unpacks**, a refused one too. Reading one entry again and again therefore cannot pass the cap.
* **Entries that share packed bytes are not refused as such.** The total cap already bounds what they can cost. Finding the overlap would need the entries sorted by offset, and it would refuse nothing the cap lets through.
* **A nested zip is never opened.** kszip gives the inner zip's bytes, and a program that opens them gives that call its own caps.

**The caps are a struct, not parameters.** `open_within` takes one `Limits`, and a caller changes the field it needs, starting from `DEFAULT_LIMITS`. A new cap then adds a field, and no caller's call changes.

## What is refused

| What | Error | Why |
| :-- | :-- | :-- |
| No end record at the file's end | `not_zip` | The file is not a zip, or it was cut short |
| A size or offset outside the file, or a wrong signature | `damaged` | Nothing past it can be trusted |
| A zip64 marker: a field of all ones in the end record, a central entry or a local header | `zip64` | The real values stand in records that are not read. Office files stay far below 4 GiB |
| A second disk | `multi_disk` | A split zip is several files; kszip reads one |
| Flag bit 0 or 6 | `encrypted` | Decryption is not offered. The entry is still listed, with `encrypted` set |
| A method other than 0 (stored) or 8 (deflate) | `unsupported_method` | `Entry.method` keeps the number, and `method_name` names it. The entry is still listed |
| Packed bytes that are not deflate, or end early | `bad_data` | zlib's own refusal |
| More or fewer bytes than the header gives | `size_mismatch` | The header lies, or the bytes are damaged |
| More entries than `Limits.entries` | `too_many_entries` | The caps above |
| An entry past `Limits.entry_bytes` or `Limits.ratio`, or reads past `Limits.total_bytes` | `entry_too_large`, `ratio_too_high`, `total_too_large` | The caps above |
| Two entries of one name | `duplicate_name` | Two readers could pick different entries |
| zlib cannot start | `zlib_failed` | No memory, or a zlib built in an unknown way |
| A CRC-32 other than the header's | `crc_mismatch` | The bytes were damaged after they were packed |

**`unsupported_method` carries no number.** A variant that carries a value takes `==` away from the whole enum, and every caller would then need a `switch` to test one error. The number is already on the entry. **Encryption and other methods are refused by `read`, not by `open`.** A program can then list such a zip, and say which entry it cannot read, and why.

## Names

**A name is returned as the bytes the zip stores.** kszip compares names byte for byte, and never makes one a path. So `../x`, `/etc/x` and `a\b` are refused nowhere: here they do no harm.

**kszip writes no entry to the disk.** Extraction is where a name becomes a path, so it is where names such as `..` must be refused. It is left out until a program needs it, and its name check comes with it.

**Flag bit 11 is reported as `utf8`, and no name is converted.** Without the flag, the format says CP437, but many tools wrote the system's code page instead. A conversion would then guess. An ASCII name, as every Office part has, reads the same either way.

## Writing: a copy keeps an entry as it was

**A program that changes one part of a Word file must not change the others.** So `copy` writes an entry's packed bytes as they stand, with its time, attributes, extra fields and comment. Nothing is unpacked and packed again, so the copy costs no zlib time, and a method kszip cannot read copies too. `replace` keeps all of that but the bytes.

* **The sizes and CRC go in the local header**, so flag bit 3 (a data descriptor after the bytes) is dropped. The reader then finds each local header in agreement with its central entry, as "The central directory is the record" above asks.
* **An encrypted entry is not copied.** The traditional encryption checks a byte that comes from the CRC or, with flag bit 3, from the time. Dropping the flag would break that check.
* **An added entry is dated 1 January 1980**, MS-DOS's first day, and has no attributes. The same bytes then make the same zip on every run.
* **What the zip cannot hold without the zip64 records is refused** (`zip64`): 65,535 entries or more, and a size or offset of 4 GiB or more. The reader refuses zip64 too, so the writer never makes a zip that kszip could not open.
* **A name written twice is refused at `finish`**, for the same reason the reader refuses it ("The central directory is the record" above). The names are sorted to find a pair, as the reader does.

## How zlib's `z_stream` crosses

**`inflate` takes a `z_stream`, a struct whose layout follows C's `unsigned long`**: 8 bytes on Linux and macOS, 4 on Windows. KSPL has no type that follows C's `long`.

* **zlib says the size itself**: `zlibCompileFlags()` gives it in bits 2 and 3. Its result is an `unsigned long` too, but every flag is in its low 4 bytes, which both sizes return.
* **One struct is declared**, with zlib's fields in zlib's order, and it takes the number type that `unsigned long` is as its type parameter: `Z_stream<|U64|>` or `Z_stream<|U32|>`. The one that matches is used. The size passed to `inflateInit2_` is that struct's, and zlib checks it.
* **`inflateInit2` is a macro**, so its function `inflateInit2_` is called, with `zlibVersion()` as the version. zlib checks only its first character.
* **Window bits of -15 read raw deflate**, with no zlib header, as a zip entry holds it.

## The tests and the fuzzing

**The tests write their zips with zlib's `compress2`**, then change the bytes they test. No zip file is committed, and no `zip` command is needed. `compress2` makes a zlib stream; its middle, without the 2-byte header and 4-byte check, is the raw deflate a zip holds. **A minimal Word file is among them**, three parts in deflate, and the test finds `word/document.xml` by name.

**The fuzzing damages three zips that the tests' writer made.** They are a Word file, a zip of both methods with a UTF-8 name, and a zip with an entry past the ratio cap. The reader opens each damaged copy, reads every entry, and checks each size and CRC-32 it reads. **Each zip that opens is then copied by `kszip/write`**, and the copy must open with the same names and CRCs.

**The writer's tests read each zip back with kszip's own reader**, which checks every local header against its central entry. It is built with the address sanitizer where the C compiler holds its runtime.
