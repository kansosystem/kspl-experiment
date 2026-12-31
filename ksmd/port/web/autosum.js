// ksmd page: AutoSum, as Excel's Σ button and Alt+= give it. In one chosen cell it types a sum
// of the column above, or of the row to the left where nothing stands above, and leaves the cell
// open with the range selected, so Enter takes it and typing changes it. The range takes the
// whole column above: `sum` leaves out empty cells and text, so a gap never cuts it short and the
// names' row never joins it. With a range chosen, each column gets its total under its numbers.
"use strict";

function ksmdAutosum(ks) {
  const FUNCTIONS = { "autosum-sum": "sum", "autosum-average": "average", "autosum-count": "count",
    "autosum-max": "max", "autosum-min": "min" };
  const wrapOf = (block) => ks.view.blocks()[block];
  // What each function totals: count, max and min take dates too, as their own rules do, so a
  // column of dates finds its range; in a sum or an average a date is `#VALUE!`.
  const DATED = new Set(["count", "max", "min"]);
  const totals = (fn) => (v) => !!v && (v[0] === ks.CELL.NUMBER || (DATED.has(fn) && v[0] === ks.CELL.DATE));
  const isEmpty = (v) => !v || v[0] === ks.CELL.EMPTY;
  // The range from one cell to another, as the editor writes it (`ksmd_web_write_reference`):
  // `A1:A3`, or `A1` where both are one cell.
  const range = (c1, r1, c2, r2) => ks.out(ks.w.ksmd_web_write_reference(ks.put(""), 0, r1, c1, r2, c2));

  function one(c, fn) {
    const values = wrapOf(c.block).values;
    const isNumber = totals(fn);
    let summed = "";
    if (values.slice(0, c.row).some((row) => isNumber(row[c.column]))) {
      summed = range(c.column, 0, c.column, c.row - 1);
    } else if (values[c.row].slice(0, c.column).some(isNumber)) {
      summed = range(0, c.row, c.column - 1, c.row);
    }
    const text = `=${fn}(${summed})`;
    ks.table.openWith(c.block, c.row, c.column, text, fn.length + 2, text.length - 1);
    return null;
  }

  // The totals go in the range's last row where it is empty, or else in the row under the range,
  // which the table gains where it ends. A row under it that holds a value is never written over.
  // A hidden row is passed over, and a hidden column takes no total: neither would be seen.
  function many(r, fn) {
    const values = wrapOf(r.block).values;
    const isNumber = totals(fn);
    const first = Math.max(r.r1, 0);
    const columns = Array.from({ length: r.c2 - r.c1 + 1 }, (_, k) => r.c1 + k);
    const folded = ks.range.hiddenColumns(r.block, r.c1, r.c2);
    const empty = (at) => columns.every((c) => isEmpty(values[at][c]));
    let last = r.r2;
    while (last > first && empty(last) && ks.range.hiddenRows(r.block, last, last).length > 0) last -= 1;
    const lastEmpty = last > first && empty(last);
    const target = lastEmpty ? last : ks.table.step(r.block, last, 1);
    const end = lastEmpty ? last - 1 : r.r2;
    if (target < values.length && !empty(target)) {
      ks.say("The row under the range holds values. Choose the range with an empty row below its numbers.");
      return null;
    }
    const row = columns.map((c) => (!folded.includes(c) && values.slice(first, end + 1).some((line) => isNumber(line[c])) ?
      `=${fn}(${range(c, first, c, end)})` : ""));
    if (row.every((t) => t === "")) {
      ks.say(DATED.has(fn) ? "The range holds no numbers or dates to total." :
        "The range holds no numbers to total.");
      return null;
    }
    return ks.act("ksmd_web_paste_cells", r.block, target, r.c1, ks.put(JSON.stringify([row])));
  }

  ks.handle(["autosum-sum", "autosum-average", "autosum-count", "autosum-max", "autosum-min"],
    (name, c) => ks.autosum.run(name, c), { table: true });

  ks.autosum = {
    run(name, c) {
      const fn = FUNCTIONS[name];
      const r = ks.range.any() ? ks.range.rect() : null;
      if (r && r.r2 >= 0) return many(r, fn);
      if (r || c.row < 0) {
        ks.say("AutoSum puts a total in a row of values, not among the names.");
        return null;
      }
      return one(c, fn);
    },
  };
}
