// The script of a kspanel window's page: it shows the parts the program sends, and reports what
// the person does. The program holds every value; this page is only the screen.
// The messages are set in lib/kspanel/docs/SPEC-page.md, and the reasons in lib/kspanel/docs/DESIGN-gui.md.
// Caution: **Put a program's text into the page as text only** (`textContent`, `value`), never as
// markup: the texts come from the program's own data, such as a device's answer.
// A kind of part with much of its own stands in a file of its own, such as `table.js`. Each gets
// `tools` below, and gives back the part with a `take` for its members.
import { makeClipboard } from "./clipboard.js";
import { makeDialog } from "./dialog.js";
import { makeImage } from "./image.js";
import { makeLog } from "./log.js";
import { makeMenu, makeMenuBar } from "./menu.js";
import { makeSplit } from "./split.js";
import { makeTable } from "./table.js";
import { makeTab, makeTabs } from "./tabs.js";

const TOKEN_FORM = /^[0-9a-f]{48}$/;
// How long a field waits after the last key before it sends its text [ms]. One request for each
// key would arrive out of step with fast typing; a pause this short is not seen.
const SEND_PAUSE_MS = 150;
// The most characters a line edit takes. The program refuses an event over 64 KiB, and the browser
// one that long as the page closes: a longer text would stand on the page alone.
const MAX_TEXT = 20000;
// How long the page waits before it asks for the stream again, once the stream has ended [ms].
const RETRY_MS = 1000;

const NO_TOKEN = "This page has no token. Open the URL the program printed, to its very end.";
const STOPPED = "The program has stopped. Close this window.";
const ENDED = "The program has ended. Close this window.";
const MOVED = "The window is now shown on another page.";

const screen = document.getElementById("screen");
// The menu bar stands above the window's parts; a menu or a dialog that opens stands over them.
const bar = document.getElementById("bar");
const layer = document.getElementById("layer");
const notice = document.getElementById("notice");
const noticeText = document.getElementById("notice-text");
const noticeAct = document.getElementById("notice-act");

let token = null;
// This page's number, which the program gave its stream; each event carries it.
let page = 0;
// The number of the last frame taken. A frame that does not follow it means that one was lost.
let lastN = 0;
// Each part by its number: { kind, el, control, caption, label, says, take }, and a field's own
// state. `says` is the element that carries the label of a part that shows no text of its own.
// A part that holds parts in a way of its own has `hold`, and one with an inner box has `into`.
let parts = new Map();
// The events go out one after another, so they arrive in the order the person made them.
let sending = Promise.resolve();

// The token arrives once, in the URL's fragment, and is taken out of the URL at once
// ("How the token gets across" in docs/SPEC-local-server.md). It then lives in this tab alone.
function takeToken() {
  const given = new URLSearchParams(location.hash.slice(1)).get("t");
  if (given !== null && TOKEN_FORM.test(given)) {
    sessionStorage.setItem("kspanel.token", given);
    history.replaceState(null, "", location.pathname);
  }
  const kept = sessionStorage.getItem("kspanel.token");
  return kept !== null && TOKEN_FORM.test(kept) ? kept : null;
}

// A notice covers the window, and the parts under it cannot be used while it stands. A menu or
// a dialog that stood over the window goes: the window it belonged to is not shown here now.
function say(text, offerHere) {
  for (const part of parts.values()) {
    if (part.away) part.away(false);
  }
  noticeText.textContent = text;
  noticeAct.hidden = !offerHere;
  notice.hidden = false;
  screen.inert = true;
  bar.inert = true;
  if (offerHere) noticeAct.focus();
}

function clearNotice() {
  notice.hidden = true;
  screen.inert = false;
  bar.inert = false;
}

// The stream ended with nothing said: the program has gone, or let this page go. The page says
// so, and asks again in case the program is still there.
function stopped() {
  say(STOPPED, false);
  setTimeout(listen, RETRY_MS);
}

// Reads the program's frames for as long as the stream lasts.
// **`fetch` reads the stream, since it can send the token's header**; an `EventSource` cannot.
async function listen() {
  let answer;
  try {
    answer = await fetch("api/stream", { headers: { Authorization: `Bearer ${token}` },
      cache: "no-store" });
  } catch (e) {
    stopped();
    return;
  }
  if (answer.status === 401) {
    say(NO_TOKEN, false);
    return;
  }
  if (answer.status === 503) {
    say(ENDED, false);
    return;
  }
  if (!answer.ok || !answer.body) {
    stopped();
    return;
  }
  const reader = answer.body.pipeThrough(new TextDecoderStream()).getReader();
  let text = "";
  for (;;) {
    let piece;
    try {
      piece = await reader.read();
    } catch (e) {
      stopped();
      return;
    }
    if (piece.done) {
      stopped();
      return;
    }
    text += piece.value;
    for (let end = text.indexOf("\n\n"); end >= 0; end = text.indexOf("\n\n")) {
      const frame = text.slice(0, end);
      text = text.slice(end + 2);
      if (!frame.startsWith("data: ")) continue;
      const next = take(JSON.parse(frame.slice(6)));
      if (next === "go on") continue;
      reader.cancel().catch(() => {});
      if (next === "again") listen();
      return;
    }
  }
}

// Shows what one frame says. It answers "go on", "end" after the stream's last frame, or
// "again" where a frame was lost and the page must start from the whole window.
function take(frame) {
  if (frame.moved) {
    say(MOVED, true);
    return "end";
  }
  if (frame.closed) {
    say(ENDED, false);
    return "end";
  }
  if (Array.isArray(frame.parts)) {
    page = frame.page;
    lastN = frame.n;
    build(frame.parts);
    clearNotice();
  } else {
    if (frame.n !== lastN + 1) return "again";
    lastN = frame.n;
    // Parts the program made since the last frame come first: a change can be for one of them.
    for (const one of frame.add || []) place(one);
    for (const one of frame.set) change(one, false);
  }
  if (typeof frame.title === "string") document.title = frame.title;
  if ("icon" in frame) setIcon(frame.icon);
  if (Array.isArray(frame.parts)) placeWindow(frame.bounds || {});
  if (frame.resize) resizeTo(frame.resize.width, frame.resize.height);
  return "go on";
}

// The window's size and place, as the program asks at opening, and where the person leaves it:
// kssrv's `place.js`, which ksmd's page takes too. The page reports each place the window
// settles at: the program keeps the last one for `Window.size`, and writes it where it
// remembers the window's place.
function placeWindow(bounds) {
  const report = (at) => { if (page) send(1, "bounds", at); };
  kssrvPlace(bounds, report);
  // Where the window stands now goes once too, so the program knows its size from the start.
  report({ x: screenX, y: screenY, width: outerWidth, height: outerHeight });
}

// The window's icon, which the taskbar's button shows too: the program's picture, or the
// browser's own where it gives none. It goes in as a blob, the one source of images the
// page's policy allows.
function setIcon(icon) {
  const old = document.querySelector('link[rel="icon"]');
  if (old) {
    URL.revokeObjectURL(old.href);
    old.remove();
  }
  if (!icon) return;
  const bytes = Uint8Array.from(atob(icon.data), (c) => c.charCodeAt(0));
  const link = document.createElement("link");
  link.rel = "icon";
  link.type = icon.type;
  link.href = URL.createObjectURL(new Blob([bytes], { type: icon.type }));
  document.head.appendChild(link);
}

// `where` adds a table cell's row and column to the event.
function send(id, kind, value, where = {}) {
  // `n` is the last frame shown, so the program can tell a change that crossed a newer one.
  const event = { page, n: lastN, id, kind, ...where };
  if (value !== undefined) event.value = value;
  const body = JSON.stringify(event);
  // `keepalive` lets an event sent as the page closes still go out.
  sending = sending.then(() => fetch("api/event", { method: "POST", keepalive: true,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body }))
    .catch(() => {});
}

// ---- building the parts ----

function element(tag, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  return el;
}

// A tint is a word; the page's look holds the colour for it, for a light and a dark screen.
function setTint(el, tint) {
  if (tint === "") delete el.dataset.tint;
  else el.dataset.tint = tint;
}

// ---- a part that hides ----

// Whether an element shows to the person: not hidden by a box, a tab or its own display.
function inSight(el) {
  return el.checkVisibility({ visibilityProperty: true });
}

// Moves the focus out of elements about to hide: to the next control in sight after them, or
// else the one before. **No key then goes to a hidden part**, and a field that loses the focus
// sends its text first, as on any blur.
function focusOut(els) {
  const at = document.activeElement;
  if (!at || !els.some((el) => el.contains(at))) return;
  const all = [...screen.querySelectorAll("button, input, select, [tabindex]")].filter((el) =>
    el.tabIndex >= 0 && !el.disabled && !els.some((gone) => gone.contains(el)) && inSight(el));
  const last = els[els.length - 1];
  const after = all.find((el) => last.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
  const before = all.reverse().find((el) => els[0].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING);
  if (after || before) (after || before).focus();
  else at.blur();
}

// The room a part takes along its holder [points]: its length, its label's, the divider of a
// splitter whose pane it is, and the gap before each. `across` is true in a row and in a
// splitter whose panes stand side by side; the window then follows the part's width.
function roomOf(els) {
  const box = els[0].parentElement;
  const style = getComputedStyle(box);
  const across = style.display.endsWith("flex") && style.flexDirection.startsWith("row");
  const gap = parseFloat(across ? style.columnGap : style.rowGap) || 0;
  let room = 0;
  for (const el of els) {
    const r = el.getBoundingClientRect();
    room += (across ? r.width : r.height) + gap;
  }
  return { across, room: Math.round(room) };
}

// Shows or hides a part, which then takes no room. With `follow`, the window shrinks by the
// part's room as it hides, and goes back to its size as it shows again.
// Caution: **Show it again by the size the window had, not by the room.** Grown by the room, any
// part of the shrink the system refused, or a point lost to rounding, stayed behind, and the
// window grew lower with each fold (`resizeTo`). What the person changed while it was hidden is
// kept: the size it settled at after the shrink is taken from the size it has now.
// **Only a window of the browser's own takes `resizeBy`**; a tab keeps its size.
function setShown(part, shown, follow) {
  const els = [part.label, part.el].filter(Boolean);
  if (els.every((el) => el.classList.contains("gone") !== shown)) return;
  const holder = parts.get(part.in);
  const divider = holder && holder.divider ? [holder.divider] : [];
  if (!shown) focusOut(els.concat(divider));
  const room = follow && !shown ? roomOf(els.concat(divider)) : null;
  for (const el of els) el.classList.toggle("gone", !shown);
  if (holder && holder.paneShown) holder.paneShown();
  if (!follow) return;
  if (!shown) {
    const fold = { width: outerWidth, height: outerHeight, settled: null };
    part.fold = fold;
    addEventListener("resize", () => { fold.settled = { width: outerWidth, height: outerHeight }; },
      { once: true });
    if (room.across) resizeBy(-room.room, 0);
    else resizeBy(0, -room.room);
    return;
  }
  const fold = part.fold;
  part.fold = null;
  if (!fold) {
    const by = roomOf(els.concat(divider));
    if (by.across) resizeBy(by.room, 0);
    else resizeBy(0, by.room);
    return;
  }
  const settled = fold.settled || fold;
  resizeTo(fold.width + outerWidth - settled.width, fold.height + outerHeight - settled.height);
}

// What a kind's own file is given. `part` finds another part by its number.
const tools = { element, send, setTint, part: (id) => parts.get(id) };

// A field's label stands before it as its own element, so in a grid it takes a cell of its own.
function labelled(id, control) {
  control.id = `w${id}`;
  const label = element("label");
  label.htmlFor = control.id;
  return { el: control, control, caption: label, label };
}

function make(one) {
  const id = one.id;
  switch (one.kind) {
    case "column":
    case "row":
      return { el: element("div", one.kind) };
    case "group": {
      // The frame is a fieldset, so a screen reader says the title for the parts in it. The
      // parts stand in a column inside it: a fieldset itself lays out as no flex box does.
      const el = element("fieldset", "group");
      const caption = element("legend");
      const into = element("div", "column");
      el.append(caption, into);
      return { el, caption, into };
    }
    case "tabs":
      return makeTabs(one, tools);
    case "tab":
      return makeTab(one, tools);
    case "split":
      return makeSplit(one, tools);
    case "menu_bar":
      return makeMenuBar(one, tools);
    case "menu":
      return makeMenu(one, tools);
    case "dialog":
      return makeDialog(one, tools);
    case "clipboard":
      return makeClipboard(one, tools);
    case "grid": {
      const el = element("div", "grid");
      const wide = new Set(one.wide);
      // Set through the element's style object, which the page's policy allows.
      el.style.gridTemplateColumns = Array.from({ length: one.columns },
        (_, column) => wide.has(column) ? "minmax(0, 1fr)" : "max-content").join(" ");
      return { el };
    }
    case "label": {
      const el = element("span", "label");
      return { el, caption: el };
    }
    case "button": {
      const el = element("button");
      el.type = "button";
      // A button that holds (`holds`) reports when each press starts and ends, with the time of
      // each, and no click: the program times the press and decides. A mouse, a finger, Space
      // and Enter each press it.
      let holds = false;
      let down = false;
      const press = (on, e) => {
        if (!holds || down === on) return;
        down = on;
        send(id, "down", on, { at: Math.round(e.timeStamp) });
      };
      // A press that ends elsewhere, or that the browser takes to scroll the page, is none: its
      // start alone went out, and the next start takes its place.
      const drop = () => {
        down = false;
      };
      const key = (e) => (e.key === " " || e.key === "Enter") && !e.altKey && !e.ctrlKey && !e.metaKey;
      el.addEventListener("click", () => {
        if (!holds) send(id, "click");
      });
      el.addEventListener("pointerdown", (e) => {
        if (!holds || e.button !== 0) return;
        el.setPointerCapture(e.pointerId);
        press(true, e);
      });
      el.addEventListener("pointerup", (e) => {
        if (el.contains(document.elementFromPoint(e.clientX, e.clientY))) press(false, e);
        else drop();
      });
      el.addEventListener("pointercancel", drop);
      el.addEventListener("keydown", (e) => {
        if (!holds || !key(e)) return;
        e.preventDefault();
        if (!e.repeat) press(true, e);
      });
      el.addEventListener("keyup", (e) => {
        if (!holds || !key(e)) return;
        e.preventDefault();
        press(false, e);
      });
      el.addEventListener("blur", drop);
      // A long touch would open the browser's menu over the button.
      el.addEventListener("contextmenu", (e) => {
        if (holds) e.preventDefault();
      });
      const take = (one) => {
        if ("holds" in one) {
          holds = one.holds;
          el.classList.toggle("holds", holds);
        }
        if ("held" in one) el.setAttribute("aria-pressed", String(one.held));
      };
      return { el, control: el, caption: el, take };
    }
    case "toggle": {
      const el = element("button", "toggle");
      el.type = "button";
      // The page shows the press at once: the program keeps the mark and does not send it back.
      el.addEventListener("click", () => {
        const pressed = el.getAttribute("aria-pressed") !== "true";
        el.setAttribute("aria-pressed", String(pressed));
        send(id, "check", pressed);
      });
      return { el, control: el, caption: el };
    }
    case "image":
      return makeImage(one, tools);
    case "table":
      return makeTable(one, tools);
    case "log":
      return makeLog(one, tools);
    case "checkbox": {
      const el = element("label", "check");
      const control = element("input");
      control.type = "checkbox";
      const caption = element("span");
      el.append(control, caption);
      control.addEventListener("change", () => send(id, "check", control.checked));
      return { el, control, caption };
    }
    case "dropdown": {
      const control = element("select");
      control.addEventListener("change", () => send(id, "choose", control.selectedIndex));
      return labelled(id, control);
    }
    case "line_edit": {
      const control = element("input");
      control.type = "text";
      control.maxLength = MAX_TEXT;
      control.autocomplete = "off";
      control.spellcheck = false;
      return field(id, "text", labelled(id, control));
    }
    case "spin_box": {
      const control = element("input");
      control.type = "number";
      control.min = String(one.low);
      control.max = String(one.high);
      control.step = "1";
      // Its width in digits: the longer of its bounds, a minus sign counted.
      const digits = Math.max(String(one.low).length, String(one.high).length);
      control.style.setProperty("--digits", String(digits));
      return field(id, "number", labelled(id, control));
    }
    default:
      return { el: element("span") };
  }
}

// A line edit or a spin box. **The page owns its text while the person writes in it.**
// The text goes out after a short pause, at Enter, and when the person leaves the field.
// It never goes out during an input method's composition, where the text is not yet the person's.
function field(id, kind, part) {
  const input = part.control;
  part.sent = input.value;
  // What the program set while the person was writing; shown when they leave the field.
  part.pending = null;
  part.composing = false;
  let timer = 0;
  const whole = () => kind === "text" ||
    (input.value !== "" && input.validity.valid && Number.isSafeInteger(Number(input.value)));
  part.flush = () => {
    clearTimeout(timer);
    timer = 0;
    if (part.composing || input.value === part.sent || !whole()) return false;
    part.sent = input.value;
    part.pending = null;
    send(id, kind, kind === "text" ? input.value : Number(input.value));
    return true;
  };
  part.soon = () => {
    clearTimeout(timer);
    timer = setTimeout(part.flush, SEND_PAUSE_MS);
  };
  input.addEventListener("compositionstart", () => {
    part.composing = true;
  });
  input.addEventListener("compositionend", () => {
    part.composing = false;
    part.soon();
  });
  input.addEventListener("input", (e) => {
    if (!part.composing && !e.isComposing) part.soon();
  });
  input.addEventListener("keydown", (e) => {
    // Enter that confirms a composition belongs to the input method (its key code is 229).
    if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229) part.flush();
  });
  input.addEventListener("blur", () => {
    const wrote = part.flush();
    // The program's text is shown now, unless the person wrote more after the program set it.
    if (part.pending !== null && !wrote) show(part, part.pending);
    // A number the program cannot take goes back to the last one it has.
    else if (!whole()) input.value = part.sent;
    part.pending = null;
  });
  return part;
}

function show(part, value) {
  part.control.value = value;
  part.sent = value;
}

// Takes a part's new values. In a frame of changes, a field the person is writing in keeps
// their text, and the program's waits until they leave it.
function change(one, fresh) {
  const part = parts.get(one.id);
  if (!part) return;
  if ("text" in one && part.caption) part.caption.textContent = one.text;
  if ("text" in one && part.says) part.says.setAttribute("aria-label", one.text);
  if ("tint" in one && part.caption) setTint(part.caption, one.tint);
  if ("strong" in one && part.caption) part.caption.classList.toggle("strong", one.strong);
  if ("off" in one) part.control.disabled = one.off;
  if (part.take) part.take(one, fresh);
  if ("shown" in one) setShown(part, one.shown, !fresh && one.follow === true);
  if ("items" in one) {
    part.control.replaceChildren(...one.items.map((item) => {
      const option = element("option");
      option.textContent = item;
      return option;
    }));
  }
  if ("checked" in one && part.kind === "toggle") {
    part.control.setAttribute("aria-pressed", String(one.checked));
  } else if ("checked" in one) part.control.checked = one.checked;
  if ("index" in one) part.control.selectedIndex = one.index;
  const value = "value" in one ? one.value : "number" in one ? String(one.number) : null;
  if (value === null) return;
  if (!fresh && document.activeElement === part.control) part.pending = value;
  else show(part, value);
}

// The part that has the focus, with what the person has written in it. A table and a log have it in
// their holder. `inner` is the id of what has it inside a table or the menu bar.
function focused() {
  const el = document.activeElement;
  for (const [id, part] of parts) {
    const inner = ["table", "menu_bar"].includes(part.kind) && part.el !== el &&
      part.el.contains(el) ? el.id : "";
    if (!inner && (part.control || part.says) !== el) continue;
    const range = el.type === "text" ? [el.selectionStart, el.selectionEnd] : null;
    return { id, part, inner, value: el.value, range };
  }
  return null;
}

// Makes one part and puts it at the end of the part that holds it.
// **A part goes where the program made it, and stays there**, so a part that comes later only
// adds to the page: no other part is built again.
function place(one) {
  if (parts.has(one.id)) {
    change(one, true);
    return;
  }
  const part = make(one);
  part.kind = one.kind;
  part.in = one.in;
  parts.set(one.id, part);
  if (part.el) {
    // A part that stands in no box has its own home: the bar, or the layer over the window.
    const home = { menu_bar: bar, menu: layer, dialog: layer }[one.kind] || screen;
    const holder = one.in === 0 ? { el: home } : parts.get(one.in);
    if (holder.hold) {
      holder.hold(part);
    } else {
      if (part.label) (holder.into || holder.el).append(part.label);
      (holder.into || holder.el).append(part.el);
    }
    if (one.stretch) part.el.classList.add("stretch");
    if (one.span > 1) part.el.style.gridColumn = `span ${one.span}`;
    (part.says || part.control || part.el).dataset.name = one.name;
  }
  change(one, true);
}

// Builds every part anew from a frame that holds the whole window, but for the dialog, which stays.
// **The person's place survives**: the control with the focus has it again, and a field keeps
// the text they were writing.
function build(list) {
  const held = focused();
  for (const part of parts.values()) {
    if (part.kind === "dialog") continue;
    if (part.away) part.away(true);
    if (part.el) part.el.remove();
  }
  parts = new Map([...parts].filter(([, part]) => part.kind === "dialog"));
  screen.replaceChildren();
  bar.replaceChildren();
  for (const one of list) place(one);
  if (!held) return;
  const now = parts.get(held.id);
  if (!now || now.kind !== held.part.kind) return;
  const to = held.inner ? document.getElementById(held.inner) : now.control || now.says;
  if (!to || to.disabled || !inSight(to)) return;
  if (now.flush) {
    const fromProgram = now.control.value;
    now.control.value = held.value;
    now.sent = held.part.sent;
    if (fromProgram !== now.sent) now.pending = fromProgram;
  }
  to.focus();
  if (held.range) now.control.setSelectionRange(held.range[0], held.range[1]);
  if (now.flush && now.control.value !== now.sent) now.soon();
}

// ---- the start ----

// The program's texts are in the person's language, so the page says the browser's own.
document.documentElement.lang = navigator.language || "en";
noticeAct.addEventListener("click", () => {
  listen();
});
// Text still waiting for its pause goes out when the page closes or reloads.
window.addEventListener("pagehide", () => {
  for (const part of parts.values()) {
    if (part.flush) part.flush();
  }
});
token = takeToken();
if (token === null) say(NO_TOKEN, false);
else listen();
