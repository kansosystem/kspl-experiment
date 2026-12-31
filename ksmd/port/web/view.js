// ksmd page: how blocks are shown, and how a place on the page maps to a spot in the model.
// Blocks arrive as JSON; `ksmd/port/web/view.kspl` names the shapes. A spot is
// [place, block, item, offset]: place 0 is text, 1 the gap before a block, 2 the gap before a list
// item. An offset counts UTF-8 bytes of a unit's visible text, where a hard break counts one byte.
// Caution: **Never keep a page place across an action.** Every action renders the blocks it
// changed again, and the selection comes back as model spots.
"use strict";

function ksmdView(ks) {
  const enc = new TextEncoder();
  const u8len = (s) => enc.encode(s).length;

  // The UTF-16 index at which the first `bytes` UTF-8 bytes of `s` end.
  function u16At(s, bytes) {
    let b = 0;
    let i = 0;
    while (i < s.length && b < bytes) {
      const cp = s.codePointAt(i);
      b += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
      i += cp > 0xffff ? 2 : 1;
    }
    return i;
  }

  // A line that is empty, or ends in a hard break, gets a placeholder so the caret has a line.
  // **The placeholder is not text**: offsets and `unitText` skip it.
  function placeholder(el) {
    const br = document.createElement("br");
    br.dataset.ph = "1";
    el.appendChild(br);
  }

  function segsInto(el, segs) {
    for (const s of segs) {
      if (s.br) {
        el.appendChild(document.createElement("br"));
        continue;
      }
      let node = document.createTextNode(s.t);
      for (const [bit, tag] of [[4, "code"], [1, "em"], [2, "strong"]]) {
        if (s.m & bit) {
          const wrap = document.createElement(tag);
          wrap.appendChild(node);
          node = wrap;
        }
      }
      if (s.co) {
        const span = ks.el("span", "coloured");
        span.style.color = s.co;
        span.appendChild(node);
        node = span;
      }
      if (s.l) {
        const a = document.createElement("a");
        a.href = s.l;
        a.appendChild(node);
        node = a;
      }
      el.appendChild(node);
    }
    if (segs.length === 0 || segs[segs.length - 1].br) placeholder(el);
  }

  function unit(tag, cls) {
    const el = ks.el(tag, cls);
    return el;
  }

  // The marker each item shows: a bullet, or its number among the items of its level.
  function markers(items) {
    const counts = [];
    return items.map((it, k) => {
      if (k === 0 || it.d > items[k - 1].d) counts[it.d] = 0;
      counts.length = it.d + 1;
      counts[it.d] += 1;
      if (it.x) return it.x === 2 ? "\u2611" : "\u2610";
      return it.o ? `${counts[it.d]}.` : "•";
    });
  }

  function itemEl(depth, ordered, mark) {
    const el = unit("div", "u li");
    el.setAttribute("role", "listitem");
    el.setAttribute("aria-level", String(depth + 1));
    el.dataset.depth = String(depth);
    el.dataset.mark = mark;
    if (ordered) el.dataset.ordered = "1";
    return el;
  }

  // A block left out of print and PDF is marked. A chart, a diagram, an image or an include is a
  // picture: one stop of Tab, whose commands stand in the Picture menu and its own right-click
  // menu (`picture.js`), and no button on the page. A block of an included file is none: that
  // file is edited in its own tab.
  function render(b) {
    const el = shape(b);
    el.classList.toggle("print-hidden", !!b.iv);
    if (b.k === ks.BLOCK.CHART || b.k === ks.BLOCK.IMAGE) ks.drawings.attach(el, b);
    const kind = { [ks.BLOCK.CHART]: "chart", [ks.BLOCK.IMAGE]: "image", [ks.BLOCK.DIAGRAM]: "diagram",
      [ks.BLOCK.INCLUDE]: "include" }[b.k];
    if (kind && !b.included) ks.picture.mark(el, kind, b);
    return el;
  }

  function shape(b) {
    switch (b.k) {
      case ks.BLOCK.PARAGRAPH:
      case ks.BLOCK.HEADING: {
        const el = unit(b.k === ks.BLOCK.HEADING ? `h${b.n}` : "p", "b u");
        if (b.a) el.style.textAlign = b.a;
        ks.notes.markBlock(el, b.no);
        segsInto(el, b.s);
        return el;
      }
      case ks.BLOCK.CODE: {
        const el = unit("pre", "b u code");
        if (b.label) el.dataset.label = b.label;
        el.appendChild(document.createTextNode(b.t));
        if (b.t === "" || b.t.endsWith("\n")) placeholder(el);
        return el;
      }
      case ks.BLOCK.LIST: {
        const el = unit("div", "b list");
        el.setAttribute("role", "list");
        const marks = markers(b.items);
        b.items.forEach((it, k) => {
          const li = itemEl(it.d, it.o === 1, marks[k]);
          if (it.x) li.dataset.check = String(it.x);
          segsInto(li, it.s);
          el.appendChild(li);
        });
        return el;
      }
      case ks.BLOCK.QUOTE: {
        const el = unit("blockquote", "b u");
        segsInto(el, b.s);
        return el;
      }
      // A blank line: an empty line of a paragraph's height, which Enter in a gap puts there. The
      // caret stands before or after it, and Backspace or Delete takes it away, as a divider's.
      case ks.BLOCK.BLANK: {
        const el = unit("div", "b blank");
        el.contentEditable = "false";
        el.appendChild(document.createElement("br"));
        return el;
      }
      case ks.BLOCK.DIVIDER: {
        const el = unit("div", "b divider");
        el.contentEditable = "false";
        el.appendChild(document.createElement("hr"));
        return el;
      }
      case ks.BLOCK.TABLE:
        return ks.table.render(b);
      case ks.BLOCK.CHART:
        return ks.chart.render(b);
      case ks.BLOCK.IMAGE: {
        const el = unit("figure", "b figure");
        el.contentEditable = "false";
        // Alt text names the image to a screen reader. An image with none only decorates, as Alt
        // text… says when it asks, so it is read as nothing: its file's name tells a listener
        // nothing of what it shows. The words standing in for it here are read as they show.
        const place = unit("div", "image");
        if (b.alt) {
          place.setAttribute("role", "img");
          place.setAttribute("aria-label", b.alt);
        }
        el.dataset.alt = b.alt;
        el.dataset.src = b.src;
        place.textContent = `Image: ${b.src}`;
        // The picture and the shapes drawn over it share one box (`drawings.js`).
        const picture = unit("div", "picture");
        picture.appendChild(place);
        el.appendChild(picture);
        // Where files are fetched, `file.js` shows the pixels in place of the path.
        if (b.to !== undefined && !b.wait) {
          el.dataset.to = b.to;
          if (b.why !== undefined) {
            el.dataset.why = "1";
            place.textContent = `This image cannot be shown: ${problem(b)}`;
            place.classList.add("problem");
          }
        }
        // A width set on the image is its share of the text width (`images.js`).
        if (b.w > 0) {
          el.classList.add("sized");
          el.style.setProperty("--image-width", `${b.w}%`);
        }
        if (b.cap) {
          const cap = document.createElement("figcaption");
          cap.textContent = b.cap;
          el.appendChild(cap);
        }
        return el;
      }
      case ks.BLOCK.FUNCTIONS:
        return functionsBox(b);
      case ks.BLOCK.SETTINGS:
        return ks.settings.render(b);
      case ks.BLOCK.DIAGRAM:
        return ks.diagram.render(b);
      default:
        return include(b);
    }
  }

  // A `:::functions` clause: the file of a person's own functions it names. **It shows nothing in
  // the document, on screen or on paper**: the status bar's functions menu names the file, says what
  // it gives and offers Allow (`functions.js`). The element stays, so the blocks keep their places.
  // Where files are not fetched, or the clause is refused, it keeps what the menu says (`said`).
  function functionsBox(b) {
    const el = unit("div", "b functions");
    el.contentEditable = "false";
    el.dataset.path = b.path;
    if (b.to === undefined) {
      el.dataset.said = "Runs only where the local server opens the document.";
    } else if (b.why !== undefined) {
      el.dataset.said = `Cannot be used: ${problem(b)}`;
      el.dataset.problem = "1";
    } else if (!b.wait) {
      el.dataset.to = b.to;
    }
    return el;
  }

  // A refusal at a clause, and where it stands when that is inside another file.
  const problem = (b) => (b.in === undefined ? `${b.why}.` :
    `${b.why} (${b.in}, line ${b.line}, column ${b.column}).`);

  // An include: its path, and where files are fetched its file's blocks in place, which edit only
  // in a tab of their own. **They are not the document's blocks**: `closest` stops at the box.
  function include(b) {
    const el = unit("div", "b include");
    el.contentEditable = "false";
    el.dataset.path = b.path;
    el.setAttribute("role", "note");
    const head = unit("div", "include-head");
    head.textContent = `Included from ${b.path}.` +
      (b.to === undefined ? " The included file is edited on its own." :
        " Picture ▸ Edit the included file opens it in a tab of its own.");
    el.appendChild(head);
    // Opened from a file, the page shows the include's path alone (`b.to` is undefined).
    if (b.to !== undefined && b.why !== undefined) {
      const why = unit("p", "problem");
      why.textContent = `This include cannot be shown: ${problem(b)}`;
      el.appendChild(why);
    } else if (b.to !== undefined && b.inside !== undefined) {
      el.dataset.to = b.to;
      const inside = unit("div", "inside");
      for (const nb of b.inside) inside.appendChild(render({ ...nb, included: true }));
      el.appendChild(inside);
    }
    return el;
  }

  // The button that removes a clause, which no text selection reaches.
  function removeButton(title) {
    return ks.button("Remove", "block-remove", title);
  }

  // A press on a checklist item's box, left of its text, ticks it or takes the tick away.
  ks.root.addEventListener("mousedown", (e) => {
    const li = e.target.closest && e.target.closest(".li[data-check]");
    if (!li || li.closest(".include .inside")) return;
    // The padding is the document's pixels, and the pointer's the window's, after the zoom.
    const text = parseFloat(getComputedStyle(li).paddingLeft) * ks.zoom.factor();
    if (e.clientX - li.getBoundingClientRect().left > text) return;
    e.preventDefault();
    ks.sync();
    const list = li.parentElement;
    ks.act("ksmd_web_check", blocks().indexOf(list), Array.from(list.children).indexOf(li));
  });

  // Leaves a block out of print and PDF, or puts it back (Picture ▸ Leave out of print).
  function togglePrint(el) {
    const block = blocks().indexOf(el);
    if (block < 0) return null;
    return ks.act("ksmd_web_invisible", block, el.classList.contains("print-hidden") ? 0 : 1);
  }

  ks.root.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest(".block-remove");
    if (!b || b.closest(".include .inside")) return;
    const block = blocks().indexOf(b.closest(".b"));
    if (block >= 0) removeBlock("ksmd_web_remove_block", block);
  });

  // Removes a whole block through an action, and shows the caret on the block that takes its
  // place (`remove_whole` in `ksmd/edit/editor.kspl`). The focus comes back without a scroll:
  // a focused document would otherwise jump to its top.
  function removeBlock(name, block) {
    ks.root.focus({ preventScroll: true });
    const r = ks.act(name, block);
    caretIntoSight();
    return r;
  }

  // Scrolls the window, as little as it can, so the place `r` stands in sight, clear of the bars
  // (`scroll-padding` in `page.css`). With `middle`, a place out of sight comes to the window's middle.
  function intoSight(r, middle = false) {
    const page = document.documentElement;
    const [top, right, bottom, left] = ["Top", "Right", "Bottom", "Left"]
      .map((side) => parseFloat(getComputedStyle(page)[`scrollPadding${side}`]));
    const by = (before, after) => (before < 0 ? before : Math.max(after, 0));
    const down = by(r.top - top, r.bottom - page.clientHeight + bottom);
    window.scrollBy(by(r.left - left, r.right - page.clientWidth + right),
      down !== 0 && middle ? (r.top + r.bottom - page.clientHeight) / 2 : down);
  }

  function caretIntoSight() {
    const s = window.getSelection();
    const n = s.focusNode;
    if (ks.inTable() || s.rangeCount === 0 || !ks.root.contains(n)) return;
    const at = document.createRange();
    at.setStart(n, s.focusOffset);
    // On an empty line the browser gives a caret no place, and the line's break has it.
    if (at.getClientRects().length === 0) {
      if (s.focusOffset < (n.data || "").length) at.setEnd(n, s.focusOffset + 1);
      else at.selectNode(n.childNodes[Math.min(s.focusOffset, n.childNodes.length - 1)] || n.nextSibling || n);
    }
    intoSight(at.getBoundingClientRect());
  }

  // A link opens in a tab of its own, on Ctrl+click (Cmd+click on a Mac), and in Read-only on a
  // plain click too, as in Word. **It never leads this tab away**: the unsaved edits and the
  // token live here. A link to a `#place` goes to the heading, table or image of that name.
  ks.root.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest("a[href]");
    if (!a) return;
    e.preventDefault();
    if (!(e.ctrlKey || e.metaKey || ks.readOnly)) return;
    if (a.getAttribute("href").startsWith("#")) {
      // A heading, a table or an image it names: the page goes there.
      const to = ks.settings.target(a.getAttribute("href"));
      if (to) to.scrollIntoView({ block: "start" });
      else ks.say(`No heading, table or image named ${a.getAttribute("href").slice(1)} stands in the document.`);
      return;
    }
    window.open(a.href, "_blank", "noopener,noreferrer");
  });

  // The page's block elements, in the model's order; the gap element is not a block.
  const blocks = () => Array.from(ks.root.children).filter((e) => !e.classList.contains("gap"));
  const items = (list) => Array.from(list.children).filter((e) => !e.classList.contains("gap"));

  // The text of a unit as the model counts it: a hard break is "\n", a placeholder nothing.
  function unitText(el) {
    let text = "";
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n.nodeType === Node.TEXT_NODE) text += n.data;
      else if (n.nodeName === "BR" && !n.dataset.ph) text += "\n";
    }
    return text;
  }

  // The element around a node that matches `selector`, inside the document. Anything shown from an
  // included file answers as the include's own block.
  function closest(node, selector) {
    let el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    const box = el ? el.closest(".include") : null;
    if (box && ks.root.contains(box)) {
      el = box;
      while (el.parentElement && el.parentElement !== ks.root) el = el.parentElement;
      return el.matches(selector) ? el : null;
    }
    const found = el ? el.closest(selector) : null;
    return found && ks.root.contains(found) && found !== ks.root ? found : null;
  }

  // The spot of a place on the page, or null outside the document.
  function spotAt(node, offset) {
    if (!node || !ks.root.contains(node)) return null;
    const gap = closest(node, ".gap");
    if (gap) return gap.spot.slice();
    const u = closest(node, ".u");
    if (u) {
      const li = u.classList.contains("li");
      const block = blocks().indexOf(li ? u.parentElement : u);
      const item = li ? items(u.parentElement).indexOf(u) : 0;
      const r = document.createRange();
      r.setStart(u, 0);
      r.setEnd(node, offset);
      const before = r.cloneContents();
      const breaks = before.querySelectorAll("br:not([data-ph])").length;
      return [ks.SPOT.TEXT, block, item, u8len(before.textContent) + breaks];
    }
    const b = closest(node, ".b");
    if (b) return [ks.SPOT.BLOCK_GAP, blocks().indexOf(b), 0, 0];
    // Between blocks: `offset` counts the root's children, the gap element among them.
    const kids = Array.from(ks.root.childNodes).slice(0, offset);
    return [1, kids.filter((k) => k.nodeType === Node.ELEMENT_NODE && !k.classList.contains("gap"))
      .length, 0, 0];
  }

  // The page place of `bytes` into a unit's text.
  function pointIn(el, bytes) {
    let left = bytes;
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n.nodeType === Node.TEXT_NODE) {
        const len = u8len(n.data);
        if (left <= len) return { node: n, offset: u16At(n.data, left) };
        left -= len;
      } else if (n.nodeName === "BR") {
        const at = { node: n.parentNode, offset: Array.prototype.indexOf.call(n.parentNode.childNodes, n) };
        if (n.dataset.ph || left === 0) return at;
        left -= 1;
      }
    }
    return { node: el, offset: el.childNodes.length };
  }

  function removeGap() {
    for (const g of ks.root.querySelectorAll(".gap")) g.remove();
  }

  // The element that shows a gap: an empty line of the kind a block typed there takes.
  function makeGap(spot, style) {
    let el;
    if (style.k === ks.BLOCK.HEADING) el = unit(`h${style.n}`, "gap u");
    else if (style.k === ks.BLOCK.CODE) el = unit("pre", "gap u code");
    else if (style.k === ks.BLOCK.LIST) {
      el = itemEl(style.d, style.o === 1, style.o ? "#" : "•");
      el.classList.add("gap");
    } else el = unit("p", "gap u");
    placeholder(el);
    el.spot = spot.slice();
    const all = blocks();
    if (spot[0] === ks.SPOT.ITEM_GAP && all[spot[1]]) {
      const list = all[spot[1]];
      list.insertBefore(el, items(list)[spot[2]] || null);
    } else {
      ks.root.insertBefore(el, all[spot[1]] || null);
    }
    return el;
  }

  // The page place of a spot in text, or of the gap before a block, where no gap element stands.
  function pointOf(spot) {
    const b = blocks()[spot[1]];
    if (spot[0] === ks.SPOT.BLOCK_GAP) {
      const kids = ks.root.childNodes;
      return { node: ks.root, offset: b ? Array.prototype.indexOf.call(kids, b) : kids.length };
    }
    if (!b) return { node: ks.root, offset: ks.root.childNodes.length };
    const u = b.classList.contains("list") ? items(b)[spot[2]] : b;
    return pointIn(u || b, spot[3]);
  }

  // Draws no caret while the person works in a table: no gap, and no selection in the text.
  function hideCaret() {
    removeGap();
    const s = window.getSelection();
    if (s.rangeCount > 0 && ks.root.contains(s.focusNode) && !closest(s.focusNode, ".table")) {
      s.removeAllRanges();
    }
  }
  ks.placeHooks.push(() => {
    if (ks.where === "cell") hideCaret();
  });

  // Shows the model's selection on the page, or no caret while the person works in a table.
  // With `caret` false, only a gap the selection stands in is drawn, and the page's selection
  // stays where it is, as in a bar that holds the focus (`ks.redraw`).
  // Caution: **A selection from or to a gap shows whole on the page**, as Select All makes over a
  // table at either end. Shown as a caret alone, it was lost at the next key, which reads the
  // page's selection back (`ks.sync`). An anchor in a list's gap shows at the focus.
  function showSelection(sel, caret = true) {
    if (ks.inTable()) return hideCaret();
    removeGap();
    const s = window.getSelection();
    const same = sel.a.every((v, i) => v === sel.f[i]);
    const anchor = (f) => (same || sel.a[0] === ks.SPOT.ITEM_GAP ? f : pointOf(sel.a));
    if (sel.f[0] !== ks.SPOT.TEXT) {
      const g = makeGap(sel.f, sel.g);
      if (!caret) return;
      const a = anchor({ node: g, offset: 0 });
      s.setBaseAndExtent(a.node, a.offset, g, 0);
      return;
    }
    if (!caret) return;
    const f = pointOf(sel.f);
    const a = anchor(f);
    s.setBaseAndExtent(a.node, a.offset, f.node, f.offset);
  }

  // A block drawn from its JSON, which it keeps, so `apply` can tell whether it shows the same.
  function drawn(b, json = JSON.stringify(b)) {
    const el = render(b);
    el.drawnFrom = json;
    return el;
  }

  // Puts an action's result on the page: the changed blocks and the other tables. The selection
  // follows once the page has found the chosen cell again (`ks.act`).
  // **A table whose JSON is the one it was drawn from stays as it is**, and one where only cells
  // changed has those cells drawn again in place (`update` in `table.js`). An edit to one table
  // sends every table, since its values can reach them all. Drawing and laying out each again
  // took most of an edit's time: in a table of 1,000 rows, 0.4 s for each value entered.
  // Only where a block was drawn anew, or a column's width changed, are the first columns pinned
  // again (`pin` in `table.js`): it reads the layout of the whole page, which costs time in
  // proportion to its size.
  function apply(r) {
    removeGap();
    let fresh = false;
    const kept = [];
    // A table in place shows its new JSON in the cells that changed; any other block, or a table
    // whose rows, columns or settings changed, is drawn anew.
    const show = (old, b, json = JSON.stringify(b)) => {
      if (b.k !== ks.BLOCK.TABLE && old.drawnFrom === json) return;
      if (b.k === ks.BLOCK.TABLE && old.classList.contains("table") && (old.drawnFrom === json || ks.table.update(old, b))) {
        old.drawnFrom = json;
        kept.push(old);
        return;
      }
      old.replaceWith(drawn(b, json));
      fresh = true;
    };
    // An open cell keeps its box in the table drawn again (`redrawn` in `cellbox.js`).
    ks.table.redrawn(() => {
      const all = blocks();
      const end = all.length - r.tail;
      const next = all[end] || null;
      if (end - r.from === r.blocks.length) {
        r.blocks.forEach((b, k) => show(all[r.from + k], b));
      } else {
        // **A block drawn from the same JSON is kept and moved into place**, so a file read
        // again shows only what changed in it, at the same scroll (`load` with `late`).
        const spare = new Map();
        for (let i = r.from; i < end; i++) {
          const key = all[i].drawnFrom;
          if (!spare.has(key)) spare.set(key, []);
          spare.get(key).push(all[i]);
        }
        for (const b of r.blocks) {
          const json = JSON.stringify(b);
          const same = spare.has(json) ? spare.get(json).shift() : undefined;
          if (same && same.parentNode) {
            ks.root.insertBefore(same, next);
            if (b.k === ks.BLOCK.TABLE) kept.push(same);
          } else {
            ks.root.insertBefore(drawn(b, json), next);
            fresh = true;
          }
        }
        for (const list of spare.values()) for (const el of list) el.remove();
      }
      for (const [i, b] of r.tables) {
        const old = blocks()[i];
        const json = JSON.stringify(b);
        if (old && old.drawnFrom !== json) show(old, b, json);
      }
    });
    ks.settings.apply();
    const moved = fresh || kept.some((wrap) => !wrap.laid);
    // The widths are laid out before the first column is pinned beside the row numbers.
    ks.sizes.layAll();
    if (moved) ks.table.pin();
  }

  ks.view = { apply, showSelection, spotAt, pointIn, unitText, blocks, items, closest, u8len, u16At,
    removeButton, removeBlock, intoSight, caretIntoSight, togglePrint };
}
