# The valve bench: a simulator panel as a ksgui program

This example is the panel of an invented device, a bench of six valves and four switch inputs. It shows the shape of a tool that watches and drives a device over a line of text at a time. The window shows the device's state, and a worker thread stands in for the connection. It uses every kind of part that ksgui has. You need `ksplc`, a C compiler, and Chrome, Edge or any browser.

**Read [the pump panel](../panel/README.md) first** if ksgui is new to you. It is the small example, and this one builds on its shape.

## Run it

From `lib/ksgui/`:

```sh
ksplc run examples/bench/main.kspl
```

A browser window opens with the panel:

```
 File   Edit   Device   Help
[Device] [Counterpart]
+- Connection ------------------------------------------+
| [Host: 192.0.2.1 ] [Connect] [Log]  Not connected     |
+-------------------------------------------------------+
+- Front panel ----+ | +- Valves -----------------------+
| the bench's own  | | | No | Mode   | Lamp | Open  | … |
| screen, 128x64,  | | | 1  | Auto v | ○    | [Open]    |
| shown twice as   | | | [Close all…]                   |
| large            | | +--------------------------------+
|      [Up]        | | +- Inputs -----------------------+
| [Left] [OK] […]  | | | Door | [OFF]                   |
+------------------+ | +--------------------------------+
=========================================================
[Filter: ___________________________] [Clear log]
12:00:01.234 tx OPEN 1
12:00:01.235 rx OK OPENING 1
```

The steps below use every part of it.

1. Press **Connect**. The picture of the bench's screen lights up, and the log shows the first exchange.
2. Press **Open** in a valve's row. Its lamp blinks yellow once a second. At the next poll, a second later at most, it turns to a steady green `●`, and the valve's box on the screen fills.
3. Choose **Locked** in a row's **Mode**. That row's two buttons switch off.
4. Press **ON/OFF** beside **E-stop**, then **Open** on another valve. The device refuses, and that lamp blinks red five times a second. Press the E-stop's button again to take it off.
5. Press **Left**, **Right**, **Up**, **Down** and **OK** under the picture. They are the bench's own keys: the bar under a box is its cursor.
6. Drag the line between the picture and the tables, and the line above the log. Each is a splitter's divider. Press Tab until one has the focus, and move it with the arrow keys.
7. Press **Close all…**. A dialog asks first, with the focus on **Cancel**. Escape changes nothing, and **Close all** closes every valve that is not locked.
8. Open **Device** in the menu bar. It holds the same command. Press Tab from the page's start to reach the bar, then the arrow keys, Enter and Escape.
9. Choose **File**, then **Save log…**. The dialog shows the program's working folder. Write a name and press **Save**. The line beside **Clear log** names the file that was written.
10. Press the right mouse button on the picture, and choose **Copy screen**. Paste into a document: the picture is there, twice as large as its pixels. **Edit** holds the same command, and **Copy log**.
11. Press the right mouse button in the log, or the keyboard's menu key while the log has the focus. The log has a menu of its own.
12. Write `err` in **Filter**. The log shows only the lines that hold it. Empty the field to see every line again.
13. Scroll the log up. It stays where you read while new lines arrive. Scroll to its end, and it follows again.
14. Press **Log** to let it out, or choose **File**, then **Keep log**. The item's mark follows the button. The panel works on and logs nothing.
15. Press the **Counterpart** tab. It is a sketch of a second screen: **Listen** opens no socket. Go back to **Device**: its parts kept what they showed.
16. Reload the page. Every part shows what it showed, the chosen tab and both dividers too.

`make bench` in `lib/ksgui/` builds the same program as `out/bench.exe`.

## What is here

| File | Content |
| :-- | :-- |
| [`lib/ksgui/examples/bench/device.kspl`](device.kspl) | The invented device: its state, how it answers one line, and how it draws its own screen. It knows nothing of a window |
| [`lib/ksgui/examples/bench/bench.kspl`](bench.kspl) | The panel: `build` makes the parts, `start` fills the tables and starts the worker, `add_menus` makes the menus, `redraw` shows a state |
| [`lib/ksgui/examples/bench/main.kspl`](main.kspl) | The program: it makes the window and the panel, then calls `run` |

## Reading order

| To see | Read |
| :-- | :-- |
| Two tabs, groups with titles, and two splitters: a picture beside two tables, over a log | `build` in `bench.kspl` |
| A menu bar, a log's own menu, and an item with a mark | `add_menus` and `flip_keep_log` |
| A question before a risky act, and a notice | `ask_close_all` and `say_about` |
| A log saved to the file the person names | `ask_where_to_save` and `save_log` |
| A picture and a text copied, and a line that says how the copy went | `copy_log`, and the `on_done` set in `start` |
| A table filled with texts, drop-downs and buttons | `start` |
| One handler for every button of a table | `press_valve`, `flip_input` and `choose_mode` |
| A whole screen redrawn from a state, at the cost of what changed | `redraw` |
| A lamp that blinks at two speeds from one timer | `tick` and `show_lamp` |
| A picture drawn into bytes of one bit a pixel | `draw` in `device.kspl` |
| A log with a filter field and a toggle button | `log_line`, and the two handlers set in `start` |
| A worker thread that brings its answer to the window | `send`, `serve` and `take_report` |

**The panel decides nothing about the device.** A press sends one line. The device's answer comes back with its whole state, and `redraw` shows that state. So the screen cannot drift away from the device.

**The worker stands in for the connection.** It takes a line from a channel, lets the `Device` answer, and hands the answer over with `Window.post`. A program for a real device opens its socket in `serve`, writes the line there, and reads the answer. The rest stays as it is.

**The state crosses by value.** `Device` is plain data, so a channel carries a copy. The two threads share no memory that needs a lock.

**A timer asks for the state each second**, and each press asks at once. A timer of a tenth of a second moves the lamps that blink.

**A lamp changes its glyph with its colour**: `●` lit and `○` unlit. A person who cannot tell the colours apart still reads it.

**A command has one function, whatever reaches it.** **Close all…** is a button and an item of the **Device** menu, and both call `ask_close_all`. The answer comes to a function later, since `run` is the loop.

**The second tab is a sketch.** It shows that a second screen is a second tab's box of parts, built the same way. A program for a real counterpart starts its server in `serve_counterpart`.

## Testing it with no browser

`tests/bench_test.kspl` in `lib/ksgui/` drives this panel as a person would:

```kspl
// bench_test.kspl (a fragment; the whole test is lib/ksgui/tests/bench_test.kspl)
page.click("connect")
page.await_post() // the device's answer, handed over by the worker
page.press_cell("Valves", 1, 3) // Open, in the second row
page.await_post()
assert(page.cell_tint("Valves", 1, 2) == .yellow, "the lamp is lit while the valve moves")
page.advance(1000I64) // the poll's timer fires, with no wait
page.await_post()
assert(page.pixel("Device screen", 34, 30) == 0x9be8b0U32, "the valve's box is full")
page.type("Filter", "estop")
assert(page.lines("Traffic").len == 1, "the filter leaves one line")
```

A second test in that file uses the tabs, the menus, the dialogs and the clipboard:

```kspl
// bench_asks_test.kspl (a fragment; the whole test is lib/ksgui/tests/bench_test.kspl)
page.click("Close all…")
assert(page.dialog().equals("Close all valves?"), "the button asks before it acts")
page.cancel_dialog() // Escape: the last button, which changes nothing
page.pick_menu("Device", "Close all valves…")
page.answer("Close all")
page.await_post()
page.pick_context("Traffic", "Save log…")
page.choose_file(path) // the name, as a person writes it in the dialog
assert(page.text("note").starts_with("Saved "), "the program wrote the file")
page.pick_menu("Edit", "Copy screen")
assert(page.copied_image().equals("Device screen"), "the clipboard holds the picture")
```

The same file tests the device alone, with no window: `Device.answer` is a function over text.

`make test` in `lib/ksgui/` runs it with ksgui's other tests. `make test-ksgui-browser` at the repository's root starts the bench as a program and uses it in a headless Chromium.

## Pitfalls

* **Each press that reaches the device is followed by one `await_post` in a test.** The poll's timer sends too, so `advance` past a second needs one as well.
* **`start` takes the panel's address.** Call it on the variable that stays in `main`, not on a copy.
* **`stop` comes before the window is freed.** `main` declares the window first with `defer`, so it is freed last.
* **A row's place is the valve's number here, since no row is removed.** A table that loses rows keeps its own list of what each row stands for.
* **A group and the table in it both read "Valves".** The group takes another name, `valve group`, so a test finds each.
* **A test cannot press a part while a dialog stands.** It answers the dialog first, as a person must.
* **`save_log` runs on the window's thread.** A log of megabytes would be handed to a worker thread, as the device's lines are.

## Further reading

* [ksgui](../../README.md) introduces the library and its first program.
* [`lib/ksgui/docs/SPEC-api.md`](../../docs/SPEC-api.md) sets what each call guarantees.
* [`lib/ksgui/docs/DESIGN-gui.md`](../../docs/DESIGN-gui.md) explains why each kind of part is built as it is.
