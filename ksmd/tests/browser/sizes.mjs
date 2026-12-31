// A table's column widths and row heights, as a spreadsheet keeps them: a drag of a column
// letter's right edge or a row number's bottom edge, a double-click there, Alt+Left and Alt+Right,
// and Column width… and Row height… typed in. Text runs on over empty cells, a number too wide
// shows ###, and a wide table scrolls sideways with its first column in sight. Each is driven
// through the browser's own input events, as `main.mjs` drives the rest, and checked by the saved
// source and its undo.
// `sizes(t)` takes the driver's calls and `main.mjs`'s helpers, and returns its sections.
import { ALT, CTRL, H, SHIFT, check, waitFor } from "./drive.mjs";

// **A failure of a menu check says what happened, in order**: each mouseover's item, each scroll,
// and each time a flyout opened or closed. Both short-window checks failed on the user's Windows
// PC with the flyout closed, which a run here never showed. Each run starts a fresh record; the
// listeners go in once.
const menuSeen = `(() => { window.__menuSeen = []; if (window.__menuSeenOn) return true; window.__menuSeenOn = true;
  const seen = (item) => window.__menuSeen.push(item);
  const what = (el) => el && el.closest ? ((el.closest('.menu > *') || el).textContent || el.className || el.tagName).trim().slice(0, 24) : String(el);
  document.addEventListener('mouseover', (e) => seen('over:' + what(e.target)), true);
  document.addEventListener('scroll', (e) => seen('scroll:' + (e.target.className || 'page') + '@' + (e.target.scrollTop === undefined ? window.scrollY : e.target.scrollTop)), true);
  new MutationObserver((ms) => { for (const m of ms) if (m.target.classList.contains('flyout'))
    seen((m.target.hidden ? 'shut:' : 'open:') + what(m.target.parentElement.firstElementChild)); })
    .observe(document.body, { attributes: true, attributeFilter: ['hidden'], subtree: true }); return true; })()`;


export function sizes({ page, media, js, settle, until, press, type, click, drag, menu, load, saves, source, openCell,
  doubleClickAt, rightClick, resize }) {
  // The middle of an element, for a press at a point.
  const middleOf = (selector) => js(`(() => { const r = document.querySelector(${JSON.stringify(selector)})
    .getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  return {
  // The widest cell of a column keeps its one line as it opens. The box's frame took the room of
  // its last letters, which went to a second line: Home, then X, gave 1234X.5.
  async widestCellOpened() {
    const cells = (value) => `${H}:::table name="t"\n| "x" | "cost" |\n| ${value} | 800 |\n:::\n`;
    for (const [value, want] of [["1234.5", '"X1234.5"'], ['"Groceries"', '"XGroceries"'], ["2026-10-23", '"X2026-10-23"']]) {
      await load(cells(value));
      await click('#doc td[data-c="0"]');
      await press("F2");
      const tall = await js("(() => { const i = document.querySelector('.cell-input'); " +
        "return i.scrollHeight / parseFloat(getComputedStyle(i).lineHeight); })()");
      check(tall < 2, `${value} opens on one line`, tall);
      await press("Home");
      await type("X");
      await press("Enter");
      await saves("and Home goes to its first letter", cells(want));
    }
  },

  // Condition opens in a filter's panel, whose values then make room for it: OK went under the
  // window's edge.
  async conditionInSight() {
    await load(`${H}:::table name="t"\n| "Count" |\n${Array.from({ length: 40 }, (_, i) => `| ${i} |\n`).join("")}:::\n`);
    await click("#doc .filter-arrow");
    await click(".filter-panel summary");
    await until("document.querySelector('.filter-panel details').open");
    await settle();
    const past = await js("document.querySelector('.filter-ok').getBoundingClientRect().bottom - window.innerHeight");
    check(past <= 0, "OK stays in sight as Condition opens", past);
    const wide = await js("(() => { const p = document.querySelector('.filter-panel').getBoundingClientRect(); " +
      "return document.querySelector('.filter-panel details input').getBoundingClientRect().right - p.right; })()");
    check(wide <= 0, "and its value keeps inside the panel", wide);
    await press("Escape");
  },

  // Column widths and row heights, as a spreadsheet keeps them: a drag of a column letter's right
  // edge or of a row number's bottom edge, a double-click there, and Alt+Left and Alt+Right in a
  // cell. Each is one undo step, and the cells stay as they were. A text runs on over the empty
  // cells to its right, and a number too wide for its column shows ###.
  // Caution: **Wait for what each event shows** before the next step: a press can be handled after
  // the call that sent it returns, and reading the source takes the open cell, as a save does.
  async widths() {
    const rows = `| "a" | "b" | "c" |\n| 1 | 2 | =A1+B1 |\n:::\n`;
    const sized = `${H}:::table name="t" char_widths="10,10,20"\n${rows}`;
    const widths = async () => {
      const m = (await source()).match(/ char_widths="([0-9.,]*)"/);
      return m ? m[1].split(",").map(Number) : [];
    };
    const shownWidths = "Array.from(document.querySelectorAll('#doc col')).map((c) => c.style.width).join()";
    // Runs a step, and waits until the widths the page shows differ from those before it.
    const resized = async (step) => {
      const was = await js(shownWidths);
      await step();
      return until(`${shownWidths} !== ${JSON.stringify(was)}`);
    };
    // Alt+Left outside a cell goes back in the browser's history, so a cell that does not open
    // stops the section.
    const openAt = async (column) => {
      await openCell(`#doc td[data-r="0"][data-c="${column}"]`);
      const name = `Cell ${"ABC"[column]}1`;
      if (!await until(`document.activeElement.getAttribute("aria-label") === "${name}"`)) {
        throw new Error(`${name} did not open; the focus is on ${await js("document.activeElement.outerHTML.slice(0, 80)")}`);
      }
    };
    const px = (c) => js(`document.querySelectorAll("#doc th.letter")[${c}].getBoundingClientRect().width`);
    const cellsKept = async (what) => {
      const got = await source();
      check(got.endsWith(`\n${rows}`) &&
        await js("document.querySelector('#doc td[data-r=\"0\"][data-c=\"2\"]').textContent") === "3",
      what, got);
    };

    await load(sized);
    const before = [await px(0), await px(1)];
    await resized(() => drag('#doc .col-edge[data-edge="0"]', 60));
    const dragged = await widths();
    check(dragged.length === 3 && dragged[0] > 10 && dragged[1] === 10 && dragged[2] === 20,
      "dragging column A's right edge widens A alone, in characters", JSON.stringify(dragged));
    const after = [await px(0), await px(1)];
    check(Math.abs(after[0] - before[0] - 60) <= 8 && Math.abs(after[1] - before[1]) < 1,
      "column A grows by the distance dragged, and B keeps its width", `${before} -> ${after}`);
    await cellsKept("the cells and the formula's value stay as they were");
    await menu("undo");
    await saves("one undo gives the widths before the drag back", sized);
    await resized(() => menu("redo"));
    check((await widths()).join() === dragged.join(), "and redo the dragged ones again");
    await drag('#doc .col-edge[data-edge="0"]', 0);
    check((await widths()).join() === dragged.join(),
      "a press on the edge that does not move changes nothing");
    const window = await js("window.innerWidth");
    await load(`${H}:::table name="t" char_widths="200,10,20"\n${rows}`);
    const wide = await js("document.querySelector('#doc .table table').getBoundingClientRect().width");
    check(wide > window, "a table as wide as its columns reaches past a narrower window",
      `${wide} in ${window}`);

    await load(sized);
    check(await js("document.getElementById('doc').firstElementChild.classList.contains('gap')"),
      "an opened document that starts with a table puts the caret on an empty line above it");
    await openAt(1);
    check(true, "a press on a cell opens it, although the empty line above the table goes");
    await resized(() => press("ArrowRight", ALT));
    check(await until("document.activeElement.getAttribute('aria-label') === 'Cell B1'"),
      "the cell stays open after Alt+Right");
    await resized(() => press("ArrowRight", ALT));
    check((await widths()).join() === "10,12,20", "Alt+Right in a cell makes its column one character wider",
      (await widths()).join());
    await resized(() => menu("undo"));
    check((await widths()).join() === "10,11,20", "each press is one undo step", (await widths()).join());
    await openAt(1);
    for (let i = 0; i < 3; i++) await resized(() => press("ArrowLeft", ALT));
    check((await widths()).join() === "10,8,20", "Alt+Left makes it narrower", (await widths()).join());
    for (let i = 0; i < 4; i++) await menu("undo");
    await saves("undo goes back one press at a time", sized);
    // On a chosen cell too: left to the browser, Alt+Left goes back a page, out of the editor.
    await click('#doc td[data-r="0"][data-c="1"]');
    const href = await js("location.href");
    await resized(() => press("ArrowRight", ALT));
    check((await widths()).join() === "10,11,20" && await js("location.href") === href &&
      await js("!!document.querySelector('#doc td.chosen[data-c=\"1\"]')"),
    "Alt+Right on a chosen cell makes its column wider, and the page stays");
    await cellsKept("the cells stay as they were");

    // A table without widths: each column fits its text, and a drag gives one column a width.
    await load(`${H}:::table name="t"\n${rows}`);
    await resized(() => drag('#doc .col-edge[data-edge="1"]', 40));
    const made = await widths();
    check(made.length === 3 && made[0] === 0 && made[1] > 3 && made[2] === 0,
      "a table without widths gives the dragged column one, and the others still fit their text",
      JSON.stringify(made));
    await cellsKept("and its cells stay as they were");

    // A double-click on a column's edge fits it to its widest value; on a row's edge, the row to
    // its lines. A drag of a row's edge gives it a height in points.
    const long = `${H}:::table name="t" char_widths="2,2"\n| "a" | "b" |\n| "a long value here" | 12345678 |\n` +
      `| | "x" |\n:::\n`;
    await load(long);
    check(await js("document.querySelector('#doc td[data-r=\"0\"][data-c=\"1\"]').classList.contains('narrow')"),
      "a number too wide for its column shows ###, as in Excel");
    check(await js("document.querySelector('#doc td[data-r=\"0\"][data-c=\"0\"]').classList.contains('clip')"),
      "a text is cut where the next cell holds a value");
    await resized(async () => doubleClickAt(...await middleOf('#doc .col-edge[data-edge="0"]')));
    const fitted = await widths();
    check(fitted[0] >= 8 && fitted[1] === 2, "a double-click on A's edge fits A to its widest value",
      JSON.stringify(fitted));
    // With every cell chosen by Ctrl+A, a double-click on one column's edge fits every column.
    await resized(() => menu("undo"));
    await click('#doc td[data-r="0"][data-c="0"]');
    await press("a", CTRL);
    await resized(async () => doubleClickAt(...await middleOf('#doc .col-edge[data-edge="0"]')));
    const all = await widths();
    check(all[0] >= 8 && all[1] >= 4, "with every cell chosen, a double-click on A's edge fits every column, as in Excel",
      JSON.stringify(all));
    await click('#doc td[data-r="0"][data-c="0"]');
    const tall = () => js("Math.round(document.querySelectorAll('#doc tbody tr')[0].getBoundingClientRect().height)");
    const was = await tall();
    await page("Input.dispatchMouseEvent", { type: "mouseMoved", x: 0, y: 0 });
    const [ex, ey] = await middleOf('#doc .row-edge[data-edge="0"]');
    await page("Input.dispatchMouseEvent", { type: "mousePressed", x: ex, y: ey, button: "left", clickCount: 1 });
    await page("Input.dispatchMouseEvent", { type: "mouseMoved", x: ex, y: ey + 30, button: "left", buttons: 1 });
    await page("Input.dispatchMouseEvent", { type: "mouseReleased", x: ex, y: ey + 30, button: "left", clickCount: 1 });
    await waitFor(async () => / heights="\d+,"/.test(await source()));
    const height = (await source()).match(/ heights="(\d+),"/);
    check(!!height && Math.abs(Number(height[1]) / 0.75 - was - 30) <= 4,
      "dragging row 1's bottom edge down gives it a height in points", `${was} ${height && height[1]}`);
    check(Math.abs(await tall() - Number(height ? height[1] : 0) / 0.75) <= 1, "and the row stands that tall",
      String(await tall()));
    await doubleClickAt(...await middleOf('#doc .row-edge[data-edge="0"]'));
    await waitFor(async () => !(await source()).includes("heights="));
    check(!(await source()).includes("heights="), "a double-click on the edge fits the row to its lines again");
  },

  // Column width and row height typed as numbers, as Excel's dialogs take them: a column's width
  // in characters, and a row's height in points, which cuts what is taller.
  async sizes() {
    const tall0 = () => js("Math.round(document.querySelector('#doc tbody tr').getBoundingClientRect().height)");
    const t3 = (attrs) => `${H}:::table name="t"${attrs}\n| "a" | "b" | "c" |\n| 1 | 2 | 3 |\n| 4 | 5 | 6 |\n:::\n`;
    await load(t3(""));
    check(await js("!!document.querySelector('.menubar [data-cmd=\"column-width\"]') && " +
      "!!document.querySelector('.menu.context [data-cmd=\"row-height\"]')"),
    "the Table menu and the right-click menu hold Column width and Row height");
    const tallMenu = await js("(() => { const m = document.querySelector('.menu.context'); m.hidden = false; " +
      "const h = m.getBoundingClientRect().height; m.hidden = true; return Math.round(h); })()");
    check(tallMenu <= 600, "and the right-click menu still fits a window 600 pixels tall", String(tallMenu));
    // A refused answer is asked for again, and Cancel ends it.
    const answer = (text) => js(`window.__n = 0; window.prompt = () => (window.__n++ === 0 ? ${JSON.stringify(text)} : null)`);
    const status = () => js("document.getElementById('status').textContent");
    await click('#doc td[data-r="0"][data-c="0"]');
    await answer("12");
    await menu("column-width");
    await saves("Column width 12 gives the column a width of 12 characters, and the others fit their text",
      t3(' char_widths="12,,"'));
    const chars = await js(`(() => { const w = document.querySelector("#doc .table");
      const th = w.querySelector("thead tr").cells[1];
      return Math.round(10 * (th.getBoundingClientRect().width - w.metrics.pad) / w.metrics.ch) / 10; })()`);
    check(Math.abs(chars - 12) <= 0.2, "and the page shows twelve characters of the digit 0", String(chars));
    for (const wrong of ["256", "0", "abc", "12.25"]) {
      await answer(wrong);
      await menu("column-width");
      check((await status()).includes("0.5 to 255"), `a width of ${wrong} is refused, and the page says why`, await status());
    }
    await saves("so nothing changes", t3(' char_widths="12,,"'));
    await click('#doc td[data-r="1"][data-c="1"]');
    await answer("30");
    await menu("row-height");
    await saves("Row height 30 gives the chosen row a height of 30 points", t3(' char_widths="12,," heights=",30"'));
    const tall = () => js("Math.round(document.querySelectorAll('#doc tbody tr')[1].getBoundingClientRect().height)");
    check(await tall() === 40, "and the row stands 40 pixels tall", String(await tall()));
    await media("print");
    check(await tall() === 40, "on paper too", String(await tall()));
    await media("");
    for (const wrong of ["5", "410", "x", "20.5"]) {
      await answer(wrong);
      await menu("row-height");
      check((await status()).includes("6 to 409"), `a height of ${wrong} is refused, and the page says why`, await status());
    }
    await answer("");
    await menu("row-height");
    await saves("an empty answer takes the height away", t3(' char_widths="12,,"'));
    await answer(null);
    await menu("row-height");
    await saves("and Cancel changes nothing", t3(' char_widths="12,,"'));
    await menu("undo");
    await menu("undo");
    await menu("undo");
    await saves("each change was one step of undo", t3(""));
    // Every column chosen takes the width, and an empty answer lets them fit their text again.
    await click('#doc td[data-r="0"][data-c="0"]');
    await press("a", CTRL);
    await answer("8.5");
    await menu("column-width");
    await saves("with every column chosen, each takes the width", t3(' char_widths="8.5,8.5,8.5"'));
    await answer("");
    await menu("column-width");
    await saves("and an empty answer lets each fit its text again", t3(""));
    // Row height: the names row takes the height its text needs, and rows a filter hides keep theirs.
    // Row height on the names row asks nothing and changes nothing.
    const heightOff = async (start) => {
      await js("window.__asked = false; window.prompt = () => { window.__asked = true; return '30'; }");
      await menu("row-height");
      const off = !await js("window.__asked") && await js("ksmd.source()") === start;
      // The item cannot be pressed, so its menu stays open; Esc closes it before the next press,
      // which would land on the menu instead.
      await press("Escape");
      await until("document.querySelector('.menu.context').hidden");
      return off;
    };
    await click('#doc th.name[data-c="0"]');
    check(await heightOff(t3("")), "Row height cannot be pressed on the names row");
    const t1 = (attrs) => `${H}:::table name="t"${attrs}\n| "a" |\n| 1 |\n| 2 |\n| 3 |\n:::\n`;
    await load(t1(' filter="not:2"'));
    await click('#doc td[data-r="0"][data-c="0"]');
    // Shift+click reaches from the chosen cell, so the first must be chosen before it.
    check(await until("!!document.querySelector('#doc td.chosen[data-r=\"0\"]')"),
      "a press chooses the first row's cell");
    await click('#doc td[data-r="2"][data-c="0"]', SHIFT);
    await answer("30");
    await menu("row-height");
    await saves("Row height across a row a filter hides leaves that row as it was",
      t1(' heights="30,,30" filter="not:2"'));
    await menu("undo");
    await saves("in one step of undo", t1(' filter="not:2"'));
    await load(t1(' heights="30,40,30" filter="not:2"'));
    await click("#doc tr:nth-child(1) > th.row-number");
    await click("#doc tr:nth-child(3) > th.row-number", SHIFT);
    await doubleClickAt(...await middleOf('#doc .row-edge[data-edge="0"]'));
    await saves("a double-click on the edge of chosen rows leaves the hidden one its height too",
      t1(' heights=",40," filter="not:2"'));
    await load(`${H}:::table name="e"\n| "a" |\n:::\n`);
    await click('#doc th.name[data-c="0"]');
    check(await heightOff(`${H}:::table name="e"\n| "a" |\n:::\n`), "nor on a table with no data rows");
    // A row lower than its text cuts it, as Excel's does.
    await load(`${H}:::table name="t" heights="12"\n| "a" |\n| "one\\ntwo\\nthree" |\n:::\n`);
    check(await tall0() <= 17, "a row of 12 points cuts a cell of three lines", String(await tall0()));
  },

  // Wrap text, as Excel's: Format, Wrap text breaks a chosen cell's text into lines at its column's
  // width, its row grows to show them, and pressed again it stops.
  async wrapText() {
    const long = `"a text much longer than its column is wide"`;
    const t = (look) => `${H}:::table name="t" char_widths="10,10"\n| "a" | "b" |\n| ${long}${look} | |\n:::\n`;
    const tall = () => js("Math.round(document.querySelector('#doc tbody tr').getBoundingClientRect().height)");
    const td = "document.querySelector('#doc td[data-r=\"0\"][data-c=\"0\"]')";
    await load(t(""));
    const one = await tall();
    check(await js(`${td}.scrollWidth > ${td}.clientWidth`), "a long text runs on past its column");
    await click('#doc td[data-r="0"][data-c="0"]');
    await menu("wrap-text");
    await saves("Wrap text marks the chosen cell", t(' {wrap="on"}'));
    check(await tall() >= one * 3 && await js(`${td}.scrollWidth <= ${td}.clientWidth + 1`),
      "its text breaks into lines at the column's width, and the row grows to show them", `${one} -> ${await tall()}`);
    check(await js("!!document.querySelector('.menu.context [data-cmd=\"wrap-text\"]')"),
      "the right-click menu holds Wrap text too");
    // **Each item tells whether its look is on at the chosen cell**, as the quick access bar does.
    const ticked = (sel) => js(`[...document.querySelectorAll('${sel}')].map((el) => ` +
      "el.getAttribute('aria-checked') || el.getAttribute('aria-pressed')).join(' ')");
    check(await ticked('.menu [data-cmd="wrap-text"]') === "true true true",
      "the menu bar's two and the right-click menu's Wrap text are ticked on the cell that wraps",
      await ticked('.menu [data-cmd="wrap-text"]'));
    await click('#doc td[data-r="0"][data-c="1"]');
    check(await ticked('.menu [data-cmd="wrap-text"]') === "false false false",
      "and not once another cell is chosen", await ticked('.menu [data-cmd="wrap-text"]'));
    await click('.quick [data-cmd="align-center"]');
    check(await ticked('.quick [data-cmd="align-center"], .menubar [data-cmd="align-center"]') ===
      "true true", "a cell centred presses Centre in on the bar and ticks it in the Format menu",
    await ticked('.quick [data-cmd="align-center"], .menubar [data-cmd="align-center"]'));
    await click('#doc td[data-r="0"][data-c="0"]');
    check(await ticked('.quick [data-cmd="align-center"]') === "false",
      "and the bar lets it out on a cell that is not centred");
    await menu("undo");
    await click('#doc td[data-r="0"][data-c="0"]');
    await menu("wrap-text");
    await saves("pressed again on a cell that wraps, it stops", t(""));
    check(await tall() === one, "and the row is one line tall again", String(await tall()));
    await load(`${H}:::table name="t" char_widths="10" heights="15"\n| "a" |\n| ${long} {wrap="on"} |\n:::\n`);
    check(await tall() <= 21, "a row with a height keeps it, and cuts the wrapped lines", String(await tall()));
  },

  // A cell's font, as Excel's: Ctrl+B, Ctrl+I, Ctrl+U and Alt+Shift+5 on chosen cells make the
  // whole cell bold, italic, underlined or struck through, and pressed again take it away. The
  // menus tell which is on, and Clear format takes them all.
  async cellFont() {
    const t = (look, look2 = "") => `${H}:::table name="t"\n| "a" | "b" |\n| "x"${look} | "y"${look2} |\n:::\n`;
    const td = (c) => `document.querySelector('#doc td[data-r="0"][data-c="${c}"]')`;
    const style = (c) => js(`(() => { const s = getComputedStyle(${td(c)}); ` +
      "return [s.fontWeight, s.fontStyle, s.textDecorationLine].join(' '); })()");
    await load(t(""));
    await click('#doc td[data-r="0"][data-c="0"]');
    await click('#doc td[data-r="0"][data-c="1"]', SHIFT);
    await press("b", CTRL);
    await saves("Ctrl+B makes the chosen cells bold", t(' {bold="on"}', ' {bold="on"}'));
    await press("i", CTRL);
    await press("u", CTRL);
    await press("5", ALT | SHIFT);
    await saves("Ctrl+I, Ctrl+U and Alt+Shift+5 add italic, an underline and a line through",
      t(' {bold="on" italic="on" underline="on" strike="on"}', ' {bold="on" italic="on" underline="on" strike="on"}'));
    check(await style(0) === "700 italic underline line-through", "the cell shows all four", await style(0));
    const ticked = (sel) => js(`[...document.querySelectorAll('${sel}')].map((el) => ` +
      "el.getAttribute('aria-checked') || el.getAttribute('aria-pressed')).join(' ')");
    check(await ticked('.quick [data-cmd="strong"], .menubar [data-cmd="underline"]') === "true true true",
      "the bar presses Strong in, and the Format and Table menus tick Underline",
      await ticked('.quick [data-cmd="strong"], .menubar [data-cmd="underline"]'));
    check(await js("!!document.querySelector('.menu.context [data-cmd=\"strike\"]')"),
      "the right-click menu holds the font too");
    await click('#doc td[data-r="0"][data-c="0"]');
    await press("b", CTRL);
    await saves("pressed again on a bold cell, Ctrl+B takes the bold away",
      t(' {italic="on" underline="on" strike="on"}', ' {bold="on" italic="on" underline="on" strike="on"}'));
    await menu("look-clear");
    await saves("Clear format takes the rest away", t("", ' {bold="on" italic="on" underline="on" strike="on"}'));
    await menu("undo");
    await menu("undo");
    await saves("each is one step of undo", t(' {bold="on" italic="on" underline="on" strike="on"}',
      ' {bold="on" italic="on" underline="on" strike="on"}'));

    // A column with no width fits its bold text, and the first cell's own font moves no column.
    // DejaVu Sans's bold is much wider than its plain; where it is missing, the page's own font does.
    await js("document.querySelector('#doc').style.fontFamily = 'DejaVu Sans'");
    const first = () => js("[...document.querySelectorAll('#doc col')].map((c) => c.style.width).join(' ')");
    const wide = (one, two) => `${H}:::table name="t"\n| "a" | "b" | "c" |\n| "x"${one} | 1 | 1 |\n` +
      `| "Total for the whole first quarter"${two} | 1234567890123.45${two} | 1 |\n:::\n`;
    const cut = () => js(`[0, 1].map((c) => { const cell = document.querySelector('#doc td[data-r="1"][data-c="' + c + '"]');
      const range = document.createRange(); range.selectNodeContents(cell);
      return range.getBoundingClientRect().width > cell.getBoundingClientRect().width - 2; }).join(' ')`);
    await load(wide("", ' {bold="on"}'));
    check(await cut() === "false false", "a column with no width fits its bold text and number", await cut());
    await load(wide("", ""));
    const plain = await first();
    await load(wide(' {size=24 bold="on"}', ""));
    check(await first() === plain, "a size and bold on the first cell leave each column as wide as it was",
      `${plain} | ${await first()}`);
    await js("document.querySelector('#doc').style.fontFamily = ''");
  },

  // Centre across columns, as Excel's Center Across Selection: a value shows centred over the
  // empty cells to its right that are centred across too, and stays in its own cell. A value
  // typed into one of them ends the run at once.
  async acrossColumns() {
    const t = (a, b) => `${H}:::table name="t" char_widths="10,10,10"\n| "a" | "b" | "c" |\n` +
      `| 2129920${a} | ${b} | =A1 |\n:::\n`;
    // The centre of the value's text, and of the cells from column A to `to`, in pixels.
    const centres = (to) => js(`(() => {
      const cell = (c) => document.querySelector('#doc td[data-r="0"][data-c="' + c + '"]').getBoundingClientRect();
      const r = document.createRange(); r.selectNodeContents(document.querySelector('#doc td[data-r="0"][data-c="0"]'));
      const text = r.getBoundingClientRect();
      return [(text.left + text.right) / 2, (cell(0).left + cell(${to}).right) / 2]; })()`);
    await load(t("", ""));
    await click('#doc td[data-r="0"][data-c="0"]');
    check(await until("!!document.querySelector('#doc td.chosen[data-r=\"0\"][data-c=\"0\"]')"),
      "a press chooses A1");
    await click('#doc td[data-r="0"][data-c="1"]', SHIFT);
    await menu("align-across");
    await saves("Centre across columns marks each chosen cell, the value staying in A1",
      t(' {align="across"}', '{align="across"}'));
    const [text, run] = await centres(1);
    check(Math.abs(text - run) <= 3, "the value shows centred across A1 and B1", `${text} ${run}`);
    check(await js("document.querySelector('#doc td[data-r=\"0\"][data-c=\"2\"]').textContent") === "2129920",
      "a formula =A1 still gives the value");
    check(await js("!!document.querySelector('.menu.context [data-cmd=\"align-across\"]')"),
      "the right-click menu holds Centre across columns too");
    await openCell('#doc td[data-r="0"][data-c="1"]');
    await type("x");
    await press("Enter");
    await saves("a value typed into B1 keeps its look", t(' {align="across"}', '"x" {align="across"}'));
    const [own, column] = await centres(0);
    check(Math.abs(own - column) <= 3, "and A1's value is centred in its own column again", `${own} ${column}`);
  },

  // In a window shorter than the right-click menu, it scrolls, so its last item can still be
  // reached, and a flyout opened from it stands whole in the window.
  async shortMenu() {
    // A paragraph stands first, so the first press moves no table up a line.
    await load(`${H}Text.\n\n:::table name="t"\n| "a" | "b" | "c" |\n| 1 | 2 | 3 |\n| 4 | 5 | 6 |\n:::\n`);
    // **A press that misses the cell stops the check.** The menu of what it hit instead holds the
    // same names, so the check went on and passed after a wait of a minute.
    const chooses = async (height) => {
      await click('#doc td[data-r="1"][data-c="0"]');
      const chosen = await until("!!document.querySelector('#doc td.chosen[data-r=\"1\"][data-c=\"0\"]')");
      if (!chosen) check(false, `a press chooses the cell in a window ${height} pixels tall`);
      return chosen;
    };
    // The window's `resize` event closes an open menu, so the menu is opened only after it.
    await resize(800, 400);
    // Each step waits for what it shows, as a busy machine lays the narrower window out late.
    if (!await chooses(400)) {
      await resize();
      return;
    }
    await rightClick('#doc td[data-r="1"][data-c="0"]');
    if (!await until("!document.querySelector('.menu.context').hidden")) {
      await resize();
      check(false, "the right-click menu opens in a window 400 pixels tall");
      return;
    }
    // The menu opens under the pointer, so the pointer first moves off it: when the menu scrolls
    // under a pointer, the browser points at another item, and that closes the flyout opened
    // below. **It goes to the window's far corner**, as in the 200 pixel check below: just right
    // of the menu is where the flyout opens, and there Windows's own pointer lands on it.
    await js(menuSeen);
    await page("Input.dispatchMouseEvent", { type: "mouseMoved", x: 790, y: 5 });
    const short = await js(`(() => { const m = document.querySelector('.menu.context');
      const r = m.getBoundingClientRect(); const before = m.scrollTop;
      const scrolled = new Promise((done) => m.addEventListener('scroll', () => done(), { once: true }));
      m.scrollTop = m.scrollHeight; if (m.scrollTop === before) return [false, false, false];
      const subs = m.querySelectorAll(':scope > .sub'); const last = subs[subs.length - 1];
      const answer = [r.bottom <= innerHeight - 8, m.scrollHeight > m.clientHeight,
        last.getBoundingClientRect().bottom <= innerHeight - 8];
      // The scroll's own event closes any flyout, so the answer comes once that event has come.
      return scrolled.then(() => answer); })()`);
    // Pointing at the name opens the flyout and never closes it, as a press would were a pointer
    // already over it (on Windows the window's own pointer can be).
    await js("(() => { const subs = document.querySelectorAll('.menu.context > .sub'); " +
      "subs[subs.length - 1].firstElementChild.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); })()");
    await settle();
    short.push(await js(`(() => { const subs = document.querySelectorAll('.menu.context > .sub');
      const f = subs[subs.length - 1].querySelector('.menu.flyout').getBoundingClientRect();
      return f.height > 0 && f.top >= 0 && f.bottom <= innerHeight - 8 && f.right <= innerWidth; })()`));
    const shown = await js(`(() => { const subs = document.querySelectorAll('.menu.context > .sub');
      const f = subs[subs.length - 1].querySelector('.menu.flyout').getBoundingClientRect();
      return JSON.stringify({ window: [innerWidth, innerHeight],
        flyout: [f.left, f.top, f.right, f.bottom].map(Math.round), seen: window.__menuSeen }); })()`);
    await press("Escape");
    await resize();
    check(short.every((ok) => ok),
      "in a window 400 pixels tall the right-click menu scrolls, its last item is reached, and its flyout fits",
      JSON.stringify(short) + " " + shown);

    // **A flyout taller than the window scrolls, and keeps off its bottom edge**, as Number
    // format did not in a short window: moved up alone, it ran past the bottom.
    await resize(800, 200);
    // The window is restored however the check ends, or every later section runs in it.
    try {
    if (!await chooses(200)) return;
    await js(menuSeen);
    await rightClick('#doc td[data-r="1"][data-c="0"]');
    if (!await until("!document.querySelector('.menu.context').hidden")) {
      check(false, "the right-click menu opens in a window 200 pixels tall", await js(
        "JSON.stringify({ bars: document.querySelector('.top').getBoundingClientRect().bottom, " +
        "seen: window.__menuSeen })"));
      return;
    }
    await page("Input.dispatchMouseEvent", { type: "mouseMoved", x: 790, y: 5 });
    const head = "Array.from(document.querySelectorAll('.menu.context .sub-name'))" +
      ".find((b) => b.querySelector('.label').textContent === 'Number format')";
    // **The scroll's own event closes any flyout, so the name is pointed at once that event has
    // come**, not after a count of frames.
    await js(`new Promise((done) => { const m = document.querySelector('.menu.context');
      const before = m.scrollTop; m.addEventListener('scroll', () => done(), { once: true });
      ${head}.scrollIntoView({ block: 'nearest' }); if (m.scrollTop === before) done(); })`);
    await js(`${head}.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))`);
    await settle();
    const tall = await js(`(() => { const head = Array.from(document.querySelectorAll('.menu.context .sub-name'))
      .find((b) => b.querySelector('.label').textContent === 'Number format'); const f = head.parentElement.querySelector('.menu.flyout');
      const r = f.getBoundingClientRect();
      f.scrollTop = f.scrollHeight; const last = f.lastElementChild.getBoundingClientRect();
      return [r.height > 0, r.top >= 0, r.bottom <= innerHeight - 8, f.scrollHeight > f.clientHeight,
        last.bottom <= innerHeight - 8]; })()`);
    const why = await js(`(() => { const c = document.querySelector('.menu.context').getBoundingClientRect();
        const at = document.elementFromPoint(790, 5); return JSON.stringify({ window: [innerWidth, innerHeight],
        menu: [c.left, c.top, c.right, c.bottom].map(Math.round), under: at ? (at.className || at.tagName) : null,
        seen: window.__menuSeen }); })()`);
    await press("Escape");
    check(tall.every((ok) => ok),
      "in a window 200 pixels tall the Number format flyout scrolls to its last item and ends 8 pixels above the bottom",
      JSON.stringify(tall) + " " + why);
    } finally {
      await resize();
    }
  },

  // A wide table keeps its row numbers and first column in sight while the page scrolls
  // sideways, and View, One line per cell shows each cell's lines on one.
  async wideTable() {
    const names = Array.from({ length: 30 }, (_, c) => `"n${c}"`).join(" | ");
    const row = Array.from({ length: 30 }, (_, c) => `"${c} a text of\\ntwo lines"`).join(" | ");
    await load(`${H}:::table name="t"\n| ${names} |\n| ${row} |\n| ${row} |\n:::\n`);
    const left = (sel) => js(`document.querySelector('${sel}').getBoundingClientRect().left`);
    const before = await left('#doc td[data-r="0"][data-c="0"]');
    await js("window.scrollBy(2000, 0)");
    const after = await left('#doc td[data-r="0"][data-c="0"]');
    const number = await js("document.querySelector('#doc th.row-number').getBoundingClientRect().right");
    check(await js("window.scrollX") > 0 && after === number && before !== after,
      "scrolled sideways, the first column stays right of the row numbers", `${before} ${after} ${number}`);
    // **The menu bar and the quick access bar stay at the window's top left**, however far the
    // page scrolls. Stuck to the top alone, they went off to the left with the page.
    const bar = "(() => { const r = document.querySelector('.quick').getBoundingClientRect(); return [r.left, r.top > 0, r.right === document.documentElement.clientWidth].join(' '); })()";
    check(await js(bar) === "0 true true", "scrolled sideways, the quick access bar stays in the window", await js(bar));
    await js("window.scrollBy(0, 2000)");
    const doc = "document.getElementById('doc').getBoundingClientRect().top";
    check(await js(bar) === "0 true true", "and scrolled down too", await js(bar));
    await js("window.scrollTo(0, 0)");
    check(await js(doc) >= await js("document.querySelector('.top').getBoundingClientRect().bottom"),
      "at the top, the document starts below the header, not under it");
    await js("window.scrollTo(0, 0)");
    const tall = () => js("document.querySelector('#doc tbody tr').getBoundingClientRect().height");
    const wrapped = await tall();
    await menu("one-line");
    check(await tall() < wrapped && await js("document.body.classList.contains('one-line')"),
      "One line per cell keeps each row of two lines one line tall", `${wrapped} -> ${await tall()}`);
    check(await js("localStorage.getItem('ksmd.oneLine')") === "1", "and this browser keeps the choice");
    await menu("one-line");
    check(await tall() === wrapped, "pressed again, the rows show their lines as before");
  },

  // The row numbers and the first column stay only while the page can scroll past the table
  // sideways: thousands of cells that stay slowed every scrolled frame. A narrower window that
  // makes the page scroll pins them, and a wider one lets them go again.
  async pinnedWhenWide() {
    const row = (r) => Array.from({ length: 6 }, (_, c) => `"r${r} c${c} words"`).join(" | ");
    await load(`${H}:::table name="t"\n| ${row(0)} |\n| ${row(1)} |\n:::\n`);
    const pinned = "!!document.querySelector('#doc .table.pinned')";
    const sticky = "getComputedStyle(document.querySelector('#doc td[data-r=\"0\"][data-c=\"0\"]')).position";
    check(!await js(pinned) && await js(sticky) !== "sticky",
      "a table the page cannot scroll past sideways pins no column", await js(sticky));
    try {
      await resize(400, 700);
      check(await until(pinned) && await js(sticky) === "sticky",
        "a window too narrow for it pins the row numbers and the first column", await js(sticky));
    } finally {
      await resize();
    }
    check(await until(`!${pinned}`), "and the window made wide again lets them go");
  },

  // The room the paper leaves for a table needs the print's margin, measured with an element put
  // on the page, which lays it out. The margin is measured once and kept, so an edit measures
  // nothing, with one table or four. Measured on each edit, it laid the page out once more, and
  // once for each table where it came after a table's print scale. A resize measures it again.
  async paperMeasured() {
    const table = (n) => `:::table name="t${n}"\n| "a" |\n| 1 |\n:::\n`;
    const measured = async (tables, resized) => {
      await load(H + Array.from({ length: tables }, (_, n) => table(n)).join("\n"));
      await js(`(() => {
        if (window.watch) window.watch.disconnect();
        window.watch = new MutationObserver(() => {});
        window.watch.observe(document.body, { childList: true });
        window.probes = 0;
        ksmd.onchange = () => {
          window.probes += window.watch.takeRecords().flatMap((m) => [...m.addedNodes])
            .filter((n) => n.style && n.style.visibility === "hidden").length;
          window.changed = true;
        };
      })()`);
      // After a resize, the edit or the print's layout after a pause measures the margin again.
      if (resized) {
        try {
          await resize(900, 700);
        } finally {
          await resize();
        }
      }
      await click('#doc td[data-r="0"][data-c="0"]');
      await type("7");
      await js("window.changed = false; true");
      await press("Enter");
      await until("window.changed === true");
      await js("ksmd.onchange = null; window.watch.disconnect(); true");
      return js("window.probes");
    };
    const one = await measured(1, false);
    const four = await measured(4, false);
    check(one === 0 && four === 0, "an edit does not measure the paper's margin again, with one table or four",
      `${one} with one table, ${four} with four`);
    const again = await measured(1, true);
    check(again > 0, "after a resize, the margin is measured again", String(again));
  },
  };
}
