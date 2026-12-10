# The pump panel: a whole ksgui program

This example is the panel of an invented pump. It shows the shape a ksgui program takes. One struct holds the window's parts and the program's state, and each handler takes a pointer to it. A timer counts, and a worker thread hands its answers to the window's thread. You need `ksplc`, a C compiler, and Chrome, Edge or any browser.

## Run it

From `lib/ksgui/`:

```sh
ksplc run examples/panel/main.kspl
```

A browser window opens with the panel. The steps below use every part of it.

1. Write a host name in **Host**, set **Port**, and choose a **Mode**.
2. Press **Connect**. The status line shows the three values. The button now reads **Disconnect**, and the address cannot be changed.
3. Press **Send ping**. The worker thread answers, and its answer appears under the status line.
4. Clear **Run the clock**. The count of ticks stands still until you set the mark again.
5. Reload the page. Every part shows what it showed.
6. Close the window. The program ends three seconds later.

`make panel` in `lib/ksgui/` builds the same program as `out/panel.exe`.

## What is here

| File | Content |
| :-- | :-- |
| [`lib/ksgui/examples/panel/panel.kspl`](panel.kspl) | The panel: `build` makes the parts, `start` sets the handlers and starts the worker, `stop` ends it |
| [`lib/ksgui/examples/panel/main.kspl`](main.kspl) | The program: it makes the window and the panel, then calls `run` |

## Reading order

| To see | Read |
| :-- | :-- |
| A form laid out in a grid, and a row of buttons | `build` in `panel.kspl` |
| A handler that reads fields and changes parts | `toggle_link` and `show_link` |
| A timer started and stopped by a checkbox | `run_clock` and `tick` |
| A worker thread that brings its answer to the window | `ask`, `answer` and `show_answer` |
| The order in which everything is made and freed | `main` in `main.kspl` |

**The worker stands in for a device.** It takes a job from a channel, writes its answer into a second channel, and calls `Window.post`. A program that talks to a real device puts its socket calls where `answer` builds the text. The rest stays as it is.

**The answer crosses in a `Note`**, a short text held by value. A channel copies what it carries, so the two threads share no memory that needs a lock or a free.

## Testing it with no browser

`tests/panel_test.kspl` in `lib/ksgui/` drives this panel as a person would, by each part's name:

```kspl
// panel_test.kspl (a fragment; the whole test is lib/ksgui/tests/panel_test.kspl)
page.type("Host", "pump-7")
page.click("connect")
page.click("send")
page.await_post() // waits for the worker's answer, on the window's queue
assert(page.text("reply").equals("pong for ping 1 to pump-7"), "the answer is shown")
page.advance(500I64) // ten ticks of the clock, with no wait
```

`make test` in `lib/ksgui/` runs it with ksgui's other tests. `make test-ksgui-browser` at the repository's root starts the panel as a program and uses it in a headless Chromium.

## Pitfalls

* **`start` takes the panel's address.** Call it on the variable that stays in `main`, not on a copy.
* **`stop` comes before the window is freed.** `main` declares the window first with `defer`, so it is freed last.
* **A part whose text changes has a name of its own** (`named("connect")`), so the test finds it under either text.

## Further reading

* [ksgui](../../README.md) introduces the library and its first program.
* [The valve bench](../bench/README.md) is the larger example: it uses every kind of part.
* [`lib/ksgui/docs/SPEC-api.md`](../../docs/SPEC-api.md) sets what each call guarantees.
