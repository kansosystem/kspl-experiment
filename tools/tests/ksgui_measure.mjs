// What ksgui's parts cost, printed as numbers: `make measure-ksgui` runs it by hand.
// It starts the fixture `lib/ksgui/tests/flood.kspl`, opens its page in a headless Chromium, and
// times each load: an image redrawn 20 times a second, eight lamps that blink five times a
// second, a table of 500 rows, a log taking 1000 lines a second, and a log of 100,000 lines.
// **It judges nothing**: a figure depends on the machine, so no gate holds one. The decisions
// these figures support are in lib/ksgui/docs/DESIGN-gui.md.
// The program's own processor time is read from `/proc`, so it is printed on Linux alone.
// Usage: node tools/tests/ksgui_measure.mjs <browser> <flood.exe> <work folder>
import fs from "fs";
import path from "path";
import { launch } from "../../ksmd/tests/browser/cdp.mjs";
import { driver } from "../../ksmd/tests/browser/drive.mjs";
import { started } from "../../ksmd/tests/browser/started.mjs";

const [browserBin, floodExe, work] = process.argv.slice(2);
const part = (name) => `document.querySelector('[data-name="${name}"]')`;
const textOf = (name) => `${part(name)}.textContent`;
// How many lines a log shows, counted by its blocks so that a full log is not read whole.
const lineCount = (name) => `(() => { const b = ${part(name)}.querySelectorAll(".log-block");
  return b.length === 0 ? 0 : (b.length - 1) * 256 + (b[b.length - 1].textContent.match(/\\n/g) || []).length; })()`;

// Runs before the page's own script: it counts the stream's bytes and the frames read, and keeps
// the longest time between two frames drawn.
const COUNTERS = `window.kanso = { bytes: 0, frames: 0, gap: 0 };
(() => {
  const plain = window.fetch;
  window.fetch = async (target, how) => {
    const answer = await plain.call(window, target, how);
    if (target !== "api/stream" || !answer.body) return answer;
    const [own, counted] = answer.body.tee();
    (async () => {
      for (const reader = counted.getReader(); ;) {
        const piece = await reader.read();
        if (piece.done) return;
        window.kanso.bytes += piece.value.length;
      }
    })();
    return new Response(own, { status: answer.status, headers: answer.headers });
  };
  const parse = JSON.parse;
  JSON.parse = (text) => {
    window.kanso.frames += 1;
    return parse(text);
  };
  let last = performance.now();
  const drawn = () => {
    const now = performance.now();
    window.kanso.gap = Math.max(window.kanso.gap, now - last);
    last = now;
    requestAnimationFrame(drawn);
  };
  requestAnimationFrame(drawn);
})();`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The program's processor time so far [s], or null where `/proc` does not say.
function programSeconds(pid) {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, "utf8");
    const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
    return (Number(fields[11]) + Number(fields[12])) / 100;
  } catch (e) {
    return null;
  }
}

function programMemory(pid) {
  try {
    const kb = /VmRSS:\s+(\d+) kB/.exec(fs.readFileSync(`/proc/${pid}/status`, "utf8"));
    return kb ? `${(Number(kb[1]) / 1024).toFixed(0)} MiB` : "not read";
  } catch (e) {
    return "not read";
  }
}

async function main() {
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });
  const server = await started(floodExe, [], path.join(work, "flood.log"),
    { env: { ...process.env, KSGUI_SHOW: "1" } });
  const browser = await launch(browserBin, path.join(work, "browser"));
  const page = browser.page;
  const d = driver(page);
  const pid = server.child.pid;
  await page("Performance.enable");
  await page("Page.addScriptToEvaluateOnNewDocument", { source: COUNTERS });
  await page("Page.navigate", { url: server.url });
  await d.until(`${part("said")} !== null`, 20000);

  const metric = async (name) => (await page("Performance.getMetrics")).metrics.find((m) => m.name === name).value;
  const press = (name) => d.js(`${part(name)}.click()`);
  // Writes a number or a text into a field, as the page's own events would, then waits `pause`:
  // a fixed wait, on purpose, so the program takes it before the next load.
  const write = (name, text, pause = 300) => d.js(`(() => { const e = ${part(name)}; e.focus(); e.value = ${JSON.stringify(text)};
    e.dispatchEvent(new Event("input", { bubbles: true })); e.blur(); })()`).then(() => sleep(pause));
  // What one load costs: `act` starts it, and it lasts `ms` or until `done` holds.
  async function load(what, act, ms, done) {
    await d.js("window.kanso.gap = 0; true");
    const before = { ...(await d.js("window.kanso")), task: await metric("TaskDuration"),
      own: programSeconds(pid), at: Date.now() };
    await act();
    // A load with no end to wait for is measured over a fixed time, on purpose.
    if (done) await d.until(done, 120000);
    else await sleep(ms);
    const after = { ...(await d.js("window.kanso")), task: await metric("TaskDuration"),
      own: programSeconds(pid), at: Date.now() };
    const seconds = (after.at - before.at) / 1000;
    const frames = after.frames - before.frames;
    const bytes = after.bytes - before.bytes;
    console.log(`${what}:`);
    console.log(`    ${seconds.toFixed(1)} s; ${frames} frames (${(frames / seconds).toFixed(1)} a second); ` +
      `${bytes} bytes (${frames > 0 ? (bytes / frames).toFixed(0) : 0} a frame, ${(bytes / seconds / 1024).toFixed(1)} KiB a second)`);
    console.log(`    the program's processor: ${before.own === null ? "not read" :
      `${((after.own - before.own) / seconds * 100).toFixed(1)}% of one core`}; the page's: ` +
      `${((after.task - before.task) / seconds * 100).toFixed(1)}% of one core; ` +
      `longest time between two frames drawn: ${after.gap.toFixed(0)} ms`);
    return seconds;
  }

  await load("an image of 128 by 64 pixels, one bit a pixel, redrawn 20 times a second", () => press("Animate"), 10000);
  await press("Animate");
  await press("Build");
  await d.until(`${part("Grid")}.querySelectorAll("tbody tr").length === 20`);
  await load("eight lamps in a table, each changed 10 times a second (a period of 0.2 s)", () => press("Blink"), 10000);
  await press("Blink");
  // A fixed wait, on purpose: the last blinks end before the next load is measured.
  await sleep(300);

  await write("Rows", "500");
  await load("a table of 500 rows by 4 columns, built at once",
    () => press("Build"), 0, `${part("Grid")}.querySelectorAll("tbody tr").length === 500`);
  const touches = [];
  for (let k = 1; k <= 20; k++) {
    touches.push(await d.js(`new Promise((done) => { const cell = ${part("Grid")}.querySelector("tbody").rows[250].cells[0];
      const from = performance.now();
      new MutationObserver((list, watch) => { watch.disconnect(); done(performance.now() - from); })
        .observe(cell, { childList: true, characterData: true, subtree: true });
      ${part("Touch")}.click(); })`));
  }
  touches.sort((a, b) => a - b);
  console.log(`one cell changed among 500 rows, from the press to the cell's new text: ` +
    `median ${touches[10].toFixed(1)} ms, slowest of 20 ${touches[19].toFixed(1)} ms`);
  await write("Rows", "20");
  await press("Build");

  await write("Kept", "100000");
  await write("Lines", "10000");
  await load("a log taking 1000 lines a second for 10 s", () => press("Flow"), 0, `${textOf("said")}.startsWith("flowed")`);
  console.log(`    ${await d.js(textOf("said"))}; the page shows ${await d.js(lineCount("Lines shown"))} lines`);

  await write("Lines", "100000");
  const fill = await load("a log of 100,000 lines of 68 bytes, appended in one turn",
    () => press("Fill"), 0, `${lineCount("Lines shown")} === 100000`);
  console.log(`    all 100,000 lines show ${fill.toFixed(1)} s after the press; the page holds ` +
    `${await metric("Nodes")} nodes and ${(await metric("JSHeapUsedSize") / 1048576).toFixed(0)} MiB of script memory; ` +
    `the program holds ${programMemory(pid)}`);
  await write("Lines", "10000");
  await load("the full log taking 1000 lines a second for 10 s, each new line pushing the oldest out",
    () => press("Flow"), 0, `${textOf("said")}.startsWith("flowed")`);
  await load("the full log scrolled from its top to its end in 100 steps",
    () => d.js(`new Promise((done) => { const e = ${part("Lines shown")}; let step = 0;
      const next = () => { e.scrollTop = e.scrollHeight * step / 100; step += 1;
        if (step > 100) done(true); else requestAnimationFrame(next); };
      next(); })`), 200);
  await write("Filter", "line 1099");
  await load("a filter that leaves 11 of the 100,000 lines", () => write("Filter", "line 10999", 0), 0,
    `${lineCount("Lines shown")} <= 11`);
  await load("the filter taken off again, so that all 100,000 lines show",
    () => write("Filter", "", 0), 0, `${lineCount("Lines shown")} === 100000`);
  const from = Date.now();
  await d.reload(`${part("Lines shown")} !== null`, 20000);
  await d.until(`${lineCount("Lines shown")} === 100000`, 120000);
  console.log(`a reload with the full log: all 100,000 lines show again after ${((Date.now() - from) / 1000).toFixed(1)} s`);
  console.log(`the page threw: ${page.errors.length === 0 ? "nothing" : page.errors.join("; ")}`);
  await browser.close();
  server.child.kill("SIGKILL");
}

main().then(() => process.exit(0), (e) => {
  console.log(`measure-ksgui: the run ended early: ${e.stack || e.message}`);
  process.exit(1);
});
