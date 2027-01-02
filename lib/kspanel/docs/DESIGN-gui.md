# Why a kspanel window is a browser page

## The program and its window

### The program is native, and a page is its screen

**A kspanel program is one native executable that holds its state, its threads and its network connections.** Its window is a page in a browser that the program starts. The page shows what the program sends and reports what the person does. It decides nothing.

| What this buys | Why |
| :-- | :-- |
| One source on Windows and Linux | The program draws nothing itself. The browser draws, on both |
| Nothing to ship beside the executable | The page's files are carried inside it with `embed` |
| Japanese text, an input method, a sharp high-DPI screen, a screen reader | The controls are the browser's own form controls, which already have them |
| A test with no display | The parts live in the program, so a stand-in for the page drives them |

**What it gives up**: the window is a browser's. Its menu bar stands inside the page, under the browser's own title bar. It has no tray icon. A machine needs Chrome, Edge, or any browser for a tab. A toolkit of native controls has each of these, and costs a backend per operating system.

### How the page and the program speak

**What the person does travels as requests, and what the program changes travels as one stream.** Three words are used below:

* A *turn* is one round of the window's loop: it runs the handlers of what has arrived.
* A *frame* is one message to the page: the changes of one turn.
* The *stream* is the one answer that carries the frames and never ends.

```mermaid
flowchart LR
    Person[the person] --> Page[the page]
    Page -->|"POST /api/event,<br/>answered 202"| Queue["the window's queue"]
    Worker[a worker thread] -->|Window.post| Queue
    Timer[timers] --> Turn
    Queue --> Turn["one turn<br/>on the window's thread"]
    Turn -->|"one frame<br/>on GET /api/stream"| Page
```

**The page reports with HTTP requests, and the program answers with one stream that never ends.** Both are in `std/http`. The page reads the stream with `fetch`.

* **`fetch`, not `EventSource`.** An `EventSource` cannot send a header, so the token would have to travel in the URL's query. A query is written to logs and histories, and the token never goes there ("How the token gets across" in [`../../../docs/SPEC-local-server.md`](../../../docs/SPEC-local-server.md)). `fetch` sends `Authorization` and reads the same stream. The frames keep the server-sent events' format, so any tool for that format reads them.
* **Changes are gathered and sent once per turn.** A handler that changes ten parts sends one frame.
* **Frames are numbered.** A page that sees a gap asks for the stream again, and starts from the whole window.
* **A part made while a page shows the window travels alone.** The page adds it at its holder's end, and builds no other part again. So a table keeps its place, a log its view, and a field its focus. A part is never moved or removed, so adding is all that a page does to its parts.
* **A new place or name for a part the page has sends the whole window again.** It is rare: a part is placed and named where it is made. The page keeps the person's focus and the text they were writing.

**An event is answered 202 before any part sees it.** Only the window's thread reads the parts, so the connection's thread cannot say whether a part takes the change. The window's thread drops an event from an older page, for a part switched off, or of the wrong kind.

### The window keeps every part and every value

**The window is retained: the program makes its parts once, and each part keeps its value in the program.** A handle is a pointer to the window and a number, so it is copied freely and kept in the program's state.

* **A read needs no round trip.** `Line_edit.text` answers from what the window holds, on the window's thread, at once.
* **A page that opens again starts from the whole window.** A reload, a browser that crashed, or a second page all get the same frame. Nothing the person left is lost.

### One thread owns the parts

**Only the thread that made the window touches a part, and every call on a part checks it.** A call from another thread stops the program. The message names the call and says to use `Window.post`.

**`post` is the one way in.** It queues a function and a pointer for the window's thread, as the page's events are queued. A worker thread computes, then posts what to show.

**The check costs one comparison per call**, of two thread numbers (`thread.current_id` in `std/thread`). It runs in every build, since a release build is where the rare failure would otherwise show.

**`post` after the window's end answers false.** A worker that posts in a loop then ends by itself. The queue is closed, not freed, when `run` returns; the window is freed after the worker is joined. **A full queue makes a poster wait.** So a worker that produces faster than the window shows cannot grow memory. The window's own thread cannot wait for itself: a post from it into a full queue stops the program and says why.

### A handler is a function and a pointer to state

**A handler is `on_click(state@, fn(state) { … })`: a function, and a typed pointer it is called with.** KSPL cannot keep a closure past the function that built it. So a handler captures nothing ("Why capture is made explicit and escape is forbidden" in [`../../../docs/DESIGN-programming-language.md`](../../../docs/DESIGN-programming-language.md)).

**The caller keeps the state alive, and in place, as long as the window.** No check can hold this, so the documents show one shape that keeps it with no effort: one struct made in `main` before `run`. The struct holds the handles and the program's values, and every handler takes a pointer to it.

**The window keeps a handler without its types, and calls it under its own.** A window holds handlers for many state types in one list. Beside each, it keeps a small function made for that state's type (`via_plain` and its like in `lib/kspanel/gui.kspl`). That function gives the handler and its state their types back, then calls. A call through a pointer of another function type is undefined in the generated C, and the sanitizers report it.

**A part has one handler per event.** A second `on_click` replaces the first. A list of handlers would need a way to take one out again, for a use that one function already serves.

**A button's or a toggle's handler can take a number, set with it: `on_click_with(state, key, fn(state, key) { … })`, or `on_change_with`.** A handler captures nothing, so a loop could not give each of ten keys its own. The window keeps the number beside the handler, as a table's `on_press` gives the cell's place.

**Only the person's change calls a handler.** `set_text` and its like do not. Where the program's own change also called the handler, a handler that sets a value would call itself.

### The window builds a text with a number in it

**`win.text()` is a writer that the window owns: `label.set_text(win.text().s("\{n\} rows").take())`.** In KSPL an interpolated string pours into a writer and is not a value, so `set_text("\{n\} rows")` does not compile. A program that shows counts on every timer tick would otherwise make, fill and free a `Str` around each call.

* **The texts stand in an arena of the window's, emptied at the end of each turn.** Several texts of one turn stand apart, and memory does not grow from turn to turn.
* **The turn is the lifetime.** A handler, a timer function and a posted function each run inside one turn, so a text passed on at once is always valid. Every call that takes a text copies it.

**What it gives up**: a text kept past its turn is read after it is gone, and nothing checks it. The documents say so, and say to keep such a text in a `Str` of the program's own. The writer needs the window, so a handler's state holds the window where its handlers build texts.

## The parts

### Three boxes that are CSS's own

**The page is laid out by CSS, so the layout is CSS's flex and grid under three names.**

| Box | What it does | The CSS under it |
| :-- | :-- | :-- |
| Column | Parts top to bottom, each as wide as the column | A flex column whose items stretch across |
| Row | Parts left to right, each as wide as its content, on one text line | A flex row aligned on the baseline |
| Grid | Cells filled row by row; a column as wide as its widest cell | A grid with `max-content` tracks |

**One word moves free room: `stretch()`.** A part that stretches takes the free width of its row, or the free height of its column. Several share it evenly. A grid has `stretch_column`, which gives one track the free width.

**A call that could do nothing stops the program instead** (Principle 5). `stretch()` on a grid's cell, `span()` outside a grid, and `stretch_column()` on a row each say what to write.

**Size policies, weights and alignment per part are left out.** Toolkits that have them need trial and error where two policies meet. A window of forms and buttons needs three things: which part takes the free room, what lines up in a grid, and the order.

**A row holds texts on one line, and larger parts from its top.** A box, a table or a log in a row starts at the row's top and is as tall as the row. An image starts there too and keeps its own size. So a row of two columns puts a picture beside a table with no further word. **A grid there keeps its own rows at its top**: spread over the row's height, five keys set as a cross would stand apart.

**A field brings its label, and the label takes a place of its own.** `line_edit("Host")` makes a label and an input. In a row they stand side by side, and in a grid they take two cells. So a grid of two columns is a form, with no second kind of box for forms.

**A field with no label is refused.** The label is what a screen reader says for the field, and what a test finds it by. A control with no name is a fault that an accessibility check reports; here it cannot be written.

**A button keeps its text on one line.** A browser breaks a button's text where a line may break, and between any two Japanese characters it may. A full row then showed a button as a column of letters. Unbroken, the button keeps the width of its text, and a label beside it wraps instead. A window too narrow for a row's buttons scrolls. A button whose text is cut or stacked cannot be read, and a scroll keeps it whole.

**Why a spin box's width follows its bounds**: a field as wide as its column puts a short number far from the arrows. A fixed width cuts a long one. The bounds say how long the number can be, so no call sets the width.

**A group is a column in a frame with a title**: `box.group("Connection")`. The page draws it as a `<fieldset>` with its `<legend>`, so a screen reader says the title for the parts in it. A group with no title is a column, so an empty title stops the program.

### A part's name is its text

**A test finds a part by its name, and so does a check in a browser.** The name is the part's text: a button's, a checkbox's, or a field's label. `named()` gives another.

* **Two parts that share a name are not silently told apart.** The test's page stops and says to name them. Picking the first would let a test press the wrong button and pass.

### The page owns a field while the person writes

**A line edit's text belongs to the page from the first key to the moment the person leaves the field.** The classic fault of this shape is an answer from the program that arrives late and writes over what the person typed since.

| Rule | Why |
| :-- | :-- |
| The page sends the text after a short pause, at Enter, and on leaving the field | One request per key arrives out of step with fast typing, and costs a turn of the loop each |
| It sends nothing during an input method's composition | The text in the field is then a candidate, not the person's. Sent, it would reach a handler as if typed |
| The window keeps the last text sent | `text()` answers at once, and a reload shows it again |
| A text the program sets waits while the person writes in that field | It is shown when they leave the field, unless they wrote more after it was set |
| The window does not send the person's own text back | The page already shows it |

**A spin box follows the same rules**, and sends only a whole number inside its bounds. On leaving the field, a number the program cannot take goes back to the last one it has.

### Each larger kind of part has its own file

**`lib/kspanel/gui.kspl` holds the window, the boxes and the six plain controls. Each other kind has its own file, which a program imports.**

| File | What it adds | A program writes |
| :-- | :-- | :-- |
| `lib/kspanel/tint.kspl` | The colour of a text | `label.set_tint(.green)` |
| `lib/kspanel/toggle.kspl` | A button that stays pressed | `box.toggle("Log")` |
| `lib/kspanel/hold.kspl` | A button that a long press holds | `key.on_hold(state, call)` |
| `lib/kspanel/image.kspl` | A picture made from pixels | `box.image("Screen", 128, 64, .mono, 2)` |
| `lib/kspanel/table.kspl` | Rows of cells under headers | `box.table("Valves", headers)` |
| `lib/kspanel/log.kspl` | Lines that keep coming | `box.log("Traffic")` |
| `lib/kspanel/tabs.kspl` | Tabs, of which one shows | `box.tabs("Screens")` |
| `lib/kspanel/split.kspl` | Two panes and a divider | `box.split("Screen and tables", .beside, 40)` |
| `lib/kspanel/menu.kspl` | The menu bar, and a part's own menu | `win.menu_bar().menu("File")` |
| `lib/kspanel/dialog.kspl` | A message, and a file to open or save | `win.dialog().ask(…)` |
| `lib/kspanel/clipboard.kspl` | A text or a picture on the clipboard | `win.clipboard().copy_text("…")` |

* **The window knows such a kind by three functions** (`Extra` in `lib/kspanel/part.kspl`). One writes the kind's members of a frame, one takes the person's change, and one frees. The window's loop knows nothing else of the kind.

**A menu bar, the dialogs and the clipboard are parts that stand in no box.** A window has one of each, made at the first call: `win.menu_bar()`, `win.dialog()`, `win.clipboard()`. They travel in frames and take events as every part does, so the window's loop has no second way in.

**What it gives up**: a program names one import for each kind it uses. Write the import with its braces, `import kspanel/table { Table }`. The file's own name then stays free for a variable called `table`.

### A tint, not a colour

**A program colours a text by naming a tint: `plain`, `muted`, `red`, `yellow`, `green` or `blue`.** The page holds two shades of each tint, one for a light screen and one for a dark screen.

* **The contrast that [`SPEC-api.md`](SPEC-api.md) promises is measured.** The browser gate measures each shade with axe-core, on a light and on a dark screen.
* **A button with a tint is drawn as an outline on the page's background.** The system's button colour on a dark screen would leave a tint too faint to read.

**A label's text can be bold (`set_strong`), and has no other weight or size.** A heading beside its value is told apart that way, as `Ver.:` before `1.2`. A size of a program's own would push the parts around it out of line.

Caution: **A tint must not carry a meaning alone.** Some people cannot tell red from green. Change the text with the tint: `●` and `○`, or `ON` and `OFF`. kspanel cannot check this, so the example and the documents show it.

**An image takes colours as numbers**, since a picture is not text on the page's background: the program draws both the ink and the paper.

#### A lamp blinks by the program's timer

**The page has no blink of its own. A program changes a lamp's text and tint from a timer.**

* **The state of every part stays in the program.** A test reads whether a lamp is lit at a time it names, with no browser.

**What it gives up**: the page cannot stop the blinking for a person who asked their system for less motion. A late timer makes one blink longer. A program whose lamp blinks for more than five seconds gives the person a way to stop it, such as acknowledging the fault.

### A long press holds a button

**A button can serve a machine's key both ways: a short press is a press, and a long one holds it down** (`on_hold` in `lib/kspanel/hold.kspl`). A press of `HOLD_MS` or more holds the button: it stays pressed in once let go. The next press lets it go.

* **The page reports when each press starts and ends, with the time of each**, by its own clock. The window takes the difference. So a turn of the loop that comes late does not make a long press short.
* **Only the person's press calls `on_hold`**, as every handler. `set_held` holds the button with no call.

### An image travels inside its frame

**A program hands over bytes in one of three formats, and the window keeps a copy.** The copy is what a page that opens again shows.

| Format | A pixel is | Meant for |
| :-- | :-- | :-- |
| `mono` | One bit, shown in one of two colours the program sets | A device's own small screen |
| `rgb` | Three bytes | A picture, as `ksimage/png` also takes it |
| `rgba` | Four bytes, the last saying how solid the pixel is | A picture with parts that let the window show through |

**The bytes travel as base64 text inside the frame that carries the turn's other changes.** The other way is a short frame, after which the page fetches the bytes with the token's header.

**A device's screen is small, so the frame costs fewer bytes than a fetch, with no second path in the server.** A small picture inside its frame also reaches the screen sooner, since no second request follows. `make measure-kspanel` prints what a screen of 128 by 64 pixels costs at 20 pictures a second.

**The page draws one canvas pixel for each pixel, and CSS enlarges the canvas with no smoothing** (`image-rendering: pixelated`). The scale is a whole number, so every pixel is a square of the same size. On a screen of two device pixels a point, each square only has more device pixels.

**What it gives up**:

* **A press on an image is not reported.** A press at a pixel has no keyboard form, so a part built on it would shut out a person without a mouse. The device's keys are buttons.

### A table is the page's own table

**A table is a `<table>` with a header cell for each column**, so a screen reader says the column and the row for each cell. The first cell of a row, where it is a text, is that row's header.

| Decision | Why |
| :-- | :-- |
| A cell is a text, a button or a drop-down, each cell by itself | One table holds a number, a mode to choose, a lamp and two buttons in a row |
| A press is a button's | A press on a plain cell has no keyboard form. A cell that takes a press is a button, which Tab reaches |
| One handler for a table, given the row and the column | Hundreds of buttons would need hundreds of handlers. The state they change is one struct anyway |
| Every column has a header | It is what a screen reader says for a cell, and it names a drop-down in that column. An empty header stops the program |
| The table has a label that is not shown | A screen reader says it, and a test finds the table by it. The window's layout shows what the table is |

**The program names a cell by its row's and its column's place, both from 0.** A test names it the same way, after the table's name: `page.cell_text("Valves", 2, 1)`. A header is not a name: two columns can hold the same one.

**The page names a row by a key the window gives it.** A place changes when a row above is removed. A press can travel while that happens. With the key, it reaches the row it was made on, or no row.

**A changed cell travels alone.**

* **A cell set to what it already shows sends nothing.** So a program redraws a whole table from its state each second, and pays for what changed.
* **A row added at the end travels as that row**, and a row removed as its key. Only `clear` sends the table's rows anew.

**It is meant for tens to hundreds of rows.** Every row is in the page, so the browser's search and a screen reader reach each one. A table of 500 rows is built in a fraction of a second, and one changed cell among them shows within a few milliseconds. `make measure-kspanel` prints both. A list that keeps growing is a log.

**A column can be hidden, and shown again** (`set_column_shown`). A program connected to devices of several kinds hides the columns one kind lacks.

* **A hidden column keeps its header and its cells.** The program names every cell by the same places, hidden or not, so no code that fills the table changes.

**A row can be chosen, one at a time** (`on_select`). A list of devices beside one device's details needs it, and a column of buttons stood in for it with a small target.

* **Only a table that asks for it takes a choice**, so a table of values does not mark rows a person merely presses on.
* **The choice follows its row by the row's key**, as a press does. Where the row goes, no row is chosen, and no handler is called: the program removed it, so it knows.

**A whole row takes a tint, or is switched off, in one call** (`set_row_tint`, `set_row_enabled`). A row stands for a device, and a device that stops answering changes the whole row. A loop over its cells was the only way. A button cell's text did not follow a colour given to its row.

* **A cell's own setting wins.** The row's tint shows in each cell whose own tint is plain, so a lamp in a grey row keeps its own colour. A cell switched off stays off when its row comes back on.
* **An off row shows its text in the colour of what cannot be used**, and a screen reader hears that it is off. Its controls take no press and no choice, in the page and again in the window.

**A button cell set again with its own text sends nothing** (`set_button`). A panel redrawn from its state at each tick sets every cell, buttons among them. A button made anew each time would lose the person's focus and hover, and each tick would send the whole cell. A new text on a button travels as its text alone; `set_text` is the call for it.

**What it gives up**: no sorting, no cell the person writes in, no column the person resizes, and no choice of several rows. A text is one line. A table of many thousands of rows builds slowly, since nothing is left out of the page.

### A log keeps its lines in the program

**The window keeps a log's lines, up to a bound the program sets.** Once the log is full, each new line takes the oldest one's place.

| Decision | Why |
| :-- | :-- |
| The lines live in the program | A page that opens again shows them. A test reads what the page shows. A program can still write them to a file |
| The bound is the program's, with a default | A log with no bound ends as a program with no memory. How much history is worth keeping is the tool's own answer |
| The filter runs in the program | It is one rule in one place. The test's page and the browser's page show the same lines, with no second copy of the rule |
| The page holds every line the filter lets through | The mouse selects across lines, a copy takes them, and the browser's search finds them. A list that draws only the lines in sight loses all three |

**A filter is a text, and a line shows where it holds that text.** ASCII letters match in either case. A program sets it from a line edit's handler, so the filter field is a plain line edit.

**`set_filter_with` adds an editor's three switches**: the case (`Aa`), whole words (`ab`) and a pattern (`.*`). A program shows them as toggle buttons beside the field.

* **A pattern is `std/regex`'s**, whose time grows with the line, never past it. A person's pattern on a device's lines cannot stop the window.
* **A pattern that does not compile changes nothing, and the program gets the reason.** It can then say so beside the field. A filter that showed nothing would read as a log with no matching line.

#### Lines travel in pieces the page asks for

**Lines appended in one turn travel in one frame.** A full log is different: a page that opens on 100,000 lines would get one frame of several megabytes.

* **A frame carries a bounded piece of a log's lines.** Where more wait, the frame says so.
* **The page asks for the next piece when it has shown the last.** So a slow page is never sent ahead of what it can show, and the frames kept for it stay small.

#### The page lays out only the lines in sight

**The page puts the lines in blocks of 256, each block one text.** A block out of sight is not laid out or painted (`content-visibility`). Its height is set from its count of lines, so the scroll bar is right from the first moment.

* **A line is one line of the page, of a fixed height.** A long line scrolls sideways. Wrapped lines would make a block's height unknown until it is laid out.

**The log follows its newest line while it stands at the bottom.** A person who scrolls up stays where they read, even while lines leave the top. Back at the bottom, the log follows again. No button is needed, and none can be left in the wrong state.

**A screen reader is not told of each line.** A log that flows would have it speak without end. The log takes the keyboard's focus, and the person reads it by moving into it.

**What it gives up**: no colour for one line, and no wrapped lines. A program that needs a kind of line marked puts a word at the line's start, which the filter then finds.

### Tabs keep every tab's parts in the window

**Tabs show one of several boxes, each under its title. Every tab's parts stay in the window and in the page.** A tab that does not show is only out of sight.

| Decision | Why |
| :-- | :-- |
| A hidden tab's parts keep their values, and take the program's changes | The program's state does not depend on what the person looks at. A log on a hidden tab goes on taking lines |
| The window keeps which tab is chosen | A page that opens again shows the same one, and a test reads it |
| The box under the focused title shows at once | Every box is already in the page, so nothing loads late. A key to confirm a tab serves a box that has to be fetched |
| The row of titles is one stop for the Tab key | The arrow keys, Home and End move along it. So a person passes ten tabs with one key |
| The tabs are as large as their largest box | A window that changed its size with each tab would move every part away from the pointer |

**The page hides a tab's box by its visibility, and keeps it in the layout.** So a log keeps its place and a table its scroll position, in every browser. A hidden part takes no focus, and a screen reader does not say it. **The page carries the roles of the accessible pattern for tabs**: a `tablist` of `tab` buttons, and a `tabpanel` for each box.

**What it gives up**: a tab cannot be closed, moved or switched off, and its title does not change. The browser lays out every tab's box, also those out of sight.

### A splitter keeps its position in the program

**A splitter holds two panes, side by side or one above the other, and a divider that the person moves.** The window keeps the first pane's share of the length, in whole percent.

| Decision | Why |
| :-- | :-- |
| The position is the program's state | A page that opens again shows the divider where it stood. A test reads it, and a program sets it |
| The page sends it when a drag ends, and at each key | A request for each move of the pointer would queue hundreds of values, of which the last one counts |
| The share stays between 5 and 95 percent | A pane that is gone leaves a person looking for it |
| The divider takes the focus | The arrow keys move it two percent, and Home and End to its bounds. So a person without a mouse sizes the panes |

**The divider is a `separator` that says its share**, as the accessible pattern for a window splitter sets. Its label is the splitter's, which the page does not show.

### A part that hides takes no room

**`set_shown(false, fit)` hides any part, which then takes no room; `set_shown(true, fit)` shows it again.** A tab that does not show is another thing: it keeps its room ("Tabs keep every tab's parts in the window" above).

| Decision | Why |
| :-- | :-- |
| The page hides the part with `display: none` | A part that only went out of sight would leave a hole. A log folded away is to give its room to the rest |
| A hidden part keeps its values, and takes every call | As on a tab that does not show: the program's state does not depend on what the person sees |
| A hidden pane of a splitter takes the divider with it, and the share stays | A divider with nothing beyond it moves nothing. Shown again, the pane comes back where the person left it |
| The window drops an event for a hidden part | A press that left the page as the part hid must not act unseen |
| Each call says what the window does: `.window_stays` or `.window_follows` | A window that changes its size on its own surprises the person, so it is never the default. A default value would need a literal, and an enum's value is none |
| The page measures the part's room, as it hides | The program does not know the room the page gave the part. A number from the program would be stale once the person resized anything |
| A tab's box stops the program | Its title would stay over an empty box. Hide the tabs, or the parts on the tab |

**The two methods are written once, in a trait with default bodies** (`Handle` in `lib/kspanel/handle.kspl`). Each kind of part only says where its handle points, and gets both methods. A program calls them with no import of that file. **Other methods that several kinds share are written the same way**: `set_enabled` (`Control`), `set_text` (`Texted`) and `context_menu` (`Menu_owner` in `lib/kspanel/menu.kspl`). A kind conforms with an empty block, and the body reaches the part through `Handle`. So a fix to one of them reaches every kind.

**`Window.resize` and `Window.size` serve a program that sets the size while the window shows.** The page takes the size in its next frame, and reports the size it got. A desktop may refuse or change a size; Wayland can. So `size` is what the page reported last, never what was asked.

**What it gives up**: in a grid, a hidden part moves the cells after it into its place. A tab cannot change the browser's size, so there `.window_follows` acts as `.window_stays`. **Shown again, the window goes back to the size it had, not up by the room.** Grown by the room, a shrink the system cut short, or a point lost to rounding, stayed behind. The window then grew lower with each fold. A change the person made meanwhile is kept.

## Menus, dialogs and the clipboard

### Menus are lists of commands

**A menu is a list of items, and each item has one function.** The menu bar stands at the window's top. A part's own menu opens on a right click, and on the keyboard's menu key or Shift+F10.

| Decision | Why |
| :-- | :-- |
| A menu opens on a press or a key, never because the pointer passes | A menu that opens under a passing pointer covers what the person aimed at |
| The bar is one stop for the Tab key | The arrow keys move along it and into a menu, as in a desktop program. Tab goes on to the window's parts |
| Escape closes a menu, and the focus stands where it stood | A person who opened a menu by mistake loses nothing |
| An item that is switched off stays in its menu, greyed, and takes the focus | A person who reads the menu with a screen reader learns that the command exists |
| The program sets an item's mark | The window keeps every value. A mark that the page flipped could differ from the state it stands for |
| A command has one function, whatever reaches it | The bar, a part's own menu and a button call the same function. The program writes the command once |

**The bar and its menus carry the roles of a desktop's menu**: `menubar`, `menu` and `menuitem`. A screen reader then expects the arrow keys, which the page gives. Those roles suit a program's commands. They do not suit a list of links, and kspanel has none.

**A box, a log, an image and a table take a menu of their own.** Another part takes the menu of a box around it. A table's menu does not learn which cell was pressed.

**What it gives up**:

* **No menu inside a menu, no key written beside an item, and no letter that opens a menu.**

### A dialog's answer comes to a handler

**`ask` returns at once, and the pressed button reaches a function in a later turn.** `run` is the loop, so nothing waits inside a call.

**A dialog is modal in the program, not only in the page.** While one stands, the window drops what the person does to any other part. So a press that travelled while the dialog opened reaches no handler. **A field's text still comes in.** A line edit or a spin box sends what was typed when it loses the focus, and an opening dialog takes the focus. Dropped, the text would be lost.

**What the window drops, the page undoes.** The page shows a mark or a choice at once. Without a word back, it would go on showing a value that the program does not hold.

**One dialog stands at a time, and a question asked meanwhile waits.** The questions are shown in the order asked.

**The first button has the focus, and the last is the one that changes nothing.** Enter presses the button that has the focus, as a Windows message box takes its default button. Escape answers with the last. Windows puts Cancel last too, so the order reads as usual. The cost: an Enter pressed without reading takes the first button, as on Windows. So a program puts the safe answer last, and words the first plainly.

**The dialog is the browser's own modal dialog** (`<dialog>`). The browser keeps the focus inside it, makes the page under it unusable, and gives the focus back when it closes.

**What it gives up**: a dialog holds no field to write in, and no picture.

### The file dialog is drawn by the page

**The file dialog is kspanel's own: the program reads the folders, the page shows their names, and the answer is a path.** The program is native and runs as the person, so it lists a folder and opens a file itself.

| | The window's own dialog | The browser's file picker | The system's dialog |
| :-- | :-- | :-- | :-- |
| What the program gets | A path | A file's content or a handle, never a path | A path |
| To save a log | The program writes the file where the person said | The content travels to the page. Some browsers then save it in the downloads folder with no question | The program writes the file |
| The same in every browser and system | Yes | No: only some browsers have a picker to save | A second piece of the program for each system |
| Checked | By a test with no browser, and by the browser gate | No test presses in it: a picker stands outside the page | Only on that system, with a display |

**The browser's picker gives a page no path, by design.** A program that shows where it wrote, or writes there again later, needs the path. **The system's dialog is a window beside the browser's**: it can open behind the browser's window, and it needs code for each system.

**The page decides nothing in the dialog.** A press sends the name the person asked for. The program answers with a folder's names, with a line that says why not, or with the dialog's end.

| What the person asks for | What the program does |
| :-- | :-- |
| A folder's name, or `..` | It shows that folder, or the folder above |
| To open: a file's name | Where the file exists, it gives the path. Where not, it says so |
| To save: a name | Where the name's folder exists, it gives the path. An existing file is held back once: the dialog says so, and gives the path when asked again |

**What it lists**:

* **Names only**: folders first, then files, each in byte order. No size, no time and no content.
* **No name that starts with a dot**, and nothing that is neither a folder nor a file.
* **At most 2000 names of one folder.** Where more stand there, the dialog says so, and the person writes the name.

**On Windows, Up at a drive's root lists the drives**, as Windows's own dialog shows This PC there. The folder is then empty, and its field shows the word for the drives. A drive's root, such as `D:\`, shows that drive; a name written there still reaches it.

* **A drive is listed by its letter alone** (`fs.drives`). None is read until the person enters it. An empty card reader, or a network drive that is gone, would otherwise hold the list back.

**Every word and line of the file dialog is the program's** (`Dialog.set_words`). It starts in English, and a program changes only what it needs.

**What it gives up**:

* **It is not the system's dialog.** It has no recent places, no network places and no preview.
* **It has no filter by a file's ending, and makes no folder.**

### The page writes the clipboard

**A program names what to copy, and the page writes it to the system's clipboard.** A program has no clipboard call that is the same on every system. The browser has one.

| Decision | Why |
| :-- | :-- |
| A copy is asked for from a press's function | A browser lets a page write for a few seconds after the person pressed something. The copy comes back well inside that time |
| The page makes a picture's PNG, from its canvas | The picture is already in the page. The program would need a compressor, which `ksimage` takes from zlib |
| The picture is copied as the window shows it, or at a scale the program asks | Each pixel is a square of the scale, with sharp edges. A report shows it as the person saw it. At 1, a document holds the device's own pixels. A document that enlarges a small picture smooths it |
| The page reports each copy, and a function of the program hears it | A browser can refuse: no press came before, or its window is not in front. A copy that failed without a word leaves the person pasting something old |

**The browser offers the clipboard to a page on `http://127.0.0.1`**, which it counts as a safe place, as an HTTPS page is.

**What it gives up**:

* **A browser that allows a write only inside the press's own turn refuses.** The program's answer comes a moment after the press. The program then hears false.

## The window in the browser

### The window's icon is the program's picture

**`Window.set_icon` takes a PNG's or an SVG's bytes, and the page names them as its icon.** Chrome and Edge show a page's icon on a window of its own and on its taskbar button. So several tools open side by side are told apart.

* **The picture travels in the stream, and the page makes it a blob.** No path of the server hands it out, and the page's policy allows a picture from a blob alone.
* **Other kinds of bytes stop the program.** A browser shows nothing for them, with no word why.

### A window opens where it was left

**`set_size` and `remember_bounds` give the window a size and a place, which the browser takes as it starts, and the pages set again.** kssrv holds the page's script, the file and the system's folder for state; the reasons are "A window opens where it was left" in [`lib/kssrv/docs/DESIGN-local.md`](../../kssrv/docs/DESIGN-local.md).

* **The file is the program's.** The program decides where its settings live; kssrv's `state_dir` names the system's usual folder.
* **The page reports the place as an event on its stream**: as it loads, and each time the window settles. `remember_bounds` writes it to the file, and `Window.size` reads its size.

### The newest page shows the window

**One page shows the window at a time: the one that opened last.** An older page is told that the window moved, and offers a button to take it back.

**Why the newest wins**: a reload opens the new page before the server has noticed the old one's end. Were the first page to keep the window, the reloaded page would be refused in that moment. The window is not mirrored to several pages: a field written in two pages at once would need an owner among the pages.

### When `run` returns

**`run` returns once the last page has been gone for `GRACE_MS`, or after `Window.close`.** A reload closes the page and opens it again, so the end waits a short time. A page that comes back within it finds every value as it was.

* **The server notices a closed page at its stream**, within a tenth of a second. A page sends nothing on its stream, so a read that ends is the page going.
* **A program that dies is noticed by the page**, whose stream ends. The page says that the program has stopped, and its parts cannot be used.

### Opening the browser

**`run` hands the browser a page's path, never the URL.** The URL holds the token, and a command line is open to every user on the machine. The handed page moves on to the URL. kssrv's window writes its text and starts the browser, as it does for the launchers ([`lib/kssrv/docs/DESIGN-local.md`](../../kssrv/docs/DESIGN-local.md)).

**The handed page goes in the system's folder for such files**: `TMPDIR` or `/tmp` on POSIX, and the user's `TEMP` on Windows. A browser packaged as a snap reads no `/tmp`, so for one the page goes in the snap's own folder (`page_dir` in [`lib/kssrv/window.kspl`](../../kssrv/window.kspl)). The page is written for its owner alone, and removed when `run` returns.

**`KSPANEL_SHOW` in the environment prints the URL and starts no browser.** It is an environment variable because the arguments are the program's own. A library that read them would take an option's name away from every program.

### What the server shares with the local server's rules

**The server follows [`../../../docs/SPEC-local-server.md`](../../../docs/SPEC-local-server.md) for where it listens, the host it answers to, the token and the guard headers**, through kssrv's guard. It differs in what it serves, which [`SPEC-page.md`](SPEC-page.md) sets:

| Rule there | Here | Why |
| :-- | :-- | :-- |
| Nothing flows from the server to the page | One stream flows to the page | That page is an editor that asks for files. This page is the program's own screen, and a screen that polled would show a timer's tick late |
| Only the page goes out with no token | The page, its script's files and its look do | They are the library's own bytes, the same for every program, and hold nothing of this one |
| The page sets its script policy by hashes | The page allows only the server's own script | The server hands out nothing but those fixed files, so its own origin holds no other script |
| A page lists only folders under the root | A file dialog lists any folder the program can read | That server serves a page it does not know. Here the program asked for the dialog, and the page is its own screen |

**A folder's names leave the program only for a request with the token.** They travel in the stream, and a name asked for travels in an event. Both need the token. No path of the server lists a folder, and a listing is made only while the program has a file dialog standing.

**The page puts a program's text into the page as text only.** A label, a table's cell or a log's line can hold a device's answer, which the program does not control. A folder's names in a file dialog are text of that kind too.

## What is left out

Each row is absent by decision. kspanel has no plan left; a row comes back as a plan once a program needs it.

| Absent | What to do today | Why it waits |
| :-- | :-- | :-- |
| A second window | Tabs in the one window | One page shows one window ("The newest page shows the window") |
| A menu inside a menu, and a key written beside an item | A line between sets of items | A tool of a few screens has few commands |
| A tab that closes | `Tabs.choose` | No screen of the first program needs it |
| A handler for Enter in a line edit | `on_change`, which Enter calls at once | One event per field covers a form |
| A field with no label shown | Give it a label | A hidden label needs its own rule for what a screen reader says |
| The page's own notices in another language | They are English | Three notices only. The file dialog's words are the program's (`Dialog.set_words`) |
