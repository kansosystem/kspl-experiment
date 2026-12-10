// A headless Chromium driven over the DevTools protocol, through the pipe the browser opens on
// file descriptors 3 and 4 (`--remote-debugging-pipe`). No port is opened, so two runs on one
// machine do not meet, and no library beyond node is needed.
// Caution: **Answer a dialog from the event, never from the call that opened it**: that call does
// not return while the dialog stands.
import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { spent } from "./times.mjs";

const CALL_LIMIT_MS = 20000;
// **The first call waits for the browser to start, so it only stops a hang.** Under a full run's
// load, Chromium in CI's image once took past the call limit to answer at all, and the gate failed
// with no page check run. A browser that exits fails the call at once instead.
const START_LIMIT_MS = 120000;
// The calls that open or close a tab or load a page, whose time a gate reports apart (`times.mjs`).
const TAB_CALLS = new Set(["Target.createTarget", "Target.attachToTarget", "Target.closeTarget",
  "Page.navigate", "Page.reload"]);

// Each message of a browser's log once, at its last place, with how often it came. A browser can
// repeat one message every second (Chrome on Windows, where its updater refuses it), which would
// otherwise crowd out of the last lines the one that says why it stopped. A line's own process,
// thread and time, before its level, do not make it another message.
function distinct(log) {
  const seen = new Map();
  for (const line of log.split(/\r?\n/)) {
    if (line.trim() === "") continue;
    const message = line.replace(/^\[\d+:\d+:[\d\/.]+:/, "[");
    const count = (seen.get(message) || 0) + 1;
    seen.delete(message);
    seen.set(message, count);
  }
  return [...seen].map(([message, count]) => count > 1 ? `${message} (${count} times)` : message);
}

// The name the page calls to tell the driver what its policy refused, and the script that runs
// before the page's own on each load and calls it. The script is the driver's, so the policy
// does not apply to it.
const BLOCKED_BINDING = "kansoBlocked";
const BLOCKED_RECORDER = `document.addEventListener("securitypolicyviolation", (e) =>
  ${BLOCKED_BINDING}(\`\${location.protocol.slice(0, -1)} \${e.effectiveDirective} \${e.blockedURI}\`));`;

// Caution: **The profile's folder is given whole.** A browser that does not take it uses the
// person's own profile, and where that browser is already open it hands the request over and ends.
export async function launch(binary, work) {
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });
  const args = [
    "--headless", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage",
    "--remote-debugging-pipe", `--user-data-dir=${path.resolve(work, "profile")}`,
    "--enable-logging=stderr",
    "--no-first-run", "--no-default-browser-check", "--disable-background-networking",
    "--disable-component-update", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
    "--window-size=1200,900", "about:blank",
  ];
  const log = fs.openSync(path.join(work, "browser.log"), "w");
  const child = spawn(binary, args, { stdio: ["ignore", log, log, "pipe", "pipe"] });
  const toBrowser = child.stdio[3];
  const fromBrowser = child.stdio[4];
  // A browser that ended closes its pipe, and a write then fails. That end is told by `gone`, with
  // the browser's log, so the pipe's own error would only stop node without saying why.
  toBrowser.on("error", () => {});
  let next = 1;
  const waiting = new Map();
  const listeners = [];
  let buffer = "";
  fromBrowser.setEncoding("utf8");
  fromBrowser.on("data", (chunk) => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf("\0")) >= 0) {
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (message.id && waiting.has(message.id)) {
        const { resolve, reject, timer } = waiting.get(message.id);
        waiting.delete(message.id);
        clearTimeout(timer);
        if (message.error) reject(new Error(`${message.error.message} (${message.error.code})`));
        else resolve(message.result);
      } else if (message.method) {
        for (const f of listeners) f(message);
      }
    }
  });
  const gone = new Promise((resolve) => child.on("exit", resolve));

  function send(method, params = {}, sessionId = undefined, limit = CALL_LIMIT_MS) {
    return TAB_CALLS.has(method) ? spent("tabs", () => call(method, params, sessionId, limit)) :
      call(method, params, sessionId, limit);
  }

  function call(method, params, sessionId, limit) {
    const id = next++;
    const message = { id, method, params };
    if (sessionId) message.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        waiting.delete(id);
        reject(new Error(`${method} got no answer in ${limit} ms`));
      }, limit);
      waiting.set(id, { resolve, reject, timer });
      toBrowser.write(JSON.stringify(message) + "\0");
    });
  }

  // What the Content-Security-Policy of any page refused, each as `<scheme> <directive> <what>`,
  // such as `file img-src https://a.test/p.png` (`BLOCKED_RECORDER`).
  const blocked = [];
  // The text the next prompt is answered with; null dismisses it.
  let answer = null;
  // The files the next file chooser is given; null cancels it, as Esc in the system's dialog does.
  let chosen = null;
  // Each tab the browser made, and the tabs this driver made or took already.
  const created = [];
  const known = new Set();
  listeners.push((m) => {
    if (m.method === "Target.targetCreated" && m.params.targetInfo.type === "page") {
      created.push(m.params.targetInfo.targetId);
    }
  });

  // A page to drive: a function that sends a call to it, with its target's id.
  async function attach(targetId) {
    known.add(targetId);
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const page = (method, params) => send(method, params, sessionId);
    page.sessionId = sessionId;
    // What went wrong in the page, kept so a check that fails can say why.
    page.errors = [];
    // The kind of each dialog the page opened, such as "beforeunload".
    page.dialogs = [];
    // How many "beforeunload" dialogs were refused and have closed: each kept the page it stood on.
    page.stays = 0;
    let standing = "";
    listeners.push((m) => {
      if (m.sessionId === sessionId && m.method === "Runtime.exceptionThrown") {
        const d = m.params.exceptionDetails;
        page.errors.push(d.exception && d.exception.description ? d.exception.description : d.text);
      }
      // **A chooser never opens a window here**: the browser hands it over (`Page.fileChooserOpened`),
      // and the files given go into the input that asked, as a person's choice would.
      if (m.sessionId === sessionId && m.method === "Page.fileChooserOpened") {
        page.choosers = (page.choosers || 0) + 1;
        if (chosen !== null) {
          page("DOM.setFileInputFiles", { files: chosen, backendNodeId: m.params.backendNodeId })
            .catch((e) => page.errors.push(`the chooser took no files: ${e.message}`));
        }
      }
      if (m.sessionId === sessionId && m.method === "Runtime.bindingCalled" &&
        m.params.name === BLOCKED_BINDING) {
        blocked.push(m.params.payload);
      }
      if (m.sessionId === sessionId && m.method === "Page.javascriptDialogOpening") {
        page.dialogs.push(m.params.type);
        standing = m.params.type;
        page("Page.handleJavaScriptDialog", answer === null ? { accept: false } :
          { accept: true, promptText: answer }).catch(() => {});
      }
      if (m.sessionId === sessionId && m.method === "Page.javascriptDialogClosed") {
        if (standing === "beforeunload" && !m.params.result) page.stays += 1;
        standing = "";
      }
    });
    await page("Page.enable");
    await page("Runtime.enable");
    await page("Page.setInterceptFileChooserDialog", { enabled: true });
    // Each load or script the page's Content-Security-Policy refused, from every page from its
    // next load on: so a rule too strict for the page's own work shows, and its cause with it.
    await page("Runtime.addBinding", { name: BLOCKED_BINDING });
    await page("Page.addScriptToEvaluateOnNewDocument", { source: BLOCKED_RECORDER });
    page.targetId = targetId;
    return page;
  }

  // The first call is where a browser that never speaks the protocol shows, for example where a
  // policy forbids remote debugging; what the browser printed says why, so the failure carries it.
  // The whole log is also copied to `KANSO_BROWSER_LOG` where the gate names one, under `out/log/`:
  // the work folder is not kept with a CI run, and the last lines may not hold the cause.
  let targetId;
  try {
    const ended = gone.then((code) => {
      throw new Error(`the browser ended (exit ${code}) before it answered`);
    });
    // The browser ends normally at the close too, after this race; that end is no failure.
    ended.catch(() => {});
    ({ targetId } = await Promise.race([
      send("Target.createTarget", { url: "about:blank" }, undefined, START_LIMIT_MS), ended]));
  } catch (e) {
    child.kill("SIGKILL");
    let where = path.join(work, "browser.log");
    const kept = process.env.KANSO_BROWSER_LOG;
    if (kept) {
      try {
        fs.mkdirSync(path.dirname(kept), { recursive: true });
        fs.copyFileSync(where, kept);
        where = kept;
      } catch (copy) {
        where += `; it could not be copied to ${kept}: ${copy.message}`;
      }
    }
    const said = distinct(fs.readFileSync(path.join(work, "browser.log"), "utf8"));
    throw new Error(`${e.message}. The browser printed this (all of it: ${where}):\n` +
      (said.slice(-20).join("\n") || "(nothing)"));
  }
  const page = await attach(targetId);
  await send("Target.setDiscoverTargets", { discover: true });
  // The tabs standing at the start are no tab a page opened. The browser lists them, so none is
  // missed, however late its `targetCreated` comes.
  const { targetInfos } = await send("Target.getTargets");
  for (const t of targetInfos) if (t.type === "page") known.add(t.targetId);

  return {
    page,
    blocked,
    answerPrompts(text) {
      answer = text;
    },
    // The files, by absolute path, that each file chooser from now on is given; null cancels.
    chooseFiles(paths) {
      chosen = paths;
    },
    // Opens a new tab on `url`.
    open(url) {
      return spent("tabs", async () => {
        const made = await send("Target.createTarget", { url });
        return attach(made.targetId);
      });
    },
    // A tab a page opened by itself, not taken before, or null after `ms`.
    opened(ms = 5000) {
      return spent("tabs", async () => {
        for (let waited = 0; waited < ms; waited += 50) {
          const id = created.find((t) => !known.has(t));
          if (id) return attach(id);
          await new Promise((r) => setTimeout(r, 50));
        }
        return null;
      });
    },
    // Closes a tab, as a person closes it, and returns once the browser says the tab is gone.
    // Caution: **Wait for `Target.targetDestroyed`, not for the close's answer.** The answer came
    // first, and the tab's Web Locks were still held then. On a slow Windows machine the next tab
    // offered no draft, as if the closed tab were still open.
    closeTab(p) {
      return spent("tabs", async () => {
        let watch = null;
        const destroyed = new Promise((resolve) => {
          watch = (m) => {
            if (m.method === "Target.targetDestroyed" && m.params.targetId === p.targetId) resolve();
          };
          listeners.push(watch);
        });
        try {
          await send("Target.closeTarget", { targetId: p.targetId });
          await Promise.race([destroyed, new Promise((r) => setTimeout(r, CALL_LIMIT_MS))]);
        } finally {
          listeners.splice(listeners.indexOf(watch), 1);
        }
      });
    },
    // Crashes a tab's page, and returns once the browser says that the page crashed.
    // Caution: **Wait for the crash's event, not for the call's answer.** The page that would
    // answer `Page.crash` is gone, so the answer never comes, and the call waits out its limit.
    // The browser tells the tab's session (`Inspector.targetCrashed`) and every watcher of targets
    // (`Target.targetCrashed`); either event ends the wait. Where a browser sends neither, the
    // call's limit ends it.
    async crashTab(p) {
      let watch = null;
      const crashed = new Promise((resolve) => {
        watch = (m) => {
          if ((m.method === "Inspector.targetCrashed" && m.sessionId === p.sessionId) ||
            (m.method === "Target.targetCrashed" && m.params.targetId === p.targetId)) resolve();
        };
        listeners.push(watch);
      });
      try {
        await Promise.race([crashed, p("Page.crash", {}).catch(() => {})]);
      } finally {
        listeners.splice(listeners.indexOf(watch), 1);
      }
    },
    async close() {
      try {
        await send("Browser.close");
      } catch (e) {
        child.kill("SIGKILL");
      }
      await Promise.race([gone, new Promise((r) => setTimeout(r, 5000))]);
      child.kill("SIGKILL");
    },
  };
}
