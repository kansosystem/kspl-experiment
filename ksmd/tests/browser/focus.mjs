// Where the keys go once something that held them closes, or a press lands on a part of the page
// that takes none. Each row of a table leaves the chosen cell or the text one way, and comes back
// to it by itself. What is typed next must go into that cell, or into the text at its caret.
// `focus(t)` takes the driver's calls and `main.mjs`'s helpers, and returns its sections.
import { ALT, CTRL, H, SHIFT, cellAt, check, focusOf } from "./drive.mjs";

export function focus({ page, js, settle, press, type, click, menu, load, source, openCell, rightClick,
  doubleClickAt, resize }) {
  const doc = `${H}one two\n\n# Top\n\n## Under\n\n:::table name="t"\n| "a" | "b" |\n| 1 | 2 |\n| 3 | 4 |\n:::\n\nlast\n`;
  // The places a person works in: how to get there, and the source once "7" is typed there.
  const CELL = ["the chosen cell", () => click(cellAt(0, 1)), doc.replace("| 1 | 2 |", "| 1 | 7 |")];
  const TEXT = ["the text", () => click("#doc p").then(() => press("End")), doc.replace("two", "two7")];
  const OPEN = ["the open cell", () => openCell(cellAt(0, 1)), doc.replace("| 1 | 2 |", "| 1 | 27 |")];

  // Runs each row, `[what, leave]`, from each of the places, and types "7" after it.
  async function typedAfter(rows, places = [CELL, TEXT]) {
    for (const [what, leave] of rows) {
      for (const [place, go, want] of places) {
        await load(doc);
        await go();
        await leave();
        await type("7");
        if (place !== TEXT[0]) await press("Enter");
        const got = await source();
        check(got === want, `after ${what}, what is typed goes into ${place}`, JSON.stringify(got));
      }
    }
  }

  return {
    // A press in a dialog takes the page's caret, and the browser gives back the focus alone.
    async dialogsLeft() {
      await typedAfter([
        ["Insert Function's Cancel", () => menu("insert-function").then(() => click(".fx-dialog button:last-child"))],
        ["a press in Insert Function, then Esc", () => menu("insert-function").then(() => click("#fx-dialog-title"))
          .then(() => press("Escape"))],
        ["Close in the list of tools", () => menu("quick-choose").then(() => click(".quick-buttons button:last-child"))],
      ]);
    },

    // A press on a part that takes no keys, or a part that goes with the focus in it, would leave
    // the focus on the page's body.
    async nothingTakesTheKeys() {
      const bar = () => click(".status-bar");
      const palette = () => click('.quick .split[data-colour="color"] .more');
      const resized = () => resize(1000, 700).then(() => resize());
      await typedAfter([["a press on the status bar's blank", bar],
        ["a press on the greyed Undo", () => click('.quick [data-cmd="undo"]')]], [CELL, TEXT, OPEN]);
      await typedAfter([
        ["the button that puts Contents away", () => menu("contents").then(() => click(".contents-close"))],
        ["a second press on the arrow of an open palette", () => palette().then(palette)],
        ["a press on the status bar with a palette open", () => palette().then(bar)],
        ["the window changed its size with a palette open", () => palette().then(resized)],
        ["the window changed its size with a menu open", () => press("F10").then(() => press("ArrowDown")).then(resized)],
      ]);
      await load(doc);
      await click(cellAt(0, 1));
      await menu("read-only");
      await click('#doc th.name[data-c="1"] .filter-arrow');
      await click(".filter-sorts button");
      check(await focusOf(js) === "0:1", "after a sort that Read-only refuses, the keys go to the cell chosen before",
        await focusOf(js));
      await menu("read-only");
      // Its next press of Enter would go into the text.
      await js("document.querySelector('.zoom-out').focus()");
      for (let step = 0; step < 3; step += 1) await press("Enter");
      check(await focusOf(js) === "Zoom 50%. Choose a zoom", "a zoom button greyed at its last step by a key gives " +
        "the focus to the zoom's level", await focusOf(js));
      await menu("zoom-reset");
      await click(cellAt(0, 1));
      await js("document.getElementById('status').textContent = 'Some words'");
      await doubleClickAt(...await js("(() => { const r = document.getElementById('status').getBoundingClientRect(); " +
        "return [r.left + 12, r.top + r.height / 2]; })()"));
      check(await js("String(getSelection()).trim()") === "Some", "a word chosen in the status bar stays chosen, to copy it",
        await js("String(getSelection())"));
    },

    // A press on a button of the page's bars runs it and leaves the focus in the cell or the text.
    // Only a key gives such a button the focus, and a list opened from there gives it back.
    async barButtons() {
      const zooms = () => click(".zoom-level");
      await typedAfter([["Zoom in", () => click(".zoom-in")], ["Zoom out", () => click(".zoom-out")]], [CELL, TEXT, OPEN]);
      await typedAfter([["Esc in the zoom's list", () => zooms().then(() => press("Escape"))],
        ["a step chosen in the zoom's list", () => zooms().then(() => click(".status-menu [aria-checked=true]"))],
        ["Esc in the list of figures", () => click(".figures").then(() => press("Escape"))]]);
      await menu("contents");
      await typedAfter([["a heading folded in Contents", () => click(".contents .fold")]]);
      await click(".contents-close");
      await js("document.querySelector('.zoom-level').focus()");
      await press("Enter");
      await press("Escape");
      check(await focusOf(js) === "Zoom 100%. Choose a zoom", "the zoom's list opened by a key gives the focus back to " +
        "the zoom's level", await focusOf(js));
      // The size list, once chosen in, would take a digit as another size.
      const sizeTool = () => menu("quick-choose").then(() => click('dialog[open] input[value="size-list"]')).then(() => press("Escape"));
      await sizeTool();
      await load(doc);
      await click(cellAt(0, 1));
      await js("(() => { const s = document.querySelector('.quick [data-quick=\"size-list\"]'); s.focus(); s.value = '14'; " +
        "s.dispatchEvent(new Event('change', { bubbles: true })); })()");
      await type("1");
      await press("Enter");
      check(await source() === doc.replace("| 1 | 2 |", "| 1 | 1 {size=14} |"), "after a size chosen in its list, what " +
        "is typed goes into the chosen cell", JSON.stringify(await source()));
      await sizeTool();
    },

    // A press outside an open cell takes its edit, and what was pressed takes the keys: the caret
    // stands where the press fell, and a field pressed takes the letters.
    async editTakenByPress() {
      const edited = doc.replace("| 1 | 2 |", "| 1 | 25 |");
      await load(doc);
      await openCell(cellAt(0, 1));
      await type("5");
      await click("#doc p");
      await type("7");
      check(await source() === edited.replace("two", "two7"), "a press after a paragraph's text takes the open cell's " +
        "edit, and what is typed goes in at the press", JSON.stringify(await source()));
      await load(doc);
      await menu("find");
      await js("document.querySelector('.find-text').value = ''");
      await openCell(cellAt(0, 1));
      await type("5");
      await click(".find-text");
      await type("la");
      check(await js("document.querySelector('.find-text').value") === "la" && await source() === edited,
        "a press in the find box takes the edit, and the letters go into the box", JSON.stringify(await source()));
      await press("Escape");
      await click(".zoom-level");
      await press("Escape");
      await openCell(cellAt(0, 1));
      await type("6");
      await click(".zoom-level");
      check(await js("!!document.activeElement.closest('.status-menu')"), "a list opened from an edited cell takes the keys",
        await focusOf(js));
      await press("Escape");
    },

    // A press takes the empty line above away, or closes the open cell there, and what stands below
    // moves up. What is pressed stays under the pointer: for a hand that slips by a pixel, for a
    // drag, for the second press of two, and for a button, which acts as its press ends.
    async pressedStays() {
      const below = 'first line\n\n:::table name="u"\n| "a" |\n| 1 |\n| 2 |\n| 3 |\n:::\n';
      const above = [["an empty line", () => click("#doc p").then(() => press("Home")).then(() => press("Enter"))],
        ["an open cell of three lines", () => click(cellAt(0, 0)).then(() => type("5"))
          .then(() => press("Enter", ALT)).then(() => press("Enter", ALT))]];
      const mouse = (type, x, y, clickCount = 1) => page("Input.dispatchMouseEvent", { type, x, y, button: "left",
        buttons: type === "mouseReleased" ? 0 : 1, clickCount }).then(settle);
      // A press at `from`, a move to `to`, and the end of the press there.
      const drag = (from, to, y, twice) => mouse("mousePressed", from, y, twice)
        .then(() => to !== from && mouse("mouseMoved", to, y)).then(() => mouse("mouseReleased", to, y, twice));
      const U = "#doc .b.table:last-child ";
      const rows = [
        ["a press that slips by a pixel, then X", "#doc p.b", (l, r, y) => drag(l + 1, l + 2, y).then(() => type("X")),
          ["first line", "Xfirst line"]],
        ["a drag along the line, then X", "#doc p.b", (l, r, y) => drag(l + 1, r + 9, y).then(() => type("X")),
          ["first line", "X"]],
        // The line's last word: on Windows two presses choose the space after a word too.
        ["two presses on a word, then X", "#doc p.b", (l, r, y) => drag(r - 9, r - 9, y).then(() => drag(r - 9, r - 9, y, 2))
          .then(() => type("X")), ["first line", "first X"]],
        ["a press on a cell that slips by a pixel, then Delete", `${U}td[data-r="1"]`, (l, r, y) => drag(l + 5, l + 6, y)
          .then(() => press("Delete")), ["| 2 |", "| |"]],
        ["a press on a table's name", `${U}.table-name`, (l, r, y) => drag(l + 5, l + 5, y), ['name="u"', 'name="v"']],
      ];
      // Where an element stands: its left, its right and its middle's height.
      const place = (at) => js(`(() => { const g = document.createRange();
        g.selectNodeContents(document.querySelector('${at}'));
        const r = g.getBoundingClientRect(); return [r.left, r.right, r.top + r.height / 2]; })()`);
      await js("window.__prompt = window.prompt; window.prompt = () => 'v'");
      for (const [where, go] of above) {
        for (const [what, at, act, [was, now]] of rows) {
          await load(`${H}:::table name="t"\n| "a" |\n| 1 |\n:::\n\n${below}`);
          await go();
          await act(...await place(at));
          const got = (await source()).split(":::\n\n").slice(1).join(":::\n\n");
          check(got === below.replace(was, now), `below ${where}, ${what} acts on what was pressed`, JSON.stringify(got));
        }
      }
      await js("window.prompt = window.__prompt");
      // The reference a press writes makes the formula's box taller, and the cells below move down.
      await load(doc.replace("| 3 | 4 |", "| 3 | 4 |\n| 5 | 6 |\n| 7 | 8 |"));
      await click(cellAt(0, 1));
      await type("=1+");
      await place(cellAt(3, 0)).then(([l, , y]) => drag(l + 2, l + 3, y));
      await press("Enter");
      check((await source()).includes("| 1 | =1+A4 |"), "a press that slips by a pixel writes one cell into a formula",
        await source());
    },

    // A cell opened and closed with its text unchanged stays the chosen cell: it shows its frame and
    // takes the keys.
    async cellShutUnchanged() {
      for (const [what, leave] of [["Zoom in from the menu", () => menu("zoom-in")],
        ["F10, then Esc", () => press("F10").then(() => press("Escape"))],
        ["a press in the find box", () => press("f", CTRL).then(() => click(".find-text"))]]) {
        await js("document.querySelector('.find-text').value = ''");
        await load(doc);
        await openCell(cellAt(0, 1));
        await leave();
        check(await js(`document.querySelector('${cellAt(0, 1)}').matches('.chosen:not(:has(.cell-input))')`),
          `after ${what}, a cell opened and not changed is closed and framed`);
        if (what.startsWith("a press")) await press("Escape");
        check(await focusOf(js) === "0:1", `after ${what}, the keys go to it`, await focusOf(js));
      }
      await menu("zoom-reset");
    },

    // The blank beside a table, and a divider, take no caret inside. A press there puts it in the
    // gap above or below, whichever is nearer, as a press between two blocks does.
    async besideBlocks() {
      const table = ':::table name="t"\n| "a" |\n| 1 |\n:::\n';
      const src = `${H}one\n\n${table}\n---\n\nlast\n`;
      for (const [what, block, down, want] of [
        ["beside a table's top", ".b.table", 0.2, src.replace(table, `X\n\n${table}`)],
        ["beside a table's foot", ".b.table", 0.8, src.replace("---", "X\n\n---")],
        ["on the upper half of a divider", ".b.divider", 0.2, src.replace("---", "X\n\n---")],
        ["on the lower half of a divider", ".b.divider", 0.8, src.replace("last", "X\n\nlast")]]) {
        await load(src);
        await click(cellAt(0, 0));
        const [x, y] = await js(`(() => { const r = document.querySelector('#doc ${block}').getBoundingClientRect(); ` +
          `return [r.right - 20, r.top + r.height * ${down}]; })()`);
        for (const type of ["mousePressed", "mouseReleased"]) {
          await page("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
        }
        await settle();
        await type("X");
        check(await source() === want, `a press ${what} puts the caret there, in a gap`, JSON.stringify(await source()));
      }
    },

    // A filter or a closed group can hide the first line of the lines chosen. The first cell in
    // sight then stands as the chosen one: it takes what is typed, and an arrow key goes on from it.
    async firstLineHidden() {
      const table = (head, second = "| 4 | 5 | 6 |") => `${H}:::table name="t"${head}\n| "a" | "b" | "c" |\n` +
        `| 1 | 2 | 3 |\n${second}\n| 7 | 5 | 9 |\n:::\n`;
      for (const [what, head] of [["a filter", ' filter=",in:5,"'], ["a closed group", ' groups="rows 1 closed"']]) {
        for (const [how, act, second] of [["a column's letter", () => click("#doc th.letter:nth-child(3)"), "| 4 | 8 | 6 |"],
          ["Ctrl+Space", () => click(cellAt(2, 1)).then(() => press(" ", CTRL)), "| 4 | 8 | 6 |"],
          ["Ctrl+A", () => click(cellAt(2, 1)).then(() => press("a", CTRL)), "| 8 | 5 | 6 |"]]) {
          await load(table(head));
          await act();
          await type("8");
          await press("Enter");
          check(await source() === table(head, second), `with the first row hidden by ${what}, what is typed after ${how} ` +
            "goes into the first cell in sight", JSON.stringify(await source()));
        }
        await load(table(head));
        await click("#doc th.letter:nth-child(3)");
        await press("ArrowDown");
        check(await focusOf(js) === "2:1", `with the first row hidden by ${what}, an arrow key goes on from there`,
          await focusOf(js));
      }
      await load(table(' groups="columns A closed"'));
      await click("#doc tr:nth-child(2) > th.row-number");
      await type("8");
      await press("Enter");
      check(await source() === table(' groups="columns A closed"', "| 4 | 8 | 6 |"), "with column A in a closed group, what " +
        "is typed after a row's number goes into the first cell in sight", JSON.stringify(await source()));
    },

    // A command that reads one cell of such lines reads that first cell in sight: a look it has goes
    // when pressed again, and a note, a link and a filter by its value are that cell's.
    async firstLineHiddenCommands() {
      const table = (first, second = "", head = ' filter=",in:y,"') => `${H}:::table name="t"${head}\n| "a" | "b" | "c" |\n` +
        `| 1 | "x" | 3 |\n| 4 | "y"${first} | 6 |\n| 7 | "y"${second} | 9 |\n:::\n`;
      const answering = (words, act) => js(`window.__prompt = window.prompt; window.prompt = () => ${JSON.stringify(words)}`)
        .then(act).then(() => js("window.prompt = window.__prompt"));
      for (const [what, act, want] of [
        ["bold pressed twice comes and goes", () => press("b", CTRL).then(() => press("b", CTRL)), table("")],
        ["Centre pressed twice comes and goes", () => menu("align-center").then(() => menu("align-center")), table("")],
        ["Wrap text pressed twice comes and goes", () => menu("wrap-text").then(() => menu("wrap-text")), table("")],
        ["a note goes on the first cell in sight", () => answering("n", () => press("F2", SHIFT)), table(' {note="n"}')],
        ["so does a link", () => answering("https://a.b", () => press("k", CTRL)), table(' {link="https://a.b"}')],
        ["and Filter by this value takes its value", () => menu("filter-value"), table("")]]) {
        await load(table(""));
        await click("#doc th.letter:nth-child(3)");
        await act();
        check(await source() === want, `with the column chosen and its first row hidden, ${what}`, JSON.stringify(await source()));
      }
      const folded = ' groups="columns A closed"';
      for (const [what, head, line, key, want] of [["Ctrl+Up", folded, "#doc tr:nth-child(2) > th.row-number", ["ArrowUp", CTRL], "-1:1"],
        ["Home", undefined, "#doc th.letter:nth-child(3)", ["Home"], "1:0"], ["End", undefined, "#doc th.letter:nth-child(3)", ["End"], "1:2"]]) {
        await load(table("", "", head));
        await click(line);
        await press(...key);
        check(await focusOf(js) === want, `${what} goes on from the first cell in sight`, await focusOf(js));
      }
    },

    // A cell whose text the model refuses stays open with that text and the keys, whatever else of
    // the table is pressed. Esc then puts its own text back.
    async refusedStaysOpen() {
      const src = `${H}:::table name="t" choices="Open|Done,"\n| "a" | "b" |\n| "Open" | 2 |\n| "Done" | 4 |\n:::\n`;
      const rows = [["a row's number", () => click("#doc tr:nth-child(2) > th.row-number")],
        ["a column's letter", () => click("#doc th.letter:nth-child(3)")],
        ["the table's corner", () => click("#doc thead tr:first-child > th:first-child")],
        ["another cell", () => click(cellAt(1, 1))], ["another cell with Shift", () => click(cellAt(1, 1), SHIFT)],
        ["a column's filter", () => click('#doc th.name[data-c="1"] .filter-arrow')]];
      for (const [what, act] of rows) {
        await load(src);
        await openCell(cellAt(0, 0));
        await press("a", CTRL);
        await type("zz");
        await act();
        const others = await js(`document.querySelectorAll('#doc .in-range, #doc .chosen:not(:has(.cell-input))').length`);
        check(await focusOf(js) === "Cell A1" && others === 0, `after a press on ${what}, a refused cell keeps the keys`,
          `${await focusOf(js)}, ${others}`);
        await press("Escape");
        check(await focusOf(js) === "0:0" && await source() === src, "and Esc puts its text back", await focusOf(js));
      }
      // A press in the text gives the keys to the text, and Esc puts the cell's text back from there.
      await load(`${src}\nWords\n`);
      await openCell(cellAt(0, 0));
      await press("a", CTRL);
      await type("zz");
      await click("#doc p");
      const box = () => js("(document.querySelector('#doc .cell-input') || {}).value || ''");
      const kept = await box();
      await press("Escape");
      check(kept === "zz" && await box() === "" && await focusOf(js) === "doc", "after a press in the text, a " +
        "refused cell stays open, and Esc puts its text back from there", `${kept}, ${await box()}, ${await focusOf(js)}`);
    },

    // An answer the editor refuses is asked for again: the reason stands above the question, and the
    // words typed are offered. A panel whose Apply is refused stays, with what was typed in it.
    async refusedAnswer() {
      const src = (cell, more = "") => `${H}one two\n\n:::table name="t"${more}\n| "a" |\n| "x"${cell} |\n:::\n`;
      const long = "あ".repeat(334);
      for (const [what, name, at, typed, better, want] of [
        ["a note", "note", "#doc p", long, "Short", src("").replace("one", '{note="Short"}\none')],
        ["a table's caption", "table-caption", cellAt(0, 0), long, "Short", src("", ' caption="Short"')],
        ["a cell's link", "link", cellAt(0, 0), "example.com", "https://example.com",
          src(' {link="https://example.com"}')],
        ["a column's width", "column-width", cellAt(0, 0), "900", "9", src("", ' char_widths="9"')],
        ["a list of choices", "column-choices", cellAt(0, 0), "x, y;z", "x, y", src("", ' choices="x|y"')]]) {
        await load(src(""));
        await click(at);
        await js(`window.__prompt = window.prompt; window.__asked = []; window.prompt = (question, offered) => {
          window.__asked.push([question, offered]);
          return ${JSON.stringify([typed, better, null])}[window.__asked.length - 1]; }`);
        await menu(name);
        await js("window.prompt = window.__prompt");
        const [first, again] = JSON.parse(await js("JSON.stringify(window.__asked)"));
        check(!!again && again[1] === typed && again[0].endsWith(`\n\n${first[0]}`) && await source() === want,
          `${what} that is refused is asked for again, with the reason and the words typed`,
          `${JSON.stringify(again)} ${JSON.stringify(await source())}`);
      }
      await load(src(""));
      await click("#doc p");
      await menu("page-setup");
      await click(".settings-header");
      await type(long);
      await click(".settings-apply");
      const header = "(document.querySelector('.settings-header') || {}).value";
      check(await js(header) === long && await source() === src(""), "Page setup stays where its header is too long");
      await js("document.querySelector('.settings-header')?.select()");
      await type("Short");
      await click(".settings-apply");
      check(await js(header) === undefined && (await source()).includes('header="Short"'),
        "and Apply takes a shorter one, and closes it", JSON.stringify(await source()));
      // A cell that holds no text takes no address, whatever it is: nothing is asked.
      await load(`${H}:::table name="t"\n| "a" | "b" | "c" |\n| 1 | | =A1 |\n:::\n`);
      await js("window.__asked = 0; window.__prompt = window.prompt; window.prompt = () => { window.__asked += 1; return null; }");
      for (const [what, c] of [["a number", 0], ["nothing", 1], ["a formula", 2]]) {
        await click(cellAt(0, c));
        await press("k", CTRL);
        const said = await js("document.getElementById('status').textContent");
        check(await js("window.__asked") === 0 && said.startsWith("Only a cell that holds text takes a link"),
          `Ctrl+K on a cell that holds ${what} says why, and asks for no address`, `${await js("window.__asked")} asked; ${said}`);
      }
      await js("window.prompt = window.__prompt");
    },

    // A column with choices opens its cells in a box of one line, which drops a line break. Such a
    // cell, opened and not changed, is left as it was.
    async breakInChoices() {
      const src = `${H}:::table name="t" choices="Open|Done,"\n| "a" | "b" |\n| "x\\ny" | 2 |\n:::\n`;
      for (const [what, leave] of [["Esc", () => press("Escape")], ["a press on another cell", () => click(cellAt(0, 1))]]) {
        await load(src);
        await openCell(cellAt(0, 0));
        await leave();
        check(await js("!document.querySelector('.cell-input')") && await source() === src,
          `${what} leaves a cell whose text has a line break, in a column with choices`, JSON.stringify(await source()));
      }
    },

    // A column's filter panel chooses the column's name. Left, it gives the choice back, or the
    // caret: a letter typed next went over the name.
    async filterPanelLeft() {
      const arrow = () => click('#doc th.name[data-c="1"] .filter-arrow');
      for (const [what, leave] of [["Esc", () => press("Escape")],
        ["Cancel", () => js("Array.from(document.querySelectorAll('.filter-panel button')).find((b) => b.textContent === 'Cancel').click()")]]) {
        await typedAfter([[`${what} in a panel its key opened`, () => press("ArrowDown", ALT).then(leave)]], [CELL]);
        await typedAfter([[`${what} in a panel its arrow opened`, () => arrow().then(leave)]]);
      }
      await load(doc);
      await click(cellAt(0, 0));
      await press("ArrowDown", SHIFT);
      await arrow();
      await press("Escape");
      await press("Delete");
      check(await source() === doc.replace("| 1 | 2 |", "| | 2 |").replace("| 3 | 4 |", "| | 4 |"),
        "a range chosen before the panel is chosen after it", JSON.stringify(await source()));
      await load(doc);
      await click(cellAt(0, 1));
      await arrow();
      await click(".filter-sorts button:nth-child(2)");
      await type("7");
      await press("Enter");
      check((await source()).includes('| "a" | "b" |'), "after a sort from the panel, what is typed goes into a cell",
        JSON.stringify(await source()));
    },

    // Another program can write the open file. What the person works in stays chosen, and the caret
    // stays in its text, wherever the blocks went.
    async fileReadAgain() {
      const text = (first, second, last, more = "") => `${H}${first}\n\n${second}\n\n:::table name="t"\n| "a" | "b" |\n` +
        `| 1 | 2 |\n| 3 | 4 |\n${more}:::\n\n${last}\n`;
      const was = text("First.", "Second あい.", "End.", "| 5 | 6 |\n");
      const again = (src) => js(`ksmd.load(${JSON.stringify(src)}, true).ok`).then(settle);
      const caret = (steps) => async () => {
        await click("#doc p:nth-of-type(2)");
        await press("End");
        for (let i = 0; i < steps; i += 1) await press("ArrowLeft");
      };
      const cells = (r, more) => async () => {
        await click(cellAt(r, 0));
        if (more) await press("ArrowRight", SHIFT);
      };
      for (const [what, go, now, key, want] of [
        ["changed the last line, the caret stays", caret(0), text("First.", "Second あい.", "Last."), "7",
          text("First.", "Second あい.7", "Last.")],
        ["put lines in above, the caret goes with its text", caret(1), text("New.\n\n# Head\n\nFirst.", "Second あい.", "End."), "7",
          text("New.\n\n# Head\n\nFirst.", "Second あい7.", "End.")],
        ["took text from the caret's line, it stands at the end", caret(0), text("First.", "Se.", "End."), "7",
          text("First.", "Se.7", "End.")],
        ["put a letter before the caret's words, it stands beside a whole letter", caret(2), text("First.", "xSecond あい.", "End."),
          "7", text("First.", "xSecond あ7い.", "End.")],
        ["put a line in above, a chosen cell stays chosen", cells(1), text("New.\n\nFirst.", "Second あい.", "End."), "Delete",
          text("New.\n\nFirst.", "Second あい.", "End.").replace("| 3 | 4 |", "| | 4 |")],
        ["changed the last line, chosen cells stay chosen", cells(1, true), text("First.", "Second あい.", "Last."), "Delete",
          text("First.", "Second あい.", "Last.").replace("| 3 | 4 |", "| | |")],
        ["took the chosen row away, the last row is chosen", cells(2), text("First.", "Second あい.", "End."), "Delete",
          text("First.", "Second あい.", "End.").replace("| 3 | 4 |", "| | 4 |")]]) {
        await load(was);
        await go();
        await again(now);
        await (key === "7" ? type(key) : press(key));
        check(await source() === want, `where another program ${what}`, JSON.stringify(await source()));
      }
      await load(was);
      await caret(0)();
      await menu("find");
      await js("document.querySelector('.find-text').value = ''");
      await again(text("First.", "Second あい.", "Last."));
      await type("La");
      check(await js("document.querySelector('.find-text').value") === "La", "and the find box keeps the keys");
      await press("Escape");
      const picture = (last) => `${H}above\n\n:::diagram size="400,200"\nbox id="a" at="40,40" size="100,60" text="One"\n:::\n\n${last}\n`;
      await load(picture("End."));
      await click("#doc .diagram g[data-fig]");
      await press("Escape");
      await again(picture("Last."));
      await press("Delete");
      check(await source() === `${H}above\n\nLast.\n`, "a chosen picture stays chosen", JSON.stringify(await source()));
    },

    // Back in the text, a table's commands have no cell to act on. They are greyed, as in a document
    // whose tables were never pressed.
    async tableCommandsInText() {
      const names = ["row-remove", "column-remove", "sort-up", "table-remove", "format-percent", "fill-down"];
      const live = () => js(`${JSON.stringify(names)}.filter((n) => !document.querySelector('.menubar [data-cmd="' + n + '"]').disabled).join()`);
      await load(doc);
      await click(cellAt(1, 1));
      check(await live() === names.join(), "with a cell chosen, the table's commands act", await live());
      await click("#doc p");
      check(await live() === "", "with the caret back in the text, they are greyed", await live());
      await menu("insert-function");
      check(await js("document.querySelector('.fx-insert').disabled"), "and so is Insert in Insert Function");
      await press("Escape");
    },

    // A cell has no kind of block and no indent. Such a command acted on the text before the table.
    async textCommandsInCell() {
      const names = ["h1", "c", "quote", "bullets", "indent", "outdent"];
      const live = () => js(`${JSON.stringify(names)}.filter((n) => !document.querySelector('.menubar [data-cmd="' + n + '"]').disabled).join()`);
      await load(doc);
      await click("#doc p");
      check(await live() === names.join(), "with the caret in the text, the kinds of block act", await live());
      await click(cellAt(1, 1));
      check(await live() === "", "with a cell chosen, they are greyed", await live());
      await click("#doc p");
      await menu("quote");
      const quoted = await source();
      await click(cellAt(1, 1));
      await press("F4");
      const said = await js("document.getElementById('status').textContent");
      check(await source() === quoted && said.includes("no kind of block"), "and Repeat of one changes nothing and says why",
        `${said} ${JSON.stringify(await source())}`);
    },

    // Paste chosen in the menu goes where the caret stands, in the formula bar too.
    async pasteInBar() {
      await js("Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => '99' } })");
      await load(doc);
      await click(cellAt(1, 1));
      await click(".formula-input");
      await press("End");
      await click(".top-menu:has([data-cmd='paste']) > .menu-name");
      await click(".menubar [data-cmd='paste']");
      await settle();
      await press("Enter");
      check(await source() === doc.replace("| 3 | 4 |", "| 3 | 499 |"), "Paste from the menu puts the text in the formula bar",
        JSON.stringify(await source()));
      await js("delete navigator.clipboard");
    },

    // A menu of the bar closes the right-click menu, which would stand over it and take its presses.
    async oneMenuOpen() {
      await load(doc);
      await rightClick(cellAt(0, 0));
      await js("Array.from(document.querySelectorAll('.menubar .menu-name')).find((n) => n.textContent === 'Format').dataset.format = '1'");
      await click(".menu-name[data-format]");
      const open = await js("Array.from(document.querySelectorAll('.menu:not(.sub-menu)')).filter((m) => m.getClientRects().length > 0).length");
      check(open === 1, "a press on the menu bar leaves one menu open", open);
      await press("Escape");
    },

    // The first press of two puts the fill handle at the cell's corner, where the second can fall.
    async handlePressedTwice() {
      await load(doc);
      const [x, y] = await js(`(() => { const r = document.querySelector('${cellAt(0, 1)}').getBoundingClientRect(); ` +
        "return [r.right - 3, r.bottom - 3]; })()");
      await doubleClickAt(x, y);
      check(await focusOf(js) === "Cell B1", "two presses at a cell's corner open the cell", await focusOf(js));
      await press("Escape");
      await menu("strong");
      check(await source() === doc.replace("| 1 | 2 |", '| 1 | 2 {bold="on"} |'), "and a command after them acts on that cell",
        JSON.stringify(await source()));
    },

    // A right-click chooses the cell it falls on. What is typed after its menu goes into that cell,
    // not into the one chosen before, nor into a new paragraph at the document's start.
    async cellMenuLeft() {
      const from = { "another cell": () => click(cellAt(0, 1)), "an open cell": () => openCell(cellAt(0, 1)),
        "the text": () => click("#doc p"), "a column letter": () => click("#doc th.letter") };
      for (const [place, go] of Object.entries(from)) {
        for (const [what, leave] of [["Copy", () => click('.menu.context [data-cmd="copy"]')],
          ["Esc", () => press("Escape")]]) {
          await load(doc);
          await go();
          await rightClick(cellAt(1, 1));
          await leave();
          await type("7");
          await press("Enter");
          const got = await source();
          check(got === doc.replace("| 3 | 4 |", "| 3 | 7 |"), `a right-click on a cell from ${place}, then ` +
            `${what}: what is typed goes into the cell pressed`, JSON.stringify(got));
        }
      }
    },
  };
}
