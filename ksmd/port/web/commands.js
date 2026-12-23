// ksmd page: every command once, with its name, its key and its icon. The menu bar, the table's
// right-click menu, the quick access bar and its chooser are all built from these lists, so a
// command's name, key and icon cannot differ between them.
// Caution: **Add a command here, and its handler in the file that does its work** (`ks.handle`
// in `handlers.js`). A command that stands in no menu cannot be found, and one listed twice drifts
// apart. The page does not start while a command lacks a handler, or a handler its command.
"use strict";

// Each command: [name, label, key]. The key is the one the page already acts on; the item shows it.
const COMMANDS = [
  ["file-open", "Open…", "Ctrl+O"], ["file-save", "Save", "Ctrl+S"],
  ["file-save-as", "Save as…", "Ctrl+Shift+S"],
  ["page-setup", "Page setup…"],
  ["print", "Print or save as PDF…", "Ctrl+P"], ["copy-markdown", "Copy as Markdown"],
  ["undo", "Undo", "Ctrl+Z"], ["redo", "Redo", "Ctrl+Y"],
  ["cut", "Cut", "Ctrl+X"], ["copy", "Copy", "Ctrl+C"], ["copy-formula", "Copy formula"],
  ["paste", "Paste", "Ctrl+V"],
  ["paste-values", "Paste values", "Ctrl+Shift+V"],
  ["find", "Find…", "Ctrl+F"], ["replace", "Replace…", "Ctrl+H"],
  ["contents", "Contents"], ["width-full", "Full width"], ["width-reading", "Reading width"],
  ["one-line", "One line per cell"],
  ["zoom-in", "Zoom in", "Ctrl+Alt+="], ["zoom-out", "Zoom out", "Ctrl+Alt+-"], ["zoom-reset", "Zoom 100%"],
  ["read-only", "Read-only"], ["quick-choose", "Quick access bar…"],
  ["table", "Table"], ["diagram", "Diagram"], ["image", "Image…"], ["include", "Include…"], ["functions", "Functions file…"], ["divider", "Divider"], ["link", "Link…", "Ctrl+K"],
  ["date", "Today's date", "Ctrl+;"], ["time", "Time now", "Ctrl+:"],
  ["insert-function", "Function…", "Shift+F3"],
  ["p", "Paragraph", "Ctrl+Alt+0"], ["h1", "Heading 1", "Ctrl+Alt+1"], ["h2", "Heading 2", "Ctrl+Alt+2"],
  ["h3", "Heading 3", "Ctrl+Alt+3"], ["h4", "Heading 4", "Ctrl+Alt+4"], ["h5", "Heading 5", "Ctrl+Alt+5"],
  ["h6", "Heading 6", "Ctrl+Alt+6"], ["c", "Code block"],
  ["quote", "Quote"],
  ["strong", "Strong", "Ctrl+B"], ["emphasis", "Emphasis", "Ctrl+I"], ["code", "Inline code", "Ctrl+E"],
  ["underline", "Underline", "Ctrl+U"], ["strike", "Strikethrough", "Alt+Shift+5"],
  ["color", "Font colour…"], ["fill", "Fill colour…"],
  ["size-default", "Default size"], ["size-9", "9 pt"], ["size-10", "10 pt"], ["size-11", "11 pt"],
  ["size-12", "12 pt"], ["size-14", "14 pt"], ["size-18", "18 pt"], ["size-24", "24 pt"],
  ["look-clear", "Clear format"],
  ["align-left", "Align left"], ["align-center", "Centre"], ["align-right", "Align right"],
  ["align-across", "Centre across columns"],
  ["wrap-text", "Wrap text"],
  ["bullets", "Bulleted list"], ["numbers", "Numbered list"], ["checks", "Checklist"],
  ["indent", "Indent", "Tab"], ["outdent", "Outdent", "Shift+Tab"],
  ["row-above", "Insert row above"], ["row-below", "Insert row below"], ["row-remove", "Remove row"],
  ["column-left", "Insert column left"], ["column-right", "Insert column right"],
  ["column-remove", "Remove column"], ["column-fit", "Fit column width"],
  ["column-width", "Column width…"], ["row-height", "Row height…"],
  ["column-choices", "Choices…"], ["column-rows", "Colour rows by this column"],
  ["column-merge", "Merge repeated values"],
  ["column-rule", "Colour by value…"],
  ["auto-dates", "Turn typed dates into dates (11/6)"], ["auto-links", "Turn typed web addresses into links"],
  ["auto-brackets", "Close a formula's brackets on Enter"],
  ["fill-down", "Fill down", "Ctrl+D"], ["fill-right", "Fill right", "Ctrl+R"],
  ["sort-up", "Sort ascending (A to Z, 0 to 9)"], ["sort-down", "Sort descending"],
  ["filter-column", "Filter this column…", "Alt+↓"], ["filter-value", "Show only rows with this value"],
  ["filter-clear", "Show all rows"],
  ["format-none", "General: as calculated", "Ctrl+Shift+~"], ["format-number", "Number: 1234.50"],
  ["format-grouped", "Thousands: 1,235", "Ctrl+Shift+!"], ["format-percent", "Percent: 12%", "Ctrl+Shift+%"],
  ["format-currency", "Currency…", "Ctrl+Shift+$"], ["format-more", "More decimal places"],
  ["format-fewer", "Fewer decimal places"], ["format-date", "Date: 2026-10-26"],
  ["format-date-slash", "Date: 2026/10/26"],
  ["group-rows", "Group rows", "Alt+Shift+→"], ["ungroup-rows", "Ungroup rows", "Alt+Shift+←"],
  ["group-hide", "Hide detail"], ["group-show", "Show detail"],
  ["group-columns", "Group columns"], ["ungroup-columns", "Ungroup columns"],
  ["column-group-hide", "Hide column detail"], ["column-group-show", "Show column detail"],
  ["autosum-sum", "Sum", "Alt+="], ["autosum-average", "Average"], ["autosum-count", "Count numbers"],
  ["autosum-max", "Max"], ["autosum-min", "Min"],
  ["note", "Note…", "Shift+F2"], ["note-resolve", "Resolve note"],
  ["table-rename", "Rename table…"], ["table-caption", "Caption…"], ["table-chart", "Insert chart"], ["table-csv", "Export as CSV"],
  ["table-print", "Leave out of print"], ["table-remove", "Remove table"],
  ["table-select", "Select table"],
  ["pic-rect", "Rectangle"], ["pic-box", "Box"], ["pic-diamond", "Diamond"], ["pic-start", "Start"],
  ["pic-end", "End"], ["pic-group", "Group"], ["pic-note", "Note"], ["pic-arrow", "Arrow"],
  ["pic-line", "Line"], ["pic-pen", "Pen"],
  ["pic-colour-default", "Default"], ["pic-colour-red", "Red"], ["pic-colour-blue", "Blue"],
  ["pic-colour-green", "Green"], ["pic-colour-brown", "Brown"], ["pic-colour-black", "Black"],
  ["pic-fill-default", "No fill"], ["pic-fill-yellow", "Yellow"], ["pic-fill-blue", "Blue"],
  ["pic-fill-green", "Green"], ["pic-fill-red", "Red"], ["pic-fill-grey", "Grey"],
  ["pic-text", "Text…"], ["pic-mono", "Mono"], ["pic-delete", "Delete shape"],
  ["pic-chart", "Edit chart…"], ["pic-width", "Width…"], ["pic-caption", "Caption…"],
  ["pic-alt", "Alt text…"], ["pic-open", "Edit the included file"],
  ["pic-print", "Leave out of print"], ["pic-remove", "Remove", "Delete"],
];
// The clipboard type that carries a whole table as ksmd's own source, so ksmd pastes it whole.
const KSMD_TYPE = "application/x-ksmd";
// The clipboard type that carries copied cells with their formulas and values (`paste.js`).
const KSMD_CELLS_TYPE = "application/x-ksmd-cells";
const COMMAND = new Map(COMMANDS.map(([name, label, key]) => [name, { label, key }]));
// While rows of the table are cut, Insert row above inserts them instead, and Insert column left
// likewise for columns, as Excel's Insert reads Insert Cut Cells in its place. Each gives the label
// and the icon its item shows then, so the menu keeps its shape.
const CUT_FORMS = { "row-above": ["Insert cut rows", "row-insert-cut"],
  "column-left": ["Insert cut columns", "column-insert-cut"] };

// The table's commands, in groups, as the Table menu and the right-click menu both show them. A
// group marked `true` is a flyout, so the menu fits a laptop's screen; Excel's cell menu holds Sort
// and Filter as flyouts too. Rows, Columns and Note stay open, as the most used; Size is a flyout, as Excel holds Row Height and Column Width under Format.
const TABLE_GROUPS = [
  ["Rows", ["row-above", "row-below", "row-remove"]],
  ["Columns", ["column-left", "column-right", "column-remove", "column-choices"]],
  ["Look", ["strong", "emphasis", "underline", "strike", "wrap-text", "align-across", "column-rule",
    "column-rows", "column-merge"], true],
  ["Size", ["column-fit", "column-width", "row-height"], true],
  ["Fill", ["fill-down", "fill-right"], true],
  ["Sort", ["sort-up", "sort-down"], true],
  ["Filter", ["filter-column", "filter-value", "filter-clear"], true],
  ["Number format", ["format-none", "format-number", "format-grouped", "format-percent",
    "format-currency", "format-more", "format-fewer", "format-date", "format-date-slash"], true],
  ["Group", ["group-rows", "ungroup-rows", "group-hide", "group-show", "group-columns",
    "ungroup-columns", "column-group-hide", "column-group-show"], true],
  ["AutoSum", ["autosum-sum", "autosum-average", "autosum-count", "autosum-max", "autosum-min"], true],
  ["Note", ["note", "note-resolve"]],
  ["Table", ["table-select", "table-rename", "table-caption", "table-chart", "table-csv", "table-print",
    "table-remove"], true],
];

// The commands on a chosen picture: an image, a chart, a diagram or an included file. The Picture
// menu and the picture's right-click menu both show them, as Word's Picture Format tab and its
// picture menu do. A command its picture cannot take is greyed, not hidden (`picture.js`).
const PICTURE_ITEMS = [
  ["Draw", ["pic-rect", "pic-box", "pic-diamond", "pic-start", "pic-end", "pic-group", "pic-note",
    "pic-arrow", "pic-line", "pic-pen"]],
  ["Colour", ["pic-colour-default", "pic-colour-red", "pic-colour-blue", "pic-colour-green",
    "pic-colour-brown", "pic-colour-black"]],
  ["Fill", ["pic-fill-default", "pic-fill-yellow", "pic-fill-blue", "pic-fill-green", "pic-fill-red",
    "pic-fill-grey"]],
  "pic-text", "pic-mono", "pic-delete", "-",
  "pic-chart", "pic-width", "pic-caption", "pic-alt", "pic-open", "-",
  "pic-print", "pic-remove",
];

// The menu bar: each menu's name and its items. "-" is a line between groups, and [name, items] a
// flyout. Every command stands in one of them, so the quick access bar's chooser lists them all.
const MENUS = [
  ["File", ["file-open", "file-save", "file-save-as", "-", "page-setup", "print", "copy-markdown"]],
  ["Edit", ["undo", "redo", "-", "cut", "copy", "copy-formula", "paste", "paste-values", "-", "find", "replace",
    "-", ["AutoCorrect", ["auto-dates", "auto-links", "auto-brackets"]]]],
  ["View", ["contents", "-", "width-full", "width-reading", "one-line", "-", "zoom-in", "zoom-out",
    "zoom-reset", "-", "read-only", "-", "quick-choose"]],
  ["Insert", ["table", "diagram", "image", "include", "functions", "divider", "link", "-", "date", "time", "insert-function", "-", "note"]],
  ["Format", [["Kind of block", ["p", "h1", "h2", "h3", "h4", "h5", "h6", "c"]], "-",
    "strong", "emphasis", "code", "underline", "strike", "-", "color", "fill",
    ["Font size", ["size-default", "size-9", "size-10", "size-11", "size-12", "size-14", "size-18", "size-24"]],
    "look-clear", "-", "align-left", "align-center", "align-right", "align-across",
    "wrap-text", "-",
    "bullets", "numbers", "checks", "quote", "indent", "outdent"]],
  ["Table", TABLE_GROUPS.flatMap(([name, items, nested], k) =>
    [...(k > 0 && !(nested && TABLE_GROUPS[k - 1][2]) ? ["-"] : []), ...(nested ? [[name, items]] : items)])],
  ["Picture", PICTURE_ITEMS],
];

// How a View choice shows that it is on: a tick, or a dot among choices that exclude each other.
const CHECKED = { contents: "menuitemcheckbox", "read-only": "menuitemcheckbox", "one-line": "menuitemcheckbox",
  "auto-dates": "menuitemcheckbox", "auto-links": "menuitemcheckbox", "auto-brackets": "menuitemcheckbox",
  "width-full": "menuitemradio", "width-reading": "menuitemradio" };

// The commands whose item shows whether it is on where the person works: a look of the chosen
// cell, its column's, or the text's at the caret (`ks.stateNow` in `handlers.js`). The menus tick
// it and the quick access bar presses it in, as Excel and Word do, so Wrap text tells its state.
// Each is a box to tick, or one choice among several that exclude each other.
const STATED = { strong: "menuitemcheckbox", emphasis: "menuitemcheckbox", code: "menuitemcheckbox",
  underline: "menuitemcheckbox", strike: "menuitemcheckbox",
  bullets: "menuitemcheckbox", numbers: "menuitemcheckbox", checks: "menuitemcheckbox",
  quote: "menuitemcheckbox", "wrap-text": "menuitemcheckbox", "column-rows": "menuitemcheckbox",
  "column-merge": "menuitemcheckbox", "align-left": "menuitemradio", "align-center": "menuitemradio",
  "align-right": "menuitemradio", "align-across": "menuitemradio" };
for (const name of ["p", "h1", "h2", "h3", "h4", "h5", "h6", "c"]) STATED[name] = "menuitemradio";
for (const [name] of COMMANDS) {
  // A picture's tool, colour and fill: the one in use is ticked, as a size is.
  if (name.startsWith("size-") || /^pic-(colour|fill)-/.test(name)) STATED[name] = "menuitemradio";
}
for (const name of PICTURE_ITEMS[0][1]) STATED[name] = "menuitemradio";
STATED["pic-mono"] = "menuitemcheckbox";
for (const name of ["format-none", "format-number", "format-grouped", "format-percent", "format-currency",
  "format-date-slash"]) STATED[name] = "menuitemradio";

// The quick access bar's tools that are not commands: two lists to choose a kind or a size from.
const QUICK_LISTS = [["kind-list", "Kind of block list"], ["size-list", "Font size list"]];

// What the quick access bar holds until a person chooses: saving, undo, and the most used looks.
const QUICK_DEFAULT = ["file-save", "undo", "redo", "find", "kind-list", "strong", "emphasis",
  "color", "fill", "align-left", "align-center", "align-right", "bullets", "table", "autosum-sum"];

// Each command's icon: the inside of a 16 by 16 drawing in the colour of the text. Lines are drawn
// by default; `class="f"` fills a shape, and a <text> is a letter or a figure.
const T = (text, size = 9, extra = "", y = size >= 11 ? 13.5 : 11.5) =>
  `<text x="8" y="${y}" text-anchor="middle" font-size="${size}" ${extra}>${text}</text>`;
const GRID = "M2 3h12v10H2z M2 6.5h12 M6 3v10 M10 3v10";
const FUNNEL = "M2 3h12l-4.5 5v5l-3-1.5V8z";
const LINES = (xs) => xs.map(([x1, x2], k) => `M${x1} ${3 + k * 3.5}h${x2 - x1}`).join(" ");
const ICONS = {
  "file-open": `<path d="M1.5 4h4.5l1.5 1.5h6.5v8h-12.5z"/>`,
  "file-save": `<path d="M2.5 2.5h9l2 2v9h-11z M5 2.5v3h5.5v-3 M4.5 13.5v-4h7v4"/>`,
  "file-save-as": `<path d="M2.5 2.5h8l2 2v3 M2.5 2.5v11h5 M5 2.5v3h4.5v-3 M9 14.5l.5-2 4-4 1.5 1.5-4 4z"/>`,
  print: `<path d="M4.5 6V2.5h7V6 M4.5 11.5h-2v-5.5h11v5.5h-2 M4.5 9.5h7v4.5h-7z"/>`,
  "copy-markdown": `<path d="M5.5 5.5h8v9h-8z M3 11V2.5h7.5 M7.5 12.5v-4l2 2 2-2v4"/>`,
  undo: `<path d="M5 3.5L2 6.5l3 3 M2 6.5h7.5a3.5 3.5 0 0 1 0 7H6"/>`,
  redo: `<path d="M11 3.5l3 3-3 3 M14 6.5H6.5a3.5 3.5 0 0 0 0 7H10"/>`,
  cut: `<circle cx="4.5" cy="12" r="2"/><circle cx="11.5" cy="12" r="2"/><path d="M6 10.5L11 2 M10 10.5L5 2"/>`,
  copy: `<path d="M5.5 5.5h8v9h-8z M3 11V2.5h7.5"/>`,
  "copy-formula": `<path d="M5.5 5.5h8v9h-8z M3 11V2.5h7.5 M7.5 9h4 M7.5 11h4"/>`,
  paste: `<path d="M5 3H3v11.5h10V3h-2 M5.5 1.5h5v3h-5z M5.5 8h5 M5.5 11h3.5"/>`,
  "paste-values": `<path d="M5 3H3v11.5h10V3h-2 M5.5 1.5h5v3h-5z"/>${T("12", 6.5, "", 12)}`,
  find: `<circle cx="6.5" cy="6.5" r="4"/><path d="M9.5 9.5l4.5 4.5"/>`,
  replace: `<path d="M2 5h9l-2.5-2.5 M14 11H5l2.5 2.5"/>`,
  contents: `<path d="M2 3h1.5 M5.5 3h8.5 M2 6.5h1.5 M5.5 6.5h8.5 M3.5 10h1.5 M7 10h7 M3.5 13.5h1.5 M7 13.5h7"/>`,
  "width-full": `<path d="M1.5 2.5v11 M14.5 2.5v11 M4 8h8 M6 6l-2 2 2 2 M10 6l2 2-2 2"/>`,
  "width-reading": `<path d="M4.5 2.5v11 M11.5 2.5v11 M6.5 5h3 M6.5 8h3 M6.5 11h3"/>`,
  "one-line": `<path d="M2.5 3.5h11v9h-11z M2.5 8h11 M5 5.75h6 M5 10.25h4"/>`,
  "zoom-in": `<circle cx="6.5" cy="6.5" r="4.5"/><path d="M10 10l4.5 4.5 M4.5 6.5h4 M6.5 4.5v4"/>`,
  "zoom-out": `<circle cx="6.5" cy="6.5" r="4.5"/><path d="M10 10l4.5 4.5 M4.5 6.5h4"/>`,
  "zoom-reset": `<circle cx="6.5" cy="6.5" r="4.5"/><path d="M10 10l4.5 4.5"/>${T("1", 7, "", 9)}`,
  "read-only": `<path d="M3.5 7.5h9v6.5h-9z M5.5 7.5V5a2.5 2.5 0 0 1 5 0v2.5"/>`,
  "quick-choose": `<path d="M2 4h12 M2 8h12 M2 12h12"/><circle class="f" cx="5" cy="4" r="1.6"/><circle class="f" cx="11" cy="8" r="1.6"/><circle class="f" cx="7" cy="12" r="1.6"/>`,
  table: `<path d="${GRID}"/>`,
  diagram: `<path d="M1.5 2.5h5v4h-5z M9.5 9.5h5v4h-5z M4 6.5v4.5h5.5 M7.5 9.5l2 1.5-2 1.5"/>`,
  image: `<path d="M2 3h12v10H2z M2 11l3.5-3.5 3 3 2-2L14 12"/><circle class="f" cx="10.5" cy="6" r="1.2"/>`,
  include: `<path d="M3 2h7l3 3v9H3z M6 9h5 M8.5 6.5L11 9l-2.5 2.5"/>`,
  functions: T("ƒx", 9),
  "insert-function": T("ƒ( )", 8, 'font-style="italic" font-family="serif"'),
  divider: `<path d="M1.5 8h13 M4 4.5h8 M4 11.5h8"/>`,
  link: `<path d="M7 9.5a3 3 0 0 0 4.2 0l2-2a3 3 0 0 0-4.2-4.2l-1 1 M9 6.5a3 3 0 0 0-4.2 0l-2 2a3 3 0 0 0 4.2 4.2l1-1"/>`,
  date: `<path d="M2.5 3.5h11v10h-11z M2.5 6.5h11 M5.5 2v3 M10.5 2v3"/><path class="f" d="M5 9h2v2H5z"/>`,
  time: `<circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.5"/>`,
  p: T("¶", 16),
  h1: T("H1", 8), h2: T("H2", 8), h3: T("H3", 8), h4: T("H4", 8), h5: T("H5", 8), h6: T("H6", 8),
  c: `<path d="M5.5 4L2 8l3.5 4 M10.5 4L14 8l-3.5 4"/>`,
  quote: T("“", 24, "", 20),
  strong: T("B", 15, 'font-weight="bold"'),
  emphasis: T("I", 15, 'font-style="italic" font-family="serif"'),
  code: `<path d="M5 5L2 8l3 3 M11 5l3 3-3 3 M9.5 4l-3 8"/>`,
  underline: T("U", 13, "", 11) + `<path d="M3.5 14.5h9"/>`,
  strike: T("S", 15) + `<path d="M2.5 8.5h11"/>`,
  color: T("A", 13, 'font-weight="bold"', 11) + `<path class="f swatch-color" d="M2 12.5h12v2.5H2z"/>`,
  fill: `<path d="M3 7.5l4.5-4.5 4.5 4.5-4.5 4.5z M12 9.5s1.5 1.5 1.5 2.5a1.5 1.5 0 0 1-3 0c0-1 1.5-2.5 1.5-2.5"/>` +
    `<path class="f swatch-fill" d="M2 13.5h12v2H2z"/>`,
  "size-default": T("A", 13), "size-9": T("9"), "size-10": T("10", 8), "size-11": T("11", 8),
  "size-12": T("12", 8), "size-14": T("14", 8), "size-18": T("18", 8), "size-24": T("24", 8),
  "look-clear": `<path d="M9 2.5l4.5 4.5-6 6.5H4.5l-2-2z M6 6l4.5 4.5 M7.5 13.5h6"/>`,
  "align-left": `<path d="${LINES([[2, 14], [2, 10], [2, 14], [2, 10]])}"/>`,
  "align-center": `<path d="${LINES([[2, 14], [4, 12], [2, 14], [4, 12]])}"/>`,
  "align-right": `<path d="${LINES([[2, 14], [6, 14], [2, 14], [6, 14]])}"/>`,
  "align-across": `<path d="M1.5 3v10 M14.5 3v10 ${LINES([[5, 11], [6, 10], [5, 11], [6, 10]])}` +
    ` M4.5 6.5L3 8l1.5 1.5 M11.5 6.5L13 8l-1.5 1.5"/>`,
  "wrap-text": `<path d="M2 3.5h12 M2 7h10.5a2 2 0 0 1 0 4H8 M9.5 9.5L8 11l1.5 1.5 M2 11h3.5"/>`,
  bullets: `<circle class="f" cx="3" cy="4" r="1.3"/><circle class="f" cx="3" cy="8" r="1.3"/><circle class="f" cx="3" cy="12" r="1.3"/><path d="M6 4h8 M6 8h8 M6 12h8"/>`,
  numbers: `<text x="0.5" y="6" font-size="5.5">1</text><text x="0.5" y="10" font-size="5.5">2</text><text x="0.5" y="14" font-size="5.5">3</text><path d="M6 4h8 M6 8h8 M6 12h8"/>`,
  checks: `<path d="M1.5 2.5h4v4h-4z M1.5 9.5h4v4h-4z M2.5 11.5l1 1 1.5-2.5 M8 4.5h6 M8 11.5h6"/>`,
  indent: `<path d="M7 3h7 M7 8h7 M7 13h7 M2 5.5l3 2.5-3 2.5"/>`,
  outdent: `<path d="M7 3h7 M7 8h7 M7 13h7 M5 5.5L2 8l3 2.5"/>`,
  "row-above": `<path d="M2 8.5h12v5H2z M8 1.5v5 M5.5 4L8 1.5 10.5 4"/>`,
  "row-below": `<path d="M2 2.5h12v5H2z M8 9.5v5 M5.5 12L8 14.5 10.5 12"/>`,
  "row-remove": `<path d="M2 5.5h12v5H2z M5.5 6.5l5 3 M10.5 6.5l-5 3"/>`,
  "row-insert-cut": `<path stroke-dasharray="2 1.5" d="M2 1.5h12v4H2z"/><path d="M2 9.5h12v5H2z M8 5.5v3 M6 7l2 1.5 2-1.5"/>`,
  "column-insert-cut": `<path stroke-dasharray="2 1.5" d="M1.5 2h4v12h-4z"/><path d="M9.5 2h5v12h-5z M5.5 8h3 M7 6l1.5 2L7 10"/>`,
  "column-left": `<path d="M8.5 2h5v12h-5z M1.5 8h5 M4 5.5L1.5 8 4 10.5"/>`,
  "column-right": `<path d="M2.5 2h5v12h-5z M9.5 8h5 M12 5.5l2.5 2.5-2.5 2.5"/>`,
  "column-remove": `<path d="M5.5 2h5v12h-5z M6.5 5.5l3 5 M9.5 5.5l-3 5"/>`,
  "column-fit": `<path d="M2 2v12 M14 2v12 M4.5 8h7 M6.5 6l-2 2 2 2 M9.5 6l2 2-2 2"/>`,
  "column-width": `<path d="M2 2v12 M14 2v12 M4.5 8h7 M6.5 6l-2 2 2 2 M9.5 6l2 2-2 2"/>${T("%", 5, "", 5)}`,
  "row-height": `<path d="M2 2h12 M2 14h12 M8 4.5v7 M6 6.5l2-2 2 2 M6 9.5l2 2 2-2"/>`,
  "column-choices": `<path d="M2.5 2.5h11v11h-11z M5 6l3 3 3-3"/>`,
  "column-merge": `<path d="M2.5 2.5h11v11h-11z M8 2.5v11 M2.5 8h5.5"/>`,
  "column-rows": `<path class="f" d="M2 3h12v3H2z"/><path d="M2 8h12v2H2z"/><path class="f" d="M2 12h12v2H2z"/>`,
  "column-rule": `<path class="f" d="M2 3h4v4H2z"/><path d="M2 9h4v4H2z M10 3h4v4h-4z"/><path class="f" d="M10 9h4v4h-4z"/>`,
  "fill-down": `<path d="M3 2.5h10v3H3z M8 7v7 M5 11l3 3 3-3"/>`,
  "fill-right": `<path d="M2.5 3h3v10h-3z M7 8h7 M11 5l3 3-3 3"/>`,
  "sort-up": `<text x="1" y="7" font-size="6">A</text><text x="1" y="14.5" font-size="6">Z</text><path d="M12 14V2.5 M9.5 5L12 2.5 14.5 5"/>`,
  "sort-down": `<text x="1" y="7" font-size="6">Z</text><text x="1" y="14.5" font-size="6">A</text><path d="M12 2v11.5 M9.5 11L12 13.5 14.5 11"/>`,
  "filter-column": `<path d="${FUNNEL}"/>`,
  "filter-value": `<path class="f" d="${FUNNEL}"/>`,
  "filter-clear": `<path d="M1.5 3h9l-3.5 4v5l-2-1V7z M10.5 9.5l4 4 M14.5 9.5l-4 4"/>`,
  "format-none": T("123", 7),
  "format-number": T("0.0", 7.5),
  "format-grouped": T("1,0", 7.5),
  "format-percent": T("%", 13),
  "format-currency": T("¤", 14),
  "format-more": `<text x="0.5" y="7" font-size="6">.0</text><text x="6" y="14.5" font-size="6">.00</text><path d="M1.5 12h3 M3.5 10.5l1.5 1.5-1.5 1.5"/>`,
  "format-fewer": `<text x="0.5" y="7" font-size="6">.00</text><text x="8" y="14.5" font-size="6">.0</text><path d="M7 12H3.5 M5 10.5L3.5 12 5 13.5"/>`,
  "format-date": `<path d="M2.5 3.5h11v10h-11z M2.5 6.5h11 M5.5 2v3 M10.5 2v3 M6 10h4"/>`,
  "format-date-slash": `<path d="M2.5 3.5h11v10h-11z M2.5 6.5h11 M5.5 2v3 M10.5 2v3 M9.5 8.5l-3 3.5"/>`,
  "group-rows": `<path d="M3 2v12 M3 2h2 M3 14h2 M7.5 4h6.5 M7.5 8h6.5 M7.5 12h6.5"/>`,
  "ungroup-rows": `<path d="M3 2v4 M3 10v4 M3 2h2 M3 14h2 M7.5 4h6.5 M7.5 8h6.5 M7.5 12h6.5"/>`,
  "group-hide": `<path d="M2.5 2.5h11v11h-11z M5 8h6"/>`,
  "group-show": `<path d="M2.5 2.5h11v11h-11z M5 8h6 M8 5v6"/>`,
  "group-columns": `<path d="M2 3h12 M2 3v2 M14 3v2 M4 7.5v6.5 M8 7.5v6.5 M12 7.5v6.5"/>`,
  "ungroup-columns": `<path d="M2 3h4 M10 3h4 M2 3v2 M14 3v2 M4 7.5v6.5 M8 7.5v6.5 M12 7.5v6.5"/>`,
  "column-group-hide": `<path d="M2.5 2.5h11v11h-11z M5 8h6"/>`,
  "column-group-show": `<path d="M2.5 2.5h11v11h-11z M5 8h6 M8 5v6"/>`,
  "autosum-sum": T("Σ", 14),
  "autosum-average": T("x̄", 14, 'font-style="italic" font-family="serif"'),
  "autosum-count": T("#", 13),
  "autosum-max": `<path d="M8 13.5V3 M4.5 6.5L8 3l3.5 3.5 M3 13.5h10"/>`,
  "autosum-min": `<path d="M8 2.5V13 M4.5 9.5L8 13l3.5-3.5 M3 2.5h10"/>`,
  note: `<path d="M2 2.5h12v8.5H7l-3.5 3v-3H2z"/>`,
  "note-resolve": `<path d="M2 2.5h12v8.5H7l-3.5 3v-3H2z M5 6.5l2 2 4-4"/>`,
  "table-rename": `<path d="M1.5 4h8v8h-8z M5.5 4v8 M10.5 13.5l.5-2 3-3 1.5 1.5-3 3z"/>`,
  "table-caption": `<path d="M2 3h12 M2 6h7 M2.5 9h11v5h-11z"/>`,
  "page-setup": `<path d="M3.5 1.5h7l3 3v10h-10z M10.5 1.5v3h3 M5.5 8h5 M5.5 11h5"/>`,
  "table-chart": `<path d="M2 14h12 M2 2v12"/><path class="f" d="M4 9h2.5v5H4z M7.5 5h2.5v9H7.5z M11 7.5h2.5V14H11z"/>`,
  "table-csv": `<path d="M3 1.5h7l3 3v10H3z M10 1.5v3h3"/>${T("CSV", 4.5, "", 11.5)}`,
  "table-print": `<path d="M4.5 6V2.5h7V6 M4.5 11.5h-2v-5.5h11v5.5h-2 M4.5 9.5h7v4.5h-7z M1.5 1.5l13 13"/>`,
  "table-remove": `<path d="${GRID} M9 9l5.5 5.5 M14.5 9L9 14.5"/>`,
  "table-select": `<path d="${GRID}"/><path class="f" d="M1 1h4v4H1z"/>`,
  "pic-rect": `<path d="M2.5 4h11v8h-11z"/>`,
  "pic-box": `<path d="M2.5 4.5h11v7h-11z M5 8h6"/>`,
  "pic-diamond": `<path d="M8 2.5l5.5 5.5L8 13.5 2.5 8z"/>`,
  "pic-start": `<circle class="f" cx="8" cy="8" r="4.5"/>`,
  "pic-end": `<circle cx="8" cy="8" r="5.5"/><circle class="f" cx="8" cy="8" r="3"/>`,
  "pic-group": `<path stroke-dasharray="2 1.5" d="M1.5 2.5h13v11h-13z"/><path d="M4 5.5h4v3H4z"/>`,
  "pic-note": `<path d="M3 2.5h7l3 3v8H3z M10 2.5v3h3"/>`,
  "pic-arrow": `<path d="M2.5 13.5l11-11 M8 2.5h5.5V8"/>`,
  "pic-line": `<path d="M2.5 13.5l11-11"/>`,
  "pic-pen": `<path d="M2 13c2-4 4-1 6-4s3-5 6-6"/>`,
  "pic-text": T("T", 13),
  "pic-mono": T("M", 11, 'font-family="monospace"'),
  "pic-delete": `<path d="M3 4.5h10 M6 4.5V2.5h4v2 M4.5 4.5l1 9h5l1-9 M7 7v4 M9 7v4"/>`,
  "pic-chart": `<path d="M2 14h12 M2 2v12"/><path class="f" d="M4 9h2.5v5H4z M7.5 5h2.5v9H7.5z"/><path d="M11 9.5l1.5-1.5 2 2-1.5 1.5z"/>`,
  "pic-width": `<path d="M1.5 3v10 M14.5 3v10 M4 8h8 M6 6l-2 2 2 2 M10 6l2 2-2 2"/>`,
  "pic-caption": `<path d="M2 2.5h12v7H2z M3 12h10 M5 14.5h6"/>`,
  "pic-alt": T("alt", 6.5),
  "pic-open": `<path d="M3 2h7l3 3v9H3z M6 9h5 M8.5 6.5L11 9l-2.5 2.5"/>`,
  "pic-print": `<path d="M4.5 6V2.5h7V6 M4.5 11.5h-2v-5.5h11v5.5h-2 M4.5 9.5h7v4.5h-7z M1.5 1.5l13 13"/>`,
  "pic-remove": `<path d="M2 3h12v10H2z M5 5.5l6 5 M11 5.5l-6 5"/>`,
  "kind-list": T("¶", 16),
  "size-list": T("A", 8) + `<text x="9" y="12.5" font-size="11">A</text>`,
};

// A colour's or a fill's icon is a square of it; the first of each is the page's own.
for (const [name, value] of [["pic-colour-default", ""], ["pic-colour-red", "#c00000"],
  ["pic-colour-blue", "#1f5fbf"], ["pic-colour-green", "#1a7f37"], ["pic-colour-brown", "#7f6000"],
  ["pic-colour-black", "#000000"], ["pic-fill-default", ""], ["pic-fill-yellow", "#fff2cc"],
  ["pic-fill-blue", "#ddebf7"], ["pic-fill-green", "#e2efda"], ["pic-fill-red", "#fce4d6"],
  ["pic-fill-grey", "#ededed"]]) {
  ICONS[name] = value ? `<path d="M2.5 2.5h11v11h-11z" fill="${value}"/>` : `<path d="M2.5 2.5h11v11h-11z M2.5 13.5l11-11"/>`;
}

// Makes a command's icon. An icon that is missing shows as an empty square, so a test finds it.
function ksmdIcon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "glyph");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = ICONS[name] || '<path d="M2.5 2.5h11v11h-11z"/>';
  return svg;
}
