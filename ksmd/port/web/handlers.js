// ksmd page: the commands' handlers. `ks.handle` registers a command's handler by name, and
// `ks.command` runs it: it takes the open cell first, and keeps what Repeat does again. The
// handlers of the commands on text and on the page as a whole stand here too.
"use strict";

// The commands' handlers, by name. The file that does a command's work registers it (`ks.handle`),
// with what the command needs: a chosen cell of a table (`table`), the caret in the text and not in
// a cell (`text`), a chosen picture (`picture`: an image, a chart, a diagram or an included file;
// `picture.js`), whether Repeat does it again
// (`repeat`), whether Read-only leaves it (`looks`), when else it can act (`when`, given the chosen
// cell), what it does in an open cell instead of taking it (`open`, given the cell's box), and
// whether it runs as the browser's own, before an open cell is taken (`direct`). So a command's
// work stands in one file, `commands.js` says what it is called, and this file only looks it up.
function ksmdHandlers(ks) {
  const handlers = new Map();
  ks.handle = (names, run, how = {}) => {
    for (const name of [].concat(names)) {
      if (handlers.has(name)) throw new Error(`The command ${name} has two handlers.`);
      handlers.set(name, { run, table: !!how.table, picture: !!how.picture, repeat: !!how.repeat,
        looks: !!how.looks, text: !!how.text,
        when: how.when || null, open: how.open || null, direct: !!how.direct });
    }
  };
  ks.handler = (name) => handlers.get(name) || null;
  // Every command `commands.js` names has a handler, and every handler a command. A page that would
  // show an item doing nothing does not start, so the browser's checks stop on it at once.
  ks.checkHandlers = () => {
    const missing = COMMANDS.map(([name]) => name).filter((name) => !handlers.has(name));
    const extra = [...handlers.keys()].filter((name) => !COMMAND.has(name));
    if (missing.length > 0 || extra.length > 0) {
      throw new Error(`Commands without a handler: ${missing.join(", ") || "none"}. ` +
        `Handlers without a command: ${extra.join(", ") || "none"}.`);
    }
  };
}

// The menus' and the keyboard's commands, by name, and the handlers of the commands on text and
// on the page as a whole. A table's commands are handled by the files that do their work.
function ksmdCommands(ks) {
  const kinds = { p: [0, 0, 0], c: [2, 0, 0], bullets: [3, 0, 0], numbers: [3, 0, 1], checks: [3, 0, 2],
    quote: [4, 0, 0] };
  for (let n = 1; n <= 6; n++) kinds[`h${n}`] = [1, n, 0];
  const marks = { emphasis: 0, strong: 1, code: 2 };
  // The commands that set a chosen cell's font: the look's part, and the class it draws
  // (`FONT_CLASSES` in `table.js`).
  const CELL_FONT = { strong: ["bold", "font-b"], emphasis: ["italic", "font-i"],
    underline: ["underline", "font-u"], strike: ["strike", "font-s"] };
  const aligns = { "align-left": "left", "align-center": "center", "align-right": "right",
    "align-across": "across" };

  // Repeat, as Office's: with nothing to redo, Redo (Ctrl+Y) and F4 do the last command again where
  // the person works now. Only a command whose handler says `repeat` is repeated: one that asks for
  // something, typing and pasting are not, and a change no command made forgets what would be.
  let repeat = null; // the last command that can be repeated, as a function, or null
  let running = 0; // how deep commands run, so a change can be told from one a command made
  let acted = false; // whether the running command changed the document
  ks.changedBy = () => {
    if (running > 0) acted = true;
    else repeat = null;
  };
  // Shows Redo, or Repeat where nothing is left to redo and a command can be repeated.
  const label = (el, text) => {
    const own = el.querySelector(".label");
    if (own) own.textContent = text;
  };
  ks.showRedo = () => {
    const repeating = !ks.canRedo && !!repeat;
    for (const el of document.querySelectorAll('[data-cmd="redo"]')) {
      el.disabled = ks.readOnly || !(ks.canRedo || repeat);
      label(el, repeating ? "Repeat" : "Redo");
      if (el.closest(".quick")) {
        el.title = repeating ? "Repeat (Ctrl+Y, F4)" : "Redo (Ctrl+Y)";
        el.setAttribute("aria-label", repeating ? "Repeat" : "Redo");
      }
    }
  };
  const runs = (name, f) => {
    running += 1;
    if (running === 1) acted = false;
    try {
      return f();
    } finally {
      running -= 1;
      if (running === 0) {
        const h = ks.handler(name);
        if (acted && !(h && h.table)) ks.showCaret();
        if (h && h.repeat) repeat = () => ks.command(name);
        else if (acted && name !== "undo" && name !== "redo") repeat = null;
        ks.showRedo();
      }
    }
  };
  ks.repeat = () => (ks.canRedo || !repeat ? null : repeat());
  document.addEventListener("keydown", (e) => {
    if (e.key !== "F4" || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    e.preventDefault();
    // In a cell open on a formula, F4 turns the `$` of the reference at the caret instead, as
    // Excel's does (`point.js`).
    if (!ks.point.turn(e.target)) ks.repeat();
  }, true);

  // Caution: **Read-only runs only a command that looks, as the menu offers no other.** A key still
  // reaches the rest, and Note... asked for words that the edit then refused.
  ks.command = (name) => {
    const h = ks.handler(name);
    if (!h) return null;
    if (ks.readOnly && !h.looks) {
      ks.sayReadOnly();
      return null;
    }
    if (name === "redo" && !ks.canRedo) return ks.repeat();
    if (h.direct) return h.run(name);
    return runs(name, () => command(name, h));
  };

  // Paste reads the clipboard through the browser, as Excel for the web does. It hands what it read
  // to the place the focus stands as a paste event, so it acts as Ctrl+V does there. A browser can refuse to read, or lack the means: a cut waiting in the page then
  // still moves, and anything else asks for Ctrl+V. With `values`, it acts as Ctrl+Shift+V does.
  async function paste(values) {
    const a = document.activeElement;
    const at = a && (ks.root.contains(a) || a.matches("input, textarea")) ? a : ks.root;
    const data = new DataTransfer();
    try {
      if (navigator.clipboard.read) {
        for (const item of await navigator.clipboard.read()) {
          for (const type of ["text/plain", "text/html"]) {
            if (item.types.includes(type)) data.setData(type, await (await item.getType(type)).text());
          }
          // A picture, such as one of the screen, is a file in the event, as with Ctrl+V.
          for (const type of item.types.filter((t) => t.startsWith("image/"))) {
            data.items.add(new File([await item.getType(type)], "image", { type }));
          }
        }
      } else {
        data.setData("text/plain", await navigator.clipboard.readText());
      }
    } catch (_) {
      if (!ks.cut.text()) {
        ks.say(values ? "Press Ctrl+Shift+V to paste values." : "Press Ctrl+V to paste.");
        return;
      }
      data.setData("text/plain", ks.cut.text());
    }
    ks.pasting.restore(data);
    const e = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
    const send = () => at.dispatchEvent(e);
    // An input takes the text where no handler took the paste, as the browser's own paste puts it.
    if ((values ? ks.pasting.asValues(send) : send()) && at.matches("input, textarea")) {
      document.execCommand("insertText", false, data.getData("text/plain"));
    }
  }

  // A command first takes the open cell. Text there that the editor refuses stays, and the
  // command does nothing, so a menu never drops what was typed. A table's command acts on the
  // chosen cell, and says so where none is chosen.
  const command = (name, h) => {
    ks.flush();
    const open = h.open && ks.table.editing();
    if (open) return h.open(name, open.input);
    if (!ks.table.take()) return null;
    if (h.picture) {
      const p = ks.picture.chosen();
      if (!p) {
        ks.say("Choose a picture first: press on it.");
        return null;
      }
      return h.run(name, p);
    }
    const c = chosen();
    if (h.text && c) {
      ks.say("A table cell has no kind of block. Press in the text first.");
      return null;
    }
    if (!h.table) return h.run(name);
    if (!c) {
      ks.say("Choose a cell of the table first.");
      return null;
    }
    return h.run(name, c);
  };

  // The commands on the page as a whole. Cut and Copy run the browser's own, so they act as Ctrl+X
  // and Ctrl+C do where the focus stands: an open cell stays open, and its selected text is what
  // goes.
  ks.handle("cut", (name) => {
    document.execCommand(name);
    return null;
  }, { direct: true });
  ks.handle("copy", (name) => {
    document.execCommand(name);
    return null;
  }, { direct: true, looks: true });
  ks.handle("paste", () => {
    paste(false);
    return null;
  }, { direct: true });
  // Paste values puts copied cells' values alone, as Ctrl+Shift+V does (`paste.js`).
  ks.handle("paste-values", () => {
    paste(true);
    return null;
  }, { direct: true });
  ks.handle("undo", () => (ks.table.unclose() ? null : ks.act("ksmd_web_undo")));
  ks.handle("redo", () => ks.act("ksmd_web_redo"));
  ks.handle(["file-open", "file-save", "file-save-as"],
    (name) => (ks.fileCommand ? ks.fileCommand(name) : null), { looks: true });
  ks.handle("print", () => window.print(), { looks: true });

  // Puts text on the clipboard as plain text, through the browser's own copy, which a press on a
  // menu item may start without asking. Returns false, after saying so, where the browser refuses.
  // The copy event takes the text before the cells' own copy could (`range.js`).
  ks.copyText = (text) => {
    const put = (e) => {
      e.clipboardData.setData("text/plain", text);
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    document.addEventListener("copy", put, true);
    try {
      if (document.execCommand("copy")) return true;
      ks.say("The browser did not let the page copy.");
      return false;
    } finally {
      document.removeEventListener("copy", put, true);
    }
  };
  // Copy as Markdown puts the whole document on the clipboard as Markdown, written by the editor
  // (`ksmd/syntax/markdown.kspl`), and says what Markdown could not carry.
  ks.handle("copy-markdown", () => {
    const len = ks.call("ksmd_web_markdown");
    if (ks.stopped) return null;
    const got = JSON.parse(ks.out(len));
    if (!ks.copyText(got.text)) return null;
    const count = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
    const left = [[got.charts, "chart"], [got.diagrams, "diagram"], [got.includes, "included file"]]
      .filter(([n]) => n > 0).map(([n, one]) => count(n, one));
    if (got.drawn > 0) left.push(`the shapes drawn on ${count(got.drawn, "image")}`);
    ks.say(`Copied the document as Markdown.${left.length > 0 ? ` Not copied: ${left.join(", ")}.` : ""}`);
    return null;
  }, { looks: true });
  ks.handle("read-only", () => ks.setReadOnly(!ks.readOnly), { looks: true });
  ks.handle(["width-full", "width-reading"], (name) => ks.setWidth(name === "width-reading"),
    { looks: true });
  ks.handle("one-line", () => ks.setOneLine(!document.body.classList.contains("one-line")),
    { looks: true });

  // The looks: a size, an alignment and Clear format.
  ks.handle(COMMANDS.map(([name]) => name).filter((name) => name.startsWith("size-")),
    (name) => ks.applyLook("size", name === "size-default" ? "" : name.slice(5)));
  // Pressing an alignment that is on takes it off, as in Excel and Word: the text then stands
  // where the page sets it.
  ks.handle(Object.keys(aligns),
    (name) => ks.applyLook("align", alignNow() === aligns[name] ? "" : aligns[name]), { repeat: true });
  ks.handle("look-clear", () => ks.applyLook("all", ""), { repeat: true });
  // Wrap text, as Excel's: pressed on a cell that wraps, it stops the chosen cells wrapping.
  ks.handle("wrap-text", () => ks.applyLook("wrap", wrapNow() ? "" : "on"), { repeat: true });

  // The commands on text, which act at the model's selection, so the page's own is read first.
  const synced = (f) => (name) => {
    ks.syncText();
    return f(name);
  };
  // A list or a quote pressed where it stands already turns back into paragraphs, as in Word.
  ks.handle(Object.keys(kinds), synced((name) => ks.act("ksmd_web_kind",
    ...(isOn(name, ks.hereNow()) ? kinds.p : kinds[name]))), { repeat: true, text: true });
  // On chosen cells, Strong and Emphasis make the whole cell bold or italic, as Excel's do; in
  // text they mark the selection. Underline and Strikethrough are a cell's alone, since a mark in
  // the text has no way to write them. Each pressed on a cell that has it takes it away.
  ks.handle([...new Set([...Object.keys(marks), ...Object.keys(CELL_FONT)])], (name) => {
    if (name in CELL_FONT && ks.where === "cell" && chosen()) {
      const [part, cls] = CELL_FONT[name];
      return ks.applyLook(part, cellHas(cls) ? "" : "on");
    }
    if (!(name in marks)) {
      ks.say("Underline and Strikethrough apply to table cells. Choose cells first.");
      return null;
    }
    ks.sync();
    return ks.act("ksmd_web_mark", marks[name], 0);
  }, { repeat: true });
  ks.handle(["indent", "outdent"], synced((name) => ks.act("ksmd_web_indent", name === "indent" ? 1 : 0)),
    { repeat: true, text: true });
  ks.handle("divider", synced(() => ks.act("ksmd_web_divider")), { repeat: true });
  // Today's date or the time goes where the person works: into the chosen cell, opened with it so
  // Enter keeps it, or at the caret in an open cell or in the text.
  ks.handle(["date", "time"], synced((name) => {
    const now = ks.now(name === "time");
    if (!ks.inTable()) return ks.act("ksmd_web_type", ks.put(now), 0);
    const c = ks.range.collapse();
    ks.table.openWith(c.block, c.row, c.column, now, now.length, now.length);
    return null;
  }), { repeat: true, open: (name, box) => {
    box.focus({ preventScroll: true });
    box.setRangeText(ks.now(name === "time"), box.selectionStart, box.selectionEnd, "end");
    box.dispatchEvent(new Event("input", { bubbles: true }));
    return null;
  } });
  // Insert ▸ Image… chooses a file, which then goes in as a pasted image does (`addImage` in
  // `file.js`): written in the document's data folder, its clause at the caret.
  ks.handle("image", synced(() => {
    if (!ks.imagesHere()) return null;
    const pick = document.createElement("input");
    pick.type = "file";
    pick.accept = "image/png,image/jpeg";
    pick.addEventListener("change", () => {
      if (!pick.files || !pick.files[0]) return;
      ks.sync();
      ks.addImage(pick.files[0]);
    });
    pick.click();
    return null;
  }));
  // Insert ▸ Functions… and Insert ▸ Include… choose a file in the workspace, or start one
  // (`addClause` in `file.js`), and put its clause at the caret.
  ks.handle(["functions", "include"], synced((name) => {
    if (!ks.addClause) {
      ks.say(name === "functions" ?
        "Functions go in only where the local server opened the document, to build them." :
        "An include goes in only where the local server opened the document, to read its file.");
      return null;
    }
    ks.addClause(name);
    return null;
  }));
  // Asks where a link goes, and writes a space or a parenthesis in the answer as a file holds it:
  // a heading's text and many a web address have them.
  ks.askLink = (question, now, act) => ks.ask(question, now, (to) => act(to.trim().replace(/[ ()]/g,
    (c) => ({ " ": "%20", "(": "%28", ")": "%29" })[c])));
  ks.handle("link", synced(() => {
    // A chosen cell takes the link on its text.
    const c = chosen();
    if (c && c.row >= 0) return ks.table.askLink(c);
    if (ks.picture.chosen() || String(ks.sel.a) === String(ks.sel.f)) {
      ks.say("Select the words to link first.");
      return null;
    }
    return ks.askLink("Link to an https:, http: or mailto: address, or a #place", "https://",
      (to) => ks.act("ksmd_web_mark", 3, ks.put(to)));
  }));
  ks.handle("table", synced(() => {
    const r = ks.act("ksmd_web_insert_table", 3, 2);
    if (r && r.ok) ks.table.editFirst(r.from + (r.blocks[0] && r.blocks[0].k === ks.BLOCK.TABLE ? 0 : 1));
    return r;
  }));

  // Whether a kind that turns off when pressed again stands at the selection.
  const isOn = (name, h) => !!h && ((h.k === "list" && ((name === "bullets" && h.o === 0 && h.c === 0) ||
    (name === "numbers" && h.o === 1) || (name === "checks" && h.c > 0))) || (name === "quote" && h.k === "quote"));

  // The alignment where the person works: the chosen cell's, or the selected text's first paragraph.
  const alignNow = () => {
    if (ks.where === "cell") {
      const c = chosen();
      const el = c && ks.view.blocks()[c.block].querySelector(`[data-r="${c.row}"][data-c="${c.column}"]`);
      if (!el) return "";
      return el.classList.contains("across") ? "across" : el.style.textAlign;
    }
    const h = ks.hereNow();
    return h ? h.a : "";
  };

  // Whether the chosen cell is drawn with the class: `wrap` where its text wraps, or a font's.
  const cellHas = (cls) => {
    const c = ks.where === "cell" && chosen();
    const el = c && ks.view.blocks()[c.block].querySelector(`[data-r="${c.row}"][data-c="${c.column}"]`);
    return !!el && el.classList.contains(cls);
  };
  const wrapNow = () => cellHas("wrap");

  // What is on where the person works, for each command in `STATED` (`commands.js`): the chosen
  // cell's look and its column's, or the look of the text at the caret. Read from the page as
  // drawn, so asking costs no call into the editor.
  ks.stateNow = () => {
    const on = {};
    for (const name of Object.keys(STATED)) on[name] = false;
    // A chosen picture's tool, colour, fill and Mono (`picture.js`).
    if (ks.picture && ks.picture.chosen()) return Object.assign(on, ks.picture.state());
    const c = ks.where === "cell" ? chosen() : null;
    if (c) {
      const wrap = ks.view.blocks()[c.block];
      const el = wrap.querySelector(`[data-r="${c.row}"][data-c="${c.column}"]`);
      if (el) {
        const align = el.classList.contains("across") ? "across" : el.style.textAlign;
        for (const [name, value] of Object.entries(aligns)) on[name] = align === value;
        on["wrap-text"] = el.classList.contains("wrap");
        for (const [name, [, cls]] of Object.entries(CELL_FONT)) on[name] = el.classList.contains(cls);
        // The format in use: the cell's own, else its column's. General and the plain date are
        // one state, as calculated, so General alone is ticked for it.
        const format = (el.dataset.format || (wrap.columnFormats || [])[c.column] || "").split(":")[0];
        const formats = { "": "format-none", general: "format-none", number: "format-number",
          grouped: "format-grouped", percent: "format-percent", currency: "format-currency",
          date: "format-date-slash" };
        if (formats[format]) on[formats[format]] = true;
        for (const name of Object.keys(on).filter((n) => n.startsWith("size-"))) {
          on[name] = el.style.fontSize === (name === "size-default" ? "" : `${name.slice(5)}pt`);
        }
      }
      on["column-rows"] = wrap.rowColours === c.column;
      on["column-merge"] = (wrap.merged || []).includes(c.column);
      return on;
    }
    const h = ks.where === "cell" ? null : ks.here;
    if (!h) return on;
    for (const [name, k] of Object.entries(marks)) on[name] = h.m[k] === 1;
    for (const name of ["bullets", "numbers", "checks", "quote"]) on[name] = isOn(name, h);
    for (const [name, value] of Object.entries(aligns)) on[name] = h.a === value;
    const kind = h.k === "heading" ? `h${h.l}` : { paragraph: "p", code: "c" }[h.k];
    if (kind) on[kind] = true;
    return on;
  };

  // An open cell's edit is taken before the browser prints, also when Ctrl+P prints. The printed
  // page's header shows the time of this print (`@top-left` in `print.css`).
  window.addEventListener("beforeprint", () => {
    ks.table.take();
    const at = new Date().toLocaleString([], { dateStyle: "short", timeStyle: "short" });
    document.documentElement.style.setProperty("--print-date", `"${at}"`);
  });

  // Sets one part of a look, or clears it with an empty value: on the chosen cells where a cell
  // was worked in last, or else on the selected text: its colour, or its paragraphs' alignment.
  // A fill, a size and wrapping belong to cells alone, so in text Clear clears the alignment.
  const parts = { color: 0, fill: 1, size: 2, align: 3, all: 4, wrap: 6, bold: 7, italic: 8,
    underline: 9, strike: 10 };
  ks.applyLook = (part, value) => {
    const r = runs("look", () => look(part, value));
    if (r && r.ok) repeat = () => ks.applyLook(part, value);
    ks.showRedo();
    return r;
  };
  const look = (part, value) => {
    ks.flush();
    if (ks.where === "cell" && chosen()) {
      const r = ks.table.range();
      ks.table.take();
      const kept = ks.range.hiddenRows(r.block, r.r1, r.r2).join(",");
      return ks.act("ksmd_web_cell_look", r.block, r.r1, r.c1, r.r2, r.c2, parts[part], kept.length,
        ks.put(kept + value) - kept.length);
    }
    if (ks.picture.chosen()) {
      ks.say("A picture has no text to format. Put the caret in text, or choose cells.");
      return null;
    }
    ks.sync();
    if (part === "all") return ks.act("ksmd_web_clear_look");
    if (part === "align" && value !== "across") return ks.act("ksmd_web_align", ks.put(value));
    if (part === "color") return ks.act("ksmd_web_text_color", ks.put(value));
    ks.say("Fill colours, font sizes, wrapping and centring across columns apply to table cells. " +
      "Choose cells first.");
    return null;
  };

  // View, Read-only: the page shows the document and takes no edit, as Word's Read Mode does. The
  // blocks' buttons go, the commands that edit cannot be pressed, a cell is chosen but never
  // opened, and finding, filters and printing still work. The choice is this browser's own, as the width is.
  ks.readOnly = false;
  ks.setReadOnly = (on) => {
    if (on) ks.table.take();
    ks.readOnly = on;
    if (ks.filter) ks.filter.readOnly();
    document.body.classList.toggle("read-only", on);
    ks.root.contentEditable = on ? "false" : "true";
    for (const el of document.querySelectorAll('[data-cmd="read-only"]')) {
      el.setAttribute("aria-checked", String(on));
    }
    ks.quick.sync();
    try {
      localStorage.setItem("ksmd.readonly", on ? "1" : "0");
    } catch (_) { /* a browser that keeps nothing opens for editing next time */ }
    return null;
  };

  // The page's width: the document fills the window, or keeps lines short for reading. The choice
  // is this browser's own, so it is kept there and not in the document.
  ks.setWidth = (reading) => {
    document.body.classList.toggle("reading", reading);
    for (const el of document.querySelectorAll('[data-cmd="width-full"], [data-cmd="width-reading"]')) {
      el.setAttribute("aria-checked", String((el.dataset.cmd === "width-reading") === reading));
    }
    try {
      localStorage.setItem("ksmd.width", reading ? "reading" : "full");
    } catch (_) { /* a browser that keeps nothing shows the full width next time */ }
    return null;
  };
  try {
    ks.setWidth(localStorage.getItem("ksmd.width") === "reading");
  } catch (_) {
    ks.setWidth(false);
  }

  // One line per cell: a long text is cut at its cell's edge, so a wide table keeps short rows.
  // The choice is this browser's own, as the width is, and the document is unchanged.
  ks.setOneLine = (on) => {
    document.body.classList.toggle("one-line", on);
    for (const el of document.querySelectorAll('[data-cmd="one-line"]')) {
      el.setAttribute("aria-checked", String(on));
    }
    try {
      localStorage.setItem("ksmd.oneLine", on ? "1" : "0");
    } catch (_) { /* a browser that keeps nothing wraps the text next time */ }
    if (ks.table && ks.view) ks.table.pin();
    return null;
  };
  let oneLine = false;
  try {
    oneLine = localStorage.getItem("ksmd.oneLine") === "1";
  } catch (_) { /* a browser that keeps nothing wraps the text */ }
  ks.setOneLine(oneLine);

  // AutoCorrect, as Excel's: a typed `11/6` becomes a date, a typed web address a link, and a
  // formula missing its last `)` takes it. Each is on until a person turns it off, and the
  // choice is this browser's own, as the width is. `Ctrl`+`Z` right after takes back the change
  // alone (`set_cell` in `ksmd/edit/editor_tables.kspl`).
  const auto = { "auto-dates": true, "auto-links": true, "auto-brackets": true };
  const autoKeys = { "auto-dates": "ksmd.autoDates", "auto-links": "ksmd.autoLinks",
    "auto-brackets": "ksmd.autoBrackets" };
  ks.setAuto = (name, on) => {
    auto[name] = on;
    ks.w.ksmd_web_auto_entry(auto["auto-dates"] ? 1 : 0, auto["auto-links"] ? 1 : 0,
      auto["auto-brackets"] ? 1 : 0);
    for (const el of document.querySelectorAll(`[data-cmd="${name}"]`)) {
      el.setAttribute("aria-checked", String(on));
    }
    try {
      localStorage.setItem(autoKeys[name], on ? "1" : "0");
    } catch (_) { /* a browser that keeps nothing turns it on again next time */ }
    return null;
  };
  for (const name of Object.keys(auto)) {
    let on = true;
    try {
      on = localStorage.getItem(autoKeys[name]) !== "0";
    } catch (_) { /* a browser that keeps nothing keeps it on */ }
    ks.setAuto(name, on);
  }
  ks.handle(Object.keys(auto), (name) => ks.setAuto(name, !auto[name]), { looks: true });

  // The chosen cell while the person works in its table. `ks.cell` still holds it once the caret is
  // back in the text: Remove row there took a row that could stand out of sight.
  const chosen = () => (ks.inTable() ? ks.range.shown() : null);

  // Enables only the commands that can act now, so no item is pressed for nothing. Read-only
  // leaves those whose handler only looks: finding, the view, printing, files, filters and CSV.
  const MARKS = new Set(["strong", "emphasis", "code", "link"]);
  ks.enableTable = () => {
    const c = chosen();
    const on = ks.stateNow();
    ks.showRedo();
    for (const el of document.querySelectorAll(".menu [data-cmd], .quick [data-cmd]")) {
      const name = el.dataset.cmd;
      // A menu item is ticked, and a tool pressed in, where its look is on.
      if (name in on) el.setAttribute(el.closest(".quick") ? "aria-pressed" : "aria-checked", String(on[name]));
      if (name === "undo") {
        el.disabled = ks.readOnly || !ks.canUndo;
        continue;
      }
      if (name === "redo") continue;
      if (MARKS.has(name)) {
        // A mark belongs to text, and a code block holds literal text. On a cell, Strong and
        // Emphasis set its font and a link goes on its text; inline code has no cell form.
        el.disabled = ks.readOnly || (ks.where === "cell" ? name === "code" :
          !!(ks.here && /^(code|other)$/.test(ks.here.k)));
        continue;
      }
      if (name === "fill" || name === "underline" || name === "strike" || name.startsWith("size-")) {
        // A fill, a size, an underline and a line through belong to table cells alone.
        el.disabled = ks.readOnly || ks.where !== "cell";
        continue;
      }
      const h = ks.handler(name);
      if (h && h.picture) {
        const p = ks.picture.chosen();
        el.disabled = !p || ks.readOnly || (!!h.when && !h.when(p));
        if (name === "pic-print") {
          const text = p && p.fig.classList.contains("print-hidden") ? "Put back in print" : "Leave out of print";
          label(el, text);
          if (el.closest(".quick")) el.title = text;
        }
        continue;
      }
      if (!h || !h.table) {
        el.disabled = (ks.readOnly && !(h && h.looks)) || !!(h && h.text && c);
        continue;
      }
      el.disabled = !c || (ks.readOnly && !h.looks) || (!!h.when && !h.when(c));
      // While lines of this table are cut, Insert row above or Insert column left reads as the
      // insert of them, in the same place (`CUT_FORMS` in `commands.js`).
      if (name in CUT_FORMS) {
        const cutForm = c && ks.cut.waiting(c.block, name === "row-above");
        const [text, icon] = cutForm ? CUT_FORMS[name] : [COMMAND.get(name).label, name];
        label(el, text);
        if (el.closest(".quick")) el.title = text;
        const glyph = el.querySelector(".glyph");
        if (glyph && (glyph.dataset.icon || name) !== icon) {
          const next = ksmdIcon(icon);
          next.dataset.icon = icon;
          glyph.replaceWith(next);
        }
      }
      if (name === "table-print") {
        const text = c && ks.table.leftOut(c.block) ? "Put back in print" : "Leave out of print";
        label(el, text);
        if (el.closest(".quick")) el.title = text;
      }
    }
  };
}
