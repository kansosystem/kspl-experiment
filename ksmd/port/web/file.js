// ksmd page: the file lifecycle, where the local server serves the page. It opens a document by
// its path in the workspace, shows each include and image in place, saves the canonical source
// back to the document's own file, notices a change made outside the page, and holds drafts.
// Caution: **A save reads the file again first, and the server checks it once more.** If the file
// no longer holds what this page last read or wrote there, nothing is written and the page asks.
// **Run every step through `one`**: a save and a check that interleave would compare against a
// file the other has just changed.
"use strict";

function ksmdFiles(ks, api) {
  const fileMenu = document.querySelector(".menubar .files");
  const named = document.querySelector(".menubar .doc-name");
  const state = document.querySelector(".menubar .state");
  const notice = document.getElementById("notice");
  const local = ksmdLocal();
  const keep = ksmdKeep();
  const browse = ksmdBrowse(ks, local);
  const page = document.documentElement;
  // The open document: its path, the digest of the bytes last read or written there (null where
  // no file holds it yet), its canonical source then, and this opening's id, which keys its draft.
  // **After the start, change it only through `become`**: the editor, the menu bar and the address
  // follow it there.
  let doc = { path: "", base: null, clean: "", id: newId() };
  // What the page last saw on disk at the open document's path: { path, size, at, sure, digest }.
  // `size` and `at` were asked before the bytes that `digest` names were read. `sure` means they
  // were asked in a later second than `at`, so any later write changes `at`.
  let seen = null;
  // Whether a draft holds the edits as they are now: false from an edit until a draft is written.
  let heldNow = true;
  const MAX_IMAGE = 8 * 1024 * 1024; // the local server's ceiling on a write
  const MAX_NAMES = 999; // the names `addImage` tries before it gives up
  let root = "";
  let busy = Promise.resolve();
  let pending = 0;
  let choosing = false; // whether the dialog is open
  let sources = new Map(); // each included source's path, and what the server answered for it
  let images = new Map(); // each image's path, and its bytes
  const shown = new Map(); // each image's path, and what its clause shows: { url } or { why }

  // Open and Save stand in the File menu only where the local server opens files; Print always does.
  // The quick access bar shows them where the menu does.
  function showFileItems() {
    for (const el of fileMenu.querySelectorAll('[data-cmd^="file-"], .file-only')) el.hidden = false;
    ks.quick.render();
  }

  function newId() {
    return Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => n.toString(16)).join("");
  }
  const json = (name, ...args) => {
    const n = ks.call(name, ...args);
    return ks.stopped ? null : JSON.parse(ks.out(n));
  };
  const model = () => ks.out(ks.call("ksmd_web_source"));
  const limit = () => ks.call("ksmd_web_source_limit");
  // Whether the page holds edits its file lacks: in the document, typed in a cell still open, or
  // in a composition not ended yet. A document loaded over a composition would lose it.
  const unsaved = () => model() !== doc.clean || ks.table.pending() !== null || ks.composing !== null;

  // Runs steps one at a time; `data-files` is "busy" until the last has ended.
  function one(step) {
    pending += 1;
    page.dataset.files = "busy";
    busy = busy.then(step).catch((e) => ks.say(`Something went wrong: ${e.message || e}`))
      .finally(() => {
        pending -= 1;
        if (pending === 0) page.dataset.files = "ready";
      });
    return busy;
  }

  function showState(unsaved, held = false) {
    state.textContent = !unsaved ? "" : held ? "Not saved. A draft is held in this browser." :
      "Not saved.";
  }

  // A notice that does not stop editing: what happened, and buttons for each way on. **One notice
  // runs one choice**: the first press closes it, so a second press, or a double press, runs
  // nothing more. A choice that has more to ask shows a notice of its own.
  function ask(text, choices) {
    notice.hidden = false;
    notice.querySelector(".notice-text").textContent = text;
    const box = notice.querySelector(".notice-choices");
    box.textContent = "";
    let taken = false;
    for (const [label, act] of choices) {
      const b = ks.button(label, null, null, () => {
        if (taken) return;
        taken = true;
        quiet();
        box.textContent = "";
        one(act);
      });
      box.appendChild(b);
    }
  }
  // The button pressed goes with the notice, so the focus goes back to the document, as a dialog
  // gives it back. Left there, it fell to the page's body, and what was typed next went nowhere.
  const quiet = () => {
    const had = notice.contains(document.activeElement);
    notice.hidden = true;
    if (had) ks.focusBack(null);
  };

  // Names the open document in the menu bar, the window's title and the header of a printed page
  // (`@top-center` in `print.css`), which takes it as a CSS string. A document with no file yet is
  // "Untitled", as Excel names a new workbook Book1, so each place still says which one is open.
  function showName() {
    const name = doc.path || "Untitled";
    named.textContent = name;
    document.title = `${name} - ksmd`;
    page.style.setProperty("--print-name", `"${name.replace(/["\\]/g, "\\$&").replace(/\n/g, "\\a ")}"`);
  }
  showName();

  // Shows which document is open: by its name, and in the address.
  function show() {
    showName();
    history.replaceState(null, "", location.pathname +
      (doc.path ? `?doc=${encodeURIComponent(doc.path)}` : ""));
  }

  // Hands the editor the path it reads each include and image from. It forgets what was fetched
  // before, so `fill` fetches each file again.
  let placed = null;
  function placeEditor(path) {
    ks.call("ksmd_web_place", ks.put(path));
    placed = path;
  }

  // Makes `next` the open document, in the editor, the menu bar and the address. The editor keeps
  // what it fetched where it holds that path already.
  function become(next) {
    if (next.path !== placed) placeEditor(next.path);
    if (next.id !== doc.id) keep.show(next.id);
    doc = next;
    show();
  }

  // Reads a document's file: what `local.read` answers, with `digest` naming the bytes and
  // `seen` for the record above. The size is asked first, so bytes newer than it count as a
  // change at the next ask, and none is missed. `polled` is { size, at, asked } asked already.
  async function readDoc(path, polled = null) {
    const asked = polled ? polled.asked : Date.now();
    const info = polled || await local.stat(path);
    const got = await local.read(path);
    got.digest = got.status === 200 ? await local.digest(got.bytes) : null;
    const known = info !== null && (got.status === 200 || got.status === 404);
    got.seen = !known ? null : { path, size: info.size, at: info.at,
      sure: Math.floor(asked / 1000) > info.at, digest: got.digest };
    return got;
  }

  // ---- Opening ----

  // Resolves a typed path by the workspace's rules: the path, or null after saying why not.
  function resolve(written, doing) {
    const r = json("ksmd_web_resolve", ks.put(written));
    if (r && !r.ok) ks.say(`${written} cannot be ${doing}: ${r.why}.`);
    return r && r.ok ? r.path : null;
  }

  // Opens a document in place of the open one: true once it is open. Unsaved edits go aside as a
  // draft; where none can be held, the page asks first, unless the person chose to `discard` them.
  // A path that does not open leaves the address, which names only the open document.
  async function open(written, discard = false) {
    const path = resolve(written, "opened");
    if (path === null) {
      show();
      return false;
    }
    const got = await readDoc(path);
    if (got.status !== 200) {
      ks.say(got.status === 404 ? `No file stands at ${path}. To start a document there, type ` +
        "it, then choose File, Save as." : `${path} cannot be opened. ${got.why}`);
      show();
      return false;
    }
    const left = doc;
    const aside = await holdAside();
    if (!discard && !aside && unsaved()) {
      askLeave(path);
      return false;
    }
    if (!await take(path, got.bytes, got.digest)) {
      show();
      return false;
    }
    seen = got.seen;
    if (!aside || left.path === path) return true;
    // A new document has no path to open it by: the page offers its draft where it opens on none.
    ks.say(`Opened ${path}. Your unsaved edits to ${left.path || "the new document"} are held ` +
      "aside as a draft. " + (left.path ? "Open it again to bring them back." :
      "To bring them back, open this page's address without \"?doc=\" and the path after it."));
    return true;
  }

  // Where no draft could be held, opening another document would lose the edits: the page asks.
  function askLeave(path) {
    const name = doc.path || "the new document";
    const choices = [];
    if (doc.base !== null) {
      choices.push([`Save ${name}, then open ${path}`, async () => {
        if (await save()) await open(path);
      }]);
    }
    choices.push([`Discard my edits and open ${path}`, () => open(path, true)], ["Cancel", quiet]);
    ask(`Your edits to ${name} are not saved, and this browser could not hold a draft of them.` +
      (doc.base === null ? " To keep them, choose Cancel, then File, Save as." : ""), choices);
  }

  // Lays a file's bytes in as the open document; false where the editor refuses them, after
  // saying why and then `after`. The editor takes the path before the bytes, so the view it shows
  // at once reads includes from the new folder; a refusal gives it the old path back. Text in a
  // cell still open that the editor refuses opens nothing (`api.load`), and the view stays as it
  // is, so the cell stays open with it. `base` is the bytes' digest, which the caller read with them.
  // `late` marks a file that changed on disk, which leaves the focus where it is (`api.load`).
  // Caution: **Wait for nothing before `api.load`.** Each caller has just found that the page holds
  // no unsaved edits. A key typed during a wait would be overwritten, and no draft would hold it.
  async function take(path, bytes, base, after = "", late = false) {
    const cellTaken = ks.table.take();
    if (cellTaken) placeEditor(path);
    const max = limit();
    const said = api.load(bytes.length > max + 1 ? bytes.subarray(0, max + 1) : bytes, late);
    // A stopped editor says so, and nothing may say the file opened.
    if (ks.stopped) return false;
    if (!said.ok) {
      if (cellTaken) {
        placeEditor(doc.path);
        await fill();
      }
      ks.say(`${path} cannot be opened: ${said.line ? `line ${said.line}, column ` +
        `${said.column}: ` : ""}${said.why}.${after}`);
      return false;
    }
    become({ path, base, clean: model(), id: newId() });
    forget();
    quiet();
    showState(false);
    await fill();
    if (ks.stopped) return false;
    ks.say(`Opened ${path}.`);
    await offerDraft();
    return true;
  }

  // ---- What includes and images show ----

  // Lets go what was fetched for the document before: the files' bytes and the images' URLs.
  function forget() {
    for (const s of shown.values()) if (s.url) URL.revokeObjectURL(s.url);
    shown.clear();
    sources = new Map();
    images = new Map();
  }

  // Fetches what the view lacks, a round per level of includes, at most 20 rounds. Returns how
  // many files it fetched.
  async function fetchWanted() {
    let fetched = 0;
    for (let round = 0; round < 20; round++) {
      const wanted = json("ksmd_web_wanted");
      if (!wanted || wanted.length === 0) break;
      for (const w of wanted) await fetchOne(w.p, w.i === 1);
      fetched += wanted.length;
    }
    return fetched;
  }

  // Fetches what the view lacks, then shows again only the blocks that show a file, and the tables
  // and charts. The rest stays as the open showed it.
  async function fill() {
    if (await fetchWanted() > 0) ks.redraw("ksmd_web_render_files");
  }

  // Asks the server for one file, and hands its answer to the editor. A refused path comes back
  // as 403: the server refuses a link along it. A folder comes back as 404, so it is asked again.
  async function fetchOne(path, image) {
    const got = await local.read(path);
    let status = 0;
    let bytes = new Uint8Array(0);
    if (got.status === 200) {
      if (image) images.set(path, got.bytes);
      else bytes = got.bytes.subarray(0, Math.min(got.bytes.length, limit() + 1));
    } else if (got.status === 404) {
      status = (await local.stands(path)) ? 4 : 1;
    } else {
      status = got.status === 403 ? 2 : 3;
    }
    if (!image) sources.set(path, status === 0 ? await local.digest(got.bytes) : `${status}`);
    const name = ks.enc.encode(path);
    ks.putBytes(name, bytes);
    ks.call("ksmd_web_hold", name.length, bytes.length, status);
  }

  // Fetches every include and image again, and shows the document again where one changed.
  async function refresh() {
    const before = sources;
    const pictures = images;
    sources = new Map();
    images = new Map();
    ks.call("ksmd_web_forget");
    await fetchWanted();
    let changed = before.size !== sources.size;
    for (const [path, d] of sources) changed = changed || before.get(path) !== d;
    for (const [path, bytes] of images) {
      const old = pictures.get(path);
      if (old && old.length === bytes.length && old.every((b, i) => b === bytes[i])) continue;
      const s = shown.get(path);
      if (s && s.url) URL.revokeObjectURL(s.url);
      shown.delete(path);
      // Its figure is drawn again, though its block's JSON is the one it was drawn from.
      for (const fig of ks.root.querySelectorAll("figure[data-to]")) {
        if (fig.dataset.to === path) fig.drawnFrom = "";
      }
      changed = true;
    }
    if (changed || pictures.size !== images.size) ks.redraw("ksmd_web_render_files");
  }

  // Reads an image's size from its header, a window at a time, before the browser decodes it.
  function measure(path) {
    const bytes = images.get(path);
    if (!bytes) return { why: "this image was not fetched. Open the document again" };
    let at = 0;
    for (let step = 0; step < 4096; step++) {
      const end = Math.min(bytes.length, at + 65536);
      const r = json("ksmd_web_image", at, bytes.length, ks.putBytes(bytes.subarray(at, end)));
      if (!r) return { why: "the editor stopped" };
      if (r.more !== undefined) {
        at = r.more;
        continue;
      }
      if (r.why) return { why: r.why };
      return { url: URL.createObjectURL(new Blob([bytes], { type: r.t })) };
    }
    return { why: "this image's header is too long to read. Save the image again" };
  }

  // ---- Insert, Functions ----

  // What a new functions file starts with: one function to call, and how to write more.
  const STARTER = "//< Functions this document's formulas call. Each `pub fn` is one, by its name:\n" +
    "//< =twice(A1) calls the one below. \"Your own functions\" in ksmd/docs/SPEC-editing-page.md says more.\n\n" +
    "pub fn twice(x: F64): F64 //< the number doubled\n    return x * 2.0\n";

  // A path from the root, written from the folder `from` (no slash at either end), as the editor
  // writes it (`ksmd_web_path_from`).
  const relative = (from, path) => ks.out(ks.w.ksmd_web_path_from(ks.put(from + path),
    ks.view.u8len(from)));

  // What Insert, Functions and Insert, Include each pick, the name the dialog offers in the
  // document's data folder, the text a new file starts with, and the action that puts the clause in.
  const CLAUSES = {
    functions: { name: "functions.kspl", starter: STARTER, act: "ksmd_web_insert_functions",
      what: "functions file" },
    include: { name: "part.ksmd", starter: "%ksmd 2\n", act: "ksmd_web_insert_include",
      what: "included document" },
  };

  // Chooses a file in the workspace for a clause, or starts one, and puts the clause at the caret.
  async function addClause(kind) {
    const c = CLAUSES[kind];
    if (doc.path === "") return ks.say(`Save the document first, so its ${c.what} has a folder to go in.`);
    if (choosing) return null;
    choosing = true;
    const got = await browse.pick(kind, `${folderOf(doc.path)}${dataFolder(doc.path)}/${c.name}`);
    choosing = false;
    if (got === null) return null;
    return one(async () => {
      const path = resolve(got.path, "used");
      if (path === null) return;
      // **A document never includes itself**: the view would show only the cycle.
      if (path === doc.path) {
        ks.say("A document cannot include itself. Choose another document.");
        return;
      }
      if (!got.exists) {
        const made = await local.write(path, ks.enc.encode(c.starter), null);
        // Made since the dialog listed the folder: the file there is used as it stands. A 409
        // with a `cause` means nothing can be written there.
        if (made.status !== 200 && (made.status !== 409 || made.cause)) {
          ks.say(`${path} was not written. ${made.why}`);
          return;
        }
      }
      ks.sync();
      const r = ks.act(c.act, ks.put(relative(folderOf(doc.path).replace(/\/$/, ""), path)));
      if (r && r.ok) await fill();
    });
  }

  // ---- An image pasted or dropped ----

  // Writes the image in the document's data folder, `<name>-data/image-<n>.png`, under the first
  // free name, and puts its clause at the caret. The server makes that folder on the first write.
  // The write names no file, so a taken name is never written over.
  async function addImage(file) {
    const ext = { "image/png": "png", "image/jpeg": "jpg" }[file.type];
    if (!ext) return ks.say("Only a PNG or a JPEG image can go in a document.");
    if (doc.path === "") return ks.say("Save the document first, so the image has a folder to go in.");
    if (file.size > MAX_IMAGE) return ks.say("The image is larger than 8 MiB, which the local server takes.");
    // **It goes where it was pasted or dropped**, read before any wait: the person may meanwhile
    // put the caret elsewhere or open a cell, and the image went there.
    ks.flush();
    const s = window.getSelection();
    const a = s.rangeCount > 0 ? ks.view.spotAt(s.anchorNode, s.anchorOffset) : null;
    const f = s.rangeCount > 0 ? ks.view.spotAt(s.focusNode, s.focusOffset) : null;
    // It goes in with no alternate text, as one that only decorates: Picture ▸ Alt text… gives
    // it words later, and Caption… a caption that a reference can name (`images.js`).
    const bytes = new Uint8Array(await file.arrayBuffer());
    const folder = folderOf(doc.path);
    for (let n = 1; n <= MAX_NAMES; n++) {
      const name = `${dataFolder(doc.path)}/image-${n}.${ext}`;
      const got = await local.write(folder + name, bytes, null);
      // A taken name, or a folder standing at it, moves on to the next name.
      if (got.status === 409 && got.cause !== "folders") continue;
      if (got.status !== 200) return ks.say(`The image was not saved. ${got.why}`);
      await fetchOne(folder + name, true);
      if (a && f) ks.select(a, f);
      else ks.sync();
      const s = ks.enc.encode(name);
      return ks.act("ksmd_web_insert_image", s.length, ks.putBytes(s) - s.length);
    }
    return ks.say(`The image was not saved: ${MAX_NAMES} images of this document stand there already.`);
  }

  function showImages() {
    for (const fig of ks.root.querySelectorAll("figure[data-to]:not([data-shown])")) {
      fig.dataset.shown = "1";
      if (fig.dataset.why !== undefined) continue;
      const path = fig.dataset.to;
      if (!shown.has(path)) shown.set(path, measure(path));
      const s = shown.get(path);
      const place = fig.querySelector(".image");
      if (s.why) {
        place.textContent = `This image cannot be shown: ${s.why}.`;
        place.classList.add("problem");
        continue;
      }
      const img = document.createElement("img");
      img.src = s.url;
      // An image with no alt text only decorates (`view.js`), so `alt=""` leaves it unread.
      img.alt = fig.dataset.alt || "";
      place.replaceWith(img);
    }
  }

  // ---- Saving ----

  // The source a save writes, or null where text in a cell still open cannot go in. The text then
  // stays in its cell and in the draft, and nothing is written. That cell takes the keys, since the
  // message names Esc.
  function toSave() {
    const text = api.source();
    if (ks.table.pending() === null) return text;
    ks.table.editing().input.focus();
    ks.say("Nothing was saved: the text in the open cell cannot go in. Change it, or press Esc to " +
      "drop it.");
    return null;
  }

  // Saves the open document to its own file: true once it is written. A document that has no
  // file yet is placed with Save As (`saveOrPlace`), so Save never asks for a path itself.
  async function save() {
    const text = toSave();
    if (text === null) return false;
    if (doc.base === null) return place(doc.path, text, null);
    const now = await readDoc(doc.path);
    if (now.status !== 200) {
      if (now.status === 404) askGone();
      else ks.say(`${doc.path} could not be saved. ${now.why}`);
      seen = now.seen || seen;
      return false;
    }
    if (now.digest !== doc.base) {
      seen = now.seen;
      return askChanged(now.bytes, now.digest);
    }
    return write(text, now.digest);
  }

  // Saves to a new place: true once it is written. A file is written only where none stands, so
  // no other file is replaced, unless the person chose to replace it. Then `expected` names the
  // bytes that stood there when it was chosen, and only those are replaced. `wrote` runs once the
  // write has succeeded, before the page goes on at the new path.
  async function place(path, text, expected, wrote = () => {}) {
    const bytes = ks.enc.encode(text);
    const got = await local.write(path, bytes, expected);
    if (got.status === 409 && got.cause) {
      ks.say(`${path} could not be saved. ${got.why}`);
      return false;
    }
    if (got.status === 409) {
      ks.say(expected !== null ? `${path} changed after you chose it. Nothing was written. ` +
        "Choose again." : `${path} already exists. Open it, or type another path for this document.`);
      return false;
    }
    if (got.status !== 200) {
      ks.say(`${path} could not be saved. ${got.why}`);
      return false;
    }
    wrote();
    await saved(path, bytes, text);
    return true;
  }

  const folderOf = (path) => path.slice(0, path.lastIndexOf("/") + 1);
  // **One folder beside a document holds every file ksmd writes for it**: its images, and the
  // functions file or included document Insert offers to start. Its name is the document's
  // name and `-data`, so moving or sending the document means one folder more.
  const dataFolder = (path) => `${path.slice(path.lastIndexOf("/") + 1).replace(/\.ksmd$/, "")}-data`;

  // Save As, and Open with the dialog. **The dialog is open outside `one`**, so a check or a draft
  // waiting behind it still runs; only what is chosen runs as a step.
  async function saveAs() {
    if (choosing) return;
    choosing = true;
    const got = await browse.pick("save", doc.path || "notes.ksmd");
    choosing = false;
    if (got === null) return;
    await one(async () => {
      const path = resolve(got.path, "saved");
      if (path === null || toSave() === null) return;
      if (path === doc.path && doc.base !== null) {
        await save();
        return;
      }
      // An include's or an image's path is read from the document's folder, so saved in another
      // folder, each path is written again to name the same file. The file takes the paths
      // written for its folder at once. The page's document takes them only once the write has
      // succeeded, as one step that one undo takes back. So a failed write changes nothing, and
      // what was typed during the write stays.
      const from = folderOf(doc.path).replace(/\/$/, "");
      const to = folderOf(path).replace(/\/$/, "");
      const folders = () => {
        const f = ks.enc.encode(from);
        return [f.length, ks.putBytes(f, ks.enc.encode(to)) - f.length];
      };
      let text = api.source();
      if (from !== to) {
        const n = ks.call("ksmd_web_moved_source", ...folders());
        if (ks.stopped) return;
        if (n < 0) {
          ks.say("Nothing was saved: the editor's memory is used up. Save the document in its own " +
            "folder, then open it again.");
          return;
        }
        text = ks.out(n);
      }
      await place(path, text, got.expected, () => {
        if (from !== to) ks.act("ksmd_web_move_paths", ...folders());
      });
    });
  }

  // Save: to the document's own file, or with Save As where the document has no path yet.
  function saveOrPlace() {
    if (doc.path === "") saveAs();
    else one(save);
  }

  async function openChosen() {
    if (choosing) return;
    choosing = true;
    const got = await browse.pick("open", doc.path);
    choosing = false;
    if (got !== null) await one(() => open(got.path));
  }

  // Writes `text` to the document's own file, if it still holds what `expected` names (null: no
  // file). True once it is written; a null `text` writes nothing.
  async function write(text, expected) {
    if (text === null) return false;
    const bytes = ks.enc.encode(text);
    const got = await local.write(doc.path, bytes, expected);
    if (got.status === 409 && got.cause === "folder") {
      askFolder();
      return false;
    }
    // A file marked read-only holds what the page expects, so reading it again would only say
    // "changed on disk". The server's words say what is true: the file takes no write.
    if (got.status === 409 && got.cause === "read_only") {
      ks.say(`${doc.path} could not be saved. ${got.why}`);
      return false;
    }
    if (got.status === 409) {
      const now = await readDoc(doc.path);
      seen = now.seen || seen;
      if (now.status === 200) return askChanged(now.bytes, now.digest);
      askGone();
      return false;
    }
    if (got.status !== 200) {
      ks.say(`${doc.path} could not be saved. ${got.why}`);
      return false;
    }
    await saved(doc.path, bytes, text);
    return true;
  }

  // What is asked after a write can already hold another program's write, so it is not `sure`:
  // the next ask reads the bytes once.
  async function saved(path, bytes, text) {
    const left = doc;
    const base = await local.digest(bytes);
    const info = await local.stat(path);
    seen = info && { path, size: info.size, at: info.at, sure: false, digest: base };
    become({ path, base, clean: text, id: left.id });
    await keep.drop(root, left.path, left.id);
    if (left.path !== path) await fill();
    quiet();
    showState(unsaved());
    ks.say(`Saved ${path}.`);
  }

  // Asks about a file changed on disk. **True where there is nothing to ask, since the file holds
  // this page's own text**: a save whose answer was lost on the way wrote it.
  // Where no draft could be held, the choice to load the file's version says that it discards
  // the page's edits. Where it says it keeps them, it loads nothing unless a draft holds them.
  async function askChanged(bytes, d) {
    const text = model();
    const mine = ks.enc.encode(text);
    if (d === await local.digest(mine)) {
      await saved(doc.path, mine, text);
      return true;
    }
    const kept = await holdAside();
    ask(`${doc.path} was changed on disk after this page opened it. Your edits are not saved.`, [
      ["Replace the file with this version", () => write(toSave(), d)],
      [kept ? "Load the file's version; keep mine as a draft" : "Load the file's version; discard " +
        "mine", async () => {
        if (!await holdAside() && kept && unsaved()) {
          ks.say("Nothing was loaded: your edits could not be held as a draft. Save them first.");
          return;
        }
        await take(doc.path, bytes, d);
      }],
      ["Keep editing", quiet],
    ]);
    return false;
  }

  // **Save As is the way out**: the file's name is taken by a folder, so no write there can
  // succeed. The dialog opens outside this choice's step, as `saveAs` runs its own.
  function askFolder() {
    ask(`A folder now stands where ${doc.path} was. Your edits are not saved.`, [
      ["Save as another file", () => { saveAs(); }],
      ["Keep editing", quiet],
    ]);
  }

  function askGone() {
    ask(`${doc.path} is no longer on disk. Your edits are not saved.`, [
      ["Save it there again", () => write(toSave(), null)],
      ["Keep editing", quiet],
    ]);
  }

  // When the page is looked at again, or `watch` saw its file change: a file changed on disk shows
  // at once, or asks where this page holds edits; includes and images are fetched again.
  // `polled` is what `watch` asked already.
  async function check(polled = null) {
    if (doc.path !== "" && doc.base !== null) {
      const now = await readDoc(doc.path, polled);
      seen = now.seen || seen;
      if (now.status === 404 && unsaved()) {
        askGone();
      } else if (now.status === 200 && now.digest !== doc.base) {
        if (unsaved()) {
          await askChanged(now.bytes, now.digest);
        } else if (await take(doc.path, now.bytes, now.digest, " It was changed on disk. The " +
          "page shows the version it opened.", true)) {
          ks.say(`${doc.path} was changed on disk. The page shows it as it is now.`);
          return;
        }
      }
    }
    await refresh();
  }

  // While the page is looked at, asks the server every two seconds whether the open document's
  // file changed, and runs `check` where it did. Each change is checked once, so a notice the
  // person closed does not come back for it.
  const WATCH_MS = 2000;
  const same = (a, b) => a.size === b.size && a.at === b.at;
  async function watch() {
    if (doc.path === "" || doc.base === null) return;
    const asked = Date.now();
    const info = await local.stat(doc.path);
    if (info === null) return;
    const polled = { ...info, asked };
    const known = seen !== null && seen.path === doc.path && same(seen, info) ? seen : null;
    if (known && known.sure) return;
    // Not `sure`: a later write of the same size in the same second leaves both alike, so the
    // bytes decide.
    if (known) {
      const now = await readDoc(doc.path, polled);
      if (now.status === 200 && now.digest === known.digest) {
        seen = now.seen;
        return;
      }
    }
    await check(polled);
  }

  // ---- Drafts ----

  let timer = null;
  let first = 0;
  // Holds the unsaved source aside, or lets the draft go where nothing is unsaved. True where a
  // draft holds what the page shows as it returns. **A cell still open is held as it is**: taking
  // it would close it under the person's typing, and a value the model refuses would be lost.
  // An edit made while the draft is written is not in it, and sets `heldNow` false: the draft is
  // then written again. So a caller that lays other bytes in at once loses no key typed meanwhile.
  async function holdAside() {
    if (root === "") return false;
    const mine = doc;
    for (;;) {
      clearTimeout(timer);
      timer = null;
      const text = model();
      const cell = ks.table.pending();
      heldNow = true;
      if (text === mine.clean && cell === null) {
        showState(false);
        await keep.drop(root, mine.path, mine.id);
        if (heldNow || doc !== mine) return false;
        continue;
      }
      const held = await keep.put({ root, path: mine.path, id: mine.id, text, cell, base: mine.base });
      if (held === null) heldNow = false;
      if (held === null || heldNow || doc !== mine) {
        if (doc === mine) showState(true, held !== null);
        return held !== null;
      }
    }
  }

  // Brings a draft back in place of the open document. Edits made since it opened go aside first,
  // as a draft of their own, so neither version is lost.
  async function bringBack(d) {
    // Read-only refuses the cell's text, and the draft would then go with the text in it.
    if (d.cell && ks.readOnly) {
      ks.say("The draft was not brought back: it holds text typed in a cell. Turn Read-only off first.");
      await offerDraft();
      return;
    }
    const since = unsaved();
    if (since && !await holdAside()) {
      ks.say("The draft was not brought back: your edits since the document opened cannot be held " +
        "aside. Save them first.");
      return;
    }
    const said = api.load(d.text);
    if (!said.ok) {
      if (!ks.stopped) ks.say(`The draft was not brought back: ${said.why}.`);
      return;
    }
    become({ ...doc, base: d.base, id: newId() });
    quiet();
    await fill();
    // The text of a cell that was open goes in as the cell's value, as taking the cell does. A
    // value the editor refuses stays in its open cell, so the new draft holds it too.
    const c = d.cell;
    const r = c ? ks.act("ksmd_web_set_cell", c.block, c.row, c.column, ks.put(c.text)) : null;
    if (r && !r.ok) ks.table.openWith(c.block, c.row, c.column, c.text, c.text.length, c.text.length);
    // The old draft goes only once a new one holds what came back.
    if (!await holdAside() && unsaved()) {
      ks.say("The draft is back, but this browser could not hold it again, so the old draft stays. " +
        "Save the document.");
      return;
    }
    await keep.drop(d.root, d.path, d.id);
    ks.say(`The draft of ${d.path || "the new document"} is back. It is not saved yet.` +
      (r && !r.ok ? ` The text typed in a cell stays open in its cell: ${r.why}` : "") + (since ?
      " Your edits made since the document opened are held aside as a draft." : ""));
  }

  async function offerDraft() {
    const found = await keep.of(root, doc.path, doc.id);
    if (found.length === 0) {
      // A draft whose tab is still going is offered once that tab is gone, while this tab still
      // shows the same opening.
      const id = doc.id;
      keep.freed(root, doc.path, id).then(() => {
        if (doc.id === id) offerDraft();
      });
      return;
    }
    const d = found[0];
    const more = found.length > 1 ? ` ${found.length - 1} older drafts are held too.` : "";
    ask(`Unsaved edits to ${d.path || "a new document"} from ${new Date(d.at).toLocaleString()} ` +
      `are held aside as a draft.${more}`, [
      ["Bring them back", () => bringBack(d)],
      ["Discard them", async () => {
        await keep.drop(d.root, d.path, d.id);
        quiet();
        await offerDraft();
      }],
    ]);
  }

  // ---- Start ----

  ks.rendered.push(showImages);
  // What `functions.js` reads: the server, and a functions file's bytes as last fetched. A
  // functions clause asks only whether its file stands, as an image does, so its bytes are here.
  ks.local = local;
  ks.fetchedBytes = (path) => images.get(path) || null;
  // An edit, in the document or in a cell still open, is unsaved until a save.
  const edited = () => {
    heldNow = false;
    showState(true);
    const now = Date.now();
    if (timer === null) first = now;
    clearTimeout(timer);
    // A pause of a second holds a draft, and so does typing that has gone on five seconds.
    timer = setTimeout(() => one(holdAside), now - first >= 5000 ? 0 : 1000);
  };
  ks.changed.push(edited);
  // **The formula bar's box stands outside the document**, so the whole page is listened to: typed
  // there, a cell's text held no draft, and a reload lost it.
  let typed = false; // whether a cell was typed in since the last one closed
  document.addEventListener("input", (e) => {
    const open = ks.table.editing();
    const cell = e.target.classList && e.target.classList.contains("cell-input");
    if (!cell && !(open && e.target === open.input)) return;
    typed = true;
    edited();
  });
  // Esc drops what was typed, and that is no edit of the document: the draft goes, or is written
  // again without it. The page went on saying "Not saved", and offered the dropped text later.
  ks.cellShut.push(() => {
    if (typed) one(holdAside);
    typed = false;
  });
  // Picture ▸ Edit the included file (`picture.js`). The included file opens in a tab of its own:
  // its own history, its own save, its own draft.
  ks.openIncluded = (to) => {
    window.open(`${location.pathname}?doc=${encodeURIComponent(to)}` +
      `#t=${encodeURIComponent(local.token)}`, "_blank", "noopener");
  };

  // The window opens at the size and place it was left at, kept by the server between runs
  // (`--window`). A server that keeps none, and a tab, leave the browser's own.
  async function placeWindow() {
    const kept = await local.window();
    if (kept) kssrvPlace(kept, local.keepWindow);
  }

  return (async () => {
    const s = await local.status();
    if (!s.root) {
      if (s.why) {
        for (const b of fileMenu.querySelectorAll('[data-cmd^="file-"]')) b.disabled = true;
        showFileItems();
        ks.say(s.why);
      }
      page.dataset.files = "none";
      return;
    }
    root = s.root;
    showFileItems();
    local.hold();
    keep.prune();
    placeWindow();
    // The new document is open, and the address keeps the one to open until it opens.
    placeEditor("");
    doc = { path: "", base: null, clean: model(), id: newId() };
    keep.show(doc.id);
    ks.addImage = (file) => one(() => addImage(file));
    ks.addClause = addClause;
    ks.fileCommand = (name) => {
      if (name === "file-open") openChosen();
      else if (name === "file-save-as") saveAs();
      else saveOrPlace();
      return null;
    };
    document.addEventListener("keydown", (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "s") {
        e.preventDefault();
        if (e.shiftKey) saveAs();
        else saveOrPlace();
      } else if (k === "o" && !e.shiftKey) {
        e.preventDefault();
        openChosen();
      }
    }, true);
    // Focus and visibility often come together: a check still waiting to run answers both.
    let waiting = false;
    const lookAgain = () => {
      if (waiting) return;
      waiting = true;
      one(() => {
        waiting = false;
        return check();
      });
    };
    window.addEventListener("focus", lookAgain);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) one(holdAside);
      else lookAgain();
    });
    // A hidden page asks nothing, and the check above answers when it is shown again. No ask
    // starts while one is still out.
    let watching = false;
    setInterval(() => {
      if (document.visibilityState !== "visible" || watching || waiting) return;
      watching = true;
      one(() => watch().finally(() => {
        watching = false;
      }));
    }, WATCH_MS);
    window.addEventListener("pagehide", () => one(holdAside));
    // A draft written as the page goes may not land, so leaving asks while no draft holds the edits.
    window.addEventListener("beforeunload", (e) => {
      if (heldNow || !unsaved()) return;
      e.preventDefault();
      e.returnValue = "";
    });
    const linked = new URLSearchParams(location.search).get("doc");
    // A linked document that does not open leaves the new document, whose draft is then offered.
    await one(async () => {
      if (!linked || !await open(linked)) await offerDraft();
    });
  })();
}
