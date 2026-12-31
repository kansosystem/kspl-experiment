// A table of a kspanel window's page: the page's own <table>, with a header cell for each column.
// A row is known by the key the program gave it, so a press names its row whatever rows came
// and went above it. The members are set in lib/kspanel/docs/SPEC-page.md.
// **A cell's text goes in as text**, never as markup, as every text of the program does.

export function makeTable(one, tools) {
  const id = one.id;
  // The holder scrolls where the table is larger than its room. It takes the keyboard's focus,
  // so a person without a mouse can scroll it.
  const el = tools.element("div", "table");
  el.tabIndex = 0;
  el.setAttribute("role", "region");
  const table = tools.element("table");
  const head = tools.element("tr");
  const body = tools.element("tbody");
  const top = tools.element("thead");
  top.append(head);
  table.append(top, body);
  el.append(table);
  // Each row by its key: { tr, cells, tint, off }, a cell being { el, control, caption, tint, off }.
  // A cell's own tint and `off` are kept apart from its row's, and `paint` shows the two together.
  const rows = new Map();
  // Whether a press chooses a row (`on_select`), and the chosen row's key, 0 for none. The page
  // shows a person's choice at once, and the program keeps it without sending it back.
  let selectable = false;
  let chosen = 0;

  function mark(key) {
    const was = rows.get(chosen);
    if (was) was.tr.removeAttribute("aria-selected");
    chosen = key;
    const now = rows.get(key);
    if (now) now.tr.setAttribute("aria-selected", "true");
    return now;
  }

  // The person chooses a row: the page marks it, and the program hears of another row alone.
  function choose(key) {
    if (!selectable || key === chosen || !rows.has(key)) return;
    mark(key).tr.scrollIntoView({ block: "nearest" });
    tools.send(id, "select", undefined, { row: key });
  }

  // A press anywhere in a row chooses it; a button or a drop-down in it does its own work too.
  // **A finger chooses with its tap**, since the finger that goes down may be about to scroll.
  // Taken on the way in, the choice still comes before what a button in the row does.
  const chooseAt = (e) => {
    const tr = e.target.closest && e.target.closest("tr");
    if (tr && e.button === 0) choose(Number(tr.dataset.key));
  };
  body.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch") chooseAt(e);
  });
  body.addEventListener("click", (e) => {
    if (e.pointerType === "touch") chooseAt(e);
  }, true);
  // Up and Down move the choice while the table itself has the focus, not a control in it.
  el.addEventListener("keydown", (e) => {
    if (!selectable || e.target !== el || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    const order = Array.from(body.rows, (tr) => Number(tr.dataset.key));
    const at = order.indexOf(chosen);
    const next = at < 0 ? (e.key === "ArrowDown" ? 0 : order.length - 1) :
      at + (e.key === "ArrowDown" ? 1 : -1);
    if (next < 0 || next >= order.length) return;
    e.preventDefault();
    choose(order[next]);
  });

  // The columns the program hides. A hidden column keeps its cells, so it shows again as it was.
  let hidden = new Set();
  const columnId = (column) => `w${id}c${column}`;
  const cellId = (key, column) => `w${id}k${key}c${column}`;

  function setHeaders(texts) {
    head.replaceChildren(...texts.map((text, column) => {
      const th = tools.element("th");
      th.scope = "col";
      th.id = columnId(column);
      th.textContent = text;
      th.hidden = hidden.has(column);
      return th;
    }));
  }

  // Makes a cell of its kind. A text in the first column is the row's header: a screen reader
  // says it with each other cell of the row.
  function makeCell(key, change) {
    const column = change.column;
    const heads = column === 0 && change.kind === "text";
    const td = tools.element(heads ? "th" : "td");
    if (heads) td.scope = "row";
    td.id = cellId(key, column);
    const where = { row: key, column };
    // A control is named by itself, or by its column, and then by its row's first cell.
    const others = column === 0 ? "" : ` ${cellId(key, 0)}`;
    if (change.kind === "button") {
      const button = tools.element("button");
      button.type = "button";
      button.id = `${td.id}b`;
      button.setAttribute("aria-labelledby", `${button.id}${others}`);
      button.addEventListener("click", () => tools.send(id, "press", undefined, where));
      td.append(button);
      return { el: td, control: button, caption: button, tint: "", off: false };
    }
    if (change.kind === "dropdown") {
      const select = tools.element("select");
      select.id = `${td.id}d`;
      select.setAttribute("aria-labelledby", `${columnId(column)}${others}`);
      select.replaceChildren(...change.items.map((item) => {
        const option = tools.element("option");
        option.textContent = item;
        return option;
      }));
      select.addEventListener("change", () => tools.send(id, "pick", select.selectedIndex, where));
      td.append(select);
      return { el: td, control: select, caption: select, tint: "", off: false };
    }
    return { el: td, control: null, caption: td, tint: "", off: false };
  }

  // A cell's own tint wins over its row's, and either being off switches its control off. A
  // button takes the tint too, drawn as an outline in it.
  function paint(row, cell) {
    tools.setTint(cell.caption, cell.tint || row.tint);
    if (cell.control) cell.control.disabled = cell.off || row.off;
  }

  // A row's own tint and `off`. An off row says so to a screen reader, and shows its text in the
  // colour of what cannot be used.
  function setRow(row, change) {
    if ("tint" in change) row.tint = change.tint;
    if ("off" in change) {
      row.off = change.off;
      if (row.off) row.tr.setAttribute("aria-disabled", "true");
      else row.tr.removeAttribute("aria-disabled");
    }
    for (const cell of row.cells) paint(row, cell);
  }

  function setCell(row, key, change) {
    let cell = row.cells[change.column];
    if ("kind" in change) {
      const made = makeCell(key, change);
      if (cell) cell.el.replaceWith(made.el);
      else row.tr.append(made.el);
      row.cells[change.column] = made;
      made.el.hidden = hidden.has(change.column);
      cell = made;
    }
    if ("text" in change) cell.caption.textContent = change.text;
    if ("tint" in change) cell.tint = change.tint;
    if ("off" in change) cell.off = change.off;
    paint(row, cell);
    if ("index" in change && cell.control) cell.control.selectedIndex = change.index;
  }

  function addRow(one) {
    const row = { tr: tools.element("tr"), cells: [], tint: "", off: false };
    row.tr.dataset.key = String(one.key);
    if (one.key === chosen) row.tr.setAttribute("aria-selected", "true");
    setRow(row, one);
    for (const cell of one.cells) setCell(row, one.key, cell);
    rows.set(one.key, row);
    body.append(row.tr);
  }

  // The order is the program's: every row, or else the rows gone, the new rows, the changed rows,
  // the cells.
  function hide(columns) {
    hidden = new Set(columns);
    Array.from(head.children).forEach((th, column) => { th.hidden = hidden.has(column); });
    for (const row of rows.values()) {
      row.cells.forEach((cell, column) => { cell.el.hidden = hidden.has(column); });
    }
  }

  function take(change) {
    if ("columns" in change) setHeaders(change.columns);
    if ("rows" in change) {
      rows.clear();
      body.replaceChildren();
      for (const row of change.rows) addRow(row);
    }
    for (const key of change.remove || []) {
      const row = rows.get(key);
      if (!row) continue;
      row.tr.remove();
      rows.delete(key);
    }
    for (const row of change.add || []) addRow(row);
    for (const one of change.row_changes || []) {
      const row = rows.get(one.key);
      if (row) setRow(row, one);
    }
    for (const cell of change.cells || []) {
      const row = rows.get(cell.row);
      if (row) setCell(row, cell.row, cell);
    }
    if ("hidden" in change) hide(change.hidden);
    if ("selectable" in change) {
      selectable = change.selectable;
      el.classList.toggle("selectable", selectable);
      if (selectable) table.setAttribute("role", "grid");
    }
    if ("selected" in change) mark(change.selected);
  }

  return { el, says: el, take };
}
