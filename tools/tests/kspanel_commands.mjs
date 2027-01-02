// The checks of kspanel's parts that hold parts, and of a window's commands, on the valve bench
// in a headless Chromium: a group, tabs, a splitter, the menu bar, a part's own menu, a message,
// the file dialog and the clipboard. `tools/tests/kspanel_bench.mjs` starts the bench and the
// browser, and calls each section here in turn.
// **Every part is used by real presses and keys.** The log that the bench saves is read back
// from disk, and what it copies from the browser's clipboard.
import fs from "fs";
import path from "path";
import { accessible } from "../../ksmd/tests/browser/axe.mjs";
import { SHIFT, verdict, wait, waitFor } from "../../ksmd/tests/browser/drive.mjs";
import { atEnd, cell, check, DARK, inCell, lineCount, lines, LIT, part, textOf } from "./kspanel_tab.mjs";

// A name on the menu bar, an item of the bar's menu of that title, an item of the part's own menu
// that is open, the dialog that stands, and something in it by its name.
const barName = (menu) => `document.querySelector('#bar .menu-name[data-name="${menu}"]')`;
const barItem = (menu, item) =>
  `document.querySelector('#bar [role="menu"][aria-label="${menu}"] [data-name="${item}"]')`;
const ownItem = (item) => `document.querySelector('#layer .menu.context:not([hidden]) [data-name="${item}"]')`;
const ownOpen = "(document.querySelector('#layer .menu.context:not([hidden])') !== null)";
const DIALOG = "document.querySelector('#layer dialog[open]')";
const inDialog = (name) => `${DIALOG}.querySelector('[data-name="${name}"]')`;
const focusName = "document.activeElement.dataset.name";
const sentSince = (from, test) => `window.eventsSent.slice(${from}).some((e) => ${test})`;
const sentCount = "window.eventsSent.length";

export async function benchHolders(t) {
  verdict.part = "group";
  check(await t.d.js(`(() => { const g = ${part("valve group")};
    return g.tagName === "FIELDSET" && g.firstElementChild.tagName === "LEGEND" &&
      g.firstElementChild.textContent === "Valves" && g.contains(${part("Valves")}); })()`),
  "a group is a fieldset whose legend is its title, around the parts made in it");

  verdict.part = "tabs";
  const tab = (name) => part(name);
  const panelOf = (name) => `document.getElementById(${tab(name)}.getAttribute("aria-controls"))`;
  const shows = (name) => `(getComputedStyle(${panelOf(name)}).visibility === "visible")`;
  check(await t.d.js(`(() => { const list = ${part("Screens")}; const tabs = list.querySelectorAll('[role="tab"]');
    return list.getAttribute("role") === "tablist" && list.getAttribute("aria-label") === "Screens" &&
      tabs.length === 2 && tabs[0].getAttribute("aria-selected") === "true" && tabs[0].tabIndex === 0 &&
      tabs[1].getAttribute("aria-selected") === "false" && tabs[1].tabIndex === -1 &&
      ${panelOf("Device")}.getAttribute("role") === "tabpanel" &&
      ${panelOf("Device")}.getAttribute("aria-labelledby") === tabs[0].id; })()`) &&
    await t.d.js(`${shows("Device")} && !${shows("Counterpart")}`),
  "the tabs are a tablist of two tabs with one Tab stop, and the first tab shows");
  // The keyboard: the arrow keys choose, and the box under the focused tab shows at once.
  let from = await t.d.js(sentCount);
  await t.d.js(`${tab("Device")}.focus()`);
  await t.d.press("ArrowRight");
  check(await t.d.js(focusName) === "Counterpart" && await t.d.js(`${shows("Counterpart")} && !${shows("Device")}`) &&
    await t.d.until(sentSince(from, "e.kind === 'choose' && e.value === 1")),
  "the right arrow moves to the next tab, shows its parts, and tells the program");
  await t.d.press("ArrowRight");
  check(await t.d.js(focusName) === "Device" && await t.d.js(shows("Device")), "past the last tab it goes on at the first");
  await t.d.press("End");
  check(await t.d.js(focusName) === "Counterpart", "End chooses the last tab");
  await t.d.press("Home");
  check(await t.d.js(focusName) === "Device", "and Home the first");
  await t.d.press("ArrowLeft");
  check(await t.d.js(focusName) === "Counterpart" && await t.d.js(shows("Counterpart")),
    "the left arrow goes round the other way");
  // One Tab stop: Tab leaves the row of tabs for the first part of the tab that shows.
  await t.d.press("Tab");
  check(await t.d.js(focusName) === "Port", "Tab leaves the row of tabs for the first part of the tab that shows",
    await t.d.js(focusName));
  // This tab's parts work, and the device's tab goes on taking the program's changes.
  const hiddenLines = await t.d.js(lineCount("Traffic"));
  await t.d.js("document.activeElement.select()");
  await t.d.type("9200");
  await t.press(part("Listen"));
  check(await t.d.until(`${textOf("served")} === 'Listening on port 9200' && ${part("Port")}.disabled`) &&
    await t.d.js(`${lines("Server log")}[0]`) === "listen 9200",
  "the second tab's parts are used, and the program answers");
  check(await t.d.until(`${lineCount("Traffic")} > ${hiddenLines}`),
    "a log on the tab that does not show still takes the lines of the program's timer");
  verdict.part = "tabs: reload";
  check(await t.d.reload(`${part("served")} !== null`), "the page loads again");
  check(await t.d.js(`${shows("Counterpart")} && !${shows("Device")}`) &&
    await t.d.js(`${tab("Counterpart")}.getAttribute("aria-selected")`) === "true" &&
    await t.d.js(textOf("served")) === "Listening on port 9200",
  "after a reload the chosen tab shows again, with what its parts held");
  await t.watchEvents();
  await t.press(tab("Device"));
  check(await t.d.js(`${shows("Device")} && !${shows("Counterpart")}`) && await t.d.until(atEnd("Traffic")),
    "a press on a tab shows its parts, and the log there stands at its newest line");

  verdict.part = "splitter";
  const bar = part("Device and tables");
  const firstWide = `${bar}.previousElementSibling.getBoundingClientRect().width`;
  check(await t.d.js(`(() => { const b = ${bar};
    return b.getAttribute("role") === "separator" && b.tabIndex === 0 && b.getAttribute("aria-valuenow") === "30" &&
      b.getAttribute("aria-valuemin") === "5" && b.getAttribute("aria-valuemax") === "95" &&
      b.getAttribute("aria-orientation") === "vertical" && b.getAttribute("aria-label") === "Device and tables"; })()`),
  "the divider is a separator that says where it stands, and takes the focus");
  const [room, wide] = await t.d.js(`[${bar}.parentElement.getBoundingClientRect().width - ${bar}.offsetWidth, ${firstWide}]`);
  check(Math.abs(wide / room - 0.30) < 0.01, "the first pane takes the share the program set", `${wide} of ${room}`);
  // A drag with the mouse: the pane follows the pointer, and the program learns where it was left.
  from = await t.d.js(sentCount);
  const [x, y] = await t.d.js(`(() => { const r = ${bar}.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await t.page("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
  await t.page("Input.dispatchMouseEvent", { type: "mouseMoved", x: x + 60, y, button: "left", buttons: 1 });
  await t.page("Input.dispatchMouseEvent", { type: "mouseMoved", x: x + 120, y, button: "left", buttons: 1 });
  check(Math.abs(await t.d.js(firstWide) - (wide + 120)) <= 1 && await t.d.js(sentCount) === from,
    "while the divider is dragged the pane follows the pointer, and nothing is sent yet", `${await t.d.js(firstWide)}`);
  await t.page("Input.dispatchMouseEvent", { type: "mouseReleased", x: x + 120, y, button: "left", clickCount: 1 });
  await t.d.quiet();
  const left = Math.round((wide + 120) / room * 100);
  check(await t.d.until(sentSince(from, `e.kind === 'number' && e.value === ${left}`)) &&
    await t.d.js(`${bar}.getAttribute("aria-valuenow")`) === String(left) &&
    Math.abs(await t.d.js(firstWide) - (wide + 120)) <= 1,
  "released, it stays where it was left, and that place goes to the program in percent",
  await t.d.js("JSON.stringify(window.eventsSent.slice(-1))"));
  // The keyboard: the arrow keys, Home and End, on the focused divider.
  check(await t.d.js(focusName) === "Device and tables", "the divider has the focus after the drag");
  await t.d.press("ArrowLeft");
  await t.d.press("ArrowLeft");
  check(await t.d.js(`${bar}.getAttribute("aria-valuenow")`) === String(left - 4) &&
    await t.d.until(sentSince(from, `e.kind === 'number' && e.value === ${left - 4}`)),
  "each left arrow moves it two percent, and tells the program");
  await t.d.press("End");
  check(await t.d.js(`${bar}.getAttribute("aria-valuenow")`) === "95" && Math.abs(await t.d.js(firstWide) / room - 0.95) < 0.01,
    "End gives the first pane the most it can have");
  await t.d.press("Home");
  check(await t.d.js(`${bar}.getAttribute("aria-valuenow")`) === "5", "and Home the least");
  await t.d.press("ArrowRight");
  for (let k = 0; k < 14; k++) await t.d.press("ArrowRight");
  check(await t.d.until(sentSince(from, "e.kind === 'number' && e.value === 35")), "the right arrow moves it back");
  // The other splitter stands level, between the panel and the log: the up and down arrows move it.
  const level = part("Panel and log");
  check(await t.d.js(`${level}.getAttribute("aria-orientation")`) === "horizontal", "a splitter of stacked panes has a level divider");
  const high = await t.d.js(`${level}.previousElementSibling.getBoundingClientRect().height`);
  await t.d.js(`${level}.focus()`);
  await t.d.press("ArrowUp");
  check(await t.d.js(`${level}.previousElementSibling.getBoundingClientRect().height`) < high &&
    await t.d.until(sentSince(from, "e.kind === 'number' && e.value === 58")),
  "the up arrow makes its upper pane lower");
  verdict.part = "splitter: reload";
  check(await t.d.reload(`${part("Device and tables")} !== null`), "the page loads again");
  check(await t.d.js(`${bar}.getAttribute("aria-valuenow")`) === "35" && Math.abs(await t.d.js(firstWide) / room - 0.35) < 0.01 &&
    await t.d.js(`${level}.getAttribute("aria-valuenow")`) === "58",
  "after a reload both dividers stand where they were left");
  await t.watchEvents();
}

export async function benchMenus(t) {
  verdict.part = "menu bar";
  check(await t.d.js(`(() => { const b = document.querySelector('#bar [role="menubar"]');
    const names = b.querySelectorAll(':scope > [role="none"] > [role="menuitem"][aria-haspopup="menu"]');
    return names.length === 4 && [...names].filter((n) => n.tabIndex === 0).length === 1 &&
      [...names].every((n) => n.getAttribute("aria-expanded") === "false") &&
      b.querySelectorAll('[role="menu"]:not([hidden])').length === 0 &&
      b.getBoundingClientRect().bottom <= document.getElementById("screen").getBoundingClientRect().top + 1; })()`),
  "the bar stands above the window's parts: four menus, all closed, one Tab stop");
  const open = (menu) => `(${barName(menu)}.getAttribute("aria-expanded") === "true")`;
  // The pointer over a name opens nothing. The fixed wait proves that nothing happens.
  await t.d.point('#bar .menu-name[data-name="Edit"]');
  await wait(300);
  check(await t.d.js(`!${open("Edit")}`), "the pointer over a menu's name opens nothing");
  // The keyboard walk.
  await t.d.js(`${part("connect")}.focus()`);
  await t.d.js(`${barName("File")}.focus()`);
  await t.d.press("ArrowRight");
  check(await t.d.js(focusName) === "Edit" && await t.d.js(`!${open("Edit")}`), "the right arrow moves along the bar");
  await t.d.press("ArrowDown");
  check(await t.d.js(open("Edit")) && await t.d.js(focusName) === "Copy screen" &&
    await t.d.js("document.activeElement.getAttribute('role')") === "menuitem",
  "the down arrow opens the menu, with the focus on its first item");
  await t.d.press("ArrowDown");
  const second = await t.d.js(focusName);
  await t.d.press("ArrowDown");
  const third = await t.d.js(focusName);
  await t.d.press("ArrowDown");
  check(second === "Copy log" && third === "Clear log" && await t.d.js(focusName) === "Copy screen",
    "the down arrow walks the items, passes the line between them, and goes round", `${second} ${third}`);
  await t.d.press("End");
  check(await t.d.js(focusName) === "Clear log", "End goes to the last item");
  await t.d.press("ArrowLeft");
  check(await t.d.js(open("File")) && await t.d.js(`!${open("Edit")}`) && await t.d.js(focusName) === "Save log…",
    "the left arrow opens the menu before it");
  // An item with a mark: Enter chooses it, the program clears the mark, and the focus goes back.
  await t.d.press("ArrowDown");
  check(await t.d.js("document.activeElement.getAttribute('role')") === "menuitemcheckbox" &&
    await t.d.js("document.activeElement.getAttribute('aria-checked')") === "true", "an item with a mark says that it is set");
  await t.d.press("Enter");
  check(await t.d.js(`!${open("File")}`) && await t.d.js(focusName) === "connect",
    "Enter chooses the item: the menu closes, and the focus stands where it stood before the bar");
  check(await t.d.until(`${part("Log")}.getAttribute("aria-pressed") === "false" &&
    ${barItem("File", "Keep log")}.getAttribute("aria-checked") === "false"`),
  "the item's function ran: the Log toggle is out, and the item's mark is clear");
  await t.press(part("Log"));
  check(await t.d.until(`${barItem("File", "Keep log")}.getAttribute("aria-checked") === "true"`),
    "a press on the toggle sets the item's mark again, in a menu that is closed");
  // Escape closes a menu and gives the focus back; Tab leaves the bar in one step.
  await t.d.js(`${barName("File")}.focus()`);
  await t.d.press("Enter");
  check(await t.d.js(open("File")) && await t.d.js(focusName) === "Save log…", "Enter opens a menu too");
  await t.d.press("Escape");
  check(await t.d.js(`!${open("File")}`) && await t.d.js(focusName) === "Log",
    "Escape closes it, and the focus stands where it stood before the bar", await t.d.js(focusName));
  await t.press(barName("File"));
  await t.press(barName("File"));
  check(await t.d.js(`!${open("File")}`) && await t.d.js(focusName) === "Log",
    "so it does after a second press on the menu's title", await t.d.js(focusName));
  // A press on the window's blank leaves the focus nowhere, so no part has it to take back.
  for (const set of ["false", "true"]) {
    await t.d.js("document.activeElement.blur()");
    await t.press(barName("File"));
    await t.press(barItem("File", "Keep log"));
    check(await t.d.until(`${barItem("File", "Keep log")}.getAttribute("aria-checked") === "${set}"`) &&
      await t.d.js(focusName) === "File", "with no part in focus before the bar, an item gives it to none",
    await t.d.js(focusName));
  }
  await t.d.press("Tab");
  check(await t.d.js("!document.getElementById('bar').contains(document.activeElement)") &&
    await t.d.js(focusName) === "Device", "Tab leaves the bar in one step, for the tabs", await t.d.js(focusName));
  // The mouse: a press opens, a press elsewhere closes, and with a menu open the pointer moves on.
  await t.press(barName("Edit"));
  check(await t.d.js(open("Edit")), "a press on a name opens its menu");
  await t.d.point('#bar .menu-name[data-name="Help"]');
  check(await t.d.js(`${open("Help")} && !${open("Edit")}`), "with a menu open, the pointer over another name opens that one");
  await t.press(part("status"));
  check(await t.d.js(`!${open("Help")}`), "a press elsewhere closes the menu");
  // A finger enters a name as it presses it, and its click comes after.
  const tap = async (menu) => {
    const [x, y] = await t.d.js(`(() => { const r = ${barName(menu)}.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await t.page("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await t.page("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  await tap("File");
  check(await t.d.until(open("File")), "a finger's tap opens a menu");
  await tap("Edit");
  // The fixed wait lets the tap's click come, which once closed the menu again.
  await wait(500);
  check(await t.d.js(`${open("Edit")} && !${open("File")}`), "a tap on another name opens that menu");
  await t.press(part("status"));
}

// The keyboard's menu key, by the browser's own key event.
async function menuKey(t) {
  const key = { key: "ContextMenu", code: "ContextMenu", windowsVirtualKeyCode: 93, nativeVirtualKeyCode: 93 };
  await t.page("Input.dispatchKeyEvent", { ...key, type: "rawKeyDown" });
  await t.page("Input.dispatchKeyEvent", { ...key, type: "keyUp" });
  await t.d.quiet();
}

export async function benchOwnMenus(t) {
  verdict.part = "a part's menu";
  await t.press(part("Traffic"), "right");
  check(await t.d.js(ownOpen) && await t.d.js(focusName) === "Copy log" &&
    await t.d.js(`(() => { const m = document.querySelector('#layer .menu.context:not([hidden])');
      return m.getAttribute("role") === "menu" && m.getAttribute("aria-label") === "Traffic" &&
        m.querySelectorAll('[role="menuitem"]').length === 3 && m.querySelectorAll('[role="separator"]').length === 1; })()`),
  "a right press on the log opens the log's own menu, named by the log, with the focus on its first item");
  check(await t.d.js(`(() => { const m = document.querySelector('#layer .menu.context:not([hidden])').getBoundingClientRect();
    const l = ${part("Traffic")}.getBoundingClientRect();
    return m.left >= l.left && m.top >= l.top && m.right <= innerWidth && m.bottom <= innerHeight; })()`),
  "it opens where the pointer was, inside the window");
  await t.d.press("ArrowUp");
  check(await t.d.js(focusName) === "Clear log", "the up arrow goes round to the last item");
  await t.d.press("Escape");
  check(await t.d.js(`!(${ownOpen})`) && await t.d.js(focusName) === "Traffic", "Escape closes it, and the log has the focus again");
  await menuKey(t);
  check(await t.d.js(ownOpen) && await t.d.js(focusName) === "Copy log", "the keyboard's menu key opens it on the focused log");
  await t.d.press("Escape");
  await t.d.press("F10", SHIFT);
  check(await t.d.js(ownOpen), "and so does Shift+F10");
  await t.press(part("status"));
  check(await t.d.js(`!(${ownOpen})`), "a press elsewhere closes it");
  // Shift with the right button asks for the browser's own menu: the page opens none.
  await t.press(part("Traffic"), "right", SHIFT);
  check(await t.d.js(`!(${ownOpen})`), "Shift with a right press leaves the browser's own menu");
  await t.d.press("Escape");
  // An item chosen by Enter reaches the program.
  check(await t.d.js(lineCount("Traffic")) > 0, "the log holds lines");
  await t.press(part("Traffic"), "right");
  await t.d.press("End");
  await t.d.press("Enter");
  check(await t.d.until(`${lineCount("Traffic")} < 5`) && await t.d.js(`!(${ownOpen})`),
    "Enter on Clear log empties the log, and the menu closes");
  // An image takes no focus, so its menu comes by the mouse alone.
  await t.press(part("Device screen"), "right");
  check(await t.d.js(ownOpen) && await t.d.js(focusName) === "Copy screen", "a right press on the picture opens the picture's own menu");
  await t.d.press("Escape");
}

export async function benchQuestions(t, server) {
  verdict.part = "message";
  // The E-stop of the earlier checks is taken off, so that the valves can close.
  await t.press(inCell("Inputs", 3, 1));
  check(await t.d.until(`${inCell("Inputs", 3, 1)}.textContent === 'OFF'`), "the E-stop is off again");
  await t.d.js(`window.keptTable = ${part("Valves")}; window.keptLog = ${part("Traffic")}; true`);
  let from = await t.d.js(sentCount);
  await t.d.js(`${part("Close all…")}.focus()`);
  await t.d.press("Enter");
  check(await t.d.until(`${DIALOG} !== null`), "the button's question opens a dialog");
  check(await t.d.js(`(() => { const d = ${DIALOG};
    return d.matches(":modal") && d.getAttribute("role") === "alertdialog" &&
      document.getElementById(d.getAttribute("aria-labelledby")).textContent === "Close all valves?" &&
      document.getElementById(d.getAttribute("aria-describedby")).textContent === "Every valve that is not locked starts to close." &&
      [...d.querySelectorAll("button")].map((b) => b.textContent).join("|") === "Close all|Cancel"; })()`),
  "it is modal, named by its title and described by its text, with the program's two buttons");
  check(await t.d.js(focusName) === "Close all", "the focus is on the first button, as a Windows message box's default");
  check(await t.d.js(`window.keptTable === ${part("Valves")} && window.keptTable.isConnected && window.keptLog === ${part("Traffic")}`),
    "the dialogs' part was made by this first question, and no other part was built again");
  await t.d.press("Tab");
  const tabbed = await t.d.js(focusName);
  await t.d.press("Tab", SHIFT);
  check(tabbed === "Cancel" && await t.d.js(focusName) === "Close all", "Tab moves between the dialog's buttons", tabbed);
  // A press on a part under the dialog reaches nothing. The fixed wait proves that nothing happens.
  const before = await t.d.js(sentCount);
  await t.press(part("connect"));
  await wait(300);
  check(await t.d.js(`${DIALOG} !== null`) && await t.d.js(textOf("connect")) === "Disconnect" &&
    await t.d.js(sentCount) === before, "while it stands, a press on a part under it does nothing");
  await t.d.press("Escape");
  check(await t.d.until(`${DIALOG} === null`) && await t.d.until(sentSince(from, "e.kind === 'answer' && e.value === 1")) &&
    await t.d.js(focusName) === "Close all…",
  "Escape answers with the last button, the dialog closes, and the focus is back on the button that asked");
  check(await t.d.js(`${cell("Valves", 1, 2)}.dataset.tint`) === "green", "and nothing was closed");
  // The same question from the menu bar, answered by a press on its first button.
  await t.press(barName("Device"));
  await t.press(barItem("Device", "Close all valves…"));
  check(await t.d.until(`${DIALOG} !== null`) && await t.d.js(focusName) === "Close all", "the menu's item asks the same question");
  await t.press(inDialog("Close all"));
  check(await t.d.until(`${DIALOG} === null`) && await t.d.until(`${lines("Traffic")}.some((l) => l.endsWith("rx OK CLOSING ALL"))`),
    "a press on the first button closes the valves", (await t.d.js(lines("Traffic"))).slice(-2).join(" | "));
  // A dialog stands over a reload, and a notice has one button.
  await t.press(barName("Help"));
  await t.press(barItem("Help", "About"));
  check(await t.d.until(`${DIALOG} !== null`) && await t.d.js(focusName) === "OK", "a notice is a dialog with one button");
  await accessible(t.d.js, "the bench with a message standing");
  check(await t.d.reload(`${DIALOG} !== null`) &&
    await t.d.js(`document.getElementById(${DIALOG}.getAttribute("aria-labelledby")).textContent`) === "About the valve bench",
  "after a reload the dialog that stood stands again");
  await t.watchEvents();
  await t.d.press("Enter");
  check(await t.d.until(`${DIALOG} === null`), "Enter presses the focused button, and the dialog closes");
  check(server.child.exitCode === null, "the program runs on");
}

export async function benchFiles(t, files) {
  verdict.part = "file dialog";
  const note = `${DIALOG}.querySelector('[role="status"]').textContent`;
  const listed = `[...${inDialog("Folders and files")}.options].map((o) => o.textContent).join("|")`;
  // A handful of lines to save: the bench's keys, by Enter on a focused button.
  await t.d.js(`${part("Right")}.focus()`);
  for (let k = 0; k < 3; k++) await t.d.press("Enter");
  check(await t.d.until(`${lines("Traffic")}.filter((l) => l.endsWith("rx OK KEY RIGHT")).length === 3`), "the log holds new lines");
  // File > Save log…, by the keyboard.
  await t.d.js(`${barName("File")}.focus()`);
  await t.d.press("ArrowDown");
  await t.d.press("Enter");
  check(await t.d.until(`${DIALOG} !== null`), "Save log… opens the file dialog");
  check(await t.d.js(`(() => { const d = ${DIALOG};
    return d.matches(":modal") && d.getAttribute("role") === null &&
      document.getElementById(d.getAttribute("aria-labelledby")).textContent === "Save the log"; })()`) &&
    await t.d.js(`${inDialog("Folder")}.value`) === files && await t.d.js(listed) === "sub/|old.log" &&
    await t.d.js(focusName) === "File name" && await t.d.js("document.activeElement.value") === "bench.log",
  "it shows the program's working folder: its folder first, then its file, and the offered name with the focus",
  `${await t.d.js(`${inDialog("Folder")}.value`)} ${await t.d.js(listed)}`);
  check(await t.d.js(`document.querySelector('label[for="' + ${inDialog("Folder")}.id + '"]').textContent`) === "Folder" &&
    await t.d.js(`${inDialog("Folders and files")}.getAttribute("aria-label")`) === "Folders and files",
  "each field has its label, and the list its name");
  await accessible(t.d.js, "the bench with the file dialog standing");
  // The list, by the keyboard: Enter on a folder shows that folder, and Up the one above.
  await t.d.js(`${inDialog("Folders and files")}.focus()`);
  await t.d.press("ArrowDown");
  await t.d.press("Enter");
  check(await t.d.until(`${inDialog("Folder")}.value.endsWith("sub")`) && await t.d.js(listed) === "inner.txt",
    "Enter on a folder in the list shows that folder", await t.d.js(listed));
  await t.press(inDialog("Up"));
  check(await t.d.until(`${inDialog("Folder")}.value === ${JSON.stringify(files)}`) && await t.d.js(listed) === "sub/|old.log",
    "Up shows the folder above");
  // A folder written into the folder field.
  await t.press(inDialog("Folder"));
  await t.d.js("document.activeElement.select()");
  await t.d.type("sub");
  await t.d.press("Enter");
  check(await t.d.until(`${inDialog("Folder")}.value.endsWith("sub")`), "a folder written in the folder field is shown at Enter");
  await t.press(inDialog("Up"));
  check(await t.d.until(`${inDialog("Folder")}.value === ${JSON.stringify(files)}`), "and Up leaves it again");
  // A file chosen in the list is the name; an existing file is asked for twice.
  const [x, y] = await t.d.js(`(() => { const r = ${inDialog("Folders and files")}.options[1].getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  for (const type of ["mousePressed", "mouseReleased"]) {
    await t.page("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  }
  await t.d.quiet();
  check(await t.d.js(`${inDialog("File name")}.value`) === "old.log", "a press on a file in the list writes its name in the name field");
  await t.press(inDialog("Save"));
  check(await t.d.until(`${note}.startsWith("A file of that name exists.")`) && await t.d.js(`${DIALOG} !== null`) &&
    fs.readFileSync(path.join(files, "old.log"), "utf8") === "old\n",
  "Save on an existing file asks first, and writes nothing", await t.d.js(note));
  // A name that starts with a space is that file's, not the one without it.
  for (const [name, give] of [["two.log", () => t.press(inDialog("Save"))], ["three.log", () => t.d.press("Enter")]]) {
    const spaced = path.join(files, ` ${name}`);
    fs.writeFileSync(spaced, "spaced\n");
    await t.press(inDialog("File name"));
    await t.d.js("document.activeElement.select()");
    await t.d.type(` ${name}`);
    await give();
    await t.d.quiet();
    check(await t.d.js(`${DIALOG} !== null && ${note}.startsWith("A file of that name exists.")`) &&
      !fs.existsSync(path.join(files, name)) && fs.readFileSync(spaced, "utf8") === "spaced\n",
    `a file whose name starts with a space is asked for by its own name: " ${name}"`);
    fs.rmSync(spaced);
  }
  // Another name, by real keys, and Enter in the name field.
  await t.press(inDialog("File name"));
  await t.d.js("document.activeElement.select()");
  await t.d.type("saved.log");
  const shown = await t.d.js(lines("Traffic"));
  await t.d.press("Enter");
  check(await t.d.until(`${DIALOG} === null`), "Enter in the name field gives the name, and the dialog closes");
  const target = path.join(files, "saved.log");
  check(await waitFor(() => fs.existsSync(target)) && await t.d.until(`${textOf("note")}.startsWith("Saved ")`),
    "the program wrote the file the person named", await t.d.js(textOf("note")));
  const saved = fs.readFileSync(target, "utf8").split("\n").slice(0, -1);
  check(saved.length >= shown.length && shown.every((line, at) => saved[at] === line) &&
    await t.d.js(textOf("note")) === `Saved ${saved.length} lines to ${target}`,
  "the file holds the log's lines, and the panel names the path it was given",
  `${saved.length} lines, ${await t.d.js(textOf("note"))}`);
  // Given up: Escape closes the dialog and writes nothing.
  await t.press(part("Traffic"), "right");
  await t.press(ownItem("Save log…"));
  check(await t.d.until(`${DIALOG} !== null`) && await t.d.js(listed) === "sub/|old.log|saved.log",
    "the log's own menu opens the dialog too, and the new file is listed", await t.d.js(listed));
  await t.d.type("x");
  await t.d.press("Escape");
  check(await t.d.until(`${DIALOG} === null`) && fs.readdirSync(files).sort().join("|") === "old.log|saved.log|sub",
    "Escape gives the dialog up, and no file is written");
}

// What the browser's clipboard holds now: its text, or the size and some pixels of its picture.
const clipText = "navigator.clipboard.readText()";
const clipPicture = `navigator.clipboard.read().then(async (items) => {
  const item = items.find((one) => one.types.includes("image/png"));
  if (!item) return null;
  const bitmap = await createImageBitmap(await item.getType("image/png"));
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const pen = canvas.getContext("2d");
  pen.drawImage(bitmap, 0, 0);
  const at = (x, y) => Array.from(pen.getImageData(x, y, 1, 1).data.slice(0, 3)).join();
  return { width: bitmap.width, height: bitmap.height, lit: [at(0, 24), at(1, 25)], dark: [at(0, 22), at(1, 27)] };
})`;

export async function benchClipboard(t, origin) {
  verdict.part = "clipboard";
  const grant = (setting) => Promise.all(["clipboard-read", "clipboard-write"].map((name) =>
    t.page("Browser.setPermission", { permission: { name }, setting, origin })));
  await grant("granted");
  // A text: Edit > Copy log, by the keyboard, which is the person's press.
  let from = await t.d.js(sentCount);
  await t.d.js(`${barName("Edit")}.focus()`);
  await t.d.press("ArrowDown");
  await t.d.press("ArrowDown");
  check(await t.d.js(focusName) === "Copy log", "the focus is on Copy log");
  const shown = await t.d.js(lines("Traffic"));
  await t.d.press("Enter");
  check(await t.d.until(sentSince(from, "e.kind === 'done' && e.value === true")) &&
    await t.d.until(`${textOf("note")} === 'Copied'`),
  "the page copies what the program names, and the program hears that it arrived");
  // **Windows keeps a text with its own line ends**, so the browser gives `\r\n` back there.
  const text = (await t.d.js(clipText)).replace(/\r\n/g, "\n");
  check(text.split("\n").slice(0, shown.length).join("\n") === shown.join("\n") && text.endsWith("\n"),
    "the clipboard holds the log's lines", JSON.stringify(text.slice(0, 80)));
  // A picture: the screen's own menu, by the mouse.
  from = await t.d.js(sentCount);
  await t.press(part("Device screen"), "right");
  await t.press(ownItem("Copy screen"));
  check(await t.d.until(sentSince(from, "e.kind === 'done' && e.value === true")), "a picture is copied at a press too");
  const picture = await t.d.js(clipPicture);
  check(picture !== null && picture.width === 256 && picture.height === 128 &&
    picture.lit.every((p) => p === LIT.join()) && picture.dark.every((p) => p === DARK.join()),
  "the clipboard holds a PNG of the screen as the window shows it: twice as large, each pixel a sharp square",
  JSON.stringify(picture));
  // A browser that refuses: the program hears it, and says so.
  await grant("denied");
  from = await t.d.js(sentCount);
  await t.press(part("Device screen"), "right");
  await t.press(ownItem("Copy screen"));
  check(await t.d.until(sentSince(from, "e.kind === 'done' && e.value === false")) &&
    await t.d.until(`${textOf("note")} === 'The browser refused the copy'`),
  "where the browser refuses the copy, the program hears it and tells the person");
  await grant("granted");
}

export async function benchLater(t, browser) {
  verdict.part = "accessibility: later parts";
  // The second tab, an open menu of the bar and a part's own menu, on a light and a dark screen.
  await t.press(part("Counterpart"));
  await accessible(t.d.js, "the bench on its second tab");
  await t.press(part("Device"));
  await t.press(barName("File"));
  await accessible(t.d.js, "the bench with a menu of the bar open, on a light screen");
  await t.page("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
  await t.d.frames(3);
  await accessible(t.d.js, "the bench with a menu of the bar open, on a dark screen");
  await t.d.press("Escape");
  await t.press(part("Traffic"), "right");
  await accessible(t.d.js, "the bench with the log's own menu open, on a dark screen");
  await t.d.press("ArrowDown");
  await t.d.press("Enter");
  check(await t.d.until(`${DIALOG} !== null`), "the file dialog opens on the dark screen");
  await accessible(t.d.js, "the bench with the file dialog standing, on a dark screen");
  await t.d.press("Escape");
  check(await t.d.until(`${DIALOG} === null`), "and closes");
  await t.page("Emulation.setEmulatedMedia", { features: [] });
  check(browser.blocked.length === 0, "the page does nothing its Content-Security-Policy refuses",
    browser.blocked.slice(0, 5).join(" | "));
}
