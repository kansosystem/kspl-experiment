// ksmd page: filtering a table from its heading, as Excel's filter does. Each name in the heading
// row carries an arrow; pressing it opens a panel under that column. The panel holds sorting, a
// search box, the column's values each with a tick box, a condition folded away, and OK and
// Cancel.
// A filter is kept in the file (`filter` in `ksmd/model/filter.kspl`), so a document opens with
// the rows it was left with; each change is one step of undo. The file still holds every row, and
// a formula counts every row, shown or not. Each column holds one condition, and a row shows when
// it meets every column's. In Read-only a filter is the viewer's alone, and the file keeps its own.
// A row the table did not hold before shows whatever the filter says, so a row just inserted or
// pasted can be typed in, as in Excel. A row whose values change stays as it was, shown or hidden,
// so a value typed or cleared does not take its row out of sight. Each stays so until the filter
// is chosen again, changes, or the document opens again; then the filter applies to it as to
// every row.
// Typing in the search box narrows the list shown and never unticks a value. Values differing only
// in case are one value, since the matching ignores case. The row being edited stays in sight until
// the edit is taken.
// A column's dates stand in a tree, as Excel's: years, then months, then days, each folded until
// its button opens it. A year's or a month's box ticks every day under it, and shows a mix where
// only some are ticked. The column's other values stand after the tree, as a list.
"use strict";

// The most values the panel lists; past it, the panel says so.
const FILTER_LIST_CAP = 1000;

function ksmdFilter(ks) {
  // In Read-only, the conditions a viewer set, by the table's name: a Map from a column to
  // { values: Set of lower-case texts }, { out: Set of them } or { op, arg }. They stand over the
  // file's own.
  const viewed = new Map();
  // By the table's place in the model: { filter, values, shown, kept }. `filter` is the table's
  // conditions as last applied. `values` holds each row's values then, by its identity, as JSON,
  // and `shown` whether the filter showed it. `kept` holds the rows that stay as they were since
  // the filter last changed, each with whether it shows: a row added shows, and a row whose values
  // changed keeps what the filter said before.
  const seen = new Map();
  // A value in an entry: `%`, `,` and `|` written as escapes, since they separate the entries.
  const enc = (t) => t.replace(/%/g, "%25").replace(/,/g, "%2C").replace(/\|/g, "%7C");
  const dec = (t) => t.replace(/%2C/g, ",").replace(/%7C/g, "|").replace(/%25/g, "%");
  // A column's entry as the file holds it, read into a condition, or null for none.
  function condOf(entry) {
    if (!entry) return null;
    if (entry === "empty" || entry === "filled") return { op: entry, arg: "" };
    const at = entry.indexOf(":");
    const kind = entry.slice(0, at);
    const rest = entry.slice(at + 1);
    const set = () => new Set(rest.split("|").map((v) => dec(v).toLowerCase()));
    if (kind === "in") return { values: set() };
    if (kind === "out") return { out: set() };
    return { op: kind, arg: dec(rest) };
  }
  function entryOf(cond) {
    if (!cond) return "";
    if (cond.values) return `in:${Array.from(cond.values).map(enc).join("|")}`;
    if (cond.out) return `out:${Array.from(cond.out).map(enc).join("|")}`;
    if (cond.op === "empty" || cond.op === "filled") return cond.op;
    return `${cond.op}:${enc(cond.arg.toLowerCase())}`;
  }
  // A table's conditions now: the viewer's in Read-only, else the file's; null for none.
  // Caution: **A viewer's filter with no condition left is none.** Returned as an empty set, it
  // counted as a filter: Show all rows left "2 of 2 rows shown" in the status bar.
  function condsOf(wrap) {
    if (ks.readOnly && viewed.has(wrap.dataset.name)) {
      // The file read again may have lost a column the viewer filtered.
      const own = new Map([...viewed.get(wrap.dataset.name)].filter(([c]) => c < wrap.names.length));
      return own.size > 0 ? own : null;
    }
    const conds = new Map();
    (wrap.filterEntries || []).forEach((entry, c) => {
      const cond = condOf(entry);
      if (cond) conds.set(c, cond);
    });
    return conds.size > 0 ? conds : null;
  }
  // A cell's value as the table shows it. A number carries the text it shows third, written by
  // the engine, so the page has no rule of its own for a number's digits. A date in a column with
  // a date format carries that text third. The editor orders the values (`ks.compareValues`).
  const shownText = (v) => (v.length > 2 ? v[2] : v.length > 1 ? String(v[1]) : "");
  // The text without the column's format: a number in a column with a format carries it fourth.
  const plainText = (v) => (v[0] === ks.CELL.NUMBER && v.length > 3 ? v[3] : shownText(v));

  const OPS = [["is", "is"], ["not", "is not"], ["contains", "contains"], ["above", "is greater than"],
    ["below", "is less than"], ["empty", "is empty"], ["filled", "is not empty"]];

  // What stands before the number of an amount of money, as `$`, `CA$` or `CHF ` (`write_symbol` in
  // `ksmd/model/format.kspl`).
  const MONEY = /^([-+]?)(?:[a-z]{0,2}\p{Sc}|[a-z]{3}\s?)(?=\d)/iu;

  // The number a condition's value means, as JavaScript reads it or as a number format shows it
  // (`1,000`, `CA$5`, `50%`); NaN for none.
  function numberOf(typed) {
    const t = typed.trim().replace(MONEY, "$1").replace(/,(?=\d{3}(?!\d))/g, "");
    if (t.endsWith("%")) return numberOf(t.slice(0, -1)) / 100;
    return t === "" ? NaN : Number(t);
  }

  // The day a condition's value names, as the file writes it (`2026-02-01`), or "" for none. A
  // cell takes `2026/2/1` as that day too (`typed_date` in `ksmd/base/dates.kspl`).
  function dayOf(typed) {
    const m = /^(\d{4})([-/])(\d\d?)\2(\d\d?)$/.exec(typed.trim());
    return m ? `${m[1]}-${m[3].padStart(2, "0")}-${m[4].padStart(2, "0")}` : "";
  }

  function meets(cond, v) {
    const text = shownText(v).toLowerCase();
    if (cond.values) return cond.values.has(text);
    if (cond.out) return !cond.out.has(text);
    const arg = cond.arg.toLowerCase();
    // A number compares by its value and a date by its day, however the condition's was typed.
    const sign = (left, right) => Number(left > right) - Number(left < right);
    const order = () => {
      const number = v[0] === ks.CELL.NUMBER ? numberOf(cond.arg) : NaN;
      if (Number.isFinite(number)) return ks.compareNumbers(v[1], number);
      const day = v[0] === ks.CELL.DATE ? dayOf(cond.arg) : "";
      return day ? sign(v[1], day) : sign(text, arg);
    };
    switch (cond.op) {
      case "is": return text === arg;
      case "not": return text !== arg;
      case "contains": return text.includes(arg);
      // A number compares as a formula does, at the digits it shows (`ks.compareNumbers`). An
      // empty cell is neither greater nor less, as in Excel, so "is less than 100" hides it.
      case "above": return text !== "" && order() > 0;
      case "below": return text !== "" && order() < 0;
      case "empty": return text === "";
      default: return text !== "";
    }
  }

  // Hides the rows a table's conditions do not meet, marks each narrowed column's arrow, and keeps
  // how many rows are shown for the status bar.
  function apply(wrap) {
    const conds = condsOf(wrap);
    const rows = Array.from(wrap.querySelector("tbody").rows);
    const block = ks.view.blocks().indexOf(wrap);
    const open = ks.table.editing();
    const now = track(wrap, conds);
    let shown = 0;
    rows.forEach((tr, r) => {
      const id = wrap.rowIds[r];
      let ok = true;
      if (conds) for (const [c, cond] of conds) if (!meets(cond, wrap.values[r][c])) ok = false;
      if (now.kept.has(id)) ok = now.kept.get(id);
      now.shown.set(id, ok);
      // A hidden group's rows stay hidden whatever the filter shows.
      if (wrap.folded && wrap.folded[r]) ok = false;
      if (open && open.block === block && open.row === r) ok = true;
      tr.hidden = !ok;
      if (ok) shown += 1;
    });
    for (const arrow of wrap.querySelectorAll(".filter-arrow")) {
      arrow.classList.toggle("on", !!conds && conds.has(Number(arrow.dataset.c)));
    }
    // Merged columns compare the rows that show now.
    ks.merge.paint(wrap);
    // The status bar shows the count while a cell of this table is chosen.
    wrap.filterShown = conds ? { shown, all: rows.length } : null;
  }

  // What `seen` holds for a table now, `shown` still to fill: the rows it holds that it did not
  // hold when its filter last changed are kept in sight, and those whose values changed since are
  // kept as they were. A table seen for the first time since the document opened keeps none.
  // A table shown from an included file takes no edit here, so it keeps none either.
  function track(wrap, conds) {
    const filter = conds ? Array.from(conds, ([c, cond]) => `${c}=${entryOf(cond)}`).join(",") : "";
    const values = new Map();
    const now = { filter, values, shown: new Map(), kept: new Map() };
    if (wrap.included) return now;
    // A table with no filter keeps no values: no row of it hides, and a filter set later starts
    // afresh.
    wrap.rowIds.forEach((id, r) => values.set(id, conds ? JSON.stringify(wrap.values[r]) : ""));
    const was = seen.get(wrap.u);
    const same = was && was.filter === filter;
    if (same) now.kept = was.kept;
    if (was) {
      for (const [id, text] of values) {
        if (!was.values.has(id)) now.kept.set(id, true);
        else if (same && !now.kept.has(id) && was.values.get(id) !== text) now.kept.set(id, was.shown.get(id) !== false);
      }
    }
    seen.set(wrap.u, now);
    return now;
  }

  // Choosing a filter applies it to every row, those kept as they were too, as Excel's Reapply
  // does. The kept rows are forgotten before the action, and the table is filtered after it.
  // Caution: **Filter the table here, not only where it is drawn.** The same filter chosen again
  // changes no JSON, so the table is not drawn again (`apply` in `view.js`).
  function reapply(wrap) {
    const was = seen.get(wrap.u);
    if (was) was.kept = new Map();
  }
  function refilter(block, r) {
    if (r && r.ok) apply(ks.view.blocks()[block]);
    return r;
  }

  // Sets one column's condition, or none: in the file as one step, or in Read-only for the viewer.
  function set(block, column, cond) {
    const wrap = ks.view.blocks()[block];
    reapply(wrap);
    if (!ks.readOnly) return refilter(block, ks.act("ksmd_web_set_filter", block, column, ks.put(entryOf(cond))));
    const conds = new Map(condsOf(wrap) || []);
    if (cond) conds.set(column, cond);
    else conds.delete(column);
    viewed.set(wrap.dataset.name, conds);
    apply(wrap);
    return null;
  }

  function clearAll(block) {
    const wrap = ks.view.blocks()[block];
    reapply(wrap);
    if (!ks.readOnly) return refilter(block, ks.act("ksmd_web_set_filter", block, -1, ks.put("")));
    viewed.set(wrap.dataset.name, new Map());
    apply(wrap);
    return null;
  }

  // The panel open now (`ks.popup`): { el, block, column } or null.
  let panel = null;
  const close = () => panel && ks.popup.close(panel.el);

  // Opens the panel under a column's heading cell.
  function open(block, column) {
    close();
    // Where the person works now, to go back to: the cells chosen, or the text.
    const from = ks.inTable() && ks.cell.block;
    const again = ks.inTable() && ks.range.hold();
    if (!ks.range.set(block, -1, column, null)) return;
    const wrap = ks.view.blocks()[block];
    const heading = wrap.querySelector(`th.name[data-c="${column}"]`);
    const conds = condsOf(wrap);
    const cond = conds && conds.get(column);
    const el = ks.el("div", "filter-panel");
    el.setAttribute("aria-label", `Filter column ${ks.table.letters(column)}`);

    const sorts = ks.el("div", "filter-sorts");
    const up = ks.button("Sort ascending (A to Z, 0 to 9)");
    const down = ks.button("Sort descending");
    const clear = ks.button("Clear filter from this column", "filter-clear-column");
    clear.disabled = !cond;
    sorts.append(up, down, clear);
    el.appendChild(sorts);

    const search = document.createElement("input");
    search.type = "search";
    search.placeholder = "Search";
    search.setAttribute("aria-label", "Search the values");
    el.appendChild(search);

    // The column's distinct values, ignoring case, in the order the column sorts in.
    const distinct = new Map();
    for (const row of wrap.values) {
      const v = row[column];
      const key = shownText(v).toLowerCase();
      if (!distinct.has(key)) distinct.set(key, v);
    }
    const values = Array.from(distinct.entries()).sort((a, b) => ks.compareValues(a[1], b[1]));
    // Whether each value is ticked, by its key. The list shows at most FILTER_LIST_CAP values, so
    // this holds the ones it does not show as well.
    const ticked = new Map(values.map(([key, v]) => [key, !cond || meets(cond, v)]));
    // The text a search matches: a day by its whole date, `2026-01-15`, or as its format shows it.
    const searched = (key) => {
      const v = distinct.get(key);
      if (v[0] === ks.CELL.DATE) return shownText(v) === v[1] ? v[1] : `${v[1]} ${shownText(v)}`.toLowerCase();
      return key === "" ? "(blanks)" : key;
    };
    const matches = (q, key) => q === "" || searched(key).includes(q);
    // The values the search leaves in; the list shows the first FILTER_LIST_CAP of them.
    let found = values;
    const list = ks.el("div", "filter-values");
    const allBox = document.createElement("label");
    const all = document.createElement("input");
    all.type = "checkbox";
    allBox.append(all, " (Select all)");
    list.appendChild(allBox);
    // Each value's box; a box the search leaves out has `out` set.
    const boxes = [];
    const valueBox = (key, v, text) => {
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.value = key;
      box.checked = ticked.get(key);
      label.append(box, ` ${text}`);
      boxes.push(box);
      return label;
    };
    const capped = ks.el("p", "filter-capped");
    // Lists the first values `found` holds, with the boxes as `ticked` holds them.
    const fill = () => {
      boxes.length = 0;
      for (const node of Array.from(list.children)) if (node !== allBox) node.remove();
      const listed = found.slice(0, FILTER_LIST_CAP);
      const tree = dateTree(listed.filter(([, v]) => v[0] === ks.CELL.DATE), valueBox);
      if (tree) list.appendChild(tree);
      for (const [key, v] of listed) {
        if (v[0] !== ks.CELL.DATE) list.appendChild(valueBox(key, v, key === "" ? "(Blanks)" : shownText(v)));
      }
      capped.hidden = found.length <= FILTER_LIST_CAP;
      capped.textContent = `Only the first ${FILTER_LIST_CAP.toLocaleString("en")} of ${found.length.toLocaleString("en")} values are listed. Search to find the others.`;
    };
    fill();
    el.append(list, capped);

    const more = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "Condition";
    const op = document.createElement("select");
    op.setAttribute("aria-label", "Condition");
    for (const [value, label] of OPS) {
      const o = document.createElement("option");
      o.value = value;
      o.textContent = label;
      op.appendChild(o);
    }
    const arg = document.createElement("input");
    arg.type = "text";
    arg.setAttribute("aria-label", "Value of the condition");
    if (cond && cond.op) {
      more.open = true;
      op.value = cond.op;
      arg.value = cond.arg;
    }
    more.append(summary, op, arg);
    el.appendChild(more);

    const ends = ks.el("div", "filter-ends");
    const ok = ks.button("OK", "filter-ok");
    const cancel = ks.button("Cancel");
    ends.append(ok, cancel);
    el.appendChild(ends);

    // (Select all) shows whether every value the search leaves in is ticked, and ticks or unticks
    // them, listed or not; a year's or a month's box does the same for the days under it. A day in
    // a folded month still counts: folding hides it from sight, not from the filter.
    const inSight = (within) => boxes.filter((b) => !b.out && within.contains(b));
    const mark = (box, seen) => {
      const on = seen.filter((t) => t).length;
      box.checked = seen.length > 0 && on === seen.length;
      box.indeterminate = on > 0 && on < seen.length;
    };
    // The condition OK takes: open, and with its value where it needs one.
    const condition = () => more.open && (op.value === "empty" || op.value === "filled" || arg.value !== "");
    // With no value ticked no row would show, so OK waits for a tick or a condition, as in Excel.
    const takes = () => condition() || values.some(([key]) => ticked.get(key));
    const sync = () => {
      for (const node of list.querySelectorAll("[role=treeitem]")) {
        mark(node.querySelector(":scope > .tree-row input"),
          inSight(node.querySelector(":scope > .tree-kids")).map((b) => b.checked));
      }
      mark(all, found.filter(([key]) => matches(search.value.toLowerCase(), key)).map(([key]) => ticked.get(key)));
      ok.disabled = !takes();
    };
    sync();
    more.addEventListener("toggle", () => {
      sync();
      ks.popup.fit(el, list); // its lines take room from the values, so OK stays in sight
    });
    op.addEventListener("change", sync);
    arg.addEventListener("input", sync);
    list.addEventListener("change", (e) => {
      const node = e.target.closest(".tree-row") && e.target.closest("[role=treeitem]");
      if (e.target === all) {
        const q = search.value.toLowerCase();
        for (const [key] of found) if (matches(q, key)) ticked.set(key, all.checked);
        for (const b of inSight(list)) b.checked = all.checked;
      } else if (node) {
        for (const b of inSight(node.querySelector(":scope > .tree-kids"))) b.checked = e.target.checked;
      }
      for (const b of boxes) ticked.set(b.value, b.checked);
      sync();
    });
    search.addEventListener("input", () => {
      const q = search.value.toLowerCase();
      // Past the cap, the list is made again from the values the search finds, so a value past the
      // first FILTER_LIST_CAP can be found. Under it, the boxes stay, and those left out hide.
      if (values.length > FILTER_LIST_CAP) {
        found = values.filter(([key]) => matches(q, key));
        fill();
      }
      for (const b of boxes) {
        b.out = !matches(q, b.value);
        b.parentElement.hidden = b.out;
      }
      // A year or a month shows while a day under it matches, and opens while the search finds one.
      for (const node of Array.from(list.querySelectorAll("[role=treeitem]")).reverse()) {
        const kids = node.querySelector(":scope > .tree-kids");
        const left = inSight(kids).length;
        node.hidden = left === 0;
        if (q !== "") fold(node, left === 0);
      }
      sync();
    });

    const sortBy = (descending) => {
      ks.popup.close(el, true);
      ks.act("ksmd_web_sort", block, column, descending ? 1 : 0);
    };
    up.addEventListener("click", () => sortBy(false));
    down.addEventListener("click", () => sortBy(true));
    clear.addEventListener("click", () => {
      ks.popup.close(el, true);
      set(block, column, null);
    });
    cancel.addEventListener("click", () => ks.popup.close(el, true));
    const take = () => {
      if (!takes()) return;
      ks.popup.close(el, true);
      if (condition()) {
        set(block, column, { op: op.value, arg: arg.value });
      } else {
        const on = values.filter(([key]) => ticked.get(key)).map(([key]) => key);
        const off = values.filter(([key]) => !ticked.get(key)).map(([key]) => key);
        // Past the cap, a value never listed was never unticked. So the filter keeps whichever is
        // fewer: the values ticked, or those left out, which lets a value added later show.
        if (off.length === 0) set(block, column, null);
        else if (values.length <= FILTER_LIST_CAP || on.length <= off.length) set(block, column, { values: new Set(on) });
        else set(block, column, { out: new Set(off) });
      }
    };
    ok.addEventListener("click", take);
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !ks.imeKey(e) && e.target.tagName === "INPUT" &&
        e.target.type !== "checkbox") {
        e.preventDefault();
        take();
      }
    });

    // Near the window's bottom, the value list grows shorter, so OK stays in sight. Every button
    // and Esc give the choice and the focus back first, as the document's page of keys says: a
    // letter typed next went over the column's name, which the panel chose. In Read-only no
    // action gives the focus back.
    const p = { el, block, column };
    const back = () => {
      if (!again) return ks.leaveTable();
      again(from);
      return ks.range.focus(true);
    };
    ks.popup(el, "dialog", { at: heading, part: list, keep: ".filter-arrow", focus: search, back,
      onClose: () => { if (panel === p) panel = null; } });
    panel = p;
  }

  // Opens or folds a year or a month of the date tree.
  function fold(node, folded) {
    node.setAttribute("aria-expanded", String(!folded));
    node.querySelector(":scope > .tree-row .tree-twist").textContent = folded ? "\u25B8" : "\u25BE";
    node.querySelector(":scope > .tree-kids").hidden = folded;
  }

  // The tree of a column's dates, or null where it holds none: one node per year and per month,
  // folded, and a box per day made by `valueBox`. A month is named in the browser's language.
  function dateTree(dates, valueBox) {
    if (dates.length === 0) return null;
    const tree = ks.el("div", "date-tree");
    tree.setAttribute("role", "tree");
    tree.setAttribute("aria-label", "Dates by year and month");
    const node = (key, text, label) => {
      const n = document.createElement("div");
      n.setAttribute("role", "treeitem");
      n.dataset.key = key;
      const row = ks.el("div", "tree-row");
      const twist = ks.button("", "tree-twist");
      twist.tabIndex = -1;
      twist.setAttribute("aria-label", label);
      const box = document.createElement("label");
      const input = document.createElement("input");
      input.type = "checkbox";
      box.append(input, ` ${text}`);
      row.append(twist, box);
      const kids = ks.el("div", "tree-kids");
      kids.setAttribute("role", "group");
      n.append(row, kids);
      fold(n, true);
      return n;
    };
    const month = (y, m) => new Date(Date.UTC(y, m - 1, 1)).toLocaleString(navigator.language || "en",
      { month: "long", timeZone: "UTC" });
    let year = null;
    let monthNode = null;
    for (const [key, v] of dates) {
      const iso = v[1];
      const [y, m, d] = [iso.slice(0, 4), iso.slice(5, 7), iso.slice(8, 10)];
      if (!year || year.dataset.key !== y) {
        year = node(y, String(Number(y)), `Open or fold ${Number(y)}`);
        tree.appendChild(year);
        monthNode = null;
      }
      if (!monthNode || monthNode.dataset.key !== `${y}-${m}`) {
        const name = month(Number(y), Number(m));
        monthNode = node(`${y}-${m}`, name, `Open or fold ${name} ${Number(y)}`);
        year.querySelector(":scope > .tree-kids").appendChild(monthNode);
      }
      const day = valueBox(key, v, d);
      day.firstChild.dataset.date = shownText(v) === iso ? iso : `${iso} ${shownText(v)}`;
      monthNode.querySelector(":scope > .tree-kids").appendChild(day);
    }
    tree.addEventListener("click", (e) => {
      const twist = e.target.closest(".tree-twist");
      if (!twist) return;
      const n = twist.closest("[role=treeitem]");
      fold(n, n.getAttribute("aria-expanded") === "true");
    });
    // Right opens a year or a month from its box, and Left folds it, as a tree in a file manager.
    tree.addEventListener("keydown", (e) => {
      const n = e.target.closest(".tree-row") && e.target.closest("[role=treeitem]");
      if (!n || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
      e.preventDefault();
      fold(n, e.key === "ArrowLeft");
    });
    return tree;
  }

  ks.root.addEventListener("mousedown", (e) => {
    const arrow = e.target.closest && e.target.closest(".filter-arrow");
    if (!arrow || arrow.closest(".include")) return;
    e.preventDefault();
    e.stopPropagation();
    const block = ks.view.blocks().indexOf(arrow.closest(".table"));
    const column = Number(arrow.dataset.c);
    if (panel && panel.block === block && panel.column === column) close();
    else open(block, column);
  }, true);

  // Sorting stands here too: the column's panel offers it first, as Excel's does.
  ks.handle(["sort-up", "sort-down"],
    (name, c) => ks.act("ksmd_web_sort", c.block, c.column, name === "sort-down" ? 1 : 0),
    { table: true, repeat: true });
  ks.handle("filter-column", (_, c) => open(c.block, c.column), { table: true, looks: true });
  ks.handle("filter-value", (_, c) => ks.filter.only(c.block, c.row, c.column),
    { table: true, looks: true, when: (c) => c.row >= 0 });
  ks.handle("filter-clear", (_, c) => clearAll(c.block),
    { table: true, looks: true, when: (c) => ks.filter.on(c.block) });

  ks.filter = {
    apply,
    shown: shownText,
    plain: plainText,
    dayOf,
    // Shows only the rows whose value in the column is the value of that cell.
    only: (block, row, column) => {
      const v = ks.view.blocks()[block].values[row][column];
      set(block, column, { values: new Set([shownText(v).toLowerCase()]) });
    },
    on: (block) => {
      const wrap = ks.view.blocks()[block];
      return !!wrap && !!condsOf(wrap);
    },
    // Another document opened: no row of it is new.
    // The document was loaded: `late` where it is the same file read again, whose viewer's filter
    // stays. Another document's table may have the same name.
    forget: (late) => {
      seen.clear();
      if (!late) viewed.clear();
    },
    // Read-only turned on or off: the viewer's filters go, and every table shows the file's.
    readOnly: () => {
      viewed.clear();
      for (const wrap of ks.view.blocks()) if (wrap.classList.contains("table")) apply(wrap);
    },
  };
}
