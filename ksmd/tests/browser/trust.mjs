// The question before a document's own functions run: opening one builds nothing until the person
// allows that exact functions file. Allow, Not now, a reload, a changed file, taking the allow back,
// and a page that asks the server to build anyway. Then the corner that marks a cell computed by
// the document's own code, and what the status bar says of it. The clause shows nothing in the
// document: the status bar's functions item names its file, and its menu offers Allow and Stop
// allowing (`fnSaid`, `fnPress`).
// `trust(t)` takes `served.mjs`'s helpers through `own.mjs`, and returns its sections.
import fs from "fs";
import path from "path";
import { H, check, verdict } from "./drive.mjs";

const MINE = "pub fn tax(price: F64): F64 //< the price with its tax\n    return price * 1.1\n";
// The same file after a colleague changed it in a shared folder.
const CHANGED = "pub fn tax(price: F64): F64 //< the price with its tax\n    return price * 1.2\n";
const SHEET = `${H}:::functions path="mine.kspl"\n:::\n\n:::table name="t"\n| "a" | "b" |\n` +
  "| 100 | =tax(A1) |\n| 7 | =A2 * 2 |\n:::\n";
// Records, before the page's own scripts run, each address the page fetches.
const ASKED = "window.__asked = []; { const f = window.fetch; " +
  "window.fetch = (u, o) => { window.__asked.push(String(u)); return f(u, o); }; }";

// What the status bar's functions item says of each file: its tooltip, without its last line,
// which says what a press does. Empty while the item is hidden.
export const fnSaid = (d) => d.js("(() => { const b = document.querySelector('.status-functions'); " +
  "return b.hidden ? '' : b.title.split('\\n').slice(0, -1).join('\\n'); })()");
// The functions item's own text, as `ƒ mine.kspl ⚠`; empty while it is hidden.
export const fnItem = (d) => d.js("(() => { const b = document.querySelector('.status-functions'); " +
  "return b.hidden ? '' : b.textContent; })()");
// Waits until the functions item's tooltip holds `text`.
export const fnShows = (d, text, ms = 20000) =>
  d.until(`document.querySelector('.status-functions').title.includes(${JSON.stringify(text)})`, ms);
// Presses `kind` (`allow`, `stop` or `remove`) in the functions menu, for `file` or the first file
// that offers it. The menu opens from the status bar first, and the button is waited for.
export async function fnPress(d, kind, file = null) {
  const button = `.functions-menu .functions-${kind}${file === null ? "" : `[data-to="${file}"]`}`;
  await d.until("!document.querySelector('.status-functions').hidden");
  if (!(await d.js("!!document.querySelector('.functions-menu')"))) await d.click(".status-functions");
  await d.until(`!!document.querySelector('${button}')`, 60000);
  await d.click(button);
}

export function trust({ withTab }) {
  const B1 = '#doc td[data-r="0"][data-c="1"]';
  const cell = (d) => d.js(`document.querySelector('${B1}').textContent`);
  const box = fnSaid;
  const bar = (d) => d.js("(() => { const b = document.querySelector('.own-ask'); " +
    "return b.hidden ? '' : b.querySelector('.own-ask-text').textContent; })()");
  const status = (d) => d.js("(() => { const s = document.querySelector('.status-own'); " +
    "return s.hidden ? '' : s.textContent; })()");
  const asked = (d) => d.js("window.__asked.filter((u) => u.startsWith('/api/build')).length");
  // What the server answers a page that asks it directly, with the token, to build the file.
  const direct = (d) => d.js(`fetch("/api/build?path=trust%2Fmine.kspl", { method: "POST",
    headers: { Authorization: "Bearer " + sessionStorage.getItem("ksmd.token") } }).then((r) => r.status)`);
  const inTab = (ctx, fn, script = null) => withTab(ctx, "?doc=trust/sheet.ksmd", fn, script);
  const blocked = (d) => d.until(`document.querySelector('${B1}').textContent === "#BLOCKED!"`);
  const calculated = (d, want) => d.until(`document.querySelector('${B1}').textContent === "${want}"`, 60000);

  return {
    async trust(ctx) {
      if (!ctx.builder) {
        verdict.skip("no builder was given, so the question before own functions run is not checked");
        return;
      }
      fs.mkdirSync(path.join(ctx.root, "trust"), { recursive: true });
      fs.writeFileSync(path.join(ctx.root, "trust/mine.kspl"), MINE);
      fs.writeFileSync(path.join(ctx.root, "trust/sheet.ksmd"), SHEET);

      // **Opening asks, and builds nothing.**
      await inTab(ctx, async (d) => {
        check(await d.until("!document.querySelector('.own-ask').hidden") &&
          (await bar(d)).includes("(trust/mine.kspl). They run only if you allow them."),
        "opening a document with its own functions asks, naming the file", await bar(d));
        check(await blocked(d), "a cell that calls one of them shows #BLOCKED!", await cell(d));
        const tip = await d.js(`document.querySelector('${B1}').title`);
        check(tip.includes("not allowed yet"), "the mark explains itself on the cell's tooltip", tip);
        check(await d.until("document.querySelector('.status-functions').textContent === 'ƒ mine.kspl ⚠'") &&
          (await box(d)) === "Functions from trust/mine.kspl: Waits for an allow. It runs only if you allow it.",
        "the status bar names the file with a warning, and its tooltip says it waits for an allow",
        `${await fnItem(d)} | ${await box(d)}`);
        // **The clause shows nothing in the document, on screen or on paper.**
        const unseen = "(() => { const el = document.querySelector('#doc .functions'); " +
          "return !!el && getComputedStyle(el).display === 'none' && el.textContent === '' && " +
          "!document.getElementById('doc').innerText.includes('Functions from'); })()";
        check(await d.js(unseen), "the clause shows nothing in the document's body");
        await d.media("print");
        const printed = await d.js(unseen);
        await d.media("");
        check(printed, "and nothing in print");
        // The menu opens from the keyboard, lists the file with its state and Allow, and Esc gives
        // the focus back to the status bar's item.
        await d.js("document.querySelector('.status-functions').focus()");
        await d.press("Enter");
        const menuSays = await d.js("(() => { const g = document.querySelector('.functions-menu [role=group]'); " +
          "return g ? g.getAttribute('aria-label') + ' / ' + document.activeElement.textContent : ''; })()");
        check(menuSays === "trust/mine.kspl: Waits for an allow. It runs only if you allow it. / Allow" &&
          await d.js("document.activeElement.getAttribute('role') === 'menuitem'"),
        "Enter on the item opens the functions menu, its file and state labelled, the focus on Allow", menuSays);
        await d.press("Escape");
        check(await d.js("!document.querySelector('.functions-menu') && " +
          "document.activeElement.classList.contains('status-functions')"),
        "Esc closes the menu, and the focus goes back to the item");
        const label = await d.js("document.querySelector('.status-functions').getAttribute('aria-label')");
        check(label === "Functions from trust/mine.kspl. It cannot run now. Open the functions menu",
          "a screen reader hears the file and that it cannot run now", label);
        check(await d.js('document.querySelector(\'#doc td[data-r="1"][data-c="1"]\').textContent') === "14",
          "a cell that calls none of them calculates as ever");
        check(await asked(d) === 0, "nothing is built before the person allows it",
          await d.js("window.__asked.join(' ')"));
        check(await direct(d) === 403, "the server refuses to build it, even when the page asks directly");
        await d.click(B1);
        const why = () => d.js("document.querySelector('.status-why').textContent");
        check(await d.until("!document.querySelector('.status-why').hidden") &&
          (await why()).startsWith("#BLOCKED!: tax may be this document's own function") &&
          (await why()).includes("in the bar above or in the status bar's functions menu"),
        "the status bar says why the cell is blocked, and where to allow the functions", await why());

        await d.js("document.querySelector('.own-ask .own-allow').focus()");
        check(await d.js("document.activeElement.classList.contains('own-allow') && " +
          "document.querySelector('.own-ask').getAttribute('aria-label') !== null"),
        "the bar's Allow is reachable from the keyboard, and the bar is labelled");

        // **Allow builds it**, and the cells calculate.
        await d.click(".own-ask .own-allow");
        check(await calculated(d, "110"), "Allow builds the file, and the cell calculates", await cell(d));
        check(await bar(d) === "" && await fnShows(d, "trust/mine.kspl: A formula can call: tax.") &&
          await fnItem(d) === "ƒ mine.kspl",
        "the bar goes, the warning goes, and the menu names the functions", `${await bar(d)} | ${await box(d)}`);
        check(await asked(d) > 0, "the page builds once allowed");
        check(await d.js(`document.querySelector('${B1}').classList.contains('uses-own')`),
          "a cell computed by the document's own code has its corner mark");
        await d.click('#doc td[data-r="1"][data-c="0"]');
        await d.click(B1);
        check(await d.until("document.querySelector('.status-own').textContent === " +
          "'Uses tax from trust/mine.kspl (this document\\'s own)'"),
        "the status bar names the function and its file", await status(d));
      }, ASKED);

      // **A reload keeps the allow**: the server holds it, not the tab.
      await inTab(ctx, async (again) => {
        check(await calculated(again, "110") && await bar(again) === "",
          "opened again, an allowed file builds without asking", `${await cell(again)} | ${await bar(again)}`);
      });

      // **Changed bytes ask again.** "Not now" puts it off for this opening alone.
      fs.writeFileSync(path.join(ctx.root, "trust/mine.kspl"), CHANGED);
      await inTab(ctx, async (changed) => {
        check(await changed.until("!document.querySelector('.own-ask').hidden") && await blocked(changed),
          "a file changed since it was allowed asks again, and runs nothing", await cell(changed));
        check(await asked(changed) === 0, "and nothing is built");
        await changed.click(".own-ask .own-not-now");
        check(await changed.until("document.querySelector('.own-ask').hidden") && await cell(changed) === "#BLOCKED!" &&
          (await box(changed)).includes("Waits for an allow"), "Not now hides the bar; the cells stay blocked",
        await box(changed));
      }, ASKED);
      await inTab(ctx, async (later) => {
        check(await later.until("!document.querySelector('.own-ask').hidden"),
          "after Not now, the next opening asks again", await bar(later));

        // **The functions menu's Allow does the same**, and its Stop allowing takes the allow back.
        await fnPress(later, "allow");
        check(await calculated(later, "120"), "the functions menu's Allow builds the changed file", await cell(later));
        check(await later.js("document.activeElement.classList.contains('status-functions')"),
          "a press in the menu gives the focus back to the item");
        await fnPress(later, "stop");
        check(await blocked(later) && await fnShows(later, "trust/mine.kspl: Allow stopped.") &&
          await bar(later) === "" && await fnItem(later) === "ƒ mine.kspl ⚠",
        "Stop allowing blocks the cells again, and the menu says so", await box(later));
        await later.click(".status-functions");
        check(await later.until("!!document.querySelector('.functions-menu .functions-allow')"),
          "and the menu offers Allow again");
        await later.press("Escape");
        check(await direct(later) === 403, "and the server refuses to build the file again");
      });
      await inTab(ctx, async (taken) => {
        check(await taken.until("!document.querySelector('.own-ask').hidden") && await blocked(taken),
          "a file whose allow was taken back asks again when opened", await bar(taken));
      });
      fs.rmSync(path.join(ctx.root, "trust"), { recursive: true, force: true });
    },

    // **A file above that is not ready keeps its names.** Two files both give `f`: while the first
    // is not allowed, or does not build, `f` shows #BLOCKED!, never the second file's answer.
    async notReadyAbove(ctx) {
      if (!ctx.builder) {
        verdict.skip("no builder was given, so two files giving one name are not checked");
        return;
      }
      const dir = path.join(ctx.root, "pair");
      fs.mkdirSync(dir, { recursive: true });
      const first = "pub fn f(n: F64): F64 //< the first file's\n    return n + 1.0\n";
      fs.writeFileSync(path.join(dir, "a.kspl"), first);
      fs.writeFileSync(path.join(dir, "b.kspl"),
        "pub fn f(n: F64): F64 //< the second file's\n    return n + 100.0\n\n" +
        "pub fn h(n: F64): F64 //< the second file's alone\n    return n * 3.0\n");
      fs.writeFileSync(path.join(dir, "sheet.ksmd"), `${H}:::functions path="a.kspl"\n:::\n\n` +
        ':::functions path="b.kspl"\n:::\n\n:::table name="t"\n| "a" | "b" |\n| 1 | =f(A1) |\n| 2 | =h(A2) |\n:::\n');
      const at = (r) => `document.querySelector('#doc td[data-r="${r}"][data-c="1"]').textContent`;
      const shows = (d, f1, h2) => d.until(`${at(0)} === "${f1}" && ${at(1)} === "${h2}"`, 60000);
      const boxes = fnSaid;
      const cells = (d) => d.js(`${at(0)} + " " + ${at(1)}`);
      await withTab(ctx, "?doc=pair/sheet.ksmd", async (d) => {
        await d.until("!document.querySelector('.own-ask').hidden");
        await d.click(".own-ask .own-allow");
        check(await shows(d, "2", "6"), "where two files give f, the first file's is called", await cells(d));
        check(await fnItem(d) === "ƒ 2 files", "the status bar counts the two files", await fnItem(d));
        await fnPress(d, "stop", "pair/a.kspl");
        check(await shows(d, "#BLOCKED!", "#BLOCKED!"),
          "Stop allowing on the first file blocks f, and the second file does not answer for it", await cells(d));
        const said = await boxes(d);
        check(!said.includes("A formula can call: f") && said.includes("wait for a file above"),
          "and the menu does not claim f for the second file", said);
        check(await fnItem(d) === "ƒ 2 files ⚠", "and the item warns", await fnItem(d));
        await fnPress(d, "allow", "pair/a.kspl");
        check(await shows(d, "2", "6"), "allowed again, the first file's f answers again", await cells(d));
        // A file that is gone may still be the one that gives a name, so no call reads as a mistake.
        const kept = ["a.kspl", "b.kspl"].map((name) => [path.join(dir, name), fs.readFileSync(path.join(dir, name))]);
        for (const [file] of kept) fs.rmSync(file);
        await d.js("window.dispatchEvent(new Event('focus'))");
        check(await shows(d, "#BLOCKED!", "#BLOCKED!"),
          "where no file stands at the paths, both calls are blocked", await cells(d));
        for (const [file, bytes] of kept) fs.writeFileSync(file, bytes);
        await d.js("window.dispatchEvent(new Event('focus'))");
        check(await shows(d, "2", "6"), "the files put back, still allowed, answer again", await cells(d));
        // A change on disk asks again; allowed, it does not build. The file keeps the names it gave.
        fs.writeFileSync(path.join(dir, "a.kspl"), first.replace("n + 1.0", "n +"));
        await d.js("window.dispatchEvent(new Event('focus'))");
        check(await shows(d, "#BLOCKED!", "#BLOCKED!"),
          "while a changed first file waits for its allow, f is blocked", await cells(d));
        await fnPress(d, "allow", "pair/a.kspl");
        check(await fnShows(d, "pair/a.kspl: Does not build: ", 60000) &&
          await shows(d, "#BLOCKED!", "6"),
        "a first file that fails to build still blocks f; the second file's own h calculates", await cells(d));
        const tip = await d.js(`document.querySelector('#doc td[data-r="0"][data-c="1"]').title`);
        check(tip.includes("the file that gives f does not build") && tip.includes("functions menu") && !tip.includes("not allowed yet"),
          "and the cell's reason says the file does not build, not that it waits for an allow", tip);
      });
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
