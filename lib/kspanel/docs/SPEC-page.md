# kspanel — the messages between a window and its page

**This document sets what a kspanel program's server answers, and the messages that pass between the program and its page.** The page is kspanel's own, the same for every program, so its reader is whoever changes kspanel or checks a program from outside. A program's writer needs only [`SPEC-api.md`](SPEC-api.md).

**The server follows [`../../../docs/SPEC-local-server.md`](../../../docs/SPEC-local-server.md) for four things**, and this document does not repeat them. It listens on the loopback alone. It answers only to the loopback's name. It asks for the token as set there. Every answer carries the guard headers. That document is the canonical source for those rules.

**It differs from that protocol in these ways.**

* **The program sends to the page.** There, only the page asks. Here, the page is the program's own screen, so the program sends each change as it happens, on one stream.
* **A file dialog reaches any folder of the machine**, where that protocol keeps the page inside one root. The program is the person's own, with the person's own rights, and a file dialog that stayed in one folder would be of little use. The page still reaches no file by a path of its own. The program lists a folder only while a dialog stands, and only in the stream, which needs the token.
* **More than the page goes out without the token**: the page's script, its look and nothing else. They are the library's own bytes.
* **The page allows the server's own script**, where that protocol's page names its scripts by hashes.

## What the server answers

| Request | Token | Answer |
| :-- | :-- | :-- |
| `GET /`, `GET /index.html` | not needed | 200, the page |
| `GET /kspanel.css` | not needed | 200, the page's look |
| `GET /kspanel.js`, `GET /clipboard.js`, `GET /dialog.js`, `GET /image.js`, `GET /log.js`, `GET /menu.js`, `GET /place.js`, `GET /split.js`, `GET /table.js`, `GET /tabs.js` | not needed | 200, the page's script: one file, and the nine it imports as modules |
| `POST /api/event` | needed | 202 `{}` once the event is queued for the window |
| `GET /api/stream` | needed | 200, a stream of frames that does not end by itself |

**The fixed files, which need no token, are the library's own bytes**, the same for every program. They hold nothing of the program that serves them.

**No path lists a folder or names a file of the machine.** A file dialog's names travel in the stream, which needs the token ("A dialog's question" below).

**The page states its own policy in a `<meta>`**: `default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src blob:; base-uri 'none'; form-action 'none'`. So the page runs the server's own script alone, and asks the server alone. A picture it shows is one its own script made: the window's icon.

### How it refuses

**The checks run on a request's head, before its body is waited for.** They run in the table's order. Every refusal says what happened in its body, holds no token, and ends the connection.

| Order | Status | When |
| :-- | :-- | :-- |
| 1. The request's form | 400 | The head cannot be read |
| | 413 | The head names a body longer than 65536 bytes |
| | 431 | The head is longer than `std/http` reads |
| 2. The host | 403 | `Host` names anything but the loopback, the page included |
| 3. The token | 401 | No token, or another token, on anything but the fixed files |
| 4. The path | 404 | A path the server does not have |
| | 405 | `/api/event` with another method than POST, or `/api/stream` with another than GET |
| 5. The body | 400 | An event's body is not an event (below) |
| | 503 | The program has ended its window |

**A request without the token learns nothing of the paths**: 401 comes before 404 and 405.

## What the page sends: an event

**An event is one JSON object in the body of `POST /api/event`.**

| Member | Value |
| :-- | :-- |
| `page` | The number this page's stream was given (below), above 0 |
| `id` | The part's number, above 0 |
| `n` | The number of the last frame the page has shown. Left out, the page says nothing about it |
| `kind` | `"click"`, `"down"`, `"text"`, `"check"`, `"choose"`, `"number"`, `"press"`, `"pick"`, `"select"`, `"more"`, `"answer"`, `"name"`, `"done"` or `"bounds"` |
| `value` | By kind, in the table below |
| `row`, `column` | For `press` and `pick`: the row's key, above 0, and the column's place, from 0. For `select`, `row` alone |
| `serial` | For `answer`, `name` and `done`: the number of the question or of the copy, above 0 |
| `at` | For `down`: when it happened, in whole milliseconds of the page's own clock |

| `kind` | What the person did | `value` |
| :-- | :-- | :-- |
| `click` | Pressed a button | none |
| `down` | Pressed a button that holds, or let it go. Such a button sends no `click` | `true` as it goes down, `false` as it comes up |
| `text` | Left a text in a line edit | A string |
| `check` | Set or cleared a checkbox, or pressed a toggle button in or out | `true` or `false` |
| `choose` | Chose in a drop-down; chose a tab; chose an item of a menu | The place, from 0: the item's, the tab's, or the menu's line among every line of its part |
| `number` | Left a number in a spin box; left a splitter's divider | A whole number; for a divider, the first pane's share in percent |
| `press` | Pressed the button in a table's cell | none |
| `pick` | Chose in the drop-down of a table's cell | The item's place, from 0 |
| `select` | Chose another row of a table that takes a choice | none |
| `more` | Nothing: the page has shown a log's lines, and can take the next piece | none |
| `answer` | Pressed a button of a message; gave a file dialog up | The button's place, from 0; for a file dialog, 0 |
| `name` | Asked a file dialog for a name: a file's, a folder's, or `..` | A string |
| `done` | Nothing: the page says how a copy went | `true` once the clipboard holds it, `false` where the browser refused |
| `bounds` | Where the window stands: once as the page loads, then each time it settles after a move or a resize. `id` is 1, the body | `x`, `y`, `width` and `height`: its place and its whole size, in points |

```
{"page":1,"n":2,"id":6,"kind":"click"}
{"page":1,"n":2,"id":3,"kind":"text","value":"pump-7"}
{"page":1,"n":5,"id":9,"kind":"pick","row":4,"column":1,"value":2}
{"page":1,"n":6,"id":14,"kind":"answer","serial":3,"value":1}
{"page":1,"n":7,"id":14,"kind":"name","serial":4,"value":"bench.log"}
```

**202 says that the event is queued, not that a part took it.** The window drops an event where:

* `page` is not the page that shows the window now;
* no part has that `id`, or the part is of another kind than `kind` needs;
* the part is switched off;
* a `choose` names no item, or was made before the page had the drop-down's new items (`n`);
* a `number` is outside the spin box's bounds;
* a `press` or a `pick` names a row the table no longer has, or a cell of another kind, or a cell switched off;
* a `choose` names no tab, or a menu's line that is no item, or an item switched off;
* a splitter's `number` is below 5 or above 95;
* an `answer` or a `name` names another `serial` than the question that stands, or a button the message does not have;
* a `done` names another `serial` than the last copy's;
* a dialog stands, and the event is for another part. `more`, `done` and `bounds` are not dropped for that: no person made them. Nor are `text` and `number`: a field sends what was typed as the dialog takes its focus.

**A dropped change is undone on the page.** The page showed a mark, a choice, a text or a number at once. So where the window drops one, its next frame carries the value that the program holds. A dropped press leaves nothing to undo, and nothing is sent for it.

**The person's change wins over a value that crossed it.** Where the program set the same part in a frame after `n`, the page shows the program's value and the part holds the person's. The next frame then carries the part's value again.

**The page sends its events one after another**, so they arrive in the order the person made them.

### When the page sends a field's text

| Rule | Detail |
| :-- | :-- |
| After a pause | 150 ms after the last change with no further one |
| At once | At Enter, when the person leaves the field, and when the page closes |
| Never during a composition | From `compositionstart` to `compositionend`, and for an input event that says `isComposing` |
| Only a changed text | A text equal to the last one sent is not sent again |
| Only a whole number, for a spin box | Not empty, a whole number, within the bounds, and at most 2^53 - 1 either side of 0. JavaScript changes a larger one |

## What the program sends: frames

**The stream's body is in chunks, and holds frames in the format of server-sent events**: `data: `, one JSON object on one line, then an empty line. A line that starts with `:` is a comment, which a reader skips. The page reads the stream with `fetch`, which sends the token's header.

### The whole window

**A stream's first frame holds every part.** So does a later frame, after the program gave a part that the page has a new name or a new place.

```
data: {"n":1,"page":1,"title":"Pump panel","parts":[{"id":1,"kind":"column","in":0,"name":""},{"id":2,"kind":"button","in":1,"name":"Go","text":"Go","off":false}]}
```

| Member | Value |
| :-- | :-- |
| `n` | The frame's number |
| `page` | The number given to this stream. A later stream's is larger |
| `title` | The window's title |
| `icon` | Where the program set one: `type`, `image/png` or `image/svg+xml`, and `data`, its bytes in base64. The page shows it as its icon |
| `bounds` | Where the program asked for a size or remembers one: `width` and `height`, then `x` and `y` where a place is asked too. The page sets them once as it loads |
| `resize` | Where the program resized the window: `width` and `height`. It travels in a frame of changes too, once |
| `parts` | Every part, in the order the program made them. A part's holder stands before it |

| Member of a part | On | Value |
| :-- | :-- | :-- |
| `id` | all | Its number, from 1. Part 1 is the body |
| `kind` | all | `column`, `row`, `grid`, `label`, `button`, `checkbox`, `dropdown`, `line_edit`, `spin_box`, `toggle`, `image`, `table`, `log`, `group`, `tabs`, `tab`, `split`, `menu_bar`, `menu`, `dialog` or `clipboard` |
| `in` | all | The `id` of the part that holds it. 0 for the body, and for a part that stands in no box: a menu bar, a menu, the dialogs, the clipboard |
| `name` | all | The name a check finds it by; the page sets it as `data-name` |
| `stretch` | where set | `true`: it takes the free room along its holder |
| `span` | where above 1 | How many columns of its grid it takes |
| `columns`, `wide` | grid | The number of columns, and the places of those that take the free width |
| `low`, `high` | spin box | Its bounds, both included. The page makes it as wide as the longer of the two, in digits |
| `text` | all but a column, a row, a grid and a part in no box | A label's or a button's text, the text beside a checkbox, a field's label. A group's and a tab's title. For an image, a table, a log, tabs and a splitter: the label a screen reader says, which the page does not show |
| `off` | controls | `true`: the person cannot use it |
| `tint` | label, where not plain | `muted`, `red`, `yellow`, `green` or `blue`: the colour of its text |
| `strong` | label, where bold | `true`: its text is bold |
| `shown` | any part in a box, where hidden | `false`: the part and its label take no room. A hidden pane of a splitter hides the divider too |
| `holds`, `held` | button that holds | `holds` is `true`: the page sends `down` for each press, and no `click`. `held` is whether it is held, which the page shows pressed in |
| `items`, `index` | drop-down | The items' texts, and the chosen one's place |
| `value` | line edit | Its text |
| `checked` | checkbox, toggle button | Its mark; for a toggle button, whether it is pressed in |
| `number` | spin box | Its number |
| `width`, `height`, `scale`, `format` | image | Its size in pixels, the points one pixel takes along each side, and `mono`, `rgb` or `rgba` |
| `colours` | `mono` image | Two numbers, each 0xRRGGBB: the colour of a 0 bit, then of a 1 bit |
| `pixels` | image | Its bytes in base64, row by row from the top left |
| `columns`, `rows` | table | The headers' texts, and every row (below) |
| `hidden` | table, where a column is hidden | The places of the columns the page hides, from 0 |
| `selectable`, `selected` | table that takes a choice | `true`: a press on a row chooses it. The chosen row's key, 0 for none |
| `reset`, `lines`, `more` | log | Below |
| `chosen` | tabs | The place of the tab that shows, from 0. The tabs are the `tab` parts that the tabs hold, in order |
| `stacked`, `share` | splitter | `true` where the first pane stands above the second; the first pane's share of the length, in percent. The two panes are the two columns that the splitter holds |
| `menus` | menu bar, menu | Below |
| `for` | menu | The `id` of the part whose own menu it is |
| `ask` | dialogs | The question that stands, below; left out of a whole window where none stands |

### An image's bytes

| `format` | Bytes |
| :-- | :-- |
| `mono` | One bit a pixel, the leftmost pixel in a byte's highest bit. Each row starts a new byte |
| `rgb` | Three bytes a pixel: red, green, blue |
| `rgba` | Four bytes a pixel: red, green, blue, then how solid it is, 255 being fully solid |

### A table's rows and cells

**A row is `{"key":k,"cells":[…]}`.** `key` is a number above 0 that the row keeps, whatever rows come and go above it. `cells` holds one cell for each column. Two members of the row's own stand before `cells` where set:

| Member of a row | Value |
| :-- | :-- |
| `tint` | As a label's; left out where plain. The page shows it in each cell whose own tint is plain |
| `off` | `true`: the person can use no cell of the row; left out where false. The page switches off each control in it, marks the row `aria-disabled`, and shows its text in the colour of what cannot be used |

| Member of a cell | Value |
| :-- | :-- |
| `column` | Its place, from 0 |
| `kind` | `text`, `button` or `dropdown`. A cell that names its kind is made anew |
| `text` | A text cell's text, or a button's |
| `tint` | As a label's; left out where plain |
| `off` | `true`: the person cannot use the button or the drop-down; left out where false |
| `items`, `index` | For a drop-down: the items' texts, and the chosen one's place |

### A log's lines

| Member | Value |
| :-- | :-- |
| `reset` | `true`: the page empties the log before it reads the other members |
| `drop` | How many lines the page takes off the top |
| `lines` | Lines to add at the end, each a string with no line break |
| `more` | `true`: more lines wait. The page sends a `more` event once it has shown these |

**The page reads them in that order.** A frame that holds the whole window holds `reset` for each log, and the first piece of its lines. One frame carries at most 256 KiB of a log's text, counted before the last line it takes.

### A menu's lines

**`menus` holds one object for each menu**: `text`, the menu's title, and `items`, its lines. A part's own menu is one menu with an empty title.

| Member of a line | Value |
| :-- | :-- |
| `text` | An item's text |
| `off` | `true`: the person cannot choose the item; left out where false |
| `checked` | Present where the item shows a mark: `true` where the mark is set |
| `line` | `true`, alone: the line only parts the items before it from those after |

**A line's place counts every line of every menu of the part, from 0.** A `choose` event names an item by it.

```
"menus":[{"text":"File","items":[{"text":"Save log…"},{"line":true},{"text":"Quit","off":true}]}]
```

### A dialog's question

**`ask` holds the question that stands, or `null` where the last one has gone.**

| Member | On | Value |
| :-- | :-- | :-- |
| `serial` | all | The question's number. An event that answers it carries the same |
| `kind` | all | `message`, `open` or `save` |
| `title` | all | The dialog's heading |
| `text`, `buttons` | message | What it says, and the buttons' texts in order. The last button is the one Escape answers with |
| `folder` | file dialog | The folder shown, as a path from the root. Empty while the list holds the drives |
| `folders`, `files` | file dialog | The names in it, each list in byte order |
| `drives` | file dialog | The drives' roots, such as `C:\`, while `folder` is empty; else an empty list. A press on one asks for it as a name |
| `note` | file dialog | What the dialog says about the last name asked for; empty where nothing |
| `name` | file dialog | The name for the name field. Present in the question's first frame to a page, and in a whole window |
| `words` | file dialog | Seven texts: the folder field's label, the button to the folder above, the list's label and the name field's label. Then the two buttons, and what the folder field shows beside the drives. The page shows them at each frame, since the program can change them |

```
"ask":{"serial":3,"kind":"message","title":"Close?","text":"All valves close.","buttons":["Close them","Cancel"]}
```

**A file dialog's question travels whole each time the program changes it**, under the same `serial`. That is after a folder was entered, or a name was held back.

### A copy

**A clipboard's change holds `copy`**: `serial`, and either `text` or `image`, the `id` of an image part. With `image`, `scale` gives the points along a pixel's square, where the program asked for a scale. Without it, the picture is as the window shows it. The page copies it, and sends a `done` event with that `serial`. A copy travels in one frame only: the first that goes to a page after the program asked.

```
data: {"n":9,"set":[{"id":15,"copy":{"serial":2,"image":4}}]}
```

### New parts

**A frame of changes can hold `add` before `set`**: the parts the program made since the frame before, each with every member, as in a whole window.

```
data: {"n":5,"add":[{"id":8,"kind":"button","in":1,"name":"Late","text":"Late","off":false}],"set":[]}
```

**The page puts each new part at the end of the part that holds it.** A part's holder stands before it in `add`, or is a part the page has.

### A change

**Every other frame holds only what changed since the frame before it**, for the parts that changed.

```
data: {"n":2,"set":[{"id":3,"value":"pump-2"},{"id":6,"off":true}]}
```

**`set` holds one object per changed part**: its `id`, and those of `text`, `off`, `tint`, `strong`, `shown`, `items`, `index`, `value`, `checked` and `number` that changed. `follow` is `true` beside a changed `shown` where the window follows the part's room. A tint that went back to plain travels as an empty string, and a text no longer bold as `false`. A new title travels as `title` beside `set`, and a new icon as `icon`. `icon` is `null` where the program gave the browser's own back.

| Part | What a change holds |
| :-- | :-- |
| Image | `pixels`, and `colours` where they changed |
| Table | `rows`, where the table was emptied. Otherwise `remove`, `add`, `row_changes` and `cells`, each where it has something (below). `hidden`, every hidden column, where that changed. `selected`, where the program chose another row |
| Log | `reset`, `drop`, `lines` and `more`, as set above |
| Tabs, splitter | `chosen`; `share` |
| Menu bar, menu | `menus`, every menu whole |
| Dialogs | `ask`: the question that stands now, or `null` |
| Clipboard | `copy` |
| Button that holds | `held` |

| Member of a table's change | Value |
| :-- | :-- |
| `remove` | The keys of the rows gone |
| `add` | Whole rows, to stand after the last row |
| `row_changes` | Rows the page has whose own tint or `off` changed. Each holds `key`, `tint` and `off` |
| `cells` | Changed cells of rows the page has. Each holds `row` (the row's key), `column`, and the members that changed |

```
data: {"n":7,"set":[{"id":9,"cells":[{"row":4,"column":2,"text":"●","tint":"green"}]}]}
```

**The page takes a table's change in that order**: the rows gone, the new rows, the changed rows, then the cells. A new row is written as it stands at the turn's end, so neither it nor its cells are listed again.

### Numbers, and the end of a stream

| Rule | Detail |
| :-- | :-- |
| Frames are numbered one by one | A frame of changes has the number after the frame before it. A page that sees another number opens the stream again, and starts from the whole window |
| One page shows the window | The stream that opened last. An older stream gets `data: {"moved":true}` as its last frame, and ends |
| The program ends its window | Every stream gets `data: {"closed":true}` as its last frame, and ends |
| A page that does not read | Once a frame more would pass 4 MiB while others wait, its stream ends with nothing said. It opens the stream again |
| A stream that ends with nothing said | The page says that the program has stopped, makes its parts unusable, and asks for the stream again each second |

**The server knows that a page is there by its stream alone.** A page sends nothing on its stream, so the connection's end is the page going.

## What the page does with a frame

* **It puts every text into the page as text**, never as markup: a label, a cell, a log's line.
* **It shows an image at `scale` points a pixel, with no smoothing.**
* **It makes a table as a `<table>`, with a header cell for each column.** A row's first cell is that row's header where it is a text.
* **It keeps a button's text on one line.**
* **It keeps a log's newest line in sight while the log stands at its bottom.** Once the person scrolls up, it keeps their place, also while lines leave the top.
* **It shows a toggle button's press at once.** The program keeps the mark, and does not send it back.
* **A value for a field the person is writing in waits.** The page shows it when they leave the field, unless they wrote more since.
* **A new part changes no part the page has.** A frame that holds the whole window makes every part anew. It keeps the focus where it was, and the text being written. A dialog whose question still stands stays as the person left it, also after a lost stream or a while on another page. A table then stands at its top, and a log at its newest line.
* **It keeps every tab's box in the page, and hides those that do not show.** The row of titles is one stop for the Tab key. The arrow keys, Home and End choose a tab, and its box shows at once.
* **It shows a splitter's divider as a `separator` that takes the focus.** It sends the divider's place when a drag ends, and at each arrow key, Home or End.
* **It hides a part with `display: none`**, so the part takes no room. The focus inside it moves first to the next control in sight, or else to the one before.
* **With `follow`, it changes the window's size by the part's room.** That is the part's width in a row or a splitter whose panes stand side by side, and else its height. The room is the part's own length, its label's and the divider's, with the gap before each. The page measures it as the part hides, and grows the window by the same room as it shows again.
* **A press of a button that holds, let go beside it or taken to scroll the page, is no press.** Its `down` then has no `false`, and the next `true` takes its place.
* **It puts the menu bar above the window's parts.** A menu opens on a press or a key, not under a passing pointer. Escape closes it, and gives the focus back.
* **It opens a part's own menu on that part's `contextmenu` event**, unless Shift is held with the right button.
* **It shows a question in the browser's own modal dialog.** A message's first button has the focus first. Escape sends the answer that gives the question up, the last button's. The dialog stays until a frame takes it away.
* **It decides nothing in a file dialog.** It sends the name the person wrote or chose, and shows what the next frame holds.
* **It makes a picture's PNG from the image's canvas**, enlarged by the image's scale with no smoothing, and writes it to the clipboard.
* **It takes the token from the URL's fragment once**, as the local server's protocol sets. It keeps the token in the tab's `sessionStorage`, and removes it from the URL.
* **It sets the document's language to the browser's**, since the program's texts are the person's.
