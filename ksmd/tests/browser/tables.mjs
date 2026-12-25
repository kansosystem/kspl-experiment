// A table as a whole: selecting, copying, pasting and removing a whole table, the caret after a
// block is removed, the filter's tree of dates, a filter on more values than its panel lists, and
// the edits that change what a filter matches. Groups of columns. A number's shown digits. Each
// is driven through the browser's own input events, as `main.mjs` drives the rest, and checked by
// the saved source and its undo.
// `tables(t)` takes the driver's calls and `main.mjs`'s helpers, and returns its sections.
import { ALT, CTRL, H, SHIFT, cellAt, cellText, check, rowsShown } from "./drive.mjs";


export function tables({ page, media, js, settle, press, type, select, click, menu, load, saves, rightClick,
  openCell }) {
  const sel = () => js("JSON.stringify(ksmd.selection().f)");
  // A row's number and a column's letter, which choose the whole row or column.
  const rowNumber = (k) => `#doc tbody tr:nth-child(${k}) th.row-number`;
  const letter = (k) => `#doc thead tr:first-child th:nth-child(${k + 1})`;
  // Whether the caret's block stands inside the window, below the header.
  const caretInSight = () => js(`(() => {
    const s = window.getSelection();
    if (s.rangeCount === 0) return false;
    let r = s.getRangeAt(0).getBoundingClientRect();
    if (r.height === 0) {
      const n = s.focusNode.nodeType === 1 ? s.focusNode : s.focusNode.parentElement;
      r = n.getBoundingClientRect();
    }
    const top = document.querySelector(".top").getBoundingClientRect().bottom;
    return r.top >= top - 1 && r.bottom <= window.innerHeight + 1;
  })()`);
  const filler = Array.from({ length: 60 }, (_, k) => `Line ${k + 1}`).join("\n\n");
  const table = ':::table name="t"\n| "a" |\n| 1 |\n:::\n';

  return {
    // A whole table is chosen by Ctrl+A twice, the corner left of its letters, or Select table. It
    // copies as ksmd's own table, as tab-separated text and as HTML; it pastes after the caret's
    // paragraph with a name of its own; and it cuts and deletes as one step.
    async wholeTable() {
      const clause = (name, ref) => `:::table name="${name}" char_widths="1,2" formats=",number:2"\n` +
        `| "a" | "b" |\n| 1 | =${ref}.A1*2 |\n| 3 | =A2+1 |\n:::\n`;
      const start = `${H}Intro\n\n${clause("t", "t")}\nAfter\n`;
      await load(start);
      const ranged = () => js("document.querySelectorAll('#doc .in-range').length");
      const whole = () => js("!!document.querySelector('#doc .table.whole-table')");
      await click('#doc td[data-r="0"][data-c="0"]');
      await press("a", CTRL);
      check(await ranged() === 4 && !await whole(), "Ctrl+A in a table chooses its data cells", String(await ranged()));
      await press("a", CTRL);
      check(await ranged() === 6 && await whole(), "and Ctrl+A again the whole table, names and all");
      await press("Escape");
      await click('#doc .table thead tr:first-child th:first-child');
      check(await whole(), "a press on the corner left of the column letters chooses the whole table");
      await press("Escape");
      await click('#doc td[data-r="1"][data-c="1"]');
      await menu("table-select");
      check(await whole(), "and so does the Table menu's Select table");
      const clip = (type) => js(`(() => {
        const data = new DataTransfer();
        document.activeElement.dispatchEvent(new ClipboardEvent(${JSON.stringify(type)}, { clipboardData: data, bubbles: true, cancelable: true }));
        window.__clip = { plain: data.getData("text/plain"), html: data.getData("text/html"), own: data.getData("application/x-ksmd") };
        return window.__clip;
      })()`);
      const got = await clip("copy");
      check(got.own === `${H}${clause("t", "t")}`, "a copy carries the table as ksmd's own source", got.own);
      check(got.plain === "a\tb\r\n1\t2\r\n3\t4\r\n", "and as tab-separated rows for a spreadsheet", JSON.stringify(got.plain));
      check(/<table>[\s\S]*<th>a<\/th>[\s\S]*<td>1<\/td>/.test(got.html), "and as an HTML table for a word processor", got.html);
      await saves("a copy changes nothing", start);
      const paste = (data) => js(`(() => {
        const d = new DataTransfer();
        for (const [k, v] of Object.entries(${JSON.stringify(data)})) d.setData(k, v);
        document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true }));
      })()`);
      await click("#doc > p");
      await select(0, 0, 2);
      await paste({ "application/x-ksmd": got.own, "text/plain": got.plain });
      const pasted = `${H}Intro\n\n${clause("t_2", "t_2")}\n${clause("t", "t")}\nAfter\n`;
      await saves("a paste in prose puts the same table after the caret's paragraph, with a name of its own, " +
        "its formulas, formats and widths", pasted);
      await menu("undo");
      await saves("and one undo takes it out", start);
      // The browser's own Paste reads only the clipboard's text, so the page finds its last whole
      // table by it.
      await js(`Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
        readText: async () => window.__clip.plain } })`);
      await click("#doc > p");
      await select(0, 0, 2);
      await menu("paste");
      await saves("Edit, Paste puts the same table too, though it reads only the text", pasted);
      await js("delete navigator.clipboard");
      await menu("undo");
      await saves("and one undo takes that out", start);
      await click('#doc td[data-r="0"][data-c="0"]');
      await press("a", CTRL);
      await press("a", CTRL);
      await clip("cut");
      await saves("a cut of the whole table takes it out", `${H}Intro\n\nAfter\n`);
      check(await js("window.__clip.own") === `${H}${clause("t", "t")}`, "and leaves it on the clipboard");
      await menu("undo");
      await saves("and one undo brings it back", start);
      await click('#doc td[data-r="0"][data-c="0"]');
      await press("a", CTRL);
      await press("a", CTRL);
      await press("Delete");
      await saves("Delete on the whole table removes it", `${H}Intro\n\nAfter\n`);
      check(await sel() === "[0,1,0,0]", "and the caret takes its place", await sel());
      await menu("undo");
      await saves("in one step of undo", start);
      await click('#doc td[data-r="0"][data-c="0"]');
      await press("a", CTRL);
      await press("Delete");
      await saves("Delete on the data cells only clears them", start.replace("| 1 | =t.A1*2 |\n| 3 | =A2+1 |", "| | |\n| | |"));
      await menu("undo");
      await select(2, 0, 5);
      await paste({ "application/x-ksmd": "%ksmd 2\n\nNot a table\n", "text/plain": "Not a table" });
      await saves("clipboard text that is no ksmd table pastes as its plain text",
        `${H}Intro\n\n${clause("t", "t")}\nAfterNot a table\n`);
      // In a table with no data rows, the names row alone reaches every row and column; it is
      // still cells, not the whole table.
      const bare = `${H}Intro\n\n:::table name="e"\n| "a" |\n:::\n`;
      await load(bare);
      await click('#doc th.name[data-c="0"]');
      check(!await whole(), "a press on the name of a table with no data rows chooses the cell alone");
      await press("Delete");
      check((await js("ksmd.source()")).includes(':::table name="e"'),
        "so Delete there leaves the table in place", await js("ksmd.source()"));
      await load(bare);
      await click('#doc th.name[data-c="0"]');
      await clip("cut");
      check((await js("ksmd.source()")).includes(':::table name="e"'), "and so does a cut",
        await js("ksmd.source()"));
      await load(bare);
      await click('#doc th.name[data-c="0"]');
      await menu("table-select");
      check(await whole(), "Select table still chooses such a table whole");
      await press("Delete");
      await saves("and Delete then removes it", `${H}Intro\n`);
    },

    // A column of dates filters by a tree, as Excel's does: years, then months, then days, each with
    // a box that ticks what it holds and shows a mix. Other values stand after the tree.
    async dateFilter() {
      const rows = ["2025-11-06", "2025-11-07", "2025-12-01", "2026-01-15", '"n/a"', ""];
      const start = `${H}:::table name="d"\n| "when" |\n${rows.map((r) => (r ? `| ${r} |\n` : "| |\n")).join("")}:::\n`;
      await load(start);
      await click('#doc th.name[data-c="0"] .filter-arrow');
      const listed = (sel) => js(`Array.from(document.querySelectorAll(${JSON.stringify(sel)}))
        .filter((el) => el.offsetParent !== null).map((el) => el.dataset.key).join()`);
      check(await listed(".filter-panel [role=treeitem]") === "2025,2026",
        "a column of dates lists its years, folded", await listed(".filter-panel [role=treeitem]"));
      check(await js("Array.from(document.querySelectorAll('.filter-values > label')).map((l) => l.textContent.trim()).join()") ===
        "(Select all),n/a,(Blanks)", "and its other values after them, blanks last");
      await click('.filter-panel [data-key="2025"] > .tree-row .tree-twist');
      check(await listed(".filter-panel [role=treeitem]") === "2025,2025-11,2025-12,2026",
        "the year's button shows its months", await listed(".filter-panel [role=treeitem]"));
      check(await js("document.querySelector('.filter-panel [data-key=\"2025\"]').getAttribute('aria-expanded')") === "true",
        "and says that it is open");
      const box = (key) => `.filter-panel [data-key="${key}"] > .tree-row input`;
      const state = (key) => js(`(() => { const b = document.querySelector(${JSON.stringify(box(key))});
        return b.indeterminate ? "mixed" : b.checked ? "on" : "off"; })()`);
      await click(box("2025"));
      check(await state("2025-11") === "off" && await state("2025-12") === "off",
        "unticking the year unticks its months");
      check(await js("document.querySelector('.filter-values > label input').indeterminate"),
        "and (Select all) shows a mix");
      await click('.filter-panel [data-key="2025-11"] > .tree-row .tree-twist');
      await click('.filter-panel input[value="2025-11-06"]');
      check(await state("2025-11") === "mixed" && await state("2025") === "mixed",
        "ticking one day shows its month and year as mixed");
      await click(".filter-panel .filter-ok");
      const shown = () => rowsShown(js);
      check(await shown() === "100111", "OK shows the day ticked, the other year, the text and the blanks",
        await shown());
      await click('#doc th.name[data-c="0"] .filter-arrow');
      check(await state("2025") === "mixed", "the panel opened again shows the filter as it stands");
      await type("2026");
      check(await listed(".filter-panel [role=treeitem]") === "2026,2026-01",
        "the search box narrows the tree, and opens what it finds", await listed(".filter-panel [role=treeitem]"));
      check(await js("Array.from(document.querySelectorAll('.filter-values > label, .tree-kids > label'))" +
        ".filter((l) => l.offsetParent !== null).map((l) => l.textContent.trim()).join()") === "(Select all),15",
      "down to the day, and leaves the other values out");
      await js("(() => { const b = document.querySelector('.filter-panel input[type=search]'); b.value = ''; b.dispatchEvent(new Event('input')); })()");
      await js(`document.querySelector(${JSON.stringify(box("2026"))}).focus()`);
      await press("ArrowRight");
      check(await js("document.querySelector('.filter-panel [data-key=\"2026\"]').getAttribute('aria-expanded')") === "true",
        "Right on a year's box opens it");
      await press("ArrowLeft");
      check(await js("document.querySelector('.filter-panel [data-key=\"2026\"]').getAttribute('aria-expanded')") === "false",
        "and Left folds it again");
      await press("Escape");
      const kept = start.replace(':::table name="d"', ':::table name="d" filter="in:2025-11-06|2026-01-15|n/a|"');
      await saves("the file keeps the filter: the days ticked, the text and the blanks", kept);
      await load(kept);
      check(await shown() === "100111", "and a document opened again shows the same rows", await shown());
      // A cell's own format can show its date otherwise than the column's; the tree still sorts
      // by the day, so each year stands once.
      await load(`${H}:::table name="d"\n| "when" |\n| 2025-11-07 {format="date:yyyy/mm/dd"} |\n| 2026-01-15 |\n| 2025-12-01 |\n:::\n`);
      await click('#doc th.name[data-c="0"] .filter-arrow');
      check(await listed(".filter-panel [role=treeitem]") === "2025,2026",
        "a date in a format of its own stands in its year, which is listed once", await listed(".filter-panel [role=treeitem]"));
      await press("Escape");
    },

    // A row inserted in a filtered table keeps the filter, as in Excel. The new row shows, so it can
    // be typed in, until the filter is chosen again or the document opens again. Each way of
    // inserting a row does this, and one undo takes away the row alone.
    async insertFiltered() {
      const rows = '| 1 | "x" |\n| 2 | "y" |\n| 3 | "x" |\n';
      const table = (attrs, body = rows) => `${H}:::table name="t"${attrs}\n| "n" | "s" |\n${body}:::\n`;
      const shown = () => rowsShown(js);
      const said = () => js("document.getElementById('status').textContent");
      const paste = (text) => js(`(() => { const data = new DataTransfer();
        data.setData("text/plain", ${JSON.stringify(text)});
        document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })); })()`);
      const cut = () => js(`(() => { const data = new DataTransfer();
        document.activeElement.dispatchEvent(new ClipboardEvent("cut", { clipboardData: data, bubbles: true, cancelable: true })); })()`);
      // Each way: its name, what it does, the rows it saves, which rows show, and the steps to undo.
      const empty = "| | |\n";
      const ways = [
        ["the Table menu's Insert row below", async () => {
          await click(cellAt(0, 0));
          await click('.top-menu:has([data-cmd="row-below"]) > .menu-name');
          await click('.menubar [data-cmd="row-below"]');
        }, '| 1 | "x" |\n' + empty + '| 2 | "y" |\n| 3 | "x" |\n', "1101", 1],
        ["the right-click menu's Insert row above", async () => {
          await click(cellAt(2, 0));
          await rightClick(cellAt(2, 0));
          await click('.menu.context [data-cmd="row-above"]');
        }, '| 1 | "x" |\n| 2 | "y" |\n' + empty + '| 3 | "x" |\n', "1011", 1],
        ["a row number's right-click menu", async () => {
          await rightClick(rowNumber(3));
          await click('.menu.context [data-cmd="row-below"]');
        }, rows + empty, "1011", 1],
        ["Repeat (F4) after Insert row below", async () => {
          await click(cellAt(2, 0));
          await menu("row-below");
          await click(cellAt(2, 0));
          await press("F4");
        }, rows + empty + empty, "10111", 2],
        // The paste writes over the last row, which stays in sight as a changed row does, and adds one
        // row, which shows.
        ["a paste past the last row", async () => {
          await click(cellAt(2, 0));
          await paste('4\t"y"\n5\t"y"');
        }, '| 1 | "x" |\n| 2 | "y" |\n| 4 | "y" |\n| 5 | "y" |\n', "1011", 1],
      ];
      for (const filter of [",in:x", ",out:y"]) {
        const start = table(` filter="${filter}"`);
        for (const [how, act, body, want, steps] of ways) {
          await load(start);
          await act();
          await saves(`${how} on a table filtered by ${filter} keeps the filter in the file`,
            table(` filter="${filter}"`, body));
          check(await shown() === want, `and the rows it adds show, with the filter hiding the rest`, await shown());
          for (let k = 0; k < steps; k++) await menu("undo");
          await saves(`and undo gives back the table before it, filter and all`, start);
          check(await shown() === "101", "with the rows it showed", await shown());
        }
      }
      // The new row can be typed in, and stays in sight after its value goes in.
      await load(table(' filter=",in:x"'));
      await click(cellAt(0, 0));
      await menu("row-below");
      check(!(await said()).includes("shown again"), "the page no longer says the filter was taken away", await said());
      await click(cellAt(1, 1));
      await type("z");
      await press("Enter");
      await saves("a value typed in the new row goes in, and the filter stays",
        table(' filter=",in:x"', '| 1 | "x" |\n| | "z" |\n| 2 | "y" |\n| 3 | "x" |\n'));
      check(await shown() === "1101", "and the row stays in sight, though the filter would hide it", await shown());
      // Choosing the filter again applies it to every row, as Excel's Reapply does.
      await click('#doc th.name[data-c="1"] .filter-arrow');
      await click(".filter-panel .filter-ok");
      check(await shown() === "1001", "OK in the filter's panel applies the filter to the new row too", await shown());
      await saves("and the filter is as it was", table(' filter=",in:x"', '| 1 | "x" |\n| | "z" |\n| 2 | "y" |\n| 3 | "x" |\n'));
      await load(table(' filter=",in:x"', '| 1 | "x" |\n| | |\n| 2 | "y" |\n| 3 | "x" |\n'));
      check(await shown() === "1001", "a document opened again applies its filter to every row", await shown());
      // Insert cut rows moves rows that were there before, so the filter shows them as it did.
      await load(table(' filter=",in:x"'));
      await click(rowNumber(1));
      await cut();
      await rightClick(rowNumber(3));
      await click('.menu.context [data-cmd="row-above"]');
      await saves("Insert cut rows on a filtered table keeps the filter",
        table(' filter=",in:x"', '| 2 | "y" |\n| 1 | "x" |\n| 3 | "x" |\n'));
      check(await shown() === "011", "and the moved row shows as before, with the filter hiding the rest", await shown());
      await menu("undo");
      await saves("and one undo puts it back", table(' filter=",in:x"'));
    },

    // A filter and the edits that change what it matches: a change of number format, and a panel
    // with nothing that OK could take.
    async filterSteps() {
      const table = (attrs, rows = "| 1.5 | \"x\" |\n| 2 | \"y\" |\n") =>
        `${H}:::table name="t"${attrs}\n| "n" | "s" |\n${rows}:::\n`;
      // A value filter matches the text a format shows, so a new format takes it away.
      await load(table(' filter="in:1.5,"'));
      await click('#doc td[data-r="0"][data-c="0"]');
      await menu("format-number");
      await saves("a number format on a filtered column takes its filter away in the same step",
        table("", "| 1.5 {format=\"number:2\"} | \"x\" |\n| 2 | \"y\" |\n"));
      await menu("undo");
      await saves("and one undo brings both back", table(' filter="in:1.5,"'));
      // OK takes ticked values or a condition with its value; with neither, it waits.
      await click('#doc th.name[data-c="1"] .filter-arrow');
      await js("document.querySelectorAll('.filter-values input').forEach((b) => { b.checked = false; b.dispatchEvent(new Event('change', { bubbles: true })); })");
      const okOff = () => js("document.querySelector('.filter-panel .filter-ok').disabled");
      await click(".filter-panel summary");
      check(await okOff(), "with no value ticked, opening the condition with no value leaves OK off");
      await click(".filter-panel details input");
      await type("x");
      check(!await okOff(), "typing the condition's value lets OK be pressed");
      await press("Backspace");
      check(await okOff(), "and taking it away again turns OK off");
      await press("Enter");
      check(!!await js("document.querySelector('.filter-panel')"), "so Enter there takes nothing either");
      await js("(() => { const s = document.querySelector('.filter-panel select'); s.value = 'empty'; s.dispatchEvent(new Event('change')); })()");
      check(!await okOff(), "is empty needs no value, so OK can be pressed");
      await click(".filter-panel summary");
      check(await okOff(), "and folding the condition away turns OK off again");
      await press("Escape");
      await saves("nothing was saved", table(' filter="in:1.5,"'));
    },

    // A column with more values than the panel lists: a value never listed is never hidden, and the
    // search finds a value past the list's end.
    async manyValues() {
      const rows = Array.from({ length: 1201 }, (_, k) => `| "v${String(k + 1).padStart(4, "0")}" |\n`).join("");
      const table = (attrs) => `${H}:::table name="t"${attrs}\n| "v" |\n${rows}:::\n`;
      const hidden = () => js("Array.from(document.querySelectorAll('#doc tbody tr')).flatMap((r, k) => r.hidden ? [k + 1] : []).join()");
      const arrow = '#doc th.name[data-c="0"] .filter-arrow';
      await load(table(""));
      await click(arrow);
      check(await js("document.querySelectorAll('.filter-values input').length") === 1001,
        "the panel lists 1,000 values and (Select all)");
      await click(".filter-panel .filter-ok");
      await saves("OK with nothing changed keeps no filter", table(""));
      check(await hidden() === "", "and every row shows", await hidden());
      await click(arrow);
      await click('.filter-panel input[value="v0005"]');
      await click(".filter-panel .filter-ok");
      await saves("unticking one value keeps it as left out", table(' filter="out:v0005"'));
      check(await hidden() === "5", "and hides that value's row alone", await hidden());
      await click(arrow);
      await type("v1100");
      const found = () => js("Array.from(document.querySelectorAll('.filter-values input')).slice(1).map((b) => b.value).join()");
      check(await found() === "v1100", "the search finds a value past the 1,000th", await found());
      await click('.filter-panel input[value="v1100"]');
      await click(".filter-panel .filter-ok");
      await saves("which can be unticked too", table(' filter="out:v0005|v1100"'));
      check(await hidden() === "5,1100", "and only those two rows are hidden", await hidden());
      await click(arrow);
      check(!await js("document.querySelector('.filter-panel input[value=\"v0005\"]').checked"),
        "the panel opened again shows the value left out unticked");
      await click(".filter-values > label input");
      check(await js("(() => { const b = document.querySelector('.filter-values > label input'); return b.checked && !b.indeterminate; })()"),
        "(Select all) ticks the values left out");
      await click(".filter-values > label input");
      check(await js("document.querySelector('.filter-panel .filter-ok').disabled"),
        "and unticks every value, listed or not, so OK waits for a tick");
      await click('.filter-panel input[value="v0002"]');
      await click(".filter-panel .filter-ok");
      await saves("unticking all and ticking one keeps the one value ticked", table(' filter="in:v0002"'));
      check(await hidden() === Array.from({ length: 1201 }, (_, k) => k + 1).filter((k) => k !== 2).join(),
        "and shows its row alone");
      await menu("undo");
      await saves("one undo goes back a step", table(' filter="out:v0005|v1100"'));
    },

    // A table's filter is kept in the file, as Excel keeps it, so the document opens as it was left.
    // The column's Clear filter takes it away.
    async keptFilter() {
      const table = (attrs) => `${H}:::table name="t"${attrs}\n| "a" | "n" |\n| "pear" | 3 |\n| "fig" | 1 |\n| "Apple" | 2 |\n:::\n`;
      const shown = () => rowsShown(js);
      await load(table(""));
      await click('#doc td[data-r="1"][data-c="0"]');
      await menu("filter-value");
      await saves("Show only rows with this value saves the filter in the file", table(' filter="in:fig,"'));
      await load(table(' filter="in:fig,"'));
      check(await shown() === "010", "a document opened again shows only those rows", await shown());
      check(await js("!document.querySelector('#doc .filter-note')"), "and no line above the table counts the rows");
      await click('#doc th.name[data-c="1"] .filter-arrow');
      await click(".filter-panel summary");
      await js(`(() => { document.querySelector(".filter-panel select").value = "above";
        document.querySelector(".filter-panel details input").value = "2"; })()`);
      await click(".filter-panel .filter-ok");
      await saves("a condition is kept too, beside the values", table(' filter="in:fig,above:2"'));
      await menu("undo");
      await saves("each change of the filter is one step of undo", table(' filter="in:fig,"'));
      await click('#doc th.name[data-c="0"] .filter-arrow');
      await js("document.querySelectorAll('.filter-values input').forEach((b) => { b.checked = false; b.dispatchEvent(new Event('change', { bubbles: true })); })");
      check(await js("document.querySelector('.filter-panel .filter-ok').disabled"),
        "with no value ticked, OK cannot be pressed, as in Excel");
      await press("Escape");
      await media("print");
      check(await js("Array.from(document.querySelectorAll('#doc tbody tr')).map((r) => getComputedStyle(r).display === 'none' ? 0 : 1).join('')") === "010",
        "print shows the rows the filter shows");
      await media("");
      await click('#doc th.name[data-c="0"] .filter-arrow');
      await click(".filter-panel .filter-clear-column");
      await saves("the column's Clear filter takes the filter out of the file", table(""));
      check(await shown() === "111", "and every row shows again");
      await menu("undo");
      await menu("read-only");
      await click('#doc th.name[data-c="0"] .filter-arrow');
      await click(".filter-panel .filter-clear-column");
      check(await shown() === "111", "in Read-only, Clear filter still shows every row", await shown());
      await saves("for this viewer alone: the file keeps its own filter", table(' filter="in:fig,"'));
      await menu("read-only");
      check(await shown() === "010", "and editing again shows the file's filter", await shown());
    },

    // Cells cut stay where they are, marked, until a paste moves them, as in Excel. Rows chosen by
    // their numbers, or columns by their letters, can also go in by Insert cut rows or Insert cut
    // columns, which stand in place of Insert row above and Insert column left.
    async cutLines() {
      const start = `${H}:::table name="t"\n| "n" | "f" |\n| 1 | =A1*10 |\n| 2 | |\n| 3 | |\n| 4 | =sum(A1:A2) |\n:::\n`;
      await load(start);
      const labelOf = (cmd) => js(`(() => { const el = document.querySelector('.menu.context [data-cmd="${cmd}"]');
        return el && el.getClientRects().length > 0 ? el.querySelector(".label").textContent : ""; })()`);
      const marked = () => js("Array.from(document.querySelectorAll('#doc .cut')).map((el) => el.dataset.r + el.dataset.c).join()");
      const ranged = () => js("Array.from(document.querySelectorAll('#doc td.in-range')).map((el) => el.dataset.r + el.dataset.c).join()");
      // A cut keeps what it put on the clipboard, and a paste hands back what it is given.
      const cut = () => js(`(() => { const data = new DataTransfer();
        document.activeElement.dispatchEvent(new ClipboardEvent("cut", { clipboardData: data, bubbles: true, cancelable: true }));
        window.__cut = data.getData("text/plain"); })()`);
      const paste = (text) => js(`(() => { const data = new DataTransfer();
        data.setData("text/plain", ${text === undefined ? "window.__cut" : JSON.stringify(text)});
        document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })); })()`);
      // The browser's clipboard as a page reads it: refused, or holding text.
      const clipboard = (text) => js(`Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
        readText: async () => { if (${text === null}) throw new Error("refused"); return ${JSON.stringify(text)}; } } })`);
      const said = () => js("document.getElementById('status').textContent");
      const chooseRows = async (a, b) => {
        await click(rowNumber(a));
        await click(rowNumber(b), SHIFT);
      };
      await rightClick(rowNumber(1));
      check(await labelOf("row-above") === "Insert row above" && await labelOf("column-left") === "Insert column left",
        "with nothing cut, the menu holds Insert row above and Insert column left");
      check(await js("Array.from(document.querySelectorAll('.menu.context [data-cmd]')).slice(0, 5).map((el) => el.dataset.cmd).join()") ===
        "cut,copy,copy-formula,paste,paste-values",
      "Cut, Copy, Copy formula, Paste and Paste values stand first in the right-click menu, as in Excel");
      await press("Escape");
      await chooseRows(3, 4);
      await cut();
      check(await marked() === "20,21,30,31", "a cut of rows chosen by their numbers marks them", await marked());
      await saves("and removes nothing", start);
      await rightClick(rowNumber(1));
      check(await labelOf("row-above") === "Insert cut rows" && await labelOf("column-left") === "Insert column left",
        "Insert row above then reads Insert cut rows, in the same place, and Insert column left stays");
      await click('.menu.context [data-cmd="row-above"]');
      const moved = `${H}:::table name="t"\n| "n" | "f" |\n| 3 | |\n| 4 | =sum(A3:A4) |\n| 1 | =A3*10 |\n| 2 | |\n:::\n`;
      await saves("Insert cut rows moves them above the row, and formulas follow their rows", moved);
      check(await marked() === "", "the mark goes", await marked());
      check(await js("Array.from(new Set(Array.from(document.querySelectorAll('#doc td.in-range')).map((el) => el.dataset.r))).join()") === "0,1",
        "and the moved rows stay chosen at their new place");
      await menu("undo");
      await saves("one undo puts them back", start);
      await chooseRows(1, 2);
      await cut();
      await rightClick(rowNumber(2));
      await click('.menu.context [data-cmd="row-above"]');
      await saves("rows inserted into themselves stay where they are", start);
      check(await marked() === "00,01,10,11", "and stay cut", await marked());
      await press("Escape");
      check(await marked() === "", "Esc drops the cut", await marked());
      await rightClick(rowNumber(4));
      check(await labelOf("row-above") === "Insert row above", "and the item reads Insert row above again");
      await press("Escape");
      await chooseRows(1, 1);
      await cut();
      await click(cellAt(3, 0));
      await type("9");
      await press("Enter");
      check(await marked() === "", "any other edit drops the cut too", await marked());
      await rightClick(rowNumber(2));
      check(await labelOf("row-above") === "Insert row above", "so the item inserts an empty row again");
      await press("Escape");

      // A paste while a cut waits moves the cut cells there, and references to them follow.
      await load(start);
      await click(cellAt(0, 0));
      await click(cellAt(1, 0), SHIFT);
      await cut();
      check(await marked() === "00,10", "a cut of a range of cells marks it", await marked());
      await saves("and clears nothing", start);
      await click(cellAt(1, 1));
      await paste();
      const shifted = `${H}:::table name="t"\n| "n" | "f" |\n| | =B2*10 |\n| | 1 |\n| 3 | 2 |\n| 4 | =sum(B2:B3) |\n:::\n`;
      await saves("a paste moves the cells there, and the references to them follow", shifted);
      check(await marked() === "" && await ranged() === "11,21", "the cut ends, and the moved cells stay chosen", await ranged());
      await menu("undo");
      await saves("the move is one step of undo", start);
      await click(cellAt(2, 1));
      await paste("7");
      await saves("after the paste the cut is gone, so a paste pastes again", start.replace("| 3 | |", "| 3 | 7 |"));
      await load(start);
      await click(cellAt(0, 0));
      await cut();
      await click(cellAt(2, 1));
      await paste("9");
      await saves("text copied since in another program pastes as usual", start.replace("| 3 | |", "| 3 | 9 |"));
      check(await marked() === "", "and the cut drops", await marked());

      // Paste in the menus reads the clipboard, and acts as Ctrl+V does there.
      await load(start);
      await click(cellAt(2, 1));
      await clipboard(null);
      await menu("paste");
      check(await said() === "Press Ctrl+V to paste.", "where the browser refuses the clipboard, Paste asks for Ctrl+V", await said());
      await saves("and changes nothing", start);
      await clipboard("x\ty");
      await click(cellAt(1, 0));
      await menu("paste");
      await saves("where it reads the clipboard, Paste fills the cells as Ctrl+V does",
        start.replace("| 2 | |", '| "x" | "y" |'));
      // A spreadsheet quotes a cell only where it holds a tab or a line break, so a quote that
      // closes no such field is the cell's own text.
      await load(start);
      await clipboard('"Best" offer\t"open\n7\t8');
      await click(cellAt(1, 0));
      await menu("paste");
      await saves("a quote that starts a cell but closes no field stays in the cell's text",
        start.replace("| 2 | |\n| 3 | |", '| "\\"Best\\" offer" | "\\"open" |\n| 7 | 8 |'));
      await load(start);
      await clipboard(null);
      await click(cellAt(1, 0));
      await cut();
      await click(cellAt(2, 1));
      await menu("paste");
      await saves("with the clipboard refused, Paste still moves the cells a cut left waiting",
        start.replace("| 2 | |\n| 3 | |", "| | |\n| 3 | 2 |"));

      // Whole rows cut and pasted on a row write over it, and leave their own rows empty.
      await load(start);
      await chooseRows(3, 4);
      await cut();
      await click(cellAt(0, 1));
      await paste();
      await saves("whole rows pasted on a row take its place; references to rows written over become #REF!",
        `${H}:::table name="t"\n| "n" | "f" |\n| 3 | |\n| 4 | =sum(#REF!) |\n| | |\n| | |\n:::\n`);
      check(await js("Array.from(new Set(Array.from(document.querySelectorAll('#doc td.in-range')).map((el) => el.dataset.r))).join()") === "0,1",
        "and the rows stay chosen at their new place");

      // Cut cells move only inside their own table.
      const two = `${start}\n:::table name="s"\n| "x" |\n| 5 |\n:::\n`;
      await load(two);
      await click(cellAt(0, 0));
      await cut();
      await click('#doc .table ~ .table td[data-r="0"][data-c="0"]');
      await paste();
      check((await said()).startsWith("Cut cells move only inside their own table"), "a paste in another table is refused", await said());
      await saves("and changes nothing", two);
      await press("Escape");

      // Columns, chosen by their letters, likewise.
      const columns = `${H}:::table name="t" char_widths="1,3"\n| "a" | "b" |\n| 1 | =A1 |\n:::\n`;
      await load(columns);
      await click(letter(2));
      await menu("cut");
      check(await marked() === "-11,01", "Cut from the right-click menu on a column chosen by its letter marks it, name and all", await marked());
      await saves("and removes nothing", columns);
      await rightClick(letter(1));
      check(await labelOf("column-left") === "Insert cut columns" && await labelOf("row-above") === "Insert row above",
        "Insert column left then reads Insert cut columns, and Insert row above stays");
      await click('.menu.context [data-cmd="column-left"]');
      await saves("Insert cut columns moves it left of the column, with its name, width and references",
        `${H}:::table name="t" char_widths="3,1"\n| "b" | "a" |\n| =B1 | 1 |\n:::\n`);
      await menu("undo");
      await saves("in one step of undo", columns);
    },

    // While a formula is typed, a press on a cell writes its reference at the caret, and a drag a
    // range, as Excel's point mode does. Where no reference can go, a press ends the edit as before.
    async pointing() {
      const start = `${H}:::table name="t"\n| "a" | "b" |\n| 1 | |\n| 2 | |\n| 3 | |\n:::\n`;
      await load(start);
      const typed = () => js("(() => { const i = document.querySelector('#doc .cell-input'); return i ? i.value : null; })()");
      const framed = () => js("Array.from(document.querySelectorAll('#doc .ref-frame')).map((f) => f.dataset.cells).join()");
      const mouse = async (type, selector) => {
        const [x, y] = await js(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
          return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
        await page("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
      };
      await click(cellAt(0, 1));
      await type("=sum(");
      await mouse("mousePressed", cellAt(0, 0));
      await mouse("mouseMoved", cellAt(1, 0));
      check(await typed() === "=sum(A1:A2", "a drag after =sum( writes the range at the caret", await typed());
      check(await framed() === "0 0 0 1 0", "and frames the cells it names, as a reference typed", await framed());
      await mouse("mouseReleased", cellAt(1, 0));
      check(await framed() === "0 0 0 1 0", "the frame stays when the button comes up, as the reference does", await framed());
      await type(")");
      check(await typed() === "=sum(A1:A2)", "the cell stays open, the caret after the range", await typed());
      await press("Enter");
      const summed = start.replace("| 1 | |", "| 1 | =sum(A1:A2) |");
      await saves("Enter takes the formula", summed);
      check(await js(`document.querySelector('${cellAt(0, 1)}').textContent`) === "3", "which gives the sum");
      await click(cellAt(1, 1));
      await type("=");
      await click(cellAt(0, 0));
      check(await typed() === "=A1", "a press after = writes the cell's reference", await typed());
      await click(cellAt(2, 0));
      check(await typed() === "=A3", "a second press replaces the reference just written", await typed());
      await type("*");
      await click(cellAt(0, 0));
      check(await typed() === "=A3*A1", "after typing, a press writes a new reference", await typed());
      await press("Escape");
      await saves("Esc drops the edit as before", summed);
      await click(cellAt(2, 1));
      await type("=1+2");
      await click(cellAt(0, 0));
      check(await typed() === null, "a press when the caret stands after a number ends the edit");
      await saves("and takes the formula, as before", summed.replace("| 3 | |", "| 3 | =1+2 |"));
    },

    // Whatever removes a block, the caret takes its place: on the block after it, else on the one
    // before, else in the empty document. It stays in sight, far down a long document too.
    async removing() {
      const removes = async (what, start, act, at, typed) => {
        await load(start);
        await act();
        await settle();
        check(await sel() === at, `${what}: the caret stands where the block was`, await sel());
        check(await caretInSight(), `${what}: and the page shows it`,
          await js("String(window.scrollY)"));
        await type("X");
        await saves(`${what}: so typing goes there`, typed);
        await menu("undo");
        await menu("undo");
        await saves(`${what}: and two undos bring the block back`, start);
      };
      const chosen = async () => {
        await js("document.querySelector('#doc td[data-r=\"0\"]').scrollIntoView({ block: 'center' })");
        await click('#doc td[data-r="0"][data-c="0"]');
      };
      await removes("Remove table, with a paragraph after it", `${H}${filler}\n\n${table}\nAfter\n`,
        async () => {
          await chosen();
          await menu("table-remove");
        }, "[0,60,0,0]", `${H}${filler}\n\nXAfter\n`);
      await removes("Remove table, last in the document", `${H}${filler}\n\n${table}`, async () => {
        await chosen();
        await menu("table-remove");
      }, "[0,59,0,7]", `${H}${filler.replace(/Line 60$/, "Line 60X")}\n`);
      await removes("Remove table, alone in the document", `${H}${table}`, async () => {
        await chosen();
        await menu("table-remove");
      }, "[1,0,0,0]", `${H}X\n`);
      // A picture is removed by Picture, Remove, once a press has chosen it.
      const picture = (kind) => async () => {
        await js(`document.querySelector('#doc .${kind}').scrollIntoView({ block: 'center' })`);
        await click(`#doc .${kind}`);
        await menu("pic-remove");
      };
      await removes("an image's Picture, Remove", `${H}${filler}\n\n:::image src="a.png" alt="A"\n:::\n\nAfter\n`,
        picture("figure"), "[0,60,0,0]", `${H}${filler}\n\nXAfter\n`);
      await removes("an include's Picture, Remove", `${H}${filler}\n\n:::include path="b.ksmd"\n:::\n\nAfter\n`,
        picture("include"), "[0,60,0,0]", `${H}${filler}\n\nXAfter\n`);
      await removes("a chart's Picture, Remove",
        `${H}${filler}\n\n${table}\n:::chart table="t" kind="bar" labels="a" values="a"\n:::\n\nAfter\n`,
        picture("chart"), "[0,61,0,0]", `${H}${filler}\n\n${table}\nXAfter\n`);
    },
    // An arrow key past a table's last or first row leaves it for the text beside it, in sight: the
    // window does not jump to the document's top, with the contents open or shut.
    async leavingTable() {
      const rows = Array.from({ length: 80 }, (_, k) => `| ${k + 1} |`).join("\n");
      const long = `:::table name="t"\n| "a" |\n${rows}\n:::\n`;
      const scrolled = () => js("window.scrollY");
      const leaves = async (what, start, row, key, at) => {
        await load(start);
        const cell = `#doc [data-r="${row}"][data-c="0"]`;
        await js(`document.querySelector('${cell}').scrollIntoView({ block: "center" })`);
        await click(cell);
        const before = await scrolled();
        await press(key);
        check(await sel() === at, `${what}: the caret goes to the text beside the table`, await sel());
        if (at.startsWith("[0")) check(await js("!document.querySelector('#doc .gap')"), `${what}: and no gap stands there`);
        check(await caretInSight(), `${what}: the caret stands in sight`, String(await scrolled()));
        check(await scrolled() > before / 2, `${what}: and the window did not jump to the top`,
          `${before} to ${await scrolled()}`);
      };
      for (const panel of [false, true]) {
        const side = panel ? ", the contents open" : "";
        if (panel !== await js("!!document.querySelector('.contents') && !document.querySelector('.contents').hidden")) {
          await menu("contents");
        }
        await leaves(`Down from the last row, a heading after${side}`, `${H}${filler}\n\n${long}\n# End\n`,
          79, "ArrowDown", "[0,61,0,0]");
        await type("X");
        await saves(`typing then goes into the heading${side}`, `${H}${filler}\n\n${long}\n# XEnd\n`);
        await leaves(`Down from the last row, a paragraph after${side}`, `${H}${filler}\n\n${long}\nAfter\n`,
          79, "ArrowDown", "[0,61,0,0]");
        await leaves(`Up from the names, text above${side}`, `${H}${filler}\n\n${long}\nAfter\n`,
          -1, "ArrowUp", "[0,59,0,7]");
      }
      await menu("contents");
      await load(`${H}${filler}\n\n${long}\nAfter\n`);
      await js(`document.querySelector('#doc td[data-r="40"]').scrollIntoView({ block: "center" })`);
      await click('#doc td[data-r="40"][data-c="0"]');
      const before = await scrolled();
      await press("Escape");
      check(await js("document.activeElement === document.getElementById('doc')") && await scrolled() === before,
        "Esc on a chosen cell leaves the table, and the window stays where it was", `${before} to ${await scrolled()}`);
      await leaves("Down from the last row of a table that ends the document", `${H}${filler}\n\n${long}`,
        79, "ArrowDown", "[1,61,0,0]");
    },

    // Groups of columns hide and show from the outline above the column letters, and are saved.
    async columnGroups() {
      const body = '| "a" | "b" | "c" | "d" |\n| 1 | 2 | 3 | 4 |\n:::\n';
      const table = (groups) => `${H}:::table name="t"${groups ? ` groups="${groups}"` : ""}\n${body}`;
      const hidden = () => js("Array.from(document.querySelectorAll('#doc tbody td'))" +
        ".map((td) => (getComputedStyle(td).display === 'none' ? td.dataset.c : '')).filter(String).join(' ')");
      const toggles = () => js("Array.from(document.querySelectorAll('#doc .outline-toggle'))" +
        ".map((b) => `${b.dataset.from}-${b.dataset.to}:${b.textContent}`).join(' ')");
      await load(table("columns B-C closed"));
      check(await hidden() === "1 2" && await toggles() === "1-2:+",
        "a hidden group's columns do not show, and a + stands over the column before them",
        `${await hidden()} | ${await toggles()}`);
      await click('#doc td[data-r="0"][data-c="0"]');
      await press("ArrowRight");
      check(await js("!!document.querySelector('#doc td.chosen[data-c=\"3\"]')"),
        "a step right passes over the hidden columns");
      await click("#doc .outline-toggle");
      await saves("a press on + shows the columns, and the file keeps that", table("columns B-C"));
      check(await hidden() === "" && await toggles() === "1-2:\u2212",
        "a group that shows has a \u2212 over the column before it", await toggles());
      await click('#doc td[data-r="0"][data-c="3"]');
      await menu("group-columns");
      await saves("Group columns makes the chosen column a group of its own", table("columns B-C, columns D"));
      await menu("column-group-hide");
      await saves("Hide column detail hides the group of the chosen column",
        table("columns B-C, columns D closed"));
      for (let i = 0; i < 3; i++) await menu("undo");
      await saves("undo takes each step back", table("columns B-C closed"));
    },

    // A choice's colours show on its cell, and on its whole row where the table colours rows by
    // its column; Colour rows by this column turns that on and off.
    async choiceColours() {
      const choices = ' choices=",Open;color:#9c0006 fill:#ffc7ce|Done;fill:#c6efce"';
      const table = (rows) => `${H}:::table name="t"${choices}${rows}\n| "task" | "status" |\n` +
        '| "Write" | "Open" |\n| "Read" | "Done" |\n| "Sum" | |\n:::\n';
      await load(table(""));
      const fill = (r, c) => js(`getComputedStyle(document.querySelector('${cellAt(r, c)}')).backgroundColor`);
      check(await fill(0, 1) === "rgb(255, 199, 206)" && await fill(0, 0) !== "rgb(255, 199, 206)",
        "a cell holding a coloured choice shows its colours, and the rest of its row does not",
        `${await fill(0, 1)} ${await fill(0, 0)}`);
      await click('#doc td[data-r="0"][data-c="1"]');
      await menu("column-rows");
      await saves("Colour rows by this column saves color_rows", table(' color_rows="B"'));
      check(await fill(0, 0) === "rgb(255, 199, 206)" && await fill(1, 0) === "rgb(198, 239, 206)" &&
        ![await fill(0, 0), await fill(1, 0)].includes(await fill(2, 0)),
      "each row takes its choice's colours, and a row without one none", `${await fill(0, 0)} ${await fill(1, 0)}`);
      await click('#doc td[data-r="0"][data-c="1"]');
      await menu("column-rows");
      await saves("pressed again, the rows lose their colours", table(""));
      // A number is the choice of the same number, however the list spells it.
      await load(`${H}:::table name="t" choices="1;fill:#ffc7ce|1.50;fill:#c6efce"\n| "n" |\n| 1 |\n| 1.50 |\n| 2 |\n:::\n`);
      const off = await js("Array.from(document.querySelectorAll('#doc td[data-c=\"0\"]'), (t) => t.classList.contains('off-list')).join()");
      check(await fill(0, 0) === "rgb(255, 199, 206)" && await fill(1, 0) === "rgb(198, 239, 206)" &&
        off === "false,false,true", "a number on the list shows its colours, and one off it is marked", off);
    },

    // A text cell's link: written in its braces, shown as a link, and set from Insert, Link.
    async cellLinks() {
      const table = (cell) => `${H}:::table name="t"\n| "doc" |\n| ${cell} |\n:::\n`;
      await load(table('"Results" {link="https://example.com/a"}'));
      check(await js("document.querySelector('#doc td[data-r=\"0\"] a.cell-link').getAttribute('href')") ===
        "https://example.com/a", "a cell's link shows as a link on its text");
      await js("window.__prompt = window.prompt; window.prompt = () => 'https://example.com/b'");
      await click('#doc td[data-r="0"][data-c="0"]');
      await menu("link");
      await saves("Insert, Link on a chosen cell sets the cell's link", table('"Results" {link="https://example.com/b"}'));
      await js("window.prompt = () => ''");
      await menu("link");
      await saves("and an empty answer takes it away", table('"Results"'));
      await js("window.prompt = () => 'https://example.com/c'");
      await press("k", CTRL);
      await saves("Ctrl+K on a chosen cell sets its link, as Insert, Link does",
        table('"Results" {link="https://example.com/c"}'));
      await js("window.prompt = window.__prompt");
    },

    // A chart by rows: each named row a line, its points the columns from one to another, as a
    // burn-up chart of a plan whose months stand across. The panel switches a chart to rows.
    async chartByRows() {
      const plan = ':::table name="plan"\n| "item" | "hours" | "Oct" | "Nov" | "Dec" |\n' +
        '| "plan" | 9 | 2 | 5 | 9 |\n| "done" | | 1 | 4 | |\n:::\n';
      await load(`${H}${plan}\n:::chart table="plan" kind="line" labels="item" values="plan,done" ` +
        'by="rows" from="Oct" to="Dec"\n:::\n');
      const drawn = () => js("JSON.stringify([document.querySelectorAll('#doc .chart path').length, " +
        "Array.from(document.querySelectorAll('#doc .chart .chart-label'), (t) => t.textContent)])");
      check(await drawn() === JSON.stringify([2, ["Oct", "Nov", "Dec"]]),
        "each row is a line, and the columns from Oct to Dec its points", await drawn());
      check(await js("document.querySelectorAll('#doc .chart circle').length") === 5,
        "a cell without a number leaves a gap", String(await js("document.querySelectorAll('#doc .chart circle').length")));
      await load(`${H}${plan}\n:::chart table="plan" kind="bar" labels="item" values="hours"\n:::\n`);
      await click("#doc .chart");
      await menu("pic-chart");
      await js(`(() => {
        const p = document.querySelector('.chart-panel');
        p.querySelector('.chart-kind').value = 'line';
        const by = p.querySelector('.chart-by');
        by.value = 'rows';
        by.dispatchEvent(new Event('change'));
        p.querySelector('.chart-from').value = '2';
        p.querySelector('.chart-to').value = '4';
        for (const box of p.querySelectorAll('.chart-columns input')) box.checked = true;
      })()`);
      await click(".chart-panel .chart-apply");
      await saves("the panel sets a chart by rows, naming its rows by their text", `${H}${plan}\n` +
        ':::chart table="plan" kind="line" labels="item" values="plan,done" by="rows" from="Oct" to="Dec"\n:::\n');
      // Only a row the editor takes is offered: text written in the cell, a name with no ',',
      // and the first row of its name, which the saved chart finds.
      await load(`${H}:::table name="plan"\n| "item" | "Oct" |\n| "plan" | 2 |\n| "done" | 1 |\n| =A2 | 3 |\n` +
        '| "plan" | 4 |\n| "a,b" | 5 |\n:::\n\n:::chart table="plan" kind="bar" labels="item" values="Oct"\n:::\n');
      await click("#doc .chart");
      await menu("pic-chart");
      const offered = await js(`(() => {
        const by = document.querySelector('.chart-panel .chart-by');
        by.value = 'rows';
        by.dispatchEvent(new Event('change'));
        return Array.from(document.querySelectorAll('.chart-panel .chart-columns label'), (l) => l.textContent.trim()).join('|');
      })()`);
      check(offered === "plan|done", "the panel offers only the rows a chart by rows can name", offered);
      await press("Escape");
    },

    // A chart's marks reach past its largest and its least value, so no bar or point is cut off
    // above the top line or below the bottom one, even where that value lies more than half a
    // step past a round mark: 12 over marks 5 apart, 120 over 50, 0.12 over 0.05, and -12.
    async chartFitsItsValues() {
      const shown = (kind, values) => load(`${H}:::table name="t"\n| "a" | "n" |\n` +
        values.map((v, k) => `| "r${k}" | ${v} |\n`).join("") +
        `:::\n\n:::chart table="t" kind="${kind}" labels="a" values="n"\n:::\n`);
      const drawn = () => js(`JSON.stringify((() => {
        const svg = document.querySelector('#doc .chart svg.chart-svg');
        const ys = Array.from(svg.querySelectorAll('line.chart-grid, line.chart-zero'), (l) => +l.getAttribute('y1'));
        const top = Math.min(...ys);
        const bottom = Math.max(...ys);
        const inside = Array.from(svg.querySelectorAll('rect, circle'), (e) => e.tagName === 'rect'
          ? [+e.getAttribute('y'), +e.getAttribute('y') + +e.getAttribute('height')]
          : [+e.getAttribute('cy'), +e.getAttribute('cy')])
          .every(([a, b]) => a >= top - 0.001 && b <= bottom + 0.001);
        return [inside, Array.from(svg.querySelectorAll('.chart-tick'), (t) => t.textContent).join(' ')];
      })())`);
      for (const [kind, values, marks] of [["bar", [12, 3], "0 5 10 15"], ["bar", [120, 40], "0 50 100 150"],
        ["line", [0.12, 0.01], "0 0.05 0.1 0.15"], ["bar", [-12, 3], "-15 -10 -5 0 5"],
        ["bar", [1.1, 0.2], "0 0.5 1 1.5"], ["bar", [10, 2], "0 2 4 6 8 10"],
        // Nothing but zeros stands on the lowest mark, and no size of number stops the page.
        ["bar", [0, 0], "0 0.2 0.4 0.6 0.8 1"], ["line", ["2e-12", 0], "0 5e-13 1e-12 1.5e-12 2e-12"],
        ["bar", ["1e308", "-1e308"], "-1e+308 -5e+307 0 5e+307 1e+308"]]) {
        await shown(kind, values);
        const got = await drawn();
        check(got === JSON.stringify([true, marks]), `a ${kind} chart of ${values} stays between its marks ${marks}`, got);
      }
      // A mark of eight digits keeps its first digits: the left edge makes room for the widest.
      await shown("bar", [12000000, 3000000]);
      const wide = await js(`JSON.stringify(Array.from(document.querySelectorAll('#doc .chart .chart-tick'),
        (t) => [t.textContent, t.getBBox().x >= 0]))`);
      check(wide === JSON.stringify(["0", "5,000,000", "10,000,000", "15,000,000"].map((t) => [t, true])),
        "a chart's marks take thousands separators and stand whole", wide);
      // Labels of 40 rows thin out, and a long one is cut, with its whole text as a tooltip.
      const long = "a long label ".repeat(10).trim();
      await shown("bar", Array.from({ length: 40 }, (_, k) => k + 1));
      await js(`ksmd.load(ksmd.source().replace('"r0"', ${JSON.stringify(JSON.stringify(long))}))`);
      const labels = await js(`JSON.stringify((() => {
        const all = Array.from(document.querySelectorAll('#doc .chart .chart-label'), (t) => t.getBBox());
        const apart = all.every((a, k) => k === 0 || all[k - 1].x + all[k - 1].width <= a.x);
        const first = document.querySelector('#doc .chart .chart-label');
        return [all.length < 40, apart, all[0].x >= 0, first.textContent.endsWith('…'),
          first.parentNode.querySelector('title').textContent];
      })())`);
      check(labels === JSON.stringify([true, true, true, true, long]),
        "a chart's labels thin out and stand apart, and a long one is cut with its text as a tooltip", labels);
    },

    // A colour scale fills each number's cell from white at the least to its colour at the
    // greatest, and two columns that share one scale compare as one block.
    async colourScale() {
      const scale = "scale;from:#ffffff to:#ffef9c";
      await load(`${H}:::table name="t" rules=",${scale},${scale}"\n| "who" | "oct" | "nov" |\n` +
        '| "a" | 0 | 50 |\n| "b" | 100 | "x" |\n:::\n');
      const fill = (r, c) => js(`getComputedStyle(document.querySelector('${cellAt(r, c)}')).backgroundColor`);
      check(await fill(0, 1) === "rgb(255, 255, 255)" && await fill(1, 1) === "rgb(255, 239, 156)",
        "the least number is white and the greatest takes the scale's colour", `${await fill(0, 1)} ${await fill(1, 1)}`);
      check(await fill(0, 2) === "rgb(255, 247, 206)", "a number half way takes the colour half way, across both columns",
        await fill(0, 2));
      check(!(await js("document.querySelector('#doc td[data-r=\"1\"][data-c=\"2\"]').classList.contains('ruled')")),
        "and text is not filled");
    },

    // A number shows the same digits in its cell as `text(…, "")` writes for it: one rule, the
    // engine's, writes both. The two values round differently from the exact binary value.
    async plainNumbers() {
      const values = ["2.000000000000005", "0.1234567890123455"];
      const rows = values.map((v, k) => `| ${v} | =text(A${k + 1}, "") |`).join("\n");
      await load(`${H}:::table name="t"\n| "n" | "t" |\n${rows}\n:::\n`);
      const cell = (r, c) => cellText(js, r, c);
      for (let r = 0; r < values.length; r++) {
        const [shown, written] = [await cell(r, 0), await cell(r, 1)];
        check(shown === written, `the cell for ${values[r]} shows what text(…, "") writes`, `${shown} ${written}`);
      }
      check(await cell(0, 0) === "2.00000000000001", "and it rounds the decimal digits as written", await cell(0, 0));
    },

    // Alt+Enter types a line break inside a cell, the cell shows it, and Enter moves down.
    async lineBreaks() {
      const table = (cell) => `${H}:::table name="t"\n| "a" |\n| ${cell} |\n| |\n:::\n`;
      await load(table('"one\\ntwo"'));
      check(await js("document.querySelector('#doc td[data-r=\"0\"]').getClientRects()[0].height > " +
        "document.querySelector('#doc td[data-r=\"1\"]').getClientRects()[0].height"),
      "a cell holding a line break shows two lines");
      await openCell('#doc td[data-r="0"][data-c="0"]');
      check(await js("document.activeElement.value") === "one\ntwo", "and its box keeps the break");
      await press("End", CTRL);
      await press("Enter", ALT);
      await type("three");
      await press("Enter");
      await saves("Alt+Enter types a break, and Enter takes the text", table('"one\\ntwo\\nthree"'));
      check(await js("!!document.querySelector('#doc td.chosen[data-r=\"1\"]')"), "and moves down");
    },

    // A value entered draws again only the cells whose value changed: the table, its other rows
    // and their cells keep their elements (`update` in `ksmd/port/web/table.js`). So does a
    // column's width set by Alt+Right. Drawing the whole table again made each entry in a table
    // of 1,000 rows take 0.4 s; the elements kept show that it is not drawn again.
    async cellsInPlace() {
      const table = (first) => `${H}:::table name="t"\n| "a" | "b" |\n` +
        `${[first, 2, 3].map((v, k) => `| ${v} | =A${k + 1}*2 |`).join("\n")}\n:::\n`;
      await load(table(1));
      await js(`window.__kept = { wrap: document.querySelector("#doc .table"),
        rows: [...document.querySelectorAll("#doc tbody tr")], cells: [...document.querySelectorAll("#doc tbody td")] }; true`);
      // The elements of the table that are not the ones it had, by row and column.
      const replaced = () => js(`(() => {
        const k = window.__kept;
        const out = [];
        if (document.querySelector("#doc .table") !== k.wrap) out.push("table");
        document.querySelectorAll("#doc tbody tr").forEach((tr, r) => { if (tr !== k.rows[r]) out.push("row " + r); });
        document.querySelectorAll("#doc tbody td").forEach((td, i) => {
          if (td !== k.cells[i]) out.push(td.dataset.r + "," + td.dataset.c);
        });
        return out.join(" ");
      })()`);
      await click(cellAt(0, 0));
      await type("5");
      await press("Enter");
      await saves("a value entered is taken", table(5));
      check(await cellText(js, 0, 1) === "10", "the cell that reads it shows its new value", await cellText(js, 0, 1));
      const drawn = await replaced();
      check(drawn === "0,0 0,1", "only the two cells whose value changed are drawn again", drawn);
      await js(`window.__kept.cells = [...document.querySelectorAll("#doc tbody td")]; true`);
      await press("ArrowLeft", ALT);
      const widths = await js("ksmd.source()");
      check(widths.includes("char_widths="), "Alt+Left in a cell sets its column's width", widths);
      check(await replaced() === "", "and the table keeps every cell", await replaced());
    },

    // AutoCorrect, as Excel's: a typed `11/6` becomes a date in this year, and a typed web address
    // a link. `Ctrl`+`Z` right after gives back the text as typed, and each can be turned off.
    async autoCorrect() {
      const year = new Date().getFullYear();
      const one = (cell) => `${H}:::table name="t"\n| "a" |\n${cell}\n:::\n`;
      const typeIn = async (text) => {
        await click('#doc td[data-r="0"][data-c="0"]');
        await type(text);
        await press("Enter");
      };
      await load(one("| |"));
      await typeIn("11/6");
      await saves("a typed 11/6 becomes a date in this year", one(`| ${year}-11-06 |`));
      await menu("undo");
      await saves("Ctrl+Z right after gives back the text as typed", one('| "11/6" |'));
      await load(one("| |"));
      await typeIn("https://example.com/a");
      await saves("a typed web address becomes text that links to it",
        one('| "https://example.com/a" {link="https://example.com/a"} |'));
      await menu("undo");
      await saves("and Ctrl+Z right after takes the link alone away", one('| "https://example.com/a" |'));
      check(await js("document.querySelector('.menubar [data-cmd=\"auto-dates\"]').getAttribute('aria-checked')") ===
        "true", "Edit, AutoCorrect shows both turned on at first");
      await menu("auto-dates");
      await menu("auto-links");
      await load(one("| |"));
      await typeIn("11/6");
      await saves("turned off, a typed 11/6 stays text", one('| "11/6" |'));
      await load(one("| |"));
      await typeIn("https://example.com/a");
      await saves("and a typed web address stays plain text", one('| "https://example.com/a" |'));
      check(await js("localStorage.getItem('ksmd.autoDates')") === "0", "this browser keeps the choice");
      await menu("auto-dates");
      await menu("auto-links");
    },
  };
}
