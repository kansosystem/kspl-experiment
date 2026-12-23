// ksmd page: the chosen picture, and the Picture menu's commands on it. A picture is an image, a
// chart, a diagram or an included file. **No button stands on it**: its commands stand in the
// Picture menu and in its own right-click menu, as a picture's do in Word (its Picture Format tab
// and its menu). A button row on each picture pushed the text down and crowded a document of many.
// A press on a picture chooses it, and a frame shows round it. Tab reaches each picture in turn,
// as it reached their buttons before, and chooses it; Shift+F10 or the menu key then opens its
// menu, and Esc goes back to the text. A press in the text or in a table lets the picture go.
// The commands a picture cannot take are greyed, not hidden, so the menu keeps its shape.
"use strict";

function ksmdPicture(ks) {
  let picked = null; // { block, kind } of the chosen picture, or null

  // The command of each tool, and the tool it picks; and the pictures each one draws on.
  const TOOLS = { "pic-rect": "rect", "pic-box": "box", "pic-diamond": "diamond", "pic-start": "start",
    "pic-end": "end", "pic-group": "group", "pic-note": "note", "pic-arrow": "arrow", "pic-line": "line",
    "pic-pen": "pen" };
  const OVER = ["image", "chart"]; // the pictures whose drawings lie over them
  const DRAWS_ON = { "pic-rect": OVER, "pic-pen": OVER, "pic-arrow": [...OVER, "diagram"],
    "pic-line": [...OVER, "diagram"] };
  // The colours and the grounds, by command, as the files keep them. A drawing over a picture
  // takes four; a diagram takes its own default and brown too.
  const COLOURS = { "pic-colour-default": "", "pic-colour-red": "#c00000", "pic-colour-blue": "#1f5fbf",
    "pic-colour-green": "#1a7f37", "pic-colour-brown": "#7f6000", "pic-colour-black": "#000000" };
  const FILLS = { "pic-fill-default": "", "pic-fill-yellow": "#fff2cc", "pic-fill-blue": "#ddebf7",
    "pic-fill-green": "#e2efda", "pic-fill-red": "#fce4d6", "pic-fill-grey": "#ededed" };
  const NAMES = { image: "Image", chart: "Chart", diagram: "Diagram", include: "Included file" };

  // Makes a rendered block a picture: one stop of Tab, which a screen reader names.
  function mark(el, kind, b) {
    el.dataset.picture = kind;
    el.tabIndex = 0;
    const name = kind === "include" ? `${NAMES[kind]} ${b.path}` :
      b.alt || b.cap || b.title ? `${NAMES[kind]}: ${b.alt || b.cap || b.title}` : NAMES[kind];
    el.setAttribute("aria-label", `${name}. Its commands are in the Picture menu, and Shift+F10 opens them here`);
  }

  // The chosen picture: its element, its kind and its block; null where none is chosen, or the
  // one chosen is gone.
  function chosen() {
    if (!picked) return null;
    const fig = ks.view.blocks()[picked.block];
    if (!fig || fig.dataset.picture !== picked.kind) {
      picked = null;
      return null;
    }
    return { fig, kind: picked.kind, block: picked.block };
  }

  // Chooses a picture, or none; the frame shows round the one chosen.
  function choose(fig) {
    const next = fig ? { block: ks.view.blocks().indexOf(fig), kind: fig.dataset.picture } : null;
    if (next && next.block < 0) return;
    const same = (picked && next && picked.block === next.block) || (!picked && !next);
    picked = next;
    for (const el of ks.root.querySelectorAll("[data-picture].picked")) if (el !== fig) el.classList.remove("picked");
    if (fig) fig.classList.add("picked");
    if (!same && ks.enableTable) ks.enableTable();
  }

  const pictureOf = (el) => {
    const fig = el && el.closest && el.closest("[data-picture]");
    return fig && fig.parentElement === ks.root ? fig : null;
  };
  // The picture a pointer's event began in. Caution: **Read it from the event's path**, which the
  // browser fixes as the press starts: a diagram draws its parts again as the pointer moves, so
  // the target can stand in no document by the time a listener reads it.
  const pictureAt = (e) => e.composedPath().find((n) => n.dataset && n.dataset.picture &&
    n.parentElement === ks.root) || null;

  // The focus in a picture chooses it; in the text or a table, it lets it go. A menu, a bar or a
  // panel outside the document keeps the picture chosen, so its command acts on it.
  document.addEventListener("focusin", (e) => {
    const fig = pictureOf(e.target);
    if (fig) choose(fig);
    else if (ks.root.contains(e.target) || e.target === ks.root) choose(null);
  });

  // A press chooses the picture under it, and gives it the focus unless a drawing took it.
  // Caution: **Keep the press from giving the focus to the document.** A press in a block that
  // takes no text focuses the text box around it, which would let the picture go at once.
  ks.root.addEventListener("pointerdown", (e) => {
    const fig = pictureAt(e);
    if (!fig) return;
    choose(fig);
    if (!fig.contains(document.activeElement)) fig.focus({ preventScroll: true });
  }, true);
  ks.root.addEventListener("mousedown", (e) => {
    if (pictureAt(e)) e.preventDefault();
  }, true);

  // A right-click on a picture chooses it and opens its menu there.
  ks.root.addEventListener("contextmenu", (e) => {
    const fig = pictureAt(e);
    if (!fig) return;
    e.preventDefault();
    choose(fig);
    if (!fig.contains(document.activeElement)) fig.focus({ preventScroll: true });
    ks.menus.openContext(e.clientX, e.clientY, "picture");
  });

  // On a chosen picture, Shift+F10 or the menu key opens its menu, and Esc goes back to the text.
  // Delete and Backspace remove it, as in Word. A shape chosen in it goes instead, and its key
  // never comes here (`diagram.js`, `drawings.js`).
  // Caution: **A key held down removes no picture.** Held on a chosen shape, it repeats after the
  // shape is gone, and would take the whole picture next.
  ks.root.addEventListener("keydown", (e) => {
    const fig = pictureOf(e.target);
    if (!fig) return;
    const erases = (e.key === "Delete" || e.key === "Backspace") &&
      !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey;
    if (erases && !e.target.closest("input, textarea, select, button, a, .table")) {
      e.preventDefault();
      if (!e.repeat) ks.command("pic-remove");
      return;
    }
    if (e.target !== fig) return;
    if ((e.key === "F10" && e.shiftKey) || e.key === "ContextMenu") {
      e.preventDefault();
      e.stopPropagation();
      const r = fig.getBoundingClientRect();
      ks.menus.openContext(r.left + 8, Math.max(r.top, 0) + 8, "picture");
    } else if (e.key === "Escape") {
      e.preventDefault();
      choose(null);
      ks.focusBack(null);
    }
  });

  // A picture drawn again keeps its frame, and the focus where the old one held it.
  ks.rendered.push(() => {
    const p = chosen();
    if (!p) return;
    p.fig.classList.add("picked");
    if (!document.activeElement || document.activeElement === document.body) p.fig.focus({ preventScroll: true });
  });

  // What the Picture menu ticks: the chosen picture's tool, colour, fill and Mono.
  function state() {
    const on = {};
    const p = chosen();
    if (!p || p.kind === "include") return on;
    const s = p.kind === "diagram" ? ks.diagram.state(p.fig) : ks.drawings.state(p.fig);
    for (const [name, tool] of Object.entries(TOOLS)) on[name] = s.tool === tool;
    for (const [name, value] of Object.entries(COLOURS)) on[name] = s.colour === value;
    for (const [name, value] of Object.entries(FILLS)) on[name] = s.fill === value;
    on["pic-mono"] = !!s.mono;
    return on;
  }

  // Each command, the pictures it acts on, and what it does. `edits` asks that the page edits the
  // picture: not Read-only, and not an included file's block.
  const edits = (p) => p.fig.dataset.draws === "1";
  const on = (kinds, also = () => true) => (p) => kinds.includes(p.kind) && also(p);
  for (const [name, tool] of Object.entries(TOOLS)) {
    const kinds = DRAWS_ON[name] || ["diagram"];
    ks.handle(name, (_, p) => (p.kind === "diagram" ? ks.diagram.pick(p.fig, tool) : ks.drawings.pick(p.fig, tool)),
      { picture: true, when: on(kinds, edits) });
  }
  for (const [name, value] of Object.entries(COLOURS)) {
    const kinds = value === "" || name === "pic-colour-brown" ? ["diagram"] : [...OVER, "diagram"];
    ks.handle(name, (_, p) => (p.kind === "diagram" ? ks.diagram.paintWith(p.fig, value, false) :
      ks.drawings.paintWith(p.fig, value)), { picture: true, when: on(kinds, edits) });
  }
  for (const [name, value] of Object.entries(FILLS)) {
    ks.handle(name, (_, p) => ks.diagram.paintWith(p.fig, value, true), { picture: true, when: on(["diagram"], edits) });
  }
  ks.handle("pic-text", (_, p) => (p.kind === "diagram" ? ks.diagram.text(p.fig) : ks.drawings.words(p.fig)),
    { picture: true, when: on([...OVER, "diagram"], edits) });
  ks.handle("pic-mono", (_, p) => ks.diagram.mono(p.fig), { picture: true, when: on(["diagram"], edits) });
  ks.handle("pic-delete", (_, p) => (p.kind === "diagram" ? ks.diagram.remove(p.fig) : ks.drawings.remove(p.fig)),
    { picture: true, when: on([...OVER, "diagram"], edits) });
  ks.handle("pic-chart", (_, p) => ks.chart.edit(p.block), { picture: true, when: on(["chart"]) });
  ks.handle("pic-width", (_, p) => ks.images.width(p.fig), { picture: true, when: on(["image"]) });
  ks.handle("pic-caption", (_, p) => (p.kind === "diagram" ? ks.diagram.caption(p.fig) : ks.images.caption(p.fig)),
    { picture: true, when: on(["image", "diagram"]) });
  ks.handle("pic-alt", (_, p) => ks.images.alt(p.fig), { picture: true, when: on(["image"]) });
  ks.handle("pic-open", (_, p) => ks.openIncluded(p.fig.dataset.to),
    { picture: true, when: on(["include"], (p) => p.fig.dataset.to !== undefined && !!ks.openIncluded) });
  ks.handle("pic-print", (_, p) => ks.view.togglePrint(p.fig), { picture: true });
  ks.handle("pic-remove", (_, p) => {
    choose(null);
    return ks.view.removeBlock("ksmd_web_remove_block", p.block);
  }, { picture: true });

  ks.picture = { mark, chosen, choose, state };
}
