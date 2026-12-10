// What the browser checks of ksgui's valve bench and of its fixture share: how a check finds a
// part of the window, and what one tab's checks use. `tools/tests/ksgui_bench.mjs` and
// `tools/tests/ksgui_commands.mjs` both take these.
// **A part is found inside the window's own area** (`#screen`): a menu's item, which stands
// outside it, can share a button's name.
import { driver, verdict } from "../../ksmd/tests/browser/drive.mjs";

export const check = (ok, what, detail = "") => verdict.check(ok, what, detail);

// The part of that name: its control, or the element that carries its label.
export const part = (name) => `document.querySelector('#screen [data-name="${name}"]')`;
export const textOf = (name) => `${part(name)}.textContent`;
// A table's cell by its row's and its column's place, and the control in it.
export const cell = (table, row, column) => `${part(table)}.querySelector('tbody').rows[${row}].cells[${column}]`;
export const inCell = (table, row, column) => `${cell(table, row, column)}.firstElementChild`;
export const NOTICE = "(document.getElementById('notice').hidden ? '' : " +
  "document.getElementById('notice-text').textContent)";
// The two colours the bench gives its screen: a lit pixel and an unlit one, as [r, g, b].
export const LIT = [0x9b, 0xe8, 0xb0];
export const DARK = [0x10, 0x26, 0x1c];
// A log's lines as the page holds them, and whether its newest line is in sight.
export const lines = (name) => `${part(name)}.textContent.split('\\n').slice(0, -1)`;
export const lineCount = (name) => `(${part(name)}.textContent.match(/\\n/g) || []).length`;
export const atEnd = (name) => `(() => { const e = ${part(name)};
  return e.scrollHeight - e.scrollTop - e.clientHeight <= 2; })()`;

// What one tab's checks use: the driver, a real press on an element, and the events the page sent.
export function tab(page) {
  const d = driver(page);
  // A press at the middle of the element an expression gives, by the browser's own mouse events.
  // The right button asks for a menu, and `modifiers` are the keys held meanwhile.
  async function press(expression, button = "left", modifiers = 0) {
    const [x, y] = await d.js(`(() => { const e = ${expression}; e.scrollIntoView({ block: "nearest" });
      const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    for (const type of ["mousePressed", "mouseReleased"]) {
      await page("Input.dispatchMouseEvent", { type, x, y, button, clickCount: 1, modifiers });
    }
    await d.quiet();
  }
  // Keeps each event the page sends, so a check can see what went out.
  const watchEvents = () => d.js(`(() => {
    if (window.eventsSent) return true;
    window.eventsSent = [];
    const plain = window.fetch;
    window.fetch = (target, how) => {
      if (target === "api/event") window.eventsSent.push(JSON.parse(how.body));
      return plain.call(window, target, how);
    };
    return true;
  })()`);
  const shown = (name) => d.until(`${part(name)} !== null && ${NOTICE} === ''`, 20000);
  // Writes a text into the field of that name, in place of what it holds, by real keys.
  async function write(name, text) {
    await press(part(name));
    await d.js("document.activeElement.select()");
    if (text === "") await d.press("Delete");
    else await d.type(text);
    await d.press("Tab");
  }
  return { d, page, press, watchEvents, shown, write };
}
