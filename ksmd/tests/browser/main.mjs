// The ksmd page in a headless Chromium: typing, composition, selection, paste, undo, blocks,
// formatting, the menus, tables, sorting and filtering, links, and memory that runs out, each
// driven through the browser's own input events and checked by the canonical source the page
// gives back. The menus, the quick access bar and the table's own tools are
// `menus.mjs`; the tools over a whole document or a range of cells are `tools.mjs`; a table as a
// whole and the filter's dates are `tables.mjs`; its column widths and row heights `sizes.mjs`;
// a diagram `diagrams.mjs`; help while a formula is typed, and its references' colours,
// `formulas.mjs`; cells copied and pasted with their formulas or as values `pasting.mjs`; the
// status bar `status.mjs`; the formula bar `bar.mjs`; the keys and what a screen reader is given
// `keyboard.mjs`; where the keys go once a menu, a panel or a dialog closes `focus.mjs`; a document
// crafted to run script `hostile.mjs`; the automated accessibility checker, run in a few states,
// `axe.mjs`. Last, the run checks that the page did nothing its Content-Security-Policy refuses.
// An input method's composition is driven as one sends it (`Input.imeSetComposition`, then
// `Input.insertText` to commit); a real input method on a real keyboard is not checked here.
// Paste is a synthetic `paste` event holding plain text, since a headless browser has no clipboard.
// Served by the local server, the same page opens and saves files: `served.mjs`.
// Usage: node tests/browser/main.mjs <chromium> <ksmd.html> <work folder> [<ksmd_server> [<builder>]]
// (`make test-browser`). Without a server, the served sections are reported as skipped.
// Before the verdict it prints what each section cost in seconds (`times.mjs`).
import fs from "fs";
import path from "path";
import { pathToFileURL } from "url";
import { accessible, planted } from "./axe.mjs";
import { launch } from "./cdp.mjs";
import { ALT, CTRL, H, SHIFT, cellText, check, driver, focusOf, verdict } from "./drive.mjs";
import { served } from "./served.mjs";
import { menus } from "./menus.mjs";
import { tools } from "./tools.mjs";
import { tables } from "./tables.mjs";
import { sizes } from "./sizes.mjs";
import { documents } from "./documents.mjs";
import { diagrams } from "./diagrams.mjs";
import { formulaHelp } from "./formulas.mjs";
import { pasting } from "./pasting.mjs";
import { statusBar } from "./status.mjs";
import { formulaBar } from "./bar.mjs";
import { keyboard } from "./keyboard.mjs";
import { focus } from "./focus.mjs";
import { hostile } from "./hostile.mjs";
import { policyListsItsScripts } from "./policy.mjs";
import { sectionTimes } from "./times.mjs";
import { SPEC, written } from "../../port/web/reference.mjs";

const [binary, pageFile, work, serverExe, builder] = process.argv.slice(2);

const browser = await launch(binary, work);
const page = browser.page;
const { js, settle, until, press, type, select, click, clickBelow, drag, menu, point, doubleClickAt,
  rightClick, dragTo, openCell, frames, media, resize } = driver(page);

async function load(source) {
  const r = await js(`ksmd.load(${JSON.stringify(source)})`);
  if (!r.ok) throw new Error(`the test source was refused: ${r.why}`);
}

const source = () => js("ksmd.source()");

async function saves(what, want) {
  await settle();
  const got = await source();
  check(got === want, what, JSON.stringify(got));
}


const sections = {
  // Only the actions the script calls go out of the module, and only one function comes in.
  async module() {
    // The reference lists the commands the page has, with their keys (`make ksmd-reference`).
    const spec = fs.readFileSync(SPEC, "utf8");
    check(written(spec) === spec, "the editing page's reference lists every command and its key",
      "run make ksmd-reference");
    const bytes = fs.readFileSync(path.join(path.dirname(pageFile), "ksmd.wasm"));
    const mod = new WebAssembly.Module(bytes);
    const out = WebAssembly.Module.exports(mod).map((e) => e.name);
    // `memory` is the linker's. `memcmp` and `memchr` are std's freestanding stand-ins for C's
    // (`std/freestanding.kspl`): written with C's names so libc's declarations find them, they go out too.
    const stray = out.filter((n) => !n.startsWith("ksmd_web_") && n !== "memory" && n !== "memcmp" &&
      n !== "memchr");
    check(stray.length === 0, "only the page's actions are exported", stray.join(" "));
    const into = WebAssembly.Module.imports(mod).map((e) => e.name);
    check(into.length === 1 && into[0] === "ksmd_js_gave_up", "only the stop call is imported",
      into.join(" "));
    check(await until("document.documentElement.dataset.files === 'none'") &&
      await js("Array.from(document.querySelectorAll('.files [data-cmd]')).filter((b) => !b.hidden)" +
        ".map((b) => b.dataset.cmd).join() === 'page-setup,print,copy-markdown'"),
    "a page opened from a file offers Page setup, Print and Copy as Markdown alone in File; a host gives it a source");
    const names = await js("[document.querySelector('.menubar .doc-name').textContent, document.title, " +
      "getComputedStyle(document.documentElement).getPropertyValue('--print-name').trim()].join('|')");
    check(names === 'Untitled|Untitled - ksmd|"Untitled"',
      "a document with no file is Untitled in the menu bar, the window's title and the printed header", names);
  },

  async typing() {
    await load(`${H}Hello\n`);
    await select(0, 0, 5);
    await press("!");
    await saves("one key inserts one character", `${H}Hello!\n`);
    check(await js("document.querySelector('#doc p').textContent") === "Hello!",
      "and the page shows it once");
    await type(" and #1 *x*");
    await saves("typed '#' and '*' stay text", `${H}Hello! and #1 \\*x\\*\n`);
    await select(0, 0, 0, 5);
    await type("Bye");
    await saves("typing over a selection replaces it", `${H}Bye! and #1 \\*x\\*\n`);
    await js("window.changes = 0; ksmd.onchange = () => { window.changes += 1; }");
    await press("?");
    await clickBelow();
    check(await js("window.changes") === 1, "the host learns of a change, and not of a caret move");
    await js("ksmd.onchange = null");
  },

  async composition() {
    await load(`${H}Kanso\n`);
    await select(0, 0, 5);
    await js("window.composed = document.querySelector('#doc p')");
    await page("Input.imeSetComposition", { text: "か", selectionStart: 1, selectionEnd: 1 });
    await page("Input.imeSetComposition", { text: "かん", selectionStart: 2, selectionEnd: 2 });
    check(await js("window.composed === document.querySelector('#doc p') && " +
      "window.composed.isConnected"), "the element being composed in is not rebuilt");
    await page("Input.insertText", { text: "かんそ" });
    await saves("the committed text is inserted once", `${H}Kansoかんそ\n`);
    check(await js("document.querySelector('#doc p').textContent") === "Kansoかんそ",
      "and the page shows it once");
    await press("!");
    await saves("typing after it goes on at the caret", `${H}Kansoかんそ!\n`);
    await press("z", CTRL);
    await press("z", CTRL);
    await saves("undo takes the composition back as one step", `${H}Kanso\n`);
    await load(`${H}`);
    await clickBelow();
    await page("Input.imeSetComposition", { text: "日本", selectionStart: 2, selectionEnd: 2 });
    await page("Input.insertText", { text: "日本語" });
    await saves("a composition in an empty document makes a paragraph", `${H}日本語\n`);
  },

  async selection() {
    await load(`${H}Hello world\n`);
    await select(0, 0, 6, 11);
    await type("there");
    await saves("a selection is replaced by what is typed", `${H}Hello there\n`);
    await select(0, 0, 0, 6);
    await press("Backspace");
    await saves("Backspace removes a selection", `${H}there\n`);
    await select(0, 0, 5);
    await js(`(() => {
      const data = new DataTransfer();
      data.setData("text/plain", " one\\r\\ntwo");
      data.setData("text/html", "<b>one</b>");
      document.getElementById("doc").dispatchEvent(new ClipboardEvent("paste",
        { clipboardData: data, bubbles: true, cancelable: true }));
    })()`);
    await saves("pasted plain text stays text; a line break starts a paragraph",
      `${H}there one\n\ntwo\n`);
    check((await js("document.getElementById('status').textContent")).startsWith(
      "Pasted as plain text"), "a paste that held formatting says it was not kept");
  },

  async undo() {
    await load(`${H}Start\n`);
    await select(0, 0, 5);
    await type(" more words");
    await press("z", CTRL);
    await saves("one undo takes back the last word", `${H}Start more\n`);
    await press("z", CTRL);
    await saves("the next takes back the word before it", `${H}Start\n`);
    await press("y", CTRL);
    await press("y", CTRL);
    await saves("redo gives both back", `${H}Start more words\n`);
    await menu("undo");
    await saves("the Edit menu.s Undo does the same", `${H}Start more\n`);
    await menu("redo");
    await saves("and its Redo", `${H}Start more words\n`);
  },

  async blocks() {
    await load(`${H}One two\n`);
    await select(0, 0, 3);
    await press("Enter");
    await saves("Enter splits a paragraph; the space starting a line is not saved", `${H}One\n\ntwo\n`);
    await press("Backspace");
    await saves("Backspace at a block's start joins it to the one before", `${H}One two\n`);
    await select(0, 0, 7);
    await press("Enter");
    await type("Three");
    await saves("Enter at the end, then typing, adds a paragraph", `${H}One two\n\nThree\n`);
    await select(1, 0, 5);
    await press("Enter", SHIFT);
    await type("Four");
    await saves("Shift+Enter breaks the line inside the paragraph", `${H}One two\n\nThree\\\nFour\n`);
    await select(0, 0, 0, 7);
    await press("Delete");
    await type("Zero");
    await saves("a block emptied and typed into again keeps its place",
      `${H}Zero\n\nThree\\\nFour\n`);
  },

  async formatting() {
    await load(`${H}one two three\n`);
    await select(0, 0, 4, 7);
    await press("b", CTRL);
    await saves("Ctrl+B makes strong emphasis", `${H}one **two** three\n`);
    await press("i", CTRL);
    await saves("Ctrl+I adds emphasis inside it", `${H}one ***two*** three\n`);
    await press("b", CTRL);
    await press("i", CTRL);
    await saves("pressed again, each comes off", `${H}one two three\n`);
    await select(0, 0, 8, 13);
    await menu("code");
    await saves("the Code button makes inline code", `${H}one two \`three\`\n`);
    await select(0, 0, 0, 3);
    browser.answerPrompts("https://kanso.example/one");
    await press("k", CTRL);
    await saves("Ctrl+K makes a link to the address given", `${H}[one](https://kanso.example/one) two \`three\`\n`);
    browser.answerPrompts(null);
    await select(0, 0, 0);
    await press("2", CTRL | ALT);
    await saves("Ctrl+Alt+2 makes a heading", `${H}## [one](https://kanso.example/one) two \`three\`\n`);
    // AltGr, which Windows reports as Ctrl+Alt, types a character: `}` from AltGr+0 on a German
    // keyboard, `#` from AltGr+3 on a French one. Chrome on Windows types them, Chrome on Linux does
    // not, so the block's kind is checked with or without them, and the source is loaded again.
    for (const [key, code] of [["}", "Digit0"], ["#", "Digit3"]]) {
      const altGr = { key, code, windowsVirtualKeyCode: 48 + Number(code[5]), modifiers: CTRL | ALT };
      await page("Input.dispatchKeyEvent", { ...altGr, type: "keyDown", text: key, unmodifiedText: key });
      await page("Input.dispatchKeyEvent", { ...altGr, type: "keyUp" });
    }
    {
      await settle();
      const heading = `${H}## [one](https://kanso.example/one) two \`three\`\n`;
      const typed = `${H}## }#[one](https://kanso.example/one) two \`three\`\n`;
      const got = await source();
      check(got === heading || got === typed,
        "AltGr's characters through Ctrl+Alt change no block's kind", JSON.stringify(got));
      await load(heading);
      await select(0, 0, 0);
    }
    await js("(() => { const k = document.querySelector('.quick [data-quick=\"kind-list\"]'); k.value = 'p'; k.dispatchEvent(new Event('change')); })()");
    await saves("the quick access bar's Kind of block, Paragraph makes it a paragraph again", `${H}[one](https://kanso.example/one) two \`three\`\n`);
    await js("(() => { const k = document.querySelector('.quick [data-quick=\"kind-list\"]'); k.value = 'c'; k.dispatchEvent(new Event('change')); })()");
    await saves("and code, which keeps the text and drops the marks", `${H}\`\`\`\none two three\n\`\`\`\n`);
    await load(`${H}a\n\nb\n`);
    await select(0, 0, 0);
    await menu("bullets");
    await saves("Format, Bulleted list makes a list item", `${H}- a\n\nb\n`);
    await select(1, 0, 0);
    await menu("bullets");
    await saves("a list item made next to the list joins it", `${H}- a\n- b\n`);
    await press("Tab");
    await saves("Tab nests an item", `${H}- a\n  - b\n`);
    await menu("numbers");
    await press("Tab", SHIFT);
    await saves("the numbered list and Shift+Tab", `${H}- a\n\n1. b\n`);
    await select(1, 0, 1);
    await press("Enter");
    await type("c");
    await saves("Enter at an item's end makes the next item", `${H}- a\n\n1. b\n1. c\n`);
  },

  // A Mac has no AltGr, but Firefox there can report Option as AltGraph. Cmd+Option+2 must still
  // make a heading, and Ctrl+Option+= still zoom. The browser here is told it runs on a Mac, and
  // each press is a synthetic event that says AltGraph, since a real key event cannot.
  async macKeys() {
    const ua = await js("navigator.userAgent");
    const own = await js("navigator.platform");
    const reload = async () => {
      await page("Page.reload", {});
      await until("document.documentElement.dataset.ready === '1'");
    };
    const fire = (key, code, mods) => js(`(() => {
      const e = new KeyboardEvent("keydown", { key: "${key}", code: "${code}", bubbles: true,
        cancelable: true, modifierAltGraph: true, ${mods} });
      (document.activeElement || document.body).dispatchEvent(e);
      return e.getModifierState("AltGraph");
    })()`);
    await page("Emulation.setUserAgentOverride", { userAgent: ua, platform: "MacIntel" });
    try {
      await reload();
      check(await js("navigator.platform") === "MacIntel", "the page is told it runs on a Mac",
        await js("navigator.platform"));
      await load(`${H}one\n`);
      await select(0, 0, 0);
      const said = await fire("2", "Digit2", "metaKey: true, altKey: true");
      check(said === true, "the synthetic press says AltGraph", String(said));
      await saves("on a Mac, Cmd+Option+2 reported as AltGraph makes a heading", `${H}## one\n`);
      const level = () => js("document.querySelector('.status-zoom .zoom-level').textContent");
      const before = await level();
      await fire("=", "Equal", "ctrlKey: true, altKey: true");
      await settle();
      const after = await level();
      check(after !== before, "on a Mac, Ctrl+Option+= reported as AltGraph zooms in", `${before} -> ${after}`);
      await fire("-", "Minus", "ctrlKey: true, altKey: true");
      await settle();
    } finally {
      await page("Emulation.setUserAgentOverride", { userAgent: ua, platform: own });
      await reload();
    }
  },

  async tables() {
    const table = `:::table name="t"\n| "a" |\n| 1 |\n:::\n`;
    await load(`${H}${table}`);
    await clickBelow();
    await type("After");
    await saves("a press below the last table, then typing, adds prose at the end",
      `${H}${table}\nAfter\n`);
    await click('#doc td[data-r="0"][data-c="0"]');
    await press("ArrowUp");
    await press("ArrowUp");
    await type("Before");
    await saves("leaving the table upward puts the caret before it", `${H}Before\n\n${table}\nAfter\n`);
    await load(H);
    await clickBelow();
    await menu("table");
    await type("Item");
    await press("Tab");
    await type("Count");
    await press("Tab");
    await type("Total");
    await press("Enter");
    await saves("a new table, its names typed in", `${H}:::table name="table1"\n| "Item" | "Count" | ` +
      `"Total" |\n| | | |\n| | | |\n:::\n`);
    await click('#doc td[data-r="0"][data-c="0"]');
    await type("2");
    await press("Tab");
    await type("3");
    await press("Tab");
    await type("=A1*B1");
    await press("Enter");
    check(await js("document.querySelector('#doc td[data-r=\"0\"][data-c=\"2\"]').textContent") === "6",
      "a formula shows its calculated value");
    check(await js(`(() => {
      const td = document.querySelector('#doc td[data-r="0"][data-c="2"]');
      const r = td.getBoundingClientRect();
      return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === td;
    })()`), "and nothing on the page covers it");
    await click('#doc td[data-r="0"][data-c="0"]');
    await type("5");
    await press("Enter");
    check(await js("document.querySelector('#doc td[data-r=\"0\"][data-c=\"2\"]').textContent") === "15",
      "editing a value calculates the formula again");
    await openCell('#doc td[data-r="0"][data-c="2"]');
    check(await js("document.activeElement.value") === "=A1*B1", "a formula cell edits its formula");
    await press("Escape");
    await type("=A1+B1");
    await press("Enter");
    check(await js("document.querySelector('#doc td[data-r=\"0\"][data-c=\"2\"]').textContent") === "8",
      "an edited formula shows its new value");
    await menu("undo");
    check(await js("document.querySelector('#doc td[data-r=\"0\"][data-c=\"2\"]').textContent") === "15",
      "and undo gives the old formula's value back");
    await click('#doc td[data-r="0"][data-c="0"]');
    await menu("row-above");
    await saves("a row inserted above moves the formula's references with it",
      `${H}:::table name="table1"\n| "Item" | "Count" | "Total" |\n| | | |\n| 5 | 3 | =A2*B2 |\n| | | |\n:::\n`);
    await menu("undo");
    await saves("undo takes the row back out", `${H}:::table name="table1"\n| "Item" | "Count" | ` +
      `"Total" |\n| 5 | 3 | =A1*B1 |\n| | | |\n:::\n`);
    await click('#doc td[data-r="0"][data-c="1"]');
    await menu("column-remove");
    await saves("removing a column turns its references into #REF!",
      `${H}:::table name="table1"\n| "Item" | "Total" |\n| 5 | =A1*#REF! |\n| | |\n:::\n`);
    check(await js("document.querySelector('#doc td[data-r=\"0\"][data-c=\"1\"]').textContent") ===
      "#REF!", "and the cell shows the error");
    await menu("undo");
    check(await js("document.querySelector('#doc td[data-r=\"0\"][data-c=\"2\"]').textContent") === "15",
      "undo brings the column and the value back");
    await click('#doc td[data-r="0"][data-c="2"]');
    await menu("column-right");
    await click('#doc td[data-r="1"][data-c="0"]');
    await menu("row-remove");
    await saves("a column added after the last, and the last row removed",
      `${H}:::table name="table1"\n| "Item" | "Count" | "Total" | "" |\n| 5 | 3 | =A1*B1 | |\n:::\n`);
    // The removed row held the chosen cell. The keys still go to the table, on the row above.
    check(await focusOf(js) === "0:0", "the row above the removed last row takes the choice",
      await focusOf(js));
    await press("z", CTRL);
    await saves("so Ctrl+Z right after brings the last row back",
      `${H}:::table name="table1"\n| "Item" | "Count" | "Total" | "" |\n| 5 | 3 | =A1*B1 | |\n| | | | |\n:::\n`);
    await click('#doc td[data-r="1"][data-c="3"]');
    await menu("column-remove");
    check(await focusOf(js) === "1:2", "the column left of the removed last column takes the choice",
      await focusOf(js));
    await press("z", CTRL);
    await click('#doc td[data-r="1"][data-c="0"]');
    await menu("row-remove");
    await click('#doc td[data-r="0"][data-c="0"]');
    await menu("row-remove");
    check(await focusOf(js) === "-1:0", "a table left with no data row keeps the choice on its names",
      await focusOf(js));
    await press("z", CTRL);
    await saves("and Ctrl+Z brings its last data row back",
      `${H}:::table name="table1"\n| "Item" | "Count" | "Total" | "" |\n| 5 | 3 | =A1*B1 | |\n:::\n`);
    await click('#doc td[data-r="0"][data-c="0"]');
    await menu("table-remove");
    await saves("removing the table", "%ksmd 2\n");
    await menu("undo");
    await saves("and undoing that", `${H}:::table name="table1"\n| "Item" | "Count" | "Total" | "" |` +
      `\n| 5 | 3 | =A1*B1 | |\n:::\n`);
    // A row a filter or a closed group hides takes no choice: the row in sight below takes it, or
    // else the row above.
    const hiding = (attrs, rows) => `${H}:::table name="h"${attrs}\n| "k" | "v" |\n${rows}:::\n`;
    for (const [kind, attrs, rows, row, want] of [
      ["a filter hides the row below", ' filter="is:x,"', '| "x" | 1 |\n| "y" | 2 |\n| "x" | 3 |\n', 0, "1:1"],
      ["a closed group hides the row below", ' groups="rows 2 closed"', '| "x" | 1 |\n| "y" | 2 |\n| "x" | 3 |\n', 0, "1:1"],
      ["a filter hides the last row", ' filter="is:x,"', '| "x" | 1 |\n| "x" | 2 |\n| "y" | 3 |\n', 1, "0:1"],
    ]) {
      await load(hiding(attrs, rows));
      await click(`#doc td[data-r="${row}"][data-c="1"]`);
      await menu("row-remove");
      check(await focusOf(js) === want, `where ${kind}, Remove row chooses a row in sight`,
        await focusOf(js));
      await press("z", CTRL);
      await saves("so Ctrl+Z right after brings the row back", hiding(attrs, rows));
    }
    // A row or column command acts on every line the range spans, as in Excel.
    const lines = `${H}:::table name="t"\n| "a" | "b" |\n| 1 | =sum(A1:A4) |\n| 2 | |\n| 3 | |\n| 4 | |\n:::\n`;
    await load(lines);
    await click('#doc td[data-r="1"][data-c="0"]');
    await click('#doc td[data-r="2"][data-c="0"]', SHIFT);
    await menu("row-remove");
    await saves("Remove row with two rows chosen removes both",
      `${H}:::table name="t"\n| "a" | "b" |\n| 1 | =sum(A1:A2) |\n| 4 | |\n:::\n`);
    await menu("undo");
    await saves("in one step of undo", lines);
    await click('#doc td[data-r="1"][data-c="1"]');
    await click('#doc td[data-r="2"][data-c="1"]', SHIFT);
    await menu("row-above");
    await saves("Insert row above with two rows chosen inserts two",
      lines.replace("| 2 | |", "| | |\n| | |\n| 2 | |").replace("A1:A4", "A1:A6"));
    await load(lines);
    await click('#doc td[data-r="0"][data-c="0"]');
    await click('#doc td[data-r="0"][data-c="1"]', SHIFT);
    await menu("column-right");
    await saves("Insert column right with two columns chosen inserts two after them",
      lines.replace('| "b" |', '| "b" | "" | "" |').replace(/\| \|\n/g, "| | | |\n").replace("=sum(A1:A4) |", "=sum(A1:A4) | | |"));
    // A press between two blocks, from a chosen cell far down, puts the caret there in place.
    const words = Array.from({ length: 60 }, (_, k) => `Line ${k}.`).join("\n\n");
    await load(`${H}${words}\n\n${table}`);
    await click('#doc td[data-r="0"][data-c="0"]');
    const at = JSON.parse(await js(`(() => {
      const p = document.querySelectorAll('#doc p');
      const a = p[57].getBoundingClientRect();
      const b = p[58].getBoundingClientRect();
      return JSON.stringify([a.left + 20, (a.bottom + b.top) / 2, window.scrollY]);
    })()`));
    for (const type of ["mousePressed", "mouseReleased"]) {
      await page("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], button: "left", clickCount: 1 });
    }
    const scrolled = await js("window.scrollY");
    check(Math.abs(scrolled - at[2]) < 2 && JSON.stringify((await js("ksmd.selection()")).a) ===
      JSON.stringify([1, 58, 0, 0]), "a press between two blocks from a chosen cell keeps the page where it was",
    `${at[2]} -> ${scrolled}`);
  },

  // While a person works in a table, the page draws no caret in the text. No empty line then opens
  // above the table, so the table stays where it is after each action, and the keys act on it.
  async tableCaret() {
    const rows = `| "a" | "b" |\n| 1 | =A1*2 |\n| 2 | |\n| 3 | |\n:::\n\nAfter.\n`;
    const top = () => js("document.querySelector('#doc .table table').getBoundingClientRect().top");
    const cell = (r, c) => cellText(js, r, c);
    const focus = () => focusOf(js);
    // No empty line stands, and the table has not moved.
    const stays = async (what, at) => {
      await settle();
      const now = await top();
      check(await js("!document.querySelector('#doc .gap')") && now === at, what, `${at} -> ${now}`);
    };
    await load(`${H}:::table name="t"\n${rows}`);
    await click('#doc td[data-r="0"][data-c="1"]');
    const at = await top();
    await press("ArrowDown", SHIFT);
    await press("ArrowDown", SHIFT);
    await stays("Shift and an arrow key choose a range, and the table stays where it is", at);
    await press("d", CTRL);
    await stays("a fill down opens no empty line above the table", at);
    check(await cell(2, 1) === "6" && await focus() === "0:1", "and the keys still go to the chosen cell",
      await focus());
    await press("z", CTRL);
    await stays("Ctrl+Z on the chosen cell undoes the fill, and the table stays", at);
    check(await cell(2, 1) === "" && await focus() === "0:1", "and the cell stays chosen", await focus());
    await press("Delete");
    await stays("Delete on a range clears it, and the table stays", at);
    check(await cell(0, 1) === "" && await focus() === "0:1", "and the cell stays chosen", await focus());
    await menu("undo");
    await stays("an undo from the menu leaves the table where it is", at);
    check(await cell(0, 1) === "2" && await focus() === "0:1", "and gives the keys back to the chosen cell",
      await focus());
    await click("#doc tbody tr:nth-child(2) th.row-number");
    await stays("a press on a row number chooses the row, and the table stays", at);
    check(await focus() === "1:0", "and the keys go to its first cell", await focus());
    await press("ArrowDown");
    check(await focus() === "2:0", "an arrow key on the chosen cell chooses the next one, as in a spreadsheet",
      await focus());
    await press("ArrowUp");
    await press("Enter");
    check(await focus() === "2:0", "and so does Enter, downward", await focus());
    await press("F2");
    check(await focus() === "Cell A3", "F2 opens the chosen cell", await focus());
    await press("Escape");
    check(await focus() === "2:0", "Esc in an open cell leaves it chosen", await focus());
    await press("7");
    await press("Tab");
    check(await cell(2, 0) === "7", "typing on the chosen cell opens it with that character");
    await stays("and the table stays where it is", at);
    await click('#doc td[data-r="0"][data-c="0"]');
    await type("9");
    await press("Enter");
    await menu("undo");
    await stays("an undo of a cell's edit leaves the table where it is", at);
    check(await cell(0, 0) === "1" && await focus() === "1:0", "and the cell the edit went on to stays chosen",
      await focus());
    await press("Escape");
    check(await focus() === "doc" && await js("!document.querySelector('#doc .chosen')"),
      "Esc on a chosen cell leaves the table for the text", await focus());
    check(await js("!!document.querySelector('#doc .gap') && getSelection().focusNode.closest('.gap') !== null"),
      "and the caret comes back where it stood, on the empty line above the table");
    await click('#doc td[data-r="0"][data-c="0"]');
    await click("#doc p");
    await press("End");
    check(await focus() === "doc" && await js("getSelection().focusNode.parentElement.matches('#doc p')"),
      "a press in the text below takes the caret there", await focus());
    await type("!");
    await saves("and typing goes into the text",
      `${H}:::table name="t"\n${rows.replace("After.", "After.!").replace("| 3 |", "| 7 |")}`);
  },

  // Formulas that choose and total by a condition, typed into cells as a person types them.
  async formulas() {
    await load(`${H}:::table name="t"\n| "item" | "n" | "x" |\n| "Pens" | 2 | |\n| "Ink" | 0 | |\n` +
      `| "pens" | 3 | |\n:::\n`);
    const shown = (r, c) => cellText(js, r, c);
    const enter = async (r, c, text) => {
      await click(`#doc td[data-r="${r}"][data-c="${c}"]`);
      await type(text);
      await press("Enter");
    };
    await enter(0, 2, '=if(B1 = 0, "none", 6 / B1)');
    check(await shown(0, 2) === "3", "if takes the branch its condition chooses", await shown(0, 2));
    await enter(1, 2, '=if(B2 = 0, "none", 6 / B2)');
    check(await shown(1, 2) === "none", "and shows its text, not #DIV/0!, when B2 is 0", await shown(1, 2));
    await enter(2, 2, '=sum_if(B1:B3, A1:A3 = "Pens")');
    check(await shown(2, 2) === "5", "sum_if adds the rows whose item is Pens, in any case", await shown(2, 2));
    await enter(1, 1, "4");
    check(await shown(1, 2) === "1.5" && await shown(2, 2) === "5",
      "a changed count takes the other branch, and the total keeps to its rows");
    await enter(1, 2, "=B2 > 3 and A2 <> \"Pens\"");
    check(await shown(1, 2) === "true", "a condition shows true or false", await shown(1, 2));
    await saves("the formulas save as they were typed", `${H}:::table name="t"\n| "item" | "n" | "x" |\n` +
      `| "Pens" | 2 | =if(B1 = 0, "none", 6 / B1) |\n| "Ink" | 4 | =B2 > 3 and A2 <> "Pens" |\n` +
      `| "pens" | 3 | =sum_if(B1:B3, A1:A3 = "Pens") |\n:::\n`);

    // today() is the date the page opened the document. A stand-in clock gives the page its date.
    const clock = (y, m, d) => js(`(() => {
      const Real = window.RealDate || Date;
      window.RealDate = Real;
      const at = () => new Real(${y}, ${m - 1}, ${d}, 12);
      window.Date = class extends Real {
        constructor(...a) { if (a.length) super(...a); else super(at().getTime()); }
        static now() { return at().getTime(); }
      };
    })()`);
    const due = `${H}:::table name="t"\n| "due" | "state" |\n| 2031-02-01 | =if(A1 < today(), "late", "") |` +
      `\n| | =today() |\n:::\n`;
    try {
      await clock(2031, 2, 3);
      await load(due);
      check(await shown(1, 1) === "2031-02-03", "today() shows the date the page opened the document",
        await shown(1, 1));
      check(await shown(0, 1) === "late", "and compares with a date in a cell");
      await clock(2031, 2, 4);
      await enter(1, 0, "x");
      check(await shown(1, 1) === "2031-02-03", "it stays the same while the document is open, after an edit",
        await shown(1, 1));
      await load(due);
      check(await shown(1, 1) === "2031-02-04", "and moves at the next opening", await shown(1, 1));
    } finally {
      await js("if (window.RealDate) window.Date = window.RealDate");
    }
  },

  // A column's number format: what the cells show, the cell's own number when it opens, undo,
  // the source, and a copy that keeps every digit.
  async numberFormats() {
    const table = `${H}:::table name="t"\n| "a" | "b" |\n| 1234.5 | =A1/10000 |\n| "x" | |\n:::\n`;
    const td = (r, c) => cellText(js, r, c);
    await load(table);
    // A column chosen by its letter takes the format as its own, which new rows follow too.
    await click('#doc th.letter:nth-child(2)');
    await menu("format-grouped");
    await saves("Thousands on a column chosen by its letter gives the column a format in the source",
      `${H}:::table name="t" formats="grouped:0,"\n| "a" | "b" |\n| 1234.5 | =A1/10000 |\n| "x" | |\n:::\n`);
    check(await td(0, 0) === "1,235" && await td(1, 0) === "x",
      "the number shows with a separator and no places, as a count does; text shows as it is");
    await click('#doc td[data-r="0"][data-c="1"]');
    await menu("format-percent");
    check(await td(0, 1) === "12%" && await td(1, 1) === "", "a formula's result shows as a percent; an empty cell stays empty");
    check((await js("ksmd.source()")).includes('| =A1/10000 {format="percent:0"} |'),
      "a format on a chosen cell is that cell's own, written in its braces", await js("ksmd.source()"));
    const tick = (cmd) => js(`document.querySelector('.menu.context [data-cmd="${cmd}"]').getAttribute('aria-checked')`);
    check(await tick("format-percent") === "true" && await tick("format-none") === "false",
      "the right-click menu ticks the chosen cell's own format, Percent");
    await click('#doc td[data-r="0"][data-c="0"]');
    check(await tick("format-grouped") === "true" && await tick("format-percent") === "false",
      "and at a cell with none of its own, its column's: Thousands");
    await click('#doc td[data-r="0"][data-c="1"]');
    await menu("format-more");
    check(await td(0, 1) === "12.3%", "More decimal places shows one more");
    browser.answerPrompts("jpy");
    await menu("format-currency");
    browser.answerPrompts(null);
    check(await td(0, 1) === "¥0", "a currency typed in lower case is taken, with the places its money has");
    await menu("undo");
    check(await td(0, 1) === "12.3%", "each change is one step of undo");
    await openCell('#doc td[data-r="0"][data-c="0"]');
    check(await js("document.querySelector('#doc .cell-input').value") === "1234.5",
      "an open cell edits the number it holds, not the shown text");
    await press("Escape");
    const copied = await js(`(() => {
      const data = new DataTransfer();
      document.dispatchEvent(new ClipboardEvent("copy", { clipboardData: data, bubbles: true, cancelable: true }));
      return data.getData("text/plain");
    })()`);
    check(copied === "1234.5\r\n", "a copy takes the number as calculated, so no digit is lost", JSON.stringify(copied));
    await click('#doc th.letter:nth-child(2)');
    await menu("format-none");
    await click('#doc td[data-r="0"][data-c="1"]');
    await menu("look-clear");
    await saves("General on the column, and Clear format on the cell, leave the formats out of the source", table);
  },

  // An edit sends every table, since a value can reach them all; a table whose cells alone show
  // otherwise keeps its element, and only those cells are drawn again (`cellsInPlace` in
  // `tables.mjs`). Each table is marked, and an edit counts the marks that stay.
  async tablesDrawnAgain() {
    await load(`${H}:::table name="a"\n| "n" |\n| 1 |\n:::\n\n:::table name="b"\n| "m" |\n` +
      `| =sum(a.$A) |\n:::\n\n:::table name="c"\n| "k" |\n| 5 |\n:::\n`);
    const at = (t) => `#doc .table[data-name="${t}"] td[data-r="0"][data-c="0"]`;
    const mark = () => js("document.querySelectorAll('#doc .b.table').forEach((t) => { t.marked = true; })");
    const kept = () => js("Array.from(document.querySelectorAll('#doc .b.table')).map((t) => (t.marked ? 1 : 0)).join('')");
    await mark();
    await click(at("c"));
    await menu("format-percent");
    check(await kept() === "111" && await js(`document.querySelector('${at("c")}').textContent`) === "500%",
      "a number format shows in its cell, and no table is drawn again", await kept());
    await mark();
    await click(at("a"));
    await type("2");
    await press("Enter");
    check(await kept() === "111" && await js(`document.querySelector('${at("b")}').textContent`) === "2",
      "a value shows in its cell and in the cell whose formula reads it, in tables kept", await kept());
  },

  async examples() {
    const overview = `${H}# Office supplies\n\n:::table name="budget"\n| "Item" | "Total" |\n` +
      `| "Pens" | 30 |\n| "Sum" | =sum(B1:B1) |\n:::\n\n:::include path="notes.ksmd"\n:::\n\n` +
      `:::image src="cat.png" alt="A cat" caption="Our cat"\n:::\n`;
    await load(overview);
    check(await js("document.querySelector('#doc .include').textContent").then((t) =>
      t.includes("notes.ksmd")), "an include shows as a marked place naming its path");
    check(await js("document.querySelector('#doc figure').textContent").then((t) =>
      t.includes("cat.png") && t.includes("Our cat")), "an image shows its path and caption");
    check(await js("document.querySelector('#doc td[data-r=\"1\"][data-c=\"1\"]').textContent") === "30",
      "a table shows calculated values");
    await saves("opening and saving changes nothing", overview);
    const refused = await js(`ksmd.load("%ksmd 3\\n")`);
    check(!refused.ok && refused.line === 1, "a source the reader refuses is not opened, and its " +
      "place is named");
    await saves("and the open document stays", overview);

    // The examples of the first contract, as they stand in `ksmd/examples/`.
    const example = (name) => fs.readFileSync(new URL(`../../examples/${name}`, import.meta.url), "utf8");
    const cell = (r, c) => cellText(js, r, c);
    for (const name of ["overview.ksmd", "notes.ksmd", "literals.ksmd"]) {
      await load(example(name));
      await saves(`the example ${name} opens and saves unchanged`, example(name));
    }
    await load(example("overview.ksmd"));
    check([await cell(0, 3), await cell(1, 3), await cell(2, 3)].join() === "30,10,40",
      "the overview's budget shows D1 30, D2 10 and D3 40");
    await load(example("literals.ksmd"));
    check([await cell(0, 1), await cell(2, 1), await cell(3, 1)].join("|") === "left|right|0012|=1+2",
      "a pipe in quoted text stays in its cell, and 0012 and =1+2 stay text");
    check(await js("document.querySelector('#doc pre').textContent.startsWith(':::include')"),
      "the fenced clause stays code");
  },

  // What a check written by hand would miss, found by axe-core (`axe.mjs`): first that it finds a
  // planted fault, then that it finds none in each state a person meets most.
  async axe() {
    await planted(js);
    await load(`${H}# Trip\n\nSee [site](https://kanso.example/x).\n\n- one\n- two\n\n## Budget\n\n` +
      ':::table name="t"\n| "a" | "b" |\n| "x" | 1 |\n| "y" | =B1*2 |\n:::\n\n' +
      ':::chart table="t" kind="bar" labels="a" values="b"\n:::\n\n' +
      ':::diagram size="600,300"\nbox id="s1" at="20,20" size="100,60"\n' +
      'box id="s2" at="300,20" size="100,60"\narrow from="s1" to="s2"\n:::\n');
    // **Each state is checked once**, each with markup or colours of its own: a run takes about
    // half a second. The scheme is set both ways, since a browser can take the dark one from the OS.
    const scheme = (value) => page("Emulation.setEmulatedMedia",
      { features: [{ name: "prefers-color-scheme", value }] });
    await scheme("light");
    await accessible(js, "a document with a table, a chart and a diagram, in the light scheme");
    await scheme("dark");
    await accessible(js, "the same document in the dark scheme");
    await scheme("");
    await click(".top-menu:has([data-cmd=print]) > .menu-name");
    check(await until("!!document.querySelector('.top-menu:has([data-cmd=print]) .menu:not([hidden])')"),
      "the File menu opens");
    await accessible(js, "the File menu open");
    await press("Escape");
    await click("#doc td[data-r='0'][data-c='1']");
    await menu("insert-function");
    check(await until("document.querySelector('.fx-dialog').open"), "the dialog of functions opens");
    await accessible(js, "the dialog of functions open");
    await press("Escape");
    await menu("page-setup");
    check(await until("!!document.querySelector('.settings-panel:not([hidden])')"), "Page setup opens");
    await accessible(js, "Page setup open");
    // An Esc that cancels a conversion reaches the page with `keyCode` 229.
    await js("document.querySelector('.settings-header').dispatchEvent(new KeyboardEvent('keydown', " +
      "{ key: 'Escape', keyCode: 229, bubbles: true, cancelable: true }))");
    check(await js("!!document.querySelector('.settings-panel:not([hidden])')"),
      "an Esc that cancels a conversion leaves Page setup open");
    await press("Escape");
  },

  // A link opens in a tab of its own, and never takes the editor's tab away from the document.
  async links() {
    await load(`${H}See [site](https://kanso.example/x) and [part](#heart=1).\n`);
    await js("window.opened = []; window.open = (...a) => { window.opened.push(a.join(' ')); return null; }");
    const opened = () => js("window.opened.join(' | ')");
    const here = await js("location.href");
    const link = (text) => `#doc a[href${text === "site" ? '^="https"' : '^="#"'}]`;
    await click(link("site"));
    check(await opened() === "", "a plain press on a link while editing only places the caret");
    // **Wait for the page to settle before the next press.** The caret placed in the text takes
    // the gap away on the next `selectionchange` (`ksmd/port/web/input.js`), and the text moves. Measured
    // before that, the Ctrl+press landed where the link had stood, on a slow Windows runner. Two
    // frames were not always enough there, so it waits for the gap itself to go.
    await until("!document.querySelector('#doc .gap')");
    await frames();
    // **Each event of the press is written down**, with what it met and whether Ctrl was down. A
    // failure on GitHub's Windows runner said only that nothing opened, twice, after two guesses
    // at its cause.
    await js(`window.seen = []; for (const t of ["mousedown", "mouseup", "click"]) {
      document.addEventListener(t, (e) => window.seen.push([t, e.target.nodeName, e.ctrlKey,
        !!(e.target.closest && e.target.closest("a[href]")), e.detail, Math.round(e.clientX),
        Math.round(e.clientY)].join(" ")), true); }`);
    const before = await js(`JSON.stringify(document.querySelector('${link("site")}').getBoundingClientRect())`);
    await click(link("site"), CTRL);
    check(await opened() === "https://kanso.example/x _blank noopener,noreferrer",
      "Ctrl+press opens the link in a new tab, with no way back to this page",
      `opened: ${await opened()}; events (type, target, ctrl, in a link, detail, x, y): ` +
      `${await js("window.seen.join(' | ')")}; the link stood at ${before}, now ` +
      `${await js(`JSON.stringify(document.querySelector('${link("site")}').getBoundingClientRect())`)}`);
    await menu("read-only");
    await js("window.opened = []");
    await click(link("site"));
    check(await opened() === "https://kanso.example/x _blank noopener,noreferrer" &&
      await js("location.href") === here, "in Read-only a plain press opens it, and this tab stays",
    await opened());
    await click(link("part"));
    check(await js("location.href") === here && await opened() === "https://kanso.example/x _blank " +
      "noopener,noreferrer", "a link to a place changes neither this tab's address nor any tab",
    await js("location.href"));
    await menu("read-only");
  },

  // Text larger than the editor's memory never corrupts the document: a paste is refused before
  // it goes in, and memory that runs out stops the page cleanly.
  async memory() {
    const start = `${H}Alpha.\n\n:::table name="t"\n| "a" |\n| 1 |\n:::\n`;
    await load(start);
    await select(0, 0, 6);
    const huge = "140 * 1024 * 1024";
    await js(`(() => {
      const data = new DataTransfer();
      data.setData("text/plain", "x".repeat(${huge}));
      document.getElementById("doc").dispatchEvent(new ClipboardEvent("paste",
        { clipboardData: data, bubbles: true, cancelable: true }));
    })()`);
    check((await js("document.getElementById('status').textContent")).startsWith("Nothing was pasted"),
      "a paste larger than a document can hold is refused, and the page says so");
    await select(0, 0, 6);
    await type(" Beta.");
    await saves("and the document goes on taking edits", start.replace("Alpha.", "Alpha. Beta."));
    // A host that hands in more text than the memory holds: the page stops before any action.
    const errors = page.errors.length;
    const said = await js(`JSON.stringify(ksmd.load("x".repeat(${huge})))`);
    check((await js("document.getElementById('status').textContent")).startsWith("The editor stopped") &&
      page.errors.length === errors, "text larger than the memory stops the page, and throws nothing",
    `${said} ${page.errors.slice(errors).join(" | ").slice(0, 300)}`);
    await page("Page.reload", {});
    await until("document.documentElement.dataset.ready === '1'");
  },
};

Object.assign(sections, menus({ browser, page, js, until, press, type, select, click, clickBelow,
  menu, point, rightClick, doubleClickAt, dragTo, load, saves, source, openCell }));
Object.assign(sections, tools({ browser, page, media, js, settle, until, press, type, select, click, menu, load,
  saves, dragTo, rightClick, openCell, drag, doubleClickAt, resize }));
Object.assign(sections, tables({ page, media, js, settle, press, type, select, click, menu, load, saves,
  rightClick, openCell }));
Object.assign(sections, sizes({ page, media, js, settle, until, press, type, click, drag, menu, load, saves, source,
  openCell, doubleClickAt, rightClick, frames, resize }));
Object.assign(sections, documents({ page, media, js, until, press, type, select, click, rightClick, menu, load, saves, source }));
Object.assign(sections, diagrams({ page, js, settle, press, type, click, menu, load, saves, source }));
Object.assign(sections, formulaHelp({ page, js, settle, until, press, type, click, menu, load, saves }));
Object.assign(sections, pasting({ page, js, press, type, click, menu, load, saves }));
Object.assign(sections, keyboard({ js, page, until, press, type, click, clickBelow, menu, load, saves, openCell, rightClick,
  select, settle, doubleClickAt, resize }));
Object.assign(sections, focus({ page, js, settle, press, type, click, menu, load, source, openCell, rightClick,
  doubleClickAt, resize }));
Object.assign(sections, formulaBar({ js, settle, until, press, type, click, menu, load, saves, openCell,
  rightClick }));
Object.assign(sections, hostile({ page, browser, js, settle, load }));
Object.assign(sections, statusBar({ page, media, js, until, press, type, select, click, menu, load, saves,
  rightClick, openCell, drag, resize }));

try {
  const opened = await page("Page.navigate", { url: pathToFileURL(path.resolve(pageFile)).href });
  // A page that never starts fails once, saying what the browser showed, rather than in every
  // section after it.
  if (opened.errorText || !await until("document.documentElement.dataset.ready === '1'")) {
    const seen = await js("JSON.stringify({ url: location.href, state: document.readyState, " +
      "ready: document.documentElement.dataset.ready, scripts: document.scripts.length })")
      .catch((e) => `unreadable: ${e.message}`);
    verdict.part = "start";
    check(false, "the page opened from a file starts",
      [opened.errorText || "no navigation error", seen, ...page.errors.slice(0, 3)].join("; "));
  } else {
    // The page shows ksmd's own icon, a `.ksmd` file's, in its tab and in a window of its own.
    verdict.part = "start";
    // It is read as the browser reads an icon, as an image: the page's policy lets no request read it.
    const icon = await js(`new Promise((done) => { const l = document.querySelector('link[rel="icon"]');
      if (!l) { done("no icon"); return; }
      const img = new Image();
      img.onload = () => done(l.type + " " + img.naturalWidth + "x" + img.naturalHeight);
      img.onerror = () => done("unreadable");
      img.src = l.href; })`);
    check(/^image\/svg\+xml [1-9]\d*x[1-9]\d*$/.test(icon), "the page names ksmd's icon as its own", icon);
    for (const [name, run] of Object.entries(sections)) {
      verdict.part = name;
      try {
        await run();
      } catch (e) {
        check(false, "the section ran to its end", e.message);
      }
    }
  }
  await served(browser, pageFile, path.join(work, "served"), serverExe, builder);
  // The page's policy (`page.html`) is strict enough to hold off a crafted document
  // (`hostile.mjs`), and loose enough for every section's own work, opened from a file or served.
  verdict.part = "policy";
  policyListsItsScripts(pageFile, ["'wasm-unsafe-eval'"]);
  for (const [scheme, how] of [["file", "opened from a file"], ["http", "served"]]) {
    const hit = browser.blocked.filter((b) => b.startsWith(`${scheme} `));
    check(hit.length === 0, `the page ${how} does nothing its Content-Security-Policy refuses`,
      hit.slice(0, 5).join(" | "));
  }
} finally {
  await browser.close();
}
sectionTimes();
console.log(verdict.failed === 0 ? "RESULT: ALL PASS" : `RESULT: SOME FAILED (${verdict.failed})`);
process.exit(verdict.failed === 0 ? 0 : 1);
