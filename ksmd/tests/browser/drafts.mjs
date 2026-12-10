// The served page's drafts and tabs: text typed in a cell still open, a draft brought back over
// newer edits, a draft another tab still writes, a browser that keeps no draft, a new document
// left for another, the images let go, the token, and many tabs on one server, which must still
// save and still let it stop.
// `drafts(t)` takes `served.mjs`'s helpers, and returns its sections.
import fs from "fs";
import path from "path";
import { CTRL, H, check, waitFor } from "./drive.mjs";

const CELLS = `${H}Text.\n\n:::table name="t"\n| "a" | "b" |\n| 1 | 2 |\n:::\n`;
// A browser whose settings keep no site data: its IndexedDB refuses to open.
const NO_STORE = "Object.defineProperty(window, 'indexedDB', { get() { " +
  "throw new DOMException('blocked', 'SecurityError'); } });";

export function drafts({ tab, withTab, idle, said, noticed, choose, typeAtEnd, start, openInDialog }) {
  const held = (d) => d.until("document.querySelector('.menubar .state').textContent.includes('draft')");
  const state = (d) => d.js("document.querySelector('.menubar .state').textContent");
  const docName = (d) => d.js("document.querySelector('.menubar .doc-name').textContent");

  return {
    async cellDraft(ctx) {
      fs.writeFileSync(path.join(ctx.root, "cells.ksmd"), CELLS);
      await withTab(ctx, "?doc=cells.ksmd", async (d) => {
        await d.openCell('#doc td[data-r="0"][data-c="0"]');
        await d.type("9");
        check((await state(d)).startsWith("Not saved"), "text typed in an open cell is unsaved at once",
          await state(d));
        check(await held(d) && await d.js("!!document.querySelector('#doc .cell-input')"),
          "a pause holds it as a draft, and the cell stays open");
      });
      await withTab(ctx, "?doc=cells.ksmd", async (e) => {
        await choose(e, "Bring them back");
        check(await e.js("ksmd.source()") === CELLS.replace("| 1 |", "| 19 |") &&
          ctx.disk("cells.ksmd") === CELLS, "the draft brings the cell's text back as its value, unsaved");
        await e.press("s", CTRL);
        await idle(e);
      });
      // **Text typed in the formula bar is held too**: its box stands outside the document, and
      // no draft held it, so a reload lost it.
      fs.writeFileSync(path.join(ctx.root, "cells.ksmd"), CELLS);
      await withTab(ctx, "?doc=cells.ksmd", async (d) => {
        await d.click('#doc td[data-r="0"][data-c="1"]');
        await d.click(".formula-bar .formula-input");
        await d.type("7");
        check((await state(d)).startsWith("Not saved") && await held(d),
          "text typed in the formula bar is unsaved at once, and a pause holds it as a draft",
          await state(d));
      });
      fs.rmSync(path.join(ctx.root, "cells.ksmd"), { force: true });
    },

    async bringBack(ctx) {
      fs.writeFileSync(path.join(ctx.root, "back.ksmd"), CELLS);
      await withTab(ctx, "?doc=back.ksmd", async (d) => {
        await typeAtEnd(d, 0, " Old.");
        await held(d);
      });
      await withTab(ctx, "?doc=back.ksmd", async (e) => {
        await typeAtEnd(e, 0, " New.");
        await choose(e, "Bring them back");
        check((await e.js("ksmd.source()")).includes("Text. Old.") &&
          (await said(e)).includes("edits made since the document opened are held aside"),
        "a draft brought back holds the edits made since opening aside first", await said(e));
        await e.press("s", CTRL);
        await idle(e);
      });
      await withTab(ctx, "?doc=back.ksmd", async (f) => {
        await choose(f, "Bring them back");
        check((await f.js("ksmd.source()")).includes("Text. New."),
          "and those edits come back from their own draft", await f.js("ksmd.source()"));
      });
      fs.rmSync(path.join(ctx.root, "back.ksmd"), { force: true });
    },

    // **A tab still open keeps its draft.** A second tab offered it, and a press on Discard there
    // threw it away while the first still said it was held. Once that tab closes, it is offered.
    async liveDraft(ctx) {
      fs.writeFileSync(path.join(ctx.root, "live.ksmd"), CELLS);
      const offered = (d) => d.js("Array.from(document.querySelectorAll('#notice button'))" +
        ".some((b) => !b.closest('[hidden]') && b.textContent.startsWith('Bring them back'))");
      const a = await tab(ctx, "?doc=live.ksmd");
      // **The browser lets a closed tab's lock go after the close returns**, so the next tab waits
      // until it has: opened at once, it found the lock still held on a slow Windows runner.
      const heldLocks = "navigator.locks.query().then((q) => q.held.length)";
      let before = 0;
      try {
        await typeAtEnd(a, 0, " Kept.");
        await held(a);
        await withTab(ctx, "?doc=live.ksmd", async (b) => {
          check(!await offered(b), "a second tab does not offer the draft of a tab still open");
        });
        check((await state(a)).includes("draft"), "and the first tab still holds it", await state(a));
        before = await a.js(heldLocks);
      } finally {
        await ctx.browser.closeTab(a.page);
      }
      await withTab(ctx, "?doc=top.ksmd", async (w) => {
        // `w` holds a lock of its own, in place of the closed tab's.
        check(await w.until(`${heldLocks}.then((n) => n <= ${before})`),
          "the closed tab's lock is let go", await w.js(heldLocks));
      });
      await withTab(ctx, "?doc=live.ksmd", async (c) => {
        check(await offered(c), "once that tab closes, its draft is offered");
        await choose(c, "Discard them");
      });
      fs.rmSync(path.join(ctx.root, "live.ksmd"), { force: true });
    },

    // Where no draft can be held, leaving a document with unsaved edits asks first.
    async noDraftStore(ctx) {
      await withTab(ctx, "?doc=top.ksmd", async (d) => {
        await typeAtEnd(d, 1, " Unkept.");
        const edited = await d.js("ksmd.source()");
        await openInDialog(d, ["parts", "notes.ksmd"]);
        check((await noticed(d)).includes("could not hold a draft") && await docName(d) === "top.ksmd" &&
          await d.js("ksmd.source()") === edited,
        "opening another document asks first, and changes nothing yet", await noticed(d));
        await choose(d, "Cancel");
        check(await d.js("ksmd.source()") === edited, "Cancel keeps the edits");
        await openInDialog(d, ["parts", "notes.ksmd"]);
        await choose(d, "Discard my edits");
        check(await docName(d) === "parts/notes.ksmd" && ctx.disk("top.ksmd") !== edited,
          "Discard opens the other document and writes nothing", await said(d));
      }, NO_STORE);
    },

    // A new document has no path: the page says how its draft comes back, and it does.
    async newDraft(ctx) {
      await withTab(ctx, "", async (d) => {
        await d.clickBelow();
        await d.type("Fresh draft.");
        await held(d);
        await openInDialog(d, ["top.ksmd"]);
        check((await said(d)).includes("without \"?doc=\""),
          "opening a document over a new one says how the new one's draft comes back", await said(d));
      });
      await withTab(ctx, "", async (e) => {
        check((await noticed(e)).startsWith("Unsaved edits to a new document"),
          "the page opened on no document offers it", await noticed(e));
        await choose(e, "Discard them");
      });
    },

    // A draft older than 30 days goes when a page starts; one of 29 days stays.
    async prune(ctx) {
      await withTab(ctx, "?doc=top.ksmd", async (d) => {
        const store = (body) => d.js(`new Promise((done) => {
          const o = indexedDB.open("ksmd", 1);
          o.onsuccess = () => {
            const t = o.result.transaction("drafts", "readwrite");
            const s = t.objectStore("drafts");
            let answer = true;
            ${body}
            t.oncomplete = () => {
              o.result.close();
              done(answer);
            };
          };
        })`);
        const day = 24 * 60 * 60 * 1000;
        await store(`for (const [id, days] of [["young", 29], ["old", 31]]) {
          s.put({ key: "prune-test\\nold.ksmd\\n" + id, root: "prune-test", path: "old.ksmd", id, text: "x",
            cell: null, base: null, at: Date.now() - days * ${day} });
        }`);
        const left = () => store(`const r = s.getAll();
          r.onsuccess = () => {
            answer = r.result.filter((x) => x.root === "prune-test").map((x) => x.id).sort().join(" ");
          };`);
        check(await left() === "old young", "two drafts stand, 29 and 31 days old", await left());
        await d.reload("document.documentElement.dataset.files === 'ready'");
        // The cap only stops a page that never lets it go: a busy machine can take seconds.
        await waitFor(async () => await left() === "young", 60000);
        check(await left() === "young", "a page that starts lets go the draft older than 30 days, and keeps the other",
          await left());
        await store(`s.delete("prune-test\\nold.ksmd\\nyoung");`);
      });
    },

    // An image's bytes and its URL go when another document opens.
    async letGo(ctx) {
      await withTab(ctx, "?doc=top.ksmd", async (d) => {
        const img = "document.querySelector('figure[data-to=\"pics/dot.png\"] img')";
        await d.until(`!!${img} && ${img}.complete`);
        const url = await d.js(`${img}.src`);
        await openInDialog(d, ["parts", "notes.ksmd"]);
        // Read as an image, not fetched: the page's policy refuses a fetch of any `blob:` URL, so a
        // fetch would fail for a URL still held too.
        check(await d.js(`new Promise((done) => { const i = new Image(); i.onload = () => done("kept"); ` +
          `i.onerror = () => done("let go"); i.src = ${JSON.stringify(url)}; })`) === "let go",
        "opening another document lets go the images of the one before");
      });
    },

    // The token comes only from the fragment's own `t=`, in its own form.
    async token(ctx) {
      await withTab(ctx, "?doc=top.ksmd", async (d) => {
        for (const fragment of ["#heart=1", "#t=not-a-token"]) {
          await d.js(`location.hash = ${JSON.stringify(fragment)}`);
          check(await d.reload("document.documentElement.dataset.files === 'ready'") &&
            await d.js("sessionStorage.getItem('ksmd.token')") === ctx.server.token,
          `a reload with ${fragment} keeps the token`, await d.js("sessionStorage.getItem('ksmd.token')"));
        }
      });
    },

    // One tab holds the server for all, so six tabs leave the browser's connections for saves.
    async manyTabs(ctx) {
      const before = ctx.disk("top.ksmd");
      // Six at once, so `withTab` does not serve; each still closes where a check throws.
      const tabs = [];
      try {
        for (let k = 0; k < 6; k++) tabs.push(await tab(ctx, "?doc=top.ksmd"));
        const d = tabs[0];
        // **The first tab is brought to the front, as a person does before typing in it.** The
        // tab opened last stands in front. A tab out of sight draws no frames, so each key's wait
        // for a quiet page would run to its cap (`quiet` in `drive.mjs`).
        await d.page("Page.bringToFront", {});
        await d.until("document.visibilityState === 'visible'");
        await idle(d);
        await typeAtEnd(d, 1, " Six.");
        await d.press("s", CTRL);
        await idle(d);
        const mine = await d.js("ksmd.source()");
        check(mine.includes(" Six.") && ctx.disk("top.ksmd") === mine &&
          await said(d) === "Saved top.ksmd.", "with six tabs open on one server, a save goes out",
        await said(d));
      } finally {
        for (const t of tabs) await ctx.browser.closeTab(t.page);
      }
      fs.writeFileSync(path.join(ctx.root, "top.ksmd"), before);
    },

    // The hold passes to another tab when its tab closes, and the server stops once none is open.
    async idleStop(ctx) {
      const server = await start(ctx.serverExe, ctx.root, ctx.pageFile, path.join(ctx.work, "idle.log"),
        ["--idle=2"]);
      let gone = false;
      server.child.on("exit", () => {
        gone = true;
      });
      const own = { ...ctx, server };
      const a = await tab(own, "?doc=top.ksmd");
      const b = await tab(own, "?doc=top.ksmd");
      // A request just before, so this check does not depend on when the server's wait starts.
      await b.js("fetch('/api/status', { headers: { Authorization: " +
        "`Bearer ${sessionStorage.getItem('ksmd.token')}` } }).then((r) => r.status)");
      await ctx.browser.closeTab(a.page);
      // A fixed time, on purpose: the check proves the server does not stop within its idle time
      // of 2 s, and only time passing can show that.
      await new Promise((r) => setTimeout(r, 3500));
      check(!gone, "closing the tab that holds the server hands the hold to another tab");
      await ctx.browser.closeTab(b.page);
      // The cap only stops a server that never stops: a busy machine can take seconds past 2 s.
      await waitFor(() => gone, 60000);
      check(gone, "with no tab open, the server stops after its idle time");
      if (!gone) await server.stop();
    },
  };
}
