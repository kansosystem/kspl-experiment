// ksagent's chat page, driven in a headless Chromium along the whole path a question takes: the
// page appends it to the ask file, `ksagent watch` (started by the opener with `--show`) asks a
// stand-in model server, the answer grows in the live file, and the checked answer replaces it.
// The cases: each control's name, the regions and Tab's order, read from the browser's
// accessibility tree, and what axe-core finds, empty and with an answer; the Markdown reader
// alone, on usual and on hostile text; asking; the answer growing; the checked answer; a stopped
// answer; a model's answer holding markup, shown as text; Japanese,
// with an Excel source placed by its sheet and row;
// a save that meets another tab's write; a reload; a turn the reader cannot show; a question
// whose save is never answered, answered late, or lost while the person types on or opens
// another conversation; a list of conversations that comes late or not at all; Ask again pressed
// over and over; lines ksagent refuses; an answer ksagent could not record; and an ask file past
// its cap. Last, markup put into the page runs nothing, the built page's policy lists the hash
// of each of its scripts, and the page did nothing that policy refuses. The browser and its
// driver are ksmd's (`ksmd/tests/browser/`).
// A real input method is not driven: Enter during a Japanese composition is checked by review only.
// Usage: node tools/tests/chat_page.mjs <browser> <ksagent_chat.exe> <work folder> <chat.html>
import { spawnSync } from "child_process";
import fs from "fs";
import path from "path";
import { accessible, planted } from "../../ksmd/tests/browser/axe.mjs";
import { launch } from "../../ksmd/tests/browser/cdp.mjs";
import { SHIFT, driver, verdict, wait, waitFor } from "../../ksmd/tests/browser/drive.mjs";
import { markupRunsNothing, policyListsItsScripts } from "../../ksmd/tests/browser/policy.mjs";
import { started } from "../../ksmd/tests/browser/started.mjs";
import { sectionTimes } from "../../ksmd/tests/browser/times.mjs";
import { place, standIn } from "./chat_support.mjs";

const [browserBin, opener, work, pageFile] = process.argv.slice(2);
const check = (ok, what, detail = "") => verdict.check(ok, what, detail);

const LEAVE = "# Leave\n\nA new employee receives 10 days of paid leave\nafter six months of work.\n";
const KYUKA = "# 休暇規程\n\n第3条 年次有給休暇は、入社6か月後に10日付与する。\n";

// What the stand-in answers, by the words of the question: the text, its sources, and the
// milliseconds between two pieces of the stream. The first that matches answers.
const REPLIES = [
  // The case that asks this checks only that an answer comes, so it is not paced.
  { when: "once more", ms: 0, text: "**10 days** of paid leave.",
    sources: [{ path: "rules/leave.md", from_line: 3, to_line: 3,
      quote: "receives 10 days of paid leave" }] },
  { when: "paid leave", ms: 120, text: "**10 days** of paid leave.\n\n- after six months\n" +
    "- unused days carry over\n\n| Kind | Days |\n| -- | --: |\n| Paid | 10 |",
    sources: [{ path: "rules/leave.md", from_line: 3, to_line: 4,
      quote: "receives 10 days of paid leave" }] },
  { when: "slowly", ms: 250, text: "This answer takes a long time to write. ".repeat(40),
    sources: [] },
  { when: "markup", ms: 20, text: "Look: <script>window.pwned = 1</script> and " +
    "<img src=x onerror=\"window.pwned = 2\"> and [bad](javascript:window.pwned=3) and " +
    "[good](https://example.com/) and ![picture](https://example.com/p.png)", sources: [] },
  { when: "recorded", ms: 120, text: "This answer will not be recorded. ".repeat(4), sources: [] },
  { when: "有給休暇", ms: 60, text: "入社6か月後に**10日**です。",
    sources: [{ path: "規程/休暇.md", from_line: 3, to_line: 3, quote: "入社6か月後に10日付与する" },
      // Line 8 of the Excel file's view is row 9: row 8 is empty.
      { path: "規程/leave.xlsx", from_line: 8, to_line: 8, quote: "始業時刻 | 09:00" }] },
];

// Starts the launcher with `--show`, and reads the URL it prints (`started.mjs`). A launcher that
// printed no URL is ended, with what it started, before the failure is told.
async function startOpener(exe, root, modelPort) {
  const { child, url, base } = await started(exe,
    ["--show", `--dir=${root}`, "--model-file=", `--port=${modelPort}`],
    path.join(work, "opener.log"), { detached: true }, stopTree);
  child.url = url;
  child.base = base;
  return child;
}

// Ends the launcher and what it started: ksagent's server and `ksagent watch`. **On Windows, by the process
// tree** (`taskkill /T`): a process group cannot be signalled there, and a program left running
// keeps its copy under the work folder locked, so the next run cannot remove it.
function stopTree(child) {
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/T", "/F", "/PID", String(child.pid)], { stdio: "ignore" });
    return;
  }
  try { process.kill(-child.pid, "SIGTERM"); } catch (_) { /* already gone */ }
}

// What a request that the local server never answers meets, put into the page before each case
// that needs it (a reload takes it away). The page gives each request 15 s (`WAIT_MS` in
// lib/kssrv/page/client.js). `window.unanswered(how)` ends such a request after 300 ms, so a check
// need not wait 15 s. It ends only where the page gave the request a limit: a request with none
// never ends, as on the page. `window.limits` holds each limit the page asked for.
// Caution: **Cut only the request made to go unanswered; every other one keeps the page's 15 s.**
// When the cut held for every request, one read answered in over 300 ms on a loaded runner failed
// too. The page then never sent the save after it, and the late save's checks failed.
// `window.slowly(fetch)` makes each request about an ask file answer after 400 ms, so that
// mistake fails every run, not only on a loaded runner.
const UNANSWERED = `(() => {
  if (window.unanswered) return;
  const plain = AbortSignal.timeout;
  const given = new WeakSet();
  window.limits = new Set();
  AbortSignal.timeout = (ms) => {
    window.limits.add(ms);
    const signal = plain.call(AbortSignal, ms);
    given.add(signal);
    return signal;
  };
  window.unanswered = (how) => new Promise((_, no) => {
    if (!given.has(how.signal)) return;
    const cut = plain.call(AbortSignal, 300);
    cut.addEventListener("abort", () => no(cut.reason));
  });
  window.slowly = (fetch) => (url, how = {}) => (String(url).includes("ask.jsonl") ?
    new Promise((done) => setTimeout(done, 400)).then(() => fetch(url, how)) : fetch(url, how));
})()`;

const RENDER_CASES = [
  ["**bold** and *em* and `code`", "<p><strong>bold</strong> and <em>em</em> and <code>code</code></p>"],
  ["2 * 3 * 4 and snake_case_name", "<p>2 * 3 * 4 and snake_case_name</p>"],
  ["line one\nline two", "<p>line one<br>line two</p>"],
  ["- a\n- b\n  - c", "<ul><li>a</li><li>b<ul><li>c</li></ul></li></ul>"],
  ["1. one\n2. two", "<ol><li>one</li><li>two</li></ol>"],
  ["## About C#\n\n## Closed ##\n\n# #", "<h4>About C#</h4><h4>Closed</h4><h3></h3>"],
  ["# Title\n\ntext", "<h3>Title</h3><p>text</p>"],
  ["| A | B |\n| -- | --: |\n| 1 | 2 |", "<table><thead><tr><th>A</th><th style=\"text-align: right;\">B" +
    "</th></tr></thead><tbody><tr><td>1</td><td style=\"text-align: right;\">2</td></tr></tbody></table>"],
  ["```js\nlet a = 1;", "<pre><code>let a = 1;</code></pre>"],
  ["<b>x</b> & <script>y</script>", "<p>&lt;b&gt;x&lt;/b&gt; &amp; &lt;script&gt;y&lt;/script&gt;</p>"],
  ["[a](javascript:alert(1)) [b](https://x.test/) <https://y.test/>",
    "<p>a <a href=\"https://x.test/\" rel=\"noopener noreferrer\" target=\"_blank\">b</a> " +
    "<a href=\"https://y.test/\" rel=\"noopener noreferrer\" target=\"_blank\">https://y.test/</a></p>"],
  ["![p](https://x.test/p.png)", "<p><a href=\"https://x.test/p.png\" rel=\"noopener noreferrer\" " +
    "target=\"_blank\">p</a></p>"],
  ["- [x] done\n- [ ] open", "<ul><li>☑ done</li><li>☐ open</li></ul>"],
  ["> quoted\n> more", "<blockquote><p>quoted<br>more</p></blockquote>"],
  ["**half", "<p>**half</p>"],
  ["1. one\n   - sub", "<ol><li>one<ul><li>sub</li></ul></li></ol>"],
  ["| A | B |\n| -- | -- |\n| 1", "<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr>" +
    "<td>1</td><td></td></tr></tbody></table>"],
  // A table right under a line of text, and code in a numbered step, as models write them.
  ["Here:\n| A |\n| -- |\n| 1 |", "<p>Here:</p><table><thead><tr><th>A</th></tr></thead><tbody><tr>" +
    "<td>1</td></tr></tbody></table>"],
  ["1. Run:\n   ```py\n   def f():\n       return 1\n   ```",
    "<ol><li>Run:<pre><code>def f():\n    return 1</code></pre></li></ol>"],
  ["***both*** and *a **b** c* and **a *b***", "<p><strong><em>both</em></strong> and <em>a <strong>b</strong> c</em>" +
    " and <strong>a <em>b</em></strong></p>"],
  ["有給は**10日**です。\n- 一\n- 二", "<p>有給は<strong>10日</strong>です。</p><ul><li>一</li><li>二</li></ul>"],
];

// Text a hostile or runaway model can write, each of which must read throwing nothing, in at most
// HEAVY_FACTOR times the steps of plain text of the same length: marks that never close, deep
// quotes, brackets and parentheses that never close, a list with many blank lines, emphasis
// nested deep, and a table as wide as it is long. **The steps are counted, not timed**: the
// browser counts each block of the reader's code it runs (`markdownSteps`). A count is the same
// on every machine; a read that grows with the square of the length takes thousands of times more.
const HEAVY_FACTOR = 10; // the worst case today takes 2.3 times; the square, hundreds of times
const HEAVY = [
  ["unmatched marks", "\"*a \".repeat(33000)"],
  ["20,000 quote marks", "\">\".repeat(20000) + \" x\""],
  ["open brackets", "\"[\".repeat(30000) + \"x\""],
  ["open link targets", "\"[a](\".repeat(20000)"],
  ["blank lines in a list", "\"- a\\n\" + \"\\n\".repeat(30000) + \"  b\""],
  ["deep emphasis", "\"*_\".repeat(10000) + \"x\" + \"_*\".repeat(10000)"],
  ["a table as wide as it is long", "\"|\".repeat(3000) + \"\\n-|\\n\" + \"|\\n\".repeat(3000)"],
];

// The steps the Markdown reader takes to read and show `expr`'s text: each block of its code that
// runs counts one, as the browser's precise coverage counts them; null where the read throws.
// **Only the reader's own script is counted**, found by its function `blocks`: the page's timers
// run in the other script meanwhile. The work inside the engine (a pattern, a slice) is not seen.
// Caution: **Start the counting before the page loads.** A function compiled before it starts is
// counted only as a whole, so a loop inside it counts nothing.
async function markdownSteps(page, d, expr) {
  await page("Profiler.takePreciseCoverage"); // empties the counts
  const ok = await d.js("(() => { const md = ksagentMarkdown; " +
    `try { md.render(md.parse(${expr}), document.createElement('div')); return true; } ` +
    "catch (e) { return false; } })()");
  const { result } = await page("Profiler.takePreciseCoverage");
  const reader = result.find((sc) => sc.functions.some((f) => f.functionName === "blocks"));
  if (!ok || !reader) return null;
  let steps = 0;
  for (const f of reader.functions) for (const r of f.ranges) steps += r.count;
  return steps;
}

// The controls a key can reach that a screen reader cannot name, as `role:name`, from the
// browser's own accessibility tree. **A name taken from a placeholder counts as none**: the
// placeholder goes once text is typed, and not every screen reader reads it as a name.
async function unnamed(page) {
  const { nodes } = await page("Accessibility.getFullAXTree");
  const focusable = (n) => (n.properties || []).some((p) => p.name === "focusable" && p.value.value);
  const named = (n) => {
    const name = n.name || {};
    const used = (name.sources || []).find((s) => s.value && !s.superseded);
    return typeof name.value === "string" && name.value.trim() !== "" &&
      !(used && used.type === "placeholder");
  };
  return nodes.filter((n) => !n.ignored && focusable(n) && !named(n))
    .map((n) => `${n.role ? n.role.value : "?"}:${n.name ? n.name.value : ""}`);
}

// The nodes of the given roles, as `role:name`. A list styled without bullets, and a turn, are
// found by these roles: **a `<section>` without a name is no region**, so a turn needs its own.
async function withRoles(page, roles) {
  const { nodes } = await page("Accessibility.getFullAXTree");
  return nodes.filter((n) => !n.ignored && n.role && roles.includes(n.role.value))
    .map((n) => `${n.role.value}:${n.name ? n.name.value : ""}`);
}

// The landmarks and live regions a screen reader can go to, as `role:name:live`.
async function regions(page) {
  const { nodes } = await page("Accessibility.getFullAXTree");
  const live = (n) => ((n.properties || []).find((p) => p.name === "live") || { value: {} }).value.value;
  return nodes.filter((n) => !n.ignored && n.role &&
    ["navigation", "main", "log", "alert"].includes(n.role.value))
    .map((n) => `${n.role.value}:${n.name ? n.name.value : ""}:${live(n) || ""}`);
}

async function main() {
  verdict.part = "chat page";
  const root = path.join(work, "folder");
  fs.mkdirSync(path.join(root, "rules"), { recursive: true });
  fs.mkdirSync(path.join(root, "規程"), { recursive: true });
  fs.writeFileSync(path.join(root, "rules/leave.md"), LEAVE);
  fs.writeFileSync(path.join(root, "規程/休暇.md"), KYUKA);
  fs.copyFileSync(new URL("../../ksagent/tests/office_data/leave.xlsx", import.meta.url),
    path.join(root, "規程/leave.xlsx"));
  const model = await standIn({ replies: REPLIES });
  const child = await startOpener(place(opener, work), root, model.port);
  const disk = (f) => { try { return fs.readFileSync(path.join(root, f), "utf8"); } catch (_) { return ""; } };
  // From here the launcher runs, so every way out ends it, a browser that fails to start included.
  let browser = null;
  try {
    browser = await launch(browserBin, path.join(work, "browser"));
    const d = driver(browser.page);
    // **The page's words follow the browser's language** (`ja` in `ksagent/page/chat.html`), and
    // these checks read the English ones. A browser takes its language from the OS: on a Japanese
    // Windows every badge and note came out in Japanese. So the language is set here.
    const { userAgent } = await browser.page("Browser.getVersion");
    await browser.page("Emulation.setUserAgentOverride", { userAgent, acceptLanguage: "en-US" });
    await browser.page("Profiler.enable");
    await browser.page("Profiler.startPreciseCoverage", { callCount: true, detailed: true });
    await browser.page("Page.navigate", { url: child.url });
    check(await d.until("document.documentElement.dataset.chat === 'ready'"), "the page gets ready");
    check(await d.js("navigator.language") === "en-US", "the page reads its language as English",
      await d.js("navigator.language"));
    const name = await d.js("new URLSearchParams(location.search).get('chat')");
    check(/^chat-\d{8}-\d{6}$/.test(name || ""), "an empty folder opens a new conversation", name);

    // **A person who cannot see the page, or uses no mouse, can still ask.**
    await browser.page("Accessibility.enable");
    const nameless = await unnamed(browser.page);
    check(nameless.length === 0, "each control a key reaches has a name", nameless.join(" "));
    const found = await regions(browser.page);
    check(["navigation:Conversations:", "main::", "log::polite", "alert::assertive"]
      .every((r) => found.includes(r)),
      "the conversations, the main part, the log of turns and the notice are each a region",
      found.join(" "));
    const lists = await withRoles(browser.page, ["list"]);
    check(lists.length === 1, "the conversations are a list",
      lists.join(" "));
    // What a check written by hand would miss, found by axe-core (`ksmd/tests/browser/axe.mjs`):
    // first that it finds a planted fault, then that it finds none in the empty conversation.
    await planted(d.js);
    await accessible(d.js, "an empty conversation");
    // Tab from the page's first control reaches the box to ask in, then Ask, in that order.
    await d.js("document.getElementById('new').focus()");
    const stops = ["new"];
    for (let k = 0; k < 10 && stops[stops.length - 1] !== "send"; k++) {
      await d.press("Tab");
      stops.push(await d.js("document.activeElement.id || document.activeElement.tagName"));
    }
    check(stops.indexOf("text") >= 0 && stops.indexOf("send") === stops.indexOf("text") + 1,
      "Tab reaches the box to ask in, then Ask", stops.join(" "));
    await d.press("Tab", SHIFT);
    check(await d.js("document.activeElement.id") === "text", "Shift+Tab goes back to the box",
      await d.js("document.activeElement.id"));

    for (const [text, want] of RENDER_CASES) {
      const got = await d.js(`ksagentMarkdown.render(ksagentMarkdown.parse(${JSON.stringify(text)}), ` +
        "document.createElement('div')).innerHTML");
      check(got === want, `Markdown read: ${JSON.stringify(text)}`, got);
    }
    for (const [what, expr] of HEAVY) {
      const plainOf = `'plain text '.repeat(Math.ceil((${expr}).length / 11)).slice(0, (${expr}).length)`;
      const hostile = await markdownSteps(browser.page, d, expr);
      const plain = await markdownSteps(browser.page, d, plainOf);
      check(hostile !== null && plain > 0 && hostile <= HEAVY_FACTOR * plain,
        `hostile Markdown reads in step with plain text, throwing nothing: ${what}`,
        hostile !== null ? `${hostile} steps, plain text ${plain} steps` : "it threw");
    }
    await browser.page("Profiler.stopPreciseCoverage");
    check(await d.js("ksagentMarkdown.render(ksagentMarkdown.parse('> '.repeat(12) + 'x'), " +
      "document.createElement('div')).querySelectorAll('blockquote').length") === 8,
      "quotes nest 8 deep, and the rest reads as text");
    // A table's columns stop at MAX_COLUMNS in `ksagent/page/markdown.js`: a row has that many cells.
    const columns = (n) => d.js("(() => { const md = ksagentMarkdown; " +
      `const s = '|' + ' a |'.repeat(${n}) + '\\n|' + ' - |'.repeat(${n}) + '\\n| 1 |'; ` +
      "const t = md.render(md.parse(s), document.createElement('div')).querySelector('table'); " +
      "return t ? t.rows[1].cells.length : 0; })()");
    check(await columns(64) === 64, "a table of 64 columns is a table, its short row filled out",
      await columns(64));
    check(await columns(65) === 0, "a header of 65 columns reads as text", await columns(65));

    // **A check of what the page shows waits for it** (`d.until`): the page reads its files on its
    // own beat, so a reading taken once can fall before the change it checks. What holds only for
    // a moment, as the growing answer, is read in the same evaluation that sees the moment.
    const turn = (n) => `document.querySelectorAll('.turn')[${n}]`;
    const stateOf = (n) => `(${turn(n)} || {dataset: {}}).dataset.state`;
    async function ask(text) {
      await d.js("document.getElementById('text').focus()");
      await browser.page("Input.insertText", { text });
      await d.press("Enter");
    }

    // Asking, the answer growing, then the checked answer in its place.
    await ask("How much paid leave does a new employee get?");
    check(await d.until(`${stateOf(0)} === 'writing' && ${turn(0)}.querySelector('.unchecked') !== null &&
      (window.badgeWriting = ${turn(0)}.querySelector('.badge').textContent) !== null`),
      "the answer grows on the page while it is written", await d.js(stateOf(0)));
    check(await d.js("window.badgeWriting") === "Being written: sources not checked yet",
      "the growing answer says it is not checked", await d.js("window.badgeWriting"));
    check(await d.until(`${stateOf(0)} === 'checked'`), "the checked answer replaces it",
      await d.js(stateOf(0)));
    check(await d.until(`(() => { const t = ${turn(0)};
      return t.querySelector('.md strong').textContent === '10 days' &&
        t.querySelectorAll('.md li').length === 2 && t.querySelector('.md table') !== null &&
        t.querySelector('.sources code').textContent === 'rules/leave.md' &&
        t.querySelector('.unchecked') === null && t.querySelector('.badge').textContent === 'Sources checked'; })()`),
      "it shows bold text, a list, a table and its checked source, and nothing unchecked");
    await accessible(d.js, "a checked answer, with its table and its source");
    const turns = await withRoles(browser.page, ["article"]);
    check(turns.includes("article:How much paid leave does a new employee get?"),
      "a turn is an article, named by its question", turns.join(" "));
    const ask0 = disk(`${name}.ask.jsonl`);
    check(/"type":"question","id":"[0-9a-f-]{36}","text":"How much paid leave/.test(ask0),
      "the question stands in the ask file the page wrote", ask0);

    // A stopped answer.
    await ask("Answer this slowly, please");
    check(await d.until(`${stateOf(1)} === 'writing' && ${turn(1)}.querySelector('.unchecked') !== null`,
      15000), "a second answer starts growing", await d.js(stateOf(1)));
    // **The growth is checked on this long answer**, whose text streams for most of a minute: the
    // first one's text is done within seconds, so on a loaded machine both readings could fall
    // after its end. And it waits for the growth rather than for a fixed time.
    const grown = `(${turn(1)}.querySelector('.unchecked') || {textContent: ''}).textContent.length`;
    const first = await d.js(grown);
    check(await d.until(`${grown} > ${first}`, 15000), "the growing text gets longer",
      `${first} then ${await d.js(grown)}`);
    // **Stop stays one button while the answer grows**, and every press of it is a click. Built
    // again each second, a press whose release met the new button was no click, and the focus on
    // it was lost. Each click is counted, and held back so it stops nothing. The text part gets a
    // fixed height here, so the button stands still under the pointer while the text grows.
    // Caution: **Scroll the log to its end at once, as the page's next draw would.** The fixed
    // height makes the log longer. Left as it was, the next draw scrolled the button 30 px away
    // between a press and its release, and that press was no click.
    await d.js(`(() => {
      const style = document.head.appendChild(document.createElement("style"));
      style.id = "still";
      style.textContent = '.turn[data-id="${await d.js(`${turn(1)}.dataset.id`)}"] .part ' +
        "{ height: 12rem; overflow: hidden; }";
      const log = document.getElementById("log");
      log.scrollTop = log.scrollHeight;
      window.stopButton = ${turn(1)}.querySelector(".actions button");
      window.stopClicks = 0;
      window.countStop = (e) => {
        const b = e.target.closest && e.target.closest(".actions button");
        if (b && b.textContent === "Stop") { window.stopClicks++; e.stopPropagation(); }
      };
      document.addEventListener("click", window.countStop, true);
    })()`);
    const PRESSES = 16;
    const drawnBefore = await d.js(grown);
    const top = "Math.round(window.stopButton.getBoundingClientRect().top)";
    const topBefore = await d.js(top);
    for (let k = 0; k < PRESSES; k++) {
      const [x, y] = await d.js("(() => { const r = window.stopButton.getBoundingClientRect(); " +
        "return [r.left + r.width / 2, r.top + r.height / 2]; })()");
      const press = { x, y, button: "left", clickCount: 1 };
      await browser.page("Input.dispatchMouseEvent", { type: "mousePressed", ...press });
      // A fixed wait, on purpose: each press is held a while, as a hand holds it.
      await wait(150);
      await browser.page("Input.dispatchMouseEvent", { type: "mouseReleased", ...press });
      await wait(100);
    }
    check(await d.js(top) === topBefore, "Stop stands still under the pointer through the presses",
      `top ${topBefore} then ${await d.js(top)}`);
    check(await d.js(grown) > drawnBefore && await d.js("window.stopClicks") === PRESSES &&
      await d.js(`window.stopButton === ${turn(1)}.querySelector(".actions button")`),
      `each of ${PRESSES} presses on Stop while the answer grows is a click on the same button`,
      `${await d.js("window.stopClicks")} clicks; text ${drawnBefore} then ${await d.js(grown)}`);
    await d.js("window.stopButton.focus(); window.stopClicks = 0");
    const focusedAt = await d.js(grown);
    check(await d.until(`${grown} > ${focusedAt} && document.activeElement === window.stopButton`,
      15000), "the focus stays on Stop while the answer grows", await d.js("document.activeElement.tagName"));
    const namelessThen = await unnamed(browser.page);
    check(namelessThen.length === 0, "each control a key reaches has a name while answers are shown",
      namelessThen.join(" "));
    await d.press("Enter");
    check(await d.until("window.stopClicks === 1", 5000), "Enter then presses that Stop",
      await d.js("window.stopClicks"));
    await d.js(`document.removeEventListener("click", window.countStop, true);
      document.getElementById("still").remove()`);
    // **A stop whose save gets no answer must not promise a resend**: the page sends it once. The
    // first press's save never reaches the server; the second reaches it, but its answer never
    // comes back. Each ends after 300 ms (`UNANSWERED`), so the check need not wait the page's 15 s.
    const stopNotice = "document.getElementById('notice').textContent";
    await d.js(UNANSWERED);
    await d.js(`(() => {
      window.stopFetch = window.fetch;
      const plain = window.slowly(window.stopFetch);
      window.fetch = (url, how = {}) => {
        if (how.method !== "PUT") return plain(url, how);
        if (window.stopPut === "late") plain(url, { ...how, signal: undefined });
        return window.unanswered(how);
      };
      window.stopPut = "drop";
    })()`);
    await d.js(`${turn(1)}.querySelector('.actions button').click()`);
    check(await d.until(`${stopNotice}.includes('stop may not be saved')`, 15000),
      "a stop whose save gets no answer says it may not be saved", await d.js(stopNotice));
    check((await d.js(stopNotice)).includes("press Stop again") &&
      !(await d.js(stopNotice)).includes("asks again"),
      "it says to press Stop again, and promises no resend the page does not make", await d.js(stopNotice));
    check(await d.js(stateOf(1)) === "writing", "the answer goes on", await d.js(stateOf(1)));
    await d.js(`window.stopPut = "late"; ${turn(1)}.querySelector('.actions button').click()`);
    check(await d.until(`${stateOf(1)} === 'stopped'`, 15000), "Stop ends it, and it shows as stopped",
      await d.js(stateOf(1)));
    check(await d.until(`!${stopNotice}.includes('may not be saved')`, 15000),
      "once the stop stands in the ask file, the notice clears", await d.js(stopNotice));
    await d.js("window.fetch = window.stopFetch");
    check(await d.until(`(() => { const t = ${turn(1)};
      return t.querySelector('.badge').textContent === 'Stopped' && t.querySelector('.sources') === null &&
        t.querySelector('.unchecked') !== null; })()`, 15000),
      "a stopped answer shows its partial text as unchecked, and no source",
      await d.js(`${turn(1)}.textContent`));
    // The page shows it stopped from the live file, before ksagent records it.
    const stoppedRecord = () => disk(`${name}.chat.jsonl`).includes("\"state\":\"stopped\"") &&
      disk(`${name}.chat.jsonl`).includes("stopped on the page");
    check(await waitFor(stoppedRecord), "the chat file records it as stopped",
      disk(`${name}.chat.jsonl`));

    // A model's answer holding markup stays text.
    await ask("Show some markup");
    check(await d.until(`${stateOf(2)} === 'unverified'`), "an answer with no source is unverified",
      await d.js(stateOf(2)));
    check(await d.until(`(() => { const t = ${turn(2)};
      return t.querySelector('script, img, iframe') === null && window.pwned === undefined &&
        t.querySelector('a[href^="javascript"]') === null &&
        t.querySelector('a[href="https://example.com/"]') !== null &&
        t.querySelector('a[href="https://example.com/p.png"]') !== null &&
        t.querySelector('.md').textContent.includes('<script>window.pwned = 1</script>') &&
        t.querySelector('.md').textContent.includes('onerror'); })()`),
      "a <script> and an <img onerror> stay text, a javascript: link is no link, nothing ran");

    // Japanese.
    await ask("有給休暇は何日ですか?");
    check(await d.until(`${stateOf(3)} === 'checked'`), "a Japanese question gets a checked answer",
      await d.js(stateOf(3)));
    check(await d.until(`${turn(3)}.querySelector('.q').textContent === '有給休暇は何日ですか?' &&
      ${turn(3)}.querySelector('.md strong').textContent === '10日'`),
      "the Japanese question and answer show as written", await d.js(`${turn(3)}.textContent`));
    const excelSource = `(${turn(3)}.querySelectorAll('.sources li')[1] || {textContent: ''}).textContent`;
    check(await d.until(`${excelSource}.startsWith('規程/leave.xlsx sheet 規程一覧, row 9')`),
      "an Excel source shows the sheet and row Excel shows, not the view's line",
      await d.js(excelSource));
    check(disk(`${name}.chat.jsonl`).includes("\"lang\":\"ja\""), "the chat file records its language");

    // A save that meets another tab's write: just before the page's write goes out, a write of
    // its own, as another tab's, adds a record. The page's write is then refused (409), so it
    // reads the file again and appends again.
    await d.js(`(() => {
      const plain = window.fetch;
      window.fetch = async (url, how = {}) => {
        if (how.method === "PUT" && !window.otherTab) {
          window.otherTab = "wrote";
          const had = await (await plain(url, { headers: how.headers })).text();
          const put = await plain(url, { method: "PUT", headers: { Authorization: how.headers.Authorization },
            body: had + '{"type":"question","id":"other-tab","text":"Asked in another tab"}\\n' });
          const mine = await plain(url, how);
          window.otherTab = put.ok ? \`refused \${mine.status}\` : "failed";
          return mine;
        }
        return plain(url, how);
      };
    })()`);
    await ask("Asked while another tab writes");
    await d.until("document.querySelectorAll('.turn').length >= 6");
    const bothAsked = () => disk(`${name}.ask.jsonl`).includes("other-tab") &&
      disk(`${name}.ask.jsonl`).includes("Asked while another tab writes");
    await waitFor(bothAsked);
    const asked = disk(`${name}.ask.jsonl`);
    check(await d.js("window.otherTab") === "refused 409" && bothAsked(),
      "the write that meets another tab's is refused, and both questions then stand in the file",
      `${await d.js("window.otherTab")}: ${asked}`);

    // A reload shows the conversation again.
    check(await d.reload("document.documentElement.dataset.chat === 'ready'"), "the page reloads");
    check(await d.until(`${stateOf(0)} === 'checked' && ${stateOf(1)} === 'stopped' && ` +
      `${stateOf(3)} === 'checked'`), "after a reload each turn shows as it ended");

    // A turn the reader cannot show says so, and the page goes on answering.
    const count = () => d.js("document.querySelectorAll('.turn').length");
    const broke = await count();
    await d.js("window.plainParse = ksagentMarkdown.parse; " +
      "ksagentMarkdown.parse = () => { throw new Error('the reader broke'); }");
    await ask("Ask while the reader breaks");
    check(await d.until(`${stateOf(broke)} === 'failed' && ` +
      `${turn(broke)}.textContent.includes('cannot be shown: the reader broke')`),
      "a turn whose reading throws says it cannot be shown", await d.js(stateOf(broke)));
    await d.js("ksagentMarkdown.parse = window.plainParse");
    await ask("How much paid leave, once more?");
    check(await d.until(`${stateOf(broke + 1)} === 'checked'`),
      "the page goes on: the next question is answered", await d.js(stateOf(broke + 1)));
    const oneLine = `${turn(broke + 1)}.querySelector('.sources li').textContent`;
    check((await d.js(oneLine)).startsWith("rules/leave.md line 3receives"),
      "a source of one line names it alone, as the console does", await d.js(oneLine));

    // A request the local server takes and never answers ends at the page's time limit, the page
    // says so, and the next look that gets through clears the notice. Such a request ends after
    // 300 ms here (`UNANSWERED`), so the check need not wait the page's 15 s; the limit the page
    // asked for is recorded. A request with no limit would never end, and the notice would never come.
    const notice = "document.getElementById('notice').textContent";
    await d.js(UNANSWERED);
    await d.js(`(() => {
      const plain = window.fetch;
      window.limits.clear();
      window.fetch = (url, how = {}) => (window.hang && String(url).startsWith("/api/stat") ?
        window.unanswered(how) : plain(url, how));
      window.hang = true;
    })()`);
    check(await d.until(`${notice}.includes('did not answer within 15 seconds')`),
      "a request the local server never answers ends, and the page says so", await d.js(notice));
    check(await d.js("[...window.limits].join()") === "15000", "every request asks for a 15 s limit",
      await d.js("[...window.limits].join()"));
    await d.js("window.hang = false");
    check(await d.until(`!${notice}.includes('did not answer')`),
      "the next look that gets through clears the notice", await d.js(notice));

    // A question whose save the local server never answers. **Its text must not be lost**, the
    // notice must not promise a resend the page does not make, and asking it again must write it
    // once. `window.put` sets what the page's save meets: "drop" never reaches the server, "late"
    // reaches it but its answer never comes back, as when the server is slow. Each ends after
    // 300 ms, as above; every request about the ask file that gets an answer takes 400 ms.
    const box = "document.getElementById('text').value";
    const times = (text) => disk(`${name}.ask.jsonl`).split(text).length - 1;
    await d.js(UNANSWERED);
    await d.js(`(() => {
      window.plainFetch = window.fetch;
      const plain = window.slowly(window.plainFetch);
      window.fetch = (url, how = {}) => {
        if (how.method === "PUT" && window.put === "drop") return window.unanswered(how);
        if (how.method === "PUT" && window.put === "late") {
          plain(url, { ...how, signal: undefined });
          return window.unanswered(how);
        }
        return window.hang && String(url).startsWith("/api/stat") ? window.unanswered(how) :
          plain(url, how);
      };
      window.put = "drop";
    })()`);
    // **Count the turns only once the page shows every question the ask file holds.** Read while
    // the page still drew the turns of the looks before, under a full run's load, the count was
    // short, and the three questions below then seemed to show more than once.
    const questionsSaved = () => new Set(disk(`${name}.ask.jsonl`).split("\n").map((line) => {
      try { const r = JSON.parse(line); return r && r.type === "question" ? r.id : null; } catch (_) { return null; }
    }).filter((id) => id !== null)).size;
    check(await d.until(`document.querySelectorAll('.turn').length === ${questionsSaved()}`),
      "before the lost saves, the page shows a turn for each question in the ask file", await count());
    const before = await count();
    await ask("A question whose save is lost");
    check(await d.until(`${notice}.includes('may not be saved')`),
      "a save that is never answered says the question may not be saved", await d.js(notice));
    check(!(await d.js(notice)).includes("asks again"), "it promises no resend the page does not make",
      await d.js(notice));
    check(await d.js(box) === "A question whose save is lost", "the question is back in the text box",
      await d.js(box));
    await d.js("window.put = ''; document.getElementById('text').focus()");
    await d.press("Enter");
    check(await d.until(`!${notice}.includes('may not be saved') && ${box} === ''`),
      "asked again, it is saved, and the notice clears", await d.js(notice));
    check(await waitFor(() => times("A question whose save is lost") === 1),
      "the ask file holds it once", disk(`${name}.ask.jsonl`));
    // The save reaches the file late: the page sees it there, empties the box and clears the
    // notice, and writes nothing more.
    await d.js("window.put = 'late'");
    await ask("A question saved late");
    check(await d.until(`!${notice}.includes('may not be saved') && ${box} === '' && ` +
      `document.querySelectorAll('.turn').length === ${before + 2}`),
      "a save that reaches the file late shows as saved, and the notice clears", await d.js(notice));
    // Asked again before the page sees the late save (its looks hang meanwhile): written once.
    await d.js("window.hang = true");
    await ask("A question saved late, asked again");
    check(await d.until(`${notice}.includes('may not be saved')`),
      "the second late save says it may not be saved", await d.js(notice));
    await d.js("window.put = ''");
    check(await waitFor(() => times("A question saved late, asked again") === 1),
      "the late save reaches the file", disk(`${name}.ask.jsonl`));
    check(await d.js(box) === "A question saved late, asked again",
      "the page has not seen it yet, so the question is still in the text box", await d.js(box));
    await d.js("document.getElementById('text').focus()");
    await d.press("Enter");
    check(await d.until(`${box} === ''`), "asking it again goes through", await d.js(box));
    await d.js("window.hang = false");
    check(await d.until(`!${notice}.includes('may not be saved') && !${notice}.includes('did not answer')`),
      "the notice clears", await d.js(notice));
    check(times("A question saved late, asked again") === 1,
      "a late save and the same question asked again are written once", disk(`${name}.ask.jsonl`));
    check(await d.until(`document.querySelectorAll('.turn').length === ${before + 3}`) &&
      questionsSaved() === before + 3, "each of the three questions shows once",
      `${await count()} turns, ${questionsSaved()} questions saved`);
    await d.js("window.fetch = window.plainFetch");

    // Lines ksagent passes over are named on the page with ksagent's own reasons.
    const askFile = path.join(root, `${name}.ask.jsonl`);
    const firstId = /"id":"([0-9a-f-]{36})"/.exec(disk(`${name}.ask.jsonl`))[1];
    fs.appendFileSync(askFile, [`{"type": "question", "id": "x y", "text": "A space"}`,
      `{"type": "question", "id": "e1", "text": "  "}`, `{"type": "stop", "id": "never"}`,
      `{"type": "edit", "id": "e2"}`, `{"type": "question", "id": "${firstId}", "text": "Again"}`,
      `{"type": "question", "id": "${"a".repeat(65)}", "text": "Long id"}`].join("\n") + "\n");
    const told = () => {
      const log = fs.readFileSync(path.join(work, "opener.log"), "utf8");
      const re = new RegExp(`${name}\\.ask\\.jsonl, (line \\d+: [^\\n]*?); that line is passed over`, "g");
      return [...new Set([...log.matchAll(re)].map((m) => m[1]))];
    };
    await waitFor(() => told().length >= 6);
    const said = told();
    // **The page reads the ask file on its own beat**, so it may name the lines after ksagent has.
    await d.until(`(() => { const n = document.getElementById('notice').textContent;
      return ${JSON.stringify(said)}.every((x) => n.includes(x)); })()`);
    const named = await d.js(notice);
    check(said.length === 6 && said.every((x) => named.includes(x)),
      "each line ksagent passes over is named on the page, in ksagent's words",
      `ksagent: ${said.join(" / ")}; page: ${named}`);
    check(await count() === broke + 5, "no line it passes over shows as a question");

    // An answer ksagent could not record shows as stopped, with why, and can be asked again.
    await ask("An answer that will not be recorded");
    const lost = broke + 5;
    check(await d.until(`${stateOf(lost)} === 'writing'`), "that answer starts growing");
    fs.appendFileSync(path.join(root, `${name}.chat.jsonl`), "{broken\n");
    check(await d.until(`${stateOf(lost)} === 'stopped'`),
      "once ksagent gives up recording it, the turn shows as stopped", await d.js(stateOf(lost)));
    check(await d.until(`(() => { const t = ${turn(lost)}; const n = t.querySelector('.notes');
      return n !== null && n.textContent.includes('could not record an answer') &&
        n.textContent.includes('not one JSON value') &&
        t.querySelector('.unchecked') !== null && t.querySelector('.actions button') !== null; })()`),
      "it says why, keeps its text unchecked, and offers Ask again", await d.js(`${turn(lost)}.textContent`));

    // Switching to another conversation while the old one's chat file is read. **The old
    // conversation's turns must not show in the new one**: the read that comes back late is
    // dropped. The page's read of the old chat file is held for 1.5 s.
    const otherAsk = path.join(root, "other.ask.jsonl");
    fs.writeFileSync(otherAsk, '{"type": "question", "id": "other-1", "text": "Asked in the other conversation"}\n');
    check(await d.reload("document.documentElement.dataset.chat === 'ready'"), "the page reloads with the other conversation listed");
    const shownIds = "[...document.querySelectorAll('.turn')].map((t) => t.dataset.id).join()";
    // The press of a conversation in the list, as an expression that is false where the list does
    // not hold it. **Two steps in one evaluation leave no time between them**, on any machine.
    const openChat = (chat) => "(() => { const a = [...document.querySelectorAll('#chats a')]" +
      `.find((x) => x.textContent === '${chat}'); if (a) a.click(); return Boolean(a); })()`;
    await d.until(`document.querySelectorAll('.turn').length === ${lost + 1}`);
    await d.js(`(() => {
      const plain = window.fetch;
      window.fetch = async (url, how = {}) => {
        if (window.slowChat && String(url) === "/api/file?path=${name}.chat.jsonl") {
          window.slowChat = false;
          window.slowHit = true;
          await new Promise((r) => setTimeout(r, 1500));
          const got = await plain(url, how);
          window.slowDone = Date.now();
          return got;
        }
        return plain(url, how);
      };
      window.slowChat = true;
    })()`);
    fs.appendFileSync(path.join(root, `${name}.chat.jsonl`),
      '{"type": "question", "id": "late-1", "text": "Recorded while the page switched"}\n');
    check(await d.until("window.slowHit === true"), "the page starts reading the old chat file");
    await d.js(openChat("other"));
    check(await d.until("window.slowDone !== undefined && Date.now() - window.slowDone > 2500"),
      "the held read comes back, and two looks pass");
    check(await d.js(shownIds) === "other-1",
      "the other conversation shows only its own turn", await d.js(shownIds));
    // **The list marks the conversation that is open**, though the list asked for the one opened
    // before it comes back last: the first list asked for here is held for 800 ms.
    await d.js(`(() => {
      const plain = window.fetch;
      window.fetch = async (url, how = {}) => {
        const got = await plain(url, how);
        if (String(url).startsWith("/api/list") && !window.listHeld) {
          window.listHeld = "held";
          await new Promise((r) => setTimeout(r, 800));
          window.listHeld = "back";
        }
        return got;
      };
    })()`);
    await d.js(`${openChat(name)}; ${openChat("other")}`);
    check(await d.until("window.listHeld === 'back'"), "the list asked for first comes back last");
    // The fixed wait proves that the late list changes nothing.
    await wait(300);
    const marked = "[...document.querySelectorAll('#chats a[aria-current]')].map((a) => a.textContent).join()";
    check(await d.js(marked) === "other" && await d.js("document.title") === "other - ksagent",
      "the list marks the conversation that is open", `${await d.js(marked)}, open: ${await d.js("document.title")}`);
    // A turn whose question goes from the files goes from the page too. Its stop comes with it, so
    // ksagent never takes it, and only the ask file holds it.
    fs.appendFileSync(otherAsk, '{"type": "question", "id": "other-2", "text": "Asked, then taken out"}\n' +
      '{"type": "stop", "id": "other-2"}\n');
    check(await d.until(`${shownIds} === "other-1,other-2"`), "a question added shows",
      await d.js(shownIds));
    fs.writeFileSync(otherAsk, '{"type": "question", "id": "other-1", "text": "Asked in the other conversation"}\n');
    check(await d.until(`${shownIds} === "other-1"`),
      "a question taken out of the ask file goes from the page", await d.js(shownIds));

    // With the local server gone, the notice says so once, though both a look and a save failed,
    // and New conversation still opens one, with no error left unhandled.
    await d.js("window.liveFetch = window.fetch; " +
      "window.fetch = () => Promise.reject(new TypeError('Failed to fetch'))");
    check(await d.until(`${notice}.includes('Failed to fetch')`),
      "with the server gone, the page says so", await d.js(notice));
    await ask("Asked while the server is gone");
    check(await d.until(`document.getElementById('text').value === 'Asked while the server is gone'`) &&
      (await d.js(notice)).split("\n").filter((l) => l.includes("Failed to fetch")).length === 1,
      "a save that fails too leaves one line saying so, and the question back in the text box",
      await d.js(notice));
    const errorsBefore = browser.page.errors.length;
    const oldTitle = await d.js("document.title");
    await d.js("document.getElementById('new').click()");
    check(await d.until(`document.title !== ${JSON.stringify(oldTitle)} && document.title.startsWith('chat-')`) && await d.until(`${notice}.includes('Failed to fetch')`),
      "New conversation opens one, and the notice still says the server is gone", await d.js(notice));
    // The fixed wait proves that no error comes late.
    await wait(500);
    check(browser.page.errors.length === errorsBefore, "New conversation leaves no error unhandled",
      browser.page.errors.slice(errorsBefore).join("; "));
    await d.js("window.fetch = window.liveFetch");
    check(await d.until(`${notice} === ''`),
      "once it answers, the new conversation says nothing of the save the old one lost", await d.js(notice));

    // An ask file past its cap is not answered, and the page says why.
    fs.writeFileSync(path.join(root, "big.ask.jsonl"),
      `{"type": "question", "id": "big1", "text": "${"x".repeat(1100000)}"}\n`);
    await browser.page("Page.navigate", { url: `${child.base}?chat=big` });
    check(await d.until("document.getElementById('notice').textContent.includes('larger than 1 MiB')"),
      "a conversation whose ask file is past its cap says so on the page",
      await d.js("document.getElementById('notice').textContent"));
    // The turns stand as they were asked, though the chat file holds a stopped one last.
    const line = (r) => `${JSON.stringify(r)}\n`;
    const question = (id) => line({ type: "question", id, text: `Asked as ${id}` });
    const answered = (id, state) => question(id) +
      line({ type: "answer", id, state, text: "", sources: [], removed: [], notes: [] });
    fs.writeFileSync(path.join(root, "order.chat.jsonl"),
      answered("gone", "not_found") + answered("a", "not_found") + answered("c", "not_found") + answered("b", "stopped"));
    fs.writeFileSync(path.join(root, "order.ask.jsonl"),
      question("a") + question("b") + question("c") + line({ type: "stop", id: "b" }));
    await browser.page("Page.navigate", { url: `${child.base}?chat=order` });
    check(await d.until(`${shownIds} === "gone,a,b,c"`),
      "the turns stand in the order they were asked", await d.js(shownIds));
    // A question sent just before the person opens another conversation stays in its own.
    await browser.page("Page.navigate", { url: `${child.base}?chat=left` });
    check(await d.until("document.documentElement.dataset.chat === 'ready'"), "a new conversation opens by its address");
    await d.js(UNANSWERED);
    await d.js("window.fetch = window.slowly(window.fetch.bind(window)); " +
      "document.getElementById('text').value = 'Asked in left'; " +
      "document.getElementById('ask').requestSubmit(); document.getElementById('new').click()");
    const left = path.join(root, "left.ask.jsonl");
    const askedIn = () => fs.readdirSync(root).filter((f) => f.endsWith(".ask.jsonl") &&
      fs.readFileSync(path.join(root, f), "utf8").includes("Asked in left"));
    check(await waitFor(() => askedIn().length > 0) && askedIn().join() === path.basename(left),
      "a question whose save outlasts its conversation on the page is saved in that conversation", askedIn().join());
    check(await d.until("[...document.querySelectorAll('#chats a')].some((a) => a.textContent === 'left')"),
      "once it is saved, that conversation stands in the list",
      await d.js("document.getElementById('chats').textContent"));

    // A save that is lost while the person types the next question. **What they typed stays**, and
    // the lost question comes back once the box is empty.
    await browser.page("Page.navigate", { url: `${child.base}?chat=lost` });
    check(await d.until("document.documentElement.dataset.chat === 'ready'"), "a conversation to lose saves in opens");
    await d.js(UNANSWERED);
    await d.js(`(() => {
      const plain = window.slowly(window.fetch.bind(window));
      window.fetch = (url, how = {}) => (window.lose && how.method === "PUT" ? window.unanswered(how) :
        plain(url, how));
      window.lose = true;
    })()`);
    const askedOf = (chat) => disk(`${chat}.ask.jsonl`).split("\n").filter((l) => l !== "")
      .map((l) => JSON.parse(l).text || JSON.parse(l).type).join("/");
    const send = (text) => `document.getElementById('text').value = '${text}'; ` +
      "document.getElementById('ask').requestSubmit()";
    await d.js(`${send("Lost while the next is typed")}; ${box} = 'Typed meanwhile'`);
    check(await d.until(`${notice}.includes('may not be saved')`) && await d.js(box) === "Typed meanwhile" &&
      (await d.js(notice)).includes("“Lost while the next is typed” comes back"),
      "what is typed while a save is lost stays, and the notice names the lost question",
      `${await d.js(box)} / ${await d.js(notice)}`);
    await d.js("window.lose = false; document.getElementById('text').focus()");
    await d.press("Enter");
    check(await d.until(`${box} === 'Lost while the next is typed'`),
      "once the box is empty, the lost question comes back into it", await d.js(box));
    await d.press("Enter");
    check(await waitFor(() => askedOf("lost") === "Typed meanwhile/Lost while the next is typed") &&
      await d.until(`${box} === '' && ${notice} === ''`),
      "asked again, it is saved, and the notice clears", `${askedOf("lost")} / ${await d.js(notice)}`);
    // Lost after the person opened another conversation, a question waits in its own, which stands
    // in the list though no file holds it yet.
    await d.js("window.lose = true; document.getElementById('new').click()");
    const fresh = await d.js("new URLSearchParams(location.search).get('chat')");
    await d.js(`${send("Lost in a new conversation")}; ${openChat("lost")}`);
    check(await d.until(`${notice}.includes('“Lost in a new conversation”, sent in ${fresh}, may not be saved')`) &&
      await d.js(box) === "", "a question lost after another conversation opened is not put into that one",
      `${await d.js(box)} / ${await d.js(notice)}`);
    await d.js("window.lose = false");
    check(await d.js(openChat(fresh)) && await d.until(`${box} === 'Lost in a new conversation'`),
      "its own conversation stands in the list, and gives it back", await d.js(box));
    await d.js("document.getElementById('text').focus()");
    await d.press("Enter");
    check(await waitFor(() => askedOf(fresh) === "Lost in a new conversation") && !askedOf("lost").includes("Lost in"),
      "asked again, it is saved there and nowhere else", `${askedOf(fresh)} / ${askedOf("lost")}`);

    // A start whose list of conversations cannot be read, twice here: the page opens one all the
    // same, and a later look reads the list.
    const { identifier } = await browser.page("Page.addScriptToEvaluateOnNewDocument", { source: `(() => {
      const plain = window.fetch;
      window.listsLost = 0;
      window.fetch = (url, how) => (String(url).startsWith("/api/list") && window.listsLost < 2 ?
        (window.listsLost++, Promise.reject(new TypeError("Failed to fetch"))) : plain(url, how));
    })()` });
    await browser.page("Page.navigate", { url: `${child.base}?chat=other` });
    check(await d.until("window.listsLost > 0 && document.documentElement.dataset.chat === 'ready' && " +
      "!document.getElementById('text').disabled") && await d.until(`${shownIds} === "other-1"`),
      "a page whose list of conversations cannot be read still opens one, and takes a question",
      await d.js(`document.title + ' / ' + document.getElementById('text').disabled + ' / ' + ${notice}`));
    check(await d.until("window.listsLost === 2 && [...document.querySelectorAll('#chats a')]" +
      `.some((a) => a.textContent === 'left') && ${notice} === ''`), "a later look reads the list",
      await d.js("document.getElementById('chats').textContent"));
    await browser.page("Page.removeScriptToEvaluateOnNewDocument", { identifier });

    // **Ask again asks once, however it is pressed.** The second press of a double-click can meet
    // the new question's Stop, since the log scrolls; and Enter held down presses over and over.
    // ksagent answers nothing here, as the chat file holds a line it cannot read: so the question
    // waits through every press.
    fs.writeFileSync(path.join(root, "again.chat.jsonl"),
      `${Array.from({ length: 12 }, (_, i) => answered(`s${i}`, "stopped")).join("")}{broken\n`);
    await browser.page("Page.navigate", { url: `${child.base}?chat=again` });
    check(await d.until("document.querySelectorAll('.turn').length === 12"), "a conversation of stopped answers opens");
    const askAgain = (n) => `${turn(n)}.querySelector('.actions button')`;
    const sent = () => disk("again.ask.jsonl").split("\n").filter((l) => l !== "").map((l) => JSON.parse(l).type).join();
    const [px, py] = await d.js(`(() => { const r = ${askAgain(11)}.getBoundingClientRect(); ` +
      "return [r.left + r.width / 2, r.top + r.height / 2]; })()");
    for (const clickCount of [1, 2]) {
      for (const type of ["mousePressed", "mouseReleased"]) {
        await browser.page("Input.dispatchMouseEvent", { type, x: px, y: py, button: "left", clickCount });
      }
      // A fixed wait, on purpose: a person's second press comes this long after the first.
      if (clickCount === 1) await wait(150);
    }
    // Once the question is saved, a fixed wait proves that no other record follows.
    await waitFor(() => sent() !== "");
    await wait(800);
    check(sent() === "question", "a double-click on Ask again asks one question, and stops nothing", sent());
    await d.js(`${askAgain(10)}.focus()`);
    for (let k = 0; k < 4; k++) await d.press("Enter");
    await waitFor(() => sent() !== "question");
    await wait(800);
    check(sent() === "question,question", "Enter pressed over and over on Ask again asks one question", sent());
    // **A question that ksagent gave up on can be asked again from the first turn too**, though
    // that turn's button has asked it once: the button waits only while the question is open.
    const gaveUp = JSON.parse(disk("again.ask.jsonl").split("\n").filter((l) => l !== "").at(-1)).id;
    fs.writeFileSync(path.join(root, "again.live.json"),
      JSON.stringify({ id: gaveUp, phase: "stopped", why: "the disk is full", text: "" }));
    check(await d.until(`[...document.querySelectorAll('.turn')].at(-1).textContent.includes('the disk is full')`),
      "an answer that ksagent could not record says so");
    await d.js(`${askAgain(10)}.click()`);
    check(await waitFor(() => sent() === "question,question,question"),
      "Ask again asks once more after ksagent gave up", sent());

    // A list of conversations that never comes back holds no answer back: it goes on growing.
    const growing = JSON.parse(disk("again.ask.jsonl").split("\n").filter((l) => l !== "").at(-1)).id;
    await d.js(`(() => {
      const plain = window.fetch;
      window.fetch = (url, how) => (String(url).startsWith("/api/list") ? new Promise(() => {}) : plain(url, how));
    })()`);
    await d.js(`${openChat("other")}; ${openChat("again")}`);
    for (const text of ["First words", "First words and more"]) {
      fs.writeFileSync(path.join(root, "again.live.json"),
        JSON.stringify({ id: growing, phase: "writing", tools: "", text }));
      check(await d.until(`[...document.querySelectorAll('.turn')].at(-1).textContent.includes('${text}')`),
        `an answer grows while no list comes: ${text}`,
        await d.js("[...document.querySelectorAll('.turn')].at(-1).textContent"));
    }

    // On a phone's width, a long conversation scrolls in its own place, with the box under it.
    fs.writeFileSync(path.join(root, "long.chat.jsonl"),
      Array.from({ length: 40 }, (_, i) => answered(`q${i}`, "not_found")).join(""));
    fs.writeFileSync(path.join(root, "long.ask.jsonl"), "");
    await browser.page("Page.navigate", { url: `${child.base}?chat=long` });
    check(await d.until("document.querySelectorAll('.turn').length === 40"), "a long conversation opens");
    await d.resize(375, 700);
    const boxEnd = "Math.round(document.getElementById('text').getBoundingClientRect().bottom)";
    check(await d.js(boxEnd) <= 700, "in a narrow window the question box stays in sight", await d.js(boxEnd));
    await d.resize();
    // A person who reads further up and asks sees the question. What comes while they read up
    // shows Latest, and its press ends it.
    const log = "document.getElementById('log')";
    await d.js(`${log}.scrollTop = 0; document.getElementById('text').value = 'Asked once more, from the top'; ` +
      "document.getElementById('ask').requestSubmit()");
    const askedEnd = "Math.round((document.querySelectorAll('.turn')[40] || document.body.lastChild)" +
      ".getBoundingClientRect().bottom)";
    check(await d.until(`${stateOf(40)} === 'checked'`) && await d.js(`${askedEnd} <= ${log}.getBoundingClientRect().bottom`),
      "a question asked from further up comes in sight, with its answer", await d.js(`${log}.scrollTop`));
    const latest = "document.getElementById('latest').style.display";
    await d.js(`${log}.scrollTop = 0`);
    fs.appendFileSync(path.join(root, "long.chat.jsonl"), answered("q41", "not_found"));
    check(await d.until(`${latest} === 'block'`), "an answer that comes while a person reads up shows Latest");
    await d.js("document.getElementById('latest').click()");
    check(await d.js(`${latest} === 'none' && ${log}.scrollTop > 0`), "Latest goes to the end, and goes away",
      await d.js(latest));
    // The middle button on a conversation opens it in a new tab, which the server lets in.
    const [x, y] = await d.js("(() => { const r = [...document.querySelectorAll('#chats a')]" +
      ".find((a) => a.href.endsWith('chat=order')).getBoundingClientRect(); " +
      "return [r.left + 5, r.top + r.height / 2]; })()");
    for (const type of ["mousePressed", "mouseReleased"]) {
      await browser.page("Input.dispatchMouseEvent", { type, x, y, button: "middle", clickCount: 1 });
    }
    const tab = await browser.opened();
    const beside = tab && driver(tab);
    check(tab !== null && await beside.until(`${shownIds} === "gone,a,b,c"`),
      "the middle button opens a conversation in a new tab, with its turns", tab && await beside.js(shownIds));
    if (tab) await browser.closeTab(tab);

    // A live file that stops changing, as one that a ksagent stopped by Ctrl+C leaves: the turn
    // asks the person to check that ksagent watch runs. The ask file holds a byte that is not
    // UTF-8, so ksagent passes it over and never writes this live file. The page's clock is put
    // 20 seconds on, so the check need not wait the page's 15 s.
    const quietLive = path.join(root, "quiet.live.json");
    fs.writeFileSync(path.join(root, "quiet.ask.jsonl"), Buffer.concat([
      Buffer.from('{"type": "question", "id": "quiet-1", "text": "Asked as ksagent stops"}\n'),
      Buffer.from([0xff, 0x0a])]));
    fs.writeFileSync(quietLive, '{"id": "quiet-1", "phase": "writing", "tools": "", "text": "Half an answer"}\n');
    await browser.page("Page.navigate", { url: `${child.base}?chat=quiet` });
    const quietTurn = "(document.querySelector('.turn') || { textContent: '', dataset: {} })";
    check(await d.until(`${quietTurn}.dataset.state === 'writing'`),
      "the turn whose live file says writing shows as written", await d.js(`${quietTurn}.textContent`));
    check(!(await d.js(`${quietTurn}.textContent`)).includes("written nothing"),
      "while the live file is new, it says nothing more", await d.js(`${quietTurn}.textContent`));
    await d.js("window.realNow = Date.now; Date.now = () => window.realNow.call(Date) + 20000");
    check(await d.until(`${quietTurn}.textContent.includes('ksagent has written nothing for over 15 seconds')`),
      "once the live file is older than 15 seconds, the turn says to check ksagent watch",
      await d.js(`${quietTurn}.textContent`));
    const later = new Date(Date.now() + 60000);
    fs.utimesSync(quietLive, later, later);
    check(await d.until(`!${quietTurn}.textContent.includes('written nothing')`),
      "a live file written again takes the line away", await d.js(`${quietTurn}.textContent`));
    // A question that waits behind the one being answered: the live file says that ksagent runs.
    fs.writeFileSync(path.join(root, "quiet.ask.jsonl"), Buffer.concat([
      Buffer.from('{"type": "question", "id": "quiet-1", "text": "Asked as ksagent stops"}\n' +
        '{"type": "question", "id": "quiet-2", "text": "Asked meanwhile"}\n'), Buffer.from([0xff, 0x0a])]));
    const waits = "((document.querySelectorAll('.turn')[1] || { textContent: '' }).textContent)";
    check(await d.until(`${waits}.includes('Asked meanwhile')`), "a second question shows as waiting");
    await d.js("Date.now = () => window.realNow.call(Date) + 40000");
    check(await d.until(`${waits}.includes('Check that ksagent watch runs')`),
      "while the live file is old, it says to check ksagent watch", await d.js(waits));
    const again = new Date(later.getTime() + 60000);
    fs.utimesSync(quietLive, again, again);
    check(await d.until(`!${waits}.includes('Check that ksagent watch runs')`),
      "while ksagent writes the earlier answer, it does not", await d.js(waits));
    await d.js("Date.now = window.realNow");
    check(browser.page.errors.length === 0, "the page threw nothing", browser.page.errors.join("; "));
    verdict.part = "policy";
    await markupRunsNothing(d.js, browser.page, browser);
    policyListsItsScripts(pageFile, []);
    check(browser.blocked.length === 0, "the page does nothing its Content-Security-Policy refuses",
      browser.blocked.slice(0, 5).join(" | "));
  } finally {
    if (browser) await browser.close();
    stopTree(child);
    model.server.close();
  }
}

main().then(() => {
  sectionTimes();
  console.log(verdict.failed === 0 ? "RESULT: ALL PASS" : `RESULT: SOME FAILED (${verdict.failed})`);
  process.exit(verdict.failed === 0 ? 0 : 1);
}, (e) => {
  console.log(`FAIL chat page: the run ended early: ${e.stack || e.message}`);
  console.log("RESULT: SOME FAILED (1)");
  process.exit(1);
});
