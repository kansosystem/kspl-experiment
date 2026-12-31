// What the browser checks share: the verdict lines, and driving one tab through the browser's own
// key and mouse events. `driver(page)` takes a tab from `cdp.mjs`.
// Caution: **Wait for what the page does, never for a time.** A step can end after the call that
// started it returns: a resize event, a scroll, a request to the server, a file written. A check
// that waits a fixed time passes here and fails on a slower machine.
// **Each action of `driver` (a key, a press, a selection) returns only once the page is quiet**:
// the events of the next frames have come, and the work the page put off to a frame or to a zero
// timer has run (`quiet`). So a check after an action needs no wait of its own for those. A longer
// step still needs one: `until` for a state the page shows, `waitFor` for one Node sees (a file on
// disk, a server gone), or the page's own event (`resize`). A fixed time is right only where a
// check proves that something does not happen, or holds back a step on purpose to make a race; say
// which beside it.
import { checked, section, spent } from "./times.mjs";

// The one place that builds a verdict's line: marker, section, then what was confirmed or skipped.
// **Naming a section starts its clock, and each check is counted to it** (`times.mjs`), so a gate
// can say what each section costs. Neither changes a line here or a verdict.
let part = "";
export const verdict = {
  get part() {
    return part;
  },
  set part(name) {
    part = name;
    section(name);
  },
  failed: 0,
  check(ok, what, detail = "") {
    checked();
    const head = `${ok ? "pass" : "FAIL"} ${this.part}: ${what}`;
    console.log(ok || detail === "" ? head : `${head}: ${detail}`);
    if (!ok) this.failed += 1;
  },
  // A step that could not run here, named so that a green run does not hide it.
  skip(what) {
    console.log(`SKIP ${this.part}: ${what}`);
  },
};

// What every check's source starts with: the version line and a blank line.
export const H = "%ksmd 2\n\n";
// A check in the section that runs now (`verdict.part`).
export const check = (ok, what, detail) => verdict.check(ok, what, detail);
// The selector of the document's first cell at data row `r` and column `c`.
export const cellAt = (r, c) => `#doc td[data-r="${r}"][data-c="${c}"]`;
// Where the keys go: the chosen cell as "row:column", the document as "doc", or else the focused
// element's name, class or tag.
export const focusOf = (js) => js(`(() => {
  let a = document.activeElement;
  if (a.id === "doc") return "doc";
  if (a.matches(".cell-catch")) a = a.parentElement;
  if (a.matches("#doc td.chosen, #doc th.chosen")) return a.dataset.r + ":" + a.dataset.c;
  return a.getAttribute("aria-label") || a.className || a.tagName;
})()`);

// What hides the place the keys go to, the caret or the cell that holds the focus, or the element
// at `sel`: a bar at the window's edge, a table's names or the columns that stay. "" for nothing.
export const hiddenBy = (js, sel = "") => js(`(() => {
  const box = (e) => e.getBoundingClientRect();
  const at = ${sel ? `document.querySelector('${sel}')` : 'document.activeElement.closest("#doc :is(td, th)")'};
  const s = getSelection();
  if (!at && s.rangeCount === 0) return "no caret";
  const n = s.focusNode;
  const caret = document.createRange();
  if (!at) caret.setStart(n, s.focusOffset);
  // An empty line shows its placeholder's place.
  const r = at ? box(at) : caret.getClientRects().length ? box(caret) : box(n.childNodes[s.focusOffset] || n);
  const head = at && at.closest("tbody") && at.closest("table").tHead;
  const over = { "the header": box(document.querySelector(".top")).bottom - r.top,
    "the status bar": r.bottom - box(document.querySelector(".status-bar")).top,
    "the table's names": head ? box(head).bottom - r.top : 0,
    "the first column": head && at.dataset.c !== "0" ? box(head.rows[0].cells[1]).right - r.left : 0,
    "the window's right edge": r.right - document.documentElement.clientWidth, "its left edge": -r.left };
  return Object.keys(over).filter((k) => over[k] > 1).map((k) => k + " by " + Math.round(over[k])).join(", ");
})()`);

// The text that cell shows, read through a tab's `js`.
export const cellText = (js, r, c) => js(`document.querySelector('${cellAt(r, c)}').textContent`);
// Which data rows show, from the top, as 1 for shown and 0 for hidden: every table's rows in the
// document, or those of the table `within` selects.
export const rowsShown = (js, within = "#doc") =>
  js(`Array.from(document.querySelectorAll('${within} tbody tr')).map((r) => r.hidden ? 0 : 1).join('')`);

// Keys by name: Windows's key code, and the text the key types.
const KEYS = {
  Enter: [13, "\r"], Backspace: [8, ""], Delete: [46, ""], Tab: [9, ""], Escape: [27, ""],
  ArrowUp: [38, ""], ArrowDown: [40, ""], ArrowLeft: [37, ""], ArrowRight: [39, ""], End: [35, ""],
  Home: [36, ""], F2: [113, ""], F3: [114, ""], F4: [115, ""], F10: [121, ""],
};
export const CTRL = 2;
export const SHIFT = 8;
export const ALT = 1;

// How long `until`, `waitFor` and `reload` wait at most, unless a call names its own cap.
// **A wait ends as soon as its state holds**, so a long cap costs a passing run nothing; only a
// failing check waits it out. On a loaded CI runner Chromium once took over 20 s for one step, so
// the cap is three times that. A shorter cap is right only where the time is the point of the
// check, with a comment beside it that holds the words "short cap" (`make test-conventions`).
export const CAP_MS = 60000;

// Resolves after `ms` milliseconds. Only where the header above allows a fixed time.
export const wait = (ms) => spent("wait", () => new Promise((r) => setTimeout(r, ms)));

// Waits until `holds()` is true, checked in Node, up to `ms`, and answers whether it came true:
// a file on disk, a server that stopped, a value read through a tab. A condition the page alone
// can check is `until` in `driver`.
export function waitFor(holds, ms = CAP_MS) {
  return spent("wait", async () => {
    const end = Date.now() + ms;
    for (;;) {
      if (await holds()) return true;
      if (Date.now() >= end) return false;
      await wait(50);
    }
  });
}

export function driver(page) {
  async function js(expression) {
    const r = await page("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) {
      const e = r.exceptionDetails;
      throw new Error(e.exception && e.exception.description ? e.exception.description : e.text);
    }
    return r.result.value;
  }

  // Waits until the page has drawn `n` frames, for a step it takes on the next frame.
  const frames = (n = 2) => spent("wait", () => js(`new Promise((r) => { let left = ${n}; ` +
    "const next = () => (--left === 0 ? r(true) : requestAnimationFrame(next)); requestAnimationFrame(next); })"));

  // Waits until the page has run what an action queued, and what that queued in turn: the events
  // the browser fires with a frame (scroll, resize, selectionchange), then work put off to a frame
  // or to a zero timer, twice over. Each action below ends with it.
  // A page between two documents answers at once. One that draws no frames, such as a tab out of
  // sight, answers after 1 s.
  const quiet = () => spent("quiet", () => js("new Promise((done) => { setTimeout(done, 1000); " +
    "requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 0))); })").catch(() => undefined));

  // Lets the page run what a step queued: what `quiet` waits for, then 20 ms more for a timer the
  // step set. A step that ends later still needs `until` (the rule is at the top of this file).
  const settle = async () => {
    await quiet();
    await spent("wait", () => js("new Promise((r) => setTimeout(r, 20))"));
  };

  // The window's size before the first change, which `resize()` gives back.
  let own = null;

  // Gives the window the size of a smaller screen, or with no size its own again, and returns once
  // the page has had its `resize` event.
  // Caution: **The new size holds in the page at once, but its `resize` event comes with the next
  // frame**, and the page acts on that event: an open menu closes. A step taken before the event
  // meets that, so the wait is for the event, not for the size. A size that does not change gives
  // no event, so then two frames are waited out.
  async function resize(width, height) {
    const now = await js("[innerWidth, innerHeight]");
    if (own === null) own = now;
    const want = width === undefined ? own : [width, height];
    const changes = now[0] !== want[0] || now[1] !== want[1];
    if (changes) {
      await js("window.resized = false; addEventListener('resize', () => { window.resized = true; }, " +
        "{ once: true }); true");
    }
    if (width === undefined) {
      await page("Emulation.clearDeviceMetricsOverride", {});
      own = null;
    } else {
      await page("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    }
    if (!changes) {
      await frames();
    } else if (!await until("window.resized === true")) {
      throw new Error(`the page had no resize event in ${CAP_MS / 1000} s after the window became ${want[0]} by ${want[1]}`);
    }
  }

  // Waits until an expression holds, up to `ms`; a page still loading counts as not holding. A
  // condition checked in Node is `waitFor`.
  function until(expression, ms = CAP_MS) {
    return spent("wait", async () => {
      for (let waited = 0; waited < ms; waited += 50) {
        try {
          if (await js(expression) === true) return true;
        } catch (_) { /* the page is between two documents */ }
        await new Promise((r) => setTimeout(r, 50));
      }
      return false;
    });
  }

  // Loads the page again, as a key would, and waits until `ready` holds on the new page, up to `ms`.
  // **A dialog that keeps the old page open ends the wait with false**, once the browser says that
  // the dialog was refused and has closed (`stays` in `cdp.mjs`): no new page comes after that.
  function reload(ready, ms = CAP_MS) {
    return spent("tabs", async () => {
      const stays = page.stays;
      await js("window.left = true; location.reload()");
      for (let waited = 0; waited < ms; waited += 50) {
        if (page.stays > stays) return false;
        try {
          if (await js(`!window.left && ${ready}`) === true) return true;
        } catch (_) { /* the page is between two documents */ }
        await new Promise((r) => setTimeout(r, 50));
      }
      return false;
    });
  }

  // One key, down and up, with no wait after: `press` and `type` add it.
  async function key(key, modifiers = 0) {
    let vk;
    let text;
    let code;
    if (KEYS[key]) {
      [vk, text] = KEYS[key];
      code = key;
    } else if (/^[a-z0-9]$/i.test(key)) {
      vk = key.toUpperCase().charCodeAt(0);
      text = key;
      code = /[0-9]/.test(key) ? `Digit${key}` : `Key${key.toUpperCase()}`;
    } else {
      // Punctuation has no key code of its own here: a code such as 33 would be Page Up.
      vk = 0;
      text = key;
      code = "";
    }
    const typing = text !== "" && (modifiers & (CTRL | ALT)) === 0;
    const event = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers };
    await page("Input.dispatchKeyEvent", typing ?
      { ...event, type: "keyDown", text, unmodifiedText: text } : { ...event, type: "rawKeyDown" });
    await page("Input.dispatchKeyEvent", { ...event, type: "keyUp" });
  }

  async function press(name, modifiers = 0) {
    await key(name, modifiers);
    await quiet();
  }

  // Types ASCII text one key at a time, as a keyboard does, and waits once at the end.
  async function type(text) {
    for (const ch of text) await key(ch === "\n" ? "Enter" : ch);
    await quiet();
  }

  // Puts the selection on text by UTF-16 offsets into a block's text (an item's in a list), as a
  // person's click or drag would.
  function select(block, item, from, to = from) {
    return js(`(() => {
      const doc = document.getElementById("doc");
      doc.focus();
      const blocks = Array.from(doc.children).filter((e) => !e.classList.contains("gap"));
      let el = blocks[${block}];
      if (el.classList.contains("list")) el = el.children[${item}];
      const at = (n) => {
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let left = n;
        for (let t = walk.nextNode(); t; t = walk.nextNode()) {
          if (left <= t.data.length) return [t, left];
          left -= t.data.length;
        }
        return [el, el.childNodes.length];
      };
      const [a, ao] = at(${from});
      const [f, fo] = at(${to});
      window.getSelection().setBaseAndExtent(a, ao, f, fo);
    })()`).then(quiet);
  }

  async function clickAt(x, y, modifiers = 0) {
    for (const type of ["mousePressed", "mouseReleased"]) {
      await page("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1, modifiers });
    }
    await quiet();
  }

  // A press at an element's middle. An element of the document that stands out of sight, or
  // behind the header, its table's heading or the status bar, is scrolled into the middle of the
  // room between them first, as a person scrolls to it.
  // So is an element of a dialog that scrolls, where its sticky buttons can cover it.
  async function click(selector, modifiers = 0) {
    const box = await sighted(selector);
    await clickAt(box[0], box[1], modifiers);
  }

  // A double press on a table cell, which opens it to edit, as in a spreadsheet; a single press
  // only chooses it.
  async function openCell(selector) {
    const box = await sighted(selector);
    await doubleClickAt(box[0], box[1]);
  }

  // An element's middle, once it stands in sight.
  // Caution: **A column's name cell is pressed in the middle of the part left of its filter
  // arrow.** In a narrow column the cell's middle stands a few pixels from the arrow, and another
  // system's fonts move it onto the arrow, which opens the filter instead of choosing the cell.
  async function sighted(selector) {
    return js(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      // A table's heading stays in sight over its rows, so a cell behind it takes no press.
      const heading = el.closest('tbody') && el.closest('table').tHead;
      const top = document.querySelector('.top').getBoundingClientRect().bottom +
        (heading ? heading.getBoundingClientRect().height : 0);
      const foot = document.querySelector('.status-bar').getBoundingClientRect().top;
      let r = el.getBoundingClientRect();
      const dialog = el.closest('dialog');
      // **A cell in the document has its middle put at the middle of the room between the page's
      // bars**, not of the window, so a cell taller than the room still has its middle in sight.
      // In a window 200 pixels tall the middle of the window stood under the bars on Windows,
      // whose fonts make them taller, and the press hit the formula bar. The status bar counts
      // too: a cell behind it takes no press.
      if (el.closest('#doc') && (r.top < top || r.bottom > foot)) {
        window.scrollBy(0, r.top + r.height / 2 - (top + foot) / 2);
        r = el.getBoundingClientRect();
      } else if (dialog && dialog.scrollHeight > dialog.clientHeight) {
        el.scrollIntoView({ block: "center" });
        r = el.getBoundingClientRect();
      }
      const arrow = el.matches('th.name') && el.querySelector('.filter-arrow');
      const right = arrow ? Math.min(r.right, arrow.getBoundingClientRect().left) : r.right;
      return [(r.left + right) / 2, r.top + r.height / 2];
    })()`);
  }

  // Where an element's middle stands on the page.
  const middle = (selector) => js(`(() => {
    const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  })()`);

  // Moves the pointer over the middle of an element, with no button down.
  async function point(selector) {
    const [x, y] = await middle(selector);
    await page("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await quiet();
  }

  // Two presses at one place, as a double-click sends them.
  async function doubleClickAt(x, y) {
    for (const clickCount of [1, 2]) {
      for (const type of ["mousePressed", "mouseReleased"]) {
        await page("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount });
      }
    }
    await quiet();
  }

  // A press of the right button at an element's middle, which opens a context menu. The element is
  // scrolled into sight first, as for `click`.
  async function rightClick(selector) {
    const [x, y] = await sighted(selector);
    for (const type of ["mousePressed", "mouseReleased"]) {
      await page("Input.dispatchMouseEvent", { type, x, y, button: "right", clickCount: 1 });
    }
    await quiet();
  }

  // Presses a command as a person does. While a cell is chosen, a table's command goes through a
  // right-click on it and the command in that menu; any other through the menu bar: its menu's
  // name, the flyout's name where it stands in one, then the command.
  async function menu(cmd) {
    const own = `[data-cmd="${cmd}"]`;
    if (!(await js(`!!document.querySelector('.menu.context ${own}') && ` +
      "!!document.querySelector('#doc .chosen, #doc .cell-input')"))) {
      const item = `.menubar ${own}`;
      await click(`.top-menu:has(${own}) > .menu-name`);
      if (await js(`!!document.querySelector('${item}').closest(".sub")`)) {
        await click(`.menubar .sub:has(${own}) > .sub-name`);
      }
      await click(item);
      return;
    }
    await rightClick("#doc .chosen, #doc [data-r]:has(> .cell-input)");
    const item = `.menu.context ${own}`;
    if (await js(`!!document.querySelector('${item}').closest(".sub")`)) {
      await point(`.menu.context .sub:has(${own}) > .sub-name`);
    }
    await click(item);
  }

  // A press at the middle of an element, a move to the right by `dx` pixels in two steps, and a
  // release there, as a person's drag.
  async function drag(selector, dx) {
    const [x, y] = await middle(selector);
    await page("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
    for (const part of [0.5, 1]) {
      await page("Input.dispatchMouseEvent",
        { type: "mouseMoved", x: x + dx * part, y, button: "left", buttons: 1 });
    }
    await page("Input.dispatchMouseEvent",
      { type: "mouseReleased", x: x + dx, y, button: "left", clickCount: 1 });
    await quiet();
  }

  // A press at one element's middle, a move to another's in steps, and a release there.
  async function dragTo(from, to) {
    const [x0, y0] = await middle(from);
    const [x1, y1] = await middle(to);
    await page("Input.dispatchMouseEvent", { type: "mousePressed", x: x0, y: y0, button: "left", clickCount: 1 });
    for (const part of [0.25, 0.5, 0.75, 1]) {
      await page("Input.dispatchMouseEvent", { type: "mouseMoved", x: x0 + (x1 - x0) * part,
        y: y0 + (y1 - y0) * part, button: "left", buttons: 1 });
    }
    await page("Input.dispatchMouseEvent", { type: "mouseReleased", x: x1, y: y1, button: "left", clickCount: 1 });
    await quiet();
  }

  // A press in the document below its last block.
  async function clickBelow() {
    const at = await js(`(() => {
      // The page's bottom can stand below the window under a tall header; it is scrolled in.
      window.scrollTo(0, document.documentElement.scrollHeight);
      const r = document.getElementById("doc").getBoundingClientRect();
      return [r.left + r.width / 2, Math.min(r.bottom, window.innerHeight - 40) - 8];
    })()`);
    await clickAt(at[0], at[1]);
  }

  // Puts the page on paper (`"print"`) or back on screen (`""`), then waits until it has settled.
  // Back on screen the header shows again: its height is read on the next frame (`--top-height`),
  // and wide tables are pinned again on the frame after. Either can move what a press aims at.
  async function media(kind) {
    await page("Emulation.setEmulatedMedia", { media: kind });
    await frames(3);
  }

  return { page, js, settle, frames, quiet, media, resize, until, reload, press, type, select, click, clickBelow, drag, menu, point,
    doubleClickAt, rightClick, dragTo, openCell };
}
