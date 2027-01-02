// The dialog of a kspanel window's page: the question that the program asks, over the window.
// It is the browser's own modal dialog, so the parts under it cannot be used, the focus stays
// inside it, and the focus goes back where it stood when the dialog closes.
// **The page decides nothing.** A press sends the button's place, or the name the person asks
// for; the program answers with the next thing to show, or with no question at all. So Escape
// only sends the answer that gives the question up, and the dialog stays until the program says.
// A message has its buttons. A file dialog has a folder's names, read by the program, and gives
// back a name; every word it shows comes from the program.
// The members are set in lib/kspanel/docs/SPEC-page.md, and the reasons in lib/kspanel/docs/DESIGN-gui.md.

export function makeDialog(one, tools) {
  const id = one.id;
  const el = tools.element("dialog", "ask");
  const title = tools.element("h2", "ask-title");
  title.id = `w${id}h`;
  const body = tools.element("div", "ask-body");
  el.append(title, body);
  el.setAttribute("aria-labelledby", title.id);
  // The question that stands: its number, what Escape sends for it, and what the program said.
  let serial = 0;
  let giveUp = 0;
  let shown = "";
  // What takes the focus as the dialog opens: a new question's first control, or what had the
  // focus here as the dialog went away.
  let left = null;
  // A file dialog's own parts, kept while the same question stands.
  let file = null;

  const answer = (button) => tools.send(id, "answer", button, { serial });
  const ask = (name) => {
    if (name !== "") tools.send(id, "name", name, { serial });
  };

  // Escape gives the question up. The dialog stays open until the program takes the answer.
  el.addEventListener("cancel", (e) => {
    e.preventDefault();
    answer(giveUp);
  });

  function button(text, press) {
    const made = tools.element("button");
    made.type = "button";
    made.textContent = text;
    made.dataset.name = text;
    made.addEventListener("click", press);
    return made;
  }

  // A message: its text, and its buttons in a row. **The first button has the focus**, as a
  // Windows message box's default does, so Enter takes it. The last is the one that changes
  // nothing, and Escape answers with it.
  function showMessage(said) {
    file = null;
    el.setAttribute("role", "alertdialog");
    const text = tools.element("p", "ask-text");
    text.id = `w${id}p`;
    text.textContent = said.text;
    el.setAttribute("aria-describedby", text.id);
    const row = tools.element("div", "ask-buttons");
    const buttons = said.buttons.map((label, place) => button(label, () => answer(place)));
    row.append(...buttons);
    body.replaceChildren(text, row);
    giveUp = buttons.length - 1;
    return buttons[0];
  }

  function labelled(text, control, suffix) {
    control.id = `w${id}${suffix}`;
    const label = tools.element("label");
    label.htmlFor = control.id;
    label.textContent = text;
    return label;
  }

  // A file dialog: the folder, the names in it, the name asked for, and the two buttons. Their
  // words are set by `fillFile`, since the program can change them while the dialog stands.
  function showFile() {
    el.removeAttribute("role");
    el.removeAttribute("aria-describedby");
    const folder = tools.element("input");
    folder.type = "text";
    folder.spellcheck = false;
    folder.autocomplete = "off";
    const list = tools.element("select", "ask-list");
    list.size = 12;
    const name = tools.element("input");
    name.type = "text";
    name.spellcheck = false;
    name.autocomplete = "off";
    const note = tools.element("p", "ask-note");
    note.setAttribute("role", "status");
    const folderLabel = labelled("", folder, "f");
    const up = button("", () => ask(".."));
    const where = tools.element("div", "ask-row");
    where.append(folderLabel, folder, up);
    const nameLabel = labelled("", name, "n");
    const what = tools.element("div", "ask-row");
    what.append(nameLabel, name);
    const row = tools.element("div", "ask-buttons");
    // The name field speaks first; with none written, the name chosen in the list does.
    const accept = button("", () => ask(name.value.trim() ? name.value : list.value));
    const cancel = button("", () => answer(0));
    row.append(accept, cancel);
    body.replaceChildren(where, list, note, what, row);
    const enter = (field, value) => field.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      ask(value());
    });
    enter(folder, () => folder.value.trim());
    enter(name, () => name.value);
    enter(list, () => list.value);
    list.addEventListener("dblclick", () => ask(list.value));
    // A file chosen in the list is the name asked for; a folder is entered with Enter.
    list.addEventListener("change", () => {
      const chosen = list.selectedOptions[0];
      if (chosen && !chosen.dataset.folder) name.value = list.value;
    });
    giveUp = 0;
    file = { folder, list, name, note, folderLabel, up, nameLabel, accept, cancel };
    return name;
  }

  // What a file dialog shows of the program's state: its words, the folder and the names. A
  // folder's name ends with a stroke. While the list holds the drives, the folder is empty and
  // its field shows the word for them.
  function fillFile(said, first) {
    const [folderWord, upWord, listWord, nameWord, acceptWord, cancelWord, drivesWord] = said.words;
    const word = (made, text) => {
      made.textContent = text;
      made.dataset.name = text;
    };
    file.folderLabel.textContent = folderWord;
    file.folder.dataset.name = folderWord;
    file.folder.placeholder = drivesWord;
    word(file.up, upWord);
    file.list.setAttribute("aria-label", listWord);
    file.list.dataset.name = listWord;
    file.nameLabel.textContent = nameWord;
    file.name.dataset.name = nameWord;
    word(file.accept, acceptWord);
    word(file.cancel, cancelWord);
    file.folder.value = said.folder;
    const option = (text, shown, isFolder) => {
      const made = tools.element("option");
      made.value = text;
      made.textContent = shown;
      if (isFolder) made.dataset.folder = "1";
      return made;
    };
    file.list.replaceChildren(...said.drives.map((text) => option(text, text, true)),
      ...said.folders.map((text) => option(text, `${text}/`, true)),
      ...said.files.map((text) => option(text, text, false)));
    file.note.textContent = said.note;
    if (first) file.name.value = said.name;
  }

  // `whole` says that the change holds everything: with no question in it, none stands.
  function take(change, whole) {
    if (!("ask" in change) && !whole) return;
    const said = change.ask;
    if (!said) {
      serial = 0;
      if (el.open) el.close();
      return;
    }
    // A whole window repeats the question. The dialog then stays as the person left it, or comes
    // back so, where the window was not shown here for a while.
    const told = JSON.stringify({ ...said, name: "" });
    const fresh = said.serial !== serial;
    if (!whole || told !== shown) {
      shown = told;
      if (fresh) {
        serial = said.serial;
        title.textContent = said.title;
        el.classList.toggle("ask-file", said.kind !== "message");
        left = said.kind === "message" ? showMessage(said) : showFile();
      }
      if (said.kind !== "message") fillFile(said, fresh);
    }
    if (el.open && !fresh) return;
    if (!el.open) el.showModal();
    left.focus();
  }

  // `away` runs when the window is no longer shown here. **The question can come back**: the
  // program lets a page go that falls behind, and the page asks for the window again.
  return { el, take, away: () => {
    if (!el.open) return;
    left = document.activeElement;
    el.close();
  } };
}
