# ksoffice

ksoffice finds the parts of a Word, Excel or PowerPoint file. Such a file (`.docx`, `.xlsx`, `.pptx`) is a zip of XML parts, and small XML parts beside them say which part uses which. ksoffice reads those relationships and gives each part's bytes. It also writes the file again with some parts changed or added, and every other part as it was.

[kszip](../kszip/README.md) reads and writes the zip, and [ksxml](../ksxml/README.md) reads the XML. ksoffice knows no cells and no paragraphs: a program reads those from the part's XML ([`lib/ksoffice/docs/DESIGN-office.md`](docs/DESIGN-office.md)).

## Read a part

This prints the names of a workbook's sheets, and the part that holds each one:

```kspl
import ksoffice/package { ., Office_error }
import ksxml/tree
import ksxml/xml { Xml_error }
import std/{io, list}
import std/mem { Arena }

priv const S: U8[] = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
priv const R: U8[] = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"

priv enum Failure // one variant for each kind of failure that main meets
    io(why: io.Io_error)
    office(why: Office_error)
    xml(why: Xml_error)

fn main(): Void!Failure
    defer arena: = Arena(1 << 20)
    data: = io.read_file("book.xlsx", arena)!
    file: = package.open(data, arena)!
    book: = file.part(file.main, arena)!
    rels: = file.rels_of(file.main, arena)!
    root: = tree.read(book, arena)!
    s: = file.ns(S, arena)
    for sheet in root.iter(s, "sheet")
        id: = sheet.attr(file.ns(R, arena), "id").unwrap_or("")
        for r in rels
            if r.id.equals(id)
                name: = sheet.attr("", "name").unwrap_or("")
                io.out().s(name).s(": ").s(r.target).s("\n")
```

**A `!` after a call ends `main` where the call fails**, and puts the error in the variant of `Failure` that holds its type. The program then prints which call failed and how, such as `main() failed with io: file_not_found`, and exits with 1.

| Call | What it gives |
| :-- | :-- |
| `package.open(data, arena)` | A `Package`, read within kszip's `DEFAULT_LIMITS` |
| `package.open_within(data, limits, arena)` | The same, within the caller's caps |
| `file.main` | The main part's name, such as `xl/workbook.xml` |
| `file.part(name, arena)` / `file.has(name, arena)` | A part's bytes, unpacked and checked / whether it is there |
| `file.rels_of(name, arena)` | The relationships of a part, in the order written; `""` asks for the file's own |
| `package.find(rels, kind)` | The first relationship of a kind, such as `"styles"`, to a part inside the file |
| `file.ns(uri, arena)` | The URI this file uses for one of Office's namespaces |
| `package.rels_name(name, arena)` | The name of the part that holds a part's relationships |

A `Rel` gives its `id`, its `kind`, its `target` and whether it is `external`. An external target, such as a web page, is not a part, so do not pass it to `part`.

## Change a part, and keep the rest

This adds a picture to a Word file, and puts the picture's ID where the document's text says `PICTURE_ID`:

```kspl
import ksoffice/package { ., Added, Office_error }
import std/{fs, io, str}
import std/mem { Arena }

priv const IMAGE: U8[] =
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image"

priv enum Failure
    io(why: io.Io_error)
    office(why: Office_error)
    fs(why: fs.Fs_error)

fn main(): Void!Failure
    defer arena: = Arena(1 << 20)
    data: = io.read_file("report.docx", arena)!
    picture: = io.read_file("chart.png", arena)!
    file: = package.open(data, arena)!
    text: = file.part(file.main, arena)!
    $e: = file.edit(arena)
    id: = e.add(Added::{ .part = "word/media/chart.png", .content_type = "image/png",
        .data = picture, .from = file.main, .rel_type = IMAGE })!
    e.replace(file.main, text.replace("PICTURE_ID", id, arena))!
    fs.replace_file("report.docx", e.finish()!, .kept)!
```

| Call | What it does |
| :-- | :-- |
| `file.edit(arena)` | Starts a changed copy; the file read stays as it was |
| `e.replace(name, data)` | Gives a part new bytes |
| `e.add(Added::{ … })` | Adds a part, its type and its relationship, and gives the relationship's ID, such as `rId9` |
| `e.finish()` | Gives the changed file's bytes |

* **Call `add` first, then `replace` the part that uses the new one.** That part's XML must hold the ID, which only `add` knows.
* **A part just added can use another new part**, as a new header uses its picture. Add the header with `.data = ""`, add the picture, then `replace` the header with the text that holds the ID.
* **A part that is not named is copied as it stands**: its packed bytes, its place, its time and its attributes.
* **Use `fs.replace_file` to write over the old file.** It writes a file beside it, then renames that one. So a failure half way leaves the old file whole.
* **`replace` refuses a part that is neither in the file nor just added** (`no_part`), so a mistyped name adds nothing.
* **To change one place inside a part**, use the places ksxml gives ("Change one place, and keep the rest" in [`lib/ksxml/README.md`](../ksxml/README.md)).

## Run it

Run `make test` from this folder with `ksplc`, a C compiler and zlib installed ([`lib/ksoffice/Makefile`](Makefile)). [`lib/ksoffice/ksplc.toml`](ksplc.toml) declares the package's name and the packages it uses.

`make test-ksoffice-fuzz` from the root, or `make test-fuzz` here, reads damaged Office files on a fixed seed ([`lib/ksoffice/tests/fuzz_main.kspl`](tests/fuzz_main.kspl)). The reader is built with the address sanitizer where the C compiler holds its runtime.

## What is here

| File | Content |
| :-- | :-- |
| [`lib/ksoffice/package.kspl`](package.kspl) | The parts, their relationships, the namespaces of a Strict file, and the changed file |
| [`lib/ksoffice/tests/`](tests/) | Files read, changed and added to, both kinds of namespace, each refusal, and the fuzz target |

Run `ksplc doc lib/ksoffice/package.kspl` to list the published API.

## Pitfalls

* **Pass every Office namespace through `file.ns`.** A file saved as "Strict Open XML" gives the same elements other URIs. A program that compares with the ordinary URI finds nothing in such a file, and no error says so.
* **A file with a password is not a zip.** Office encrypts it inside the container of the old formats, so it is refused as `compound`, as an old `.doc` or `.xls` is.
* **A changed file loses its digital signature's validity.** The signature covers the parts' bytes, so Office reports it as invalid.
* **An error names no part.** The caller knows which part it asked for; for `rels_of`, `package.rels_name` gives the name.

## Further reading

* [`lib/ksoffice/docs/DESIGN-office.md`](docs/DESIGN-office.md) explains what each rule is for, and what is left out.
* [`lib/ksoffice/SURFACE.txt`](SURFACE.txt) records the published API. `make surface` writes it. `make test-surface` checks it. See [`docs/SPEC-gates.md`](../../docs/SPEC-gates.md).
* [kszip](../kszip/README.md) reads and writes the zip, and sets the caps.
* [ksxml](../ksxml/README.md) reads a part's XML, and says where each thing stands in it.
* [std](../../std/README.md) introduces the standard library.
