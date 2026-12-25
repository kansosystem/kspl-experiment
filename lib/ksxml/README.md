# ksxml

ksxml reads an XML document from memory, one event at a time: a start tag, an end tag, or a run of text. The reader keeps no tree. A program that wants one builds it from the reader with `ksxml/tree`. Each name gives its namespace URI and local name. A Word or Excel part (`word/document.xml`, `xl/worksheets/sheet1.xml`) is such a document, read after its zip is unpacked.

ksxml is plain KSPL, with no C library. It reads no DTD, so no entity can grow a document or reach a file outside it ([`lib/ksxml/docs/DESIGN-xml.md`](docs/DESIGN-xml.md)).

## Use it

```kspl
import ksxml/xml { ., Xml_error }
import std/io
import std/mem { Arena }
import std/strfmt as _strfmt

priv const W: U8[] = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"

priv enum Failure // `!` puts each error in the variant that holds its type
    io(why: io.Io_error)
    xml(why: Xml_error)

fn main(): Void!Failure
    defer arena: = Arena(1 << 20)
    data: = io.read_file("document.xml", arena)!
    $r: = xml.open(data, arena)
    $in_text: = false
    for
        ev: = r.next() catch why // `catch`, to say where before it leaves
            p: = r.position()
            io.err().s("not well-formed at line \{p.line\}, column \{p.column\}\n")
            throw .xml(why)
        if ev == xml.Event.done
            break
        if ev == xml.Event.start
            in_text = r.name.is(W, "t")
        else if ev == xml.Event.end
            in_text = false
        else if in_text
            io.out().s(r.text)
```

| Call | What it gives |
| :-- | :-- |
| `xml.open(data, arena)` | A `Reader` at the document's start, within `DEFAULT_LIMITS` |
| `xml.open_within(data, limits, arena)` | The same, within the caller's caps |
| `r.next()` | The next `Event`: `start`, `end`, `text` or `done`, or an `Xml_error` |
| `r.name` | The element's `Name`, at a `start` or an `end`: `uri`, `local`, `prefix`, `qname` |
| `r.text` | The characters of a `text`, with references replaced |
| `r.empty` | Whether the start tag closes itself (`<a/>`); its `end` comes next |
| `r.attr(uri, local)` | One attribute's value, or none; an attribute with no prefix has an empty `uri` |
| `r.attributes()` | Every attribute of the start tag, the `xmlns` declarations left out |
| `r.span()` | The bytes of the last event in `data`: a whole tag, or a run of text |
| `a.value_span` | On an `Attr` from `attributes()`: the bytes of its value as written, between the quotes |
| `r.depth()` / `r.skip()` | How many elements are open / at a `start`, a move past the whole element |
| `r.position()` | The line and column where the last event or the error starts |

* **What is not well-formed is refused** as an `Xml_error`, never read wrong. That covers a DTD, an entity other than XML's five, an encoding other than UTF-8, and each cap passed.
* **The caps are `Limits`**: the document's size, nesting depth, attributes in one tag, declarations in scope, a name's bytes and a value's bytes. A tree adds two, which the reader does not count: the elements in one tree, and the attributes of all its elements together. Start from `xml.DEFAULT_LIMITS` and change a field. The defaults and their reasons are "The caps" in [`lib/ksxml/docs/DESIGN-xml.md`](docs/DESIGN-xml.md).
* **`xml.XML_NS`** is the URI of the `xml` prefix, as in `r.attr(xml.XML_NS, "space")`.

## Read it as a tree

A tree suits a document already in memory, such as a Word part. The program then asks for an element by its place, as Python's ElementTree does. This prints each paragraph's style and its text, leaving out deleted text:

```kspl
import ksxml/tree
import ksxml/xml { Xml_error }
import std/io
import std/mem { Arena }
import std/strfmt as _strfmt

priv const W: U8[] = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"

priv enum Failure
    io(why: io.Io_error)
    xml(why: Xml_error)

fn main(): Void!Failure
    defer arena: = Arena(1 << 20)
    data: = io.read_file("document.xml", arena)!
    root: = tree.read(data, arena)!
    for p in root.iter(W, "p")
        style: = p.find(W, "pPr").find(W, "pStyle").attr(W, "val").unwrap_or("")
        io.out().s(style).s(": ")
        for t in p.iter(W, "t").not_inside(W, "del")
            io.out().s(t.text())
        io.out().s("\n")
```

| Call | What it gives |
| :-- | :-- |
| `tree.read(data, arena)` | The root `Element`, or the reader's `Xml_error`, within `xml.DEFAULT_LIMITS` |
| `tree.read_within(data, limits, arena)` | The same, within the caller's caps |
| `tree.read_from(r, arena)` | The element at the reader's `start`, or the next one, built in `arena`; `r.position()` says where an error is |
| `tree.read_next(r, uri, local, arena)` | The next element of that name at any depth, built in `arena` after clearing it, or none at the document's end |
| `e.name` | The element's `Name`, as the reader gives it |
| `e.attr(uri, local)` / `e.attributes()` | One attribute's value, or none / every attribute, `xmlns` ones left out |
| `e.text()` | Its own text, the runs between its children joined |
| `e.all_text()` | The text of it and every descendant, in document order |
| `e.span()` / `e.tag_span()` | Its bytes in the document: the whole element / its start tag |
| `e.inner_span()` | The bytes between its two tags, or none where it closes itself (`<a/>`) |
| `e.children()` / `e.find_all(uri, local)` | Its children / its children of that name, for a `for` |
| `e.find(uri, local)` | Its first child of that name, or none |
| `e.iter(uri, local)` | It and its descendants of that name, in document order; the element itself first where it matches |
| `….not_inside(uri, local)` | The same elements, leaving out the inside of each element of that name |
| `….joined_text()` | The own text of each of those elements, joined in order (Python's `"".join(t.text for t in e.iter(T))`) |

* **`find`, `attr` and `text` also work on an `Element?`**, and give none where there is no element. So a path of `find` calls stays one line, with one `unwrap_or` or `if` at its end.
* **The tree lives in the arena it is built in.** It costs about 130 bytes an element, 96 an attribute and 24 a run of text. The document's bytes must stay too: names and most text are views into them.
* **A document too large for a tree reads with the reader.** `tree.read_next` builds one part at a time, such as one row of a sheet, and leaves the reader at that part's end. `tree.read_from` does the same for a part the program found itself.

### Read a large part one row at a time

Give `read_next` an arena of its own. It clears that arena before each row, so memory holds one row's tree, however many rows the sheet has:

```kspl
import ksxml/tree
import ksxml/xml { ., Xml_error }
import std/io
import std/mem { Arena }

priv const S: U8[] = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"

priv enum Failure
    io(why: io.Io_error)
    xml(why: Xml_error)

fn main(): Void!Failure
    defer arena: = Arena(1 << 20)
    defer rows: = Arena(1 << 16)
    data: = io.read_file("sheet1.xml", arena)!
    $r: = xml.open(data, arena)
    for
        row: = tree.read_next(r@, S, "row", rows)! catch // none: the document has ended
            break
        for v in row.iter(S, "v")
            io.out().s(v.text()).s(" ")
        io.out().s("\n")
```

* **What outlives the next `read_next`**: names, attribute values and text the tree gave. They lie in the document's bytes or the reader's arena (`arena` here), which the reader never reuses.
* **What ends with it**: each `Element`, and text that `text()` or `all_text()` joined from several runs. Copy such text to another arena to keep it.
* **Each tree counts its own elements and attributes** against `Limits.elements` and `Limits.tree_attributes`. Rows read one after another never add up toward the caps.

## Change one place, and keep the rest

ksxml writes no document. A program that changes one value copies the document's bytes before and after it, and escapes only the text it puts in. Every other byte then stays as it was. This gives the first sheet of a workbook a new name:

```kspl
import ksxml/tree
import ksxml/xml { ., Xml_error }
import std/io
import std/mem { Arena }

priv const S: U8[] = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"

priv enum Failure
    io(why: io.Io_error)
    xml(why: Xml_error)
    no_sheet

fn main(): Void!Failure
    defer arena: = Arena(1 << 20)
    data: = io.read_file("workbook.xml", arena)!
    root: = tree.read(data, arena)!
    sheet: = root.find(S, "sheets").find(S, "sheet") catch
        throw .no_sheet
    name: = xml.escape_attr("Q1 & Q2", arena)!
    for a in sheet.attributes()
        if a.name.is("", "name")
            io.out().s(data.sub(0, a.value_span.start)).s(name)
                .s(data.sub_from(a.value_span.end))
```

| Call | What it gives |
| :-- | :-- |
| `xml.escape_text(text, arena)` | The text fit to stand between two tags |
| `xml.escape_attr(text, arena)` | The text fit to stand in an attribute value, in either quotes |

* **What was escaped reads back the same**: a CR in both, and a tab and a line feed in a value, become references. Text that needs no change is given back without a copy.
* **A character XML cannot hold is refused**, as `bad_char`, and broken UTF-8 as `not_utf8`. Decide what stands in its place before the call.
* **To make several changes, go from the start of the document to its end.** A span is a place in the bytes that were read, not in the bytes written.

## Run it

Run `make test` from this folder with `ksplc` and a C compiler installed ([`lib/ksxml/Makefile`](Makefile)). [`lib/ksxml/ksplc.toml`](ksplc.toml) declares the package name. A copy of this folder runs the same tests independently. `make debug` from the root runs them too.

`make test-ksxml-fuzz` from the root, or `make test-fuzz` here, reads damaged documents on a fixed seed ([`lib/ksxml/tests/fuzz_main.kspl`](tests/fuzz_main.kspl)). Each one that reads whole is built as a tree too. The reader is built with the address sanitizer where the C compiler holds its runtime.

## What is here

| File | Content |
| :-- | :-- |
| [`lib/ksxml/xml.kspl`](xml.kspl) | The reader: the encoding check, the declaration, tags, references, namespaces and the caps |
| [`lib/ksxml/tree.kspl`](tree.kspl) | The tree built from the reader: finding elements by name, their text, and the tree's caps |
| [`lib/ksxml/tests/`](tests/) | Documents read whole and compared as a trace of events, trees searched, each refusal, and the fuzz target |

Run `ksplc doc lib/ksxml/xml.kspl` and `ksplc doc lib/ksxml/tree.kspl` to list the published API.

## Pitfalls

* **Compare names by `uri` and `local`, not by `qname`.** A writer chooses its own prefixes: one file says `w:t`, another `ns0:t`, and both mean the same element.
* **`text()` is the element's own text; `all_text()` takes in its descendants'.** A Word paragraph `w:p` holds its text in `w:t` elements below it, so its `text()` is empty.
* **Comments and processing instructions are not given.** Text on both sides of a comment comes as one `text`.
* **What the reader gives lives in the document's bytes or the reader's arena.** Keep both while a name or value is in use. The list `attributes()` gives is reused at the next start tag; copy an `Attr` to keep it.
* **A document in another encoding is refused, not converted.** Convert it to UTF-8 first, and remove its declaration's `encoding`.

## Further reading

* [`lib/ksxml/docs/DESIGN-xml.md`](docs/DESIGN-xml.md) explains each cap and refusal, how namespaces resolve, why the reader is KSPL, and why the tree is a separate layer.
* [`lib/ksxml/SURFACE.txt`](SURFACE.txt) records the published API. `make surface` writes it. `make test-surface` checks it. See [`docs/SPEC-gates.md`](../../docs/SPEC-gates.md).
* [std](../../std/README.md) introduces ksxml's only dependency.
