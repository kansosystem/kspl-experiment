// The parts of kspanel that have a file each, used in a headless Chromium. Two programs are
// started and shown by their own pages.
// The valve bench of `lib/kspanel/examples/bench` is used as a person uses it: real presses and
// keys on each part, a lamp that blinks, a reload, axe-core on a light and a dark screen, and the
// page's policy. This file holds the checks of a toggle button, a tint, an image, a table and a
// log. `tools/tests/kspanel_commands.mjs` holds those of a group, tabs, a splitter, the menus, the
// dialogs and the clipboard, and `tools/tests/kspanel_tab.mjs` what both files share.
// **The bench runs in a folder made here**, so its file dialog lists known names.
// The fixture `lib/kspanel/tests/flood.kspl` makes what the bench does not: a log past its bound
// and sent in pieces, a log read while lines leave its top, text that looks like markup, a
// table of 500 rows, a whole row tinted and switched off, and long buttons in a narrow window.
// An image's enlarging is checked on the screen itself: a screenshot is decoded here, and each
// pixel of the program must be one square of one colour, at one and at two device pixels a point.
// The browser and its driver are ksmd's (`ksmd/tests/browser/`).
// Usage: node tools/tests/kspanel_bench.mjs <browser> <bench.exe> <flood.exe> <work folder>
import fs from "fs";
import path from "path";
import zlib from "zlib";
import { accessible } from "../../ksmd/tests/browser/axe.mjs";
import { launch } from "../../ksmd/tests/browser/cdp.mjs";
import { verdict, wait } from "../../ksmd/tests/browser/drive.mjs";
import { markupRunsNothing } from "../../ksmd/tests/browser/policy.mjs";
import { started } from "../../ksmd/tests/browser/started.mjs";
import { sectionTimes } from "../../ksmd/tests/browser/times.mjs";
import { benchClipboard, benchFiles, benchHolders, benchLater, benchMenus, benchOwnMenus,
  benchQuestions } from "./kspanel_commands.mjs";
import { atEnd, cell, check, DARK, inCell, lineCount, lines, LIT, NOTICE, part, tab,
  textOf } from "./kspanel_tab.mjs";

const [browserBin, benchExe, floodExe, work] = process.argv.slice(2);
// `cwd` is the folder the program works in, where its file dialog starts.
function start(exe, name, cwd = process.cwd()) {
  return started(path.resolve(exe), [], path.join(work, `${name}.log`),
    { cwd, env: { ...process.env, KSPANEL_SHOW: "1" } });
}

// The pixels of a PNG of 8 bits a channel, with or without alpha: { width, height, at(x, y) }.
function decodePng(png) {
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const channels = png[25] === 6 ? 4 : 3;
  const packed = [];
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at);
    if (png.toString("latin1", at + 4, at + 8) === "IDAT") packed.push(png.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const raw = zlib.inflateSync(Buffer.concat(packed));
  const stride = width * channels;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? out[y * stride + i - channels] : 0;
      const up = y > 0 ? out[(y - 1) * stride + i] : 0;
      const corner = y > 0 && i >= channels ? out[(y - 1) * stride + i - channels] : 0;
      const guess = left + up - corner;
      const paeth = Math.abs(guess - left) <= Math.abs(guess - up) &&
        Math.abs(guess - left) <= Math.abs(guess - corner) ? left :
        Math.abs(guess - up) <= Math.abs(guess - corner) ? up : corner;
      const add = [0, left, up, (left + up) >> 1, paeth][filter];
      out[y * stride + i] = (raw[y * (stride + 1) + 1 + i] + add) & 0xff;
    }
  }
  return { width, height, at: (x, y) => [...out.subarray(y * stride + x * channels, y * stride + x * channels + 3)] };
}

// What the screen shows where an image stands, against the image's own pixels: how many of the
// program's pixels are not one square of their own colour. `dpr` is the device pixels a point.
// **The screenshot is cut at whole points, a little wider than the image**, so nothing is sampled
// anew. Where the image starts in it is then found: a browser puts an element on a whole device
// pixel, which a place that is a fraction of a point does not name.
const SHOT_MARGIN = 2;
async function unsharp(t, name, dpr) {
  await t.page("Emulation.setDeviceMetricsOverride", { width: 1200, height: 900, deviceScaleFactor: dpr, mobile: false });
  await t.d.frames(3);
  const box = await t.d.js(`(() => { const r = ${part(name)}.getBoundingClientRect();
    return { x: Math.floor(r.left) - ${SHOT_MARGIN}, y: Math.floor(r.top) - ${SHOT_MARGIN},
      width: Math.ceil(r.width) + ${SHOT_MARGIN * 2}, height: Math.ceil(r.height) + ${SHOT_MARGIN * 2}, points: r.width }; })()`);
  const own = await t.d.js(`(() => { const c = ${part(name)};
    return { width: c.width, height: c.height,
      data: Array.from(c.getContext("2d").getImageData(0, 0, c.width, c.height).data) }; })()`);
  const shot = await t.page("Page.captureScreenshot", { format: "png",
    clip: { x: box.x, y: box.y, width: box.width, height: box.height, scale: 1 } });
  const seen = decodePng(Buffer.from(shot.data, "base64"));
  const side = box.points * dpr / own.width;
  const want = (x, y) => own.data.slice((y * own.width + x) * 4, (y * own.width + x) * 4 + 3).join();
  // How many pixels are not a whole square, with the image's corner at that place; it stops
  // counting past `most`.
  const wrongAt = (left, top, most) => {
    let wrong = 0;
    for (let y = 0; y < own.height && wrong <= most; y++) {
      for (let x = 0; x < own.width && wrong <= most; x++) {
        let same = true;
        for (let dy = 0; dy < side && same; dy++) {
          for (let dx = 0; dx < side && same; dx++) {
            same = seen.at(left + x * side + dx, top + y * side + dy).join() === want(x, y);
          }
        }
        if (!same) wrong += 1;
      }
    }
    return wrong;
  };
  let wrong = own.width * own.height;
  if (Number.isInteger(side) && seen.width === box.width * dpr) {
    for (let top = 0; top <= SHOT_MARGIN * 2 * dpr; top++) {
      for (let left = 0; left <= SHOT_MARGIN * 2 * dpr; left++) wrong = Math.min(wrong, wrongAt(left, top, wrong));
    }
  }
  let lit = 0;
  for (let i = 0; i < own.width * own.height; i++) {
    if (want(i % own.width, Math.floor(i / own.width)) === LIT.join()) lit += 1;
  }
  await t.page("Emulation.clearDeviceMetricsOverride", {});
  await t.d.frames(3);
  return { wrong, lit, side };
}

async function benchParts(t) {
  // The bench's own picture is the page's icon, which the taskbar shows. It loads as an image,
  // as the browser loads an icon: the page's policy lets no request read it.
  verdict.part = "icon";
  const icon = await t.d.js(`new Promise((done) => { const l = document.querySelector('link[rel="icon"]');
    if (!l) { done("no icon"); return; }
    const img = new Image();
    img.onload = () => done(l.type + " " + (img.naturalWidth > 0));
    img.onerror = () => done("unreadable");
    img.src = l.href; })`);
  check(icon === "image/svg+xml true", "the window shows the icon the program set", icon);
  verdict.part = "toggle";
  check(await t.d.js("document.title") === "Valve bench" &&
    await t.d.js(`${part("Log")}.getAttribute("aria-pressed")`) === "true" &&
    await t.d.js(`${part("Up")}.disabled`) === true,
  "the bench shows as the program built it: the Log toggle pressed in, the keys switched off");
  await t.press(part("Log"));
  check(await t.d.js(`${part("Log")}.getAttribute("aria-pressed")`) === "false" &&
    await t.d.until("window.eventsSent.some((e) => e.kind === 'check' && e.value === false)"),
  "a press lets the toggle button out, and its new state goes to the program");
  await t.d.js(`${part("Log")}.focus()`);
  await t.d.press(" ");
  check(await t.d.js(`${part("Log")}.getAttribute("aria-pressed")`) === "true" &&
    await t.d.until("window.eventsSent.some((e) => e.kind === 'check' && e.value === true)"),
  "Space presses it in again");

  verdict.part = "image";
  const pixel = (x, y) => t.d.js(`Array.from(${part("Device screen")}.getContext("2d")
    .getImageData(${x}, ${y}, 1, 1).data.slice(0, 3))`);
  check((await pixel(0, 12)).join() === DARK.join() &&
    await t.d.js(`${part("Device screen")}.getAttribute("role")`) === "img" &&
    await t.d.js(`${part("Device screen")}.getAttribute("aria-label")`) === "Device screen",
  "before it connects, the screen is dark, and the picture says what it is");
  await t.press(part("connect"));
  check(await t.d.until(`${textOf("status")} === 'Connected to 192.0.2.1'`), "the bench connects");
  check(await t.d.until(`${part("Device screen")}.getContext("2d").getImageData(0, 12, 1, 1).data[0] === ${LIT[0]}`),
    "the program's pixels reach the canvas, in the two colours the program set", (await pixel(0, 12)).join());
  // The first valve's box starts at the pixel 6 of its row: a byte's highest bit is its leftmost pixel.
  check((await pixel(6, 20)).join() === LIT.join() && (await pixel(5, 20)).join() === DARK.join() &&
    (await pixel(21, 47)).join() === LIT.join() && (await pixel(22, 47)).join() === DARK.join(),
  "each bit of the program's bytes stands at its own place in the picture",
  `${await pixel(5, 20)} ${await pixel(6, 20)} ${await pixel(21, 47)} ${await pixel(22, 47)}`);
  check(await t.d.js(`(() => { const c = ${part("Device screen")}; const r = c.getBoundingClientRect();
    return c.width === 128 && c.height === 64 && r.width === 256 && r.height === 128; })()`),
  "the canvas holds 128 by 64 pixels, and shows each as two points along each side");
  for (const dpr of [1, 2]) {
    const sharp = await unsharp(t, "Device screen", dpr);
    check(sharp.wrong === 0 && sharp.lit > 100 && sharp.side === 2 * dpr,
      `on a screen of ${dpr} device pixels a point, each pixel is one sharp square of its own colour`,
      JSON.stringify(sharp));
  }

  verdict.part = "table";
  check(await t.d.js(`(() => { const e = ${part("Valves")}; const heads = e.querySelectorAll('thead th[scope="col"]');
    return e.getAttribute("role") === "region" && e.getAttribute("aria-label") === "Valves" &&
      heads.length === 5 && heads[1].textContent === "Mode" && e.querySelectorAll("tbody tr").length === 6 &&
      e.querySelectorAll('tbody th[scope="row"]').length === 6; })()`),
  "a table is the page's own table: a header for each column, and each row's first cell its header");
  check(await t.d.js(`(() => { const s = ${inCell("Valves", 1, 1)};
    return s.getAttribute("aria-labelledby").split(" ").map((id) => document.getElementById(id).textContent).join(" "); })()`) ===
    "Mode 2", "a cell's drop-down is named by its column and its row");
  await t.press(inCell("Valves", 1, 3));
  check(await t.d.until(`${lines("Traffic")}.some((l) => l.endsWith("rx OK OPENING 1"))`),
    "a press on a cell's button reaches the program, and the device answers for that valve");
  check(await t.d.js("window.eventsSent.some((e) => e.kind === 'press' && e.row === 2 && e.column === 3)"),
    "the press names its row by the row's key, and its column", await t.d.js("JSON.stringify(window.eventsSent.slice(-2))"));
  check(await t.d.until(`${cell("Valves", 1, 2)}.dataset.tint === 'green' && ${cell("Valves", 1, 2)}.textContent === '●'`),
    "the next poll finds the valve open, and the row's lamp is lit in a green tint");
  // The fixed wait proves that a steady lamp is not written again: no cell changes for a while.
  await t.d.js(`window.cellChanges = 0; new MutationObserver((list) => { window.cellChanges += list.length; })
    .observe(${part("Valves")}, { childList: true, characterData: true, subtree: true, attributes: true }); true`);
  await wait(1500);
  check(await t.d.js("window.cellChanges") === 0,
    "a table redrawn each second from an unchanged state changes nothing in the page",
    `${await t.d.js("window.cellChanges")}`);
  // A cell's drop-down, by its own keys.
  await t.d.js(`${inCell("Valves", 0, 1)}.focus()`);
  await t.d.press("ArrowDown");
  await t.d.press("ArrowDown");
  check(await t.d.until(`${inCell("Valves", 0, 3)}.disabled === true`) &&
    await t.d.js(`${inCell("Valves", 0, 1)}.value`) === "Locked" &&
    await t.d.js("window.eventsSent.some((e) => e.kind === 'pick' && e.row === 1 && e.column === 1 && e.value === 2)"),
  "the arrow keys choose in a cell's drop-down, and the program switches that row's buttons off");
  // An input's cell toggles on a press.
  await t.press(inCell("Inputs", 3, 1));
  check(await t.d.until(`${inCell("Inputs", 3, 1)}.textContent === 'ON' && ${inCell("Inputs", 3, 1)}.dataset.tint === 'blue'`),
    "a press on an input's cell turns it on, in text and in tint");

  verdict.part = "blink";
  await t.press(inCell("Valves", 2, 3));
  check(await t.d.until(`${cell("Valves", 2, 2)}.dataset.tint === 'red' || ${cell("Valves", 2, 2)}.dataset.tint === 'muted'`),
    "a move asked under the E-stop is a fault");
  await t.d.js(`window.lampTurns = 0; window.otherTurns = 0; new MutationObserver((list) => {
    for (const m of list) {
      const td = m.target.nodeType === 3 ? m.target.parentElement : m.target;
      if (td === ${cell("Valves", 2, 2)}) window.lampTurns += 1; else window.otherTurns += 1;
    }
  }).observe(${part("Valves")}, { childList: true, characterData: true, subtree: true }); true`);
  check(await t.d.until("window.lampTurns >= 6") && await t.d.js("window.otherTurns") === 0,
    "the fault's lamp blinks by the program's timer, and each blink changes that one cell alone",
    `${await t.d.js("window.lampTurns")} ${await t.d.js("window.otherTurns")}`);
}

async function benchLog(t) {
  verdict.part = "log";
  check(await t.d.js(`${part("Traffic")}.getAttribute("role")`) === "log" &&
    await t.d.js(`${part("Traffic")}.tabIndex`) === 0 &&
    await t.d.js(`${lines("Traffic")}.some((l) => l.endsWith("tx OPEN 1")) &&
      ${lines("Traffic")}.some((l) => l.endsWith("rx OK OPENING 1"))`),
  "the log shows what the program sent and what the device answered",
  (await t.d.js(lines("Traffic"))).slice(-4).join(" | "));
  check(/^\d\d:\d\d:\d\d\.\d\d\d (tx|rx) /.test((await t.d.js(lines("Traffic")))[0]), "each line starts with its time");
  // Enough lines to pass the log's height: the keys of the bench, by Enter on a focused button.
  await t.d.js(`${part("Right")}.focus()`);
  for (let k = 0; k < 30; k++) await t.d.press("Enter");
  check(await t.d.until(`${lineCount("Traffic")} > 60 && (() => { const e = ${part("Traffic")};
    return e.scrollHeight > e.clientHeight; })()`), "the log grows past its height");
  check(await t.d.until(atEnd("Traffic")), "the log keeps its newest line in sight");
  // The filter field, by real keys.
  await t.write("Filter", "estop");
  check(await t.d.until(`${lineCount("Traffic")} === 1 && ${lines("Traffic")}[0].endsWith("rx ERR ESTOP 2")`),
    "a text in the filter field leaves the lines that hold it, in either case",
    (await t.d.js(lines("Traffic"))).slice(0, 3).join(" | "));
  await t.write("Filter", "");
  check(await t.d.until(`${lineCount("Traffic")} > 60`), "an empty filter shows every line again");
}

async function benchReload(t, server) {
  verdict.part = "reload";
  const before = await t.d.js(`[${lineCount("Traffic")}, ${lines("Traffic")}[0]]`);
  check(await t.d.reload(`${part("Valves")} !== null && ${part("Valves")}.querySelectorAll("tbody tr").length === 6`),
    "the page loads again");
  check(await t.d.until(`${lineCount("Traffic")} >= ${before[0]}`) &&
    await t.d.js(`${lines("Traffic")}[0]`) === before[1] &&
    await t.d.js(`${inCell("Valves", 0, 1)}.value`) === "Locked" &&
    await t.d.js(`${inCell("Inputs", 3, 1)}.textContent`) === "ON" &&
    await t.d.js(`${part("Log")}.getAttribute("aria-pressed")`) === "true" &&
    await t.d.js(`${part("Device screen")}.getContext("2d").getImageData(0, 12, 1, 1).data[0]`) === LIT[0],
  "after a reload the log, the tables, the toggle and the picture show what they showed",
  JSON.stringify(before));
  check(await t.d.until(atEnd("Traffic")), "and the log is at its newest line again");
  check(server.child.exitCode === null, "the program did not end over the reload");
  await t.watchEvents();
}

async function benchAccessible(t, browser) {
  verdict.part = "accessibility";
  await accessible(t.d.js, "the bench, connected, on a light screen");
  await t.page("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
  await t.d.frames(3);
  check(await t.d.js("matchMedia('(prefers-color-scheme: dark)').matches"), "the screen is dark now");
  await accessible(t.d.js, "the bench, connected, on a dark screen");
  await t.page("Emulation.setEmulatedMedia", { features: [] });
  verdict.part = "policy";
  await markupRunsNothing(t.d.js, t.page, browser);
  check(browser.blocked.length === 0, "the page does nothing its Content-Security-Policy refuses",
    browser.blocked.slice(0, 5).join(" | "));
}

// The text of the line that stands at the top of a log's view.
const topLine = (name) => `(() => { const e = ${part(name)}; const r = e.getBoundingClientRect();
  const at = document.caretPositionFromPoint(r.left + 8, r.top + 12);
  const text = at.offsetNode.data; const from = text.lastIndexOf("\\n", at.offset - 1) + 1;
  return text.slice(from, text.indexOf("\\n", from)); })()`;

async function floodLog(t) {
  verdict.part = "log: text";
  await t.write("Lines", "300");
  await t.press(part("Fill"));
  check(await t.d.until(`${textOf("said")} === 'filled 300' && ${lineCount("Lines shown")} === 300`),
    "300 lines appended in one turn all show", `${await t.d.js(lineCount("Lines shown"))}`);
  check((await t.d.js(`${lines("Lines shown")}[0]`)).startsWith("<img src=x onerror=") &&
    await t.d.js(`${part("Lines shown")}.querySelector("img, b") === null && window.pwned === undefined`),
  "a line that looks like markup shows as its text, and makes no element");
  check(await t.d.js(`${part("Lines shown")}.querySelectorAll(".log-block").length`) === 2,
    "the lines stand in blocks of 256");
  // The person reads at the very top as the log starts over: it stands at its bottom then.
  await t.d.js(`${part("Lines shown")}.scrollTop = 0`);
  await t.d.quiet();
  await t.write("Lines", "310");
  await t.press(part("Fill"));
  check(await t.d.until(`${lineCount("Lines shown")} === 310`) && await t.d.until(atEnd("Lines shown")),
    "a log cleared while its top was in sight follows its newest line again");

  verdict.part = "log: pieces";
  await t.write("Lines", "6000");
  await t.write("Kept", "5000");
  await t.press(part("Fill"));
  check(await t.d.until(`${lineCount("Lines shown")} === 5000`),
    "a log past its bound shows the newest lines, as many as it keeps", `${await t.d.js(lineCount("Lines shown"))}`);
  check((await t.d.js(`${lines("Lines shown")}[0]`)).startsWith("line 1000:") &&
    (await t.d.js(`${lines("Lines shown")}[4999]`)).startsWith("line 5999:"),
  "from the oldest line kept to the newest, in order", await t.d.js(`${lines("Lines shown")}[0]`));
  check(await t.d.js("window.eventsSent.some((e) => e.kind === 'more')"),
    "the page took them in pieces, and asked for each next one");
  check(await t.d.js(atEnd("Lines shown")), "the newest line is in sight");

  verdict.part = "log: follow";
  // The person scrolls up with the wheel, and reads there.
  const [x, y] = await t.d.js(`(() => { const r = ${part("Lines shown")}.getBoundingClientRect();
    return [r.left + 40, r.top + 20]; })()`);
  await t.page("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY: -9000 });
  check(await t.d.until(`!${atEnd("Lines shown")}`), "the wheel scrolls the log up");
  await t.d.quiet();
  const read = await t.d.js(topLine("Lines shown"));
  const top = await t.d.js(`${part("Lines shown")}.scrollTop`);
  await t.write("Lines", "300");
  await t.press(part("More"));
  check(await t.d.until(`${textOf("said")} === 'added 6300' && ${lines("Lines shown")}[0].startsWith("line 1300:")`),
    "300 more lines arrive, and the 300 oldest leave the top");
  await t.d.quiet();
  check(await t.d.js(topLine("Lines shown")) === read && read.startsWith("line ") &&
    await t.d.js(`${part("Lines shown")}.scrollTop`) < top,
  "a person who scrolled up still reads the same line, though lines came and went",
  `${read} / ${await t.d.js(topLine("Lines shown"))}`);
  // Back at the bottom, by the End key in the log, it follows again.
  await t.d.js(`${part("Lines shown")}.focus()`);
  await t.d.press("End");
  check(await t.d.until(atEnd("Lines shown")), "End brings the newest line back in sight");
  await t.press(part("More"));
  check(await t.d.until(`${textOf("said")} === 'added 6600' && ${lines("Lines shown")}[4999].startsWith("line 6599:")`) &&
    await t.d.until(atEnd("Lines shown")), "and from the bottom the log follows the new lines again");

  // **The browser scrolls smoothly, to the end as it stood at the key**, so the lines that arrive
  // meanwhile put the end lower.
  await t.write("Lines", "1");
  await t.page("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY: -2000 });
  check(await t.d.until(`!${atEnd("Lines shown")}`), "the wheel scrolls the log up once more");
  await t.d.quiet();
  await t.d.js(`window.adding = setInterval(() => ${part("More")}.click(), 30); ${part("Lines shown")}.focus()`);
  // The fixed waits keep lines coming before the key, while the log scrolls, and after.
  await wait(200);
  await t.d.press("End");
  await wait(1200);
  await t.d.js("clearInterval(window.adding)");
  await t.d.quiet();
  check(await t.d.js(atEnd("Lines shown")), "End pressed while lines arrive makes the log follow them again",
    await t.d.js(`String(${part("Lines shown")}.scrollHeight - ${part("Lines shown")}.scrollTop - ${part("Lines shown")}.clientHeight)`));

  verdict.part = "log: selection";
  // A drag with the mouse from one line to the line two below it.
  const box = await t.d.js(`(() => { const r = ${part("Lines shown")}.getBoundingClientRect();
    return [r.left + 6, r.bottom - 60, r.left + 200, r.bottom - 24]; })()`);
  await t.page("Input.dispatchMouseEvent", { type: "mousePressed", x: box[0], y: box[1], button: "left", clickCount: 1 });
  await t.page("Input.dispatchMouseEvent", { type: "mouseMoved", x: box[2], y: box[3], button: "left", buttons: 1 });
  await t.page("Input.dispatchMouseEvent", { type: "mouseReleased", x: box[2], y: box[3], button: "left", clickCount: 1 });
  await t.d.quiet();
  const chosen = await t.d.js("getSelection().toString()");
  check(/^line \d+: .*\nline \d+: .*\nline \d+: /.test(chosen),
    "the mouse selects across lines, and the selection holds their text with its line breaks",
    JSON.stringify(chosen.slice(0, 120)));

  verdict.part = "log: reload";
  const newest = await t.d.js(`${lines("Lines shown")}[4999]`);
  check(await t.d.reload(`${part("Lines shown")} !== null`), "the page loads again");
  check(await t.d.until(`${lineCount("Lines shown")} === 5000`) &&
    await t.d.js(`${lines("Lines shown")}[4999]`) === newest &&
    await t.d.until(atEnd("Lines shown")),
  "after a reload the log holds its 5000 lines again, with the newest in sight");
  await t.watchEvents();
}

async function floodTable(t, browser, url) {
  verdict.part = "table: rows";
  await t.press(part("Build"));
  check(await t.d.until(`${part("Grid")}.querySelectorAll("tbody tr").length === 20`), "a table of 20 rows is built");
  // A press anywhere in a row chooses it; Down, with the table's own focus, chooses the next.
  await t.press(cell("Grid", 3, 2));
  check(await t.d.until(`${textOf("said")} === 'row 3'`) &&
    await t.d.js(`${part("Grid")}.querySelector('tbody').rows[3].getAttribute('aria-selected')`) === "true",
  "a press in a row chooses it, and the row shows chosen", await t.d.js(textOf("said")));
  await t.d.js(`${part("Grid")}.focus()`);
  await t.d.press("ArrowDown");
  check(await t.d.until(`${textOf("said")} === 'row 4'`) &&
    await t.d.js(`${part("Grid")}.querySelectorAll('tbody tr[aria-selected="true"]').length`) === 1,
  "Down chooses the next row, and one row alone shows chosen", await t.d.js(textOf("said")));
  // One call tints a whole row and one switches it off; a button cell takes the tint as text does.
  verdict.part = "table: a whole row";
  await t.write("Mark", "1");
  await t.press(part("Red row"));
  check(await t.d.until(`${cell("Grid", 1, 0)}.dataset.tint === 'red' && ${inCell("Grid", 1, 3)}.dataset.tint === 'red'`) &&
    await t.d.js(`${cell("Grid", 1, 2)}.dataset.tint === 'muted' && !${cell("Grid", 0, 0)}.dataset.tint &&
      getComputedStyle(${inCell("Grid", 1, 3)}).color === getComputedStyle(${cell("Grid", 1, 0)}).color`),
  "a row's tint colours its text and its button's text; a cell's own tint wins");
  const red = await t.d.js(`getComputedStyle(${cell("Grid", 1, 0)}).color`);
  await t.press(part("Row off"));
  check(await t.d.until(`${inCell("Grid", 1, 3)}.disabled && ${inCell("Grid", 1, 1)}.disabled &&
      ${cell("Grid", 1, 0)}.parentElement.getAttribute('aria-disabled') === 'true'`) &&
    await t.d.js(`!${inCell("Grid", 0, 3)}.disabled && getComputedStyle(${cell("Grid", 1, 0)}).color !== '${red}'`),
  "an off row's controls are off, its text shows so, and the other rows stay on");
  verdict.part = "table: rows";
  check(await t.d.js(`${cell("Grid", 0, 0)}.textContent`).then((s) => s.startsWith("<img src=x")) &&
    await t.d.js(`${part("Grid")}.querySelector("img, b") === null && window.pwned === undefined`),
  "a cell's text that looks like markup shows as its text");
  await accessible(t.d.js, "the fixture with a table of 20 rows and a log of 5000 lines");
  await t.write("Rows", "500");
  await t.press(part("Build"));
  check(await t.d.until(`${part("Grid")}.querySelectorAll("tbody tr").length === 500`),
    "a table of 500 rows is built");
  check(await t.d.js(`(() => { const e = ${part("Grid")}; e.scrollTop = 4000;
    const head = e.querySelector("thead th").getBoundingClientRect(); const r = e.getBoundingClientRect();
    return e.scrollHeight > e.clientHeight && e.tabIndex === 0 && Math.abs(head.top - r.top) < 2; })()`),
  "it scrolls inside its room, takes the keyboard's focus, and keeps its headers in sight");
  await t.d.js(`window.touched = []; new MutationObserver((list) => {
    for (const m of list) {
      const td = (m.target.nodeType === 3 ? m.target.parentElement : m.target).closest("td, th");
      window.touched.push(td.parentElement.rowIndex + ":" + td.cellIndex);
    }
  }).observe(${part("Grid")}, { childList: true, characterData: true, subtree: true }); true`);
  await t.press(part("Touch"));
  check(await t.d.until(`${cell("Grid", 250, 0)}.textContent === 'touched 1'`) &&
    await t.d.js("new Set(window.touched).size === 1 && window.touched[0]") === "251:0",
  "one changed cell among 500 rows changes that cell alone in the page",
  await t.d.js("JSON.stringify(window.touched.slice(0, 6))"));
  // Each tick sets the lamps' buttons again too, so the page must keep each button as it is.
  await t.d.js(`(window.firstOpen = ${inCell("Grid", 0, 3)}, true)`);
  await t.press(part("Blink"));
  check(await t.d.until(`${cell("Grid", 0, 2)}.dataset.tint === 'red'`) &&
    await t.d.until(`${cell("Grid", 0, 2)}.dataset.tint === 'muted'`),
  "eight lamps blink in the table of 500 rows");
  await t.press(part("Blink"));
  check(await t.d.js(`${inCell("Grid", 0, 3)} === window.firstOpen`),
    "a button cell set again at every tick stays the same button in the page");
  // The chosen row stays in sight under the headers, which stand still over the rows.
  verdict.part = "table: up by the keys";
  await t.d.js(`(() => { const e = ${part("Grid")}; e.scrollTop = 4000; e.focus(); })()`);
  const chosen = `${part("Grid")}.querySelector('tbody tr[aria-selected="true"]')`;
  for (let i = 0; i < 40; i++) await t.d.press("ArrowUp");
  check(await t.d.js(`(() => { const row = ${chosen}.getBoundingClientRect();
    const head = ${part("Grid")}.querySelector("thead th").getBoundingClientRect();
    return ${part("Grid")}.scrollTop > 0 && row.top >= head.bottom - 1; })()`),
  "Up keeps the chosen row in sight, below the headers", await t.d.js(`(() => {
    const row = ${chosen}.getBoundingClientRect(); const head = ${part("Grid")}.querySelector("thead th").getBoundingClientRect();
    return JSON.stringify([row.top, head.bottom, ${part("Grid")}.scrollTop]); })()`));
  // A finger that scrolls the table chooses nothing, and one that taps a row chooses it.
  verdict.part = "table: a finger";
  const had = await t.d.js(`${chosen}.rowIndex`);
  const [fx, fy, fromTop] = await t.d.js(`(() => { const e = ${part("Grid")}; const r = e.getBoundingClientRect();
    return [r.left + 20, r.top + r.height / 2, e.scrollTop]; })()`);
  const finger = (type, ...points) => t.page("Input.dispatchTouchEvent", { type, touchPoints: points });
  await finger("touchStart", { x: fx, y: fy });
  for (let i = 1; i <= 8; i++) await finger("touchMove", { x: fx, y: fy - i * 10 });
  await finger("touchEnd");
  check(await t.d.until(`${part("Grid")}.scrollTop > ${fromTop}`), "a finger's swipe scrolls the table");
  await t.d.quiet();
  check(await t.d.js(`${chosen}.rowIndex`) === had, "and chooses no row", `${await t.d.js(`${chosen}.rowIndex`)}, not ${had}`);
  // The fixed wait lets the swipe run out: a tap before that only stops it.
  await wait(1000);
  await finger("touchStart", { x: fx, y: fy });
  await finger("touchEnd");
  check(await t.d.until(`${chosen}.rowIndex !== ${had}`), "a finger's tap on a row chooses it");
  // A key that a long press holds: a short press is a press, a long one holds it, and the
  // program hides the table's last column while it is held.
  verdict.part = "table: a held key";
  await t.press(part("Key"));
  check(await t.d.until(`${textOf("said")} === 'pressed'`), "a short press on a key that holds is a press");
  const [x, y] = await t.d.js(`(() => { const r = ${part("Key")}.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await t.page("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
  // A fixed wait, on purpose: the press is held past the time that makes it a long one.
  await wait(700);
  await t.page("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
  check(await t.d.until(`${textOf("said")} === 'held' && ${part("Key")}.getAttribute("aria-pressed") === "true"`) &&
    await t.d.until(`${part("Grid")}.querySelector("thead th:nth-child(4)").hidden &&
      ${cell("Grid", 0, 3)}.hidden && !${cell("Grid", 0, 2)}.hidden`),
  "a long press holds the key, which shows pressed in, and the program hides a column");
  await t.press(part("Key"));
  check(await t.d.until(`${textOf("said")} === 'let go' && ${part("Key")}.getAttribute("aria-pressed") === "false"`) &&
    await t.d.until(`!${cell("Grid", 0, 3)}.hidden`),
  "the next press lets it go, and the column shows again");
  // What the program showed since, once an event sent after the presses has changed a cell.
  await t.d.js(`window.shown = []; new MutationObserver(() => window.shown.push(${textOf("said")}))
    .observe(${part("said")}, { childList: true, characterData: true, subtree: true }); true`);
  await finger("touchStart", { x, y });
  await finger("touchCancel");
  for (const [type, ax, ay] of [["mousePressed", x, y], ["mouseMoved", x, y + 60], ["mouseReleased", x, y + 60]]) {
    await t.page("Input.dispatchMouseEvent", { type, x: ax, y: ay, button: "left", clickCount: 1 });
  }
  await t.press(part("Touch"));
  const heard = await t.d.until(`${cell("Grid", 250, 0)}.textContent === 'touched 2'`);
  check(heard && await t.d.js("window.shown.join()") === "", "a touch that scrolls, and a press let go beside the key, press nothing",
    `${heard} ${await t.d.js("window.shown.join()")}`);
  // The program sends the whole window again, and the focus stays where it was.
  verdict.part = "table: sent again";
  for (const [what, at] of [["a table", part("Grid")], ["a table's drop-down", inCell("Grid", 3, 1)],
    ["a table's button", inCell("Grid", 3, 3)], ["a log", part("Lines shown")],
    ["a menu's title", "document.querySelector('#bar .menu-name')"]]) {
    await t.d.js(`(() => { window.old = ${part("Grid")}; ${at}.focus(); ${part("Again")}.click(); })()`);
    check(await t.d.until(`${part("Grid")} !== window.old`) && await t.d.js(`document.activeElement === ${at}`),
      `${what} keeps the focus through a frame that holds the whole window`,
      await t.d.js("document.activeElement.outerHTML.slice(0, 90)"));
  }
  // A dialog stays as the person left it while such frames come, and goes with the answer.
  const asked = "document.querySelector('#layer dialog[open]')";
  const inFocus = "[document.activeElement.dataset.name, document.activeElement.value].join(' ')";
  const again = async () => {
    await t.d.js(`(window.old = ${part("Grid")}, true)`);
    return t.d.until(`${part("Grid")} !== window.old`);
  };
  await t.d.js(`(${part("Repeat")}.click(), ${part("Save as")}.click())`);
  check(await t.d.until(`${asked} !== null`), "a file dialog opens while the window is sent over and over");
  await t.d.js("document.activeElement.select()");
  await t.d.type("motor.log");
  check(await again() && await t.d.js(inFocus) === "File name motor.log", "the name typed in it stays, in focus",
    await t.d.js(inFocus));
  await t.d.press("Tab");
  check(await again() && await t.d.js(inFocus) === "Save " &&
    await t.d.js(`${asked}.querySelector('[data-name="File name"]').value`) === "motor.log",
  "and so they do once Tab has moved on to its button", await t.d.js(inFocus));
  // Another page shows the window for a while. A page that fell behind loses it the same way.
  const other = await browser.open(url);
  await t.d.until(`${NOTICE} !== ''`);
  await t.d.js("document.getElementById('notice-act').click()");
  check(await t.d.until(`${asked} !== null`) && await t.d.js(inFocus) === "Save " &&
    await t.d.js(`${asked}.querySelector('[data-name="File name"]').value`) === "motor.log",
  "and so they do once the window has been shown elsewhere", await t.d.js(inFocus));
  await browser.closeTab(other);
  await t.d.press("Escape");
  check(await t.d.until(`${asked} === null && ${textOf("said")} === "given up"`), "the answer takes the dialog away");
  await t.d.js(`${part("Ask")}.click()`);
  await t.d.until(`${asked} !== null`);
  await t.d.press("Tab");
  check(await again() && await t.d.js(inFocus) === "Cancel ", "a message keeps the button in focus", await t.d.js(inFocus));
  await t.d.press("Enter");
  check(await t.d.until(`${asked} === null && ${textOf("said")} === "stopped"`), "and Enter presses that button");
  await t.d.js(`${part("Repeat")}.click()`);
}

// A narrow window: a long button keeps its text on one line, Japanese too, and a spin box keeps the
// width of its digits, in a row and in a column alike.
async function floodNarrow(t) {
  verdict.part = "narrow window";
  await t.d.resize(420, 900);
  try {
    const one = await t.d.js(`${part("Build")}.offsetHeight`);
    check(await t.d.js(`${part("Connect the device")}.offsetHeight === ${one} &&
      ${part("装置に接続する")}.offsetHeight === ${one}`),
    "a button's long text stays on one line in a full row", await t.d.js(`${part("装置に接続する")}.offsetHeight`));
    check(await t.d.js(`[${part("Rows")}, ${part("Mark")}].every((e) =>
      e.clientWidth > 20 && e.scrollWidth <= e.clientWidth && e.offsetWidth < 120)`),
    "a spin box is as wide as its digits: not squeezed in a full row, not stretched in a column");
  } finally {
    await t.d.resize();
  }
}

// A pane that folds away: the divider goes with it, the other pane fills the splitter, the focus
// leaves it, and the page asks the window to shrink by the pane's room and go back to its size.
// **A headless tab takes no `resizeBy`**, so the page's calls are recorded and checked; the
// window's own size is not. Then the program resizes the window, and reads the size reported.
async function floodFold(t) {
  verdict.part = "a pane folds away";
  await t.d.js(`(() => { window.resized = [];
    for (const name of ["resizeBy", "resizeTo"]) {
      const plain = window[name];
      window[name] = (x, y) => { window.resized.push([name, x, y]); plain.call(window, x, y); };
    }
    return true; })()`);
  const split = part("Upper and lower");
  const panes = `${split}.parentElement.querySelectorAll(":scope > .pane")`;
  await t.press(part("Lower field"));
  const room = await t.d.js(`(() => { const s = getComputedStyle(${split}.parentElement);
    return Math.round(${panes}[1].getBoundingClientRect().height + ${split}.getBoundingClientRect().height +
      2 * (parseFloat(s.rowGap) || 0)); })()`);
  // A headless tab keeps its size, so the size it had is the size it has, and no resize event
  // comes: the page then takes the shrink as refused, and asks for that size.
  const sized = await t.d.js("[outerWidth, outerHeight]");
  await t.press(part("Fold"));
  check(await t.d.until(`${panes}[1].classList.contains("gone") && ${split}.classList.contains("gone")`) &&
    await t.d.js(`Math.abs(${panes}[0].getBoundingClientRect().height -
      ${split}.parentElement.getBoundingClientRect().height) < 1`),
  "a hidden pane takes the divider with it, and the other pane fills the splitter");
  check(await t.d.js(`!${panes}[1].contains(document.activeElement) && document.activeElement !== document.body`),
    "the focus leaves the hidden pane for the next part", await t.d.js("document.activeElement.outerHTML.slice(0, 80)"));
  const asked = await t.d.js("JSON.stringify(window.resized)");
  check(asked === JSON.stringify([["resizeBy", 0, -room]]),
    "the page asks the window to shrink by the pane's room", `${asked}, the room ${room}`);
  await t.press(part("Fold"));
  check(await t.d.until(`!${panes}[1].classList.contains("gone") && !${split}.classList.contains("gone")`) &&
    await t.d.js(`${panes}[0].style.flexGrow === "50" && ${panes}[1].style.flexGrow === "50"`),
  "shown again, the pane and the divider come back at the earlier share");
  check(await t.d.js("JSON.stringify(window.resized[1])") === JSON.stringify(["resizeTo", sized[0], sized[1]]),
    "the page asks the window back to the size it had, not to grow by the room",
    await t.d.js("JSON.stringify(window.resized)") + `, the size ${sized}`);
  verdict.part = "window size";
  await t.press(part("Resize"));
  check(await t.d.until(`window.resized.some((c) => c.join() === "resizeTo,700,500")`),
    "the program's resize reaches the page as a size for the whole window");
  // **The program's line is the last size the page reported when Size was pressed.** Windows can
  // settle the window a little off the size asked, after the press; the page reports that too
  // (within a second, `place.js`), so Size is asked again until the line is the window's size.
  let read = false;
  for (let tries = 0; tries < 5 && !read; tries++) {
    await t.press(part("Size"));
    read = await t.d.until(`${textOf("said")} === "size " + outerWidth + " " + outerHeight`);
  }
  check(read, "the program reads the size the page reported",
    `${await t.d.js(textOf("said"))}, the window ${await t.d.js("outerWidth + ' ' + outerHeight")}`);
}

async function main() {
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });
  // The folder the bench works in: its file dialog starts there, and lists what stands in it.
  fs.mkdirSync(path.join(work, "files", "sub"), { recursive: true });
  fs.writeFileSync(path.join(work, "files", "old.log"), "old\n");
  fs.writeFileSync(path.join(work, "files", "sub", "inner.txt"), "inner\n");
  const files = fs.realpathSync(path.join(work, "files"));
  const bench = await start(benchExe, "bench", files);
  let flood = null;
  let browser = null;
  try {
    browser = await launch(browserBin, path.join(work, "browser"));
    await browser.page("Page.navigate", { url: bench.url });
    const t = tab(browser.page);
    verdict.part = "start";
    check(await t.shown("status"), "the bench's page shows its window");
    await t.watchEvents();
    await benchParts(t);
    await benchLog(t);
    await benchReload(t, bench);
    await benchHolders(t);
    await benchMenus(t);
    await benchOwnMenus(t);
    await benchQuestions(t, bench);
    await benchFiles(t, files);
    await benchClipboard(t, `http://127.0.0.1:${bench.port}`);
    await benchAccessible(t, browser);
    await benchLater(t, browser);
    check(browser.page.errors.length === 0, "the bench's page threw nothing", browser.page.errors.join("; "));

    flood = await start(floodExe, "flood");
    const f = tab(await browser.open(flood.url));
    verdict.part = "start";
    check(await f.shown("said"), "the fixture's page shows its window");
    await f.watchEvents();
    await floodLog(f);
    await floodTable(f, browser, flood.url);
    await floodNarrow(f);
    await floodFold(f);
    check(f.page.errors.length === 0 && browser.blocked.length === 0,
      "the fixture's page threw nothing, and did nothing its policy refuses",
      f.page.errors.concat(browser.blocked).join("; "));
  } finally {
    if (browser) await browser.close();
    bench.child.kill("SIGKILL");
    if (flood) flood.child.kill("SIGKILL");
  }
}

main().then(() => {
  sectionTimes();
  console.log(verdict.failed === 0 ? "RESULT: ALL PASS" : `RESULT: SOME FAILED (${verdict.failed})`);
  process.exit(verdict.failed === 0 ? 0 : 1);
}, (e) => {
  console.log(`FAIL kspanel bench: the run ended early: ${e.stack || e.message}`);
  console.log("RESULT: SOME FAILED (1)");
  process.exit(1);
});
