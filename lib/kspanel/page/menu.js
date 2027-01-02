// The menus of a kspanel window's page: the bar at the window's top, and a part's own menu, which
// a right click opens. An item is chosen by a press, or by Enter or Space.
// **A menu opens on a press or a key, never because the pointer passes over it.** Escape closes
// it, and the focus then stands where it stood before. The bar is one stop for the Tab key.
// **Shift with a right click leaves the browser's own menu**, with its Copy for a selected text.
// An item is named to the program by its place among every line of its part, counted from 0.
// The members are set in lib/kspanel/docs/SPEC-page.md, and the reasons in lib/kspanel/docs/DESIGN-gui.md.

// One menu's list: the element, and its lines as { el, item } with `item` false for a line that
// only parts items. `first` is the place of its first line among the part's lines.
function makeList(tools, pick) {
  const el = tools.element("div", "menu");
  el.setAttribute("role", "menu");
  el.hidden = true;
  let lines = [];
  el.addEventListener("click", (e) => {
    const line = lines.find((one) => one.el === e.target);
    if (line && line.item) pick(line);
  });

  function fill(items, first) {
    lines = items.map((one, at) => {
      if (one.line) {
        const line = tools.element("div", "menu-line");
        line.setAttribute("role", "separator");
        return { el: line, item: false };
      }
      const item = tools.element("div", "menu-item");
      item.tabIndex = -1;
      return { el: item, item: true, place: first + at };
    });
    el.replaceChildren(...lines.map((line) => line.el));
    update(items);
  }

  // Sets what an item shows: its text, its mark, and whether it can be chosen.
  function update(items) {
    items.forEach((one, at) => {
      const item = lines[at];
      if (!item.item) return;
      item.el.textContent = one.text;
      item.el.dataset.name = one.text;
      item.el.setAttribute("role", "checked" in one ? "menuitemcheckbox" : "menuitem");
      if ("checked" in one) item.el.setAttribute("aria-checked", String(one.checked));
      else item.el.removeAttribute("aria-checked");
      if (one.off) item.el.setAttribute("aria-disabled", "true");
      else item.el.removeAttribute("aria-disabled");
    });
  }

  // Whether `items` are the lines this list holds, so that they can change in place.
  const fits = (items) => items.length === lines.length &&
    items.every((one, at) => Boolean(one.line) !== lines[at].item);

  // Moves the focus among the items; `to` is "first", "last", or a step of 1 or -1.
  function move(to) {
    const items = lines.filter((line) => line.item);
    if (items.length === 0) return;
    const at = items.findIndex((line) => line.el === document.activeElement);
    const next = to === "first" ? 0 : to === "last" ? items.length - 1 :
      (at + to + items.length) % items.length;
    items[next].el.focus();
  }

  // What a key does inside the list; true where the key was the list's own.
  function key(e) {
    const line = lines.find((one) => one.el === document.activeElement);
    if (e.key === "ArrowDown") move(1);
    else if (e.key === "ArrowUp") move(-1);
    else if (e.key === "Home") move("first");
    else if (e.key === "End") move("last");
    else if ((e.key === "Enter" || e.key === " ") && line) pick(line);
    else return false;
    return true;
  }

  return { el, fill, update, fits, move, key };
}

const usable = (line) => line.el.getAttribute("aria-disabled") !== "true";

export function makeMenuBar(one, tools) {
  const id = one.id;
  const el = tools.element("div", "menu-bar");
  el.setAttribute("role", "menubar");
  // Each menu of the bar: { name, list }, `name` being the button that shows its title.
  let tops = [];
  let open = -1;
  // What had the focus before the bar took it, or null; it has it again once a menu closes.
  let before = null;

  function back(name) {
    if (before && before.isConnected && !before.disabled) before.focus();
    else name.focus();
  }

  function close() {
    if (open < 0) return;
    tops[open].list.el.hidden = true;
    tops[open].name.setAttribute("aria-expanded", "false");
    open = -1;
  }

  function show(index, focus) {
    close();
    open = index;
    tops[index].list.el.hidden = false;
    tops[index].name.setAttribute("aria-expanded", "true");
    if (focus) tops[index].list.move(focus);
  }

  // The bar is one stop for the Tab key: the name the arrow keys left last.
  function stand(index) {
    tops.forEach((top, at) => {
      top.name.tabIndex = at === index ? 0 : -1;
    });
  }

  function pick(line) {
    if (!usable(line)) return;
    const name = tops[open].name;
    close();
    back(name);
    tools.send(id, "choose", line.place);
  }

  function build(menus) {
    close();
    let first = 0;
    tops = menus.map((menu, index) => {
      const top = tools.element("div", "menu-top");
      top.setAttribute("role", "none");
      const name = tools.element("button", "menu-name");
      name.type = "button";
      name.id = `w${id}m${index}`;
      name.setAttribute("role", "menuitem");
      name.setAttribute("aria-haspopup", "menu");
      name.setAttribute("aria-expanded", "false");
      const list = makeList(tools, pick);
      list.fill(menu.items, first);
      first += menu.items.length;
      name.addEventListener("click", () => {
        if (open === index) {
          close();
          back(name);
        } else show(index, null);
        stand(index);
      });
      // With a menu open, the pointer over another name opens that one, as a desktop's bar does.
      // A finger enters as it presses, and its click would then close the menu again.
      name.addEventListener("pointerenter", (e) => {
        if (e.pointerType !== "touch" && open >= 0 && open !== index) show(index, null);
      });
      top.append(name, list.el);
      return { name, list, el: top };
    });
    el.replaceChildren(...tops.map((top) => top.el));
    stand(0);
  }

  function take(change) {
    if (!("menus" in change)) return;
    const same = change.menus.length === tops.length &&
      change.menus.every((menu, at) => tops[at].list.fits(menu.items));
    if (!same) build(change.menus);
    change.menus.forEach((menu, at) => {
      tops[at].name.textContent = menu.text;
      tops[at].name.dataset.name = menu.text;
      tops[at].list.el.setAttribute("aria-label", menu.text);
      tops[at].list.update(menu.items);
    });
    // A bar with no menu takes no room.
    el.hidden = tops.length === 0;
  }

  el.addEventListener("keydown", (e) => {
    const at = tops.findIndex((top) => top.el.contains(document.activeElement));
    if (at < 0) return;
    const count = tops.length;
    const beside = { ArrowRight: (at + 1) % count, ArrowLeft: (at + count - 1) % count }[e.key];
    if (open >= 0) {
      if (e.key === "Escape") {
        close();
        back(tops[at].name);
      } else if (beside !== undefined) {
        show(beside, "first");
        stand(beside);
      } else if (e.key === "Tab") {
        close();
        return;
      } else if (document.activeElement === tops[at].name && e.key === "ArrowDown") {
        tops[at].list.move("first");
      } else if (document.activeElement === tops[at].name && e.key === "ArrowUp") {
        tops[at].list.move("last");
      } else if (document.activeElement === tops[at].name || !tops[at].list.key(e)) {
        return;
      }
    } else if (beside !== undefined || e.key === "Home" || e.key === "End") {
      const to = e.key === "Home" ? 0 : e.key === "End" ? count - 1 : beside;
      stand(to);
      tops[to].name.focus();
    } else if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
      show(at, "first");
    } else if (e.key === "ArrowUp") {
      show(at, "last");
    } else {
      return;
    }
    e.preventDefault();
  });
  el.addEventListener("focusin", (e) => {
    if (!el.contains(e.relatedTarget)) before = e.relatedTarget;
  });
  // A press or a focus anywhere else closes the menu that is open.
  el.addEventListener("focusout", (e) => {
    if (!e.relatedTarget || !el.contains(e.relatedTarget)) close();
  });
  const outside = (e) => {
    if (!el.contains(e.target)) close();
  };
  document.addEventListener("pointerdown", outside);

  // `away` runs when the window is no longer shown here, and with `gone` when it is built anew.
  return { el, take, away: (gone) => {
    close();
    if (gone) document.removeEventListener("pointerdown", outside);
  } };
}

export function makeMenu(one, tools) {
  const id = one.id;
  const of = tools.part(one.for);
  const target = of.el;
  let before = null;

  function close() {
    list.el.hidden = true;
  }

  function pick(line) {
    if (!usable(line)) return;
    close();
    if (before && before.isConnected) before.focus();
    tools.send(id, "choose", line.place);
  }

  const list = makeList(tools, pick);
  list.el.classList.add("context");
  // A screen reader says the menu by its part's name.
  const name = (of.says || of.control || of.el).dataset.name;
  if (name) list.el.setAttribute("aria-label", name);

  const opens = (e) => {
    // A menu of a part inside this one has opened already; Shift asks for the browser's own.
    if (e.defaultPrevented || (e.shiftKey && e.button === 2)) return;
    e.preventDefault();
    before = document.activeElement;
    list.el.hidden = false;
    // The menu opens at the pointer, or at the focused part for the keyboard's menu key, and is
    // moved back inside the window where it would reach past an edge.
    const left = Math.max(0, Math.min(e.clientX, innerWidth - list.el.offsetWidth));
    const top = Math.max(0, Math.min(e.clientY, innerHeight - list.el.offsetHeight));
    list.el.style.left = `${left}px`;
    list.el.style.top = `${top}px`;
    list.move("first");
  };
  target.addEventListener("contextmenu", opens);
  list.el.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      close();
      if (before && before.isConnected) before.focus();
    } else if (e.key === "Tab") {
      close();
      return;
    } else if (!list.key(e)) {
      return;
    }
    e.preventDefault();
  });
  list.el.addEventListener("focusout", (e) => {
    if (!e.relatedTarget || !list.el.contains(e.relatedTarget)) close();
  });
  const outside = (e) => {
    if (!list.el.contains(e.target)) close();
  };
  document.addEventListener("pointerdown", outside);

  function take(change) {
    if (!("menus" in change)) return;
    const items = change.menus[0].items;
    if (!list.fits(items)) list.fill(items, 0);
    else list.update(items);
  }

  return { el: list.el, take, away: (gone) => {
    close();
    if (gone) document.removeEventListener("pointerdown", outside);
  } };
}
