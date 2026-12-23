// Tabs of a kspanel window's page: a row of titles, and under it the tabs' boxes, one in sight.
// **Every tab's box stays in the page.** One that does not show is only out of sight, so its
// parts keep what they hold, a log keeps its place, and the tabs are as large as their largest
// box.
// **The row of titles is one stop for the Tab key.** The arrow keys, Home and End move along it,
// and the box under the focused title shows at once: every box is already there.
// The members are set in lib/kspanel/docs/SPEC-page.md, and the reasons in lib/kspanel/docs/DESIGN-gui.md.

export function makeTabs(one, tools) {
  const id = one.id;
  const el = tools.element("div", "tabs");
  const list = tools.element("div", "tab-list");
  list.setAttribute("role", "tablist");
  const stack = tools.element("div", "tab-stack");
  el.append(list, stack);
  // Each tab: the part `makeTab` made, with its `title` in the row and its box `el`.
  const tabs = [];
  let chosen = 0;

  function show(index) {
    chosen = index;
    tabs.forEach((tab, at) => {
      tab.title.setAttribute("aria-selected", String(at === index));
      tab.title.tabIndex = at === index ? 0 : -1;
      tab.el.classList.toggle("tab-away", at !== index);
    });
  }

  // The person's choice shows at once: the program keeps it, and does not send it back.
  function choose(index) {
    if (index === chosen) return;
    show(index);
    tools.send(id, "choose", index);
  }

  list.addEventListener("keydown", (e) => {
    const at = tabs.findIndex((tab) => tab.title === document.activeElement);
    if (at < 0) return;
    const last = tabs.length - 1;
    const to = { ArrowRight: at === last ? 0 : at + 1, ArrowLeft: at === 0 ? last : at - 1,
      Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    choose(to);
    tabs[to].title.focus();
  });

  function hold(tab) {
    const index = tabs.length;
    tab.title.addEventListener("click", () => choose(index));
    tabs.push(tab);
    list.append(tab.title);
    stack.append(tab.el);
    show(chosen);
  }

  function take(change) {
    if ("chosen" in change) show(change.chosen);
  }

  return { el, says: list, hold, take };
}

// One tab: its title in the row, and the column that holds its parts.
export function makeTab(one, tools) {
  const title = tools.element("button", "tab");
  title.type = "button";
  title.id = `w${one.id}t`;
  title.setAttribute("role", "tab");
  title.setAttribute("aria-controls", `w${one.id}`);
  const el = tools.element("div", "column tab-box");
  el.id = `w${one.id}`;
  el.setAttribute("role", "tabpanel");
  el.setAttribute("aria-labelledby", title.id);
  return { el, title, control: title, caption: title };
}
