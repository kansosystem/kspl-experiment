# kspanel — what a program can rely on

**This document is the agreement between kspanel and a program that uses it.** It sets what each call guarantees, what stops the program, and how a test drives a window. The calls themselves, with each parameter, are listed by `ksplc doc lib/kspanel/gui.kspl`, and the same for each other file a program imports, such as `table.kspl`, `dialog.kspl` and `testing.kspl`. The first program is in [`../README.md`](../README.md).

Words used below:

| Word | What it means here |
| :-- | :-- |
| window | A `Window`: the parts, the timers and the loop of one program |
| part | One thing in the window: a box, a label or a control |
| box | A part that holds parts: a column, a row, a grid or a group. A tab and a splitter's pane are columns |
| tab | One of several boxes in one place, with its title. Its tabs show one tab at a time |
| pane | One of a splitter's two boxes |
| item | One line of a menu that the person chooses |
| question | What a dialog asks: a message with buttons, or a file to open or to save |
| control | A part the person uses: a button, a toggle button, a checkbox, a drop-down, a line edit, a spin box |
| field | A control that takes a label before it: a drop-down, a line edit, a spin box |
| label | The text that names a field, an image, a table, a log, tabs or a splitter. The page shows a field's label before it; it shows no label of the others, and a screen reader says each |
| handle | The small value a call returns for a part (`Label`, `Button`, …). It holds a pointer to the window |
| the window's thread | The thread that called `Window("…")` |
| page | The browser page that shows the window, or the `Page` of `kspanel/testing` in its place |
| turn | One pass of the loop in `run`: it takes queued work, fires the timers due, and sends what changed |

## Threads

| Rule | What happens otherwise |
| :-- | :-- |
| **Every call on a window, a handle or a timer comes from the window's thread**, `Window.post` alone excepted | The program stops. The message names the call, and says to hand the work over with `Window.post` |
| **`Window.post` can be called from any thread** | — |
| **Every handler, timer function and posted function runs on the window's thread**, inside `run` | — |
| **Calls posted by one thread run in the order it posted them** | — |

**`post` answers true when the call is queued, and false once the window has ended.** After false, the call never runs. `post` before `run` queues the call, and `run` then runs it.

**A `post` from another thread waits while 1024 calls and events are queued.** A `post` from the window's thread does not wait: with the queue full it stops the program, and the message says why.

## Lifetimes

| Value | It must stay valid, and in place |
| :-- | :-- |
| The state given to `on_click`, `on_change`, `on_done`, `timer`, a menu's `item` and a dialog's `ask`, `open_file` and `save_file` | Until the window is freed |
| The state given to `post` | Until the posted call has run, or `post` answered false |
| A text or bytes passed to a call (`set_text`, a label, the items, `set_pixels`, `append`) | Only during the call: kspanel copies it |
| A window | Until every thread that posts to it has been joined |

Caution: **Nothing checks these four.** A state that ends early is read after it is gone.

**A handle is valid until its window is freed.** A view a call returns (`Label.text`, `Line_edit.text`, `Dropdown.item`, `Table.text`, `Log.line`) ends at the next change of that part. The text a `Line_edit` handler is given ends when the handler returns. So does the path a file dialog's function is given.

**A text that `Window.text()` builds ends with the turn.** That is when the handler, timer function or posted function that built it has returned. One built before `run` ends with the first turn. Several built in one turn stand apart. Nothing checks a text kept longer.

## Parts and layout

**A part is made from the box that holds it, and goes at the box's end.** It cannot be moved or removed. `Window.body` is a column that fills the window.

| Box | Where its parts go | What `stretch()` on a part gives it |
| :-- | :-- | :-- |
| Column (`column()`, and the body) | Top to bottom, each as wide as the column | The free height, shared evenly among the parts that stretch |
| Row (`row()`) | Left to right, each as wide as its content. Texts and controls stand on one text line; a box, an image, a table or a log starts at the row's top. A grid there keeps its own rows at its top | The free width, shared the same way |
| Grid (`grid(n)`, `n` from 1 to 32) | Cell by cell, row by row. A column is as wide as its widest cell | Nothing: the program stops. `stretch_column(i)` gives column `i` the free width, counted from 0 |
| Group (`group(title)`) | As a column, inside a frame that shows the title | As in a column |

**A button keeps its text on one line**, a toggle button's too. Where a row is too narrow, a text beside it wraps instead. Where nothing can wrap, the row grows past its holder.

**A spin box is as wide as the longer of its bounds, in digits**, a minus sign counted, with room for its arrows. It keeps that width in a column, a grid and a full row. `stretch()` gives it the free room instead.

**A field takes two places: its label, then the field.** In a grid they are two cells. `span(k)` on a part of a grid lets it take `k` columns; on a field, the field takes them and the label keeps one.

**A part's name is its text unless `named()` gives another.** That text is a button's or a checkbox's, or the label of a field, an image, a table, a log, tabs or a splitter. A group's name is its title, and a tab's is its title. Any other box has no name unless `named()` gives one.

**A part of `tint`, `toggle`, `image`, `table`, `log`, `tabs`, `split`, `menu`, `dialog` or `clipboard` needs that file imported**, as `import kspanel/table { Table }`. `lib/kspanel/gui.kspl` holds the window, the boxes and the other controls.

**The methods that several kinds share come from traits**, and a program names none of them. `ksplc doc` lists such a method under its trait, and the trait under each kind that conforms:

| Trait | Its methods | The kinds |
| :-- | :-- | :-- |
| `Handle` of `kspanel/handle` | `set_shown`, `shown` | Every part in a box |
| `Control` of `kspanel/handle` | `set_enabled` | `Button`, `Checkbox`, `Dropdown`, `Line_edit`, `Spin_box`, `Toggle` |
| `Texted` of `kspanel/handle` | `set_text` | `Label`, `Button`, `Toggle` |
| `Menu_owner` of `kspanel/menu` | `context_menu` | `Box`, `Image`, `Log`, `Table` |

### A part that hides

**`set_shown(on, fit)` shows a part, or hides it so that it takes no room.** Every handle of a part in a box has it, and `shown()`, with no import beyond the part's own. Both come from the trait `Handle` of `kspanel/handle`, which a program does not need to name.

| `fit` | What the window does as the part hides, and as it shows again |
| :-- | :-- |
| `.window_stays` | It keeps its size. The parts around take the room, as their boxes lay them out |
| `.window_follows` | It shrinks by the part's room as the part hides, and goes back to the size it had as the part shows. A change the person made meanwhile is kept. The room is its height, or its width in a row or a splitter whose panes stand side by side |

* **A hidden part keeps its values and takes every call.** The person can neither see nor use it, nor the parts it holds. The window drops an event from the page that would use such a part.
* **A field hides with its label.**
* **A hidden pane of a splitter hides the divider too**, and the other pane fills the splitter. Shown again, the pane takes its share back.
* **The focus inside a part that hides moves on** to the next control in sight, or else to the one before.
* **`shown()` is the part's own setting.** A part inside a hidden box says true.
* **A part already as asked sends nothing**, so the window does not change its size twice.
* **Only a window of the browser's own changes its size.** A tab keeps the browser's, and a desktop can refuse a size.
* Caution: **In a grid, the cells after a hidden part move up into its place.** Hide a whole field, or every part of a grid's row together.

## Values and handlers

| Control | The value the window keeps | Read | Set | `on_change` gets |
| :-- | :-- | :-- | :-- | :-- |
| `Checkbox` | Whether its mark is set; clear at first | `checked` | `set_checked` | The new mark |
| `Toggle` | Whether it is pressed in; out at first | `pressed` | `set_pressed` | The new state |
| `Dropdown` | The chosen item's place, from 0; the first at first, and after `set_items` | `index`, `item` | `set_index`, `set_items` | The new place |
| `Line_edit` | Its text, in UTF-8; empty at first. The person can write 20,000 characters, and no more goes in | `text` | `set_text` | The new text |
| `Spin_box` | A whole number within its bounds, both included; the lower bound at first. The page holds it exactly up to 2^53 - 1 (9,007,199,254,740,991), and takes none past that | `value` | `set_value` | The new number |

* **A handler is called only for the person's change.** No `set_…` call calls one.
* **A part has one handler per event.** Setting it again replaces it.
* **`Button.on_click_with(state, key, call)` and `Toggle.on_change_with(state, key, call)` give the function the number `key` too.** So one function serves a row of buttons or toggles, each set in a loop with its own number.
* **With `"kspanel/hold"` imported, `Button.on_hold(state, call)` lets a long press hold the button.** A press of `HOLD_MS` (500 ms) or more holds it: it stays pressed in once let go, and the function hears `true`. The next press lets it go, and the function hears `false`. A shorter press calls `on_click` as before. `held()` reads it, and `set_held(on)` sets it without calling the function.
* **A read answers from what the window keeps.** It does not ask the page.
* **`Label.set_number(value)` shows a whole number in decimal**, as `\{value\}` writes it. A number equal to the one shown sends nothing, as a text does.
* **A line edit's text reaches the window after a pause of 150 ms without a key, at Enter, and when the person leaves the field.** During an input method's composition nothing is sent.
* **`set_text` on a line edit the person is writing in is shown when they leave the field**, unless they wrote more after the call. The same holds for `set_value` on a spin box.
* **A control that `set_enabled(false)` switched off takes no change from the person.**
* **A text, a tint or a weight set to what the part already shows sends nothing.** So a timer can set a label each second, and a person can still select its text and copy it.

## Tints

**`Label.set_tint(tint)`, `Table.set_tint(row, column, tint)` and `Table.set_row_tint(row, tint)` set the colour of a text.** `Tint` is `plain`, `muted`, `red`, `yellow`, `green` or `blue`.

* **The page chooses the shade**, one for a light screen and one for a dark screen. Each stands at 4.5:1 or more against the window's background.
* **A text is `plain` at first**: the window's own text colour.
* **A button cell with a tint is drawn as an outline in that tint**, whether the tint is its own or its row's.
* **A cell's own tint wins over its row's.** A row's tint shows in each cell whose own tint is `plain`.

**`Label.set_strong(true)` makes a label's text bold.** Use it for a heading beside its value, such as `Ver.:` before `1.2`: give the heading a label of its own.

Caution: **A tint must not be the only sign of a state.** Change the text too, as `●` and `○`.

## An image

**`box.image(label, width, height, format, scale)` makes a picture of `width` by `height` pixels.** The page shows each pixel as a square of `scale` by `scale` points, with no smoothing.

| `Format` | A pixel is | `Format.bytes(width, height)` |
| :-- | :-- | :-- |
| `mono` | One bit, the leftmost pixel in a byte's highest bit; each row starts a new byte | `(width + 7) / 8 * height` |
| `rgb` | Three bytes: red, green, blue | `width * height * 3` |
| `rgba` | Four bytes: red, green, blue, then how solid it is | `width * height * 4` |

* **Every pixel is 0 at first.** Rows run from the top, and a row from the left.
* **`set_pixels(bytes)` replaces every pixel.** The bytes are copied. The page shows the new picture after the turn. Bytes equal to those the image holds send nothing.
* **`set_colours(zero, one)` sets the colours of a `mono` image's 0 bits and 1 bits**, each as 0xRRGGBB. At first they are black and white.
* **The window keeps the picture**, so a page that opens again shows it.
* **A press on an image calls nothing.**

## A table

**`box.table(label, headers)` makes a table with one column for each header, and no row.** A row and a column are named by their place, counted from 0.

| Call | What it does |
| :-- | :-- |
| `add_row()` | Adds a row of empty text cells at the end, and returns its place |
| `remove_row(row)` | Takes the row out. The rows under it move up one place |
| `clear()` | Takes every row out |
| `rows()` | How many rows there are |
| `set_text(row, column, text)`, `text(row, column)` | A text cell's text, or a button's. `text` of a drop-down cell is its chosen item |
| `set_tint(row, column, tint)` | The colour of the cell's text |
| `set_button(row, column, text)` | Makes the cell a button. On a cell that is a button already, it changes only the text, as `set_text` does |
| `set_dropdown(row, column, items)` | Makes the cell a drop-down; the first item is chosen |
| `set_index(row, column, index)`, `index(row, column)` | A drop-down cell's chosen item, by its place |
| `set_enabled(row, column, on)` | Whether the person can use the cell's button or drop-down |
| `set_row_tint(row, tint)` | The colour of the text of each cell in the row whose own tint is `plain` |
| `set_row_enabled(row, on)` | Whether the person can use any cell of the row. Each cell's own `set_enabled` is kept |
| `set_selected(row)`, `clear_selected()`, `selected()` | Chooses a row, or none, and reads the chosen row's place: none where no row is chosen. A row chosen lets the person choose too |
| `set_column_shown(column, shown)`, `column_shown(column)` | Hides a column, or shows it again. A hidden column keeps its header and its cells, and the program sets and reads them as before |

**A table has one handler for presses and one for choices.**

| Handler | Called when | It gets |
| :-- | :-- | :-- |
| `on_press(state, call)` | The person presses a cell's button | The row and the column |
| `on_choose(state, call)` | The person chooses in a cell's drop-down | The row, the column and the item's place |
| `on_select(state, call)` | The person chooses another row: a press anywhere in it, or Up and Down while the table has the focus. It also lets rows be chosen | The row |

* **A cell set to what it already shows sends nothing.** So a program can set every cell from its state on a timer. `set_button` with the button's own text is such a call; **`set_text` is the way to change a button's text.**
* **A row that is off takes no press and no choice**, and shows its text in the colour of what cannot be used. The person can still choose it with `on_select`. A row set to what it already shows sends nothing.
* **A press reaches the row it was made on.** Where the program removed that row in the same moment, the press is dropped. Where it removed a row above, the handler gets the row's new place.
* **A place a handler is given is valid when the handler starts.** A handler that removes a row changes the places under it.
* **A cell in a hidden column takes no press and no choice.**
* **The chosen row follows its row** when rows above it go. Where it goes itself, or `clear` empties the table, no row is chosen, and no handler is called.
* **A table is meant for tens to hundreds of rows.** Every row is in the page.

## A log

**`box.log(label)` makes an empty log.** It keeps 10,000 lines (`DEFAULT_KEPT` in `lib/kspanel/log.kspl`) unless `set_kept` says otherwise.

| Call | What it does |
| :-- | :-- |
| `append(text)` | Adds a line at the end. A line break in the text starts another line, and a carriage return before it is dropped |
| `set_kept(lines)` | Sets how many lines the log keeps, 1 or more. Lines past the new bound are forgotten at once |
| `set_filter(text)` | Shows only the lines that hold `text`. An empty text shows every line |
| `set_filter_with(text, how)` | The same, read as `how` says: `Filter` holds `match_case`, `whole_word` and `regex`, an editor's three switches. A pattern that does not compile gives its `Regex_error` and leaves the filter as it was |
| `clear()` | Forgets every line |
| `count()`, `line(index)` | How many lines are kept, and a kept line, counted from the oldest at 0 |

* **Once the log is full, a new line takes the oldest one's place.**
* **A filter matches a text anywhere in a line.** ASCII letters match in either case, unless `match_case` is set; every other byte matches itself. The filter changes what the page shows, and keeps every line.
* **`whole_word` wants no letter, digit or `_` right before or after the match**, as `grep -w` reads it. It holds for a pattern too.
* **`regex` reads the text as a pattern of `std/regex`**, matched anywhere in the line.

A program sets the three switches from its own toggle buttons, and says so where a pattern does not read:

```kspl
import kspanel/gui { ., Window }
import kspanel/log { ., Filter }

fn main(): Void!gui.Run_error
    defer win: = Window("Traffic")
    traffic: = win.body().log("Traffic")
    note: = win.body().label("")
    traffic.append("rx OK")
    traffic.append("tx OPEN 1")
    how: = Filter::{ .match_case = false, .whole_word = false, .regex = true }
    traffic.set_filter_with("^rx ", how) catch _e
        note.set_text("The pattern does not read.")
    win.run()!
```
* **`count` and `line` see every kept line**, whatever the filter.
* **Lines appended in one turn reach the page together.**
* **The page keeps the newest line in sight while the log stands at its bottom.** A person who scrolled up keeps their place, and the log follows again once they are back at the bottom.
* **The lines are text in the page.** The mouse selects them, a copy takes them, and the browser's search finds them.
* **A page that opens again shows the kept lines.**

## Tabs

**`box.tabs(label)` makes tabs, and `tabs.tab(title)` adds a tab and returns its box.** The box is a column.

| Call | What it does |
| :-- | :-- |
| `tab(title)` | Adds a tab at the end, and returns the box for its parts |
| `chosen()` | The place of the tab that shows, counted from 0 |
| `choose(index)` | Shows the tab at that place |
| `on_change(state, call)` | Sets the function called when the person chooses another tab. It gets that tab's place |

* **The first tab made shows at first.**
* **Every tab's parts are in the window, whichever tab shows.** Each keeps its value, and every call on it works.
* **A page that opens again shows the chosen tab.**
* **`choose` calls no handler.**
* **The person chooses with a press on a title, or with the arrow keys, Home and End on the row of titles.**
* **The tabs are as large as their largest tab's box.**

## A splitter

**`box.split(label, panes, share)` makes two panes with a divider between them.** `panes` is `.beside` or `.stacked`. `share` is the first pane's share of the splitter's length, in percent, from 5 to 95.

| Call | What it does |
| :-- | :-- |
| `first()`, `second()` | A pane's box, which is a column. The first pane is the left one, or the upper one |
| `share()` | The first pane's share now, in percent |
| `set_share(share)` | Moves the divider |

* **The person drags the divider, or moves it with the arrow keys, Home and End.** One arrow key moves it two percent.
* **The window keeps where the person left it**, as a whole percent. It learns the place when a drag ends, and at each key.
* **A page that opens again shows the divider there.**
* **No function is called when the divider moves.**

## Menus

**`win.menu_bar()` is the window's menu bar, and `bar.menu(title)` adds a menu to it.** The bar stands at the window's top, and shows once it holds a menu.

**`context_menu()` on a box, a log, an image or a table is that part's own menu.** It opens on a right click in the part. It also opens on the keyboard's menu key, or Shift+F10, while the focus is in the part.

| Call | What it does |
| :-- | :-- |
| `Menu.item(text, state, call)` | Adds an item at the menu's end, and returns its handle. `call` runs when the person chooses the item |
| `Menu.separator()` | Adds a line that parts the items before it from those after |
| `Item.set_enabled(on)` | Lets the person choose the item, or not. An item that is off stays in its menu |
| `Item.set_checked(checked)`, `Item.checked()` | The item's mark. An item shows a mark from the first `set_checked` on |
| `Item.set_text(text)` | Changes the item's text |

* **The same call gives the same menu.** `win.menu_bar()` and a part's `context_menu()` make their menu at the first call.
* **A choice calls the item's function, and changes nothing else.** The program sets a mark itself.
* **An item set to what it already shows sends nothing.**
* **A right click in a box opens the menu of the innermost part that has one.**
* **Shift with a right click opens the browser's own menu.**
* **A menu's own keys are the arrow keys, Home, End, Enter, Space and Escape.** Escape closes it, and the focus stands where it stood before.

## A dialog

**`win.dialog().ask(title, text, buttons, state, call)` asks the person to press one of `buttons`.** There are 1 to 4 buttons.

* **`ask` returns at once.** `call` runs in a later turn of `run`, with the pressed button's place, counted from 0.
* **The first button has the focus when the dialog opens**, so Enter presses it. **The last is the one that changes nothing**, and Escape answers with it.
* **While a dialog stands, the person can use no other part.** The window drops what the person does to another part. Only a text or a number the person had typed before the dialog opened still arrives.
* **One dialog stands at a time.** A question asked meanwhile waits, and the questions stand in the order asked.
* **A page that opens again shows the dialog that stands.**
* **Timers, posted calls and every call on a part go on working while a dialog stands.**
* **A notice is a question with one button.**

```kspl
// confirm.kspl (a fragment; the whole program is examples/bench/bench.kspl)
win.dialog()
    .ask("Close all valves?", "Every valve that is not locked starts to close.",
    U8[][]::{ "Close all", "Cancel" }, state@, fn(state, button) {
    if button == 0 {
        state.send("CLOSE ALL");
    }
})
```

### A file dialog

**`open_file(title, folder, state, call)` asks for a file that exists, and `save_file(title, suggested, state, call)` for a file to write.** Each is a question as `ask` is: it returns at once, and waits its turn.

* **`call` runs with the file's whole path, or with nothing where the person gave the question up.** The path is a view that ends when `call` returns.
* **The dialog reads and writes no file.** The program opens the file.
* **`open_file` starts in `folder`.** An empty text, or a folder that cannot be read, is the program's working folder.
* **`save_file` offers `suggested`.** The dialog shows its folder, with its name in the name field. A name alone is in the working folder.
* **`open_file` gives only a file that exists.**
* **`save_file` gives only a name whose folder exists.** For an existing file, the dialog says so first, and gives the path when the person asks again.
* **The dialog lists the names that do not start with a dot**, folders first, at most 2000 of one folder. The person can write any name.
* **The path starts from the root.** On Windows it can hold both `/` and `\`.
* **On Windows, Up at a drive's root lists the drives.** A drive's root, such as `D:\`, then shows that drive. Another name there names nothing.

**`set_words(words)` sets every word and line of the window's file dialogs**, in the program's language. `english()` gives them all. A program changes the ones it needs:

```kspl
import kspanel/dialog
import kspanel/gui { ., Window }

fn main(): Void!gui.Run_error
    defer win: = Window("Logger")
    $words: = dialog.english()
    words.open = "開く"
    words.cancel = "キャンセル"
    win.dialog().set_words(words)
    win.run()!
```

* **The dialog that stands takes them at once**, and so does each one asked later. The texts are copied.

## The clipboard

**`win.clipboard().copy_text(text)` and `copy_image(image)` put a text or a picture on the system's clipboard.**

* **Call them from a function that a person's press started**: a button's, a menu item's or a table's. A browser refuses a copy that follows no press.
* **The page copies after the turn, and then reports.** `on_done(state, call)` sets the function that hears it. It gets true once the clipboard holds the copy, and false where the browser refused.
* **The report is for the last copy asked for.** Of two copies asked for in one turn, the second is made.
* **A picture is a PNG of the image as the window shows it**: each pixel a square of the image's scale.
* **`copy_image_at(image, scale)` copies it at a scale of its own**, from 1 to 64. 1 copies the image's own pixels, to paste at the device's size.
* **A copy asked for while no page shows the window fails.** `on_done` gets false in a later turn, and no later page makes the copy.
* **Nothing reads the clipboard.**

## Timers

**`Window.timer(every_ms, state, call)` calls `call` every `every_ms` milliseconds while `run` runs.** The interval is 1 ms or more.

* **The first tick comes one interval after `run` starts**, or after `Timer.start`.
* **A tick that is late is not made up.** After a handler that took five intervals, one tick runs, and the next comes one interval later.
* **`Timer.stop` ends the ticks until `Timer.start`.**

## The window's title, icon, size and place

**`Window.set_title(title)` changes the title, and `Window.set_icon(picture)` the icon.** The taskbar's button shows both, so programs open side by side are told apart.

* **The icon is a PNG's or an SVG's bytes**, as a program embeds them: `embed "icon.svg" as icon`. The bytes are copied.
* **An empty picture gives the browser's own icon back.**
* **A page that opens takes both**, as it takes every part.

**`set_size(width, height)` and `remember_bounds(path)` decide where the window opens.** Both need `kspanel/place` imported.

* **`set_size` gives the whole window's size**, frame included, from 100 to 10,000 points.
* **`remember_bounds` keeps the window's place and size in the file at `path`**, written each time the person moves or resizes the window. The next run opens there. The program chooses the file, such as `window.txt` in `state_dir("<app>")` of `kssrv/place`, the system's folder for such state. A missing folder is made.
* **A size remembered takes the place of `set_size`.** A file that is missing or does not read is passed over.
* **The page sets them once, as it loads.** A reload does not undo the person's own resizing.
* **The browser keeps the window on a screen.** A place left on a screen since unplugged lands on one that stands.
* **A tab takes neither**: only a window of the browser's own changes its size.

**`resize(width, height)` changes the size of a window that shows, and `size()` reads it.** Both need `kspanel/place` too.

* **`resize` takes the whole window's size**, from 100 to 10,000 points, as `set_size` does. The page takes it in the next frame, and a page that opens later opens at it.
* **`size()` is the size the page reported last**, as a `Size` of `width` and `height`. The page reports as it loads, and within a second of each change. So right after `resize`, it is still the size reported before.
* **Before the first report, `size()` is the size asked last**, by `set_size`, `resize` or `remember_bounds`. It is none where nothing asked one.
* **With `remember_bounds`, the size the window takes is written to the file**, as a person's own resizing is.

## The loop

**`Window.run` shows the window and returns when the window has ended.** A window runs once: a second `run` returns at once.

| The window ends when | Then |
| :-- | :-- |
| The last page has been gone for `GRACE_MS` (3000 ms) | `run` returns |
| A handler calls `Window.close` | `run` returns after that turn, and the page says that the program has ended |

* **Before a first page has opened, the window does not end by time.**
* **A reload ends nothing**: the page comes back within the grace time, and shows every value as it was.
* **What changed in one turn goes to the page as one message.**
* **A part made while a page shows the window appears on that page.**

**`run` fails before it shows anything** where the loopback gives no port (`no_listener`), the OS gives no random bytes (`no_token`), or no thread starts (`no_thread`).

### What `run` starts and prints

| The environment | What `run` does |
| :-- | :-- |
| `KSPANEL_SHOW` is not set | It prints `<program>: opening http://127.0.0.1:<port>/ in a browser`. It starts Chrome or Edge with a window of the page's own, or else a tab of the default browser. Where neither starts, it prints `<program>: could not start a browser. Open <file> in one yourself` to standard error |
| `KSPANEL_SHOW` is set, to any value | It prints `<program>: open http://127.0.0.1:<port>/#t=<token>`, and starts no browser |

**The file handed to the browser stands in the folder `TMPDIR` names, or `/tmp`; on Windows, in the folder `TEMP` or `TMP` names.** Where the browser is a snap, it stands in `~/snap/<name>/common`, which that browser can read. Only its owner can read it on POSIX. `run` removes it when it returns, with the browser's start-up log beside it.

## What stops the program

Each of these is a mistake in the program's own text, so the program stops with a message that names the call.

| The call | Stops when |
| :-- | :-- |
| Any call but `post` | It comes from another thread than the window's |
| `stretch()` | The part is in a grid, or is the body, a tab's box or a splitter's pane |
| `span(k)` | The part is not in a grid, or `k` is below 1 or above the grid's columns |
| `grid(n)` | `n` is below 1 or above 32 |
| `stretch_column(i)` | The box is not a grid, or it has no column `i` |
| `dropdown`, `line_edit`, `spin_box` | The label is empty |
| `spin_box(label, low, high)` | `low` is above `high` |
| `Spin_box.set_value`, `Dropdown.set_index` | The value is outside the bounds, or no item stands at that place |
| `image`, `table`, `log` | The label is empty |
| `image(label, width, height, format, scale)` | A side is below 1 or above 4096, or `scale` is below 1 or above 64 |
| `Image.set_pixels` | The bytes are not `Format.bytes(width, height)` long |
| `Image.set_colours` | The image is not `mono`, or a colour is above 0xFFFFFF |
| `table(label, headers)` | There are no headers, or more than 64, or one is empty |
| Any `Table` call that names a cell or a row | The table has no cell or row at that place |
| `Table.set_text` | The cell is a drop-down |
| `Table.index`, `Table.set_index` | The cell is not a drop-down, or it has no item at that place |
| `Table.set_enabled` | The cell is a text |
| `Log.set_kept` | The bound is below 1 |
| `Log.line` | The log keeps no line at that place |
| `group`, `tabs`, `Tabs.tab`, `split`, `Menu_bar.menu`, `Menu.item`, `Item.set_text` | The title, the label or the text is empty |
| `split(label, panes, share)`, `Split.set_share` | The share is below 5 or above 95 |
| `Tabs.choose` | No tab stands at that place |
| `Dialog.ask` | The title is empty, there is no button or more than 4, or a button's text is empty |
| `Dialog.open_file`, `Dialog.save_file` | The title is empty |
| `Dialog.set_words` | A word or a line is empty |
| `Clipboard.copy_image` | The image is another window's |
| `Clipboard.copy_image_at` | The image is another window's, or the scale is below 1 or above 64 |
| `Window.set_icon` | The bytes are neither a PNG's nor an SVG's |
| `Window.set_size`, `Window.resize` | A side is below 100 or above 10,000 points |
| `set_shown` | The part is a tab's box |
| `timer` | The interval is below 1 ms |
| `post`, from the window's thread | The queue is full |

## Testing with `kspanel/testing`

**`Page(win)` is a page with no browser.** It sends the window the same event messages as the real page, and shows what the window's messages say. It runs in the test's thread and opens no socket.

| Call | What it does |
| :-- | :-- |
| `click(name)`, `type(name, text)`, `check(name, on)`, `choose(name, item)`, `set_number(name, value)` | What a person does to the part of that name. `type` replaces the field's text. `click` on a toggle button presses it in or out |
| `press_for(name, ms)` | Presses a button that holds for `ms` milliseconds, then lets it go. `click` on such a button is a press of 0 ms |
| `press_cell(table, row, column)`, `choose_cell(table, row, column, item)`, `select_row(table, row)` | What a person does to a table: a press on a cell's button, a choice in its drop-down, a row chosen |
| `text(name)`, `checked(name)`, `number(name)`, `enabled(name)`, `shown(name)`, `has(name)`, `title()` | What the page shows. `text` gives a line edit's content, and a drop-down's chosen item. `shown` is false for a part the program hid |
| `pressed(name)`, `held(name)`, `tint(name)`, `strong(name)` | Whether a toggle button is pressed in; whether a button is held; the tint of a label's text; whether a label is bold |
| `icon()`, `icon_type()` | The bytes of the window's icon, and its media type; empty for the browser's own |
| `window_asked()`, `move_window(at)` | Where the window asked the page to open, a width of 0 for none. What a person does by moving or resizing the window |
| `pixel(name, x, y)` | One pixel of an image, as 0xRRGGBB. A `mono` image answers with the colour its bit shows in |
| `rows(table)`, `cell_text(table, row, column)`, `cell_tint(…)`, `cell_enabled(…)`, `column_shown(table, column)`, `selected_row(table)` | What a table shows: how many rows, and a cell's text, tint and whether it can be used. Whether a column shows, and the chosen row. A cell's tint is its own, or else its row's; no cell of an off row can be used |
| `lines(name)` | The lines a log shows, oldest first: those its filter lets through |
| `choose_tab(tabs, title)`, `tab(tabs)` | Chooses a tab by its title; the title of the tab that shows |
| `move_split(name, share)`, `share(name)` | Leaves a divider at that share, as a drag does; where the divider stands |
| `pick_menu(menu, item)`, `menu_enabled(…)`, `menu_checked(…)` | An item of the menu bar, by its menu's title and its own text. Chooses it; whether it can be chosen; whether its mark is set |
| `pick_context(part, item)`, `context_enabled(…)`, `context_checked(…)` | The same for a part's own menu, found by the part's name |
| `dialog()`, `dialog_text()` | The title of the dialog that stands, empty where none does; a message's text, or what a file dialog says about the last name |
| `answer(button)`, `cancel_dialog()` | Presses a message's button by its text; gives the dialog up, as Escape does |
| `choose_file(name)`, `folder()`, `file_name()`, `lists(name)` | Asks the file dialog for a name. The folder it shows, which is empty beside the drives. The name it offered. Whether it lists a name or a drive |
| `copied_text()`, `copied_image()`, `copied_scale()`, `refuse_copies()` | The text the clipboard holds, and the name of the image whose picture it holds. The scale the picture was asked at, 0 as the window shows it. Makes the page refuse each later copy |
| `advance(ms)` | Moves the window's clock on. Each timer fires at its own time, in order. Nothing sleeps |
| `advance_for_posts(ms)` | The same, over the same real time. Each call another thread posts runs as it comes, at the clock's time then. For a worker that talks to a real device or process |
| `await_post()` | Waits for one call posted by another thread. Each wait answers for one such call, in order, so a call that ran before its wait still counts |
| `close()`, `reload()` | The page goes, or goes and comes back |
| `ended()`, `moved()` | Whether the window has ended; whether a newer page took the window |

* **The clock starts at 0 and moves only by `advance` and `advance_for_posts`.** So the grace time and every timer are exact in a test.
* **A wrong request stops the test with a message.** It stops where no part has that name, or several have. It stops for a part of another kind, a control that is switched off, and a number outside the bounds. It stops for a cell or a pixel the part does not have.
* **A table's cell is named by the table's name and the cell's places**, a row and a column, both from 0.
* **This page asks for a log's next piece by itself**, as the real page does. So `lines` holds every line the window sent.
* **`run` is not called in such a test.** The page drives the window's turns itself.
* **This page has no focus.** A text the program sets shows at once, where a browser's page waits until the person leaves the field.
* **This page refuses what a person could not do.** It stops a test that uses a part on a tab that does not show, or any part while a dialog stands. It also stops one that uses a hidden part, or a part in a hidden box.
* **`choose_file` takes a name as the dialog's name field does.** A folder's name shows that folder, `..` the folder above, and a path from the root is taken as it is.
* **This page takes each copy, until `refuse_copies` makes it refuse as a browser can.**
