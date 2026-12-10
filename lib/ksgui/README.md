# ksgui

ksgui gives a native KSPL program a window. The window is a page in a browser that the program starts itself. The program holds the state, the threads and its own network connections; the page is only the screen. The same source runs on Windows and on Linux, and its writer writes no JavaScript.

**It holds one window.** Its parts are labels, buttons, toggle buttons, checkboxes, drop-downs, line edits and spin boxes. An image shows the program's pixels, a table holds rows of cells, and a log takes lines that keep coming. The parts stand in columns, rows, grids and groups, on tabs, and in the panes of a splitter. A menu bar, a menu on a part, a question in a dialog, a file dialog and the clipboard serve the window's commands. Timers and a way in for other threads complete it. What it leaves out by decision is "What is left out" in [`lib/ksgui/docs/DESIGN-gui.md`](docs/DESIGN-gui.md).

## Run it

```kspl
import "ksgui/gui" + { Label, Window }
import "std/strfmt" as _strfmt

struct Counter //< the program's state: what its handlers read and change
    win: Window$@ //< the window, whose `text` builds a text with a number in it
    shown: Label
    count: Sz

fn pressed(counter: Counter$@) //< the button's handler, called on the window's thread
    counter.count += 1
    counter.shown
        .set_text(counter.win.text().s("Pressed \{counter.count\} times").take())

fn main(): Void!gui.Run_error
    defer win: = Window("Counter")
    body: = win.body()
    $counter: = Counter::{ .win = win,
        .shown = body.label("Pressed 0 times").named("count"), .count = 0 }
    body.button("Press").on_click(counter@, pressed)
    win.run()!
```

Save it as `counter.kspl` in this folder and run `ksplc run counter.kspl`. A browser window opens with a text and a button. Close the window, and the program ends three seconds later.

Run `make test` from this folder with `ksplc` and a C compiler ([`lib/ksgui/Makefile`](Makefile)). It needs no browser. `make panel` and `make bench` build the two examples below as programs. [`lib/ksgui/ksplc.toml`](ksplc.toml) declares the package name and that it uses [kssrv](../kssrv/README.md), which stands beside this folder.

## The idea

**A program makes its window's parts once, then calls `run`.** Each part comes from the box that holds it, and the call returns a small handle to keep.

| To make | Write | What comes back |
| :-- | :-- | :-- |
| The window | `Window("title")`, with `defer` in front | The window; `win.body()` is the column that fills it. `win.text()` builds a text with numbers in it (below). `set_title` and `set_icon` (a PNG or an SVG) tell it apart in the taskbar. With `"ksgui/place" as _place` imported, `set_size` and `remember_bounds(path)` decide where it opens, and `resize` and `size` change and read its size while it shows |
| A column, a row, a grid | `box.column()`, `box.row()`, `box.grid(2)` | A `Box` to make parts in |
| A frame with a title | `box.group("Connection")` | A `Box`, laid out as a column |
| A text | `box.label("Ready")` | A `Label`: `set_text`, `set_number`, `text`, `set_strong` (bold) |
| A button | `box.button("Start")` | A `Button`: `on_click`, `on_click_with` (one function for a row of buttons), `set_text`, `set_enabled` |
| A checkbox | `box.checkbox("Beep")` | A `Checkbox`: `on_change`, `checked`, `set_checked` |
| A drop-down | `box.dropdown("Mode", items)` | A `Dropdown`: `on_change`, `index`, `item`, `set_items` |
| A line of text | `box.line_edit("Host")` | A `Line_edit`: `on_change`, `text`, `set_text` |
| A whole number | `box.spin_box("Port", 1, 65535)`, as wide as its bounds' digits | A `Spin_box`: `on_change`, `value`, `set_value` |
| A timer | `win.timer(50, state@, tick)` | A `Timer`: `stop`, `start` |

**Eleven kinds of part have a file each, which the program imports.**

| To make | Import | Write | What comes back |
| :-- | :-- | :-- | :-- |
| A text in a colour | `"ksgui/tint" { Tint }` | `label.set_tint(.green)` | — |
| A button that stays pressed | `"ksgui/toggle" { Toggle }` | `box.toggle("Log")` | A `Toggle`: `on_change`, `on_change_with` (one function for a row of toggles), `pressed`, `set_pressed` |
| A button that a long press holds | `"ksgui/hold" as _hold` | `key.on_hold(state, call)` | The `Button`, which `held` and `set_held` read and set |
| A picture from pixels | `"ksgui/image" { Image }` | `box.image("Screen", 128, 64, .mono, 2)` | An `Image`: `set_pixels`, `set_colours` |
| A table | `"ksgui/table" { Table }` | `box.table("Valves", headers)` | A `Table`: `add_row`, `set_text`, `set_tint`, `set_row_tint`, `set_row_enabled`, `set_button`, `set_dropdown`, `on_press`, `on_choose`, `on_select` (a row chosen), `set_column_shown` |
| A log | `"ksgui/log" { Log }` | `box.log("Traffic")` | A `Log`: `append`, `set_filter`, `set_filter_with` (case, whole words, a pattern), `set_kept`, `clear` |
| Tabs | `"ksgui/tabs" { Tabs }` | `box.tabs("Screens")`, then `tabs.tab("Device")` | A `Tabs`: `tab`, `choose`, `chosen`, `on_change`. Each `tab` gives a `Box` |
| A splitter | `"ksgui/split" { Split }` | `box.split("Screen and tables", .beside, 40)` | A `Split`: `first`, `second`, `share`, `set_share` |
| Menus | `"ksgui/menu" { Item }` | `win.menu_bar().menu("File")`, `traffic.context_menu()` | A `Menu`: `item`, `separator`. An `Item`: `set_enabled`, `set_checked` |
| A question, a file | `"ksgui/dialog" as _dialog` | `win.dialog().ask(…)`, `save_file(…)`, `open_file(…)` | Nothing: the answer comes to a function |
| A copy | `"ksgui/clipboard" as _clipboard` | `win.clipboard().copy_text("…")`, `copy_image(image)`, `copy_image_at(image, 1)` | Nothing: `on_done` hears how it went |

**A program that never names a file's type itself imports the file under a `_` name**: `import "ksgui/tint" as _tint`. `label.set_tint(.green)` needs the import, and names no type. A table's `set_tint` needs none: `ksgui/table` brings it.

**Layout has three boxes and one word.** A column puts its parts top to bottom, each as wide as the column. A row puts them left to right, on one text line. A grid fills its cells row by row. `stretch()` lets a part take the free room of its row or column. A grid gives a column the free width with `stretch_column(1)`. A field puts its label first, so a grid of two columns lines up a form. A button keeps its text on one line, and a text beside it wraps instead.

### An image, a table and a log

**An image, a table and a log each take a label first.** The page does not show it. A screen reader says it, and a test finds the part by it.

```kspl
// screen.kspl (a fragment; the whole program is examples/bench/bench.kspl)
screen: = body.image("Device screen", 128, 64, .mono, 2) // one bit a pixel, shown twice as large
valves: = body.table("Valves", U8[][]::{ "No", "Mode", "Lamp", "Open" })
traffic: = body.log("Traffic").stretch()

row: = valves.add_row()
valves.set_text(row, 0, "1")
valves.set_dropdown(row, 1, U8[][]::{ "Auto", "Manual" })
valves.set_text(row, 2, "●")
valves.set_tint(row, 2, .green)
valves.set_button(row, 3, "Open")
valves.on_press(state@, fn(state, row, column) { state.open(row) })
traffic.append("tx OPEN 1")
```

* **A cell is named by its row's and its column's place, both from 0.** One handler serves every button of a table, and learns the cell.
* **Set a cell or a label as often as you like.** A text or a tint the part already shows sends nothing, and so does `set_button` on a cell that is already that button. So a timer can redraw a whole panel from the program's state.
* **A whole row takes a tint, or is switched off, in one call**: `set_row_tint(row, .muted)`, `set_row_enabled(row, false)`. A cell's own tint wins over its row's. An off row takes no press and no choice.
* **A tint is a name, not a colour**: `muted`, `red`, `yellow`, `green`, `blue`. The page picks a shade that reads on a light and on a dark screen.
* **A log keeps its newest lines**, 10,000 unless `set_kept` says otherwise. It follows the newest line until the person scrolls up.
* **A lamp that blinks is a timer** that changes a cell's text and tint.

### Tabs, a splitter and a group

**Each of the three gives boxes, and a box takes parts as the body does.**

```kspl
// screens.kspl (a fragment; the whole program is examples/bench/bench.kspl)
screens: = win.body().tabs("Screens").stretch() // the label is for a screen reader and a test
device: = screens.tab("Device") // a tab's box is a column
link: = device.group("Connection").row() // a frame with a title, and a row in it
halves: = device.split("Panel and log", .stacked, 60).stretch() // the upper pane takes 60 percent
halves.first().label("the panel's parts go here")
halves.second().log("Traffic").stretch()
other: = screens.tab("Counterpart")
```

* **Every tab's parts stay in the window.** A part on a tab that does not show keeps its value, and takes every call.
* **The person drags a splitter's divider, or moves it with the arrow keys.** `share()` reads where it stands, in percent.
* **The window keeps the chosen tab and the divider's place**, so a reload shows both again.

### A part that hides

**Every handle has `set_shown(on, fit)` and `shown()`**, with no further import. A hidden part takes no room, and keeps its values.

```kspl
// fold.kspl (a fragment)
state.log_pane = halves.second() // the lower pane of a splitter; the state keeps its handle
state.log_pane.log("Traffic").stretch()
controls.toggle("Hide log").on_change(state@, fn(state, on) {
    state.log_pane.set_shown(!on, .window_follows);
})
```

* **`fit` says what the window does**: `.window_stays` keeps its size, and `.window_follows` shrinks it by the part's room and gives it back its size. Only a window of the browser's own changes its size.
* **A hidden pane of a splitter takes the divider with it**, and the other pane fills the splitter. Shown again, the pane takes its share back.
* **The focus in a part that hides moves on to the next control.**

### Menus, a question, a file and a copy

**A command is a function, and a menu's item, a button or a dialog's answer calls it.**

```kspl
// commands.kspl (a fragment; the whole program is examples/bench/bench.kspl)
file: = win.menu_bar().menu("File")
file.item("Save log…", state@, fn(state) { state.ask_where_to_save() })
file.separator()
file.item("Quit", state@, fn(state) { state.win.close() })
traffic.context_menu().item("Clear log", state@, fn(state) { state.traffic.clear() })

win.dialog().save_file("Save the log", "bench.log", state@, fn(state, path) {
    if given: = path {
        state.save_log(given);
    }
})
win.clipboard().copy_image(screen)
```

* **`ask`, `open_file` and `save_file` return at once.** `run` is the loop, so the answer comes to the function later.
* **A message's last button changes nothing, and Escape answers with it**: `{ "Close all", "Cancel" }`. The first has the focus, so Enter takes it, as on Windows.
* **The file dialog gives a path, and the program writes the file.** The dialog asks before it gives an existing file to save over.
* **A copy follows a press.** Call `copy_text` or `copy_image` from a button's or an item's function; `on_done` hears whether the browser took it.
* **A box, a log, an image and a table have `context_menu()`**, the menu that a right click opens.

### One state struct, made before `run`

**A handler is a function and a pointer to the program's own state**, as `on_click(counter@, pressed)` above. KSPL cannot keep a closure, so nothing is captured.

Caution: **The state must live, and stay where it is, as long as the window.** The usual shape does that with no effort: one struct, declared in `main` before `run`, that holds the handles and the program's values. A short handler is written in place: `on_click(state@, fn(state) { state.count += 1 })`.

### A text with a number in it

**An interpolated string is not a value**: `label.set_text("\{n\} rows")` does not compile. It pours into a writer. **`win.text()` is a writer the window owns**, so the text is still one expression:

```kspl
// count.kspl (a fragment)
rows.set_text(win.text().s("\{n\} rows, \{lost\} lost").take())
level.set_number(n) // a whole number alone needs no writer
```

Caution: **A text from `win.text()` ends with the turn**: once the handler, timer or posted call that made it has returned. Every call that takes a text copies it, so pass it on at once. Keep a text for longer in a `Str` of the program's own.

### Threads, and `post`

**Only the thread that made the window touches a part.** Every call on a part checks this. A call from another thread stops the program, and the message names the call and says to use `post`.

**`win.post(state, call)` is the one way in from another thread.** It queues the call, and the window's thread runs it in a later turn of `run`. It answers false once the window has ended, so a worker knows when to stop:

```kspl
// worker.kspl (a fragment; the whole program is examples/panel/panel.kspl)
if !panel.win.post(panel, fn(pump) { pump.show_answer() })
    break
```

Join every thread that posts before the window is freed. Declared with `defer` before the threads, the window is freed after them.

### Testing with no browser

**`ksgui/testing` holds a page for tests.** A test builds the program's window, holds a `Page`, then presses, writes and reads by each part's name. It sends the same messages as the real page, in the test's own thread.

```kspl
// counter_test.kspl (a fragment; a whole test is tests/panel_test.kspl)
defer $page: = Page(win)
page.click("Press")
assert(page.text("count").equals("Pressed 1 times"), "the press is counted")
page.advance(500I64) // moves the window's clock; timers fire, and nothing sleeps
```

**A part's name is its text**: a button's, a checkbox's, or the label of a field, an image, a table or a log. A part whose text changes takes a name of its own with `named()`, as the label `count` does in the program above.

**A test reads and uses the larger parts by name too:**

```kspl
// bench_test.kspl (a fragment; the whole test is tests/bench_test.kspl)
page.press_cell("Valves", 1, 3) // the button in row 1, column 3
page.await_post()
assert(page.cell_text("Valves", 1, 2).equals("●") && page.cell_tint("Valves", 1, 2) == .yellow,
    "the lamp is lit")
assert(page.pixel("Device screen", 0, 12) == 0x9be8b0U32, "the screen is drawn")
assert(page.lines("Traffic").len == 4, "the log holds what was sent and answered")
```

**The same page answers a question and reads a copy:**

```kspl
// asks_test.kspl (a fragment; the whole test is tests/bench_test.kspl)
page.choose_tab("Screens", "Device")
page.pick_menu("Device", "Close all valves…") // the menu's title, then the item's text
assert(page.dialog().equals("Close all valves?"), "the command asks first")
page.answer("Close all")
page.pick_context("Traffic", "Save log…") // the menu of the part named Traffic
page.choose_file("/tmp/bench.log") // a name, as written in the dialog's name field
page.pick_menu("Edit", "Copy screen")
assert(page.copied_image().equals("Device screen"), "the clipboard holds the screen's picture")
```

### A program for Windows with no console window

Build the executable with the C compiler's flag for a GUI program:

```sh
ksplc --cflags=-mwindows counter.kspl counter.exe
```

Double-clicked, such a program shows only its browser window. It has no console, so it prints nothing; run it from a terminal without the flag to read what it says.

### Where no browser starts

**`run` starts Chrome or Edge with a window of the page's own.** Where neither is found, it opens a tab of the default browser. Where that fails too, it prints one line and goes on waiting:

```
counter: could not start a browser. Open /tmp/counter-0123456789abcdef.html in one yourself
```

**With `KSGUI_SHOW` set in the environment, `run` starts no browser and prints the page's URL**, token included. Use it on a machine reached from elsewhere, and in a test that drives a real browser.

## What is here

| File | Content |
| :-- | :-- |
| [`lib/ksgui/gui.kspl`](gui.kspl) | The window, the boxes, the six plain controls, timers, `post` and `run` |
| [`lib/ksgui/handle.kspl`](handle.kspl) / [`lib/ksgui/place.kspl`](place.kspl) | What every handle can do, such as hide its part; and the window's size and place |
| [`lib/ksgui/tint.kspl`](tint.kspl) / [`lib/ksgui/toggle.kspl`](toggle.kspl) / [`lib/ksgui/hold.kspl`](hold.kspl) / [`lib/ksgui/image.kspl`](image.kspl) / [`lib/ksgui/table.kspl`](table.kspl) / [`lib/ksgui/log.kspl`](log.kspl) | A kind of part each: a text's colour, a toggle button, a button that holds, an image, a table and a log |
| [`lib/ksgui/tabs.kspl`](tabs.kspl) / [`lib/ksgui/split.kspl`](split.kspl) | Two kinds that hold parts: tabs, and a splitter's two panes |
| [`lib/ksgui/menu.kspl`](menu.kspl) / [`lib/ksgui/dialog.kspl`](dialog.kspl) / [`lib/ksgui/clipboard.kspl`](clipboard.kspl) | What stands in no box: the menus, the questions with the file dialog, and the clipboard |
| [`lib/ksgui/testing.kspl`](testing.kspl) | The page for tests |
| [`lib/ksgui/part.kspl`](part.kspl) / [`lib/ksgui/wire.kspl`](wire.kspl) / [`lib/ksgui/hub.kspl`](hub.kspl) / [`lib/ksgui/serve.kspl`](serve.kspl) | The inside: what the window keeps of a part, the messages as text, what the threads share, and the server on the loopback |
| [`lib/ksgui/page/`](page/) | The page every ksgui program serves: one HTML file, its look, and its script in nine files. They are carried inside the executable |
| [`lib/ksgui/examples/panel/`](examples/panel/README.md) | The small example: the panel of an invented pump, with a worker thread |
| [`lib/ksgui/examples/bench/`](examples/bench/README.md) | The large example: the simulator panel of an invented valve bench. It uses every kind of part |
| [`lib/ksgui/tests/`](tests/) | The tests: the messages, a window driven by hand, each kind of part, the server asked over real connections, and the two examples. `flood.kspl` is a fixture that fills a window for the browser gate and for `make measure-ksgui` |

Run `ksplc doc lib/ksgui/gui.kspl` to list the published API of one file. Each other file a program imports answers the same way, such as `table.kspl`, `dialog.kspl` and `testing.kspl`. `ksplc doc lib/ksgui/table.Table` shows one entry.

## Pitfalls

* **A handler's state that ends before the window is read after it is gone.** Nothing checks this. Keep the state in `main`, or on the heap for the program's whole run.
* **A long handler stops the window.** Timers, posts and the page's events all wait for it. Hand long work to a thread, and bring the result back with `post`.
* **`text()` on a line edit is the last text the page sent.** The page sends after a short pause, so a handler that runs within that pause still reads the older text.
* **Two parts with one text have one name.** The test page then stops and says so. Name each with `named()`.
* **A handle is good only until its window is freed.**
* **A text from `win.text()` is gone after the turn.** Keep it in the program's own `Str` where it must last.
* **A row's place changes when a row above it is removed.** Keep what a row stands for in the program's state, and find the row from it.
* **A tint alone tells some people nothing.** Change the text with it, as `●` and `○`.
* **A variable named `table` or `log` hides a file imported under that name.** Import with braces, `import "ksgui/table" { Table }`, and the name stays free.
* **`ask` returns before the person answers.** Put what follows the answer into the function that `ask` takes.
* **A copy that follows no press is refused by the browser.** A timer's function cannot copy. `on_done` then hears false.
* **In a grid, the cells after a hidden part move up into its place.** Hide a whole field, or a whole row of the grid.
* **A group's name is its title, and a tab's is its title.** Where a table inside has the same label, give one of them another name with `named()`.

## Further reading

Every document here is for a person or a model that writes a program with ksgui, except the design, which is for whoever changes ksgui.

* [`lib/ksgui/docs/SPEC-api.md`](docs/SPEC-api.md) sets what each call guarantees: the threads, the lifetimes, what stops the program.
* [`lib/ksgui/docs/SPEC-page.md`](docs/SPEC-page.md) sets the messages between a window and its page, and what the server refuses.
* [`lib/ksgui/docs/DESIGN-gui.md`](docs/DESIGN-gui.md) explains each decision, and what is left out.
* [`lib/ksgui/examples/panel/README.md`](examples/panel/README.md) walks through a small program and its test.
* [`lib/ksgui/examples/bench/README.md`](examples/bench/README.md) walks through a simulator panel that uses every kind of part.
* [`lib/ksgui/SURFACE.txt`](SURFACE.txt) records the published API. `make surface` writes it. `make test-surface` checks it. See [`docs/SPEC-gates.md`](../../docs/SPEC-gates.md).
* [kssrv](../kssrv/README.md) holds the guard of the local server and the start of the browser; ksgui takes those two files alone. [std](../../std/README.md) is the other dependency.
* [`docs/SPEC-local-server.md`](../../docs/SPEC-local-server.md) sets the rules for a server on the loopback, which ksgui's server follows.
