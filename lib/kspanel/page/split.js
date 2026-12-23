// A splitter of a kspanel window's page: two panes, and a divider between them that the person
// moves. The divider is dragged with the mouse, and moved by the arrow keys, Home and End while
// it has the focus. **Where it is left goes to the program**, which keeps it: at the end of a
// drag, and at each key.
// The members are set in lib/kspanel/docs/SPEC-page.md, and the reasons in lib/kspanel/docs/DESIGN-gui.md.

// The bounds of the first pane's share of the length [percent], as `lib/kspanel/split.kspl` holds
// them, and how far one arrow key moves the divider.
const MIN_SHARE = 5;
const MAX_SHARE = 95;
const KEY_STEP = 2;

export function makeSplit(one, tools) {
  const id = one.id;
  const stacked = one.stacked;
  const el = tools.element("div", stacked ? "split stacked" : "split");
  const divider = tools.element("div", "split-bar");
  divider.tabIndex = 0;
  divider.setAttribute("role", "separator");
  // A divider that stands upright parts a left pane from a right one.
  divider.setAttribute("aria-orientation", stacked ? "horizontal" : "vertical");
  divider.setAttribute("aria-valuemin", String(MIN_SHARE));
  divider.setAttribute("aria-valuemax", String(MAX_SHARE));
  const panes = [];
  let share = 50;
  // The last share the program has: a drag that is given up goes back to it.
  let known = 50;

  // The two panes share the room that the divider leaves, by their growth.
  function show(value) {
    share = Math.min(MAX_SHARE, Math.max(MIN_SHARE, value));
    divider.setAttribute("aria-valuenow", String(Math.round(share)));
    if (panes[0]) panes[0].el.style.flexGrow = String(share);
    if (panes[1]) panes[1].el.style.flexGrow = String(100 - share);
  }

  // **The program keeps whole percents**; the page keeps the place the person chose.
  function report() {
    known = Math.round(share);
    tools.send(id, "number", known);
  }

  // The share that puts the divider's middle under the pointer.
  function under(e) {
    const box = el.getBoundingClientRect();
    const thick = stacked ? divider.offsetHeight : divider.offsetWidth;
    const along = stacked ? e.clientY - box.top : e.clientX - box.left;
    const room = (stacked ? box.height : box.width) - thick;
    return room > 0 ? (along - thick / 2) / room * 100 : share;
  }

  let dragging = false;
  divider.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    dragging = true;
    divider.setPointerCapture(e.pointerId);
    divider.focus();
    // No text is selected while the pointer moves across the panes.
    e.preventDefault();
  });
  divider.addEventListener("pointermove", (e) => {
    if (dragging) show(under(e));
  });
  divider.addEventListener("pointerup", (e) => {
    if (!dragging) return;
    dragging = false;
    show(under(e));
    report();
  });
  divider.addEventListener("pointercancel", () => {
    dragging = false;
    show(known);
  });
  divider.addEventListener("keydown", (e) => {
    const back = stacked ? "ArrowUp" : "ArrowLeft";
    const on = stacked ? "ArrowDown" : "ArrowRight";
    const to = { [back]: share - KEY_STEP, [on]: share + KEY_STEP, Home: MIN_SHARE, End: MAX_SHARE }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    show(Math.round(to));
    report();
  });

  function hold(pane) {
    pane.el.classList.add("pane");
    panes.push(pane);
    if (panes.length === 1) el.append(pane.el, divider);
    else el.append(pane.el);
    show(share);
  }

  function take(change) {
    if ("share" in change) {
      known = change.share;
      show(known);
    }
  }

  // A pane the program hid takes no room, and the divider goes with it: the other pane then
  // fills the splitter. The shares stay, so a pane shown again takes its share back.
  function paneShown() {
    divider.classList.toggle("gone", panes.some((pane) => pane.el.classList.contains("gone")));
  }

  return { el, says: divider, control: divider, hold, take, divider, paneShown };
}
