// ksmd page: help while a formula is typed in a cell, as Excel's Formula AutoComplete and its
// ScreenTip. Where a function's name can start, the letters typed open a list of the functions
// whose names fit; Ctrl+Space opens it with nothing typed too. Up and Down move in it, Tab or
// Enter writes the chosen name and its `(`, and Esc closes the list alone. While the caret stands
// inside a call, a tip shows the function's arguments, the one being typed in bold.
// What the list and the tip say comes from the functions' own doc comments: ksmd's through
// `ksmd_web_functions` in `ksmd/port/web/bridge_tables.kspl`, from `ksmd/calc/help.kspl`, and the
// document's own through `functions.js`.
// Caution: **Take a key only while the list is open, and never during an input method's
// composition.** The cell's own keys (`keys` in `cellbox.js`) must act as before whenever it is shut.
"use strict";

function ksmdSuggest(ks) {
  let builtIn = null; // ksmd's own functions, read once from the editor
  let input = null; // the cell's box the list and the tip serve
  let shown = []; // the functions the open list offers, in order; empty while it is shut
  let at = 0; // the chosen entry of the list
  let word = null; // where the name being typed stands: { from, to, prefix }
  let forced = false; // Ctrl+Space opened the list, so it stays open with no letter typed

  const list = ks.el("div", "fx-list");
  list.id = "fx-list";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "Functions");
  list.hidden = true;
  const tip = ks.el("div", "fx-tip");
  tip.id = "fx-tip";
  tip.setAttribute("role", "tooltip");
  tip.hidden = true;
  document.body.append(list, tip);
  // A press in either keeps the focus in the cell, so the edit goes on.
  for (const el of [list, tip]) el.addEventListener("mousedown", (e) => e.preventDefault());

  // Every function a formula can call, by name: ksmd's own, and the document's own marked `own`.
  function all() {
    if (!builtIn) builtIn = JSON.parse(ks.out(ks.call("ksmd_web_functions")));
    const own = ks.ownFunctions ? ks.ownFunctions() : [];
    return builtIn.concat(own).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  }
  const byName = (name) => all().find((f) => f.name === name) || null;
  // An argument as the reference writes it: `[width]` can be left out, and `xs…` takes the rest.
  const argText = (a) => (a.optional ? `[${a.name}]` : a.rest ? `${a.name}…` : a.name);
  const signature = (f) => `${f.name}(${f.args.map(argText).join(", ")})`;
  // Adds a doc comment's text to an element, each span in backquotes as code.
  function rich(el, text) {
    text.split("`").forEach((part, i) => {
      if (i % 2 === 0) {
        el.append(part);
      } else {
        const code = document.createElement("code");
        code.textContent = part;
        el.appendChild(code);
      }
    });
    return el;
  }
  // What a function gives, in a line; the document's own say so.
  const summary = (el, f) => rich(el, f.own ? `${f.summary} (this document's own)` : f.summary);

  // What the editor reads at the caret of a typed formula (`ksmd_web_formula_at`), or null where
  // the text is no formula. So the list and the tip follow the editor's own tokens.
  function readAt(text, caret) {
    if (!text.startsWith("=")) return null;
    const out = ks.out(ks.w.ksmd_web_formula_at(ks.put(text), ks.view.u8len(text.slice(0, caret))));
    return out ? JSON.parse(out) : null;
  }

  // Where a function's name can stand at the caret: { from, to, prefix }, or null. Inside quoted
  // text, or right after a number or a cell's letters, none can.
  function nameAt(text, caret) {
    const got = readAt(text, caret);
    if (!got || !got.w) return null;
    const [from, to] = got.w.map((n) => ks.view.u16At(text, n));
    return { from, to, prefix: text.slice(from, caret) };
  }

  // Whether pointing at a cell can write its reference at the caret: after `=`, an operator, `(`
  // or `,`, never inside quoted text. The editor decides, as for the names above.
  function referenceAt(text, caret) {
    const got = readAt(text, caret);
    return !!got && got.r === true;
  }

  // The functions a prefix finds: those whose names start with it first, then those with a part
  // after `_` that does, so `dec` finds `dec_to_hex` and then `hex_to_dec`.
  function matches(prefix) {
    const fns = all();
    if (prefix === "") return fns;
    const first = fns.filter((f) => f.name.startsWith(prefix));
    const parts = fns.filter((f) => !f.name.startsWith(prefix) && `_${f.name}`.includes(`_${prefix}`));
    return first.concat(parts);
  }

  // The call the caret stands in: { f, arg }, the function and which argument from 0, or null.
  // A call to a name no function has gives way to the call around it.
  function callAt(text, caret) {
    const got = readAt(text, caret);
    if (!got) return null;
    for (let k = got.c.length - 1; k >= 0; k--) {
      const f = got.c[k][0] && byName(got.c[k][0]);
      if (f) return { f, arg: got.c[k][1] };
    }
    return null;
  }

  // Puts the list or the tip under the cell's box, inside the window.
  function place(el) {
    const r = input.getBoundingClientRect();
    el.style.left = `${Math.max(0, Math.min(r.left, window.innerWidth - el.offsetWidth))}px`;
    const below = r.bottom + 2;
    el.style.top = `${below + el.offsetHeight > window.innerHeight ? Math.max(0, r.top - el.offsetHeight - 2) : below}px`;
  }

  function shut() {
    shown = [];
    forced = false;
    list.hidden = true;
    if (input) {
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
    }
  }

  function hideTip() {
    tip.hidden = true;
    if (input) input.removeAttribute("aria-describedby");
  }

  // Shows the list of the functions that fit the name at the caret; false where none fit.
  function open(w) {
    const found = matches(w.prefix);
    if (found.length === 0) {
      shut();
      return false;
    }
    const was = shown[at] && shown[at].name;
    word = w;
    shown = found;
    at = Math.max(0, shown.findIndex((f) => f.name === was));
    draw();
    return true;
  }

  function draw() {
    list.textContent = "";
    shown.forEach((f, i) => {
      const row = ks.el("div", "fx-option");
      row.id = `fx-option-${i}`;
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", String(i === at));
      const name = ks.el("span", "fx-name", f.name);
      const what = ks.el("span", "fx-summary");
      summary(what, f);
      row.append(name, what);
      row.addEventListener("click", () => {
        at = i;
        insert();
      });
      list.appendChild(row);
    });
    const chosen = shown[at];
    const foot = ks.el("div", "fx-chosen", signature(chosen));
    const more = ks.button("All functions… (Shift+F3)", "fx-more", null, () => ks.command("insert-function"));
    more.tabIndex = -1;
    list.append(foot, more);
    list.hidden = false;
    hideTip();
    input.setAttribute("aria-expanded", "true");
    input.setAttribute("aria-activedescendant", `fx-option-${at}`);
    place(list);
    list.querySelector(`#fx-option-${at}`).scrollIntoView({ block: "nearest" });
  }

  // Writes the chosen name and its `(` in place of the word typed; a `(` there already stays.
  function insert() {
    const f = shown[at];
    const text = input.value;
    const paren = text[word.to] === "(";
    input.setRangeText(paren ? f.name : `${f.name}(`, word.from, word.to, "end");
    if (paren) input.setSelectionRange(word.from + f.name.length + 1, word.from + f.name.length + 1);
    shut();
    // The box's height and the draft learn of the change as of typing.
    input.dispatchEvent(new Event("input", { bubbles: true }));
    refresh(false);
  }

  // Shows the tip of the call the caret stands in, while the list is shut.
  function showTip() {
    const call = shown.length === 0 && input.selectionStart === input.selectionEnd &&
      callAt(input.value, input.selectionStart);
    if (!call) {
      hideTip();
      return;
    }
    const { f, arg } = call;
    const restAt = f.args.findIndex((a) => a.rest);
    const current = restAt >= 0 && arg >= restAt ? restAt : arg;
    tip.textContent = "";
    const line = ks.el("div", "fx-signature");
    const name = ks.button(f.name, "fx-link", "Read about this function (Shift+F3)", () => ks.catalog.open(f.name));
    name.tabIndex = -1;
    line.append(name, "(");
    f.args.forEach((a, i) => {
      if (i > 0) line.append(", ");
      const part = document.createElement(i === current ? "strong" : "span");
      part.textContent = argText(a);
      line.appendChild(part);
    });
    line.append(")");
    const gives = ks.el("div", "fx-summary");
    summary(gives, f);
    tip.append(line, gives);
    const a = f.args[current];
    if (a && a.meaning) {
      const meaning = ks.el("div", "fx-meaning");
      rich(meaning, `${a.name}: ${a.meaning}`);
      tip.appendChild(meaning);
    }
    tip.hidden = false;
    input.setAttribute("aria-describedby", "fx-tip");
    place(tip);
  }

  // Reads the box again after a change: the list follows the name typed, and opens on a letter
  // typed where `typed` says one was; the tip follows the caret. With no letter before the caret,
  // as after `=sum(`, the list shuts unless Ctrl+Space opened it: a list left open there would
  // take Enter and Tab, and cover the cells a person points at.
  function refresh(typed) {
    if (!input || !input.isConnected || document.activeElement !== input) {
      shut();
      hideTip();
      return;
    }
    const w = input.selectionStart === input.selectionEnd ? nameAt(input.value, input.selectionStart) : null;
    if (!w || (w.prefix === "" && !forced) || (shown.length === 0 && !(typed && w.prefix !== ""))) shut();
    else open(w);
    showTip();
  }

  function keydown(e) {
    if (ks.imeKey(e)) return;
    const plain = !e.altKey && !e.ctrlKey && !e.metaKey;
    const take = () => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    if (e.key === " " && e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
      // Ctrl+Space in an empty cell starts a formula, so every function is offered.
      if (input.value === "") {
        input.value = "=";
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      const w = nameAt(input.value, input.selectionStart);
      if (!w) return;
      take();
      if (open(w)) forced = true;
      return;
    }
    if (shown.length === 0) {
      // The cell's own key may close it; the tip goes with it.
      setTimeout(() => refresh(false), 0);
      return;
    }
    if (plain && (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "PageDown" || e.key === "PageUp")) {
      take();
      const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key];
      at = Math.max(0, Math.min(shown.length - 1, at + step));
      draw();
    } else if ((e.key === "Tab" && plain && !e.shiftKey) || (e.key === "Enter" && plain)) {
      take();
      insert();
    } else if (e.key === "Escape") {
      take();
      shut();
      showTip();
    }
  }

  // Serves a cell's box while it is open.
  function attach(box) {
    shut();
    hideTip();
    input = box;
    box.setAttribute("aria-autocomplete", "list");
    box.setAttribute("aria-controls", "fx-list");
    box.setAttribute("aria-expanded", "false");
    box.addEventListener("keydown", keydown);
    box.addEventListener("input", (e) => {
      if (box === input && !e.isComposing) refresh(typeof e.inputType === "string" && e.inputType.startsWith("insert"));
    });
    box.addEventListener("compositionend", () => setTimeout(() => refresh(true), 0));
    box.addEventListener("click", () => refresh(false));
    box.addEventListener("blur", () => {
      if (box !== input) return;
      shut();
      hideTip();
    });
  }

  // A showing of the document can take the cell's box away.
  ks.rendered.push(() => {
    if (input && !input.isConnected) {
      shut();
      hideTip();
    }
  });

  ks.suggest = {
    attach,
    all,
    signature,
    argText,
    rich,
    nameAt,
    referenceAt,
    // Reads the open cell's box again, as after typing, so the tip shows where the caret stands.
    refresh: () => refresh(false),
  };
}
