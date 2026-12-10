// The page's tools over a whole document or a range of cells. Each is driven through the
// browser's own input events, as `main.mjs` drives the rest, and checked by the saved source and
// its undo.
// `tools(t)` takes the driver's calls and `main.mjs`'s helpers, and returns its sections.
import { ALT, CTRL, H, SHIFT, cellAt, check, rowsShown } from "./drive.mjs";


export function tools({ browser, page, media, js, settle, until, press, type, select, click, menu, load,
  saves, dragTo, rightClick, openCell, drag, doubleClickAt, resize }) {
  const text = (selector) => js(`document.querySelector(${JSON.stringify(selector)}).textContent`);
  const found = () => text(".find-count");
  const inRange = () => js("Array.from(document.querySelectorAll('#doc .in-range'))" +
    ".map((el) => `${el.dataset.r}:${el.dataset.c}`).join(' ')");

  return {
    async find() {
      const table = ':::table name="t"\n| "w" | "n" |\n| "Words" | =1+2 |\n:::\n';
      const start = `${H}Some **bold**words here.\n\nMore words\n\n${table}`;
      await load(start);
      await select(0, 0, 0);
      await press("f", CTRL);
      check(await js("!document.querySelector('.find').hidden && " +
        "document.activeElement.classList.contains('find-text')"),
      "Ctrl+F opens the find bar, with the focus in its box");
      check(await js("document.querySelector('.find .replace-part').hidden"),
        "and without the replace part");
      await type("words");
      check(await found() === "1 of 3", "typing finds the matches in text and in cells, ignoring case",
        await found());
      await saves("typing in the find box never changes the document", start);
      check(await js("CSS.highlights.get('ksmd-found').size === 1 && " +
        "CSS.highlights.get('ksmd-found-now').size === 1"),
      "matches in text are highlighted without changing the page's text");
      check(await js("document.querySelector('#doc td[data-r=\"0\"][data-c=\"0\"]').classList.contains('found')"),
        "and a cell that holds one is marked");
      await press("Enter");
      check(await found() === "2 of 3", "Enter goes to the next match");
      await press("Enter", SHIFT);
      check(await found() === "1 of 3", "Shift+Enter to the one before");
      await press("F3");
      await press("F3", SHIFT);
      check(await found() === "1 of 3" && !await js("document.querySelector('.fx-dialog')?.open"),
        "F3 and Shift+F3 step through the matches, and Shift+F3 opens no Insert function",
        await found());
      await click(".find .find-case");
      check(await found() === "2 of 2" || await found() === "1 of 2", "Match case leaves out 'Words'",
        await found());
      await click(".find .find-case");
      await js(`(() => { const b = document.querySelector('.find-text'); b.value = "boldw";
        b.dispatchEvent(new Event("input")); })()`);
      check(await found() === "1 of 1", "a match can cross a mark: **bold**words holds 'boldw'");
      await js(`(() => { const b = document.querySelector('.find-text'); b.value = "1+2";
        b.dispatchEvent(new Event("input")); })()`);
      check(await found() === "1 of 1", "a formula's source is searched, not its value");

      await press("h", CTRL);
      check(await js("!document.querySelector('.find .replace-part').hidden"),
        "Ctrl+H shows the replace part");
      await js("document.querySelector('.replace-text').focus()");
      await type("2+2");
      await press("Enter");
      await saves("Enter in the replace box replaces the match: here a formula's source",
        start.replace("=1+2", "=2+2"));
      check(await text('#doc td[data-r="0"][data-c="1"]') === "4", "and the cell calculates it");
      await menu("undo");
      await saves("one undo takes it back", start);

      await js(`(() => { const b = document.querySelector('.find-text'); b.value = "words";
        b.dispatchEvent(new Event("input")); })()`);
      await js("document.querySelector('.replace-text').value = 'terms'");
      await click('.find [data-find="replace"]');
      await saves("Replace changes the current match only, keeping its mark",
        start.replace("**bold**words", "**bold**terms"));
      check(await found() === "1 of 2", "and the next match becomes the current one", await found());
      await click('.find [data-find="all"]');
      await saves("Replace all changes every match left, in text and in cells",
        `${H}Some **bold**terms here.\n\nMore terms\n\n${table.replace('"Words"', '"terms"')}`);
      check((await text("#status")).startsWith("Replaced 2 matches"), "and says how many");
      await menu("undo");
      await saves("one undo takes the whole Replace all back",
        start.replace("**bold**words", "**bold**terms"));
      await menu("undo");
      await saves("and the next the single Replace", start);
      // A new text that holds the text looked for is passed over, so each Replace reaches a new match.
      await js("document.querySelector('.replace-text').value = 'WORDS'");
      await click('.find [data-find="replace"]');
      check(await found() === "2 of 3", "after a Replace whose new text matches too, the next match is current",
        await found());
      await click('.find [data-find="replace"]');
      await saves("so a second Replace changes the second match, not the first again",
        start.replace("**bold**words", "**bold**WORDS").replace("More words", "More WORDS"));
      await menu("undo");
      await menu("undo");
      await saves("and two undos take both back", start);
      // A cell retyped while the bar is open is searched, and replaced, as it now stands.
      await click('#doc td[data-r="0"][data-c="0"]');
      await type("none");
      await press("Enter");
      check((await found()).endsWith(" of 2"), "a cell retyped while the bar is open is searched as it now stands",
        await found());
      await click('.find [data-find="all"]');
      await saves("and Replace all leaves that cell as it was typed",
        start.replace("**bold**words", "**bold**WORDS").replace("More words", "More WORDS")
          .replace('"Words"', '"none"'));
      await menu("undo");
      await menu("undo");
      await saves("two undos take the Replace all and the typing back", start);

      await js(`(() => { const b = document.querySelector('.find-text'); b.value = "more";
        b.dispatchEvent(new Event("input")); })()`);
      await js("document.querySelector('.find-text').focus()");
      await press("Escape");
      check(await js("document.querySelector('.find').hidden"), "Esc closes the bar");
      const sel = await js("JSON.stringify(ksmd.selection())");
      check(sel.startsWith('{"a":[0,1,0,0],"f":[0,1,0,4]'), "and the match it showed is selected", sel);
      check(await js("!CSS.highlights.has('ksmd-found') && !document.querySelector('#doc .found, #doc .found-now')"),
        "and the highlights go");
      // **A column a closed group folds away is passed over**, as a row out of sight is.
      await load(`${H}:::table name="t" groups="columns B closed"\n| "a" | "b" |\n| "cat" | "cat" |\n:::\n`);
      await press("f", CTRL);
      await type("cat");
      check(await found() === "1 of 1", "Find passes over a column a closed group folds away", await found());
      await press("Escape");
    },

    async ranges() {
      const table = (rows) => `${H}:::table name="t"\n| "a" | "b" | "c" |\n${rows}:::\n`;
      const start = table("| 1 | 2 | 3 |\n| 4 | 5 | 6 |\n| 7 | 8 | 9 |\n");
      await load(start);
      await click('#doc td[data-r="0"][data-c="0"]');
      await press("ArrowDown", SHIFT);
      await press("ArrowRight", SHIFT);
      check(await inRange() === "0:0 0:1 1:0 1:1", "Shift and the arrow keys choose a range from the open cell",
        await inRange());
      await press("ArrowDown", SHIFT);
      check(await inRange() === "0:0 0:1 1:0 1:1 2:0 2:1", "and reach further at each press");
      await press("ArrowUp", SHIFT);
      await press("Delete");
      await saves("Delete clears the range's cells, as one action",
        table("| | | 3 |\n| | | 6 |\n| 7 | 8 | 9 |\n"));
      await menu("undo");
      await saves("and one undo gives them back", start);
      await click("#doc tbody tr:nth-child(2) th.row-number");
      check(await inRange() === "1:0 1:1 1:2", "a press on a row number chooses the row");
      await click("#doc thead th.letter:nth-child(3)");
      check(await inRange() === "0:1 1:1 2:1", "a press on a column letter its data cells", await inRange());
      await click("#doc thead th.letter:nth-child(4)", SHIFT);
      check(await inRange() === "0:1 0:2 1:1 1:2 2:1 2:2", "and Shift+press reaches across columns",
        await inRange());
      const copied = await js(`(() => {
        const data = new DataTransfer();
        document.activeElement.dispatchEvent(new ClipboardEvent("copy", { clipboardData: data, bubbles: true, cancelable: true }));
        return data.getData("text/plain");
      })()`);
      check(copied === "2\t3\r\n5\t6\r\n8\t9\r\n", "a copy gives the range as tab-separated rows",
        JSON.stringify(copied));
      await js(`(() => {
        const data = new DataTransfer();
        data.setData("text/plain", "0");
        document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
      })()`);
      await saves("a paste of one value fills every cell of the range",
        table("| 1 | 0 | 0 |\n| 4 | 0 | 0 |\n| 7 | 0 | 0 |\n"));
      await menu("undo");
      // The range keeps to its rows: the two rows added above it move it down with them.
      await click('#doc td[data-r="0"][data-c="0"]');
      await press("ArrowDown", SHIFT);
      await menu("row-above");
      check(await inRange() === "2:0 3:0", "a range stays on its rows when as many rows go in above them",
        await inRange());
      await menu("undo");
      check(await inRange() === "0:0 1:0", "and follows them back on undo", await inRange());
    },

    async fill() {
      const table = (rows) => `${H}:::table name="t"\n| "a" | "b" |\n${rows}:::\n`;
      const start = table("| 1 | =A1*2 |\n| 2 | |\n| 3 | |\n");
      await load(start);
      await click('#doc td[data-r="0"][data-c="1"]');
      await press("ArrowDown", SHIFT);
      await press("ArrowDown", SHIFT);
      await press("d", CTRL);
      await saves("Ctrl+D fills the range down from its top cell, shifting the references",
        table("| 1 | =A1*2 |\n| 2 | =A2*2 |\n| 3 | =A3*2 |\n"));
      check(await text('#doc td[data-r="2"][data-c="1"]') === "6", "and the copies calculate");
      await menu("undo");
      await saves("one undo takes the whole fill back", start);
      await click('#doc td[data-r="1"][data-c="1"]');
      await press("d", CTRL);
      await saves("Ctrl+D in one open cell copies the cell above it",
        table("| 1 | =A1*2 |\n| 2 | =A2*2 |\n| 3 | |\n"));
      await menu("undo");
      await click('#doc td[data-r="0"][data-c="0"]');
      await press("ArrowRight", SHIFT);
      await press("r", CTRL);
      await saves("Ctrl+R fills right from the left cell", table("| 1 | 1 |\n| 2 | |\n| 3 | |\n"));
      await menu("undo");
      await click('#doc td[data-r="0"][data-c="1"]');
      await click('#doc td[data-r="0"][data-c="1"]');
      await click('#doc td[data-r="2"][data-c="1"]', SHIFT);
      await menu("fill-down");
      await saves("the right-click menu's Fill down does the same", table("| 1 | =A1*2 |\n| 2 | =A2*2 |\n| 3 | =A3*2 |\n"));
      await menu("undo");
      await click('#doc td[data-r="0"][data-c="1"]');
      await click('#doc td[data-r="0"][data-c="1"]');
      check(await until("!!document.querySelector('#doc .fill-handle')", 3000), "a chosen cell shows the fill handle");
      await dragTo("#doc .fill-handle", '#doc td[data-r="2"][data-c="1"]');
      await saves("a drag of the handle down fills the cells it reaches",
        table("| 1 | =A1*2 |\n| 2 | =A2*2 |\n| 3 | =A3*2 |\n"));
      await menu("undo");
      await saves("and one undo takes it back", start);
      const counts = `${H}:::table name="n"\n| "n" |\n| 1 |\n| 2 |\n| |\n| |\n:::\n`;
      await load(counts);
      await click('#doc td[data-r="0"][data-c="0"]');
      await click('#doc td[data-r="1"][data-c="0"]', SHIFT);
      await until("!!document.querySelector('#doc .fill-handle')", 3000);
      await dragTo("#doc .fill-handle", '#doc td[data-r="3"][data-c="0"]');
      await saves("a drag of the handle from 1 and 2 goes on with 3 and 4",
        `${H}:::table name="n"\n| "n" |\n| 1 |\n| 2 |\n| 3 |\n| 4 |\n:::\n`);
    },

    // A long table's heading rows stay under the header while the page scrolls, and print as the
    // browser prints a table's heading.
    async frozen() {
      let rows = "";
      for (let i = 1; i <= 80; i++) rows += `| "row ${i}" | ${i} |\n`;
      await load(`${H}# Long\n\n:::table name="t"\n| "name" | "n" |\n${rows}:::\n\nAfter.\n`);
      await js("window.scrollTo(0, 1500)");
      await settle();
      const at = await js(`JSON.stringify([document.querySelector('.top').getBoundingClientRect().bottom,
        document.querySelector('#doc thead').getBoundingClientRect().top])`);
      const [bottom, top] = JSON.parse(at);
      check(Math.abs(bottom - top) < 1.5, "scrolled into a long table, its heading rows stand under the header", at);
      check(await js(`(() => {
        const r = document.querySelector('#doc th.name').getBoundingClientRect();
        return document.elementFromPoint(r.left + 10, r.top + r.height / 2).closest('th.name') !== null;
      })()`), "and nothing covers the names");
      check(await js(`(() => {
        const r = document.querySelector('#doc .col-edge').getBoundingClientRect();
        const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return el.classList.contains('col-edge');
      })()`), "the edges that resize the columns stay where a press reaches them");
      await media("print");
      check(await js("getComputedStyle(document.querySelector('#doc thead')).position") === "static" &&
        await js("getComputedStyle(document.querySelector('#doc thead')).display") === "table-header-group",
      "printed, the heading is the table's own, which the browser repeats on each page");
      await media("");
      await js("window.scrollTo(0, 0)");
    },

    // Groups of rows hide and show from the outline beside the row numbers, and are saved.
    async groups() {
      const rows = "| 1 |\n| 2 |\n| 3 |\n| 4 |\n| 5 |\n| 6 |\n:::\n";
      const table = (groups) => `${H}:::table name="t"${groups ? ` groups="${groups}"` : ""}\n| "n" |\n${rows}`;
      const hidden = () => js("Array.from(document.querySelectorAll('#doc tbody tr'))" +
        ".map((tr, r) => (tr.hidden ? r + 1 : '')).filter(String).join(' ')");
      const toggles = () => js("Array.from(document.querySelectorAll('#doc .outline-toggle'))" +
        ".map((b) => `${b.dataset.from}-${b.dataset.to}:${b.textContent}`).join(' ')");
      await load(table("rows 2-4 closed"));
      check(await hidden() === "2 3 4" && await toggles() === "1-3:+",
        "a hidden group's rows do not show, and a + stands on the row above them",
        `${await hidden()} | ${await toggles()}`);
      await click("#doc .outline-toggle");
      await saves("a press on + shows the rows, and the file keeps that", table("rows 2-4"));
      check(await hidden() === "" && await toggles() === "1-3:\u2212" &&
        await js("document.querySelectorAll('#doc .outline-line').length === 2 && " +
          "document.querySelectorAll('#doc .outline-end').length === 1"),
      "a group that shows has a − and a line beside its rows", await toggles());
      await click('#doc td[data-r="4"][data-c="0"]');
      await click('#doc td[data-r="5"][data-c="0"]', SHIFT);
      const can = (cmd) => js(`!document.querySelector('.menubar [data-cmd="${cmd}"]').disabled`);
      check(!await can("group-hide") && !await can("group-show") && !await can("ungroup-rows") &&
        await can("group-rows"), "where no group holds the chosen rows, only Group rows can be pressed");
      await menu("group-rows");
      await saves("the right-click menu's Group rows makes the chosen rows a group of their own",
        table("rows 2-4, rows 5-6"));
      check(await can("group-hide") && !await can("group-show"),
        "in a group that shows, Hide detail can be pressed and Show detail cannot");
      await menu("group-hide");
      await saves("Hide detail hides the group of the chosen row", table("rows 2-4, rows 5-6 closed"));
      check(await can("group-show") && !await can("group-hide"), "and once it is hidden, the other way round");
      check(await hidden() === "5 6", "and its rows go out of sight", await hidden());
      await click('#doc td[data-r="2"][data-c="0"]');
      await press("ArrowLeft", ALT | SHIFT);
      check(await js("document.activeElement.closest('td[data-r=\"2\"]') !== null"),
        "the cell stays open for the next key");
      await saves("Alt+Shift+Left in a cell ungroups its rows", table("rows 5-6 closed"));
      await click('#doc td[data-r="2"][data-c="0"]');
      await press("ArrowRight", ALT | SHIFT);
      await saves("and Alt+Shift+Right groups them again", table("rows 3, rows 5-6 closed"));
      for (let i = 0; i < 4; i++) await menu("undo");
      await saves("undo takes each step back", table("rows 2-4"));
      // **Whole lines say what is grouped, as in Excel**: Group rows or Group columns greys out.
      const both = () => js("['group-rows', 'group-columns'].map((c) => " +
        "!document.querySelector(`.menubar [data-cmd=\"${c}\"]`).disabled).join(' ')");
      await click("#doc thead tr:first-child th:nth-child(2)");
      check(await both() === "false true", "a whole column chosen groups as a column alone", await both());
      await press("ArrowRight", ALT | SHIFT);
      await saves("and Alt+Shift+Right groups it so, as Excel's does", table("rows 2-4, columns A"));
      await click("#doc tbody tr:nth-child(5) th.row-number");
      check(await both() === "true false", "a whole row chosen groups as a row alone", await both());
      await click('#doc td[data-r="4"][data-c="0"]');
      check(await both() === "true true", "and a cell either way", await both());
    },

    // Shapes drawn over a chart: a drag with Rectangle draws one in the chart's frame, a press
    // chooses it, Delete takes it away, and each is a step of undo.
    async drawings() {
      const start = `${H}:::table name="t"\n| "item" | "n" |\n| "a" | 1 |\n:::\n\n` +
        ':::chart table="t" kind="bar" labels="item" values="n"\n';
      const with_ = (lines) => `${start}${lines}:::\n`;
      await load(with_('draw shape="arrow" from="600,280" to="400,100" color="#1f5fbf"\n'));
      check(await js("document.querySelectorAll('#doc .chart svg.drawings g.drawing polygon').length") === 1,
        "an arrow written in the file shows with its head");
      // The frame is 640 by 300: a drag from a quarter to a half of the picture's width and height.
      const at = await js("JSON.stringify((({ left, top, width, height }) => [left, top, width, height])" +
        "(document.querySelector('#doc .chart svg.drawings').getBoundingClientRect()))");
      const [left, top, width, height] = JSON.parse(at);
      const spot = (fx, fy) => ({ x: left + width * fx, y: top + height * fy });
      const mouse = async (type, p) => page("Input.dispatchMouseEvent",
        { type, x: p.x, y: p.y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
      await click("#doc .chart");
      await menu("pic-rect");
      await mouse("mousePressed", spot(0.25, 0.25));
      await mouse("mouseMoved", spot(0.4, 0.4));
      await mouse("mouseReleased", spot(0.5, 0.5));
      await saves("a drag with Rectangle draws one, in the chart's own frame",
        with_('draw shape="arrow" from="600,280" to="400,100" color="#1f5fbf"\n' +
          'draw shape="rect" from="160,75" to="320,150"\n'));
      await press("Delete");
      await saves("the new shape is chosen, and Delete takes it away",
        with_('draw shape="arrow" from="600,280" to="400,100" color="#1f5fbf"\n'));
      await menu("undo");
      const both = with_('draw shape="arrow" from="600,280" to="400,100" color="#1f5fbf"\n' +
        'draw shape="rect" from="160,75" to="320,150"\n');
      await saves("undo brings it back", both);
      // A press on the rectangle's top edge chooses it.
      const chooseRect = async () => {
        for (const type of ["mousePressed", "mouseReleased"]) await mouse(type, spot(0.375, 0.25));
        await settle();
      };
      const chosen = () => js("document.querySelectorAll('#doc .chart g.drawing-chosen').length");
      await chooseRect();
      await press("f", CTRL);
      await type("ab");
      await press("Backspace");
      check(await chosen() === 1 && await js("document.activeElement.value") === "a",
        "with a shape chosen, Backspace in a field acts in the field", await js("document.activeElement.value"));
      await saves("and leaves the shape", both);
      await press("Escape");
      await chooseRect();
      await press("z", CTRL);
      await press("y", CTRL);
      await saves("Ctrl+Z and Ctrl+Y with a shape chosen change the document", both);
      check(await chosen() === 0, "and a change lets the chosen shape go, as another can then stand at its place");
    },

    // A table downloads as CSV: names, then calculated values, quoted where a value needs it.
    async csv() {
      await load(`${H}:::table name="Q1 sales" formats=",grouped:2"\n| "item" | "cost" |\n` +
        `| "Pens, blue" | 1234.5 |\n| "say \\"hi\\"" | =B1*2 |\n| "two\\nlines" | |\n:::\n`);
      await js("window.__file = null; window.__name = ''; URL.createObjectURL = (b) => { window.__file = b; return 'blob:x'; };" +
        "HTMLAnchorElement.prototype.click = function () { window.__name = this.download; };");
      await click('#doc td[data-r="0"][data-c="0"]');
      await menu("table-csv");
      // Decoding as text would drop the byte order mark, so the bytes are read.
      const got = await js("window.__file.arrayBuffer().then((b) => JSON.stringify([window.__name, " +
        "Array.from(new Uint8Array(b).slice(0, 3)).join(' '), new TextDecoder('utf-8', { ignoreBOM: true }).decode(b)]))");
      check(got === JSON.stringify(["Q1 sales.csv", "239 187 191",
        "\uFEFFitem,cost\r\n\"Pens, blue\",1234.5\r\n\"say \"\"hi\"\"\",2469\r\n\"two\nlines\",\r\n"]),
      "Export as CSV writes the names and the calculated values, numbers without their format", got);
      // Text a spreadsheet would run as a formula opens there as text; a negative number stays one.
      await load(`${H}:::table name="t"\n| "=name" | "n" |\n| "=HYPERLINK(1)" | -5 |\n` +
        `| "+cmd" | "-x" |\n| "@SUM(1)" | "\\ttab" |\n:::\n`);
      await click('#doc td[data-r="0"][data-c="0"]');
      await menu("table-csv");
      // `Blob.text` drops the byte order mark, checked above.
      const guarded = await js("window.__file.text()");
      check(guarded === "\"'=name\",n\r\n\"'=HYPERLINK(1)\",-5\r\n\"'+cmd\",\"'-x\"\r\n" +
        "\"'@SUM(1)\",\"'\ttab\"\r\n",
      "text that starts as a formula is written with a ' before it, and quoted", JSON.stringify(guarded));
    },

    // A column's choices: offered while a cell is typed in, kept to, and set from the menu.
    async choices() {
      const table = (choices, rows) => `${H}:::table name="t"${choices}\n| "task" | "status" |\n${rows}:::\n`;
      await load(table(' choices=",Open|Done"', '| "Write" | "Maybe" |\n| "Read" | |\n'));
      check(await js("document.querySelector('#doc td[data-r=\"0\"][data-c=\"1\"]').classList.contains('off-list')"),
        "a cell off its column's list is marked");
      await openCell('#doc td[data-r="1"][data-c="1"]');
      const offered = await js("(() => { const i = document.querySelector('#doc .cell-input'); " +
        "return Array.from(document.getElementById(i.getAttribute('list')).options, (o) => o.value).join('|'); })()");
      check(offered === "Open|Done", "an open cell of the column offers its choices", offered);
      check(await js("document.querySelector('#doc .cell-input').tagName") === "INPUT",
        "in a box of one line, the only kind a browser offers a list in");
      await type("done");
      await press("Enter");
      await saves("a typed choice takes the list's spelling", table(' choices=",Open|Done"',
        '| "Write" | "Maybe" |\n| "Read" | "Done" |\n'));
      await click('#doc td[data-r="1"][data-c="1"]');
      await type("Later");
      await press("Enter");
      check((await js("document.getElementById('status').textContent")).includes("only its choices"),
        "a value off the list is refused, and the page says why");
      check(await js("document.querySelector('#doc .cell-input').value") === "Later",
        "and it stays in its cell to be put right");
      await press("Escape");
      browser.answerPrompts("Open, Done, Later");
      await menu("column-choices");
      browser.answerPrompts(null);
      await saves("Choices... sets the column's list from a line of commas", table(' choices=",Open|Done|Later"',
        '| "Write" | "Maybe" |\n| "Read" | "Done" |\n'));
      // A choice whose text holds `=` reads back as itself, from the line the prompt offers.
      const odd = ' choices=",1+1=2|a=red|Done;color:#006100 fill:#c6efce"';
      await load(table(odd, '| "Read" | |\n'));
      await js("window.__prompt = window.prompt; window.prompt = (_, offered) => (window.__offered = offered) + ', Later'");
      await click('#doc td[data-r="0"][data-c="1"]');
      await menu("column-choices");
      await js("window.prompt = window.__prompt");
      check(await js("window.__offered") === "1+1=2, a=red=none, Done=green",
        "Choices... offers each choice so that it reads back", await js("window.__offered"));
      await saves("and the line offered, with one choice added, keeps every choice", table(odd.replace(/"$/, '|Later"'),
        '| "Read" | |\n'));
    },

    // A column's colour rule: the cells that meet it take its colours, and the panel sets it.
    async rules() {
      const table = (rules) => `${H}:::table name="t"${rules}\n| "item" | "n" |\n| "Pens" | -2 |\n| "Ink" | 5 |\n:::\n`;
      await load(table(' rules=",<0;color:#9c0006 fill:#ffc7ce"'));
      const fill = (r) => js(`getComputedStyle(document.querySelector('${cellAt(r, 1)}')).backgroundColor`);
      check(await fill(0) === "rgb(255, 199, 206)" && await fill(1) === "rgba(0, 0, 0, 0)",
        "a cell that meets its column's rule takes the rule's colours, and one that does not keeps its own",
        `${await fill(0)} ${await fill(1)}`);
      await click('#doc td[data-r="1"][data-c="1"]');
      await menu("column-rule");
      check(await js("document.querySelector('.rule-panel .rule-kind').value") === "below",
        "Colour by value... opens a panel that shows the column's rule");
      await js(`(() => {
        const p = document.querySelector('.rule-panel');
        p.querySelector('.rule-kind').value = 'above';
        p.querySelector('.rule-kind').dispatchEvent(new Event('change'));
        p.querySelector('.rule-value').value = '3';
        p.querySelector('.rule-style').value = '2';
      })()`);
      await click(".rule-panel .rule-apply");
      await saves("Apply saves the rule the panel shows", table(' rules=",>3;color:#006100 fill:#c6efce"'));
      check(await fill(1) === "rgb(198, 239, 206)" && await fill(0) === "rgba(0, 0, 0, 0)",
        "and the cells follow it at once", `${await fill(0)} ${await fill(1)}`);
      await menu("undo");
      await saves("one undo gives the rule before back", table(' rules=",<0;color:#9c0006 fill:#ffc7ce"'));
      const [low, high] = [' rules=",scale;from:#eeeeee to:#63be7b"', ' rules=",scale;from:#ffffff to:#123456"'];
      for (const [from, value, to, what] of [[' rules=",<0;color:#123456"', "1", ' rules=",<1;color:#123456"',
        "the panel keeps colours it does not offer, where only the value changes"], [low, "", low,
        "and a scale's least colour, where nothing changes"], [high, "", high, "and a scale's greatest colour"]]) {
        await load(table(from));
        await click('#doc td[data-r="1"][data-c="1"]');
        await menu("column-rule");
        if (value) await js(`document.querySelector('.rule-panel .rule-value').value = '${value}'`);
        await click(".rule-panel .rule-apply");
        check(await js("ksmd.source()") === table(to) && await text("#status") === "", what, await text("#status"));
      }
      // A rule and a filter compare a number at the 15 digits it shows, as a formula's `=` does:
      // =0.1+0.2 shows 0.3 and is 0.3, though its last bits are not.
      const sums = (attrs) => `${H}:::table name="t"${attrs}\n| "item" | "n" |\n| "Pens" | =0.1+0.2 |\n` +
        '| "Ink" | 0.4 |\n:::\n';
      const [red, none] = ["rgb(255, 199, 206)", "rgba(0, 0, 0, 0)"];
      for (const [rule, want, what] of [["=0.3", [red, none], "a rule Equal to 0.3 colours =0.1+0.2"],
        ["<0.3", [none, none], "a rule Below 0.3 leaves it alone"],
        [">0.3", [none, red], "and a rule Above 0.3 colours only the greater number"]]) {
        await load(sums(` rules=",${rule};fill:#ffc7ce"`));
        const got = [await fill(0), await fill(1)];
        check(got.join() === want.join(), what, got.join(" "));
      }
      for (const [filter, want, what] of [["above:0.3", "01", "a filter Is greater than 0.3 hides =0.1+0.2"],
        ["below:0.3", "00", "and Is less than 0.3 hides it too"]]) {
        await load(sums(` filter=",${filter}"`));
        check(await rowsShown(js) === want, what, await rowsShown(js));
      }
      // An empty cell is neither greater nor less, as in Excel.
      await load(sums(' filter=",below:1"').replace("| 0.4 |", "| |"));
      check(await rowsShown(js) === "10", "Is less than 1 hides an empty cell", await rowsShown(js));
    },

    // A typed date is a date: it shows as typed, adds days in a formula, and the handle goes on.
    async dates() {
      await load(`${H}:::table name="t"\n| "day" | "next" |\n| | |\n| | |\n:::\n`);
      await click('#doc td[data-r="0"][data-c="0"]');
      await type("2026-10-30");
      await press("Tab");
      await type("=A1+7");
      await press("Enter");
      await saves("a typed date stands bare in the file", `${H}:::table name="t"\n| "day" | "next" |\n` +
        "| 2026-10-30 | =A1+7 |\n| | |\n:::\n");
      const shown = await js("document.querySelector('#doc td[data-r=\"0\"][data-c=\"1\"]').textContent");
      check(shown === "2026-11-06", "a date plus days shows as a date", shown);
      await click('#doc td[data-r="0"][data-c="0"]');
      await until("!!document.querySelector('#doc .fill-handle')", 3000);
      await dragTo("#doc .fill-handle", '#doc td[data-r="1"][data-c="0"]');
      await saves("the handle goes on with the next day", `${H}:::table name="t"\n| "day" | "next" |\n` +
        "| 2026-10-30 | =A1+7 |\n| 2026-10-31 | |\n:::\n");
      // A date typed with `/`, as Japan writes one, is a date too; the column's format shows `/`.
      await click('#doc td[data-r="1"][data-c="0"]');
      await type("2026/11/5");
      await press("Enter");
      await saves("a date typed with / is a date, kept with -", `${H}:::table name="t"\n| "day" | "next" |\n` +
        "| 2026-10-30 | =A1+7 |\n| 2026-11-05 | |\n:::\n");
      await click('#doc th.letter:nth-child(2)');
      await menu("format-date-slash");
      const slashed = await js("Array.from(document.querySelectorAll('#doc td[data-c=\"0\"]')).map((c) => c.textContent).join(' ')");
      check(slashed === "2026/10/30 2026/11/05", "Date: 2026/10/26 shows the column's dates with /", slashed);
      const kept = await js("ksmd.source()");
      check(kept.includes('formats="date:yyyy/mm/dd,"') && kept.includes("| 2026-10-30 |"),
        "and the file keeps the format, its dates with -", kept);
      await menu("format-date");
      check(await js("document.querySelector('#doc td[data-r=\"0\"][data-c=\"0\"]').textContent") === "2026-10-30",
        "Date: 2026-10-26 shows them with - again");
    },

    // A chart of a table: inserted from the menu, drawn from the values, changed in its panel.
    async charts() {
      const table = ':::table name="t"\n| "item" | "cost" |\n| "Pens" | 3 |\n| "Ink" | 8 |\n:::\n';
      await load(`${H}${table}`);
      await click('#doc td[data-r="0"][data-c="0"]');
      await menu("table-chart");
      await saves("Insert chart puts a bar chart of the table after it",
        `${H}${table}\n:::chart table="t" kind="bar" labels="item" values="cost"\n:::\n`);
      const bars = () => js("Array.from(document.querySelectorAll('#doc .chart rect'), " +
        "(r) => Math.round(Number(r.getAttribute('height')))).join(' ')");
      const before = await bars();
      check(before.split(" ").length === 2 && Number(before.split(" ")[1]) > Number(before.split(" ")[0]),
        "it draws one bar per row, as tall as the value", before);
      await click('#doc td[data-r="0"][data-c="1"]');
      await type("16");
      await press("Enter");
      const after = await bars();
      check(after !== before && Number(after.split(" ")[0]) > Number(after.split(" ")[1]),
        "an edit to the table draws the chart again", after);
      await click("#doc .chart");
      await menu("pic-chart");
      await js(`(() => {
        const p = document.querySelector('.chart-panel');
        p.querySelector('.chart-kind').value = 'line';
        p.querySelector('.chart-title').value = 'Costs';
      })()`);
      await click(".chart-panel .chart-apply");
      await saves("the panel sets the kind and the title", `${H}${table.replace("| 3 |", "| 16 |")}\n` +
        ':::chart table="t" kind="line" labels="item" values="cost" title="Costs"\n:::\n');
      check(await js("!!document.querySelector('#doc .chart path') && " +
        "document.querySelector('#doc .chart figcaption').textContent === 'Costs'"),
      "a line chart draws a line, under its title");
      await click("#doc .chart");
      await menu("pic-remove");
      await saves("Picture, Remove takes the chart away, and the table stays", `${H}${table.replace("| 3 |", "| 16 |")}`);
    },

    // Notes on a cell and on a paragraph: added, shown, and resolved.
    async notes() {
      const table = (cell) => `${H}Plan text.\n\n:::table name="t"\n| "a" |\n| ${cell} |\n:::\n`;
      await load(table("1"));
      await click('#doc td[data-r="0"][data-c="0"]');
      browser.answerPrompts("Why one?");
      await menu("note");
      browser.answerPrompts(null);
      await saves("the table menu's Note gives the chosen cell a note", table('1 {note="Why one?"}'));
      check(await js("document.querySelector('#doc td[data-r=\"0\"][data-c=\"0\"]').classList.contains('has-note') && " +
        "document.querySelector('#doc td[data-r=\"0\"][data-c=\"0\"]').title === 'Note: Why one?'"),
      "the cell is marked, and pointing at it shows the note");
      await click('#doc td[data-r="0"][data-c="0"]');
      await menu("note-resolve");
      await saves("Resolve note takes it away", table("1"));
      await click("#doc p");
      browser.answerPrompts("Too short?");
      await menu("note");
      browser.answerPrompts(null);
      await saves("in text, Note gives the paragraph a note", `${H}{note="Too short?"}\nPlan text.\n\n` +
        ':::table name="t"\n| "a" |\n| 1 |\n:::\n');
      check(await js("document.querySelector('#doc p.has-note').title") === "Note: Too short?",
        "and the paragraph is marked");
      await menu("undo");
      await saves("one undo takes the note back off", table("1"));
    },

    // A checklist ticked by a press on its box, a quote, and a divider put in and taken out.
    async blocks() {
      await load(`${H}Buy pens\n\nCall Sam\n`);
      await select(0, 0, 0);
      await menu("checks");
      await saves("Format, Checklist makes a checklist item", `${H}- [ ] Buy pens\n\nCall Sam\n`);
      await js(`(() => {
        const li = document.querySelector('#doc .li[data-check]');
        const r = li.getBoundingClientRect();
        window.__box = [r.left + 4, r.top + r.height / 2];
      })()`);
      const [x, y] = await js("window.__box");
      await page("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
      await page("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
      await settle();
      await saves("a press on the box ticks it", `${H}- [x] Buy pens\n\nCall Sam\n`);
      await select(1, 0, 0);
      await js("(() => { const k = document.querySelector('.quick [data-quick=\"kind-list\"]'); " +
        "k.value = 'quote'; k.dispatchEvent(new Event('change')); })()");
      await saves("Kind of block, Quote makes a quote", `${H}- [x] Buy pens\n\n> Call Sam\n`);
      check(await js("!!document.querySelector('#doc blockquote')"), "and the page shows it set apart");
      await select(1, 0, 8);
      await menu("divider");
      await saves("Divider puts a line after the caret's block", `${H}- [x] Buy pens\n\n> Call Sam\n\n---\n`);
      check(await js("!document.querySelector('#doc .divider button')"), "a divider shows no button");
    },

    // The status bar's figures: a range's average, count and sum, or the document's lines.
    async figures() {
      await load(`${H}Two words.\n\n:::table name="t"\n| "a" | "b" |\n| 1 | "x" |\n| 4 | 2.5 |\n:::\n`);
      const shown = () => js("document.querySelector('.figures').textContent");
      check(await until("document.querySelector('.figures').textContent === '1 line · 9 characters'"),
        "with no range, the status bar counts the document's lines and characters", await shown());
      await click('#doc td[data-r="0"][data-c="0"]');
      await press("ArrowDown", SHIFT);
      await press("ArrowRight", SHIFT);
      check(await until("document.querySelector('.figures').textContent === 'Average 2.5 · Count 4 · Sum 7.5'"),
        "with a range, it shows the average and sum of its numbers and the count of its values", await shown());
      // The figures follow the selection on the next frame, and the lines after a pause.
      await click('#doc td[data-r="1"][data-c="1"]');
      check(await until("document.querySelector('.figures').textContent === '1 line · 9 characters'"),
        "a press on one cell shows the document's lines again", await shown());
      await click('#doc td[data-r="0"][data-c="0"]', SHIFT);
      check(await until("document.querySelector('.figures').textContent === 'Average 2.5 · Count 4 · Sum 7.5'"),
        "and a Shift+press that chooses the range shows its figures", await shown());
      await press("Escape");
    },

    // A system set to dark makes the page dark; a cell's own fill keeps dark text on it.
    async dark() {
      await load(`${H}Text.\n\n:::table name="t"\n| "a" | "b" |\n| 1 {fill="#ffff00"} | 2 |\n:::\n`);
      const looks = () => js(`JSON.stringify([getComputedStyle(document.body).backgroundColor,
        getComputedStyle(document.querySelector('#doc td[data-r="0"][data-c="0"]')).color,
        getComputedStyle(document.querySelector('#doc td[data-r="0"][data-c="1"]')).color])`);
      await page("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
      const dark = await looks();
      // Light is asked for by name: with no setting, the browser follows the machine's own, which
      // can be dark (a Windows PC set to dark mode).
      await page("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
      const light = await looks();
      await page("Emulation.setEmulatedMedia", { features: [] });
      check(dark === '["rgb(30, 31, 34)","rgb(29, 29, 31)","rgb(227, 227, 227)"]',
        "a dark system makes the page dark, and a filled cell keeps dark text", dark);
      check(light === '["rgb(255, 255, 255)","rgb(29, 29, 31)","rgb(29, 29, 31)"]',
        "and a light one gives the light page back", light);
    },

    // A table command's key stands beside its item in the right-click menu, and runs it from a cell.
    async keys() {
      const table = (formats, note) => `${H}:::table name="t"${formats}\n| "a" |\n| 0.5${note} |\n| 2 |\n:::\n`;
      await load(table("", ""));
      await click('#doc td[data-r="0"][data-c="0"]');
      await press("%", CTRL | SHIFT);
      await saves("Ctrl+Shift+% on a chosen cell gives it the percent format", table("", ' {format="percent:0"}'));
      check(await js("document.activeElement.matches('#doc td.chosen[data-r=\\'0\\'] > .cell-catch')"),
        "and the cell stays chosen, so the next key reaches it");
      await press("~", CTRL | SHIFT);
      await saves("Ctrl+Shift+~ gives it the general format, over any of its column's", table("", ' {format="general"}'));
      browser.answerPrompts("Check");
      await press("F2", SHIFT);
      browser.answerPrompts(null);
      await saves("Shift+F2 asks for the cell's note", table("", ' {format="general" note="Check"}'));
      await press("ArrowDown", ALT);
      check(await js("!!document.querySelector('.filter-panel')"), "Alt+Down opens the column's filter");
      await press("Escape");
      await press("Escape");
      await click('#doc td[data-r="0"][data-c="0"]');
      await page("Input.dispatchMouseEvent", { type: "mousePressed", button: "right", clickCount: 1,
        ...(await js("(() => { const r = document.querySelector('#doc td.chosen').getBoundingClientRect(); " +
          "return { x: r.left + 4, y: r.top + 4 }; })()")) });
      await page("Input.dispatchMouseEvent", { type: "mouseReleased", button: "right", clickCount: 1,
        ...(await js("(() => { const r = document.querySelector('#doc td.chosen').getBoundingClientRect(); " +
          "return { x: r.left + 4, y: r.top + 4 }; })()")) });
      const shown = await js("Array.from(document.querySelectorAll('.menu.context [data-cmd] kbd'), " +
        "(k) => `${k.parentElement.dataset.cmd}=${k.textContent}`).join(' ')");
      check(shown.includes("note=Shift+F2") && shown.includes("format-percent=Ctrl+Shift+%") &&
        shown.includes("filter-column=Alt+\u2193") && shown.includes("fill-down=Ctrl+D"),
        "the right-click menu and its flyouts show each key beside its item", shown);
      await press("Escape");
    },

    // AutoSum: a cell gets the sum of the column above it, open to check; a range gets totals.
    async autosum() {
      const table = (rows) => `${H}:::table name="t"\n| "a" | "b" |\n${rows}:::\n`;
      await load(table('| 1 | 2 |\n| "x" | 3 |\n| 4 | |\n| | |\n'));
      await click('#doc td[data-r="3"][data-c="0"]');
      await press("=", ALT);
      const typed = await js("(() => { const i = document.querySelector('#doc .cell-input'); " +
        "return `${i.value}|${i.value.slice(i.selectionStart, i.selectionEnd)}`; })()");
      check(typed === "=sum(A1:A3)|A1:A3",
        "Alt+= types the sum of the whole column above, its range selected, text and all", typed);
      await press("Enter");
      await saves("and Enter takes it", table('| 1 | 2 |\n| "x" | 3 |\n| 4 | |\n| =sum(A1:A3) | |\n'));
      await click('#doc td[data-r="0"][data-c="1"]');
      await press("ArrowDown", SHIFT);
      await press("ArrowDown", SHIFT);
      await press("=", ALT);
      await saves("a range whose last row is empty gets its total there",
        table('| 1 | 2 |\n| "x" | 3 |\n| 4 | =sum(B1:B2) |\n| =sum(A1:A3) | |\n'));
      await click('#doc td[data-r="0"][data-c="1"]');
      await press("ArrowDown", SHIFT);
      await press("=", ALT);
      check(await js("document.getElementById('status').textContent").then((t) => t.startsWith("The row under")),
        "a row under the range that holds a value is never written over");
      await click('#doc td[data-r="0"][data-c="0"]');
      for (let k = 0; k < 3; k++) await press("ArrowDown", SHIFT);
      await menu("autosum-max");
      await saves("past the table's end a total adds a row, and the flyout gives Max too",
        table('| 1 | 2 |\n| "x" | 3 |\n| 4 | =sum(B1:B2) |\n| =sum(A1:A3) | |\n| =max(A1:A4) | |\n'));
      await menu("undo");
      await saves("one undo takes it back", table('| 1 | 2 |\n| "x" | 3 |\n| 4 | =sum(B1:B2) |\n| =sum(A1:A3) | |\n'));
    },

    // Print and PDF: what only editing uses goes, and so does a block left out of print.
    async print() {
      const calc = ':::table name="calc" invisible="printing"\n| "a" |\n| 1 |\n:::\n\n';
      const t = ':::table name="t"\n| "a" | "b" |\n| 1 | 2 |\n| 3 | 4 |\n:::\n\n';
      const start = `${H}Intro.\n\n${calc}${t}---\n\nEnd.\n`;
      await load(start);
      check(await js("(() => { const b = document.querySelectorAll('#doc > .b.table'); " +
        "return b[0].classList.contains('print-hidden') && !b[1].classList.contains('print-hidden'); })()"),
      "a table left out of print is marked while editing");
      await click('#doc .table[data-name="t"] td[data-r="0"][data-c="0"]');
      await menu("filter-value");
      await media("print");
      const shown = await js(`JSON.stringify((() => {
        const d = (el) => (el ? getComputedStyle(el).display : "absent");
        const t = document.querySelector('#doc .table[data-name="t"]');
        return [d(document.querySelector('#doc .table[data-name="calc"]')), d(t),
          d(t.querySelector('thead tr')), t.querySelector('th.row-number').getBoundingClientRect().width < 1,
          d(t.querySelector('.table-name')),
          d(t.querySelector('.filter-arrow')), d(document.querySelector('.top')),
          Array.from(t.querySelectorAll('tbody tr')).filter((r) => d(r) !== 'none').length,
          getComputedStyle(document.querySelector('#doc .divider')).breakAfter,
          Array.from(t.querySelectorAll('th.name'), (th, c) => th.getBoundingClientRect().left ===
            t.querySelector('tbody tr:not([hidden]) td[data-c="' + c + '"]').getBoundingClientRect().left)
            .every(Boolean)];
      })())`);
      await media("");
      check(shown === '["none","block","none",true,"none","none","none",1,"page",true]',
        "in print the left-out table, the letters, row numbers, controls and menus go, a filter's " +
        "hidden row stays hidden, a divider ends the page, and each value stands under its name", shown);
      await click('#doc .table[data-name="t"] td[data-r="0"][data-c="0"]');
      await menu("filter-clear");
      await menu("table-print");
      await saves("the table menu's Leave out of print marks the table in the file",
        `${H}Intro.\n\n${calc}:::table name="t" invisible="printing"\n| "a" | "b" |\n| 1 | 2 |\n| 3 | 4 |\n:::\n\n` +
        "---\n\nEnd.\n");
      await menu("undo");
      await menu("table-chart");
      await click("#doc .chart");
      await menu("pic-print");
      await saves("Picture, Leave out of print leaves a chosen chart out of print",
        `${H}Intro.\n\n${calc}${t}:::chart table="t" kind="bar" labels="a" values="b" invisible="printing"\n:::\n\n` +
        "---\n\nEnd.\n");
      check(await js("!document.querySelector('.files [data-cmd=\"print\"]').hidden"),
        "File holds Print, which saves a PDF through the browser's dialog");
    },

    // View, Read-only: the document shows and takes no edit; finding and filters still work.
    async readOnly() {
      const start = `${H}Words.\n\n:::table name="t"\n| "a" |\n| 1 |\n| 2 |\n:::\n`;
      await load(start);
      await menu("read-only");
      check(await js("document.body.classList.contains('read-only') && " +
        "document.getElementById('doc').contentEditable === 'false' && " +
        "document.querySelector('.quick [data-cmd=\"strong\"]').disabled && " +
        "!document.querySelector('.quick [data-cmd=\"find\"]').disabled && " +
        "getComputedStyle(document.querySelector('.read-only-mark')).display !== 'none'"),
      "View, Read-only leaves only the bar's tools that look, and marks the page read-only");
      await click("#doc p");
      await type("x");
      await click('#doc td[data-r="0"][data-c="0"]');
      check(await js("!document.querySelector('#doc .cell-input') && " +
        "!!document.querySelector('#doc td.chosen[data-r=\"0\"]')"),
      "a press on a cell chooses it without opening it");
      await press("Delete");
      await saves("typing and Delete change nothing", start);
      // A key runs no command the menu leaves out, so nothing asks for words it then refuses.
      await js("window.__asked = 0; window.__prompt = window.prompt; " +
        "window.prompt = () => { window.__asked += 1; return 'Count again'; }");
      await press("F2", SHIFT);
      await press("k", CTRL);
      const said = await js("document.getElementById('status').textContent");
      await js("window.prompt = window.__prompt");
      check(await js("window.__asked") === 0 && said.startsWith("The page is read-only"),
        "Shift+F2 and Ctrl+K on a chosen cell ask nothing, and the page says it is read-only",
        `${await js("window.__asked")} ${said}`);
      await rightClick('#doc td.chosen');
      check(await js("document.querySelector('.menu.context [data-cmd=\"row-above\"]').disabled && " +
        "!document.querySelector('.menu.context [data-cmd=\"filter-value\"]').disabled"),
      "the table menu leaves only what looks: a filter, not a new row");
      await press("Escape");
      await click('#doc td[data-r="0"][data-c="0"]');
      await menu("filter-value");
      check(await js("Array.from(document.querySelectorAll('#doc tbody tr')).filter((r) => !r.hidden).length") === 1,
        "a filter still narrows the rows");
      await menu("filter-clear");
      check(await js("Array.from(document.querySelectorAll('#doc tbody tr')).filter((r) => !r.hidden).length === 2 && " +
        "!document.querySelector('#doc .filter-arrow.on')"),
      "Show all rows shows every row, and no column's arrow says a filter stands");
      // Last, since the bar takes the focus from the chosen cell.
      await press("h", CTRL);
      check(await js("!document.querySelector('.find').hidden && " +
        "document.querySelector('.find .replace-part').hidden"),
      "Ctrl+H opens the find bar without its replace part");
      await press("Escape");
      await menu("read-only");
      await click("#doc p");
      await type("x");
      check((await js("ksmd.source()")) !== start, "View, Read-only again turns editing back on");
      check(await js("Array.from(document.querySelectorAll('.quick button, .menu [data-cmd=\"replace\"]'))" +
        ".filter((b) => b.disabled && !['undo', 'redo', 'fill'].includes(b.dataset.cmd || b.closest('[data-colour]')?.dataset.colour) && " +
        "!document.querySelector(`.menu.context [data-cmd=\"${b.dataset.cmd}\"]`)).length === 0"),
      "and every text tool of the bar can be pressed again");
    },

    // Repeat: with nothing to redo, Ctrl+Y and F4 do the last command again, where the person is.
    async repeat() {
      const width = () => js("document.querySelector('#doc .table thead tr:last-child').cells.length - 1");
      const redo = () => js("(() => { const b = document.querySelector('.quick [data-cmd=\"redo\"]'); " +
        "return `${b.getAttribute('aria-label')}:${b.disabled}`; })()");
      await load(`${H}One two\n\n:::table name="t"\n| "a" | "b" |\n| 1 | 2 |\n:::\n`);
      await click('#doc td[data-r="0"][data-c="0"]');
      await menu("column-right");
      check(await width() === 3 && await redo() === "Repeat:false",
        "after a command, Redo becomes Repeat", `${await width()} ${await redo()}`);
      await press("y", CTRL);
      check(await width() === 4, "Ctrl+Y inserts another column", String(await width()));
      await press("F4");
      check(await width() === 5, "and so does F4", String(await width()));
      await menu("undo");
      check(await redo() === "Redo:false", "after an undo it is Redo again", await redo());
      await press("y", CTRL);
      check(await width() === 5, "and Ctrl+Y redoes", String(await width()));
      await click("#doc p");
      await select(0, 0, 0, 3);
      await press("b", CTRL);
      await select(0, 0, 4, 7);
      await press("F4");
      check((await js("ksmd.source()")).includes("**One** **two**"),
        "in text, F4 repeats a mark on a new selection", await js("ksmd.source()"));
      await select(0, 0, 7);
      await type("!");
      check(await redo() === "Redo:true", "typing forgets what would be repeated", await redo());
    },

    // A press chooses a cell and a double press opens it, as in a spreadsheet.
    async cellPress() {
      const table = (v) => `${H}:::table name="t"\n| "a" |\n| ${v} |\n:::\n`;
      await load(table('"Pens"'));
      await click('#doc td[data-r="0"][data-c="0"]');
      check(await js("!document.querySelector('#doc .cell-input') && " +
        "document.activeElement.matches('#doc td.chosen[data-r=\"0\"] > .cell-catch')"),
      "a press chooses the cell without opening it");
      await type("Ink");
      await press("Enter");
      await saves("typing on a chosen cell replaces its value", table('"Ink"'));
      await openCell('#doc td[data-r="0"][data-c="0"]');
      check(await js("(() => { const i = document.querySelector('#doc .cell-input'); " +
        "return !!i && i.selectionStart === 3 && i.selectionEnd === 3; })()"),
      "a double press opens it, the caret after its text");
      await type("s");
      await press("Enter");
      await saves("so typing there adds to the value", table('"Inks"'));
      // An input method composes from the first key on a chosen cell: the focus stands where
      // text can be typed, or Windows keeps the input method off until the cell opens ("bい").
      await click('#doc td[data-r="0"][data-c="0"]');
      await page("Input.imeSetComposition", { text: "b", selectionStart: 1, selectionEnd: 1 });
      await page("Input.imeSetComposition", { text: "び", selectionStart: 1, selectionEnd: 1 });
      await page("Input.insertText", { text: "び" });
      await press("Enter");
      await saves("a composition on a chosen cell replaces its value", table('"び"'));
    },

    // A touch screen: a long press opens the table's menu, and a double tap opens the cell.
    async touch() {
      await load(`${H}:::table name="t"\n| "a" | "b" |\n| 1 | 2 |\n:::\n`);
      // Where cell B1 stands now: choosing a cell can take the empty line above the table away.
      const where = async () => {
        const at = await js("(() => { const r = document.querySelector('#doc td[data-r=\"0\"][data-c=\"1\"]')" +
          ".getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()");
        return [{ x: at[0], y: at[1] }];
      };
      let point = await where();
      const tap = async () => {
        await page("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point });
        await page("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      };
      await page("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
      try {
        // The finger stays down until the menu shows, as a person's does, and then lifts.
        await page("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point });
        const shown = await until("!document.querySelector('.menu.context').hidden", 5000);
        await page("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        check(shown && await js("!document.querySelector('.menu.context').hidden && " +
          "document.querySelector('#doc td.chosen').dataset.c === '1'"),
        "a long press on a cell chooses it and opens the table's menu");
        await press("Escape");
        point = await where();
        await tap();
        await tap();
        check(await until("document.activeElement.getAttribute('aria-label') === 'Cell B1'"),
          "a double tap opens the cell");
        await press("Escape");
      } finally {
        await page("Emulation.setTouchEmulationEnabled", { enabled: false });
      }
    },

    async contents() {
      const start = `${H}# One\n\nText.\n\n## Two\n\nMore.\n\n### Three\n\nEnd.\n`;
      await load(start);
      const listed = () => js("Array.from(document.querySelectorAll('.contents-list li'))" +
        ".map((li) => `${li.className}:${li.textContent}`).join('|')");
      check(await js("document.querySelector('.contents').hidden"), "the contents start hidden");
      await menu("contents");
      check(await listed() === "level-1:One|level-2:Two|level-3:Three",
        "View, Contents lists the headings, each by its level", await listed());
      check(await js("localStorage.getItem('ksmd.contents')") === "1", "and the choice is kept in the browser");
      await select(1, 0, 0);
      await press("2", CTRL | ALT);
      check(await listed() === "level-1:One|level-2:Text.|level-2:Two|level-3:Three",
        "a paragraph made a heading joins the list at once", await listed());
      await saves("the contents change nothing in the document",
        `${H}# One\n\n## Text.\n\n## Two\n\nMore.\n\n### Three\n\nEnd.\n`);
      await menu("undo");
      await js("document.body.style.minHeight = '3000px'");
      await click('.contents-list a[data-k="2"]');
      await until("JSON.stringify(ksmd.selection().a) === '[0,4,0,0]'", 3000);
      const sel = await js("JSON.stringify(ksmd.selection().a)");
      check(sel === "[0,4,0,0]", "a press on a heading puts the caret at its start", sel);
      // The mark follows the `scroll` event, which the browser sends with a later frame.
      check(await until("document.querySelector('.contents-list a[aria-current]').textContent === 'Three'"),
        "and the heading scrolled to is marked as the one being read",
        await js("document.querySelector('.contents-list a[aria-current]').textContent"));
      await js("document.body.style.minHeight = ''");
      await page("Page.reload", {});
      await until("document.documentElement.dataset.ready === '1'");
      check(await js("!document.querySelector('.contents').hidden"), "a page opened again shows the contents still");
      await click(".contents-close");
      check(await js("document.querySelector('.contents').hidden && localStorage.getItem('ksmd.contents') === '0'"),
        "its close button hides them, and that choice is kept too");
    },

    // The edge between the contents and the document drags, as VS Code's side bar does, within
    // limits that leave the document room. The keys move it too, and the width is kept.
    async contentsWidth() {
      const start = `${H}# One\n\nText.\n`;
      await load(start);
      if (await js("document.querySelector('.contents').hidden")) await menu("contents");
      const wide = () => js("Math.round(document.querySelector('.contents').getBoundingClientRect().width)");
      const room = () => js("Math.round(document.getElementById('doc').getBoundingClientRect().left - " +
        "document.querySelector('.contents').getBoundingClientRect().right)");
      const edge = ".contents-edge";
      check(await js(`(() => { const e = document.querySelector("${edge}");
        return !!e && e.getAttribute("role") === "separator" && e.tabIndex === 0 && !!e.getAttribute("aria-label"); })()`),
      "the contents' edge is a separator that the keyboard reaches, with a name");
      check(await wide() === 240, "the contents start 240 pixels wide", String(await wide()));
      await drag(edge, 100);
      check(await wide() === 340, "a drag of the edge widens them", String(await wide()));
      check(await room() >= 0, "and the document moves aside, under none of it", String(await room()));
      await drag(edge, -400);
      check(await wide() === 160, "they narrow to 160 pixels at the least", String(await wide()));
      await drag(edge, 2000);
      check(await wide() === 480, "and widen to 480 at the most", String(await wide()));
      await js(`document.querySelector("${edge}").focus()`);
      await press("ArrowLeft");
      check(await wide() === 464, "Left on the focused edge narrows them by 16 pixels", String(await wide()));
      check(await js(`document.querySelector("${edge}").getAttribute("aria-valuenow")`) === "464",
        "and the separator says the width");
      await press("Home");
      check(await wide() === 160, "Home narrows them to the least");
      await press("End");
      check(await wide() === 480, "End widens them to the most");
      await page("Page.reload", {});
      await until("document.documentElement.dataset.ready === '1'");
      check(await wide() === 480, "a page opened again keeps the width", String(await wide()));
      await resize(800, 900);
      const body = () => js("Math.round(document.getElementById('doc').getBoundingClientRect().width)");
      check(await body() >= 400, "in a narrower window the document keeps 400 pixels",
        `${await wide()} ${await body()}`);
      await drag(edge, 2000);
      check(await body() >= 400, "and a drag cannot take them", `${await wide()} ${await body()}`);
      await resize();
      const [x, y] = await js(`(() => { const r = document.querySelector("${edge}").getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
      await doubleClickAt(x, y);
      check(await wide() === 240, "a double-click on the edge gives the first width back", String(await wide()));
      await load(start);
      await saves("the width changes nothing in the document", start);
    },
  };
}
