// ksmd page: a range of chosen cells, and what acts on it. The range runs from the chosen cell
// (`ks.cell`) to a far corner. Shift+click, Shift and an arrow key, and a press on a row number or a
// column letter choose one; Shift there reaches from the chosen cell.
// The range keeps to the identities of its rows and columns, as a formula's range does, so it stays
// on its cells when the table is shown again or has rows added above. A sort that takes its rows
// apart leaves it at its places.
// Delete clears the range, Ctrl+D fills it down and Ctrl+R right, and the handle at its corner
// fills it by a drag. A copy puts its shown values on the clipboard as tab-separated rows, and a
// paste of such rows fills cells from its corner. Beside them a copy puts the cells as ksmd pastes
// them, with their formulas (`paste.js`). A cut puts them there too, and its cells wait for a
// paste that moves them (`cut.js`). Each is one action.
// Delete, a look and a fill act on the cells in sight alone: a row a filter hides, or a row or a
// column a closed group hides, is left as it is. A copy leaves out the hidden rows, as in Excel. A
// cut over a hidden line is refused, since the paste would move cells the person cannot see.
// The whole table, names and all, is chosen by Ctrl+A twice, by the corner left of the column
// letters, or by Select table. It copies as ksmd's own source too, and Delete removes it.
"use strict";

function ksmdRange(ks) {
  // The far corner, { row, column } in the chosen cell's table, or null for that cell alone.
  let end = null;
  // The range by identities: { u, a, f, at, r, ids }, `a` and `f` as [row id, column id] (-1 for the
  // names), `at` the chosen cell it was taken for, `r` its places and `ids` all the table's rows.
  let kept = null;
  // The block whose whole table was chosen, or -1; choosing any other range sets it back.
  let tableChosen = -1;
  // Whole lines chosen by their row numbers or column letters: { block, rows }, or null. Choosing
  // any other range sets it back, as for the whole table.
  let linesChosen = null;

  const wrapOf = (block) => {
    const el = ks.view.blocks()[block];
    return el && el.classList.contains("table") ? el : null;
  };
  // A cell's element by its place, through the table's rows: a range can hold a whole column.
  const find = (block, row, column) => {
    const wrap = wrapOf(block);
    const t = wrap && wrap.querySelector("table");
    const tr = t && (row < 0 ? t.tHead.rows[1] : t.tBodies[0].rows[row]);
    return tr ? tr.cells[column + 1] || null : null;
  };
  // The elements marked now, so marking again clears only them.
  let marked = [];
  const size = (block) => {
    const wrap = wrapOf(block);
    return { rows: wrap.rowIds.length, columns: wrap.colIds.length };
  };

  // The data rows from `r1` to `r2` that a filter or a closed group hides, in order: the rows a
  // clear, a look, a fill and a copy leave as they are. The editor knows the hidden columns, which
  // only the file's own groups hide, and leaves them out itself.
  function hiddenRows(block, r1, r2) {
    const body = wrapOf(block).querySelector("tbody").rows;
    const out = [];
    for (let row = Math.max(0, r1); row <= r2 && row < body.length; row++) if (body[row].hidden) out.push(row);
    return out;
  }

  // The columns from `c1` to `c2` that a closed group hides, in order.
  function hiddenColumns(block, c1, c2) {
    const folded = wrapOf(block).foldedColumns || [];
    return Array.from({ length: c2 - c1 + 1 }, (_, k) => c1 + k).filter((c) => folded[c]);
  }

  // Why a cut or its paste stops: the lines of the range that are hidden. Whole rows take every
  // column along and whole columns every row, so only the other lines count; `rows` is true for
  // whole rows, false for whole columns and null for cells.
  function hiddenInCut(r, rows) {
    const [row, column] = [rows !== false && hiddenRows(r.block, r.r1, r.r2).length > 0,
      rows !== true && hiddenColumns(r.block, r.c1, r.c2).length > 0];
    if (!row && !column) return "";
    return row ? "A cut cannot pass over hidden rows. Show all rows to move the cells, or copy them instead." :
      "A cut cannot pass over hidden columns. Show them to move the cells, or copy them instead.";
  }

  // The rectangle a look, a copy, a paste or a fill acts on: the range, or the chosen cell.
  function rect() {
    const c = ks.cell;
    const e = end || c;
    return { block: c.block, r1: Math.min(c.row, e.row), c1: Math.min(c.column, e.column),
      r2: Math.max(c.row, e.row), c2: Math.max(c.column, e.column) };
  }

  function keep() {
    const c = ks.cell;
    const wrap = c && wrapOf(c.block);
    if (!wrap) {
      kept = null;
      return;
    }
    const id = (row, column) => [row < 0 ? -1 : wrap.rowIds[row], wrap.colIds[column]];
    kept = { u: wrap.u, a: id(c.row, c.column), f: end ? id(end.row, end.column) : null,
      at: { block: c.block, row: c.row, column: c.column }, r: rect(), ids: wrap.rowIds };
  }

  // Whether the rows from `a` to `f` are no longer those chosen, as after a sort: one of them
  // stands elsewhere, or another row stands among them. An added row belongs to the range.
  function apart(ids, a, f) {
    if (ids === kept.ids || String(ids) === String(kept.ids)) return false;
    const [was, chose, all] = [new Set(kept.ids), new Set(kept.ids.slice(Math.max(kept.r.r1, 0), kept.r.r2 + 1)), new Set(ids)];
    const now = new Set(ids.slice(Math.max(Math.min(a.row, f.row), 0), Math.max(a.row, f.row) + 1));
    return [...chose].some((id) => all.has(id) && !now.has(id)) || [...now].some((id) => was.has(id) && !chose.has(id));
  }

  // The cell at a place, or the nearest one where a filter or a closed group hides it.
  // **A hidden cell takes no focus**, and no key would then reach the table. The row below comes
  // first, then the row above, then the names; the column to the right, then the one to the left.
  function inSight(block, row, column) {
    if (row >= 0 && hiddenRows(block, row, row).length > 0) {
      const below = ks.table.step(block, row, 1);
      row = below < size(block).rows ? below : ks.table.step(block, row, -1);
    }
    if (wrapOf(block).foldedColumns[column]) {
      const right = ks.table.stepColumn(block, column, 1);
      column = right !== column ? right : ks.table.stepColumn(block, column, -1);
    }
    return { block, row, column };
  }

  // After the page shows an action's result: the range finds its rows and columns again. With
  // `still`, the page does not scroll to the chosen cell.
  function follow(still = false) {
    const c = ks.cell;
    const same = c && kept && c.block === kept.at.block && c.row === kept.at.row &&
      c.column === kept.at.column;
    if (same) {
      const block = ks.view.blocks().findIndex((el) => el.classList.contains("table") && el.u === kept.u);
      const wrap = block >= 0 ? ks.view.blocks()[block] : null;
      const place = (id) => {
        const row = id[0] < 0 ? -1 : wrap.rowIds.indexOf(id[0]);
        const column = wrap.colIds.indexOf(id[1]);
        return (id[0] >= 0 && row < 0) || column < 0 ? null : { row, column };
      };
      const a = wrap && place(kept.a);
      if (a) {
        let f = kept.f && place(kept.f);
        // Rows a sort took apart hold no range: it keeps its places, as in Excel, so a whole column
        // stays whole.
        if (f && apart(wrap.rowIds, a, f)) {
          const last = wrap.rowIds.length - 1;
          const down = kept.r.r1 === c.row;
          a.row = Math.min(c.row, last);
          f = { row: Math.min(down ? kept.r.r2 : kept.r.r1, last), column: f.column };
        }
        end = f;
        ks.table.chooseCell({ block, ...a });
        // A group hidden with its button can hold the chosen cell, or the whole range.
        const at = shown();
        const seen = inSight(block, at.row, at.column);
        if (seen.row !== at.row || seen.column !== at.column) {
          end = null;
          ks.table.chooseCell(seen);
        }
      } else {
        end = null;
        // The chosen cell's row or column went, as Remove row takes the last row. **The cell that
        // stands nearest takes the choice**: with none chosen the focus fell on the page, and no
        // key reached the table, Ctrl+Z among them. A table left with no data row keeps its names.
        if (wrap) {
          const s = size(block);
          ks.table.chooseCell(inSight(block, Math.min(c.row, s.rows - 1), Math.min(c.column, s.columns - 1)));
        }
      }
      // A table that went, as an undo of its insert takes it, holds no chosen cell.
      if (!wrap) ks.table.chooseCell(null);
    } else if (!c) {
      end = null;
    }
    keep();
    mark();
    // In a table with no cell open, the keys go to the chosen cell. An action that showed the
    // table again took the focus away with the old cell. A focus elsewhere, as in the find bar,
    // stays.
    const focused = document.activeElement;
    if (ks.inTable() && !ks.table.editing() &&
      (!focused || focused === document.body || focused === ks.root)) {
      focusChosen(still);
    }
  }
  ks.rendered.push(() => follow());
  // A cell closed with its text unchanged is not drawn again, and takes its frame and the keys here.
  ks.cellShut.push(() => follow(true));
  // The marks show only while the person works in the table.
  ks.placeHooks.push(mark);

  // Whether the whole table is chosen: by Select table, Ctrl+A twice or the corner, and the range
  // still holds its names and every row and column. A range that only reaches as far is cells: in a
  // table with no data rows, the names row alone covers it.
  function whole() {
    const c = ks.cell;
    if (!c || !wrapOf(c.block) || tableChosen !== c.block) return false;
    const r = rect();
    const s = size(c.block);
    return r.r1 === -1 && r.r2 === s.rows - 1 && r.c1 === 0 && r.c2 === s.columns - 1;
  }

  // The whole lines chosen by their row numbers or column letters: { block, rows, first, last },
  // while the range still holds every column of those rows, or every row of those columns.
  function lines() {
    const c = ks.cell;
    if (!c || !wrapOf(c.block) || !linesChosen || linesChosen.block !== c.block) return null;
    const r = rect();
    const s = size(c.block);
    if (linesChosen.rows) {
      const all = r.r1 >= 0 && r.c1 === 0 && r.c2 === s.columns - 1;
      return all ? { block: c.block, rows: true, first: r.r1, last: r.r2 } : null;
    }
    const all = s.rows > 0 && r.r1 === 0 && r.r2 === s.rows - 1;
    return all ? { block: c.block, rows: false, first: r.c1, last: r.c2 } : null;
  }

  // Chooses whole rows from `from` to `to`, or whole columns, as a press on their numbers or
  // letters does; the chosen cell stands in line `from`.
  function chooseLines(block, rows, from, to) {
    const s = size(block);
    const chose = rows ? set(block, from, 0, { row: to, column: s.columns - 1 }) :
      set(block, 0, from, { row: s.rows - 1, column: to });
    if (!chose) return;
    linesChosen = { block, rows };
    focusChosen();
    // The menus and the bar read the whole lines too (Group rows or columns), and `set` refreshed
    // them before the lines were known.
    if (ks.enableTable) ks.enableTable();
  }

  // Chooses the whole table, as Word's handle at a table's corner does.
  function selectTable(block) {
    const s = size(block);
    if (!set(block, -1, 0, { row: s.rows - 1, column: s.columns - 1 })) return;
    tableChosen = block;
    mark();
    focusChosen();
  }

  // The place of the cell that shows as the chosen one and holds the box for the keys. A filter or
  // a closed group can hide the chosen cell of a range, as a whole column's first one. Then it is
  // the first cell of the range in sight: a box out of sight takes no focus, and every key was lost.
  // **What reads or changes one cell asks here**, never `ks.cell`: the person sees this one chosen.
  function shown() {
    const c = ks.cell;
    const el = find(c.block, c.row, c.column);
    const folded = wrapOf(c.block).foldedColumns || [];
    if (!end || !el || (!el.parentElement.hidden && !folded[c.column])) return c;
    const r = rect();
    const row = c.row < 0 ? c.row : ks.table.step(c.block, r.r1 - 1, 1);
    const column = folded[r.c1] ? ks.table.stepColumn(c.block, r.c1, 1) : r.c1;
    return row > r.r2 || column > r.c2 ? c : { block: c.block, row, column };
  }
  const shownCell = () => {
    const at = shown();
    return find(at.block, at.row, at.column);
  };

  // Marks the range's cells and the chosen one, and puts the fill handle at the range's corner.
  // The status bar's figures follow on the next frame (`ks.status.update`). Read here, inside the
  // action, they made the browser lay the page out once more.
  function mark() {
    ks.status.update();
    for (const el of ks.root.querySelectorAll(".whole-table")) el.classList.remove("whole-table");
    for (const el of marked) {
      if (el.classList.contains("fill-handle")) el.remove();
      else {
        el.classList.remove("in-range", "chosen", "corner");
        el.removeAttribute("aria-selected");
      }
    }
    marked = [];
    const c = ks.cell;
    if (!c || !wrapOf(c.block) || ks.where !== "cell") return;
    const r = rect();
    if (end) {
      for (let row = r.r1; row <= r.r2; row++) {
        for (let column = r.c1; column <= r.c2; column++) {
          const el = find(r.block, row, column);
          if (!el) continue;
          el.classList.add("in-range");
          el.setAttribute("aria-selected", "true");
          marked.push(el);
        }
      }
    }
    const open = ks.table.editing();
    const chosen = shownCell();
    if (chosen && !open) {
      chosen.classList.add("chosen");
      chosen.setAttribute("aria-selected", "true");
      marked.push(chosen);
    }
    const corner = find(r.block, r.r2, r.c2);
    if (corner && r.r1 >= 0) handle(corner);
    if (whole()) wrapOf(c.block).classList.add("whole-table");
  }

  // Sets the range: the chosen cell, and the far corner or null. **An open cell whose text the
  // model refuses keeps the choice and the keys**, and the answer is false.
  // The whole table or lines chosen before are dropped first, and the far corner is set, since
  // choosing the cell refreshes the menus, which read them.
  function set(block, row, column, to) {
    if (ks.table.editing() && !ks.table.take("focus")) return false;
    tableChosen = -1;
    linesChosen = null;
    end = to && (to.row !== row || to.column !== column) ? to : null;
    ks.table.chooseCell({ block, row, column });
    ks.setPlace("cell");
    keep();
    mark();
    return true;
  }

  // What is chosen now, as a function that chooses it again, in the table at `block`. A place past
  // that table's last row or column stands on it.
  function hold() {
    const c = { ...ks.cell };
    const [far, lines, whole] = [end, linesChosen, tableChosen >= 0];
    return (block) => {
      const s = size(block);
      const [at, to] = [c, far].map((p) => p && { row: Math.min(p.row, s.rows - 1), column: Math.min(p.column, s.columns - 1) });
      const seen = far ? at : inSight(block, at.row, at.column);
      set(block, seen.row, seen.column, to);
      if (lines) linesChosen = { block, rows: lines.rows };
      if (whole) tableChosen = block;
      mark();
    };
  }

  // The chosen cell alone again: the one that shows as chosen. A cell opened or chosen calls it.
  // It returns that cell's place.
  function collapse() {
    const had = linesChosen;
    const at = end && ks.cell && shown();
    end = null;
    tableChosen = -1;
    linesChosen = null;
    if (at && at !== ks.cell) ks.table.chooseCell(at);
    keep();
    mark();
    if (had && ks.enableTable) ks.enableTable();
    return ks.cell;
  }

  // Caution: **Put the focus in a text box, never on the cell itself.** A cell that is not open
  // takes no text, and Windows keeps an input method off there. Its first key then went in as a
  // letter and opened the cell, and only the next was composed ("bい" for "び"). The box stands
  // over the chosen cell and shows nothing. What is typed or composed in it opens the cell, the box
  // itself becoming the open cell's input (`ks.table.openTyped`), so a composition goes on.
  function catcher(el) {
    for (const old of document.querySelectorAll(".cell-catch")) if (old.parentNode !== el) old.remove();
    let box = el.querySelector(":scope > .cell-catch");
    if (!box) {
      // The kind of box the open cell takes, since this box becomes it.
      box = ks.el(ks.table.boxKind(el), "cell-catch");
      box.tabIndex = -1;
      // A touch screen keeps its keyboard down for a cell only chosen; a double tap opens it.
      if (window.matchMedia && window.matchMedia("(hover: none)").matches) box.inputMode = "none";
      box.addEventListener("compositionstart", () => ks.table.openTyped(adopted(box), true));
      box.addEventListener("input", (e) => {
        if (!e.isComposing) ks.table.openTyped(adopted(box));
      });
      el.appendChild(box);
    }
    box.readOnly = ks.readOnly;
    // The box's name is the cell's value and address (`describe` in `table.js`). It is written
    // each time the cell takes the focus, so it never names an older value.
    const said = ks.table.describe(el);
    box.setAttribute("aria-label", said.name);
    if (said.description) box.setAttribute("aria-description", said.description);
    else box.removeAttribute("aria-description");
    return box;
  }

  // **A key can reach a box the page has just taken away.** A document's own function answers,
  // and the table is drawn again, between the press that chose a cell and the first key. The key
  // then went into the old table's box, which opened nothing, and was lost: `200` became `00`.
  // Such a box moves into the chosen cell of the table drawn again, in place of the box there, so
  // what was typed opens that cell.
  function adopted(box) {
    if (box.isConnected) return box;
    const el = ks.cell && shownCell();
    if (!el) return box;
    for (const old of document.querySelectorAll(".cell-catch")) if (old !== box) old.remove();
    el.appendChild(box);
    box.focus({ preventScroll: true });
    return box;
  }

  // Puts the focus on the chosen cell, so the keys act on it, and brings the cell into sight. With
  // `still`, the page does not scroll, as where the focus only comes back (`ks.focusBack`).
  function focusChosen(still = false) {
    const open = ks.table.editing();
    if (open) {
      open.input.focus({ preventScroll: true });
      return;
    }
    const el = ks.cell && shownCell();
    if (el) {
      const box = catcher(el);
      box.focus({ preventScroll: true });
      // A dialog left by a press took the caret, and the box takes no key without one.
      box.setSelectionRange(0, 0);
      if (!still) ks.showCell(el);
    }
  }

  // The chosen cell a key or a paste went to: the cell, through the box that holds the focus.
  const chosenOf = (t) => (t && t.classList && t.classList.contains("cell-catch") ? t.parentElement : t);

  // Reaches from the chosen cell to another, as Shift+click does.
  function reach(row, column) {
    const c = ks.cell;
    set(c.block, c.row, c.column, { row, column });
    focusChosen();
  }

  // Moves the far corner one step, as Shift and an arrow key do, from the cell at `from`.
  function extend(from, dr, dc) {
    if (!ks.cell || ks.cell.block !== from.block || ks.cell.row !== from.row ||
      ks.cell.column !== from.column) {
      set(from.block, from.row, from.column, null);
    }
    const s = size(from.block);
    const e = end || { row: from.row, column: from.column };
    // **A hidden row or column is passed over, as an arrow key alone passes it.** Stepped onto, the
    // far corner stood out of sight and the key seemed to do nothing: once for each row a filter
    // hid. Where no line shows that way, the corner stays.
    const stepped = dr ? ks.table.step(from.block, e.row, dr) : e.row;
    const row = stepped < -1 || stepped >= s.rows ? e.row : stepped;
    const column = dc ? ks.table.stepColumn(from.block, e.column, dc) : e.column;
    set(from.block, ks.cell.row, ks.cell.column, { row, column });
    focusChosen();
  }

  // Whether a cell holds a value; a column's name counts where it is not empty.
  function filled(block, row, column) {
    const wrap = wrapOf(block);
    if (row < 0) return wrap.names[column] !== "";
    const v = wrap.values[row] && wrap.values[row][column];
    return !!v && v[0] !== ks.CELL.EMPTY;
  }

  // Where Ctrl and an arrow key go from a cell, as in a spreadsheet: from a value with a value
  // beside it, to the last value before an empty cell; else to the next value; else to the table's
  // edge. The names count as the row above the first, and hidden rows and columns are passed over.
  function edge(block, row, column, dr, dc) {
    const s = size(block);
    const next = (r, c) => (dr ? [ks.table.step(block, r, dr), c] : [r, ks.table.stepColumn(block, c, dc)]);
    // The cell after [r, c], or null at the table's edge.
    const after = (r, c) => {
      const [nr, nc] = next(r, c);
      return nr >= -1 && nr < s.rows && (nr !== r || nc !== c) ? [nr, nc] : null;
    };
    let at = after(row, column);
    if (!at) return { row, column };
    // Along the values while the next holds one, or else over empty cells to the next value.
    const along = filled(block, row, column) && filled(block, ...at);
    for (let n = after(...at); n && (along ? filled(block, ...n) : !filled(block, ...at)); n = after(...n)) at = n;
    return { row: at[0], column: at[1] };
  }

  // The first and last row and column in sight, for Home, End, Ctrl+Home and Ctrl+End.
  function ends(block) {
    const s = size(block);
    const first = ks.table.step(block, -1, 1);
    const last = ks.table.step(block, s.rows, -1);
    const left = ks.table.stepColumn(block, -1, 1);
    const right = ks.table.stepColumn(block, s.columns, -1);
    return { top: first < s.rows ? first : -1, bottom: last >= 0 ? last : -1,
      left: left >= 0 ? left : 0, right: right < s.columns ? right : s.columns - 1 };
  }

  // Goes to a cell, or with `extending` moves the range's far corner there from the chosen cell, as
  // Shift with a move does.
  function goTo(c, row, column, extending) {
    if (extending) {
      reach(row, column);
      return;
    }
    collapse();
    ks.table.choose(c.block, row, column);
  }

  // A drag across cells chooses the range from the cell pressed to the cell under the pointer, as
  // in a spreadsheet. The press opens its cell as before; once the drag reaches another cell, that
  // cell closes unchanged and the range follows the pointer until the button comes up.
  // Caution: **A press inside the open cell's text box selects its text, wherever the drag goes**,
  // as in a spreadsheet's edit mode. Taken as a range's start, a selection dragged past the cell's
  // edge would close the cell under the person's hand.
  let dragFrom = null;
  ks.root.addEventListener("mousedown", (e) => {
    const el = e.target.closest && e.target.closest(".table [data-r]");
    dragFrom = null;
    if (!el || e.button !== 0 || e.shiftKey || e.detail > 1 || el.closest(".include")) return;
    if (e.target.closest(".cell-input")) return;
    const block = ks.view.blocks().indexOf(el.closest(".table"));
    dragFrom = { block, row: Number(el.dataset.r), column: Number(el.dataset.c), x: e.clientX, y: e.clientY };
  }, true);
  document.addEventListener("mousemove", (e) => {
    if (!dragFrom || (e.buttons & 1) === 0 || !ks.leftPress(e, dragFrom)) return;
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const el = under && under.closest && under.closest(".table [data-r]");
    if (!el || ks.view.blocks().indexOf(el.closest(".table")) !== dragFrom.block) return;
    const row = Number(el.dataset.r);
    const column = Number(el.dataset.c);
    if (end === null && row === dragFrom.row && column === dragFrom.column) return;
    e.preventDefault();
    if (ks.table.editing()) ks.table.take();
    set(dragFrom.block, dragFrom.row, dragFrom.column, { row, column });
  });
  document.addEventListener("mouseup", () => {
    if (dragFrom && end) focusChosen();
    dragFrom = null;
  });

  // A press on a row number chooses the row, and one on a column letter the column's data cells.
  // With Shift, the range reaches from the chosen cell's row or column.
  ks.root.addEventListener("mousedown", (e) => {
    if (!e.target.closest || e.target.closest(".include") || e.button !== 0) return;
    if (e.target.closest(".col-edge") || e.detail > 1) return;
    const corner = e.target.closest(".table thead tr:first-child > th:first-child");
    if (corner) {
      e.preventDefault();
      selectTable(ks.view.blocks().indexOf(corner.closest(".table")));
      return;
    }
    const head = e.target.closest(".table th.row-number, .table th.letter");
    if (!head) return;
    e.preventDefault();
    // **Read the place before the open cell closes**: a rename draws the table again, and `head`
    // then stands in no document.
    const block = ks.view.blocks().indexOf(head.closest(".table"));
    ks.table.take();
    const s = size(block);
    const was = e.shiftKey && ks.cell && ks.cell.block === block ? ks.cell : null;
    if (head.classList.contains("row-number")) {
      const row = head.parentElement.sectionRowIndex;
      chooseLines(block, true, was ? Math.max(0, was.row) : row, row);
    } else {
      const column = head.cellIndex - 1;
      if (s.rows === 0) return;
      chooseLines(block, false, was ? was.column : column, column);
    }
  });

  // The keys on a chosen cell that is not open: the range, Delete, the fills, undo, a line through,
  // and opening a cell.
  ks.root.addEventListener("keydown", (e) => {
    const el = chosenOf(e.target);
    if (!el || !el.matches || !el.matches(".table [data-r]") || el.closest(".include") || !ks.cell) return;
    if (ks.imeKey(e)) return;
    let c = ks.cell;
    const mod = e.ctrlKey || e.metaKey;
    const steps = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (steps[e.key] && mod && !e.altKey) {
      // Ctrl and an arrow key go to the edge of the values, with Shift the range reaches it; each
      // starts from the range's far corner, as in Excel.
      e.preventDefault();
      const from = e.shiftKey && end ? end : shown();
      const to = edge(c.block, from.row, from.column, ...steps[e.key]);
      goTo(c, to.row, to.column, e.shiftKey);
    } else if ((e.key === "Home" || e.key === "End") && !e.altKey) {
      // Home goes to the row's first column and End to its last; with Ctrl, to the first data cell
      // under the names, and to the last row's last cell. Shift reaches there.
      e.preventDefault();
      const from = e.shiftKey && end ? end : shown();
      const t = ends(c.block);
      const home = e.key === "Home";
      if (mod) {
        if (home) goTo(c, t.top, t.left, e.shiftKey);
        else goTo(c, t.bottom, t.right, e.shiftKey);
      } else {
        goTo(c, from.row, home ? t.left : t.right, e.shiftKey);
      }
    } else if (e.key === " " && !e.altKey && e.shiftKey !== mod) {
      // Shift+Space chooses the rows the range spans, and Ctrl+Space its columns, as in Excel.
      // The names are no data row: Shift+Space there chooses them alone.
      e.preventDefault();
      const r = rect();
      const s = size(c.block);
      if (mod) {
        if (s.rows > 0) chooseLines(c.block, false, c.column, c.column === r.c1 ? r.c2 : r.c1);
      } else if (c.row < 0) {
        set(c.block, -1, 0, { row: -1, column: s.columns - 1 });
        focusChosen();
      } else {
        const top = Math.max(r.r1, 0);
        chooseLines(c.block, true, c.row, c.row === top ? r.r2 : top);
      }
    } else if (steps[e.key] && e.shiftKey && !mod && !e.altKey) {
      e.preventDefault();
      extend(c, ...steps[e.key]);
    } else if (steps[e.key] && !mod && !e.altKey) {
      e.preventDefault();
      c = collapse();
      const [dr, dc] = steps[e.key];
      ks.table.choose(c.block, dr ? ks.table.step(c.block, c.row, dr) : c.row,
        dc ? ks.table.stepColumn(c.block, c.column, dc) : c.column);
    } else if ((e.key === "Delete" || e.key === "Backspace") && whole()) {
      // The whole table goes, as Backspace on a table Word has selected takes it away.
      e.preventDefault();
      removeTable();
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      clear();
    } else if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "a") {
      // Ctrl+A chooses the data cells, and again the whole table with its names, as in Excel.
      e.preventDefault();
      const s = size(c.block);
      const r = rect();
      const data = r.r1 === 0 && r.r2 === s.rows - 1 && r.c1 === 0 && r.c2 === s.columns - 1;
      if (data || s.rows === 0) selectTable(c.block);
      else {
        set(c.block, 0, 0, { row: s.rows - 1, column: s.columns - 1 });
        focusChosen();
      }
    } else if (e.key === "Enter" || e.key === "Tab") {
      // Enter moves down and Tab right, Shift back, as in a spreadsheet; F2 opens the cell. Tab
      // past the last cell adds a row (`tab` in `cellbox.js`).
      e.preventDefault();
      c = collapse();
      if (e.key === "Enter") ks.table.choose(c.block, ks.table.enterRow(c.block, c.row, e.shiftKey), c.column);
      else ks.table.tab(c.block, c.row, c.column, e.shiftKey);
    } else if (mod && !e.altKey && (e.key === ";" || e.key === ":")) {
      e.preventDefault();
      ks.command(e.key === ":" ? "time" : "date");
    } else if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
      // Ctrl+K links the cell's text, as Insert, Link does. Left to the browser, it would go to
      // the browser's own search.
      e.preventDefault();
      ks.command("link");
    } else if (e.altKey && e.shiftKey && !mod && e.code === "Digit5") {
      // Alt+Shift+5 draws a line through, as in Google Sheets: the browser keeps Excel's Ctrl+5
      // for its fifth tab. Read by the key's place, since Shift makes it `%` on most layouts, so
      // the menus' keys (`menu.js`) miss it. Ctrl+B, Ctrl+I and Ctrl+U are theirs. Only on a cell:
      // in text a Mac's Option+Shift+5 types a character.
      e.preventDefault();
      ks.command("strike");
    } else if (e.altKey && !mod && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      // Alt+Right and Alt+Left resize the column, as in an open cell. Left to the browser, they
      // go back or forward a page, out of the editor.
      e.preventDefault();
      c = collapse();
      ks.sizes.widen(c.block, c.column, e.key === "ArrowRight");
    } else if (e.key === "F2") {
      e.preventDefault();
      c = collapse();
      ks.table.open(c.block, c.row, c.column);
    } else if (e.key === "Escape") {
      // Esc drops a cut first, and keeps the range, as in Excel.
      e.preventDefault();
      if (ks.cut.drop()) ks.say("");
      else if (end) collapse();
      else ks.leaveTable();
    } else if (mod && !e.altKey && (e.key.toLowerCase() === "z" || e.key.toLowerCase() === "y")) {
      // Undo and redo, as in the text: the focus stands on the cell, not in the document.
      e.preventDefault();
      ks.command(e.key.toLowerCase() === "y" || e.shiftKey ? "redo" : "undo");
    } else if (e.key.length === 1 && !mod && !e.altKey) {
      // Typing on a chosen cell opens it, and the key's text replaces its value, as in a
      // spreadsheet: the text goes into the box the focus stands in (`catcher`).
      collapse();
    }
  });

  // Clears every cell of the range in sight as one action; each cell keeps its look.
  function clear() {
    const r = rect();
    return ks.act("ksmd_web_clear_cells", r.block, r.r1, r.c1, r.r2, r.c2,
      ks.put(hiddenRows(r.block, r.r1, r.r2).join(",")));
  }

  // Fill down copies the range's top row into the rest, and fill right its left column. A range
  // of one row fills down from the cell above it in sight, and one of one column right from the
  // left. Hidden lines neither give nor take a cell, and the first in sight gives.
  function fill(down) {
    if (!ks.cell || !wrapOf(ks.cell.block)) return null;
    ks.table.take();
    const r = rect();
    let top = ks.table.step(r.block, Math.max(0, r.r1) - 1, 1);
    let left = hiddenColumns(r.block, r.c1, r.c1).length > 0 ? ks.table.stepColumn(r.block, r.c1, 1) : r.c1;
    if (down && top >= r.r2) top = ks.table.step(r.block, r.r2, -1);
    if (!down && left >= r.c2) {
      left = ks.table.stepColumn(r.block, r.c2, -1);
      if (left === r.c2) left = -1;
    }
    if (top < 0 || left < 0 || r.r2 < 0) {
      ks.say(down ? "Fill down copies a cell above the chosen ones. Choose cells below a value." :
        "Fill right copies a cell left of the chosen ones. Choose cells right of a value.");
      return null;
    }
    return ks.act("ksmd_web_fill", r.block, top, left, down ? 1 : r.r2 - top + 1,
      down ? r.c2 - left + 1 : 1, r.r2, r.c2, 0, ks.put(hiddenRows(r.block, top, r.r2).join(",")));
  }

  // The square at the range's lower right corner. A drag down or right fills the cells it reaches
  // with the range's cells, repeated, as one action.
  // It stands in the corner cell, so placing it reads no layout.
  function handle(corner) {
    const box = ks.el("span", "fill-handle");
    box.contentEditable = "false";
    box.title = "Drag down or right to fill the cells with these";
    box.addEventListener("mousedown", drag);
    corner.classList.add("corner");
    corner.appendChild(box);
    marked.push(corner, box);
  }

  function drag(e) {
    // The second press of a double-click opens the cell, as anywhere else in it (`table.js`).
    if (e.detail >= 2) return;
    e.preventDefault();
    e.stopPropagation();
    if (!ks.table.take("focus")) return;
    const from = rect();
    const anchor = { block: from.block, row: from.r1, column: from.c1 };
    let to = null;
    const move = (m) => {
      const el = document.elementFromPoint(m.clientX, m.clientY);
      const cell = el && el.closest && el.closest(".table td[data-r]");
      if (!cell || ks.view.blocks().indexOf(cell.closest(".table")) !== from.block) return;
      const row = Number(cell.dataset.r);
      const column = Number(cell.dataset.c);
      const down = row - from.r2;
      const right = column - from.c2;
      to = down > 0 && down >= right ? { row, column: from.c2 } :
        right > 0 ? { row: from.r2, column } : null;
      set(anchor.block, anchor.row, anchor.column, to || { row: from.r2, column: from.c2 });
    };
    const up = () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
      if (!to) return;
      ks.act("ksmd_web_fill", from.block, from.r1, from.c1, from.r2 - from.r1 + 1,
        from.c2 - from.c1 + 1, to.row, to.column, 1, ks.put(hiddenRows(from.block, from.r1, to.row).join(",")));
      focusChosen();
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  }

  // Copied text with every line break as a cell holds it. Windows gives CRLF, also inside a quoted
  // cell, and PowerPoint a vertical tab for Shift+Enter. Either one kept was written to the file.
  const evenBreaks = (text) => text.replace(/\r\n?|\v/g, "\n");

  // Rows of cells from text copied out of a spreadsheet: a tab between cells, a line break
  // between rows, and quotes around a cell holding either, a quote doubled inside them. Null for
  // text that is one value alone.
  // **A spreadsheet quotes only a cell that holds a tab or a line break**, so a quote that starts a
  // cell, but closes nowhere or before more of the cell's text, is that text, as in `"Best" offer`.
  function grid(text) {
    const body = evenBreaks(text).replace(/\n$/, "");
    if (!/[\t\n]/.test(body)) return null;
    const rows = [];
    let row = [];
    let field = "";
    let start = true;
    for (let i = 0; i < body.length; i++) {
      const c = body[i];
      const quoted = start && c === '"' ? quotedField(body, i) : null;
      if (quoted) {
        field = quoted.text;
        i = quoted.end;
        start = false;
      } else if (c === "\t") {
        row.push(field);
        field = "";
        start = true;
      } else if (c === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
        start = true;
      } else {
        field += c;
        start = false;
      }
    }
    row.push(field);
    rows.push(row);
    return rows;
  }

  // The quoted cell that starts at `from` in copied rows: its text and the place of its closing
  // quote. Null where that quote is missing, or where the cell's text goes on after it.
  function quotedField(body, from) {
    let text = "";
    for (let j = from + 1; j < body.length; j++) {
      if (body[j] !== '"') text += body[j];
      else if (body[j + 1] === '"') text += body[++j];
      else return [undefined, "\t", "\n"].includes(body[j + 1]) ? { text, end: j } : null;
    }
    return null;
  }

  // Pastes copied text at the range: a grid fills cells from its corner, and with `single`, one
  // value fills every cell of the range. One action; false when there is nothing to paste.
  // Caution: **A clipboard that holds a picture alone gives no text.** Taken as an empty value, it
  // cleared every chosen cell. A copied empty cell still gives its line break.
  function pasteGrid(text, single) {
    if (!ks.cell) return false;
    if (text === "") {
      ks.say("The clipboard holds no text, so no cell changed. A picture goes in the text, not in a cell.");
      return false;
    }
    let g = grid(text);
    const r = rect();
    if (!g && single) {
      const value = evenBreaks(text).replace(/\n$/, "");
      g = Array.from({ length: r.r2 - r.r1 + 1 }, () => new Array(r.c2 - r.c1 + 1).fill(value));
    }
    if (!g) return false;
    ks.table.take();
    ks.act("ksmd_web_paste_cells", r.block, r.r1, r.c1, ks.put(JSON.stringify(g)));
    return true;
  }

  // The range's shown values as tab-separated rows, as a spreadsheet takes them from the clipboard.
  // A hidden row is left out. Without `r`, the range is the chosen one.
  function copied(r = rect()) {
    const wrap = wrapOf(r.block);
    const hidden = new Set(hiddenRows(r.block, r.r1, r.r2));
    const field = (t) => (/[\t\n"]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t);
    const lines = [];
    for (let row = r.r1; row <= r.r2; row++) {
      if (row >= 0 && hidden.has(row)) continue;
      const cells = [];
      for (let column = r.c1; column <= r.c2; column++) {
        // A copy takes the number without its format, so no digit is lost.
        const v = row < 0 ? null : wrap.values[row][column];
        cells.push(field(v ? ks.filter.plain(v) : wrap.names[column]));
      }
      lines.push(cells.join("\t"));
    }
    return `${lines.join("\r\n")}\r\n`;
  }

  // The whole table as an HTML table, as Word and Excel take one from the clipboard: the names,
  // then each row in sight with its values as the table shows them.
  function html(block) {
    const wrap = wrapOf(block);
    const body = wrap.querySelector("tbody").rows;
    const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const head = wrap.names.map((n) => `<th>${esc(n)}</th>`).join("");
    const rows = wrap.values.filter((_, r) => !body[r].hidden).map((row) => `<tr>${row.map((v) => `<td>${esc(ks.filter.shown(v))}</td>`).join("")}</tr>`);
    return `<table><thead><tr>${head}</tr></thead><tbody>${rows.join("")}</tbody></table>`;
  }

  // Removes the whole table chosen, as one step; the caret takes its place.
  function removeTable() {
    const block = ks.cell.block;
    ks.table.chooseCell(null);
    end = null;
    return ks.view.removeBlock("ksmd_web_remove_table", block);
  }

  // A copy while a range is chosen, or no cell is open, takes the cells' shown values, as Excel
  // puts them where other programs read. Beside them go the cells as ksmd pastes them, formulas
  // and all (`paste.js`). The whole table also goes as ksmd's own source, which a paste in ksmd
  // takes whole, hidden rows and all, and as HTML; a cut of it removes the table. A cut of other
  // cells clears nothing: they wait, marked, for a paste that moves them (`cut.js`).
  // A cut over a hidden line is refused, and the clipboard stays as it was. Whole columns move
  // whole, so a cut of them may hold hidden rows, and one of whole rows hidden columns.
  for (const type of ["copy", "cut"]) {
    document.addEventListener(type, (e) => {
      if (ks.where !== "cell" || !ks.cell || !wrapOf(ks.cell.block)) return;
      if (e.target && e.target.nodeType === Node.ELEMENT_NODE && !ks.root.contains(e.target)) return;
      // Text chosen in the status bar, such as part of a formula, is copied as chosen.
      const s = window.getSelection();
      if (type === "copy" && s && !s.isCollapsed && ks.status.bar.contains(s.anchorNode)) return;
      if (ks.table.editing() && !end) return;
      e.preventDefault();
      const r = rect();
      const why = type === "cut" && !ks.readOnly && !whole() ? hiddenInCut(r, lines() && lines().rows) : "";
      if (why) {
        ks.say(why);
        return;
      }
      const text = copied();
      e.clipboardData.setData("text/plain", text);
      if (type === "copy") ks.pasting.copy(e.clipboardData, rect(), text);
      if (whole()) {
        e.clipboardData.setData("text/html", html(ks.cell.block));
        const source = ks.out(ks.w.ksmd_web_block_source(ks.cell.block));
        e.clipboardData.setData(KSMD_TYPE, source);
        ks.pasting.copyTable(text, source);
        if (type === "cut") removeTable();
        return;
      }
      if (type !== "cut") return;
      // In Read-only the clear is refused, and the page says why.
      if (ks.readOnly) clear();
      else ks.cut.take(rect(), lines(), text);
    });
  }

  // A paste on a chosen cell that is not open moves the cells a cut left waiting. Cells copied in
  // ksmd go in with their formulas or as values (`paste.js`), and text from elsewhere fills the
  // range.
  ks.root.addEventListener("paste", (e) => {
    const el = chosenOf(e.target);
    if (!el || !el.matches || !el.matches(".table [data-r]") || el.closest(".include")) return;
    e.preventDefault();
    e.stopPropagation();
    const text = e.clipboardData ? e.clipboardData.getData("text/plain") : "";
    if (ks.cut.paste(text, ks.pasting.values())) return;
    // A whole table copied from ksmd, pasted on a whole table chosen, goes after that table.
    if (whole() && ks.pasteTable(e.clipboardData, ks.cell.block + 1)) return;
    if (ks.pasting.paste(e.clipboardData, text)) return;
    if (!ks.tooLarge(text)) pasteGrid(text, true);
  });

  ks.handle(["fill-down", "fill-right"], (name) => fill(name === "fill-down"),
    { table: true, repeat: true });
  ks.handle("table-select", (_, c) => selectTable(c.block), { table: true });

  // The chosen cell's text as typed: a formula, a value or a column's name. While the cell is
  // open, it is what its box holds now. The formula bar shows it too (`bar.js`).
  function typed() {
    const open = ks.table.editing();
    return open ? open.input.value : ks.cellText(ks.cell.block, ks.cell.row, ks.cell.column);
  }

  // Copy formula puts the chosen cell's text as typed on the clipboard, the whole formula as
  // plain text, where Copy gives other programs its shown value, as Excel's copy does.
  ks.handle("copy-formula", () => {
    if (!ks.cell || !wrapOf(ks.cell.block)) {
      ks.say("Choose a cell to copy what was typed in it.");
      return null;
    }
    if (end) {
      ks.say("Choose one cell to copy what was typed in it.");
      return null;
    }
    ks.copyText(typed());
    return null;
  }, { table: true, direct: true, looks: true });

  ks.range = { rect, set, hold, collapse, reach, extend, evenBreaks, grid, pasteGrid, lines, chooseLines, hiddenRows,
    hiddenColumns, hiddenInCut,
    focus: focusChosen,
    shown,
    // Whether a range of more than one cell is chosen.
    any: () => !!end,
    whole,
    // A whole table as a copy of all its cells gives it, for a copy of text across it (`input.js`).
    tableText: (block) => {
      const s = size(block);
      return copied({ block, r1: -1, c1: 0, r2: s.rows - 1, c2: s.columns - 1 });
    },
    typed };
}
