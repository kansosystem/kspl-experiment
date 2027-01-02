// The page's menus and quick access bar, and the table's own tools: moving between cells, sorting,
// filtering, the right-click menu, a touch screen's presses, fitting a column, looks, copying and
// pasting, and removing a whole block. Each is driven through the browser's own input events, as
// `main.mjs` drives the rest, and checked by the saved source and its undo.
// `menus(t)` takes the driver's calls and `main.mjs`'s helpers, and returns its sections.
import { ALT, CTRL, H, SHIFT, cellAt, check, rowsShown, wait } from "./drive.mjs";

export function menus({ browser, page, js, until, press, type, select, click, clickBelow, menu, point,
  rightClick, doubleClickAt, dragTo, load, saves, source, openCell }) {
  return {
  // A filter's condition reads its value as a cell shows one.
  // Compared as text, `2026/2/1` stood after every `2026-10-23`, and `5` after `1,000`.
  async filterCondition() {
    const above = async (cells, format, value) => {
      await load(`${H}:::table name="d"${format}\n| "v" |\n${cells.map((c) => `| ${c} |\n`).join("")}:::\n`);
      await click('#doc th.name[data-c="0"] .filter-arrow');
      await click(".filter-panel summary");
      await js(`(() => {
        document.querySelector(".filter-panel select").value = "above";
        const b = document.querySelector(".filter-panel details input");
        b.value = ${JSON.stringify(value)};
        b.dispatchEvent(new Event("input"));
      })()`);
      await click(".filter-panel .filter-ok");
      return rowsShown(js);
    };
    const days = ["2026-01-15", "2026-10-23"];
    check(await above(days, "", "2026/2/1") === "01", "a date typed as 2026/2/1 compares as that day");
    check(await above(days, ' formats="date:yyyy/mm/dd"', "2026-02-01") === "01",
      "and one typed as 2026-02-01 does in a column that shows 2026/02/01");
    check(await above(["5", "1500"], ' formats="grouped:0"', "1,000") === "01",
      "and 1,000 compares as the number the column shows so");
    check(await above(["0.1", "0.75"], ' formats="percent:0"', "50%") === "01",
      "and 50% as the number a column of percent shows so");
    for (const [code, five] of [["INR", "₹5.00"], ["CNY", "CN¥5.00"], ["CAD", "CA$5.00"], ["CHF", "CHF 5.00"], ["BRL", "BRL\u00a05"]]) {
      check(await above(["4", "9.99", "70", "1234.5"], ` formats="currency:${code}:2"`, five) === "0111",
        `and ${five} as that amount`, await rowsShown(js));
    }
  },

  // A colour rule Equal to a value meets the cell that shows it, a date and true as well as text.
  async ruleOfEachKind() {
    for (const [value, cells, want] of [["2026-02-01", ["2026-02-01", "2026-02-02", '"2026-02-01"'], "101"],
      ["2026/2/1", ["2026-02-01", "2026-02-02"], "10"], ["true", ["=1<2", "=2<1"], "10"], ["Done", ['"done"', '"Do"'], "10"],
      ["#DIV/0!", ["=1/0", "0"], "10"]]) {
      await load(`${H}:::table name="t" rules="=${value};fill:#ffc7ce"\n| "a" |\n${cells.map((c) => `| ${c} |\n`).join("")}:::\n`);
      const met = await js("Array.from(document.querySelectorAll('#doc tbody td'))" +
        ".map((td) => (getComputedStyle(td).backgroundColor === 'rgb(255, 199, 206)' ? 1 : 0)).join('')");
      check(met === want, `a rule Equal to ${value} colours the cells that show it`, met);
    }
  },

  // A group's button takes the open cell first, as a menu's command does: where the column refuses
  // its text, the group stays open, so the cell is never out of sight.
  async groupOverRefusedCell() {
    const hidden = () => js("Array.from(document.querySelectorAll('#doc tbody tr'))" +
      ".map((tr, r) => (tr.hidden ? r + 1 : '')).filter(String).join(' ')");
    const picky = `${H}:::table name="t" choices="Open|Done" groups="rows 2-3"\n| "a" |\n| "Open" |\n| "Open" |\n| "Done" |\n:::\n`;
    await load(picky);
    await click('#doc td[data-r="1"][data-c="0"]');
    await type("Opem");
    await click("#doc .outline-toggle");
    check(await hidden() === "" && await js("document.activeElement.value") === "Opem",
      "a group stays open over a cell whose text the column refuses", await hidden());
    // The browser's own list of the choices can take the first Esc to close itself.
    await press("Escape");
    if (await js("!!document.querySelector('#doc .cell-input')")) await press("Escape");
    await click("#doc .outline-toggle");
    check(await hidden() === "2 3", "and hides once the text is dropped", await hidden());
  },

  // The menu bar: a press opens a menu, pointing switches while one is open, a flyout opens on
  // pointing, and Esc, a press outside and a chosen command close it. The keys work it too.
  async menus() {
    await load(`${H}one\n`);
    const shown = (sel) => js(`(() => {
      const el = document.querySelector(${JSON.stringify(sel)});
      return !!el && !el.hidden && el.getBoundingClientRect().height > 0;
    })()`);
    const names = await js("Array.from(document.querySelectorAll('.menubar .top-menu:not([hidden]) > .menu-name'))" +
      ".map((b) => b.textContent).join(' ')");
    check(names === "File Edit View Insert Format Table Picture",
      "opened from a file, the menu bar holds File (for Print), Edit, View, Insert, Format, Table and Picture", names);
    const missing = await js("Array.from(document.querySelectorAll('.menubar .menu [data-cmd], .menubar .sub-name'))" +
      ".filter((b) => !b.querySelector('svg.glyph path, svg.glyph text, svg.glyph circle')).map((b) => b.textContent)");
    check(missing.length === 0, "every item of every menu carries its icon", missing.join(", "));
    // The right-click menu holds Cut, Copy, Copy formula, Paste and Paste values first, then the
    // Table menu's commands.
    const table = await js("Array.from(document.querySelectorAll('.menu.context [data-cmd]')).slice(5).map((b) => b.dataset.cmd).join(' ')");
    const tableMenu = await js("Array.from(document.querySelectorAll('.top-menu:has([data-cmd=\"row-above\"]) [data-cmd]'))" +
      ".map((b) => b.dataset.cmd).join(' ')");
    check(table.length > 0 && table === tableMenu, "the Table menu holds the right-click menu's commands", tableMenu);
    const edit = '.top-menu:has([data-cmd="find"])';
    const view = '.top-menu:has([data-cmd="contents"])';
    await click(`${edit} > .menu-name`);
    check(await shown(`${edit} > .menu`), "a press on a menu's name opens its drop-down menu");
    await point(`${view} > .menu-name`);
    check(await shown(`${view} > .menu`) && !await shown(`${edit} > .menu`),
      "pointing at another name while a menu is open opens that one instead");
    await press("Escape");
    check(!await shown(`${view} > .menu`) && await js("document.activeElement.id === 'doc'"),
      "Esc closes it, and the focus is back in the document");
    await click(`${edit} > .menu-name`);
    await click(".menubar .doc-name");
    check(!await shown(`${edit} > .menu`), "a press in the bar beside the menus' names closes every menu");
    await click(`${edit} > .menu-name`);
    await clickBelow();
    check(!await shown(`${edit} > .menu`), "a press outside closes every menu");
    await select(0, 0, 0);
    await js(`document.querySelector('${view} > .menu-name').focus()`);
    await press("ArrowDown");
    check(await js("document.activeElement.dataset.cmd === 'contents'"),
      "Down on a menu's name opens it and takes the first item");
    await press("Enter");
    check(await shown(".contents") && !await shown(`${view} > .menu`), "Enter presses the item, and the menu closes");
    await menu("contents");
    await saves("no menu changes the document", `${H}one\n`);
  },

  // Moving between cells, sorting and filtering, the right-click menu, and fitting a column.
  async tableTools() {
    const table = (rows) => `${H}:::table name="t"\n| "fruit" | "n" |\n${rows}:::\n`;
    const start = table(`| "pear" | 3 |\n| "fig" | 1 |\n| "apple" | 2 |\n`);
    await load(start);
    const label = () => js("document.activeElement.getAttribute('aria-label')");
    const chosen = (r, c) => js(`document.activeElement.matches('#doc td.chosen[data-r="${r}"][data-c="${c}"] > .cell-catch')`);
    // Excel's two modes: a cell opened to edit keeps the arrow keys for its text, and a cell
    // typed into takes its text and moves on.
    await openCell('#doc td[data-r="0"][data-c="0"]');
    await press("ArrowRight");
    check(await label() === "Cell A1", "Right at the end of a cell opened to edit stays in its text");
    await press("ArrowDown");
    check(await label() === "Cell A1", "and so does Down");
    await press("Escape");
    await type("q");
    await press("ArrowRight");
    check(await chosen(0, 1), "Right in a cell typed into takes the text and moves to the next cell");
    await menu("undo");
    await press("ArrowLeft");
    check(await chosen(0, 0), "and Left on a chosen cell moves back");
    await press("F2");
    await type("x");
    await press("ArrowLeft");
    check(await label() === "Cell A1", "in an open cell, Left moves the caret inside the text first");
    await press("Escape");
    await click('#doc td[data-r="0"][data-c="1"]');
    await menu("sort-up");
    await saves("the right-click menu's Sort ascending orders the rows by the chosen column",
      table(`| "fig" | 1 |\n| "apple" | 2 |\n| "pear" | 3 |\n`));
    await menu("undo");
    await saves("and undo puts them back", start);
    await rightClick('#doc td[data-r="1"][data-c="0"]');
    check(await js("!document.querySelector('.menu.context').hidden"),
      "a right-click on a cell opens the table menu");
    await click('.menu.context .sub:has([data-cmd="sort-down"]) > .sub-name');
    await click('.menu.context [data-cmd="sort-down"]');
    await saves("its Sort descending orders by that cell's column, Z to A",
      table(`| "pear" | 3 |\n| "fig" | 1 |\n| "apple" | 2 |\n`));
    check(await js("document.querySelector('.menu.context').hidden"), "and the menu closes");
    await rightClick('#doc td[data-r="1"][data-c="0"]');
    await click('.menu.context .sub:has([data-cmd="filter-value"]) > .sub-name');
    await click('.menu.context [data-cmd="filter-value"]');
    const visible = () => js("Array.from(document.querySelectorAll('#doc tbody tr')).filter((r) => !r.hidden).length");
    check(await visible() === 1, "Show only rows with this value hides the other rows");
    await saves("and the file holds every row, and the filter beside them",
      table(`| "pear" | 3 |\n| "fig" | 1 |\n| "apple" | 2 |\n`).replace(':::table name="t"', ':::table name="t" filter="in:fig,"'));
    await click('#doc th.name[data-c="0"] .filter-arrow');
    await click(".filter-panel .filter-clear-column");
    check(await visible() === 3, "the column's Clear filter shows them again");
    // The column's own panel, as Excel's filter: untick a value and press OK.
    await click('#doc th.name[data-c="0"] .filter-arrow');
    check(await js("!!document.querySelector('.filter-panel') && document.activeElement.type === 'search'"),
      "the arrow in a heading cell opens its column's panel, with the search box ready");
    check(await js("Array.from(document.querySelectorAll('.filter-values label')).map((l) => l.textContent.trim()).join()") ===
      "(Select all),apple,fig,pear", "the panel lists the column's values in sorted order");
    await type("i");
    check(await js("Array.from(document.querySelectorAll('.filter-values label')).filter((l) => !l.hidden).map((l) => l.textContent.trim()).join()") ===
      "(Select all),fig", "typing in the search box narrows the list shown");
    await click(".filter-values label:not([hidden]) input[value='fig']");
    await click(".filter-panel .filter-ok");
    check(await visible() === 2, "unticking fig and pressing OK hides the fig row");
    check(await js("document.querySelector('#doc th.name[data-c=\"0\"] .filter-arrow').classList.contains('on')"),
      "and the column's arrow shows that it is narrowed");
    await click('#doc td[data-r="0"][data-c="0"]');
    await press("ArrowDown");
    check(await js("document.activeElement.matches('#doc td.chosen[data-r=\"2\"][data-c=\"0\"] > .cell-catch')"),
      "Down passes over a row the filter hides");
    await press("Escape");
    await click('#doc th.name[data-c="1"] .filter-arrow');
    await click(".filter-panel summary");
    await js(`(() => {
      const op = document.querySelector(".filter-panel select");
      op.value = "above";
      document.querySelector(".filter-panel details input").value = "2";
    })()`);
    await click(".filter-panel .filter-ok");
    check(await visible() === 1, "a condition on a second column narrows further: n is greater than 2");
    await click('#doc th.name[data-c="1"] .filter-arrow');
    await press("Escape");
    check(await js("!document.querySelector('.filter-panel')"), "Esc closes the panel and changes nothing");
    check(await visible() === 1, "so the rows stay as they were");
    await click('#doc td[data-r="0"][data-c="0"]');
    // What the menu was when each press landed, so a failure says which step went wrong.
    await js(`window.pressed = [];
      window.pressedStop = new AbortController();
      for (const kind of ["contextmenu", "click"]) {
        document.addEventListener(kind, (e) => {
          const on = e.target.closest ? e.target.closest("[data-cmd], [data-r]") : null;
          window.pressed.push(kind + " on " + (!on ? e.target.nodeName : on.dataset.cmd ||
            "cell " + on.dataset.r + "," + on.dataset.c) + " (the right-click menu " +
            (document.querySelector(".menu.context").hidden ? "shut" : "open") + " before it)");
        }, { capture: true, signal: window.pressedStop.signal });
      }
      true`);
    const chosenRow = await js("(document.querySelector('#doc .chosen') || {}).dataset?.r ?? 'none'");
    await menu("row-below");
    const shownRows = await visible();
    const rows = await js("document.querySelectorAll('#doc tbody tr').length");
    const pressed = await js("window.pressedStop.abort(); window.pressed.join('; ')");
    check(shownRows === 2, "a new row keeps the filter, and shows, so it can be typed in",
      `${shownRows} of ${rows} rows show; row ${chosenRow} was chosen; ${pressed}`);
    await menu("undo");
    check(await visible() === 1, "and one undo takes the row away");
    await menu("filter-clear");
    await click('#doc td[data-r="0"][data-c="1"]');
    await click('#doc td[data-r="0"][data-c="1"]');
    await press(";", CTRL);
    await press("Enter");
    check(/^\d{4}-\d{2}-\d{2}$/.test(await js("document.querySelector('#doc td[data-r=\"0\"][data-c=\"1\"]').textContent")),
      "Ctrl+; in a cell types today's date");
    await click('#doc td[data-r="0"][data-c="1"]');
    await press(":", CTRL | SHIFT);
    await press("Enter");
    check(/^\d{2}:\d{2}$/.test(await js("document.querySelector('#doc td[data-r=\"0\"][data-c=\"1\"]').textContent")),
      "and Ctrl+: the time");
    browser.answerPrompts("Q1 sales");
    await menu("table-rename");
    browser.answerPrompts(null);
    check((await source()).includes(':::table name="Q1 sales"'), "a table can be named with capitals and spaces");
    const narrow = await js("document.querySelector('#doc th.row-number').getBoundingClientRect().width");
    check(narrow < 40, "the row numbers take only the room their digits need", String(narrow));
    check(await js(`getComputedStyle(document.querySelector('#doc th.name')).backgroundColor !==
      getComputedStyle(document.querySelector('#doc th.letter')).backgroundColor`),
      "the heading row of names looks apart from the column letters");
    const wide = start.replace(':::table name="t"', ':::table name="t" char_widths="40,"');
    await load(wide);
    const px = (c) => js(`document.querySelectorAll("#doc th.letter")[${c}].getBoundingClientRect().width`);
    const before = await px(0);
    const edge = await js(`(() => {
      const r = document.querySelector('#doc .col-edge').getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    })()`);
    await doubleClickAt(edge[0], edge[1]);
    await until(`document.querySelectorAll("#doc th.letter")[0].getBoundingClientRect().width !== ${before}`);
    const fitted = await px(0);
    const widest = await js(`(() => {
      let w = 0;
      for (const el of document.querySelectorAll('#doc [data-c="0"]')) {
        const s = document.createElement("span");
        s.className = "measure";
        s.textContent = el.textContent;
        el.appendChild(s);
        w = Math.max(w, s.getBoundingClientRect().width);
        s.remove();
      }
      return w;
    })()`);
    check(fitted < before && fitted >= widest, "a double-click on a column's border fits the column " +
      "to its widest value", `${before} -> ${fitted}, widest ${widest}`);
    check(/ char_widths="\d+(\.\d)?,"/.test(await source()), "and the width is saved in characters, as a drag saves it",
      await source());
    await menu("undo");
    const cell = await js(`(() => {
      const r = document.querySelector('#doc td[data-r="0"][data-c="0"]').getBoundingClientRect();
      return [r.right - 2, r.top + r.height / 2];
    })()`);
    await doubleClickAt(cell[0], cell[1]);
    check(await until(`!ksmd.source().includes('char_widths="40,"')`),
      "a double-click on the border between two cells fits the column too");
  },

  // A filter's panel lists a column's values in the order Sort ascending gives them, text past
  // ASCII too. Case is folded for A to Z only, and other text is ordered by its UTF-8 bytes, so
  // `Ä` comes before `à`, and `ｱ` (U+FF71) before an emoji.
  async filterOrderIsSortOrder() {
    await load(`${H}:::table name="t"\n| "word" |\n| "😀" |\n| "ä" |\n| "ｱ" |\n| "B" |\n| "Ä" |\n| "a" |\n| "à" |\n:::\n`);
    await click('#doc td[data-r="0"][data-c="0"]');
    await menu("sort-up");
    // The panel lists each value once, ignoring case, as the first row holding it shows it.
    const sorted = await js(`(() => {
      const seen = new Set();
      return Array.from(document.querySelectorAll('#doc td[data-c="0"]')).map((td) => td.textContent.trim())
        .filter((t) => !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase())).join();
    })()`);
    check(sorted === "a,B,Ä,à,ｱ,😀", "Sort ascending orders text by its bytes past A to Z", sorted);
    await click('#doc th.name[data-c="0"] .filter-arrow');
    const listed = await js("Array.from(document.querySelectorAll('.filter-values label')).slice(1)" +
      ".map((l) => l.textContent.trim()).join()");
    check(listed === sorted, "the filter's panel lists the values in the order Sort gives", listed);
    await press("Escape");
  },

  // The quick access bar, looks on text and cells, and copying and pasting cells as Excel does.
  // Ctrl+; on a chosen cell types the date into that cell alone, never into the text beside it.
  async dateInChosenCell() {
    await load(`${H}# Todo\n\n:::table name="t"\n| "due" | "done" |\n| "x" | |\n:::\n`);
    await click('#doc td[data-r="0"][data-c="1"]');
    await press(";", CTRL);
    await press("Enter");
    const text = await js("ksmd.source()");
    const dates = text.match(/\d{4}-\d{2}-\d{2}/g) || [];
    check(dates.length === 1 && /\| "x" \| \d{4}-\d{2}-\d{2} \|/.test(text),
      "Ctrl+; on a chosen cell puts the date in the cell and nowhere else", text);
  },

  // A cell of several lines: its box shows every line, a typed line break turns Wrap text on.
  async cellLines() {
    const long = "srv/documents/output/a-very-long-folder-name-without-any-space-in-it";
    await load(`${H}:::table name="t"\n| "a" | "b" |\n| "first line\\n${long}" | "x" |\n:::\n`);
    await openCell('#doc td[data-r="0"][data-c="0"]');
    const box = () => js(`(() => { const i = document.activeElement;
      return [i.scrollTop, i.scrollHeight - i.clientHeight]; })()`);
    const [top, hidden] = await box();
    check(top === 0 && hidden <= 1, "an open cell's box shows every line, the first included");
    await press("Escape");
    await click('#doc td[data-r="0"][data-c="1"]');
    await press("F2");
    await press("Enter", ALT);
    await type("y");
    await press("Enter");
    check(await js(`document.querySelector('#doc td[data-r="0"][data-c="1"]').classList.contains("wrap")`),
      "a line break typed into a cell turns its Wrap text on");
    await menu("undo");
    check(!await js(`document.querySelector('#doc td[data-r="0"][data-c="1"]').classList.contains("wrap")`),
      "and one undo takes back the text and the wrapping together");
  },

  async quickBar() {
    const pasteInto = (selector, text) => js(`(() => {
      const data = new DataTransfer();
      data.setData("text/plain", ${JSON.stringify(text)});
      document.querySelector(${JSON.stringify(selector)}).dispatchEvent(new ClipboardEvent("paste",
        { clipboardData: data, bubbles: true, cancelable: true }));
    })()`);
    await load(`${H}abcdef\n`);
    // A right-click on a menu's item adds it to the bar, and the chooser takes it off again. The
    // choice is kept in this browser.
    const onBar = (cmd) => js(`!!document.querySelector('.quick [data-cmd="${cmd}"]')`);
    check(!await onBar("divider"), "the bar starts without Divider");
    const tools = () => js("Array.from(document.querySelectorAll('.quick > *')).map((e) => " +
      "e.classList.contains('sep') ? '|' : e.dataset.cmd || e.dataset.colour || e.dataset.quick).join(' ')");
    check(await tools() === "undo redo find | table | kind-list strong emphasis color fill align-left align-center " +
      "align-right bullets | autosum-sum", "the bar keeps the menus' order, a line between two menus' tools, " +
      "and no Save where the menu has none", await tools());
    await click('.top-menu:has([data-cmd="divider"]) > .menu-name');
    await rightClick('.menubar [data-cmd="divider"]');
    await click(".quick-offer button");
    check(await onBar("divider") && await js("JSON.parse(localStorage.getItem('ksmd.quick')).includes('divider')"),
      "a right-click on a menu's item adds it to the bar, and this browser keeps the choice");
    check((await tools()).includes("| table divider |"), "where its menu puts it, whenever it was added",
      await tools());
    await select(0, 0, 6);
    await click('.quick [data-cmd="divider"]');
    check((await source()).includes("---"), "and its tool on the bar runs it", await source());
    await menu("undo");
    await menu("quick-choose");
    check(await js("document.querySelector('.quick-choose').open && " +
      "document.querySelector('.quick-choose input[value=\"divider\"]').checked"),
      "View, Quick access bar opens the chooser, with the bar's tools ticked");
    await click('.quick-choose input[value="divider"]');
    check(!await onBar("divider"), "taking the tick away takes the tool off the bar");
    await js("document.querySelector('.quick-choose input[value=\"table-csv\"]').scrollIntoView({ block: 'center' })");
    await click('.quick-choose input[value="table-csv"]');
    check(await onBar("table-csv"), "and any command can be put on it");
    await click(".quick-choose .quick-buttons button");
    check(!await onBar("table-csv"), "Reset brings back the tools the bar starts with");
    await click(".quick-choose .quick-buttons button:last-child");
    check(!await js("document.querySelector('.quick-choose').open"), "and Close closes the chooser");
    // Closed, it gives the focus back where it was, as a panel does: here a chosen cell far down.
    const words = Array.from({ length: 60 }, (_, k) => `Line ${k}.`).join("\n\n");
    await load(`${H}${words}\n\n:::table name="t"\n| "a" |\n| 1 |\n| 2 |\n:::\n`);
    await js("document.querySelector('#doc td[data-r=\"0\"]').scrollIntoView({ block: 'center' })");
    await click('#doc td[data-r="0"][data-c="0"]');
    const scrolled = await js("window.scrollY");
    await menu("quick-choose");
    await press("Escape");
    await press("ArrowDown");
    const after = await js("window.scrollY");
    check(Math.abs(after - scrolled) < 2 && await js("document.querySelector('#doc td.chosen')?.dataset.r") === "1",
      "closing the chooser keeps the page where it was, and the chosen cell takes the keys again",
      `${scrolled} ${after}`);
    // The bar shows what stands at the caret, as Word's does.
    await load(`${H}# T*odo*\n\nab **cd** ef\n\n\`\`\`\ncode\n\`\`\`\n`);
    const pressed = (cmd) => js(`document.querySelector('.quick [data-cmd="${cmd}"]').getAttribute('aria-pressed') === 'true'`);
    const kind = () => js("document.querySelector('.quick [data-quick=\"kind-list\"]').value");
    const state = (k, cmd) => until(`document.querySelector('.quick [data-quick="kind-list"]').value === '${k}' && ` +
      `document.querySelector('.quick [data-cmd="${cmd}"]').getAttribute('aria-pressed') === 'true'`);
    await select(0, 0, 3);
    // **A failure says where the page held the caret and the place**: it failed once on GitHub's
    // Windows runner, showing what the heading's start shows, and not here even slowed 20 times.
    const held = () => js(`(() => { const s = getSelection(); return JSON.stringify({
      model: ksmd.selection(), focus: document.activeElement?.id || document.activeElement?.className,
      page: [s.anchorNode?.textContent, s.anchorOffset, s.focusNode?.textContent, s.focusOffset] }); })()`);
    check(await state("h1", "emphasis") && !await pressed("strong"),
      "in an italic word of a heading, the kind list shows Heading 1 and Emphasis is pressed in",
      `${await kind()} ${await pressed("emphasis")} ${await held()}`);
    await select(1, 0, 4);
    check(await state("p", "strong") && !await pressed("emphasis"), "in a strong word of a paragraph, Strong is");
    await select(1, 0, 1, 7);
    check(await until("document.querySelector('.quick [data-cmd=\"strong\"]').getAttribute('aria-pressed') === 'false'"),
      "over text only part of which is strong, Strong is not pressed in");
    await select(2, 0, 2);
    check(await until("document.querySelector('.quick [data-quick=\"kind-list\"]').value === 'c'") &&
      await js("document.querySelector('.quick [data-cmd=\"strong\"]').disabled && " +
        "document.querySelector('.menubar [data-cmd=\"emphasis\"]').disabled"),
      "in a code block, which holds literal text, the marks cannot be pressed");
    await select(0, 0, 1);
    check(await until("!document.querySelector('.quick [data-cmd=\"strong\"]').disabled"),
      "and in a heading they can");

    // Clear takes a text's colour away, and an alignment or a list pressed again turns off.
    await load(`${H}a[bcd]{color="#c00000"}ef\n`);
    await select(0, 0, 0, 6);
    await menu("look-clear");
    await saves("in text, Clear takes the colour away too", `${H}abcdef\n`);
    await select(0, 0, 1);
    await click('.quick [data-cmd="align-center"]');
    await saves("Centre centres the paragraph", `${H}{align="center"}\nabcdef\n`);
    await click('.quick [data-cmd="align-center"]');
    await saves("and Centre pressed again takes the alignment off, as in Excel and Word", `${H}abcdef\n`);
    await menu("bullets");
    await saves("Bulleted list makes a list item", `${H}- abcdef\n`);
    await menu("bullets");
    await saves("and pressed again, a paragraph", `${H}abcdef\n`);
    await load(`${H}:::table name="t"\n| "a" |\n| 1 |\n:::\n`);
    await click('#doc td[data-r="0"][data-c="0"]');
    await click('.quick [data-cmd="align-right"]');
    await saves("Right aligns the chosen cell", `${H}:::table name="t"\n| "a" |\n| 1 {align="right"} |\n:::\n`);
    await click('.quick [data-cmd="align-right"]');
    await saves("and pressed again takes the cell's alignment off", `${H}:::table name="t"\n| "a" |\n| 1 |\n:::\n`);

    await load(`${H}abcdef\n`);
    await select(0, 0, 1, 4);
    check(await js("document.querySelector('.quick [data-colour=\"fill\"] .apply').disabled && " +
      "document.querySelector('.menubar [data-cmd=\"size-14\"]').disabled"),
    "in text, the fill and size tools cannot be pressed: they act on table cells");
    await click('.quick [data-colour="color"] .apply');
    await saves("the font colour colours the selected text", `${H}a[bcd]{color="#c00000"}ef\n`);
    check(await js("getComputedStyle(document.querySelector('#doc span.coloured')).color") === "rgb(192, 0, 0)",
      "and the page shows it in that colour");
    await menu("undo");
    await select(0, 0, 0);
    await click('.quick [data-cmd="align-center"]');
    check((await source()).startsWith(`${H}{align="center"}\n`), "Centre aligns the paragraph");
    check(await js("document.querySelector('#doc p').style.textAlign") === "center", "and the page shows it");
    await menu("look-clear");
    await saves("in text, Clear takes the alignment away", `${H}abcdef\n`);

    const table = `${H}:::table name="t"\n| "a" | "b" |\n| 1 | 2 |\n| 3 | 4 |\n:::\n`;
    await load(table);
    await click('#doc td[data-r="0"][data-c="0"]');
    // The open cell takes the caret out of the gap above the table, and the gap goes at once.
    // Left to `selectionchange`, which can come a frame later, the table would move up between
    // the measure of the next cell and the press there, and the press would land below the table.
    check(await js("!document.querySelector('#doc .gap')"), "and the gap the caret stood in goes at once");
    await click('#doc td[data-r="1"][data-c="1"]', SHIFT);
    check(await js("document.querySelectorAll('#doc .in-range').length") === 4,
      "Shift+click chooses a range of cells");
    await click('.quick .split[data-colour="fill"] .more');
    await click('.palette .swatches button[title="#92d050"]');
    await saves("a colour chosen in the palette fills every cell of the range", `${H}:::table name="t"\n| "a" | "b" |\n` +
      `| 1 {fill="#92d050"} | 2 {fill="#92d050"} |\n| 3 {fill="#92d050"} | 4 {fill="#92d050"} |\n:::\n`);
    check(await js(`getComputedStyle(document.querySelector('#doc td[data-r="0"][data-c="0"]')).backgroundColor`) ===
      "rgb(146, 208, 80)", "and the cells show it");
    await click('.quick [data-cmd="align-right"]');
    check((await source()).includes('| 1 {fill="#92d050" align="right"} |'), "Right aligns the range's cells");
    const sizes = await js("Array.from(document.querySelectorAll('.menubar [data-cmd^=\"size-\"]'))" +
      ".map((b) => b.dataset.cmd.slice(5)).filter((v) => /^\\d/.test(v)).join(' ')");
    check(sizes === "9 10 11 12 14 18 24", "Format, Font size offers the few sizes people choose", sizes);
    await menu("size-14");
    check((await source()).includes('| 4 {fill="#92d050" size=14 align="right"} |'), "and a size sizes the range's cells");
    const copied = await js(`(() => {
      const data = new DataTransfer();
      document.dispatchEvent(new ClipboardEvent("copy", { clipboardData: data, bubbles: true, cancelable: true }));
      return data.getData("text/plain");
    })()`);
    check(copied === "1\t2\r\n3\t4\r\n", "a copy of a range gives tab-separated rows, as Excel takes them",
      JSON.stringify(copied));

    await load(table);
    // Cells from Excel spread over the table from a chosen cell; an open cell takes them as its
    // text, as Excel's cell does while it is edited (`pasting.mjs`).
    await click('#doc td[data-r="0"][data-c="0"]');
    await js(`(() => {
      const data = new DataTransfer();
      data.setData("text/plain", ${JSON.stringify('Pens\t"1,234.5"\t=A1\r\n"two\nlines"\t\t12%\r\n')});
      document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    })()`);
    await saves("cells copied from Excel fill the table from the chosen cell, which grows",
      `${H}:::table name="t"\n| "a" | "b" | "" |\n| "Pens" | 1234.5 | =A1 |\n| "two\\nlines" | | "12%" |\n:::\n`);
    await menu("undo");
    await saves("and one undo takes the paste away", table);
    await load(`${H}Text\n`);
    await select(0, 0, 4);
    await pasteInto("#doc", "Item\tCount\r\nPens\t2\r\n");
    await saves("cells pasted into text make a new table, the first row its names",
      `${H}Text\n\n:::table name="table1"\n| "Item" | "Count" |\n| "Pens" | 2 |\n:::\n`);
    // Text copied across a table holds lines with no tab around its rows. It pastes as text,
    // rather than as one table with each line of prose a row of it.
    await load(`${H}Text\n`);
    await select(0, 0, 4);
    await pasteInto("#doc", "Before\r\nItem\tCount\r\nPens\t2\r\n\r\nAfter\r\n");
    const mixed = await source();
    check(!mixed.includes(":::table") && ["Before", "Item", "Count", "Pens", "After"].every((w) => mixed.includes(w)),
      "text with a line that holds no tab pastes as text, and keeps the rows' text", mixed);
    // Word copies a numbered heading as "2.2<TAB>Title", with HTML that holds no table.
    const pasteWith = (types) => js(`(() => {
      const data = new DataTransfer();
      for (const [k, v] of Object.entries(${JSON.stringify(types)})) data.setData(k, v);
      document.querySelector("#doc").dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    })()`);
    const plainly = async (types, what) => {
      await load(`${H}Text\n`);
      await select(0, 0, 4);
      await pasteWith(types);
      const got = await source();
      check(!got.includes(":::table") && got.includes("2.2") && got.includes("Board"), what, got);
    };
    await plainly({ "text/plain": "2.2\tBoard\r\n", "text/html": "<h2>2.2<span>\t</span>Board</h2>" },
      "a heading from a word processor, a number and a tab before it, pastes as text");
    await plainly({ "text/plain": "2.2\tBoard\r\n3.1\tLink\r\n", "text/html": "<h2>2.2\tBoard</h2><h2>3.1\tLink</h2>" },
      "so do two such headings, since their HTML holds no table");
    await plainly({ "text/plain": "2.2\tBoard" }, "one line with a tab and no HTML pastes as text");
    await load(`${H}Text\n`);
    await select(0, 0, 4);
    await pasteWith({ "text/plain": "Item\tCount\r\n", "text/html": "<table><tr><td>Item</td><td>Count</td></tr></table>" });
    check((await source()).includes(":::table"), "one row copied from a spreadsheet, with an HTML table, makes a table", await source());
  },

  // Whole blocks removed by Picture ▸ Remove, a range dragged across cells, the page's width, and
  // the right-click menu's flyouts.
  async blocksAndView() {
    await load(`${H}One\n\n:::include path="notes.ksmd"\n:::\n\n:::image src="a.png" alt=""\n:::\n\nTwo\n`);
    // A picture carries no button; the Picture menu holds its commands, greyed where they cannot act.
    check(await js("document.querySelectorAll('#doc > [data-picture] button').length") === 0,
      "no button stands on a picture");
    // The menu sets its items' state as it opens.
    const offered = () => js("Array.from(document.querySelectorAll('.menubar [data-cmd^=\"pic-\"]'))" +
      ".filter((b) => !b.disabled).map((b) => b.dataset.cmd).join()");
    await click("#doc p");
    await click('.top-menu:has([data-cmd="pic-remove"]) > .menu-name');
    check(await offered() === "", "with no picture chosen, every Picture command is greyed", await offered());
    await press("Escape");
    await click("#doc .figure");
    await click('.top-menu:has([data-cmd="pic-remove"]) > .menu-name');
    check(await offered() === "pic-rect,pic-arrow,pic-line,pic-pen,pic-colour-red,pic-colour-blue," +
      "pic-colour-green,pic-colour-black,pic-text,pic-delete,pic-width,pic-caption,pic-alt,pic-print,pic-remove",
    "a chosen image offers its own commands, and the diagram's are greyed", await offered());
    await press("Escape");
    check(await js("document.querySelector('#doc .figure').classList.contains('picked')"),
      "a press on an image chooses it, and a frame shows round it");
    await click("#doc p");
    check(await js("!document.querySelector('#doc .picked')"), "a press in the text lets it go");
    await click("#doc .include");
    await menu("pic-remove");
    await saves("Picture, Remove takes a chosen include out, with no text editor",
      `${H}One\n\n:::image src="a.png" alt=""\n:::\n\nTwo\n`);
    await rightClick("#doc .figure");
    await click('.menu.context [data-cmd="pic-remove"]');
    await saves("and an image's right-click menu holds Remove too", `${H}One\n\nTwo\n`);
    await menu("undo");
    await menu("undo");
    check((await source()).includes(':::include path="notes.ksmd"'), "undo brings them back");

    await load(`${H}:::table name="t"\n| "a" | "b" | "c" |\n| 1 | 2 | 3 |\n| 4 | 5 | 6 |\n:::\n`);
    // A first press takes the gap above the table away, so the table stands still for the drag.
    await click('#doc td[data-r="0"][data-c="0"]');
    await dragTo('#doc td[data-r="0"][data-c="0"]', '#doc td[data-r="1"][data-c="1"]');
    check(await js("document.querySelectorAll('#doc .in-range').length") === 4,
      "a drag across cells chooses the range between them, as in a spreadsheet");
    check(await js("!document.querySelector('#doc .cell-input')"), "and leaves no cell open");
    // A press in an open cell's text, dragged past the cell's edge, selects its text as in a
    // spreadsheet's edit mode: the cell stays open and no range is chosen.
    await openCell('#doc td[data-r="0"][data-c="1"]');
    await dragTo('#doc .cell-input', '#doc td[data-r="1"][data-c="2"]');
    check(await js("!!document.querySelector('#doc td[data-r=\"0\"][data-c=\"1\"] .cell-input')") &&
      await js("document.querySelectorAll('#doc .in-range').length") <= 1,
    "a drag from an open cell's text past its edge keeps the cell open, choosing no range");
    await press("Escape");
    await rightClick('#doc td[data-r="0"][data-c="0"]');
    check(await js("!!document.querySelector('.menu.context .sub > .sub-name')"),
      "the right-click menu holds Number format as a flyout");
    await point(".menu.context .sub > .sub-name");
    check(await js("!document.querySelector('.menu.context .sub > .menu').hidden"),
      "which opens on pointing");
    await press("Escape");

    const width = () => js("document.getElementById('doc').getBoundingClientRect().width");
    const full = await width();
    await menu("width-reading");
    const reading = await width();
    check(reading < full, "View, Reading width keeps lines short", `${full} -> ${reading}`);
    await menu("width-full");
    check(await width() === full, "and Full width fills the window again");
    check(await js("document.querySelectorAll('.quick [data-cmd^=\"align-\"] svg').length") === 3,
      "each alignment tool draws its own lines");
  },

  // Paragraph turns every kind of block back into a plain paragraph, as Word's Normal style and
  // Google Docs' Normal text do; Clear format leaves the kind, as it leaves the marks.
  async paragraphAgain() {
    const fence = "```";
    const start = `${H}# **Head**\n\n- one\n- [ ] two\n\n> quoted\n\n${fence}\ncode\n${fence}\n\nplain\n`;
    const all = () => js(`(() => {
      const doc = document.getElementById("doc");
      doc.focus();
      const last = doc.lastElementChild.firstChild;
      window.getSelection().setBaseAndExtent(doc.firstElementChild, 0, last, last.data.length);
    })()`);
    await load(start);
    await select(0, 0, 0);
    await menu("look-clear");
    await saves("Clear format leaves a heading a heading, and its marks", start);
    await all();
    await press("0", CTRL | ALT);
    await saves("Ctrl+Alt+0 makes a heading, list items, a checklist item, a quote and code paragraphs",
      `${H}**Head**\n\none\n\ntwo\n\nquoted\n\ncode\n\nplain\n`);
    await menu("undo");
    await saves("and one undo gives every kind back", start);
    await all();
    await menu("p");
    await saves("Format, Kind of block, Paragraph does the same",
      `${H}**Head**\n\none\n\ntwo\n\nquoted\n\ncode\n\nplain\n`);
    check(await js("document.querySelector('.menubar [data-cmd=\"p\"] kbd').textContent") === "Ctrl+Alt+0",
      "and its item shows its key, Ctrl+Alt+0");
    check(await js("document.querySelector('.menubar [data-cmd=\"h2\"] kbd').textContent") === "Ctrl+Alt+2",
      "as each heading's item shows its own");
  },

  // Each table and format command that no other check presses, pressed once from its menu where
  // it can act: it must change the source.
  async everyCommand() {
    const table = `${H}:::table name="t" formats=",number:2"\n| "a" | "b" |\n| 1 | 2 |\n| 3 | 4 |\n| | |\n:::\n`;
    const grouped = `${H}:::table name="t" groups="rows 2-3"\n| "n" |\n| 1 |\n| 2 |\n| 3 |\n:::\n`;
    const cell = (r, c) => click(cellAt(r, c));
    const twoRows = async () => {
      await cell(0, 0);
      await press("ArrowDown", SHIFT);
    };
    // Show detail acts on a hidden row, which only the menu bar reaches.
    const fromBar = async (cmd) => {
      const own = `[data-cmd="${cmd}"]`;
      await click(`.top-menu:has(${own}) > .menu-name`);
      await click(`.menubar .sub:has(${own}) > .sub-name`);
      await click(`.menubar ${own}`);
    };
    const cases = [
      ["format-number", table, () => cell(0, 0)],
      ["format-fewer", table, () => cell(0, 1)],
      ["column-left", table, () => cell(0, 0)],
      ["group-show", grouped, async () => {
        await cell(1, 0);
        await menu("group-hide");
      }, fromBar],
      ["autosum-average", table, twoRows],
      ["autosum-count", table, twoRows],
      ["autosum-min", table, twoRows],
      ...["9", "10", "11", "12", "18", "24"].map((n) => [`size-${n}`, table, () => cell(0, 0)]),
      ["size-default", table, async () => {
        await cell(0, 0);
        await menu("size-9");
      }],
      ...["h3", "h4", "h5", "h6"].map((h) => [h, `${H}Text.\n`, () => select(0, 0, 2)]),
    ];
    for (const [cmd, start, ready, how = menu] of cases) {
      await load(start);
      await ready();
      const before = await source();
      await how(cmd);
      const after = await source();
      check(after !== before, `${cmd} changes the document`, JSON.stringify(after));
    }
  },

  // A cell being edited keeps its look, as Excel keeps it: the box takes the cell's colour, fill
  // and lines, not a text box's own black on white.
  async editedLook() {
    await load(`${H}:::table name="t"\n| "a" |\n| "due" {color="#c00000" fill="#fff2cc" underline="on"} |\n:::\n`);
    await openCell('#doc td[data-r="0"][data-c="0"]');
    const look = await js(`(() => {
      const box = document.querySelector("#doc .cell-input");
      if (!box) return null;
      const cell = getComputedStyle(box.closest("td")), own = getComputedStyle(box);
      const fill = own.backgroundColor;
      return { ink: own.color === cell.color && own.color === "rgb(192, 0, 0)",
        fill: fill === "rgba(0, 0, 0, 0)" || fill === "transparent",
        line: own.textDecorationLine === "underline" };
    })()`);
    check(!!look && look.ink, "an open cell's text keeps the cell's colour", JSON.stringify(look));
    check(!!look && look.fill, "the cell's fill shows through the box", JSON.stringify(look));
    check(!!look && look.line, "and its underline stays", JSON.stringify(look));
    await press("Escape");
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
    let finger = await where();
    // A tap at the time `timestamp`, in seconds: a double tap stays one, however slow the machine is.
    const tap = async (timestamp) => {
      await page("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: finger, timestamp });
      await page("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [], timestamp });
    };
    await page("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
    try {
      // The finger stays down until the menu shows, as a person's does, and then lifts.
      await page("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: finger });
      const shown = await until("!document.querySelector('.menu.context').hidden");
      await page("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      check(shown && await js("!document.querySelector('.menu.context').hidden && " +
        "document.querySelector('#doc td.chosen').dataset.c === '1'"),
      "a long press on a cell chooses it and opens the table's menu");
      await press("Escape");
      finger = await where();
      const now = Date.now() / 1000;
      await tap(now);
      await tap(now + 0.1);
      check(await until("document.activeElement.getAttribute('aria-label') === 'Cell B1'"),
        "a double tap opens the cell");
      // The menu takes the open cell's text, and its box goes: the finger lifts from a box that
      // stands in the page no more. The press a browser makes of a tap must still not follow: it
      // closed the menu, or landed on it.
      await type("5");
      finger = await where();
      await js("window.taps = 0; document.addEventListener('mousedown', () => { window.taps += 1; }, { capture: true, once: true })");
      await page("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: finger });
      const over = await until("!document.querySelector('.menu.context').hidden");
      await page("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      // The fixed wait proves that no press comes.
      await wait(300);
      check(over && await js("window.taps === 0 && !document.querySelector('.menu.context').hidden"),
        "a long press in an open cell opens the table's menu, and no tap follows as the finger lifts");
      await press("Escape");
    } finally {
      await page("Emulation.setTouchEmulationEnabled", { enabled: false });
    }
  },
  };
}
