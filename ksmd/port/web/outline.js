// ksmd page: a table's groups of rows, shown beside the row numbers as Excel's outline is, and its
// groups of columns, shown above the column letters. Each group has a button on the line before
// it, which hides or shows its lines: − while they show, + while they are hidden. A line runs
// beside the lines of a group that shows.
// A group, and whether it is hidden, is saved in the file (`groups` on the table), so hiding one is
// a step of undo. A filter hides rows too; a row shows only when neither hides it (`filter.js`).
// Caution: **The button stands on the row above the group, never on a row of it.** A hidden row
// cannot hold the button that shows it again. Above the first data row stands the names' row; left
// of column A, the corner above the row numbers.
"use strict";

function ksmdOutline(ks) {
  // Puts an outline of class `cls` first in each heading of `heads`, and returns each one's slots:
  // one per level `groups` reach, from the outermost group in.
  function slotsFor(heads, cls, groups) {
    const deepest = Math.max(...groups.map((g) => g[3])) + 1;
    return heads.map((th) => {
      const bar = ks.el("span", cls);
      const own = [];
      for (let d = 0; d < deepest; d++) {
        const slot = ks.el("span", "outline-slot");
        bar.appendChild(slot);
        own.push(slot);
      }
      th.insertBefore(bar, th.firstChild);
      return own;
    });
  }

  // Draws the groups `groups` names into a rendered table, and notes which rows they hide.
  function draw(wrap, groups) {
    wrap.groups = groups;
    const rows = Array.from(wrap.querySelector("tbody").rows);
    wrap.folded = rows.map(() => false);
    if (groups.length === 0) return;
    const names = wrap.querySelector("thead tr:last-child > th:first-child");
    const slots = slotsFor([names, ...rows.map((tr) => tr.cells[0])], "outline", groups);
    for (const [first, last, closed, depth] of groups) {
      const span = first === last ? `row ${first + 1}` : `rows ${first + 1} to ${last + 1}`;
      const b = toggle(first, last, closed, `${closed ? "Show" : "Hide"} ${span}`);
      slots[first][depth].appendChild(b);
      for (let r = first; r <= last; r++) {
        if (closed) wrap.folded[r] = true;
        else slots[r + 1][depth].classList.add(r === last ? "outline-end" : "outline-line");
      }
    }
  }

  // Which of `count` columns the groups `cg` hide.
  function foldedColumns(cg, count) {
    const out = new Array(count).fill(false);
    for (const [first, last, closed] of cg) {
      if (closed) for (let c = first; c <= last; c++) out[c] = true;
    }
    return out;
  }

  // Draws the groups of columns `cg` names above the column letters, and hides the columns a
  // closed group holds. `foldedColumns` was worked out before the widths were drawn.
  function drawColumns(wrap, cg) {
    wrap.columnGroups = cg;
    const table = wrap.querySelector("table");
    for (const tr of table.rows) {
      for (let c = 0; c < wrap.foldedColumns.length; c++) {
        if (wrap.foldedColumns[c]) tr.cells[c + 1].classList.add("col-folded");
      }
    }
    if (cg.length === 0) return;
    const slots = slotsFor(Array.from(table.tHead.rows[0].cells), "outline-cols", cg);
    for (const [first, last, closed, depth] of cg) {
      const name = ks.table.letters;
      const span = first === last ? `column ${name(first)}` : `columns ${name(first)} to ${name(last)}`;
      const b = toggle(first, last, closed, `${closed ? "Show" : "Hide"} ${span}`);
      b.dataset.columns = "1";
      slots[first][depth].appendChild(b);
      for (let c = first; c <= last && !closed; c++) {
        slots[c + 1][depth].classList.add(c === last ? "outline-end" : "outline-line");
      }
    }
  }

  // A button that hides or shows the lines from `first` to `last`.
  function toggle(first, last, closed, title) {
    const b = ks.button(closed ? "+" : "−", "outline-toggle", title);
    b.tabIndex = -1;
    b.dataset.from = String(first);
    b.dataset.to = String(last);
    b.dataset.closed = String(closed);
    b.setAttribute("aria-label", title);
    b.setAttribute("aria-expanded", String(!closed));
    return b;
  }

  // The smallest group of table block `block`, shown in `wrap`, that holds a line, as [first,
  // last, closed, depth], or null: the one the editor takes away or hides.
  function around(block, wrap, columns, line) {
    const at = ks.w.ksmd_web_group_around(block, columns ? 1 : 0, line);
    return at < 0 ? null : (columns ? wrap.columnGroups : wrap.groups)[at];
  }
  // The hidden group that holds a line or stands right beside it, or null. **Show detail reaches it
  // from the cell in sight**: hiding a group moves the choice there, off the lines hidden.
  function hiddenBy(block, wrap, columns, line) {
    const g = around(block, wrap, columns, line);
    if (g && g[2]) return g;
    return (columns ? wrap.columnGroups : wrap.groups)
      .find(([first, last, closed]) => closed && (first === line + 1 || last === line - 1)) || null;
  }

  ks.root.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest(".outline-toggle");
    if (!b) return;
    e.preventDefault();
    // A cell whose text the editor refuses stays open, so its row must stay in sight.
    if (!ks.table.take()) return;
    const block = ks.view.blocks().indexOf(b.closest(".table"));
    ks.act("ksmd_web_group", block, b.dataset.closed === "1" ? 3 : 2, b.dataset.columns ? 1 : 0,
      Number(b.dataset.from), Number(b.dataset.to));
  });
  // A press on the button chooses no row and no cell, and does not move the caret.
  ks.root.addEventListener("mousedown", (e) => {
    if (!e.target.closest || !e.target.closest(".outline-toggle")) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);

  // Whether a group holds the chosen line: any group, or one hidden (`closed` true) or showing
  // (false). So Hide detail is greyed out where no group shows there, as Show all rows is where no
  // filter stands, and is not pressed for a message.
  const held = (columns, closed) => () => {
    const r = ks.table.range();
    const wrap = r && ks.view.blocks()[r.block];
    if (!wrap) return false;
    const line = columns ? r.c1 : Math.max(r.r1, 0);
    if (closed) return !!hiddenBy(r.block, wrap, columns, line);
    const g = around(r.block, wrap, columns, line);
    return !!g && (closed === null || !!g[2] === closed);
  };
  // **Whole lines say what is grouped, as in Excel.** With whole columns chosen by their letters,
  // Group and Ungroup act on columns, and the row commands are greyed out; whole rows chosen by
  // their numbers, the other way round. Alt+Shift+Right and Left follow the lines chosen too.
  const linesChosen = () => {
    const l = ks.range && ks.range.lines(); // the menus are enabled before `range.js` is set up
    return l ? (l.rows ? "rows" : "columns") : null;
  };
  const fits = (columns) => linesChosen() !== (columns ? "rows" : "columns");
  const act = (name) => ks.outline.act(name);
  for (const [name, columns] of [["group-rows", false], ["group-columns", true]]) {
    ks.handle(name, act, { table: true, repeat: true, when: () => fits(columns) });
  }
  for (const [name, columns, closed] of [["ungroup-rows", false, null], ["group-hide", false, false],
    ["group-show", false, true], ["ungroup-columns", true, null], ["column-group-hide", true, false],
    ["column-group-show", true, true]]) {
    const own = held(columns, closed);
    const when = name.startsWith("ungroup-") ? () => fits(columns) && own() : own;
    ks.handle(name, act, { table: true, repeat: true, when });
  }

  ks.outline = {
    draw,
    drawColumns,
    foldedColumns,
    // Groups the chosen rows or columns, takes their smallest group away, or hides or shows that
    // group. The column commands act on the chosen columns, the row commands on the chosen rows.
    act(name) {
      if (!ks.cell) {
        ks.say("Choose a cell of the table first.");
        return null;
      }
      // A row command's key on whole columns groups them, as Excel's Alt+Shift+Right does.
      const kind = linesChosen();
      if (kind === "columns" && (name === "group-rows" || name === "ungroup-rows")) {
        name = name.replace("-rows", "-columns");
      } else if (kind === "rows" && (name === "group-columns" || name === "ungroup-columns")) {
        name = name.replace("-columns", "-rows");
      }
      const r = ks.table.range();
      const columns = name.endsWith("-columns") || name.startsWith("column-group-");
      const first = columns ? r.c1 : Math.max(r.r1, 0);
      const last = columns ? r.c2 : Math.max(r.r2, 0);
      const flag = columns ? 1 : 0;
      if (name === "group-rows" || name === "group-columns") {
        return ks.act("ksmd_web_group", r.block, 0, flag, first, last);
      }
      if (name === "ungroup-rows" || name === "ungroup-columns") {
        return ks.act("ksmd_web_group", r.block, 1, flag, first, last);
      }
      const wrap = ks.view.blocks()[r.block];
      const show = name === "group-show" || name === "column-group-show";
      const g = (show ? hiddenBy : around)(r.block, wrap, columns, first);
      if (!g) {
        ks.say(columns ? "No group holds this column. Choose a column inside a group." :
          "No group holds this row. Choose a row inside a group.");
        return null;
      }
      return ks.act("ksmd_web_group", r.block, show ? 3 : 2, flag, g[0], g[1]);
    },
  };
}
