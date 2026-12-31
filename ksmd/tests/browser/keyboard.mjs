// The page for a person who works with keys alone, or with a screen reader: what a chosen cell
// says, the table as a grid, the keys that reach the menu bar and move through it and the quick
// access bar, that a focused item shows, the keys of the small pop-ups, where the focus goes when
// a panel closes, and the spreadsheet's keys on a chosen or an open cell.
// What a screen reader says is checked by the names, roles and states the page gives; no screen
// reader runs here.
// `keyboard(t)` takes the driver's calls and `main.mjs`'s helpers, and returns its sections.
import { ALT, CTRL, H, SHIFT, cellAt, check, focusOf, hiddenBy } from "./drive.mjs";

export function keyboard({ js, page, until, press, type, click, clickBelow, menu, load, saves, openCell, rightClick,
  select, settle, doubleClickAt, resize }) {
  const table = `${H}Text.\n\n:::table name="stock"\n| "item" | "n" | "price" |\n| "pear" | 3 | =B1*2 |\n` +
    `| "fig" | | 4 |\n| | | |\n| "plum" | 5 | 6 |\n:::\n`;
  const focus = () => focusOf(js);
  // The chosen range as "r1:c1-r2:c2", from the cells marked.
  const range = () => js(`(() => {
    const els = Array.from(document.querySelectorAll('#doc [aria-selected="true"]'));
    if (els.length === 0) return "";
    const rs = els.map((e) => Number(e.dataset.r));
    const cs = els.map((e) => Number(e.dataset.c));
    return Math.min(...rs) + ":" + Math.min(...cs) + "-" + Math.max(...rs) + ":" + Math.max(...cs);
  })()`);
  return {
    // **What a key or a command acts on stands in sight**, however far the wheel took the page: the
    // caret or the cell, clear of the header, the status bar, the names and the columns that stay.
    async actedOnInSight() {
      const lines = Array.from({ length: 40 }, (_, i) => `line ${i + 1}`).join("\n\n");
      const cells = (n, columns) => [':::table name="t" caption="Long"', `| ${Array(columns).fill('"a name"').join(" | ")} |`,
        ...Array.from({ length: n }, () => `| ${Array(columns).fill(77).join(" | ")} |`), ":::\n"].join("\n");
      const long = `[to it](#Long)\n\n${lines}\n\n${cells(40, 2)}\n${lines}\n`;
      const code = `\`\`\`\n${"wide ".repeat(60)}\n\n${"code\n".repeat(30)}\`\`\`\n\n${lines}\n`;
      const times = (n, ...keys) => async () => {
        for (let i = 0; i < n; i += 1) await press(...keys);
      };
      const start = () => click("#doc p").then(() => press("Home"));
      // Each place's source and the way there; then what is done there, with the page at that scroll.
      const FAR = 4000;
      const places = [["the caret", "one\n", () => clickBelow(), [[null, "12 lines typed", () => type("a\n".repeat(12) + "a")]]],
        ["the caret", long, start, [[FAR, "a letter", () => type("a")], [FAR, "Delete", () => press("Delete")],
          [FAR, "Enter", () => press("Enter")], [FAR, "Heading 1", () => press("1", CTRL | ALT)],
          [FAR, "a divider", () => menu("divider")], [FAR, "Home", () => press("Home")],
          [FAR, "Ctrl+Home", () => press("Home", CTRL)], [FAR, "Ctrl+Shift+Home", () => press("Home", CTRL | SHIFT)],
          [FAR, "ArrowUp", () => press("ArrowUp")], [null, "ArrowDown 14 times", times(14, "ArrowDown")],
          [null, "ArrowDown 20 times, then ArrowUp 12", () => times(20, "ArrowDown")().then(times(12, "ArrowUp"))]]],
        ["the caret", cells(40, 2), () => clickBelow(), [[null, "Ctrl+Home above a table", () => press("Home", CTRL)]]],
        ["the caret", code, () => click("#doc pre").then(() => press("Home", CTRL)), [
          [null, "20 letters behind a wide line", () => press("End").then(() => type("a".repeat(20)))],
          [FAR, "a letter on an empty line", () => press("ArrowDown").then(() => type("a"))],
          [null, "End, then Home", () => press("End").then(() => press("Home"))]]],
        ["the chosen cell", long, () => click(cellAt(20, 1)), [[0, "a digit", () => type("7")], [FAR, "a digit", () => type("7")],
          [FAR, "F2", () => press("F2")], [0, "Delete", () => press("Delete")], [FAR, "Delete", () => press("Delete")],
          [null, "ArrowUp 12 times", times(12, "ArrowUp")], [null, "ArrowDown 12 times", times(12, "ArrowDown")]]],
        ["the chosen cell", cells(3, 30), () => click(cellAt(0, 0)), [[null, "ArrowRight 20 times", times(20, "ArrowRight")],
          [null, "ArrowRight 20 times, then ArrowLeft 12", () => times(20, "ArrowRight")().then(times(12, "ArrowLeft"))]]]];
      await resize(900, 400);
      try {
        for (const [place, body, go, acts] of places) {
          for (const [scroll, what, act] of acts) {
            await load(H + body);
            await go();
            if (scroll !== null) await js(`window.scrollTo(0, ${scroll})`);
            await act();
            await settle();
            const by = await hiddenBy(js);
            check(by === "", `${what}${scroll === null ? "" : `, the page scrolled to ${scroll}`}: ${place} stands in sight`, by);
          }
        }
        await load(H + long);
        await click("#doc p a", CTRL);
        await settle();
        const caption = await hiddenBy(js, "#doc .table-caption");
        check(caption === "", "a link to a table shows it from its caption on", caption);
        // Find's match in a cell, and in a block longer than the window, which Esc chooses.
        for (const [what, body, word, sel] of [["a cell", long, "77", "#doc .found-now"], ["a code line", code, "code", ""]]) {
          await load(H + body);
          await click("#doc .b");
          await press("Home", CTRL);
          await menu("find");
          await js("document.querySelector('.find-text').value = ''");
          await type(word);
          await press("Enter", SHIFT);
          if (sel === "") await press("Escape");
          const by = await hiddenBy(js, sel);
          check(by === "", `${what} that Find goes back to stands in sight`, by);
          await press("Escape");
        }
        // On Linux and a Mac the browser's own menu opens at a right press and takes its release, so
        // none comes. On Windows the menu opens at the release.
        const releaseComes = process.platform === "win32";
        await load(`${H}one\n`);
        await clickBelow();
        const right = (type) => page("Input.dispatchMouseEvent", { type, x: 200, y: 200, button: "right",
          buttons: type === "mousePressed" ? 2 : 0, clickCount: 1 });
        await right("mousePressed");
        if (releaseComes) await right("mouseReleased");
        await settle(); // the browser sends its menu event a moment later
        await type("a\n".repeat(12) + "a");
        await settle();
        const under = await hiddenBy(js);
        if (!releaseComes) await right("mouseReleased");
        check(under === "", "after a right press opened the browser's menu, what is typed stands in sight", under);
        // A press scrolls nothing, though a cell far away is chosen, or open with a new value.
        await js("window.__prompt = window.prompt; window.prompt = () => 'v'");
        for (const [what, go, at] of [["a table's name", () => click(cellAt(1, 1)), ".table-name"],
          ["a cell", () => openCell(cellAt(1, 1)).then(() => type("5")), 'td[data-r="0"]']]) {
          await load(`${H}${cells(3, 2)}\n${lines}\n\n${cells(3, 2).replace('"t"', '"u"')}`);
          await go();
          const pressed = `document.querySelector('#doc .b.table:last-child ${at}')`;
          const place = () => js(`(() => { const r = ${pressed}.getBoundingClientRect(); return [r.left + 5, r.top + 5]; })()`);
          await js(`${pressed}.scrollIntoView({ block: "center" })`);
          const [x, y] = await place();
          for (const type of ["mousePressed", "mouseReleased"]) {
            await page("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
          }
          await settle();
          check(Math.abs((await place())[1] - y) < 1, `a press on ${what} leaves it under the pointer`, `${y} -> ${(await place())[1]}`);
        }
        await js("window.prompt = window.__prompt");
      } finally {
        await resize();
      }
    },

    // A sort takes a range's rows apart. The range keeps its places, so a whole column stays whole:
    // Percent went to three of its four cells, and Delete emptied cells never chosen.
    async rangeAfterSort() {
      const nums = (settings, rows) => `${H}:::table name="t"${settings}\n| "item" | "n" |\n${rows}:::\n`;
      const start = nums("", '| "a" | 0.4 |\n| "b" | 0.1 |\n| "c" | 0.3 |\n| "d" | 0.2 |\n');
      const sorted = '| "b" | 0.1 |\n| "d" | 0.2 |\n| "c" | 0.3 |\n| "a" | 0.4 |\n';
      await load(start);
      await click("#doc th.letter:nth-child(3)");
      await menu("sort-up");
      check(await range() === "0:1-3:1", "a column chosen by its letter is whole after a sort", await range());
      await menu("format-percent");
      await saves("and takes a format whole", nums(' formats=",percent:0"', sorted));
      await load(start);
      await click(cellAt(0, 0));
      await click(cellAt(1, 1), SHIFT);
      await menu("sort-up");
      check(await range() === "0:0-1:1", "two rows a sort took apart leave the range at its places", await range());
      await load(start);
      await click(cellAt(1, 0));
      await press("a", CTRL);
      await press("a", CTRL);
      await menu("sort-down");
      check(await js("!!document.querySelector('#doc .whole-table')"), "a chosen table is whole after a sort", await range());
      // Rows that stay together take the range along, and an added row between them belongs to it.
      await load(nums("", '| "a" | 3 |\n| "b" | 1 |\n| "c" | 2 |\n'));
      await click(cellAt(1, 1));
      await click(cellAt(2, 1), SHIFT);
      await menu("sort-up");
      check(await range() === "0:1-1:1", "two rows a sort keeps together take the range along", await range());
    },

    // A number format is a column's own where its letter chose it, in a table of one row too. Cells
    // dragged over keep it to themselves.
    async formatByLetter() {
      const cells = (settings, ...values) => `${H}:::table name="t"${settings}\n| "item" | "n" |\n${values.map((v) => `| "x" | ${v} |\n`).join("")}:::\n`;
      await load(cells("", 0.5));
      await click("#doc th.letter:nth-child(3)");
      await menu("format-percent");
      await saves("in a table of one row, the letter chooses the column", cells(' formats=",percent:0"', 0.5));
      await load(cells("", 0.5, 0.7));
      await click(cellAt(0, 1));
      await press("ArrowDown", SHIFT);
      await menu("format-percent");
      await saves("cells chosen one by one take a format alone",
        cells("", '0.5 {format="percent:0"}', '0.7 {format="percent:0"}'));
    },

    // Insert ▸ Today's date and Time now do in a cell what their keys do there; the note's key does
    // in the text what Insert ▸ Note… does.
    async sameByMenuAndKey() {
      const day = async () => js("(() => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), " +
        "String(d.getDate()).padStart(2, '0')].join('-'); })()");
      await load(`${H}one\n\n:::table name="t"\n| "a" |\n| 7 |\n:::\n`);
      await click(cellAt(0, 0));
      await menu("date");
      await press("Enter");
      await saves("Today's date from the menu goes into the chosen cell", `${H}one\n\n:::table name="t"\n| "a" |\n| ${await day()} |\n:::\n`);
      for (const [what, act] of [["its key", () => press(";", CTRL)], ["Today's date from the menu", () => menu("date")]]) {
        await load(`${H}:::table name="t"\n| "a" |\n| "Due " |\n:::\n`);
        await openCell(cellAt(0, 0));
        await act();
        await type("!");
        await press("Enter");
        await saves(`in an open cell, ${what} puts the date at the caret`, `${H}:::table name="t"\n| "a" |\n| "Due ${await day()}!" |\n:::\n`);
      }
      await load(`${H}one\n`);
      await js("window.__prompt = window.prompt; window.prompt = () => 'look again'");
      await click("#doc p");
      await press("F2", SHIFT);
      check((await js("ksmd.source()")).includes("look again"), "Shift+F2 in a paragraph notes it", await js("ksmd.source()"));
      await js("window.prompt = window.__prompt");
    },

    // A chosen cell says its value and address, and its formula and note; the table is a grid.
    async cellNames() {
      await load(table);
      check(await js("(() => { const t = document.querySelector('#doc .table table'); " +
        "return [t.getAttribute('role'), t.getAttribute('aria-label'), " +
        "document.querySelector('#doc th.row-number').getAttribute('role'), " +
        "document.querySelector('#doc th.letter').scope].join(' '); })()") === "grid stock rowheader col",
      "a table is a grid named for the table, its row numbers row headers and its letters column headers");
      await click(cellAt(0, 2));
      const said = () => js("[document.activeElement.getAttribute('aria-label'), " +
        "document.activeElement.getAttribute('aria-description') || ''].join(' | ')");
      check(await said() === "6, C1 | Formula =B1*2", "a chosen cell says its value and address, and its formula",
        await said());
      await press("ArrowDown");
      await press("ArrowDown");
      check(await said() === "empty, C3 | ", "an empty cell says so", await said());
      await press("ArrowUp");
      await press("ArrowUp");
      await press("ArrowUp");
      check(await said() === "price, name of column C | ", "a column's name says it is the name", await said());
      check(await js("document.querySelector('#doc th.chosen').getAttribute('aria-selected')") === "true",
        "the chosen cell is selected in the grid");
      await press("ArrowDown");
      await press("ArrowDown", SHIFT);
      await press("ArrowLeft", SHIFT);
      check(await range() === "0:1-1:2", "each cell of a range is selected in the grid", await range());
      check(await until("document.querySelector('.status-said').textContent === 'B1:C2 chosen'"),
        "the status bar says the range to a screen reader, where the focus stays on its first cell");
      await press("Escape");
      check(await until("document.querySelector('.status-said').textContent === ''") &&
        await range() === "0:2-0:2", "one cell again says nothing there, and is the one selected", await range());
      await press("ArrowLeft");
      await js("window.prompt = () => 'Count again'");
      await menu("note");
      await click(cellAt(1, 0));
      await click(cellAt(0, 1));
      check(await said() === "3, B1 | Note: Count again", "a note goes with the cell", await said());
      check(await until("document.querySelector('.status-note').textContent === 'Note: Count again' && " +
        "!document.querySelector('.status-note').hidden"),
      "and the status bar shows it while the cell is chosen, not on pointing alone");
      await click(cellAt(1, 0));
      check(await until("document.querySelector('.status-note').hidden"), "a cell with none shows none");
    },

    // F10 reaches the menu bar, which is one stop of Tab; the quick access bar is one stop too.
    async menuKeys() {
      await load(table);
      const names = () => js("Array.from(document.querySelectorAll('.menu-names .menu-name'))" +
        ".map((b) => b.tabIndex).join('')");
      check(await js("(() => { const bar = document.querySelector('[role=menubar]'); " +
        "return Array.from(bar.querySelectorAll('button')).filter((b) => !b.closest('.menu'))" +
        ".every((b) => b.getAttribute('role') === 'menuitem') && !bar.contains(document.querySelector('.doc-name')); })()"),
      "the menu bar holds the menus' names as its items, and not the document's name");
      check((await names()).replace(/-1/g, "") === "0", "one name alone is a stop of Tab", await names());
      await click(cellAt(1, 0));
      await press("F10");
      check(await js("document.activeElement.classList.contains('menu-name')"),
        "F10 puts the focus on the menu bar", await focus());
      const first = await js("document.querySelector('.menu-names .menu-name').textContent");
      await press("Home");
      await press("ArrowRight");
      const second = await js("document.activeElement.textContent");
      check(second !== first && await js("document.activeElement.tabIndex === 0") &&
        (await names()).replace(/-1/g, "").length === 1,
        "Right moves to the next name, which becomes the stop of Tab", `${first} ${second}`);
      await press("End");
      check(await js("document.activeElement.textContent") === "Picture", "End goes to the last name");
      await press("Home");
      check(await js("document.activeElement.textContent") === first, "Home to the first");
      await press("ArrowUp");
      check(await js("(() => { const a = document.activeElement; const m = a.closest('.menu'); " +
        "const all = Array.from(m.querySelectorAll('button')).filter((b) => !b.disabled && !b.hidden && " +
        "b.closest('.menu') === m); return all[all.length - 1] === a; })()"), "Up opens the menu on its last item");
      await press("Home");
      check(await js("(() => { const a = document.activeElement; const m = a.closest('.menu'); " +
        "return Array.from(m.querySelectorAll('button')).find((b) => !b.disabled && !b.hidden) === a; })()"),
      "Home in a menu goes to its first item");
      await press("Escape");
      check(await focus() === "1:0", "Esc closes the menu, and gives the focus back to the chosen cell",
        await focus());
      await press("F10");
      await press("F10");
      check(await focus() === "1:0", "F10 in the menu bar gives the focus back too", await focus());
      await click(cellAt(1, 0));
      await openCell(cellAt(1, 0));
      await type("x");
      await press("F10");
      await press("Escape");
      check(await focus() === "1:0", "F10 from an open cell, then Esc, gives the focus to that cell", await focus());
      await saves("and the text typed went in as the focus left it", table.replace('"fig"', '"figx"'));

      // The quick access bar: one stop of Tab, with the arrows along it.
      const stops = () => js("Array.from(document.querySelectorAll('.quick button, .quick select'))" +
        ".filter((b) => b.tabIndex === 0).length");
      check(await stops() === 1, "the quick access bar is one stop of Tab", String(await stops()));
      await js("document.querySelector('.quick [tabindex=\"0\"]').focus()");
      const at = () => js("Array.from(document.querySelectorAll('.quick button, .quick select'))" +
        ".filter((b) => !b.disabled).indexOf(document.activeElement)");
      await press("ArrowRight");
      check(await at() === 1 && await js("document.activeElement.tabIndex") === 0 && await stops() === 1,
        "Right moves to the next tool, and the stop goes with it", String(await at()));
      await press("End");
      const last = await js("Array.from(document.querySelectorAll('.quick button, .quick select'))" +
        ".filter((b) => !b.disabled).length - 1");
      check(await at() === last, "End goes to the last tool", `${await at()} ${last}`);
      await press("ArrowRight");
      check(await at() === 0, "Right past the last comes round to the first", String(await at()));
    },

    // A press in the text runs no action, and still says where the person is: a menu, a panel or
    // the find bar closed by Esc gives the caret back there, and Find goes on from there.
    async caretBack() {
      const text = `${H}x one\n\nx two\n\nx three\n`;
      const found = "document.querySelector('.find-count').textContent";
      for (const [what, open] of [["a menu", () => press("F10")], ["Page setup", () => menu("page-setup")],
        ["the find bar", async () => { await press("f", CTRL); await type("zz"); }]]) {
        await load(text);
        await click("#doc p:nth-of-type(2)");
        await press("End");
        await open();
        await press("Escape");
        await type("Z");
        await saves(`${what} closed by Esc gives the caret back where the press put it`, text.replace("two", "twoZ"));
      }
      await load(`${text}\n:::table name="t"\n| "x" |\n| "x" |\n| "x" |\n:::\n`);
      const finds = async (what, want) => {
        await press("f", CTRL);
        await js("document.querySelector('.find-text').value = ''");
        await type("x");
        check(await js(found) === want, `Find starts at ${what}`, await js(found));
        await press("Escape");
      };
      await click("#doc p:nth-of-type(2)");
      await press("Home");
      await finds("the caret a press put there", "2 of 6");
      await click("#doc p:nth-of-type(3)");
      await press("Home");
      await press("ArrowRight");
      await press("ArrowLeft", SHIFT);
      await finds("the start of a selection made backwards", "3 of 6");
      await click(cellAt(1, 0));
      await finds("the chosen cell", "6 of 6");
    },

    // The item the keys reach takes the mark's colour (`:focus-visible` in `page.css`). How far
    // it stands out, in both schemes, is the convention gate's (`THEME_PAIR`).
    async focusShows() {
      await load(`${H}one\n`);
      await click("#doc p");
      await press("F10");
      await press("ArrowDown");
      const [bg, ground] = await js("(() => { const a = document.activeElement; " +
        "return [getComputedStyle(a).backgroundColor, getComputedStyle(a.closest('.menu')).backgroundColor]; })()");
      check(await js("document.activeElement.matches('.menu button:focus-visible')") && bg !== ground,
        "the item the keys reach shows its focus apart from the menu", `${bg} ${ground}`);
      await press("Escape");
    },

    // Esc, Cancel and Apply in a side panel give the focus back where it was.
    async panelFocus() {
      await load(table);
      await click(cellAt(0, 1));
      await menu("column-rule");
      check(await until("!!document.querySelector('.rule-panel') && document.querySelector('.rule-panel').contains(document.activeElement)"),
        "Colour by value takes the focus");
      await press("Escape");
      check(!await js("!!document.querySelector('.rule-panel')") && await focus() === "0:1",
        "Esc closes it, and the chosen cell has the focus again", await focus());
      await press("ArrowDown");
      check(await focus() === "1:1", "so the keys go on in the table", await focus());
      await click("#doc p");
      await menu("page-setup");
      check(await until("!!document.querySelector('.settings-panel')"), "Page setup opens");
      await press("Escape");
      check(await focus() === "doc", "Esc closes it, and the text has the focus again", await focus());
    },

    // The small pop-ups take one set of keys (`popup.js`): in a menu, Up, Down, Home and End move,
    // and in each Esc closes it and gives the focus back. Paste Options is checked in `pasting.mjs`.
    async popupKeys() {
      await load(table);
      const label = () => js("(document.activeElement.querySelector('.label') || document.activeElement).textContent");
      const inside = (sel) => js(`!!document.activeElement.closest('${sel}')`);
      await click(cellAt(0, 0));
      await press("F10", SHIFT);
      const first = await label();
      await press("End");
      const last = await label();
      await press("Home");
      check(last !== first && await label() === first && await inside(".menu.context"),
        "in the right-click menu, End goes to the last item and Home to the first", `${first} ${last}`);
      await press("ArrowUp");
      check(await label() === last, "and Up from the first comes round to the last", await label());
      await press("Escape");
      check(await focus() === "0:0", "Esc closes it, and the cell has the focus again", await focus());

      await click(".zoom-level");
      await press("End");
      const least = await label();
      await press("Home");
      const most = await label();
      check(await inside(".status-menu") && least !== most, "in the zoom's menu, Home and End go to the first and " +
        "last steps", `${most} ${least}`);
      await press("Escape");
      check(await js("!document.querySelector('.status-menu')") && await focus() === "0:0",
        "Esc closes it, and the cell has the focus again", await focus());

      await click("#doc p");
      await rightClick('.quick [data-cmd="find"]');
      check(await inside(".quick-offer"), "a right-click on a tool opens its menu, its first item in focus");
      await press("ArrowDown");
      const second = await label();
      await press("Home");
      const one = await label();
      await press("End");
      check(second === "Choose tools…" && one.startsWith("Remove") && await label() === second,
        "Down, Home and End move through the quick access bar's menu", `${one} ${second}`);
      await press("Escape");
      check(await js("!document.querySelector('.quick-offer')") && await focus() === "doc",
        "Esc closes it, and the text has the focus again", await focus());
      // A menu opened at a point near the window's bottom keeps off its edge.
      await js("document.querySelector('.quick [data-cmd=\"find\"]').dispatchEvent(new MouseEvent('contextmenu', " +
        "{ bubbles: true, cancelable: true, clientX: 10, clientY: innerHeight - 2 }))");
      check(await js("document.querySelector('.quick-offer').getBoundingClientRect().bottom <= innerHeight - 8"),
        "a menu opened at the window's foot ends 8 pixels above it");
      await press("Escape");

      await click('.quick .split[data-colour="color"] .more');
      check(await inside(".palette"), "the colour's arrow opens its palette, with the focus in it");
      await press("Escape");
      check(await js("!document.querySelector('.palette')") && await focus() === "doc",
        "Esc closes the palette, and the text has the focus again", await focus());

      await click('#doc th.name[data-c="0"] .filter-arrow');
      check(await inside(".filter-panel"), "a column's arrow opens its filter, with the focus in it");
      await press("Escape");
      check(await js("!document.querySelector('.filter-panel')") && await focus() === "doc",
        "Esc closes the filter, and the text has the focus again", await focus());
    },

    // The spreadsheet's keys on a chosen or an open cell.
    async cellKeys() {
      await load(table);
      await openCell(cellAt(2, 1));
      await type("7");
      await press("Enter", SHIFT);
      check(await focus() === "1:1", "Shift+Enter in an open cell takes it and moves up", await focus());
      await saves("and the value went in", table.replace('| "fig" | | 4 |\n| | | |', '| "fig" | | 4 |\n| | 7 | |'));
      await press("z", CTRL);
      await click(cellAt(0, 0));
      await press("ArrowDown", CTRL);
      check(await focus() === "1:0", "Ctrl+Down goes to the last value before an empty cell", await focus());
      await press("ArrowDown", CTRL);
      check(await focus() === "3:0", "and again to the next value", await focus());
      await press("ArrowDown", CTRL);
      check(await focus() === "3:0", "and stays at the table's edge", await focus());
      await press("ArrowUp", CTRL);
      check(await focus() === "1:0", "Ctrl+Up goes back over the empty cell", await focus());
      await press("ArrowUp", CTRL);
      check(await focus() === "-1:0", "and up to the names", await focus());
      await click(cellAt(1, 0));
      await press("ArrowRight", CTRL);
      check(await focus() === "1:2", "Ctrl+Right passes over an empty cell to the next value", await focus());
      await press("Home");
      check(await focus() === "1:0", "Home goes to the row's first column", await focus());
      await press("End");
      check(await focus() === "1:2", "End to its last", await focus());
      await press("Home", CTRL);
      check(await focus() === "0:0", "Ctrl+Home goes to the first data cell under the names", await focus());
      await press("End", CTRL);
      check(await focus() === "3:2", "Ctrl+End to the last row's last cell", await focus());
      await press("Home", CTRL | SHIFT);
      check(await range() === "0:0-3:2" && await focus() === "3:2", "Shift with Ctrl+Home reaches there as a range",
        await range());
      await click(cellAt(1, 1));
      await press("ArrowDown", CTRL | SHIFT);
      check(await range() === "1:1-3:1", "Ctrl+Shift+Down reaches the next value", await range());
      await click(cellAt(1, 1));
      await press(" ", SHIFT);
      check(await range() === "1:0-1:2", "Shift+Space chooses the row", await range());
      await saves("and types nothing", table);
      await click(cellAt(1, 1));
      await press(" ", CTRL);
      check(await range() === "0:1-3:1", "Ctrl+Space chooses the column's data cells", await range());

      // Ctrl+Z and Esc in a cell typed into give its value back.
      await click(cellAt(0, 0));
      await type("kiwi");
      await press("z", CTRL);
      check(await focus() === "0:0" && await js(`document.querySelector('${cellAt(0, 0)}').textContent`) === "pear",
        "Ctrl+Z in a cell typed into gives its value back, and the cell stays chosen", await focus());
      await saves("and nothing changed", table);
      await type("kiwi");
      await press("Escape");
      check(await focus() === "0:0" && await js(`document.querySelector('${cellAt(0, 0)}').textContent`) === "pear",
        "Esc does the same", await focus());
      await press("z", CTRL);
      await saves("a Ctrl+Z on the chosen cell after it undoes nothing that was not done", table);

      // A new formula with the same value leaves no box behind: its table is not drawn again.
      await click(cellAt(0, 2));
      await type("=3*2");
      await press("Enter");
      check(await js("document.querySelectorAll('#doc .cell-input').length") === 0 &&
        await js(`document.querySelector('${cellAt(0, 2)}').textContent`) === "6",
      "a formula typed over one of the same value closes its cell");
      await saves("and goes in", table.replace("=B1*2", "=3*2"));
      await press("z", CTRL);

      // Tab moves on along the rows, and past the last cell adds a row.
      await click(cellAt(0, 2));
      await press("Tab");
      check(await focus() === "1:0", "Tab past a row's last cell goes to the next row's first", await focus());
      await press("Tab", SHIFT);
      check(await focus() === "0:2", "Shift+Tab comes back", await focus());
      await click(cellAt(3, 1));
      await press("Tab");
      await type("9");
      await press("Tab");
      check(await focus() === "4:0", "Tab past the last cell adds a row and goes into it", await focus());
      await saves("the new row stands at the table's end", table.replace('| "plum" | 5 | 6 |\n', '| "plum" | 5 | 9 |\n| | | |\n'));
      await press("z", CTRL);
      await saves("one undo takes the row away", table.replace('| "plum" | 5 | 6 |\n', '| "plum" | 5 | 9 |\n'));
    },

    // Enter on the last row keeps the choice there, and Shift+Enter on the names row does, as in
    // Excel. Enter that left the table made the next keys type a paragraph after it.
    async enterStays() {
      await load(table);
      await click(cellAt(3, 1));
      await type("8");
      await press("Enter");
      check(await focus() === "3:1", "Enter in a cell typed into on the last row takes it and stays there", await focus());
      await saves("and the value went in", table.replace('| "plum" | 5 | 6 |', '| "plum" | 8 | 6 |'));
      await press("Enter");
      check(await focus() === "3:1", "Enter on a chosen cell of the last row stays there too", await focus());
      await type("9");
      await press("Enter");
      await saves("so the next keys go into the cell, not into a paragraph after the table",
        table.replace('| "plum" | 5 | 6 |', '| "plum" | 9 | 6 |'));
      await click('#doc th.name[data-c="1"]');
      await press("Enter", SHIFT);
      check(await focus() === "-1:1", "Shift+Enter on the names row stays there", await focus());
      await press("F2");
      await press("Enter", SHIFT);
      check(await focus() === "-1:1", "and so does Shift+Enter in an open name", await focus());
    },

    // Find that ends on a cell chooses it, so what is typed next goes into it.
    async findToCell() {
      await load(table);
      await press("f", CTRL);
      await type("pear");
      await press("Escape");
      await type("fig");
      await press("Enter");
      await saves("a cell Find ends on takes what is typed", table.replace('"pear"', '"fig"'));
    },

    // Tab from selected text into a table lets the text go. Left selected, it took the next key
    // from the page alone, and the document kept what the page had lost.
    async tabOutOfSelection() {
      // The text and the cells: a table with the focus shows its column letters too.
      const text = "Array.from(document.querySelectorAll('#doc p.u, #doc td')).map((el) => el.innerText).join('|')";
      const keys = {
        "a letter": () => type("new"),
        Backspace: () => press("Backspace"),
        "an input method": async () => {
          await page("Input.dispatchKeyEvent", { type: "keyDown", key: "Process", windowsVirtualKeyCode: 229 });
          await page("Input.imeSetComposition", { text: "か", selectionStart: 1, selectionEnd: 1 });
          await page("Input.insertText", { text: "化" });
        },
      };
      for (const [name, act] of Object.entries(keys)) {
        await load(table);
        await click("#doc p.u");
        await press("a", CTRL);
        const before = await js(text);
        await press("Tab");
        await act();
        await saves(`${name} after Ctrl+A and Tab changes nothing in the document`, table);
        check(await js(text) === before, `and ${name} takes nothing from the page`, await js(text));
      }
    },

    // Delete and Backspace remove the chosen picture, and no text selected before it.
    async pictureErased() {
      const box = 'box id="a" at="20,20" size="50,50" text="q"\n';
      const diagram = (parts) => `:::diagram size="300,200"\n${parts}:::\n`;
      const kinds = { diagram: diagram(box), image: ':::image src="a.png" alt=""\n:::\n',
        include: ':::include path="notes.ksmd"\n:::\n' };
      const over = async (block) => {
        await load(`${H}First words.\n\n${block}`);
        await click("#doc p.u");
        await press("a", CTRL);
        await click("#doc > [data-picture]");
      };
      for (const [kind, block] of Object.entries(kinds)) {
        for (const key of ["Delete", "Backspace"]) {
          await over(block);
          await press(key);
          await saves(`${key} on a chosen ${kind} removes it, and leaves the text selected before it`, `${H}First words.\n`);
          await press("z", CTRL);
          await saves("and Ctrl+Z brings it back", `${H}First words.\n\n${block}`);
        }
      }
      await over(kinds.diagram);
      await press("b", CTRL);
      await saves("Ctrl+B on a chosen picture leaves that text too", `${H}First words.\n\n${kinds.diagram}`);
      // A shape chosen in the picture goes alone, and the same key held down takes nothing more.
      await click("#doc .diagram-svg g rect");
      const held = (type, autoRepeat = false) => page("Input.dispatchKeyEvent",
        { type, key: "Delete", code: "Delete", windowsVirtualKeyCode: 46, autoRepeat });
      await held("rawKeyDown");
      await held("rawKeyDown", true);
      await held("keyUp");
      await saves("Delete held on a chosen shape takes the shape alone", `${H}First words.\n\n${diagram("")}`);
      await over(kinds.image);
      await menu("read-only");
      await press("Delete");
      await saves("and while the page is read-only, Delete removes no picture", `${H}First words.\n\n${kinds.image}`);
      await menu("read-only");
    },

    // What goes into the text goes below a chosen picture, not to the words written last.
    async belowPicture() {
      const image = ':::image src="a.png" alt=""\n:::\n';
      const typed = { "a heading": () => press("1", CTRL | ALT), "a paste": () => js(`(() => {
        const data = new DataTransfer();
        data.setData("text/plain", "New");
        document.activeElement.dispatchEvent(new ClipboardEvent("paste",
          { clipboardData: data, bubbles: true, cancelable: true }));
      })()`) };
      for (const [name, act] of Object.entries(typed)) {
        await load(`${H}First words.\n\n${image}`);
        await click("#doc p.u");
        await click("#doc .figure");
        await act();
        await saves(`${name} on a chosen picture leaves the text before it`,
          `${H}First words.\n\n${image}${name === "a paste" ? "\nNew\n" : ""}`);
      }
      await js("window.prompt = () => 'A note'");
      for (const command of ["align-right", "look-clear", "note"]) {
        const body = `${H}{align="center"}\nFirst words.\n\n${image}`;
        await load(body);
        await click("#doc p.u");
        await click("#doc .figure");
        await menu(command);
        await saves(`${command} on a chosen picture leaves that text too`, body);
      }
      await load(`${H}First words.\n\n${image}`);
      await click("#doc p.u");
      await click("#doc .figure");
      await menu("diagram");
      await saves("a new diagram goes below it", `${H}First words.\n\n${image}\n:::diagram size="800,400"\n:::\n`);
    },

    // A picture stays chosen through its own commands, and a new diagram starts out chosen.
    async pictureStaysChosen() {
      const image = (more) => `${H}First words.\n\n:::image src="a.png" alt=""${more}\n:::\n`;
      await load(image(""));
      await click("#doc .figure");
      await js("window.prompt = () => 'Cap'");
      await menu("pic-caption");
      await js("window.prompt = () => '40'");
      await menu("pic-width");
      await saves("one press on an image, then its caption and its width", image(' caption="Cap" width="40%"'));
      await type("X");
      await saves("and a letter goes into no text", image(' caption="Cap" width="40%"'));
      await press("Delete");
      await type("X");
      await saves("Delete then removes it, and the next letter goes into the text", `${H}First words.X\n`);
      await load(`${H}First words.\n`);
      await click("#doc p");
      await press("End");
      await menu("diagram");
      check(await js("document.querySelector('#doc .diagram').classList.contains('picked') && " +
        "!document.querySelector('.menubar [data-cmd=\"pic-box\"]').disabled"),
      "Picture, Draw, Box is ready once Insert, Diagram has put one in");
    },

    // Three presses select one block. The browser ends the selection at the next block's start.
    async tripleClick() {
      const text = `${H}# Head\n\nBody.\n\n- one\n- two\n`;
      const blocks = [["#doc h1", "# Head", "# X"], ["#doc p", "Body.", "X"], ["#doc .li", "- one", "- X"]];
      for (const [at, was, now] of blocks) {
        await load(text);
        const [x, y] = await js(`(() => { const r = document.querySelector('${at}').getBoundingClientRect();
          return [r.left + 25, r.top + r.height / 2]; })()`);
        for (let clickCount = 1; clickCount <= 3; clickCount++) {
          for (const type of ["mousePressed", "mouseReleased"]) {
            await page("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount });
          }
        }
        await type("X");
        await saves(`three presses on "${was}" and a letter replace that block alone`, text.replace(was, now));
      }
    },

    // An input method's text goes where the caret stood, also where it repeats the text behind it,
    // and a composition given up leaves the text and the caret as they were.
    async composedAtCaret() {
      const compose = async (text) => {
        await page("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Process", windowsVirtualKeyCode: 229 });
        await page("Input.imeSetComposition", { text: "あ", selectionStart: 1, selectionEnd: 1 });
        if (text) await page("Input.insertText", { text });
        else await page("Input.imeSetComposition", { text: "", selectionStart: 0, selectionEnd: 0 });
        await settle();
        await type("X");
      };
      await load(`${H}ああいう\n`);
      await select(0, 0, 0);
      await compose("あ");
      await saves("a composed letter equal to the next one leaves the caret behind it", `${H}あXああいう\n`);
      await load(`${H}Hello world\n`);
      await select(0, 0, 5);
      await compose("");
      await saves("a composition given up keeps the caret", `${H}HelloX world\n`);
      await load(`${H}Hello\n`);
      await select(0, 0, 5);
      await press("Enter", SHIFT);
      await compose("");
      await saves("and keeps it on a new line too", `${H}Hello\\\nX\n`);
    },

    // Two presses behind a line's end, or on an empty line, select nothing. The browser gives that
    // one place two ends, and a composition or a cut took the letter before it for a selection.
    async doubleClickOnNoText() {
      const rest = "\n\nsecond line\n";
      const compose = async () => {
        await page("Input.imeSetComposition", { text: "か", selectionStart: 1, selectionEnd: 1 });
        await page("Input.insertText", { text: "日本" });
      };
      const withKey = () => page("Input.dispatchKeyEvent",
        { type: "rawKeyDown", key: "Process", windowsVirtualKeyCode: 229 }).then(compose);
      for (const [what, act, typed] of [["a composition", withKey, "日本"], ["voice typing", compose, "日本"],
        ["Ctrl+X", () => press("x", CTRL), ""]]) {
        for (const [where, line, before] of [["behind a line's end", "#doc p", "item one"],
          ["on an empty line", "#doc .gap", typed ? "item one\n\n" : "item one"]]) {
          await load(`${H}item one${rest}`);
          await select(0, 0, 8);
          if (line === "#doc .gap") await press("Enter");
          await doubleClickAt(...await js(`(() => { const r = document.querySelector('${line}').getBoundingClientRect();
            return [r.right - 20, r.top + r.height / 2]; })()`));
          await act();
          await saves(`${what} after two presses ${where} takes nothing away`, `${H}${before}${typed}${rest}`);
        }
      }
    },

    // What is composed takes the place of the chosen text, as one step of undo. Given up, it leaves
    // that text there and chosen, as the key that turns an input method on does.
    // Voice typing and handwriting compose with no key press before, and act the same.
    async composedOverBlocks() {
      const table = ':::table name="t"\n| "a" |\n| 1 |\n:::\n';
      const all = () => press("a", CTRL);
      const right = (n) => async () => {
        await press("Home");
        for (let i = 0; i < n; i++) await press("ArrowRight", SHIFT);
      };
      const lastWord = async () => {
        await press("End");
        for (let i = 0; i < 3; i++) await press("ArrowLeft", SHIFT);
      };
      await load(`${H}one two\n`);
      await click("#doc p");
      await lastWord();
      await page("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Process", windowsVirtualKeyCode: 229 });
      await saves("the key that turns an input method on leaves the chosen text", `${H}one two\n`);
      for (const [what, text, choose, rest] of [
        ["a word", "one two\n", lastWord, "\n"],
        ["two paragraphs", "one\n\ntwo\n\nend\n", right(6), "o\n\nend\n"],
        ["a paragraph and an item", "one\n\n- two\n- end\n", right(7), "\n\n- end\n"],
        ["a table between two paragraphs", `one\n\n${table}\nend\n`, all, "\n"],
        ["a table at the end", `one\n\n${table}`, all, "\n"],
      ]) {
        for (const data of ["漢", ""]) {
          await load(H + text);
          await click("#doc p");
          await choose();
          await page("Input.imeSetComposition", { text: "か", selectionStart: 1, selectionEnd: 1 });
          if (data) await page("Input.insertText", { text: data });
          else await page("Input.imeSetComposition", { text: "", selectionStart: 0, selectionEnd: 0 });
          await settle();
          if (!data) await saves(`text given up over ${what} leaves the document as it was`, H + text);
          await type("X");
          await saves(`text ${data ? "composed" : "typed after one given up"} over ${what} takes their place`,
            `${H}${what === "a word" ? "one " : ""}${data}X${rest}`);
          if (!data) continue;
          await press("z", CTRL);
          await press("z", CTRL);
          await saves(`and undo takes the letter, then the text composed over ${what}, back`, H + text);
        }
      }
    },

    // Keys still reach the table once a filter's OK closes its panel, or a group hides the cell.
    async keysAfterHiding() {
      const grid = (attr) => `${H}:::table name="t"${attr}\n| "a" | "b" | "c" |\n| 1 | 2 | 3 |\n| 4 | 5 | 6 |\n:::\n`;
      await load(grid(""));
      await click(cellAt(0, 1));
      await click('#doc th.name[data-c="0"] .filter-arrow');
      await click(".filter-values label:nth-of-type(2) input");
      await click(".filter-panel .filter-ok");
      check(await focus() === "1:1", "a filter's OK gives the focus back to the chosen cell, or the next in sight", await focus());
      await press("z", CTRL);
      await saves("so Ctrl+Z takes the filter back", grid(""));
      for (const [group, at, to] of [["rows 2", "1:2", "0:2"], ["columns B-C", "1:2", "1:0"]]) {
        await load(grid(` groups="${group}"`));
        const [r, c] = at.split(":");
        await click(`#doc td[data-r="${r}"][data-c="${c}"]`);
        await click("#doc .outline-toggle");
        check(await focus() === to, `hiding ${group} moves the choice to a cell in sight`, await focus());
        await menu(group.startsWith("rows") ? "group-show" : "column-group-show");
        await saves("and Show detail from there shows it again", grid(` groups="${group}"`));
      }
    },

    // A picture by keys alone: Tab reaches it and chooses it, Shift+F10 opens its Picture menu,
    // Edit chart… there opens the panel, and Esc on the picture goes back to the text.
    async pictureKeys() {
      await load(`${H}Text.\n\n:::table name="t"\n| "a" |\n| 1 |\n:::\n\n` +
        ':::chart table="t" kind="bar" labels="a" values="a"\n:::\n');
      await js("document.querySelector('#doc .chart').focus()");
      check(await js("document.querySelector('#doc .chart').classList.contains('picked')"),
        "the focus on a chart chooses it, and a frame shows round it");
      await press("F10", SHIFT);
      check(await js("!document.querySelector('.menu.context').hidden && " +
        "document.querySelector('.menu.context').getAttribute('aria-label') === 'Picture'"),
      "Shift+F10 on a chosen chart opens its Picture menu");
      await js(`document.querySelector('.menu.context [data-cmd="pic-chart"]').focus()`);
      await press("Enter");
      check(await js("!!document.querySelector('.chart-panel') && !document.querySelector('.chart-panel').hidden " +
        "&& document.activeElement.classList.contains('chart-kind')"),
      "Enter on Edit chart… opens its panel");
      await press("Escape");
      await js("document.querySelector('#doc .chart').focus()");
      await press("Escape");
      check(await focus() === "doc" && !(await js("!!document.querySelector('#doc .picked')")),
        "Esc on the chart lets it go and gives the text the focus", await focus());
    },

    // An image with no alt text only decorates, and is not read as its file's name.
    async altText() {
      await load(`${H}:::image src="a.png" alt=""\n:::\n\n:::image src="b.png" alt="A chart"\n:::\n`);
      const roles = await js("Array.from(document.querySelectorAll('#doc .image')).map((el) => " +
        "`${el.getAttribute('role')}:${el.getAttribute('aria-label')}`).join(' ')");
      check(roles === "null:null img:A chart", "an image without alt text gives no name; one with it is named by it",
        roles);
    },
  };
}
