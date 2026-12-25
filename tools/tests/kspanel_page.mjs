// A kspanel program's window, driven in a headless Chromium: the pump panel of
// `lib/kspanel/examples/panel`, started as a program and shown by its own page.
// The cases: each kind of part used by real presses and keys; Tab's order; a text written through
// an input method's composition, which goes out only once the composition has ended; the timer's
// change and the worker's `post` arriving; a reload; a second page taking the window and giving
// it back; requests without the token or naming another host; axe-core; the page's policy; a
// program killed under its page; and the program ending once its last page has closed.
// The browser and its driver are ksmd's (`ksmd/tests/browser/`).
// The panel takes the spaces off its host field's ends, so the cases also hold a text that the
// program sets while the person writes in the same field: it waits until they leave the field.
// Usage: node tools/tests/kspanel_page.mjs <browser> <panel.exe> <work folder>
import fs from "fs";
import path from "path";
import { accessible, planted } from "../../ksmd/tests/browser/axe.mjs";
import { launch } from "../../ksmd/tests/browser/cdp.mjs";
import { driver, verdict, wait, waitFor } from "../../ksmd/tests/browser/drive.mjs";
import { request } from "../../ksmd/tests/browser/server.mjs";
import { markupRunsNothing } from "../../ksmd/tests/browser/policy.mjs";
import { started } from "../../ksmd/tests/browser/started.mjs";
import { sectionTimes } from "../../ksmd/tests/browser/times.mjs";

const [browserBin, panel, work] = process.argv.slice(2);
const check = (ok, what, detail = "") => verdict.check(ok, what, detail);

// The policy the page states for itself (`lib/kspanel/page/kspanel.html`): nothing runs or loads but
// what the program's own server hands out.
const POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src blob:; " +
  "base-uri 'none'; form-action 'none'";

// The part of that name: its control, or the element itself for a label.
const part = (name) => `document.querySelector('[data-name="${name}"]')`;
const textOf = (name) => `${part(name)}.textContent`;
const NOTICE = "(document.getElementById('notice').hidden ? '' : " +
  "document.getElementById('notice-text').textContent)";

// Starts the panel with `KSPANEL_SHOW`, so it prints its URL and starts no browser of its own.
function startPanel(name) {
  return started(panel, [], path.join(work, `${name}.log`),
    { env: { ...process.env, KSPANEL_SHOW: "1" } });
}

// What one tab's checks use: the driver, a real press on a part, and the events the page sent.
function tab(page) {
  const d = driver(page);
  // A press at the middle of the part of that name, by the browser's own mouse events.
  async function press(name) {
    const [x, y] = await d.js(`(() => { const r = ${part(name)}.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    for (const type of ["mousePressed", "mouseReleased"]) {
      await page("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
    }
    await d.quiet();
  }
  // Keeps each event the page sends, so a check can see what went out and what did not. The
  // driver's code is not bound by the page's policy, so it can stand in front of `fetch`.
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
  const shown = () => d.until(`${part("status")} !== null && ${NOTICE} === ''`);
  return { d, page, press, watchEvents, shown };
}

async function parts(t) {
  verdict.part = "parts";
  check(await t.d.js("location.hash") === "" && await t.d.js("document.title") === "Pump panel",
    "the token has left the URL, and the window's title is the program's",
    await t.d.js("location.href"));
  check(await t.d.js(textOf("status")) === "Not connected. Ready for pump-1:9000" &&
    await t.d.js(`${part("send")}.disabled`) === true &&
    await t.d.js(`${part("Host")}.value`) === "pump-1" &&
    await t.d.js(`${part("Port")}.value`) === "9000" &&
    await t.d.js(`${part("Run the clock")}.checked`) === true,
  "the page shows the panel as the program built it", await t.d.js("document.body.innerText"));
  check(await t.d.js(`document.querySelector('label[for="' + ${part("Host")}.id + '"]').textContent`) ===
    "Host", "a field's label names it");

  // A line edit, by a press and real keys.
  await t.press("Host");
  await t.d.js("document.activeElement.select()");
  await t.d.type("pump");
  check(await t.d.until(`${textOf("status")} === 'Not connected. Ready for pump:9000'`),
    "a line edit's text reaches the program after a pause, with no key but the text's own",
    await t.d.js(textOf("status")));
  // The program takes the space off and sets the field, which the person is still writing in.
  // Its frame also sets the new status line, after the field: once that is seen, the frame is
  // in. A status line set to the text it shows would send nothing, so the host must change.
  await t.d.js(`window.statusSets = 0; new MutationObserver(() => { window.statusSets += 1; })
    .observe(${part("status")}, { childList: true }); true`);
  await t.d.type("7 ");
  check(await t.d.until("window.statusSets > 0"), "the program answers the text with a space at its end");
  check(await t.d.js(`${part("Host")}.value`) === "pump7 " &&
    await t.d.js("document.activeElement.dataset.name") === "Host",
  "while the person writes in a field, it keeps their text, whatever the program set",
  JSON.stringify(await t.d.js(`${part("Host")}.value`)));
  // A spin box. The press leaves the host field, which now shows the text the program set.
  await t.press("Port");
  check(await t.d.js(`${part("Host")}.value`) === "pump7",
    "once the person leaves the field, it shows the text the program set",
    JSON.stringify(await t.d.js(`${part("Host")}.value`)));
  // The program answers the text with a space, and the person writes on: the answer is old then.
  await t.press("Host");
  await t.d.js("document.activeElement.select()");
  await t.d.type("pump8 ");
  await t.d.until(`${textOf("status")} === 'Not connected. Ready for pump8:9000'`);
  await t.d.type("b");
  await t.d.until(`${textOf("status")} === 'Not connected. Ready for pump8 b:9000'`);
  await t.press("Port");
  check(await t.d.js(`${part("Host")}.value`) === "pump8 b",
    "a text written after the program's stays once the person leaves the field",
    JSON.stringify(await t.d.js(`${part("Host")}.value`)));
  await t.press("Host");
  await t.d.js("document.activeElement.select()");
  await t.d.type("pump7");
  // JavaScript reads 9007199254740995 as another number, so the page takes none past 2^53 - 1.
  await t.d.js(`${part("Port")}.max = "9223372036854775807"; true`);
  await t.press("Port");
  await t.d.js("document.activeElement.select()");
  await t.d.type("9007199254740995");
  await t.press("Host");
  check(await t.d.js(`${part("Port")}.value`) === "9000",
    "a number JavaScript cannot hold goes back to the last one, and is not sent changed",
    await t.d.js(`${part("Port")}.value`));
  await t.d.js(`${part("Port")}.max = "65535"; true`);
  await t.press("Port");
  await t.d.js("document.activeElement.select()");
  await t.d.type("9100");
  // Tab leaves the field, which sends the number at once, and reaches the drop-down.
  await t.d.press("Tab");
  check(await t.d.js("document.activeElement.dataset.name") === "Mode",
    "Tab goes from the port to the drop-down", await t.d.js("document.activeElement.dataset.name"));
  // A drop-down, by its own keys.
  await t.d.press("ArrowDown");
  await t.d.press("ArrowDown");
  check(await t.d.js(`${part("Mode")}.value`) === "Fast", "the arrow keys choose a drop-down's item",
    await t.d.js(`${part("Mode")}.value`));
  // Tab's order follows the order the program made the parts in; a part switched off is passed.
  const stops = [];
  for (let k = 0; k < 2; k++) {
    await t.d.press("Tab");
    stops.push(await t.d.js("document.activeElement.dataset.name"));
  }
  check(stops.join(" ") === "connect Run the clock",
    "Tab reaches the button, passes the one switched off, and reaches the checkbox", stops.join(" "));
  // A button, by a real press.
  await t.press("connect");
  check(await t.d.until(`${textOf("status")} === 'Connected to pump7:9100, pump Fast'`),
    "a press on the button reaches the program, which shows what the three fields held",
    await t.d.js(textOf("status")));
  check(await t.d.js(textOf("connect")) === "Disconnect" &&
    await t.d.js(`${part("send")}.disabled`) === false &&
    await t.d.js(`${part("Host")}.disabled`) === true,
  "the program changed the button's text, and switched parts on and off");
  // A worker thread's answer, handed over with post.
  await t.press("send");
  check(await t.d.until(`${textOf("reply")} === 'pong for ping 1 to pump7'`),
    "the worker's answer arrives through post", await t.d.js(textOf("reply")));
  // The timer.
  const ticks = `Number(${textOf("uptime")}.split(' ')[0])`;
  const before = await t.d.js(ticks);
  check(await t.d.until(`${ticks} > ${before}`), "the timer's change arrives with no press",
    await t.d.js(textOf("uptime")));
  // A checkbox, which stops the timer. The fixed wait proves that nothing changes any more.
  await t.press("Run the clock");
  check(await t.d.until("window.eventsSent.some((e) => e.kind === 'check' && e.value === false)"),
    "a press on the checkbox goes out as its new mark");
  // A tick already on its way may still come once, so two reads 300 ms apart are taken until they
  // agree. The fixed wait between them is what shows that nothing changes.
  let stood = await t.d.js(ticks);
  const still = await waitFor(async () => {
    await wait(300);
    const now = await t.d.js(ticks);
    const same = now === stood;
    stood = now;
    return same;
  });
  check(still, "the program stopped the timer", `${stood}`);
  await t.d.js(`${part("Run the clock")}.focus()`);
  await t.d.press(" ");
  check(await t.d.until(`${ticks} > ${stood}`), "Space on the checkbox sets it, and the timer runs");
  // Enter on a button presses it.
  await t.d.js(`${part("connect")}.focus()`);
  await t.d.press("Enter");
  check(await t.d.until(`${textOf("status")} === 'Not connected. Ready for pump7:9100'`),
    "Enter presses a focused button",
    await t.d.js(textOf("status")));
}

async function composition(t) {
  verdict.part = "input method";
  await t.press("Host");
  await t.d.js("document.activeElement.select()");
  const sentBefore = await t.d.js("window.eventsSent.length");
  // The composition's text stands in the field, but it is not yet the person's.
  await t.page("Input.imeSetComposition", { text: "かんそ", selectionStart: 3, selectionEnd: 3 });
  check(await t.d.js(`${part("Host")}.value`) === "かんそ", "the composition's text shows in the field",
    await t.d.js(`${part("Host")}.value`));
  // The fixed wait proves that nothing goes out: it is twice the page's pause before a send.
  await wait(400);
  check(await t.d.js("window.eventsSent.length") === sentBefore,
    "nothing is sent while the composition goes on", await t.d.js("JSON.stringify(window.eventsSent)"));
  await t.page("Input.insertText", { text: "かんそ" });
  check(await t.d.until("window.eventsSent.some((e) => e.kind === 'text' && e.value === 'かんそ')"),
    "the text goes out once the composition has ended", await t.d.js("JSON.stringify(window.eventsSent)"));
  await t.press("connect");
  check(await t.d.until(`${textOf("status")} === 'Connected to かんそ:9100, pump Fast'`),
    "the program got the Japanese text, and shows it back", await t.d.js(textOf("status")));
}

async function reloading(t, server) {
  verdict.part = "reload";
  check(await t.d.reload(`${part("status")} !== null`), "the page loads again");
  check(await t.d.js(textOf("status")) === "Connected to かんそ:9100, pump Fast" &&
    await t.d.js(`${part("Host")}.value`) === "かんそ" && await t.d.js(`${part("Port")}.value`) === "9100" &&
    await t.d.js(`${part("Mode")}.value`) === "Fast" && await t.d.js(textOf("connect")) === "Disconnect" &&
    await t.d.js(textOf("reply")) === "pong for ping 1 to pump7",
  "after a reload every part shows what it showed", await t.d.js("document.body.innerText"));
  check(server.child.exitCode === null, "the program did not end over the reload");
  await t.watchEvents();
}

async function secondPage(t, browser, server) {
  verdict.part = "second page";
  const other = tab(await browser.open(server.url));
  check(await other.shown(), "a second page shows the window");
  check(await t.d.until(`${NOTICE}.includes('another page')`),
    "the first page says that the window is shown on another page", await t.d.js(NOTICE));
  check(await t.d.js("document.getElementById('screen').inert") === true,
    "the parts under the notice cannot be used");
  await t.d.js("document.getElementById('notice-act').click()");
  check(await t.shown(), "its button brings the window back to the first page");
  check(await other.d.until(`${NOTICE}.includes('another page')`),
    "and the second page is then the one that says so", await other.d.js(NOTICE));
  check(other.page.errors.length === 0, "the second page threw nothing", other.page.errors.join("; "));
  await browser.closeTab(other.page);
  await t.watchEvents();
}

async function refusals(server) {
  verdict.part = "refusals";
  const own = { Authorization: `Bearer ${server.token}` };
  const noToken = await request(server.port, "GET", "/api/stream");
  check(noToken.status === 401, "the stream is refused without the token", `${noToken.status}`);
  const event = JSON.stringify({ page: 1, id: 1, kind: "click" });
  const eventNoToken = await request(server.port, "POST", "/api/event", {}, event);
  check(eventNoToken.status === 401, "an event is refused without the token", `${eventNoToken.status}`);
  const foreign = await request(server.port, "GET", "/", { Host: "attacker.example" });
  check(foreign.status === 403, "the page is refused to another host's name", `${foreign.status}`);
  const foreignEvent = await request(server.port, "POST", "/api/event",
    { ...own, Host: "attacker.example" }, event);
  check(foreignEvent.status === 403, "the token does not help a request naming another host",
    `${foreignEvent.status}`);
  const page = await request(server.port, "GET", "/");
  check(page.status === 200 && page.body.includes(`content="${POLICY}"`),
    "the page states its policy: nothing runs or loads but what its own server hands out",
    page.body.slice(0, 600));
  for (const answer of [noToken, eventNoToken, foreign, foreignEvent, page]) {
    check(!answer.body.includes(server.token), "an answer holds no token");
  }
}

async function accessibility(t, browser) {
  verdict.part = "accessibility";
  await planted(t.d.js);
  await accessible(t.d.js, "the panel, connected");
  check(await t.d.js("document.documentElement.lang === navigator.language"),
    "the page says the browser's language", await t.d.js("document.documentElement.lang"));
  verdict.part = "policy";
  await markupRunsNothing(t.d.js, t.page, browser);
  check(browser.blocked.length === 0, "the page does nothing its Content-Security-Policy refuses",
    browser.blocked.slice(0, 5).join(" | "));
}

// A program killed under its page: the page says so, and its parts cannot be used.
async function killed(browser) {
  verdict.part = "program killed";
  const server = await startPanel("killed");
  const t = tab(await browser.open(server.url));
  check(await t.shown(), "a second program shows its own window");
  const gone = new Promise((r) => server.child.on("exit", r));
  server.child.kill("SIGKILL");
  await gone;
  check(await t.d.until(`${NOTICE}.includes('stopped')`),
    "the page of a program that was killed says that the program has stopped", await t.d.js(NOTICE));
  check(await t.d.js("document.getElementById('screen').inert") === true,
    "and its parts cannot be used");
  check(t.page.errors.length === 0, "that page threw nothing", t.page.errors.join("; "));
  await browser.closeTab(t.page);
}

async function main() {
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });
  const server = await startPanel("panel");
  const ended = new Promise((r) => server.child.on("exit", (code) => r(code)));
  let browser = null;
  try {
    browser = await launch(browserBin, path.join(work, "browser"));
    await browser.page("Page.navigate", { url: server.url });
    const t = tab(browser.page);
    verdict.part = "start";
    check(await t.shown(), "the program's page shows its window");
    await t.watchEvents();
    await parts(t);
    await composition(t);
    await reloading(t, server);
    await secondPage(t, browser, server);
    await refusals(server);
    await accessibility(t, browser);
    check(browser.page.errors.length === 0, "the page threw nothing", browser.page.errors.join("; "));
    await killed(browser);
    // The last page of the first program goes: the program ends by itself, a grace time later.
    verdict.part = "end";
    check(server.child.exitCode === null, "the program runs while its page is open");
    await browser.page("Page.navigate", { url: "about:blank" });
    const code = await Promise.race([ended, wait(60000).then(() => "still running")]);
    check(code === 0, "the program ends by itself once its last page has gone", `${code}`);
  } finally {
    if (browser) await browser.close();
    server.child.kill("SIGKILL");
  }
}

main().then(() => {
  sectionTimes();
  console.log(verdict.failed === 0 ? "RESULT: ALL PASS" : `RESULT: SOME FAILED (${verdict.failed})`);
  process.exit(verdict.failed === 0 ? 0 : 1);
}, (e) => {
  console.log(`FAIL kspanel page: the run ended early: ${e.stack || e.message}`);
  console.log("RESULT: SOME FAILED (1)");
  process.exit(1);
});
