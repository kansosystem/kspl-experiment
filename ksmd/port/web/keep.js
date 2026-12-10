// ksmd page: drafts. A draft is the unsaved source of a document, held aside in the browser's
// storage so that a closed tab or a crash loses at most a few seconds of typing. A draft is never
// written to the document's file, and the page never calls it saved.
// A draft is kept per workspace, path and opening (`id`), so two tabs on one document keep two.
// **A draft is offered only once its tab is gone.** Each tab holds a Web Lock named by its
// opening while it shows that opening, and the browser lets the lock go when the tab closes or
// crashes. So a second tab on the document cannot bring back or discard a draft the first still
// writes. A browser without Web Locks offers every draft.
// Caution: **The browser keeps drafts per address**, the local server's port included. Started on
// another port, the page finds none of them.
"use strict";

function ksmdKeep() {
  const DB = "ksmd";
  const STORE = "drafts";
  const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
  let opened = null;

  // The store, or null where the browser keeps nothing: then no draft is held, and nothing waits.
  function db() {
    if (!opened) {
      opened = new Promise((done) => {
        let ask;
        try {
          ask = indexedDB.open(DB, 1);
        } catch (_) {
          done(null);
          return;
        }
        ask.onupgradeneeded = () => ask.result.createObjectStore(STORE, { keyPath: "key" });
        ask.onsuccess = () => done(ask.result);
        ask.onerror = () => done(null);
      });
    }
    return opened;
  }

  // Runs one request in a transaction, and gives its result, or null where it failed.
  async function run(mode, make) {
    const d = await db();
    if (!d) return null;
    return new Promise((done) => {
      try {
        const t = d.transaction(STORE, mode);
        const r = make(t.objectStore(STORE));
        t.oncomplete = () => done(r.result === undefined ? true : r.result);
        t.onerror = () => done(null);
        t.onabort = () => done(null);
      } catch (_) {
        done(null);
      }
    });
  }

  const lockOf = (id) => `ksmd-draft:${id}`;
  let letGo = () => {};

  // The ids of the openings some tab shows now.
  async function live() {
    try {
      const got = await navigator.locks.query();
      return new Set(got.held.map((l) => l.name));
    } catch (_) {
      return new Set();
    }
  }

  // The drafts of one document but the opening `id`, newest first, each marked `shown` where a
  // tab shows it now.
  async function mine(root, path, id) {
    const all = (await run("readonly", (s) => s.getAll())) || [];
    const shown = await live();
    return all.filter((d) => d.root === root && d.path === path && d.id !== id)
      .map((d) => ({ ...d, shown: shown.has(lockOf(d.id)) })).sort((a, b) => b.at - a.at);
  }

  return {
    // Marks the opening `id` as the one this tab shows, and lets the last one go: its draft can
    // then be offered, as when the tab opens another document.
    show(id) {
      letGo();
      if (!navigator.locks) return;
      let gone = false;
      let free = null;
      letGo = () => {
        gone = true;
        if (free) free();
      };
      navigator.locks.request(lockOf(id), () => (gone ? null : new Promise((r) => {
        free = r;
      }))).catch(() => {});
    },
    // Holds a draft: { root, path, id, text, cell, base }. `cell` is the text typed in a cell still
    // open, { block, row, column, text }, or null. `base` names the file's bytes the edits started
    // from, so a draft brought back is compared with the file before it is saved.
    put(d) {
      return run("readwrite", (s) => s.put({ ...d, key: `${d.root}\n${d.path}\n${d.id}`,
        at: Date.now() }));
    },
    drop(root, path, id) {
      return run("readwrite", (s) => s.delete(`${root}\n${path}\n${id}`));
    },
    // The drafts of one document that no tab shows, newest first; the opening `id` is this one.
    async of(root, path, id) {
      return (await mine(root, path, id)).filter((d) => !d.shown).map(({ shown: _, ...d }) => d);
    },
    // Resolves once no tab shows any of the document's other drafts that a tab shows now, or never.
    // **A tab just closed can still hold its lock for a moment**, so a tab opened at once on the
    // document found it held, and never offered the draft. Its lock is asked for, and granted
    // when that tab is gone.
    async freed(root, path, id) {
      const held = (await mine(root, path, id)).filter((d) => d.shown);
      if (held.length === 0 || !navigator.locks) return new Promise(() => {});
      return Promise.race(held.map((d) => navigator.locks.request(lockOf(d.id), () => null)));
    },
    // Lets go drafts older than 30 days, at start; a draft nobody brought back by then is stale.
    async prune() {
      const all = (await run("readonly", (s) => s.getAll())) || [];
      const old = Date.now() - MAX_AGE_MS;
      for (const d of all) if (d.at < old) await run("readwrite", (s) => s.delete(d.key));
    },
  };
}
