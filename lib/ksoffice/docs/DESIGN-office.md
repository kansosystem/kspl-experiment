# How ksoffice reads and changes an Office file

## Why it is a package

**Every program that reads a Word or Excel file does the same first steps.** It opens the zip, finds the main part, and follows the relationships from part to part. Only then does it read cells or paragraphs. ksagent had these steps inside it, and no other program could use them.

**It stands above kszip and ksxml, not inside either.** A program that reads a zip or an XML file needs no knowledge of Office. ksoffice links zlib through kszip, so it stays outside `std` too.

**It holds only the steps that Word, Excel and PowerPoint share.** Cells, styles and paragraphs differ for each kind of file, and each program wants something else from them. ksagent, for example, makes lines of text. Those readers can stand on this layer without a change to it.

## The parts

**A part is found with the case of ASCII letters ignored**, as the format's rules for names (OPC) say. The names are sorted once, and each is found by halving. A hash map without a seed would let a crafted file choose names that all meet in one place.

**Two names that differ only in case are refused** (`duplicate_part`). Two readers could each pick another of the two, so a check of one would say nothing about the other.

**`open` reads the file's own relationships**, and refuses a zip that names no main part. So a `Package` is an Office file at least in form, and `main` always names a part. Whether the zip holds that part is what `part` says.

```mermaid
flowchart LR
    R["_rels/.rels"] -->|names the main part| W["xl/workbook.xml"]
    W -->|its own relationships| S1["xl/worksheets/sheet1.xml"]
    W --> S2["xl/worksheets/sheet2.xml"]
    W --> ST["xl/styles.xml"]
```

That is an Excel file; a Word file starts at `word/document.xml` the same way.

**A target is a name inside the zip, never a path on the disk.** Its `.` and `..` steps are taken from the folder of the part that names it. A `..` above the root is refused, not cut.

**An external target stays as written**, and is marked. A hyperlink's address is such a target, and a reader of links needs it. `find` never gives one, so its answer can always be passed to `part`.

## Errors are values, not sentences

**A program words its own messages**, in its own language. So each refusal is an `Office_error`. Where kszip or ksxml refused something, the error holds theirs. ksagent turns each into a sentence for the person.

## Two kinds of namespace

**Office can save a file as "Strict Open XML".** Its elements have the same names and meaning, but their namespaces are other URIs. For example, Word's own `http://schemas.openxmlformats.org/wordprocessingml/2006/main` becomes `http://purl.oclc.org/ooxml/wordprocessingml/main`.

**The type of the main relationship tells which kind a file is.** `Package.ns` then gives the URI the file uses, from the ordinary one. A program asks once for each namespace, and reads both kinds with the same code.

* **Why not compare local names alone**: two namespaces can use one local name in one part. ksagent compares so, since it reads a few elements, and tells the one name that meets another by its depth. A library cannot know that for its users.
* **Why not change the URIs while reading**: ksxml would have to know Office. What a program copies back must also keep the URI that the file has.
* **The two URIs differ by a rule**: another start, and no year. Two names are spelled in another way too, `extended-properties` and `custom-properties`, and `ns` holds both.
* **A relationship's `kind` is the last step of its type**, which is the same word in both kinds of file.

## A changed file keeps the rest

**`Edit` copies every part that is not named**, with its packed bytes, its place in the zip, its time and its attributes. kszip writes each header again, so the sizes stand in it even where the old one put them after the data.

**It gives bytes, and writes no file.** `std/fs` already has the safe way to write over a file. A program may also want the bytes for something else, such as an answer over HTTP.

**`replace` refuses a part that is not there; `add` is another call.** A mistyped name would otherwise make a part that nothing uses, and say nothing.

## Adding a part writes three places

A new part is not enough. Office finds a part through a relationship, and reads it by its type. Without either, Office reports the file as damaged.

```mermaid
flowchart LR
    A["e.add(picture)"] --> P["the part<br/>word/media/chart.png"]
    A --> T["its type<br/>[Content_Types].xml"]
    A --> R["its relationship<br/>word/_rels/document.xml.rels"]
    R --> I["the ID: rId9"]
    I --> D["e.replace(document)<br/>r:embed=rId9"]
```

* **One call writes all three**, so none can be forgotten.
* **The change is made in steps, not from one list of parts.** The text of the part that uses the new one must hold the ID, and nobody knows the ID before the part is added. A caller who chose the ID would first have to read which ones are free.
* **A new part that uses another new part is added without its text.** Only the second `add` gives the ID that the text holds. So `replace` takes a part just added too, once, and one edit is enough.
* **The ID is `rId` and one more than the largest number in use.** An ID of another form stays as it is and can never be the same.
* **An extension's type is written once** (`Default`), as Office does for pictures. A part gets an entry of its own (`Override`) where its extension has another type already, or where it has none. So does an `.xml` part, since `.xml` holds many types.
* **What was in those two parts stays as it stands.** The new elements go before the root's end tag, with the root's own prefix, so another program's comments and spacing are kept.
* **`replace` of a relationships part after `add` wrote into it is refused** (`changed_twice`). One of the two would be lost.
* **A root that no reader reads is refused** (`bad_root`). The relationships or the list of types can have a root of another name or namespace. An element added there would never be found, though `add` had given its ID. **Such a file still opens**, and `rels_of` gives no relationships, so its other parts can be read.
* **A part's name is ASCII.** Another name has one form in the zip and a `%`-encoded one in the relationship. Programs do not agree on how to join the two.

## The fuzzing changes each file it opens

**The fuzzing damages a whole Word file, and its two XML parts apart.** A changed byte in a zip mostly fails a part's CRC-32, so damaged files alone rarely reach the XML. So the relationships and the list of types are damaged on their own too, and the file is built around them.

**Each file that opens is then changed**: one part added, one replaced. The changed copy must open. It must hold both parts, every relationship it had, and one more under the ID `add` gave.

## What is left out

* **Removing a part.** Every part that uses it would have to change too, and only a program that knows the XML can say where.
* **Cells, paragraphs and styles**, which belong to a reader of each kind of file.
* **Files with a password.** They need decryption, which would bring OpenSSL into every program that reads an Office file.
