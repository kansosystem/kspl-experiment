// ksmd page: a person's own functions, written in KSPL. A `:::functions` clause names a `.kspl`
// file. **Nothing of it is built or run until the person allows its exact bytes**: the bar at the
// top asks, and the server keeps the answer (`/api/allow`). The server then builds it (`POST
// /api/build`), and a worker runs it, apart from the page and with nothing but its own memory. A
// call with no answer yet shows `…`. This script takes those calls, has the worker answer each,
// hands the answers to the editor and shows the document again (`bridge_own.kspl`).
// **The clause shows nothing in the document.** The status bar's functions menu names each file,
// says what it gives or why it cannot run, and offers Allow and Stop allowing.
// Caution: **One call at a time, each with a time limit.** A function that never ends holds its
// worker. Past `LIMIT_MS` the worker is ended, the cell shows #TIME!, and a new worker starts.
"use strict";

function ksmdFunctions(ks) {
  const LIMIT_MS = 2000; // how long one call may run
  const ROUNDS = 8; // rounds of answers per showing: a call can wait on another's answer
  const TIME_LIMIT = 1; // `ksmd_web_own_failed`'s reasons
  const STOPPED = 2;
  const NOT_ALLOWED_NOW = 3; // its file is not allowed now
  const UNBUILT = 4; // its file does not build
  const dec = new TextDecoder();

  // The worker: it instantiates the module once, then answers one call per message. A panic in
  // the module reaches it through the module's one import, which throws.
  const WORKER = `"use strict";
let x = null;
const dec = new TextDecoder();
const read = (n) => new Uint8Array(x.memory.buffer, x.ksmd_own_out_ptr(), n).slice();
onmessage = (e) => {
  const m = e.data;
  try {
    if (m.module) {
      x = new WebAssembly.Instance(m.module, { env: { ksmd_own_stopped(p, n) {
        throw new Error(dec.decode(new Uint8Array(x.memory.buffer, p, n)));
      } } }).exports;
      const names = dec.decode(read(x.ksmd_own_names()));
      postMessage({ names, help: dec.decode(read(x.ksmd_own_help())) });
      return;
    }
    const at = x.ksmd_own_in(m.call.length);
    new Uint8Array(x.memory.buffer, at, m.call.length).set(m.call);
    postMessage({ answer: read(x.ksmd_own_call(m.call.length)) });
  } catch (err) {
    postMessage({ stopped: String((err && err.message) || err) });
  }
};`;
  let workerUrl = null;

  // Each functions file by its path from the root: { bytes, state, why, module, worker, names,
  // help }, `help` being what a person reads of each function (`ksmd/calc/help.kspl`). `state` is
  // "checking", "asking" (not allowed yet), "building", "ready" or "broken"; `bytes` are those the
  // page read last. **`names` are those of its last build**, kept while it is not ready again, so
  // a file below never takes them over.
  const files = new Map();
  const later = new Set(); // the files whose question the person put off ("Not now")
  const stopped = new Set(); // the files whose allow the person took back in this opening
  const todo = []; // the person's answers, each done in turn by `run`
  const bar = document.querySelector(".own-ask");
  let sent = ""; // what the editor holds: the unknown names' state, the names, which are ready; "" for no file
  let owner = new Map(); // each name, and the path of the file whose function it calls
  let busy = false;
  let again = false;

  const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => v === b[i]);

  // Starts a worker on a file's module; resolves to { names, help }, or null where it cannot start.
  function start(f) {
    if (!workerUrl) workerUrl = URL.createObjectURL(new Blob([WORKER], { type: "text/javascript" }));
    const worker = new Worker(workerUrl);
    f.worker = worker;
    return new Promise((done) => {
      worker.onmessage = (e) => done(e.data.names === undefined ? null : {
        names: e.data.names.split("\n").filter((n) => n.length > 0), help: JSON.parse(e.data.help) });
      worker.onerror = (e) => {
        e.preventDefault();
        done(null);
      };
      worker.postMessage({ module: f.module });
    });
  }

  // Ends a file's worker, which a call ran past its time or stopped.
  function end(f) {
    if (f.worker) f.worker.terminate();
    f.worker = null;
  }

  // One call to a file's worker: { answer }, { stopped }, or { time } past the limit.
  async function ask(f, call) {
    if (!f.worker && (await start(f)) === null) return { stopped: "the module did not start" };
    const worker = f.worker;
    return new Promise((done) => {
      const timer = setTimeout(() => {
        end(f);
        done({ time: true });
      }, LIMIT_MS);
      worker.onmessage = (e) => {
        clearTimeout(timer);
        done(e.data);
      };
      worker.onerror = (e) => {
        e.preventDefault();
        clearTimeout(timer);
        done({ stopped: e.message || "the worker stopped" });
      };
      worker.postMessage({ call });
    });
  }

  // Builds a file afresh: its module, then its names from a worker. **The server builds only
  // bytes the person allowed**, so a 403 means the file changed since: it asks again.
  async function build(path, f) {
    f.state = "building";
    end(f);
    tell();
    const got = await ks.local.build(path);
    if (got.status === 403) {
      f.state = "asking";
      return;
    }
    if (got.status !== 200) {
      f.state = "broken";
      f.why = got.why;
      return;
    }
    try {
      f.module = await WebAssembly.compile(got.bytes);
      const started = await start(f);
      if (started === null) throw new Error("the module did not start");
      f.names = started.names;
      f.help = started.help;
      f.state = "ready";
    } catch (e) {
      f.state = "broken";
      f.why = `The built module cannot run: ${e.message || e}`;
    }
  }

  // Asks the server whether the person allowed the file's bytes, and builds them only then.
  async function check(path, f) {
    f.state = "checking";
    const got = await ks.local.allowed(path);
    if (got.status !== 200) {
      f.state = "broken";
      f.why = got.why;
    } else if (got.allowed) {
      await build(path, f);
    } else {
      f.state = "asking";
    }
  }

  // Allows the files that wait for it, each for the bytes the page read, and builds them. A file
  // that changed on disk since is refused (409), and the page says to look again.
  async function allow(paths) {
    for (const path of paths) {
      const f = files.get(path);
      if (!f || f.state !== "asking" || !f.bytes) continue;
      const got = await ks.local.allow(path, await ks.local.digest(f.bytes));
      if (got.status === 409) {
        ks.say(`${path} changed since the page read it. Choose the page again, then allow it.`);
      } else if (got.status !== 200) {
        ks.say(`${path} could not be allowed: ${got.why}`);
      } else {
        stopped.delete(path);
        await build(path, f);
      }
    }
  }

  // Takes the allow back: the file is not built or run until the person allows it again.
  async function disallow(path) {
    const f = files.get(path);
    if (!f) return;
    const got = await ks.local.allow(path, null);
    if (got.status !== 200) {
      ks.say(`${path} is still allowed: ${got.why}`);
      return;
    }
    end(f);
    f.state = "asking";
    // **The bar does not ask again at once**: the person has just answered. The menu still offers it.
    later.add(path);
    stopped.add(path);
  }

  // The paths the view's clauses name, in order, each once.
  const named = () => [...new Set([...ks.root.querySelectorAll(".functions[data-to]")]
    .map((el) => el.dataset.to))];

  // What a call to a name no file gives shows while a file's names are unknown: 2 while the
  // person has not allowed one, or one does not build or cannot be used, as where no file stands at
  // its path (#BLOCKED!), 1 while one is fetched or builds (`…`), else 0 (`ksmd_web_own_names`).
  function unknownState() {
    const states = [...files.values()].map((f) => f.state);
    if (states.includes("asking") || states.includes("broken") ||
      ks.root.querySelector(".functions[data-said]")) return 2;
    if (states.includes("building") || states.includes("checking")) return 1;
    return ks.root.querySelector(".functions:not([data-to])") ? 1 : 0;
  }

  // Hands the editor the names the files give now, and shows the document again where they or
  // what a call to an unknown name shows have changed. **Call it as a build starts, not only after
  // it**: a build takes seconds, and the calls show `…` meanwhile.
  function tell() {
    const paths = named().filter((path) => files.has(path));
    // **A file that is not ready keeps its names**, and a call to one shows #BLOCKED!. A file that
    // waits for its allow or builds may give any name, so the files below it give none yet.
    owner = new Map();
    let known = true;
    for (const path of paths) {
      const f = files.get(path);
      if (known) for (const n of f.names) if (!owner.has(n)) owner.set(n, path);
      if (f.state !== "ready" && f.state !== "broken") known = false;
    }
    show();
    const state = unknownState();
    const text = [...owner.keys()].join("\n");
    // A file that turns ready, or stops being ready, changes the answers, so the old ones go.
    const ready = [...owner.values()].map((p) => (files.get(p).state === "ready" ? "1" : "0")).join("");
    const now = state === 0 && text === "" ? "" : `${state}\n${text}\n${ready}`;
    if (now === sent) return;
    sent = now;
    ks.call("ksmd_web_own_names", ks.put(text), state);
    ks.redraw("ksmd_web_render");
  }

  // Asks about what is new or changed on disk, and forgets what no clause names.
  async function follow() {
    const paths = named();
    for (const [path, f] of files) {
      if (paths.includes(path)) continue;
      end(f);
      files.delete(path);
      later.delete(path);
      stopped.delete(path);
    }
    const fresh = [];
    for (const path of paths) {
      const bytes = ks.fetchedBytes(path);
      let f = files.get(path);
      if (f && same(f.bytes, bytes)) continue;
      if (!f) {
        f = { state: "checking", why: "", names: [], help: [], module: null, worker: null };
        files.set(path, f);
      }
      f.bytes = bytes;
      stopped.delete(path);
      end(f);
      f.state = "checking";
      fresh.push([path, f]);
    }
    tell();
    for (const [path, f] of fresh) {
      await check(path, f);
      tell();
    }
  }

  // What the functions menu says of each clause's file, each file once: { path, said, warn,
  // problem, acts, el }. `acts` are [label, name, title]: Allow, Stop allowing and Remove. `warn`
  // marks a file that waits for an allow or cannot be built; `problem`, the compiler's own words.
  function entries() {
    const list = [];
    for (const el of ks.root.querySelectorAll(".functions")) {
      const path = el.dataset.to || el.dataset.path;
      if (list.some((e) => e.path === path)) continue;
      const e = { path, said: "", warn: false, problem: false, acts: [], el };
      const f = el.dataset.to ? files.get(path) : null;
      if (el.dataset.said) {
        e.said = el.dataset.said;
        e.warn = e.problem = el.dataset.problem === "1";
      } else if (!f || f.state === "checking") {
        e.said = "Checking whether it is allowed…";
      } else if (f.state === "asking") {
        e.said = stopped.has(path) ? "Allow stopped. It runs only if you allow it again." :
          "Waits for an allow. It runs only if you allow it.";
        e.warn = true;
        e.acts.push(["Allow", "allow", "Build this file and let formulas call its functions"]);
      } else if (f.state === "building") {
        e.said = "Building…";
      } else if (f.state === "broken") {
        e.said = `Does not build: ${f.why}`;
        e.warn = e.problem = true;
      } else {
        const mine = f.names.filter((n) => owner.get(n) === path);
        const hidden = f.names.filter((n) => owner.has(n) && owner.get(n) !== path);
        const waiting = f.names.filter((n) => !owner.has(n));
        e.said = (f.names.length === 0 ? "It gives no functions." :
          mine.length > 0 ? `A formula can call: ${mine.join(", ")}.` : "A formula can call none of them now.") +
          (hidden.length === 0 ? "" :
            ` Another file above gives ${hidden.join(", ")} first, so this file's are not called.`) +
          (waiting.length === 0 ? "" :
            ` ${waiting.join(", ")} wait for a file above, which may give them first.`);
        e.acts.push(["Stop allowing", "stop", "Take the allow back: the cells that call it show #BLOCKED!"]);
      }
      // A clause inside an included file belongs to that file, so it is removed there.
      if (!ks.readOnly && el.parentNode === ks.root) {
        e.acts.push(["Remove the clause", "remove", "Remove this clause from the document; the functions file stays"]);
      }
      list.push(e);
    }
    return list;
  }

  // The status bar's item: the one file's name, or how many, with ⚠ where one cannot run now.
  // Its tooltip says what each file gives. Its label says the same to a screen reader.
  const item = document.querySelector(".status-functions");
  let menu = null; // the functions menu while it is open
  function showItem(list) {
    item.hidden = list.length === 0;
    if (list.length === 0) {
      if (menu) ks.popup.close(menu);
      return;
    }
    const warned = list.filter((e) => e.warn).length;
    const one = list.length === 1;
    const text = `ƒ ${one ? list[0].path.split("/").pop() : `${list.length} files`}${warned > 0 ? " ⚠" : ""}`;
    if (item.textContent !== text) item.textContent = text;
    item.title = `${list.map((e) => `Functions from ${e.path}: ${e.said}`).join("\n")}\n` +
      "Press to allow them or to stop allowing them";
    item.setAttribute("aria-label", `Functions from ${one ? list[0].path : `${list.length} files`}.` +
      (warned === 0 ? "" : one ? " It cannot run now." : ` ${warned} cannot run now.`) +
      " Open the functions menu");
  }

  // Writes the menu's groups afresh: each file's path, what it says, and its actions. The focus
  // stays on the same action where it still stands, else on the first.
  function fill(list) {
    const was = document.activeElement;
    const key = menu.contains(was) && was.dataset.to !== undefined ? [was.className, was.dataset.to] : null;
    menu.replaceChildren();
    for (const e of list) {
      const group = ks.el("div", "functions-file");
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", `${e.path}: ${e.said}`);
      const name = ks.el("div", "functions-path", e.path);
      const said = ks.el("div", `functions-said${e.problem ? " problem" : ""}`, e.said);
      name.setAttribute("aria-hidden", "true");
      said.setAttribute("aria-hidden", "true");
      group.append(name, said);
      for (const [label, kind, title] of e.acts) {
        const b = ks.button(label, `functions-${kind}`, title, () => press(kind, e));
        b.setAttribute("role", "menuitem");
        b.dataset.to = e.path;
        group.appendChild(b);
      }
      menu.appendChild(group);
    }
    if (!key) return;
    const same = [...menu.querySelectorAll("button")].find((b) => b.className === key[0] && b.dataset.to === key[1]);
    (same || menu.querySelector("button") || menu).focus();
  }

  // A press in the menu. The menu closes; Allow and Stop allowing wait their turn (`run`).
  function press(kind, e) {
    if (kind === "remove") {
      ks.popup.close(menu);
      const block = ks.view.blocks().indexOf(e.el);
      if (block >= 0) ks.view.removeBlock("ksmd_web_remove_block", block);
      return;
    }
    ks.popup.close(menu, true);
    act(() => (kind === "allow" ? allow([e.path]) : disallow(e.path)));
  }

  item.addEventListener("click", () => {
    const m = ks.el("div", "menu status-menu functions-menu");
    m.setAttribute("aria-label", "Functions files");
    m.tabIndex = -1;
    menu = m;
    fill(entries());
    const opened = ks.popup(m, "menu", { at: item, above: true, from: item, back: () => item.focus(),
      focus: m.querySelector("button") || m, onClose: () => { if (menu === m) menu = null; } });
    if (!opened) menu = null;
  });

  // The status bar's item and its open menu. Then the bar at the top, which asks about the files
  // not allowed yet.
  function show() {
    const list = entries();
    showItem(list);
    if (menu && ks.popup.isOpen(menu)) {
      fill(list);
      ks.popup.place(menu, item, true);
    }
    const asking = [...files].filter(([p, f]) => f.state === "asking" && !later.has(p))
      .map(([p]) => p);
    bar.hidden = asking.length === 0;
    bar.querySelector(".own-ask-text").textContent = `This document has its own functions ` +
      `(${asking.join(", ")}). They run only if you allow them.`;
  }

  // The name a call's bytes begin with: its length in four bytes, then its UTF-8.
  function nameOf(call) {
    const n = call[0] | (call[1] << 8) | (call[2] << 16) | (call[3] << 24);
    return dec.decode(call.subarray(4, 4 + n));
  }

  // Answers the calls the last showing left waiting, a round at a time, and shows the document
  // again after each round.
  async function answer() {
    for (let round = 0; round < ROUNDS; round++) {
      const n = ks.call("ksmd_web_own_take");
      if (n === 0) return;
      for (let i = 0; i < n; i++) {
        const len = ks.call("ksmd_web_own_call", i);
        if (ks.stopped) return;
        const call = new Uint8Array(ks.w.memory.buffer, ks.w.ksmd_web_out_ptr(), len).slice();
        const f = files.get(owner.get(nameOf(call)));
        // A file that builds answers once it is ready, when its names reach the editor again.
        if (f && (f.state === "building" || f.state === "checking")) continue;
        if (f && f.state !== "ready") {
          ks.call("ksmd_web_own_failed", i, f.state === "broken" ? UNBUILT : NOT_ALLOWED_NOW);
          continue;
        }
        const got = f ? await ask(f, call) : { stopped: "no file gives it" };
        if (got.answer) {
          ks.call("ksmd_web_own_answer", i, ks.putBytes(got.answer));
        } else {
          // A module that stopped may hold half-changed memory, so it starts afresh.
          if (f) end(f);
          ks.call("ksmd_web_own_failed", i, got.time ? TIME_LIMIT : STOPPED);
        }
      }
      ks.redraw("ksmd_web_render");
    }
  }

  // Runs after each showing; a showing while it works makes it look once more. An answer to the
  // bar or a box waits in `todo` until the work before it ends, so two never change a file at once.
  async function run() {
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    try {
      do {
        again = false;
        while (todo.length > 0) await todo.shift()();
        await follow();
        await answer();
      } while ((again || todo.length > 0) && !ks.stopped);
    } finally {
      busy = false;
    }
  }
  const act = (f) => {
    todo.push(f);
    run();
  };

  // What a person reads of each of the document's own functions a formula calls, marked `own`, in
  // the shape `ksmd_web_functions` gives ksmd's own (`suggest.js`).
  ks.ownFunctions = () => [...owner].flatMap(([name, path]) =>
    files.get(path).help.filter((h) => h.name === name).map((h) => ({ ...h, own: true })));

  // What a cell that calls the document's own functions says: which, and from which file.
  function uses(names) {
    const by = new Map();
    for (const n of names) {
      const path = owner.get(n);
      if (path) by.set(path, [...(by.get(path) || []), n]);
    }
    return `Uses ${[...by].map(([path, ns]) => `${ns.join(" and ")} from ${path}`).join(", ")} ` +
      "(this document's own)";
  }

  // Marks a cell whose formula calls the document's own functions: a corner, and a tooltip that
  // names them (`dress` in `table.js`, after the notes, whose tooltip it adds to). Only the cells
  // `only(row, column)` names are marked.
  ks.ownMark = (wrap, list, only) => {
    for (const [r, c, names] of list || []) {
      const el = r >= 0 && only(r, c) && ks.table.cellAt(wrap, r, c);
      if (!el) continue;
      el.classList.add("uses-own");
      el.dataset.own = names.join(" ");
      el.title = el.title ? `${el.title}\n${uses(names)}` : uses(names);
    }
  };

  // The status bar names what the chosen cell calls. Why a cell shows #BLOCKED! is the
  // calculator's to say, as for every error (`status.js`).
  const said = document.querySelector(".status-own");
  ks.status.also(() => {
    const wrap = ks.inTable() && !ks.range.any() ? ks.view.blocks()[ks.cell.block] : null;
    const el = wrap && wrap.querySelector(`td[data-r="${ks.cell.row}"][data-c="${ks.cell.column}"]`);
    const text = el && el.dataset.own ? uses(el.dataset.own.split(" ")) : "";
    said.hidden = text === "";
    said.textContent = text;
    said.title = text;
  });

  // The bar's answers. "Not now" leaves the files as they are: the bar asks again the next time
  // the document opens, and the functions menu still offers Allow.
  bar.querySelector(".own-allow").addEventListener("click", () => act(() =>
    allow([...files].filter(([p, f]) => f.state === "asking" && !later.has(p)).map(([p]) => p))));
  bar.querySelector(".own-not-now").addEventListener("click", () => {
    for (const [p, f] of files) if (f.state === "asking") later.add(p);
    show();
  });
  ks.rendered.push(() => {
    show();
    if (files.size > 0 || sent !== "" || ks.root.querySelector(".functions")) run();
  });
}
