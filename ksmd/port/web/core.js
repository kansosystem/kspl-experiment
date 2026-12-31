// ksmd page: the start. It loads the editor's wasm, calls its actions, and gives the host an API:
// `load(source)` opens a document's source, and `source()` returns the canonical source to save.
// The editor holds the document, its selection and its history; this script only shows them.
// Served by the local server, the page opens and saves files itself (`file.js`).
// Caution: **Call every action through `ks.act`.** It is the one place that applies a result, and
// that stops the page when the editor's memory runs out (`ksmd_js_gave_up`).
"use strict";

function ksmdStart(root, bar, status, wasmBytes) {
  const enc = new TextEncoder();
  // Caution: **Keep a BOM**: the default decoder drops one at the start of the text.
  const dec = new TextDecoder("utf-8", { ignoreBOM: true });
  let mem = null;
  class GaveUp extends Error {}

  const imports = {
    env: {
      // Called when the editor stops for want of memory. **It must throw**: a freestanding panic
      // that returns would spin for ever and freeze the page.
      ksmd_js_gave_up(ptr, len) {
        throw new GaveUp(dec.decode(new Uint8Array(mem.buffer, ptr, len)));
      },
    },
  };

  return WebAssembly.instantiate(wasmBytes, imports).then((made) => {
    const w = made.instance.exports;
    mem = w.memory;
    // `changed` and `rendered` hold what runs after an action changed the document, or showed one,
    // and `cellShut` what runs after a cell's box closed with the cell shown as it was.
    const ks = { root, bar, w, enc, composing: null, stopped: false, sel: null, cell: null,
      changed: [], rendered: [], cellShut: [] };

    // The numbers and letters the editor's JSON uses, by name. Caution: **Change these and the
    // editor together**: `ksmd/port/web/view.kspl` writes the kinds, places and letters
    // (`CELL_EMPTY` and the rest, and `kind_letter`), and `bridge_tables.kspl` reads the codes.
    // A cell's kind, the first item of a cell's value: `[kind]` or `[kind, value, …]`.
    ks.CELL = Object.freeze({ EMPTY: 0, NUMBER: 1, TEXT: 2, ERROR: 3, BOOL: 4, DATE: 5 });
    // Whether a key belongs to an input method: the Enter that confirms a conversion, or the Esc
    // that cancels one. **Chrome marks it `isComposing`; Safari sends its `compositionend` first,
    // then the key with `keyCode` 229 alone.** A box's Enter or Esc acts only on a key that is not.
    ks.imeKey = (e) => e.isComposing || e.keyCode === 229;
    // Whether the pointer has left the place of a press `at`, now or before. A hand slips by a few
    // pixels as it presses, and what stands under the pointer can move, so that alone is no drag.
    ks.leftPress = (e, at) => {
      at.left = at.left || Math.hypot(e.clientX - at.x, e.clientY - at.y) > 4;
      return at.left;
    };
    // A spot's place, its first item: in text, in the gap before a block, or in a list's gap.
    ks.SPOT = Object.freeze({ TEXT: 0, BLOCK_GAP: 1, ITEM_GAP: 2 });
    // A block's kind letter `k`; a gap's style takes the same letters.
    ks.BLOCK = Object.freeze({ PARAGRAPH: "p", HEADING: "h", CODE: "c", LIST: "l", QUOTE: "q", DIVIDER: "d",
      BLANK: "e", TABLE: "t", CHART: "g", IMAGE: "i", INCLUDE: "n", FUNCTIONS: "f", SETTINGS: "s",
      DIAGRAM: "x" });
    // What `ksmd_web_table_edit` does to a table's rows or columns.
    ks.TABLE_EDIT = Object.freeze({ INSERT_ROWS: 0, REMOVE_ROWS: 1, INSERT_COLUMNS: 2, REMOVE_COLUMNS: 3 });

    // Whether the page runs on a Mac, an iPhone or an iPad. There Ctrl+Option and Cmd+Option are
    // shortcuts, never AltGr, though Firefox can report Option as AltGraph (`input.js`, `zoom.js`).
    ks.mac = /Mac|iPhone|iPad/.test(navigator.platform);

    // Writes text, or byte arrays one after another, into the editor's input buffer, and returns
    // the length in bytes. **Make the view after asking for the buffer**: memory can move when it
    // grows. A buffer the memory cannot hold stops the page, so the action after it does nothing.
    ks.put = (text) => ks.putBytes(enc.encode(text));
    ks.putBytes = (...parts) => {
      const len = parts.reduce((n, p) => n + p.length, 0);
      if (ks.stopped) return 0;
      let at;
      try {
        at = w.ksmd_web_in(Math.max(len, 1));
      } catch (e) {
        if (!(e instanceof GaveUp)) throw e;
        stop(e.message);
        return 0;
      }
      for (const p of parts) {
        new Uint8Array(mem.buffer, at, p.length).set(p);
        at += p.length;
      }
      return len;
    };
    ks.out = (len) => (len > 0 ? dec.decode(new Uint8Array(mem.buffer, w.ksmd_web_out_ptr(), len)) : "");
    // A message stands in the status bar until the next action. The bar's other items step aside
    // for it, and its tooltip holds the whole of a message the bar cuts.
    ks.say = (text) => {
      status.textContent = text;
      status.title = text;
      status.parentElement.classList.toggle("saying", text !== "");
    };
    // Whether pasted text is longer than a source can hold, after saying so. It is checked before
    // it goes in, so a paste never asks for more memory than the editor has.
    ks.tooLarge = (text) => {
      const max = w.ksmd_web_source_limit();
      if (text.length <= max && enc.encode(text).length <= max) return false;
      ks.say(`Nothing was pasted: the text is larger than the ${max / 1048576} MiB a document can hold.`);
      return true;
    };

    function stop(why) {
      ks.stopped = true;
      root.contentEditable = "false";
      ks.say(`The editor stopped: ${why}. Copy what you need, then open the document again.`);
    }

    // Says why an edit was refused in Read-only.
    ks.sayReadOnly = () => ks.say("The page is read-only. View, Read-only turns editing on again.");

    // Runs one action and shows its result; returns the result, or null when the page stopped.
    ks.act = (name, ...args) => run(name, false, args);

    // Shows the document again for work that ended later: a document's own function answering,
    // an include or image fetched again. **It leaves alone what the person is doing.** The caret
    // goes back into the document only where the focus is there: put back while the person typed
    // in the find bar, Insert Function or Save As, it took the focus, and the next keys went into
    // the text. A gap the caret stands in is drawn again all the same, so the blocks below it
    // stay where they stood. The status bar keeps its words, unless the showing fails. During an
    // input method's composition it waits until the composition ends: moving the box being
    // composed in ends the composition, and what was composed went in twice.
    let composing = false;
    let waiting = null;
    ks.redraw = (name) => {
      if (composing) {
        waiting = waiting === "ksmd_web_render" ? waiting : name;
        return null;
      }
      return run(name, true, []);
    };
    document.addEventListener("compositionstart", () => {
      composing = true;
    }, true);
    // It listens as the composition's own commit does, after it, so the commit's turn comes first
    // (`flush` in `input.js`).
    document.addEventListener("compositionend", () => {
      composing = false;
      if (!waiting) return;
      const name = waiting;
      waiting = null;
      setTimeout(() => {
        ks.flush();
        ks.redraw(name);
      }, 0);
    });
    // A caret not put back is put back once the text has the focus again, as the find bar's Esc
    // gives it, unless the person already put one there.
    // Caution: **Only the text's own focus puts it back.** A focus inside the document, on a
    // drawing's shapes or a cell's box, lost it to the caret, and drawing on an image hung.
    let unplaced = false;
    root.addEventListener("focus", () => {
      if (!unplaced) return;
      unplaced = false;
      const s = window.getSelection();
      if (s.rangeCount > 0 && root.contains(s.focusNode)) return;
      if (ks.sel && !ks.inTable()) ks.view.showSelection(ks.sel);
    });

    function run(name, quiet, args) {
      if (ks.stopped) return null;
      // Read-only takes every action that changes the document; showing it again is no change. Nor
      // are the paths that follow a copy saved in another folder: the file holds them already.
      if (ks.readOnly && !["ksmd_web_render", "ksmd_web_render_files", "ksmd_web_selection",
        "ksmd_web_move_paths"].includes(name)) {
        ks.sayReadOnly();
        return null;
      }
      const here = document.activeElement;
      const inDocument = !here || here === document.body || root.contains(here);
      let r;
      try {
        r = JSON.parse(ks.out(w[name](...args)));
      } catch (e) {
        if (!(e instanceof GaveUp)) throw e;
        stop(e.message);
        return null;
      }
      ks.here = r.here;
      ks.view.apply(r);
      for (const f of ks.rendered) f();
      // A table that went takes the place with it, and the person works in the text again.
      if (ks.where === "cell" && !ks.inTable()) ks.setPlace("text");
      unplaced = quiet && !inDocument;
      // **A change to the chosen picture keeps it chosen**, so its next command acts on it too. Its
      // caption, say, follows its width. Any other action gives the focus to the text.
      const p = ks.picture && ks.picture.chosen();
      const stays = p && r.changed === 1 && r.blocks.length === 1 && r.from === p.block;
      ks.view.showSelection(r.sel, !unplaced && !stays);
      if (stays && !unplaced) p.fig.focus({ preventScroll: true });
      const moved = !!ks.sel && String([ks.sel.a, ks.sel.f]) !== String([r.sel.a, r.sel.f]);
      ks.sel = r.sel;
      if (!quiet || !r.ok) ks.say(r.ok ? "" : r.why);
      // The menu and the quick access bar can each hold Undo and Redo.
      ks.canUndo = r.undo === 1;
      ks.canRedo = r.redo === 1;
      for (const el of document.querySelectorAll('[data-cmd="undo"]')) el.disabled = !ks.canUndo;
      if (r.changed === 1) ks.changedBy();
      ks.showRedo();
      if (r.changed === 1) {
        for (const f of ks.changed) f();
        if (api.onchange) api.onchange();
      }
      if (moved && !quiet) ks.showCaret();
      return r;
    }
    // **The page follows the caret a person's action moved, or a command acted at**, as where typing
    // passes the window's foot, or goes on after the wheel took the caret out of sight.
    ks.showCaret = () => {
      if (document.activeElement === root && !pressing) ks.view.caretIntoSight();
    };
    // Scrolls to a cell the same way: one that is chosen, typed in or found.
    ks.showCell = (el) => {
      if (!pressing) el.scrollIntoView({ block: "nearest", inline: "nearest" });
    };

    // Moves the editor's selection, and keeps it in `ks.sel` too. A press or an arrow key runs no
    // action, so `ks.sel` stood where the last action left it. Esc in a menu, a bar or a panel then
    // put the caret there, and what was typed next went into another paragraph.
    ks.select = (a, f) => {
      w.ksmd_web_select(a[0], a[1], a[2], a[3], f[0], f[1], f[2], f[3]);
      ks.sel = { ...ks.sel, a, f };
    };
    // Tells the editor where the page's selection stands.
    ks.sync = () => {
      const s = window.getSelection();
      if (s.rangeCount === 0) return;
      const a = ks.view.spotAt(s.anchorNode, s.anchorOffset);
      const f = ks.view.spotAt(s.focusNode, s.focusOffset);
      if (a && f) ks.select(a, f);
    };
    // The same for what goes into the text. With a picture chosen, that is the gap below it: the
    // editor's caret still stands where the person wrote last, out of sight.
    ks.syncText = () => {
      const p = ks.picture.chosen();
      if (p) ks.place([ks.SPOT.BLOCK_GAP, p.block + 1, 0, 0]);
      else ks.sync();
    };
    // Puts the caret on a spot, such as a gap, or the selection from one spot to another, in the
    // text, and shows it there. It leaves a table.
    ks.place = (a, f = a) => {
      ks.setPlace("text");
      ks.select(a, f);
      return ks.act("ksmd_web_selection");
    };
    // What stands at the page's selection now: its kind of block, alignment and marks, which the
    // quick access bar shows. It tells the editor where the selection is, and changes nothing.
    ks.hereNow = () => {
      if (ks.stopped) return ks.here;
      ks.sync();
      ks.here = JSON.parse(ks.out(w.ksmd_web_here()));
      return ks.here;
    };
    ks.cellText = (block, row, column) => ks.out(w.ksmd_web_cell_text(block, row, column));
    // A number the page worked out, such as a sum, written as a cell shows it.
    ks.showNumber = (n) => ks.out(w.ksmd_web_show_number(n));
    // Two finite numbers compared as a formula compares them: 0 where the 15 digits they show
    // agree, so 0.1 + 0.2 equals 0.3; else -1 where the first is less, and 1. A colour rule and a
    // filter compare numbers through this alone, so the page and the calculator agree. A value that
    // is no number, as a rule's value `abc`, gives NaN, which neither meets `< 0`, `> 0` nor `=== 0`.
    ks.compareNumbers = (a, b) => (Number.isFinite(a) && Number.isFinite(b) ? w.ksmd_web_compare_numbers(a, b) :
      a < b ? -1 : a > b ? 1 : a === b ? 0 : NaN);
    // Two cells' values, `[kind, value, …]`, in the order Sort puts them: below 0 where the first
    // comes first, 0 where they sort as one. A filter's list orders its values through this alone.
    ks.compareValues = (a, b) => {
      const text = (v) => enc.encode(v[0] === ks.CELL.NUMBER || v.length < 2 ? "" : String(v[1]));
      const number = (v) => (v[0] === ks.CELL.NUMBER ? v[1] : 0);
      const left = text(a);
      const right = text(b);
      ks.putBytes(left, right);
      if (ks.stopped) return 0;
      return w.ksmd_web_compare_values(a[0], number(a), left.length, b[0], number(b), right.length);
    };
    // Today's date as 2026-10-23, or the time now as 14:05: what Ctrl+; and Ctrl+: type, as in
    // Excel. The form is ISO 8601's, which reads the same in every country and sorts as text.
    ks.now = (time) => {
      const d = new Date();
      const two = (n) => String(n).padStart(2, "0");
      return time ? `${two(d.getHours())}:${two(d.getMinutes())}` :
        `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
    };

    // Where the person worked last: "text" or "cell". A look, a paste and the fill and size tools
    // follow it.
    ks.where = "text";
    ks.placeHooks = [];
    ks.setPlace = (where) => {
      if (ks.where === where) return;
      ks.where = where;
      for (const f of ks.placeHooks) f();
    };
    // Whether the person works in a table: a cell or a range chosen there, or a cell open. The
    // page then draws no caret in the text, so no gap stands beside the table to move it.
    ks.inTable = () => {
      const el = ks.where === "cell" && ks.cell && ks.view.blocks()[ks.cell.block];
      return !!el && el.classList.contains("table");
    };
    // Leaves the table for the text: the caret shows again at the model's selection.
    // Caution: **Focus the document without a scroll.** A focused document jumps to its top.
    ks.leaveTable = () => {
      ks.setPlace("text");
      ks.root.focus({ preventScroll: true });
      if (ks.sel) ks.view.showSelection(ks.sel);
    };
    // Gives the focus back to `from`, where it was before a panel, a menu or a bar took it, as a
    // dialog does. Where `from` is gone or stands in the document, the place the person works in
    // takes it: an open cell, the chosen cell, a chosen picture, or else the text at its caret. So
    // a right-click, which chooses another cell before its menu takes the focus, leaves that cell.
    // Caution: **Give a text box its caret back too.** A press in a dialog takes the page's caret,
    // and a box with the focus alone takes no key.
    ks.focusBack = (from) => {
      const open = ks.table.editing();
      const picture = !ks.inTable() && ks.picture.chosen();
      let to = from && from.isConnected && from !== document.body && !root.contains(from) ? from : null;
      if (!to && open) to = open.input;
      if (!to && picture) to = picture.fig.contains(from) ? from : picture.fig;
      if (to) {
        to.focus({ preventScroll: true });
        const at = to.selectionStart;
        if (typeof at === "number") to.setSelectionRange(at, to.selectionEnd, to.selectionDirection);
      } else if (ks.inTable()) {
        ks.range.focus(true);
      } else {
        root.focus({ preventScroll: true });
        if (ks.sel) ks.view.showSelection(ks.sel);
      }
    };
    // **What is typed has a place, whatever was pressed before it.** A press on a part that takes no
    // keys leaves the focus on the page's body, where a key goes nowhere. So does a menu, a panel or
    // a button that goes with the focus in it. Once the mouse's button is up, the place the person
    // works in takes the focus. Not after a finger's press, which would open the keyboard on the
    // screen, nor under a dialog, nor while text outside the document is chosen, as to copy it.
    let held = false;
    // **A press on the document scrolls nothing, whatever it does**, so the pointer stays over what
    // was pressed: from the press until its click is answered (`showCaret`).
    let pressing = false;
    const regain = () => setTimeout(() => {
      const a = document.activeElement;
      const s = window.getSelection();
      if (held || (a && a !== document.body) || document.querySelector("dialog[open]") ||
        (!s.isCollapsed && !root.contains(s.anchorNode))) return;
      if (ks.inTable() || root.isContentEditable) ks.focusBack(null);
    }, 0);
    // **A menu ends the press that opened it**: on Linux and a Mac the browser's own menu takes the
    // button's release, so no `pointerup` comes.
    for (const type of ["pointerdown", "pointerup", "pointercancel", "contextmenu"]) {
      document.addEventListener(type, (e) => {
        held = e.pointerType === "touch" || (e.buttons !== 0 && type !== "contextmenu");
        if (type === "pointerdown") pressing = root.contains(e.target);
        else setTimeout(() => { pressing = false; }, 0);
        regain();
      }, true);
    }
    document.addEventListener("focusout", regain);
    // **A press on a button of the page's bars leaves the focus and the selection where they are**,
    // so what is typed next goes on there. Only a key gives such a button the focus.
    document.addEventListener("mousedown", (e) => {
      const el = e.target.closest && e.target.closest("button, a");
      if (el && el.closest(".menubar, .quick, .find, .contents, .status-bar")) e.preventDefault();
    });
    // A button of the page's own: its name, its class, its tooltip and what a press does. Each
    // part left out, as null or "", is not set.
    ks.button = (label, cls, title, onClick) => {
      const b = document.createElement("button");
      b.type = "button";
      if (label) b.textContent = label;
      if (cls) b.className = cls;
      if (title) b.title = title;
      if (onClick) b.addEventListener("click", onClick);
      return b;
    };
    // Asks for words, `now` offered, and gives the answer to `act`, or returns null where the person
    // gives up. **While `act` is refused it asks again**, with the reason above the question and the
    // words as they were typed, so nobody types them twice.
    ks.ask = (question, now, act) => {
      for (let typed = now, why = ""; ;) {
        typed = window.prompt(why + question, typed);
        const r = typed === null ? null : act(typed);
        if (!r || r.ok) return r;
        why = `${r.why}\n\n`;
      }
    };
    // An element of the page's own: its tag, its class and its text. A class left out, as null or
    // "", is not set, and neither is a text left out.
    ks.el = (tag, cls, text) => {
      const el = document.createElement(tag);
      if (cls) el.className = cls;
      if (text !== undefined) el.textContent = text;
      return el;
    };
    // An SVG element: its tag, its attributes, and its text, which is not set when left out.
    ks.svg = (tag, attrs, text) => {
      const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
      if (text !== undefined) el.textContent = text;
      return el;
    };
    // The header's height: the room the body keeps above the document, under which a table's
    // frozen heading and a heading scrolled to stand. Measured at once, so the first lines never
    // stand under the header, and again whenever it grows or shrinks.
    // Caution: **Measure as soon as the header's content changes, not only at the next frame.** A
    // bar shown in it (a notice, the question about a document's own functions) grew it at once,
    // while ResizeObserver answers at the next frame. A press in between landed on the header.
    const top = document.querySelector(".top");
    if (top) {
      let shown = "";
      const measure = () => {
        const height = `${top.offsetHeight}px`;
        if (height === shown) return;
        shown = height;
        document.documentElement.style.setProperty("--top-height", height);
      };
      measure();
      if (window.ResizeObserver) new ResizeObserver(measure).observe(top);
      new MutationObserver(measure).observe(top, { subtree: true, childList: true, characterData: true,
        attributes: true, attributeFilter: ["hidden", "class"] });
    }
    ksmdHandlers(ks);
    ksmdPanels(ks);
    ksmdPopup(ks);
    ksmdView(ks);
    ksmdTable(ks);
    ksmdSizes(ks);
    ksmdOutline(ks);
    ksmdChoices(ks);
    ksmdRules(ks);
    ksmdChart(ks);
    ksmdDrawings(ks);
    ksmdImages(ks);
    ksmdDiagram(ks);
    ksmdPicture(ks);
    ksmdSettings(ks);
    ksmdMerge(ks);
    ksmdNotes(ks);
    ksmdStatus(ks);
    ksmdBar(ks);
    ksmdFigures(ks);
    ksmdZoom(ks);
    ksmdPages(ks);
    ksmdAutosum(ks);
    ksmdRange(ks);
    ksmdCut(ks);
    ksmdPaste(ks);
    ksmdPoint(ks);
    ksmdRefs(ks);
    ksmdSuggest(ks);
    ksmdCatalog(ks);
    ksmdFilter(ks);
    ksmdInput(ks);
    // The menus and the quick access bar stand before the commands set their ticks.
    ksmdMenus(ks);
    ksmdQuick(ks);
    ksmdCommands(ks);
    ksmdTouch(ks);
    ksmdFind(ks);
    ksmdContents(ks);
    ks.checkHandlers();
    ks.quick.sync();
    try {
      if (localStorage.getItem("ksmd.readonly") === "1") ks.setReadOnly(true);
    } catch (_) { /* a browser that keeps nothing opens for editing */ }

    // The place the person works in, as a function that goes back there once a file read again is
    // shown: the cells chosen, the picture chosen or the caret. **It follows its block's element**,
    // which a block the other program left alone keeps (`apply` in `view.js`). Among changed blocks
    // it counts on from the last one kept above, and in a shorter text it stands at the end.
    function placeHeld() {
      const table = ks.inTable();
      if (!table) ks.sync();
      const [was, again, block] = [ks.view.blocks(), table && ks.range.hold(), table && ks.cell.block];
      const [picture, sel] = [!table && ks.picture.chosen(), ks.sel];
      const now = (b) => {
        let k = b;
        while (k >= 0 && !(was[k] && was[k].isConnected)) k -= 1;
        return k < 0 ? b : ks.view.blocks().indexOf(was[k]) + b - k;
      };
      const spot = ([place, b, item, bytes]) => {
        const all = ks.view.blocks();
        const el = all[Math.min(now(b), all.length - 1)];
        const units = !el ? [] : el.classList.contains("u") ? [el] : Array.from(el.querySelectorAll(":scope > .u"));
        // The editor moves a gap that is no more to the nearest one (`select` in `ksmd/edit/editor.kspl`).
        if (place === ks.SPOT.ITEM_GAP) return [place, Math.min(now(b), all.length), item, 0];
        if (place !== ks.SPOT.TEXT || units.length === 0) return [ks.SPOT.BLOCK_GAP, Math.min(now(b), all.length), 0, 0];
        const at = ks.view.pointIn(units[Math.min(item, units.length - 1)], bytes);
        return ks.view.spotAt(at.node, at.offset);
      };
      return () => {
        const a = document.activeElement;
        const here = !a || a === document.body || root.contains(a);
        const to = table && now(block);
        if (table && (ks.view.blocks()[to] || root).classList.contains("table")) {
          again(to);
          if (here) ks.range.focus(true);
        } else if (picture && picture.fig.isConnected) {
          if (here) picture.fig.focus({ preventScroll: true });
        } else if (!table && sel) {
          ks.select(spot(sel.a), spot(sel.f));
          run("ksmd_web_selection", true, []);
        }
      };
    }

    const api = {
      // Opens a document's source, as text or as bytes; on refusal the open document stays, and
      // `line` and `column` name the place. `late` marks an open no one asked for at that moment,
      // such as the file changed on disk: it leaves the focus where it is, as `ks.redraw` does.
      load(source, late = false) {
        // Text in a cell still open that the editor refuses would be lost, so nothing opens then.
        if (!ks.table.take()) {
          const why = "the text in the open cell cannot go in. Change it, or press Esc to drop it";
          ks.say(`This document cannot be opened: ${why}.`);
          return { ok: false, why };
        }
        let opened;
        // The date it opens on is what `today()` gives until the next document opens.
        const d = new Date();
        const len = typeof source === "string" ? ks.put(source) : ks.putBytes(source);
        if (ks.stopped) return { ok: false, why: "The editor's memory ran out." };
        try {
          opened = w.ksmd_web_load(len, d.getFullYear(), d.getMonth() + 1, d.getDate());
        } catch (e) {
          if (!(e instanceof GaveUp)) throw e;
          w.ksmd_web_recover();
          return { ok: false, why: "This document is too large for the editor's memory." };
        }
        const said = JSON.parse(ks.out(w.ksmd_web_out_len()));
        if (opened !== 1) {
          // A refusal for want of memory names no place.
          const at = said.line ? `line ${said.line}, column ${said.column}: ` : "";
          ks.say(`This document cannot be opened: ${at}${said.why}`);
          return said;
        }
        // **A file read again keeps the blocks it did not change** (`apply` in `view.js`), so a
        // document a program rewrites each second does not flicker or lose its scroll, nor the
        // place the person works in.
        const back = late && placeHeld();
        if (!late) ks.root.textContent = "";
        ks.table.chooseCell(null);
        ks.cut.drop();
        ks.filter.forget(late);
        ks.setPlace("text");
        // Showing a large document can use up the memory too; the page then says it stopped.
        if (!run("ksmd_web_render", late, [])) {
          return { ok: false, why: "The editor's memory ran out while it showed this document." };
        }
        if (back) back();
        ks.say("");
        return said;
      },
      // The canonical source of the open document, as a save writes it. Text in a cell still open
      // that the editor refuses stays there, and is not in it.
      source() {
        ks.flush();
        ks.table.take();
        return ks.out(w.ksmd_web_source());
      },
      // The most bytes one source can hold: an open reads no more, and a save writes no more.
      sourceLimit() {
        return w.ksmd_web_source_limit();
      },
      // The model's selection: { a, f, g } as spots and the gap's kind.
      selection() {
        return ks.sel;
      },
      // Set by a host to learn that the document changed.
      onchange: null,
    };
    api.load("%ksmd 2\n");
    // Each call that hands a file to the editor can run out of memory as an action can.
    ks.call = (name, ...args) => {
      if (ks.stopped) return 0;
      try {
        return w[name](...args);
      } catch (e) {
        if (!(e instanceof GaveUp)) throw e;
        stop(e.message);
        return 0;
      }
    };
    ksmdFiles(ks, api);
    ksmdFunctions(ks);
    return api;
  });
}
