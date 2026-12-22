# How ksxml reads an XML document

## Why the reader is KSPL, not a C library

**XML's well-formed subset without a DTD is small**: tags, attributes, five entities, numeric references, CDATA sections, comments and instructions. Reading it is a few hundred lines of KSPL.

**A C parser is where most XML vulnerabilities live.** expat and libxml2 each had integer overflows and use-after-free errors in the last few years. Their DTD and encoding code is most of their size and most of their record. ksxml reads no DTD and one encoding, so a binding would carry all that code for nothing.

* **Why a package of its own, not a file of `std`**: few programs read XML, and most that do read Office files, which `kszip` opens first. A program that needs neither then carries neither, and `std`'s published API stays as it is.

## One event at a time

**The reader stops at each start tag, end tag and run of text** (`Reader.next`). The reader keeps no tree. Its memory then grows with the deepest nesting and the largest tag, not with the document. So the reader stays the way to read a very large document.

**A run of text is one event**, however it is written. Character data, references and CDATA sections between two tags are joined; comments and instructions inside are left out. A reader that splits text where a buffer or a section ends leaves every caller to join the pieces again.

**An element that closes itself (`<a/>`) gives a start and an end**, with `Reader.empty` set at the start. A caller then handles one shape for every element. `empty` is there for a caller that must tell the two forms apart.

**Comments and processing instructions are skipped**, not given. Office files use neither for content, and a caller that wanted them would rarely be reading data. A comment is still checked: it must close, and hold no `--`. **Text outside the root element is not given.** Only spaces may stand there; anything else is refused.

## The tree: a separate layer, read only

**`ksxml/tree` builds a tree from the reader, for a program that asks for it.** A program that reads only the reader carries no tree.

**Why a tree at all**: with the reader alone, a program finds a paragraph's style by keeping a stack of open elements and comparing depths. Ported tools grew to about three times their Python lines that way. With a tree, the same question is one line: `p.find(W, "pPr").find(W, "pStyle").attr(W, "val")`.

**Why a separate layer, not the reader's own result**: a tree's memory grows with the document. An Office part is a few MiB, and its tree fits easily. A sheet of millions of cells does not, and the reader reads it in the memory of one row.

* **`read_from` builds the element at the reader's `start`**, and leaves the reader at its end. A program can then read a large sheet one row at a time, each row as a small tree.
* **`read_next` finds the next element of a name and clears the tree's arena before it reads**, so a program cannot forget the clear. Without it, memory would hold every row's tree of a large sheet.
* **`read_from` takes the arena the tree is built in**, apart from the reader's. A program clears that arena before each row, so memory holds one row's tree, not every row's.
* **The root is read on to the document's end**, so a tree is never built from a document the reader would refuse.

**Why read only**: a program that changes a part writes new bytes at the places the tree reports. It copies the rest as it was. A tree that cannot change needs no parent links or free lists. Its elements stand in one list in document order, and each element's inside is the run of elements after it. So `iter` walks a list, and `children` steps over each child's inside.

* **An `Element` is a handle**: the element's name, and its place in that list. A program copies it freely, and a copy stays valid while the tree's arena does.
* **Text stays as the reader gives it**: a view into the document, or a value in the reader's arena. Only `text` and `all_text` over several runs, and `joined_text`, copy, joining the runs in the tree's arena.

**What it costs**: about 130 bytes an element, 96 an attribute and 24 a run of text, besides the document. The lists grow by doubling in the arena, so the peak can reach twice that.

**What a tree points to, and what outlives its arena**:

| What | Where it lies | After the tree's arena is cleared |
| :-- | :-- | :-- |
| A name, and text or a value that needed no change | The document's bytes | Valid while the bytes are |
| A value or text the reader decoded (a reference, a CR, CDATA), and a namespace URI | The reader's arena | Valid while the reader's arena is |
| The lists of elements, attributes and runs, and each `Element` | The tree's arena | Ended |
| Text joined from several runs (`text`, `all_text`, `joined_text`), and the list `not_inside` keeps | The tree's arena | Ended |

* **The tree does not copy the reader's values.** The reader writes each decoded value once, in a new place in its arena, and never reuses or frees it. So the tree points at it, and costs no copy.
* **The tree copies each `Attr`**, since the reader reuses its list of attributes at the next start tag. An `Attr` holds only views, so the copy is small.

**`iter` gives the element itself first where its name matches**, as Python's `Element.iter` does. A caller looking for every `w:t` under a run then need not ask whether the run is one.

**`not_inside` leaves out the inside of elements of a given name**, and can be called again for more names. Word repeats content that a reader must not count twice: a text box stands in both `mc:Choice` and `mc:Fallback`, and deleted text stands in `w:del`. A program that removed those elements first would need a tree that can change.

**`find`, `attr` and `text` work on an `Element?` as well**, giving none where there is no element. KSPL has no operator that passes through a missing value, so without them each step of a path would need its own `if`. The path ends in one `unwrap_or` or `if`.

## Changing a document: places in its bytes, not a writer

**A program that changes one cell of a sheet must keep everything else.** Office files hold elements from later versions and from other programs. A tree written out again loses what it does not model: the prefixes a writer chose, the order of `xmlns` declarations, the comments. Word then reports the file as damaged, or drops a part of it.

**So each thing read says where its bytes stand** (`Span`), and the program copies what lies between its changes. The reader has these places already, as it needs them to read on.

* **What has a span**: an event, an attribute's value, and an element of a tree. An element gives the whole of it, its start tag, and the place between its tags.
* **An attribute value's span leaves out the quotes**, so a new value fits between the ones that stand there. `escape_attr` escapes both kinds.
* **An element that closes itself has no place inside.** `inner_span` gives none there, not an empty place: text put into `<v/>` would stand outside every element.
* **What it costs**: 32 bytes an element and 16 an attribute in a tree. In the reader it is a sum per attribute.

**Escaping throws rather than leaves a character out.** XML has no way to write a NUL, or most other control characters. A program that got its text back without them would not know that something was lost.

## What the reader gives, and how long it lasts

**A name, and a value that needs no change, is a view into the document's bytes.** A value with a reference, a CR, or a CDATA section is decoded into the arena given to `open`. So most of a document costs no copy, and what the reader gives stays valid while the bytes and the arena do.

**The attributes of a start tag stand in a list that the next start tag reuses** (`Reader.attributes`). Each `Attr` holds views, so a copy of one stays valid. The list itself grows only to the largest tag's count.

**The decoded values are bounded by the document's size.** Each byte is decoded at most once, so the arena holds at most about as many bytes as the document, beside the lists.

## The caps

**Every cap is a field of `Limits`**, and `open_within` and `read_within` take one. The reader ignores the two caps of a tree. **Each tree counts its own elements and attributes**, so trees that `read_from` builds one after another never add up toward the caps. A caller starts from `DEFAULT_LIMITS` and changes a field, so a new cap changes no caller's call.

| Cap (`Limits`) | Default | Why |
| :-- | :-- | :-- |
| `input_bytes`: the whole document | 64 MiB | As large as one Office part kszip unpacks by default |
| `depth`: elements open at once | 256 | Word nests tables in text boxes in tables, never near this deep. It bounds the list of open elements |
| `attributes`: one start tag's, declarations included | 256 | Office tags hold a few. Each tag's attributes are checked against each other, so the work grows with the square |
| `namespaces`: declarations in scope at once | 256 | A Word part declares a few dozen at its root. Each prefix is looked up through those in scope |
| `name_bytes`: one name | 1,024 | Office names are short. A long name costs a compare at each end tag |
| `value_bytes`: one text or attribute value, as written | 16 MiB | One cell or paragraph is far smaller. It bounds what one event copies |
| `elements`: the elements of one tree | 1,048,576 | A long Word part holds a few hundred thousand. It bounds the tree's memory at about 130 MiB |
| `tree_attributes`: the attributes of one tree, all elements together | 1,048,576 | Office elements hold a few each. It bounds their memory at about 96 MiB |

* **The work of one start tag is bounded by its caps**: at most 256 attributes, each compared with the others and looked up through 256 declarations.
* **`value_bytes` counts the bytes the value takes in the document**, references and CDATA markers included. The decoded value is never longer.
* **The size is checked before anything is read.** A caller that holds the bytes already pays for them; the cap stops the reader's own work.

## What is refused

**Every refusal is an `Xml_error`, and `Reader.position` gives its line and column.** The position is computed only when asked, so a document that reads whole pays nothing for it. A column counts characters, not bytes, as an editor does. **After an error, each `next` gives the same error again.** A caller that misses one cannot read on into a document already found broken.

| What | Error | Why |
| :-- | :-- | :-- |
| `<!DOCTYPE` anywhere | `dtd` | A DTD is the only way to define an entity. With none, nothing can grow or reach another file |
| A reference to any entity but `lt`, `gt`, `amp`, `quot`, `apos` | `unknown_entity` | Without a DTD no other name means anything |
| A UTF-16 byte-order mark, or `<?` written in UTF-16 | `unsupported_encoding` | One encoding means one way to read each byte |
| A declaration naming an encoding other than UTF-8 | `unsupported_encoding` | The bytes would be read wrong; converting them is the caller's step |
| A byte sequence that is not UTF-8, overlong forms and surrogates included | `not_utf8` | The checks after this step through characters |
| A control character, `U+FFFE` or `U+FFFF`, written or referred to | `bad_char` | XML 1.0 allows them nowhere |
| Tags that close out of order, a second root, text outside the root | `mismatched_tag`, `two_roots`, `text_outside_root` | A document that is not well-formed has no single meaning |
| One attribute twice, by name or by namespace and local name | `duplicate_attribute` | Two readers could each take a different one |
| A prefix no declaration binds | `unbound_prefix` | The name would have no namespace to compare |

**The document is checked whole before the first event.** Every byte must be UTF-8 and a character XML allows. The rest of the reader then steps through characters without checking again.

**The XML declaration is read, and must stand first.** Its version must be `1.` and digits, as XML 1.0 reads any 1.x document. Its encoding, if given, must be UTF-8 in any case. A UTF-8 byte-order mark before it is skipped.

## Namespaces

**A name gives its namespace URI, its local name, its prefix and the name as written** (`Name`). A caller compares by URI and local name (`Name.is`), so a writer's choice of prefix changes nothing.

* **Each declaration lasts until its element ends.** A child can bind a prefix again; `xmlns=""` takes the default away.
* **An attribute with no prefix is in no namespace**, as the namespaces recommendation says, not in the default one.
* **`xml` is bound to its own URI in every document**, so `xml:space` needs no declaration. `xml` may be declared only to that URI, and `xmlns` never. No other prefix may take either URI.
* **A prefix bound to an empty URI is refused.** Only XML 1.1 allows taking a prefix away, and Office writes 1.0.
* **Declarations are not listed among the attributes.** A caller that needs one asks the name of an element in its scope.
* **Attributes are resolved once the whole tag is read**, since a declaration later in the same tag still applies to them.

## Line ends and spaces

**A CR, or a CR and LF together, become one LF in text**, as XML requires of every reader. In an attribute value, a tab, CR or LF becomes a space. A character given by a reference (`&#10;`) is kept as it is.

## The tests and the fuzzing

**The tests read whole documents and compare a short trace of their events**, or the error each ends in. The tree's tests find elements of a Word part by path and by `iter`, and check each cap and error. Among them are a Word part, prefixes bound again, every reference, CDATA, a billion-laughs document, each cap, bad UTF-8 and a byte-order mark.

**The fuzzing damages three documents**: a Word part, an Excel part, and one of comments, CDATA and namespaces bound again. The program under test reads each damaged copy to its end. It checks that elements pair, that each cap holds, and that an error is given again. It then builds a tree of each document read whole, which must hold the same elements and text. It is built with the address sanitizer where the C compiler holds its runtime.
