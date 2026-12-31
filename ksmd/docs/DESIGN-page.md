# The ksmd editing page

**This document says why the editing page in a browser works the way it does.** It covers the page's safety, editing, tables, formulas, pictures and window. What a person can do, and with which key, is [`SPEC-editing-page.md`](SPEC-editing-page.md). The file's rules are in [`SPEC-file-format.md`](SPEC-file-format.md). The model, the editor's actions and the file lifecycle are in [`DESIGN-ksmd.md`](DESIGN-ksmd.md).

## The page and its safety

### The page is one file

`ksmd/port/web/` holds the page: the `bridge*.kspl` files, `view.kspl` and `moving.kspl` built as wasm32, and the script and style that show the model. `make ksmd-web` builds it as `out/ksmd/web/ksmd.html`.

**The page is built as wasm32 with no C library**, using clang's bulk-memory instructions to copy and fill memory. **It is one file**: kssrv's `kssrv/page/bundle.kspl` puts its style, its scripts and its wasm, as base64, inside `ksmd.html`. One of the scripts is kssrv's client for the local server, `kssrv/page/client.js`, which ksagent's chat page holds too. So the page opens from a file, and the local server hands it out alone.

**Opened from a file, the page reaches no file: a host opens and saves through two calls.** `ksmd.load(source)` opens a source, or names the line and column it refuses. `ksmd.source()` returns the canonical source to save, and `ksmd.onchange` learns of each change.

**The editor's memory is a fixed 128 MiB.** An action that starts with less than 16 MiB free is refused, and the page asks the person to save and open the document again. The document and its whole history stay in that memory until another document opens.

### How the page's scripts fit together

**Each script is one function, `function ksmdX(ks)`, that adds what it gives to one shared object, `ks`.** `table.js` holds `ksmdTable`, which sets `ks.table`; `filter.js` sets `ks.filter`. A script reaches another script's work only through `ks`, so the scripts share no other names. A few hold only data, such as the command list in `commands.js`.

* **`ksmdStart` in `ksmd/port/web/core.js` makes `ks`, then starts the scripts one after another.** First it sets what every script uses: `ks.act`, `ks.put`, `ks.el`, and the names of the editor's numbers (`ks.CELL`, `ks.SPOT`, `ks.BLOCK` and `ks.TABLE_EDIT`).
* **A script that calls another's function while it starts must start after it.** So `handlers.js` starts first, because every script registers its commands through `ks.handle`. The menus and the quick access bar start before the commands, which set their ticks. `ks.checkHandlers()` runs after every script, so it sees each command's handler.
* **The scripts that open and save files start last**, after the page's API exists (`ksmdFiles` and `ksmdFunctions`). A few scripts are started by another script, not by `core.js`: `table.js` starts the cell's box (`cellbox.js`), and `file.js` starts `local.js`, `keep.js` and `browse.js`.
* **A new script is added in two places**: a `<script src>` line in `page.html`, before `core.js`, and its call in `core.js`'s start order. The build puts each script that `page.html` names inside the one page file.
* **To find who defines `ks.foo`, search `ksmd/port/web/` for `ks.foo =`.** A script that gives several functions sets one object, such as `ks.table = { … }`.

### What a document cannot do in the page

**A document is data, never code: the page shows the markup a document holds as text, and runs none of it.** A document someone else wrote may hold `<script>`, an `onerror=` attribute or a `javascript:` link. Two walls stand in its way:

1. **The page puts every text a document holds into the page as a text node or a property's value**, never as markup. The reader refuses a link to any address but `https:`, `http:`, `mailto:` or a `#` place, and a colour that is not `#` and six hex digits.
2. **The page carries a Content-Security-Policy in its own `<meta>`** (`ksmd/port/web/page.html`). So the policy holds in each way the page reaches a browser. It holds opened as a file, served by `kssrv --page`, and opened by the `ksmd` launcher, which starts `kssrv` the same way.

The policy is:

```text
default-src 'none'; script-src 'sha256-…' … 'wasm-unsafe-eval'; worker-src blob:;
style-src 'unsafe-inline'; img-src blob:; connect-src 'self'; base-uri 'none'; form-action 'none'
```

| Part | What the page needs it for |
| :-- | :-- |
| `script-src 'sha256-…'` | One hash for each of the page's own scripts, and nothing else runs. A script the page did not ship, an `onerror=` attribute and a `javascript:` link are refused. Text run as code (`eval`) stays refused |
| `'wasm-unsafe-eval'` | The editor is wasm, and so is a person's own functions file, built by the local server |
| `worker-src blob:` | A person's own functions run in a worker made from a `blob:` URL ("Your own functions" in [`DESIGN-ksmd.md`](DESIGN-ksmd.md)) |
| `style-src 'unsafe-inline'` | The style stands inline, and the print's frame writes its style as text. A style cannot run code, and with every load refused it cannot send what it shows elsewhere |
| `img-src blob:` | Served, an image's bytes come through the local server's API and show from a `blob:` URL. No image loads from an address, a `data:` one included |
| `connect-src 'self'` | Served, the page calls the local server's API. Opened as a file, the page calls nothing |

**The build writes the hashes.** `page.html` holds `__SCRIPT_HASHES__` where they go. `kssrv/page/bundle.kspl` puts each script inside the page, then writes the SHA-256 of each one there.

* **A hash, not a nonce.** A nonce must be new in each answer, so it needs a server. The page opens from a file as often as it is served, and a fixed nonce is known to anyone who reads the file.
* **The hash is over the text as the browser reads it**, with each `\r\n` as `\n`. So a script saved with Windows line ends still runs.
* **Each wall holds alone.** Markup that got past the first wall runs nothing, since its handler and its script carry no hash. Nothing loads from outside the page, so a document cannot send what it shows elsewhere.
* **Framing is the local server's to refuse.** A `<meta>` policy cannot hold `frame-ancestors`, so `kssrv` sends `frame-ancestors 'none'` in its header ("What guards the page in the browser" in [`docs/SPEC-local-server.md`](../../docs/SPEC-local-server.md#what-guards-the-page-in-the-browser)). A page opened as a file holds no token, so a frame around it reaches no file. The server sends no second policy for the scripts: only the page knows them.
* **`test-ksmd-browser` checks both walls** (`ksmd/tests/browser/hostile.mjs` and `policy.mjs`, which ksagent's chat page shares). A document holds such markup in every construct that shows text, a link or an image. Opened as a file and served, nothing runs, no dialog opens, and the markup shows as text. Markup the test puts straight into the page runs nothing, and the policy is what refuses it. The run also checks that the built page's policy lists the hash of each of its scripts, and no other source. Over all its sections, the run checks that the page does nothing its policy refuses. So a rule too strict for the page's own work fails there.

## Editing and commands

### Text and the selection reach the model as actions

**Text arrives through `beforeinput`, which the page cancels.** The page runs the matching action, renders the blocks it changed, and puts the selection back from model spots. So the browser's own undo has nothing to undo. A drop of anything but an image is refused.

**An input method's composition is the one edit the browser makes itself**, since it cannot be cancelled. While a composition lasts, the page renders nothing and runs no action. When it ends, the page waits one turn, then takes the change in the element's text as one transaction. The start of a composition takes chosen text out, so the browser composes in one place. Its end puts that text back first. What was composed then replaces it in one step of undo, and a composition given up leaves it chosen. **The key press before a composition changes nothing**, since the key may only turn the input method on. Voice typing and handwriting press no key at all.

**The selection is two model spots.** A spot names a block, a list item and a UTF-8 offset into its text, or a gap. The page maps between spots and places on the page at each action, and keeps no place across one.

### What is drawn again after a change

**Only the blocks an action changed are rendered again, and of a table only the cells that changed.** A table edit sends every table, since a value can depend on another table. A table whose JSON is the one it was drawn from stays as it is. Where only its cells or its columns' widths changed, the page draws those cells again in place (`update` in `ksmd/port/web/table.js`). The other cells, the rows and the table keep their elements. A change to its rows, columns, names, heights, filters, choices, rules or groups draws the whole table again. Drawing and laying out a whole table took most of an edit's time: 0.4 s for each value entered in a table of 1,000 rows.

* **A column that fits its text is measured again where one of its cells changed.** Only where a width changed does every row cut its text again, and the first column is pinned again.
* **A width that changes is the one cost left.** The browser then lays out the whole table, so an entry that changes a column's widest value costs about 0.1 s in a table of 1,000 rows. A column with a width set does not change.

### Commands and menus

**The menu bar holds every command: File, Edit, View, Insert, Format, Table and Picture.** Each item shows its icon, its name and its shortcut. One list in `ksmd/port/web/commands.js` gives each command its name, key and icon, and builds the menus, the right-click menu and the quick access bar. Open and Save stand in File only where the local server opens files.

**A command's work stands in the script that does it, which registers it by name** (`ks.handle` in `ksmd/port/web/handlers.js`). The registration also says what the command needs: a chosen cell, Repeat, or nothing that edits under Read-only. That file only looks a command up, so a new command touches its list entry and its own script.

* **The page does not start while a command lacks a handler, or a handler its command.** An item that does nothing would otherwise be found only by pressing it.
* **The chosen cell has one keeper, `ksmd/port/web/table.js`.** Another script changes it through `ks.table.chooseCell`, and a plain write throws, so a wrong choice has one door to look at.
* **Edit holds Cut and Copy, which run the browser's own cut and copy.** So each acts as its key does where the focus stands, and a touch screen without keys reaches them.

**A table command that cannot act is disabled, not hidden**, so the menu does not change shape. **A command's key stands beside its item, and the same list runs it from a cell**, so the two keys cannot differ.

**A right-click on a cell, a row number or a column letter opens the table menu at that place.** It chooses that cell first, but keeps a chosen range it falls inside, and whole rows or columns chosen. Shift+F10 or the menu key in an open cell opens it too. Cut, Copy, Copy formula, Paste and Paste values stand first, as in Excel's cell menu. The two copies share one row, and so do the two pastes. The Table menu's commands follow (`TABLE_GROUPS` in `ksmd/port/web/commands.js`). Rows, Columns and Note stand in the menu itself, and the other groups are flyouts, so the menu fits a window 600 pixels tall.

### The quick access bar shows the state

**Under the menu bar stands a quick access bar: one row of the tools the person chose, as icons.** The menus hold every command, so the bar needs only the few a person uses most. How to choose them is "The window" in [`SPEC-editing-page.md`](SPEC-editing-page.md). The bar keeps the menus' order, and a tool its menu hides stands nowhere on it.

**The bar and the menus show what stands where the person works**, as in Word and Excel. The kind of block shows in its list. A tool is pressed in, and its menu item ticked, where its look is on (`STATED` in `ksmd/port/web/commands.js`):
* **In text**: a mark, a kind of list, a quote, an alignment and the kind of block, where all the selected text has them. At a caret, they show where typed text would take them.
* **At a chosen cell**: the cell's bold, italic, underline and line through, Wrap text, alignment, Centre across columns, font size and number format. Its column's Colour rows by this column and Merge repeated values.
* **One function reads them all** (`ks.stateNow` in `ksmd/port/web/handlers.js`), from the page as drawn, so the bar and the menus cannot differ. They change as another cell is chosen, and after every command.

A tool that cannot act there is greyed out. **The choice of tools is this browser's own**, so nothing goes into the file. Reset brings back the tools every page starts with (`QUICK_DEFAULT` in `ksmd/port/web/commands.js`).

### Looks and their keys

* **On chosen cells, Strong (`Ctrl`+`B`) and Emphasis (`Ctrl`+`I`) make the whole cell bold or italic, as Excel's do.** Underline (`Ctrl`+`U`) and Strikethrough (`Alt`+`Shift`+`5`) act on cells alone: a mark in the text has no form for them in the file.
  * **Strikethrough is not `Ctrl`+`5`, Excel's key**: the browser keeps it for its fifth tab. `Alt`+`Shift`+`5` is Google Sheets' key. It acts only on a chosen cell, since a Mac's Option+Shift+5 types a character in text.
  * **A whole cell takes the font, not part of its text.** A cell's value is what formulas, sort and filter read, so a mark inside it would change the value. With nothing selected, a colour applies to the text typed next; Automatic takes it away.
* **Clear format takes colours, size, a cell's font, alignment and a cell's own number format away in one step.** In text it takes the colour and the paragraphs' alignment away; the marks stay, as part of what the text says.
* **AltGr types its character and runs no Ctrl+Alt key.** Windows reports AltGr as Ctrl+Alt, so AltGr+0 on a German keyboard (`}`) would otherwise make a paragraph and lose the character. Outside a Mac, Ctrl+Alt with a digit is a key only where the press gives that digit. So where a digit key types a sign without Shift (`&` on a French layout), Ctrl+Alt makes no heading. The menu still makes one. A Mac has no AltGr, so there a key runs even where the browser reports AltGraph. Firefox on a Mac can report Option so.
* **Clear format leaves the kind of block**, as it leaves the marks. A heading and a list say how the text is built, and the contents are made from the headings. A command that cleared both would turn a whole document flat in one press. So clearing the kind is one command and clearing the look another.

**A look acts on the cells where a cell was worked in last, and on the selected text otherwise.** Alignment on text aligns the paragraphs and headings the selection touches.

**The Number format group sets the format of the chosen cells in one step**, or of columns chosen whole by their letters. Currency asks for a code, and takes no places for JPY and KRW and two for every other code. **Thousands takes no places** (`1,235`): it is chosen for counts, such as sizes in bytes, where places only add zeros. Excel's own key gives two; More decimal places adds them. The filter panel lists and matches the text a format shows. So a change of format takes the filter of each column it reaches away, in the same step: its entries would match no row.

### Keys alone, and a screen reader

**Every part of the page works with keys alone, and a screen reader reads a table as a grid.** Each choice below follows the spreadsheets' keys and WAI-ARIA's patterns, so a person brings what they already know.

**The document is a text box inside the page's `main` region.** A screen reader goes to it by that region, as it goes to the menu bar and the status bar. A text box cannot be a region itself, so the region holds it. **Every control has a name of its own**, which a screen reader says. A tooltip alone is not one, and a field's example text goes once something is typed. So the lists and fields of Page setup, and the colour lists of a diagram and a drawing, each carry a name.

**`make test-ksmd-browser` runs axe-core, an automated accessibility checker, on the page.** It runs on a document with a table, a chart and a diagram, in both schemes, and with a menu and two dialogs open. Any violation fails the gate.

**A table is a `grid`, on the HTML table the page already draws.** Its letters and names are column headers, its row numbers row headers, and its cells grid cells. The cells of the chosen range carry `aria-selected`. Nothing is drawn twice for a screen reader: the grid is the table a person sees. The two corners above the row numbers head nothing, so each is a plain grid cell. A header with no words would be read out as an empty one.

* **The focus stands in a text box over the chosen cell** ("Ranges of cells" below gives why). So that box's name is what a screen reader says: the cell's value and address, such as `6, C1`. Its description holds the formula, the error's reason, the note and the link. A name of `Cell C1` alone would make a listener open each cell to learn its value.
* **A range is said through a hidden live region in the status bar**, such as `B1:C2 chosen`, each time it changes. The focus stays on the range's first cell, so nothing else says how far a range reaches. One cell says nothing there, since its box already says it.

**F10 puts the focus on the menu bar, as in Windows's programs and LibreOffice.** F10 again, or Esc, gives it back where it was, and an open cell's text goes in first. Alt alone is left to the browser: Firefox shows its own menu bar on it, and Chrome and Edge on Windows focus their own menu. Shift+F10 still opens the table's menu.

* **The menus' names stand in a `menubar` of their own**, apart from the document's name and its saved state, which are not menus. Each name is a `menuitem`.
* **The menu bar and the quick access bar are each one stop of Tab.** The arrow keys move along them, as WAI-ARIA's menu bar and toolbar have it. The stop is the item the focus left last. Fifteen stops in the quick access bar made the document far to reach.
* **Every small pop-up takes its keys and its place from one file** (`popup.js`). They are the status bar's menus, Paste Options, the quick access bar's menu and palette, and a column's filter. Each menu moves by Up, Down, Home and End. Esc closes any of them and gives the focus back, and each keeps off the window's bottom edge.

**Esc, Cancel and Apply in a side panel give the focus back where it was before the panel opened**, as a dialog does. Page setup, Colour by value and a chart's panel are such panels.

**Words the editor refuses are not typed twice.** A question asks again, with the reason above it and the words offered (`ks.ask` in `ksmd/port/web/core.js`). A panel whose Apply is refused comes back as it was, and the status bar gives the reason.

**What is typed has a place, whatever was pressed before it.** Some parts take no keys, such as a bar's blank or a greyed button. A press on one would leave the focus on the page's body, where a key goes nowhere. So would a menu or a panel that goes with the focus in it. One rule in `core.js` (`regain`) then gives the focus to the place the person works in. That is the open cell, the chosen cell, the chosen picture, or the text at its caret.

* **A press on a button of the page's bars leaves the focus and the selection where they are.** Only a key gives such a button the focus. So a list opened by a press gives the focus back to the cell or the text. One opened by a key gives it back to its button.
* **An open cell stays open through such a press**, with its text and its caret. Only a press that gives the focus to another part takes the edit.
* **Three cases are left alone.** One is a finger's press, since the focus would open the keyboard on the screen. The others are an open dialog, and text chosen outside the document, as to copy the status bar's figures.

**What a key or a command acts on stands in sight, however far the wheel took the page.** That is the caret, the chosen or open cell, or Find's match. The page scrolls as little as it can.

* **`scroll-padding` in `page.css` is the room at the window's edges that the header, the status bar and the contents cover.** The browser's own scrolls keep clear of it, as the page's own do. A cell also keeps clear of its table's names and of the columns that stay ("The heading row of a long table" below).
* **A press on the document scrolls nothing**, whatever it does. The pointer then stays over what was pressed, and a second press meets the same thing.

**A chosen cell takes the spreadsheets' keys for moving** ("Choosing and editing cells" in [`SPEC-editing-page.md`](SPEC-editing-page.md) lists them):

* **Ctrl and an arrow key count the names as the row above the first**, as a heading row does in a sheet. They pass over hidden rows and columns, as the arrow keys do, and stop at the table's edge.

**In an open cell, Shift+Enter takes the text and moves up**, as Shift+Tab moves left. **Tab past the table's last cell adds a row, as an Excel table and a Word table do.** A list then grows without the menu, and one undo takes the row away. Shift+Tab goes back, and stops at the first cell.

**Esc or Ctrl+Z in a cell typed into gives back the value it held**, and the cell stays chosen. The box held nothing before the first key, so the browser's own undo emptied the cell instead. In a cell opened to edit, Ctrl+Z stays the browser's own, on the text.

### AutoCorrect: dates, links and brackets as they are typed

**A typed `11/6` or `2026/1/5` becomes a date, and a typed `https:` or `http:` address becomes text that links to it**, as Excel does. Each saves a step that people do by hand often.

* **Each can be turned off, under Edit ▸ AutoCorrect.** Sometimes `11/6` is a ratio or a part number, and an address is only to be read. The choices are this browser's own, as the width is: they are how a person types, not part of the document.
* **`Ctrl`+`Z` right after gives back the text as typed**, as Excel's AutoCorrect does. The editor records the typed text and the change as two steps (`set_cell` in `ksmd/edit/editor_tables.kspl`). So a change made once against the person's wish costs one key, not a trip to the settings.
* **`2026-10-23`, the file's own form, is a date even with the choice off**, as a number is a number. A value in quotes is text whatever it looks like.
* **A paste reads dates by the same choice, and makes no link.** A pasted column of addresses is data to be read, and a link on each would be a surprise.

**A formula that misses its last `)` takes it as the cell is taken**, by Enter, Tab, a press elsewhere or any other way (`close_formula` in `ksmd/edit/editor_tables.kspl`). `=sum(A1:A3` becomes `=sum(A1:A3)`. Without it, the cell shows `#SYNTAX!`, and the person must find the gap by eye.

* **Only an ending is added**: a `"` where quoted text is still open, then a `)` for each `(` left open (`closing` in `ksmd/calc/formula.kspl`). Nothing goes inside the formula. A guess in the middle can change what the formula means and still read.
* **The formula takes the ending only where it then reads.** `=1+(` and `=round(2.5` stay as typed, with their `#SYNTAX!`, so the reason names the person's own mistake.
* **A `)` too many is left alone**, since no ending can close it. A `\` before the end is text, so `"C:\` closes as `"C:\"`.
* **The status bar says what was added**, such as `Added ) at the end so the formula reads. Ctrl+Z takes it back.` A cell that holds more than was typed, with no word why, looks like a fault.
* **`Ctrl`+`Z` right after gives back the formula as typed**, as for dates and links: the editor records two steps. Quoted text left open runs over the cell's end in the file, so that formula goes in closed, as one step. The page keeps the typed form instead (`unclose` in `ksmd/port/web/cellbox.js`). `Ctrl`+`Z` right after then undoes the step and opens the cell with the formula as typed. `Esc` there leaves the value the cell held before.
* **It is the third choice under Edit ▸ AutoCorrect, on at first.** A person who wants to see each `#SYNTAX!` turns it off.

### Find and replace

**Ctrl+F opens a find bar under the formula bar, and Ctrl+H opens it with its replace part.** In Read-only, Ctrl+H opens it without that part: a person there most often wants to find. The Edit menu and the bar's Find tool open it too. A short selection on one line becomes the search text.

* **Find looks in the text the page shows, and in each cell's text as a person edits it.** So a formula's source is searched, and its calculated value is not.
* **Enter and F3 go to the next match, and Shift+Enter and Shift+F3 to the one before.** The bar says which match is current, and of how many. Esc closes the bar and selects the current match.
* **The matches show through the browser's highlights, which add no element**, so the find bar never disturbs an input method's composition.
* **Only Replace and Replace all change the document.** Replace all changes every match as one step of undo, prose and cells together.
* **The new text takes the marks of the first character it replaces.** So a bold word stays bold, and text inside a link stays in the link.
* **A replace is refused whole**, as every action is. A cell text the file cannot hold, or a match that no longer stands where it was found, changes nothing.
* **Find does not look in an included file's blocks, nor in rows a filter hides.** An included file edits in a tab of its own, and Replace all changes nothing a person cannot see.

### Repeat

**With nothing to redo, Redo becomes Repeat: Ctrl+Y or F4 does the last command again where the person works now.** Insert column right then F4 inserts another column; Bold on one word then F4 makes the next selection bold.

* **A command that asks for something is not repeated**, such as Rename or a note. Nor are typing and pasting.
* **Any other change forgets what would be repeated**, so F4 never repeats a command from before the person typed.
* **In a cell open on a formula, F4 turns a reference's `$` instead, as in Excel** ("Pointing at cells in a formula" below).

### Read-only

**View, Read-only shows the document and takes no edit**, so a person reading a file changes nothing by a stray key.

* **Every action that changes the document is refused at one place**, the call that runs it, so no key, paste or drop gets past. The commands that edit are greyed out.
* **What only looks still works**: finding, filters for the viewer alone, the contents, printing, saving a copy and exporting CSV. A press on a cell chooses it without opening it.
* **A press on a link opens it in a new tab.** While editing, Ctrl+press does. The page's own tab never follows a link, since it holds the unsaved edits and the local server's token.

## Tables

### Choosing and editing a cell

**A table shows as an HTML table of calculated values**, with column letters and row numbers. The row of names under the letters is the table's heading. The keys that choose, open and leave a cell are "Choosing and editing cells" in [`SPEC-editing-page.md`](SPEC-editing-page.md). The choice passes over hidden rows.

**Alt+Enter types a line break inside an open cell**, as in a spreadsheet, and the cell shows its lines. A line break typed into a cell that held none turns its Wrap text on, in the same step, as Excel does. Unwrapped, the lines after it would run past the column and be cut. The open cell's box is as tall as the lines it shows, those its column's width breaks included. So no line scrolls out of sight while the cell is edited.

**An open cell has Excel's two modes.** A cell opened by a double press or F2 is *edited*. Every arrow key, with Shift or Ctrl or neither, then works on its text, and the caret never leaves the cell. A cell typed into is *entered*. Up and Down then take the text and move to the next cell. Left and Right move the caret inside the text, and to the next cell at its edge. F2 in an entered cell edits it. Enter, Tab and Esc act the same in both.

**A cell is chosen when the mouse button goes down, not on the click.** The press can remove a gap above the table and move the table up a line, so no click would come. For the same reason, the second press of a double-click opens the cell the first chose. **While a person works in a table, the page draws no caret in the text.** A caret beside a table would stand in a gap, which would push the table down a line after each action. So the keys go to the chosen cell, until the person leaves the table.

* **An arrow key past the table's edge puts the caret on the text beside it** (`select_beside` in `ksmd/edit/editor.kspl`). Down from the last row goes to the start of the text after the table. Up from the names goes to the end of the text before it. A gap shows as an empty line, so the caret takes one only where no text stands on that side.

### Ranges of cells

**Shift+click chooses a range of cells from the chosen one, and so does a drag across cells** ("Ranges of cells" above). Once the drag reaches another cell, the open cell closes unchanged, and the range follows the pointer until the button comes up.

**A range of cells runs from the chosen cell to a far corner** ("Choosing and editing cells" in [`SPEC-editing-page.md`](SPEC-editing-page.md)). A press on a column letter chooses that column's data cells. Shift with a press on a row number or a column letter reaches from the chosen cell's row or column.

* **The range keeps the identities of its rows and columns.** A row added above it, a sort or an undo leaves it on the same cells. A sort that takes its rows apart leaves it at its places, so a whole column stays whole. A formula follows other rules on a sort. One on a sorted row moves as a copy, but a reference the shift would take out of the table keeps its places. One in another table keeps a range over several rows on its places ("How references follow edits" in [`DESIGN-ksmd.md`](DESIGN-ksmd.md)).
* **On a chosen cell that is not open, the keys act on the range.** Delete and Backspace clear its cells as one step, and each cell keeps its look. A typed character opens the chosen cell with that character in place of its value.
* **A command on a chosen range acts on the cells in sight alone, as Excel's do on filtered rows** (`clear_cells` in `ksmd/edit/editor_tables.kspl`). Delete, a look, a number format, a fill, a cut, Remove row and Remove column are such commands. A row a filter or a closed group hides keeps its cells, and so does a column a closed group hides. Find and Replace pass over them too. So none of these commands changes a cell the person cannot see.
* **A copy leaves out the hidden rows but holds the hidden columns**, as in Excel. So a paste puts each cell under its own column.
* **An input method composes from the first key.** The focus stands in an invisible text box over the chosen cell, since Windows keeps an input method off where no text can be typed. What is typed or composed there opens the cell, and the box becomes its input, so a composition goes on unbroken.
* **Copy, cut and paste act on the range.** A paste of one value fills every cell of the range. Cells copied in ksmd fill each place of the range that holds them whole. A paste of rows fills the table from the range's corner. A cut clears nothing: its cells wait for a paste that moves them ("Moving cells" below).
* **A paste is not such a command: it fills row after row from the range's corner, hidden rows included**, as Excel does. It puts the copied lines one after another. A paste that moves cut cells is refused over a hidden row ("Moving cells" below).

### Choosing a whole table

**Three ways choose a whole table: Ctrl+A twice in a cell, the corner left of its column letters, and Select table.** Select table stands in the Table flyout. The first Ctrl+A chooses the data cells, as in Excel, and the second adds the names. A frame shows round the table. Only these three choose it whole: in a table with no data rows, a press on a name chooses that cell alone.

* **A copy of the whole table carries it three ways**: as ksmd's own source (`application/x-ksmd`), as tab-separated rows, and as an HTML table. A spreadsheet takes the rows, a word processor the HTML, and ksmd its own source, so nothing is lost between two ksmd documents.
* **Delete, Backspace and Cut on the whole table remove it, as one step.** On the data cells alone, Delete clears them, as it clears any range. Word's Delete clears a selected table's text and only Backspace removes it, which people find hard to tell apart.

### Copying and pasting cells

**A copy of cells carries their formulas for a paste in ksmd, and their shown values for any other program**, as Excel's copy does (`ksmd/port/web/paste.js`).

* **The plain text a copy puts on the clipboard stays the shown values.** A spreadsheet or a text editor takes them as before. A formula there would name cells the other program does not hold.
* **Beside it goes ksmd's own type, `application/x-ksmd-cells`.** It holds each cell's text as typed, a formula with its `=`, and each value as calculated. It also holds the place the cells were copied from. So a paste in another table, or in another ksmd window, has all it needs, whatever the copied document holds by then.
* **A copy over rows a filter hides leaves them out, and the paste puts the lines in sight together.** The copy holds the row each line came from (`Copied_at.rows`). So each formula moves from its own row: `=A3*2` copied from row 3 and pasted in row 2 becomes `=A2*2`.
* **Ctrl+V pastes the formulas, each reference moved** as "Copying, moving and filling" in [`SPEC-editing-page.md`](SPEC-editing-page.md) says. One rule moves a reference, for a fill and a paste alike (`moved` in `ksmd/calc/formula.kspl`).
  * **A reference without a table's name names a cell of the table pasted into.** A reference to a table the document lacks stays as written.
* **Paste values puts each value in as typed text that reads back as that value.**
* **A paste is one step of undo, and the pasted cells stay chosen.** A range that holds the copy a whole number of times takes it in each place, each copy moved from its own place. Any other range takes it once, from its corner.
* **A paste brings the number format each copied cell showed, as Excel's Ctrl+V does.** A person sees the format, not whether it is the cell's own or its column's, so the copy carries the one shown.
  * **The pasted cell takes it as its own only where its column shows another.** In a column of that format it keeps none, so the file holds no needless format. A cell that showed none, pasted in a formatted column, takes `general`.
* **After a paste of copied cells, the Paste options button stands below their right corner, as Excel's does.** Its menu holds Formulas and formats, Formulas only, Values only, and Values and formats, the one in use ticked. Another undoes the paste and pastes again that way, so one undo still takes the whole paste away.
* **Text from another program pastes as before**: its values fill the cells, and no button shows. Only the clipboard's own type tells a copy made in ksmd.

**Ctrl+C on a range puts its values on the clipboard as tab-separated rows**, which a spreadsheet takes, each number as calculated. Beside them goes what ksmd needs to paste the cells with their formulas ("Copying and pasting cells" above). A paste of rows from another program is one step ("Copying, moving and filling" in [`SPEC-editing-page.md`](SPEC-editing-page.md)). Each pasted value reads as typed text does, and `1,234.5` is a number. Spaces around a number or a date are left out, and text keeps its spaces. Rows pasted into text make a new table, whose first row gives the names. **An open cell takes the pasted text whole, as Excel's cell does while it is edited.** A person who pastes lines there means one cell's text. A chosen cell that is not open is where rows spread over cells.

**The Edit menu holds the clipboard's commands too.**

* **Paste stands after them, and reads the clipboard through the browser, as Excel for the web does.** It hands what it read to the place the focus stands, as a paste with Ctrl+V would. So it acts as Ctrl+V does there, through the same code.
  * **A browser may ask the person first, or refuse.** Without Paste, a person whose mouse is in hand, or who has no keys, has no way to paste.
  * **Where the browser refuses, or cannot read the clipboard, the page says "Press Ctrl+V to paste." and changes nothing.** A cut that waits in the page still moves, since it needs nothing from the clipboard.
  * **The browser hands a page only plain text and HTML.** So a whole table copied in another page pastes from the menu as tab-separated rows, and whole with Ctrl+V.
  * **Cells copied in the same page still paste from the menu with their formulas.** The page keeps its last copy of cells, and finds it by the clipboard's text ("Copying and pasting cells" above).

### Moving cells

**A cut of cells and a paste in the page move them, as in Excel.** The cut removes nothing: a dashed frame marks the cells until the paste.

* **The cells there take the cut cells whole**: their values, formulas, looks, number formats and notes (`move_cells` in `ksmd/edit/editor_tables.kspl`). The cells the move leaves behind become empty.
* **A reference to a moved cell follows it, wherever its formula stands**, as in Excel. A formula moved keeps pointing at the same cells.
* **A range follows when it moves whole.** A range moved in part stays where it is. Excel moves each corner of a range on its own. So a range's end cell moved inside it drops cells from a sum, without a word.
* **A reference to a cell written over becomes `#REF!`, as in Excel**, and so does a range whose two corners were written over. The value it named is gone.
* **Whole columns cut by their letters take a whole-column reference with them**, so `=sum(A)` follows column A's cells to C, as Excel moves `A:A` to `C:C`. A block of some rows leaves such a reference alone, since the reference names every row.
* **Whole columns also take their settings**, as Excel's paste of whole columns does (`move_cells` in `ksmd/edit/moving.kspl`). "Copying, moving and filling" in [`SPEC-editing-page.md`](SPEC-editing-page.md) lists them. The columns written over lose their own, and the columns left behind keep none. Otherwise a filter left on an empty column would hide every row. Whole rows likewise take their heights.
* **A move is refused whole when a formula would grow past 4,096 bytes**, or when the table would pass its limits. Nothing changes then, and the page says why.
* **Paste values while a cut waits is refused, and the cut still waits.** Excel offers no Paste Special for a cut, since cut cells move whole. The page says to press Ctrl+V, or to copy the cells for their values.
* **Cells move only inside their own table.** A paste in another table is refused, and the page says to copy instead. A reference across tables would need the same care, and a person rarely moves cells between two tables.
* **A cut over a hidden row or column is refused**, and the page says to show it or copy instead. The paste would move the hidden cells too, out of the person's sight. A paste of the cut onto a hidden row or column is refused with the same words. It would write over cells out of sight, and turn references to them into `#REF!`. Whole columns cut by their letters move whole, hidden rows and all, as a column moves with its filter. Whole rows move with their hidden columns.

### Filling cells

**Ctrl+D fills a range down from its top row, and Ctrl+R right from its left column.** A range of one row fills down from the cell above it, and a range of one column right from the cell left of it. The right-click menu holds both, and each fill is one step of undo.

* **Each cell is copied through the model's copy of a cell** (`copy_cell` in `ksmd/edit/edit.kspl`), look included, so references shift as a copy shifts them.
* **A row a filter or a closed group hides neither gives nor takes a cell**, as in Excel. Fill down from one row copies the nearest row in sight above it. A series counts only the rows in sight, so `1, 2` goes on as `3, 4` in the next two shown rows.
* **A drag of the square at a range's lower right corner goes on with a series, where the cells make one, or repeats them.** Ctrl+D and Ctrl+R always copy (`ksmd/edit/series.kspl`).
  * **Two or more numbers with one step between each go on by that step**: `1, 2` gives `3, 4`, and `10, 7.5` gives `5, 2.5`. The arithmetic is in decimal digits, so `0.1, 0.2` gives `0.3`.
  * **Text that ends in a number goes on by its step, or by one from a single cell**: `Item 1` gives `Item 2`, and `Q1, Q3` gives `Q5`. A number with leading zeros keeps its width: `Week 08` gives `Week 09`. A `-`, `/` or `.` before the number does not stop it, so `INV-001` gives `INV-002` and `v1.9` gives `v1.10`, as in Excel.
  * **Anything else repeats**: one number alone, numbers whose steps differ, a formula, a mix of kinds, and a date or a time as text. Such text reads whole as a date or a time, as `2026-10-23`, `10/23` or `14:05`. A date cell goes on by days. Steps that differ repeat rather than fit a straight line, so a person can work out every value from the cells.

### Inserting and removing rows and columns

**The commands act on every row or column the range spans, as one step**, as in Excel and Google Sheets. "Rows and columns" in [`SPEC-editing-page.md`](SPEC-editing-page.md) holds them. A refused removal changes nothing.

* **A hidden row or column counts for none.** So a range over one never removes a line the person cannot see.

### Moving rows and columns

**Rows move by a cut and Insert cut rows, as Excel's Insert Cut Cells moves them.** Columns move the same way, by Insert cut columns. Excel users already move rows this way, so the page has no Move row up or Move row down.

1. Choose whole rows by their row numbers, or whole columns by their letters. Shift with a press reaches across several.
2. Cut them with Ctrl+X or Edit, Cut. Nothing is removed yet: a dashed frame marks the lines, as Excel's moving border does.
3. Right-click a row number, or a column letter, and choose Insert cut rows or Insert cut columns. The lines move to stand above that row, or left of that column. The lines between close up.

**Insert cut rows stands in place of Insert row above while rows of that table are cut**, as Excel's Insert reads Insert Cut Cells then. Insert cut columns likewise stands in place of Insert column left. So the menu keeps its shape, and the item stands where a person looks for Insert.

* **Each line keeps its identity** (`move_lines` in `ksmd/edit/editor_tables.kspl`). A formula's reference follows its row or column, so no `#REF!` appears. A row takes its height and notes along. A column takes its name and every setting that a cut column takes ("Moving cells" above), and a chart still finds it by name.
* **A group keeps its places, as after a sort**: it belongs to the table's layout ("Groups of rows and columns" in [`DESIGN-ksmd.md`](DESIGN-ksmd.md)).
* **A move is refused whole when a formula would grow past 4,096 bytes**, or when a chart would no longer find its column. Nothing changes then, and the page says why.
* **Ctrl+V or Paste on a row moves cut rows there, writing over the rows they land on**, as Excel's Paste does. Their own rows are left empty. Cut columns go to the chosen column the same way, names included. Insert cut rows and Insert cut columns still insert, and write over nothing. The paste works as a paste of cells ("Moving cells" above).
* **A drag does not move rows.** Excel's drag with Shift held inserts, without Shift it writes over the cells it lands on, and its browser version swaps the two. A press that slips then overwrites data. A cut and an explicit Insert never write over a cell.

### Column widths and row heights

**A table's columns and rows keep the sizes a person gives them, as in a spreadsheet** (`sizes.js`). The file holds them as `char_widths` and `heights` ("Column widths and row heights" in [`SPEC-file-format.md`](SPEC-file-format.md)).

* **A column is as wide as its width in characters, and the table as wide as its columns.** A narrow window makes the page scroll sideways, and no text wraps to fit it. A table that filled the window wrapped its text differently on each screen, and a person could not make one column stay narrow.
* **A column with no width fits its text**: its widest value or its name, from 3 to 60 characters. Rows a filter hides count too, so a filter moves no column.
* **A cell's text stays on its lines.** Alt+Enter's line breaks still show as lines, and nothing else breaks a line, unless the cell wraps.
* **Wrap text, as Excel's, breaks a cell's text into lines at its column's width.** It is set on each cell, as `wrap="on"` in its braces. Its row grows to show the lines, unless the row has a height. A word too long for the column breaks inside the word.
* **A number, a date or an error is always cut at its own cell.** A number or a date too wide for its column shows `###`, as in Excel: cut, 1200 would read as 120. Opening the cell shows the value.
* **Centre across columns sets `align="across"` on each chosen cell, as one step of undo.** It stands in Format and in the table's Look flyout. Pressed again on a cell that has it, it takes it off, as the other alignments do.
* **A value centred across columns shows in a box as wide as its run, over the run's empty cells.** A number wider than the whole run shows `###` in its own cell.
  * **The lines between the run's cells go**, as Excel draws no gridline under such a value. With them, the value would look cut by a line, and the run is meant to read as one cell. Paper shows it the same way.
  * **A press on the run still chooses the cell under it**, and the formula bar names that cell. So each cell can still be chosen and typed into, which a merged cell would not allow.

**Dragging the right edge of a column letter sets that column's width**, and every other column keeps its own. The last column has an edge too. When the button comes up, the width is saved in characters, as one step of undo.

**Dragging the bottom edge of a row number sets that row's height in points**, as one step of undo. A dashed line with the height shows where the row's bottom will stand. Chosen cells that run across every column take the height together.

**In a cell, chosen or open, Alt+Right makes its column one character wider and Alt+Left one narrower.** Each press is one step of undo. The keys work in the cell because a keyboard already reaches it; a focusable edge would be one more Tab stop on every table. **Column width… and Row height… ask for a number**, as Excel's dialogs do. Both stand in the Size flyout of the Table menu and the right-click menu, beside Fit column width. Each change is one step of undo.

* **Only the data rows in sight take the height**, as in Excel. A row a filter or a closed group hides keeps its own, and a hidden column its width. Row height cannot be pressed on the names row, which takes the height its text needs.

### The heading row of a long table

**A table's column letters and names stay in sight under the header while the page scrolls through the table** (`position: sticky` on the table's `thead`).

* **A table never scrolls in a box of its own.** A box would take the mouse wheel in the middle of a document, and its heading would hide under the header. A table wider than the page reaches past it, and the page scrolls sideways.
* **The header (the menu bar and the quick access bar) stands at the window's top left, however far the page scrolls** (`position: fixed` on `.top`). Stuck to the top alone, it went off to the left with a wide table. The page keeps the header's height free above the document, and the contents' width beside it.
* **The row numbers and the first column stay in sight while the page scrolls sideways** (`position: sticky` on each row's first two cells). So a row of a wide table keeps its name, as a spreadsheet's frozen first column does. `table.js` measures the row numbers' width, so the first column stands just right of them. It measures the names' height and the first column too, which a cell scrolled to keeps clear of. It measures a table that an include shows too.
  * **They stay only in a table that the page can scroll past sideways** (`pinned`). Elsewhere a cell that stays has no effect, and thousands of them slowed each scrolled frame about threefold. `table.js` checks again when the tables are drawn, and when the window, the zoom or the contents' width changes.
* **On paper, the browser repeats the `thead` on each page.**

### Sorting

**Sorting orders a table's data rows by the chosen cell's column, as one step of undo.** Numbers come first, smallest first, then dates, then text from A to Z without regard to case, then `false` and `true`, then errors. Descending reverses that order. Empty cells stand last either way. Rows with equal values keep their order, so a sort by one column after another sorts by both. A formula sorts by its calculated value.

### Filters on the page

**A column filters from its heading.** Each name carries an arrow, and pressing it opens a panel under that column (`ksmd/port/web/filter.js`):

* **What the panel holds is "Filters" in [`SPEC-editing-page.md`](SPEC-editing-page.md)**, with Clear filter from this column beside the two sorts.
* **"Is greater than" and "is less than" compare a number at the 15 digits it shows**, as a formula's `>` and `<` do. A colour rule compares so too. The page asks the editor (`ks.compareNumbers` in `ksmd/port/web/core.js`), so it has no rule of its own that could disagree with a formula.
* **The values are listed in the order Sort ascending gives them.** The page asks the editor (`ks.compareValues` in `ksmd/port/web/core.js`), so text past A to Z is not ordered by a second rule. Values that differ only in case are one value, and empty cells one value listed last. The list stops at 1,000 values and says so.
* **A value the list never showed was never unticked, so it stays shown.** Past 1,000 values, OK keeps whichever is fewer: the values ticked (`in:`), or those left out (`out:`), which lets a value added later show. Up to 1,000, OK keeps the values ticked.
* **A column's dates stand in a tree: years, then months, then days.** Each year and month starts folded, and its button or Right and Left open and fold it. A month is named in the browser's language. A day stands by its date, whatever format its cell shows it in, so a year stands once.

**Each column holds one condition, and a row shows when it meets every column's.** A narrowed column's arrow is marked, and the status bar says how many rows are shown. The right-click menu's Filter group opens the same panel, and can show only the rows with the chosen cell's value. **A filter is kept in the file, so a document opens with the rows it was left with** ("Filters" in [`SPEC-file-format.md`](SPEC-file-format.md)). A person who narrowed a long table to their own rows finds it so the next day, as in Excel.

* **The next reader sees at once that rows are hidden.** The narrowed column's arrow is marked, and the status bar counts the rows shown. No line above the table takes room from the document. A column's drop-down takes its filter away, and Filter, Show all rows takes every filter away.
* **The file still holds every row**, and a formula counts every row, shown or not. Only the page hides them.
* **Each change of a filter is one step of undo**, since it changes the file.
* **A new row keeps the filter, and shows until the filter is chosen again**, as in Excel. The filter would hide the empty row at once, and the person could not type in it. A value typed in the new row leaves it in sight.
* **A row whose values change stays as it was, shown or hidden, until the filter is chosen again**, as in Excel. A value typed, cleared or pasted that the filter would not take leaves its row in sight. A row that went from sight at once would hide the change the person just made.
* **Choosing the filter again applies it to every row**, as Excel's Reapply does. OK in its panel and Show all rows choose it again, and so does an undo that changes it. So does opening the document again: the file holds no mark of which row is new or changed.

### Groups of rows and columns on the page

**A table's outline of rows stands left of its row numbers, and its outline of columns above its letters** (`outline.js`). Each has one line of marks per level of groups. The commands are "Rows and columns" in [`SPEC-editing-page.md`](SPEC-editing-page.md).

* **A group's button stands on the line before the group.** A hidden row or column could not hold it.
* **Whole lines say what is grouped, as in Excel.** So with whole columns chosen, the row commands are greyed out, and with whole rows the column commands.
* **An item that would find no group to act on is greyed out**, as Show all rows is where no filter stands.

### Colour rules on the page

**Colour by value… offers ready-made pairs**, such as a light red fill with dark red text, so a person picks one rather than two colours. Apply sets the rule as one step.

**The panel keeps colours written in the file that it does not offer.** It lists them as one more choice, chosen, so Apply changes only what the person changed. A new scale starts from white.

### Choices on the page

**A column's list is typed as one line**, such as `Open=red, Done=green`. How to write it, and what a cell then offers, is "Choices" in [`SPEC-editing-page.md`](SPEC-editing-page.md).

* **A value off the list stays in its cell to be put right, and the page says why.** Dropped at once, it would make the person type it again.
* **A choice that reads as a colour's name is written with `=none` after it.** So the line reads back as the same choices.
* **A cell that holds a coloured choice shows its colours**, as a tag does in a list of tasks. A column's colour rule stands over a row's colours.
* **A column with choices opens its cells in a box of one line**, the only box a browser offers a list in (an HTML `datalist`). Other cells open in a text area that keeps line breaks.

### Notes on the page

**The status bar shows a note too, while its cell is chosen or the caret stands in its paragraph.** A person who works with keys never points, so pointing alone would leave the note unread. A cell's note also goes with its name to a screen reader.

### A link in a cell

**A plain press on a linked cell chooses it, so it can still be edited.** Ctrl+press opens the link in a new tab, and so does a press while read-only, as a link in the text does.

### Exporting a table

**The Table flyout's Export as CSV downloads the table**, so another program can take its values.

* **The file holds the names, then each row's calculated values**, every row whether hidden or not. A number is written before any format, with `.` for its point and no separators.
* **A value is quoted only where it holds a comma, a quote or a line break**, and a quote inside is doubled. Lines end in CR LF, as RFC 4180 writes them.
* **Text that starts with `=`, `+`, `-`, `@`, a tab or a CR gets a `'` before it, and is quoted.** A spreadsheet would run such text as a formula, and a formula can open a link or start a program. A number is never changed, so `-5` stays a number.
* **The file is UTF-8 with a byte order mark.** Without one, a spreadsheet can read the bytes in the computer's own code page, and text outside ASCII comes out wrong.

## Formulas

### The formula bar

**Under the quick access bar stands the formula bar** (`bar.js`; "The formula bar" in [`SPEC-editing-page.md`](SPEC-editing-page.md)). A long formula edited there has the window's width, not the cell's.

* **It shows a value's typed text, and a formula as written.** A column's name cell shows `C name` and the name. A range shows `C2:D5`, or `A:D` from the names to the last row. While the cell is open, the bar shows its text as it is typed.
* **It shows one line while it only shows.** Choosing another cell then moves nothing under it, so a press or a drag lands where it was aimed. The box still holds the whole text, which a screen reader reads, and a press shows it all.
* **While it holds the edit, it grows with the wrapped text, up to eight lines, and scrolls past them.** Excel's bar opens to a fixed height that the person sets by hand, and people ask for one that fits the formula.

**One edit, two views: the bar's box takes the open edit itself** (`inBar` in `ksmd/port/web/cellbox.js`). The keys, the list of functions, the colours, the marked brackets and AutoCorrect act in the bar as in the cell, by the same code. The cell shows a copy of the text, framed with dashes.

* **While a formula is typed in the bar, a press on a cell writes its reference.** It works as from the cell ("Pointing at cells in a formula" below).
* **A table drawn again while the bar holds the edit keeps the text, the caret and the focus.** The bar is not drawn again. The cell's copy of the text comes back in the table drawn again (`redrawn` in `ksmd/port/web/cellbox.js`).

**The bar is a stop of Tab after the quick access bar.** Its box's name says which cell it edits, such as `Formula bar, Cell C2`. Tab to the box puts the caret at the end, as F2 does.

**Where no edit is allowed, the bar shows the text and takes no edit.** That is in Read-only, on a range, outside a table, and on a table shown from an included file. Its text can still be chosen and copied. A page opened without the local server edits in the bar as it edits in a cell. **A column with choices offers its list in the cell alone.** A browser offers a list only under a one-line input, and the bar wraps.

### Pointing at cells in a formula

**While a formula is typed, a press on a cell writes its reference at the caret, and a drag writes a range.** Excel calls this point mode (`ksmd/port/web/point.js`). Typing `=sum(`, then a drag from A1 to A2, gives `=sum(A1:A2`.

* **It acts only where a reference can go.** The cell's text starts with `=`, and the caret stands after `=`, `(`, `,`, `:`, an operator (`+ - * / & = < >`), or the word `and`, `or` or `not`. Inside quoted text it does not act.
* **A press on a column's letter or name writes the whole column**, and a drag across them columns side by side: `D`, `D:F`. In another table the table's name stands first, as for a cell: `map.D`, `map.D:F`. The name's filter arrow keeps its own press.
* **A cell of another table is written with that table's name**: a press gives `prices.D3`, and a drag `prices.D3:D5`. A name that is not plain stands in quotes, as a typed one does. A range stays in one table, as a written one must.
* **A table shown from an included file is not pointed at.** No formula reaches into another file, so a press there ends the edit.
* **The reference written shows in colour, with a frame round its cells**, as every reference typed does ("A formula's references in colour" below).
* **F4 turns the `$` of the reference at the caret**: `A1`, `$A$1`, `A$1`, `$A1`, then `A1` again, as in Excel. A selection turns every reference it touches, and a range's corners turn together (`cycle_fixed` in `ksmd/calc/formula.kspl`). So a `$`, which decides what a copy moves, takes one key and no careful edit.
* **The arrow keys do not point.** In Excel they point while a formula is being typed, and move the caret once F2 has opened the cell. People find the two modes hard to tell apart. In the page, the arrow keys act in a formula as in any open cell.

### Help while a formula is typed

**Where a function's name can start, the letters typed open a list of the functions that fit** (`ksmd/port/web/suggest.js`). Each entry shows the name and what it gives, and the chosen one also shows its arguments. Insert ▸ Function… (Shift+F3) opens the whole list as a dialog (`ksmd/port/web/catalog.js`).

* **A name can start after `=`, `(`, `,`, an operator or a space, never inside quoted text.** After a letter, a digit, `.` or `$` the caret stands in a reference or a table's name.
* **Only lowercase letters open the list.** A function's name is lowercase, and an uppercase letter starts a reference, so typing `B1` offers nothing.
* **Names that start with the letters come first, then names with a part after `_` that does.** So `=dec` offers `dec_to_bin` and `dec_to_hex`, then `bin_to_dec` and `hex_to_dec`. A letter in the middle of a part finds nothing, as `um` does not find `sum`: a list that grows with every letter hides the name sought.
* **The list takes keys only while it is open, and none during an input method's composition.** With the list shut, Enter, Tab, the arrow keys and Esc act in the cell as before. So the two edit modes of "Choosing and editing a cell" above keep their keys.
* **Enter writes the name while the list is open, as Tab does.** A list that shows a choice but leaves Enter to take the cell writes a formula that does not read.
* **With no letter before the caret, the list shuts, unless Ctrl+Space opened it.** So `=sum(` shuts it as the `(` is typed. A list left open there would take Enter and Tab, and cover the cells a person points at.
* **Inside a call, a tip shows the arguments, the one the caret is in bold**, with what the function gives and what that argument takes. A press on the name in the tip opens the dialog on it.
* **What the list, the tip and the dialog say is written once, in the functions' doc comments** (`ksmd/calc/help.kspl`). A document's own functions show what their own doc comments say, marked as the document's own.

**The bracket beside the caret and the bracket it pairs with take a coloured ground, as the spreadsheets mark them** (`ksmd_web_bracket_pair` in `ksmd/port/web/bridge_tables.kspl`). In a formula of several calls, a person sees which `(` a `)` closes without counting.

* **The bracket just before the caret comes first, then the one just after it.** So the `)` just typed shows the `(` it closes.
* **The editor pairs them, from the formula's own tokens** (`partner` in `ksmd/calc/formula.kspl`). A bracket inside quoted text is text, so it is never marked, and the page has no second reader that could disagree.

### A formula's references in colour

**While a cell is open on a formula, each reference to cells takes a colour, and a frame of that colour stands round its cells** (`ksmd/port/web/refs.js`). Excel and other spreadsheets do the same. Typing `=A2-A4` shows `A2` in blue with a blue frame round A2, and `A4` in red with a red frame round A4.

* **The colours come in a fixed order**: blue, red, purple, green, orange, teal, magenta and brown, then blue again. Each takes the next colour in the order its reference is written. The same cells written twice keep one colour, so `=A1+A1` shows one frame.
* **Each colour stands out from the open cell's ground at 4.5 to 1 or more**, in the light scheme and the dark one (`--ref-1` to `--ref-8` in `ksmd/port/web/page.css`). The colour only adds to the text: the reference itself still names the cells, for a person who does not tell the colours apart.
* **A reference to another table of the document is coloured, and its cells are framed there.** Every table of the document stands on the page, so the frame shows wherever that table is. A table shown from an included file takes no frame, as a formula cannot name it.
* **Only a reference that names cells is coloured.** `Z9` in a table of four columns, a table's name the document lacks, and text in quotes stay in the cell's own colour. So a reference that stays plain names nothing.
* **The editor finds the references, as taking the formula attaches them** (`ksmd_web_references` in `ksmd/port/web/bridge_tables.kspl`, from `attachable` in `ksmd/calc/formula.kspl`). The page has no second reader of formulas, so the colours never disagree with what the formula calculates.

**A text area cannot colour part of its text, so a coloured copy of the text stands behind it.** The open cell's own text is transparent over the copy. The copy takes the box's font, padding, wrapping and size, and follows its growth and its scroll.

* **The person still types in the text area.** So the caret, the selection, Alt+Enter and the two edit modes work as before. The selection shows through, so the coloured text stays readable under it.
* **While an input method composes, the box shows its own text and the copy hides.** The input method draws its own marks on the text being composed, which a transparent text would hide. The colours come back once the composition ends.

### AutoSum

**Sum (Alt+=) puts a total in the chosen cell** (`autosum.js`). The AutoSum flyouts of the Table menu and the right-click menu also give Average, Count numbers, Max and Min.

* **In one cell, it types `=sum(...)` over the whole column above, and leaves the cell open with the range selected.** Enter takes it, and typing changes the range. Where nothing stands above, it takes the row to the left.
* **The range is the whole column above, not the numbers up to the first gap**, which would leave out the numbers above an empty cell. The names' row is never in the range.
* **With a range chosen, each column of numbers gets its total under them, as one step.** The total goes in the range's last row where that row is empty, or else in the next row in sight under it. A row that holds a value is never written over.

### A document's own functions on the page

What a person's own functions are, and their limits, is "Your own functions" in [`DESIGN-ksmd.md`](DESIGN-ksmd.md). This section gives how the page runs them (`ksmd/port/web/functions.js`, `ksmd/port/web/bridge_own.kspl`).

```mermaid
sequenceDiagram
    participant E as editor (wasm)
    participant P as page script
    participant S as local server
    participant W as worker
    P->>S: is the clause's file allowed, as it stands?
    S-->>P: no
    Note over P: the bar asks, and cells show "blocked"
    P->>S: allow these bytes (the person's press)
    P->>S: build the clause's file
    S-->>P: the module, or the build's message
    P->>W: start the module
    W-->>P: its names, and what each one's doc comments say
    P->>E: the names
    E-->>P: cells show …, calls wait in a queue
    P->>W: each call, one at a time
    W-->>P: its answer
    P->>E: the answers, then show again
```

* **The editor never waits.** A calculation answers from the answers already come; a call with none goes into a queue once and shows `…`. Then the page takes the queue, and shows the document again after each round of answers, at most eight rounds after one showing.
* **One call at a time, each with its own time limit.** So a function that never ends is named by its own cell, and the others still answer.
* **A worker that ran past its time, or stopped, is ended and started afresh.** A module stopped part-way may hold half-changed memory.
* **The worker gets the module and nothing else.** Its one import throws, so a panic reaches the page as `#STOPPED!`; it cannot reach the document, the files or the network.
* **An answer is kept by its call's bytes**, the name and every argument. So the same call is answered at once, and an argument changed asks again. After 4,096 answers, all are forgotten between two rounds.
* **A functions file is fetched as an image is**: the page asks whether it stands, and keeps its bytes. When those bytes change, the page asks the server again whether they are allowed.
* **The page asks the server before every build, and builds nothing while the answer is no.** On a 403 or a 409 the file changed since, and the page asks the person again. The server's rules are "Building a page's own functions" in [`SPEC-server.md`](SPEC-server.md).
* **The person's answers wait their turn.** A press on Allow or Stop allowing waits until the work before it ends, so two steps never change one file at once.
* **The bar asks once per opening.** Not now and Stop allowing keep it shut for that file while the page stays open; the status bar's functions menu still offers Allow.
* **The corner mark comes from the editor**, which reads each formula as the calculator does (`Own_functions.called`). A function's name inside quoted text is no call, so it marks nothing.

## Pictures and other blocks

### Whole blocks, includes and gaps

**Removing a whole block puts the caret on the block that takes its place** (`remove_whole` in `ksmd/edit/editor.kspl`). That is the start of the text after it, else the end of the text before it. A table, chart, image, diagram, include or divider goes this way. A table goes by the table menu or Delete on a whole table. A picture goes by Picture ▸ Remove, and a divider by Backspace or Delete beside it. No text selection reaches inside a picture, so it needs a command of its own. The included file or the image file stays as it is.

**An included file's blocks take no command of their own.** That file is edited in a tab of its own, so the Picture menu acts on the include as a whole. Its tables show their names as text, not as a Rename button.

* **A gap stays while the focus is in a bar, a menu or a dialog**, and while work that ends later shows the document again. The caret comes back there. Without it, the blocks below moved up a line, then down again as the focus came back. A press made then landed a row too high.
* **What is pressed stays under the pointer until the pointer leaves the place, or a key comes** (`held` in `ksmd/port/web/input.js`). A press takes a gap above away, or closes an open cell, so the blocks below move up. The block pressed keeps that room above it. Without it, a hand that slipped by one pixel chose the line below, and the next letter went there.
* **In a table, a pointer that moved by up to 4 pixels is still a press, not a drag** (`leftPress` in `ksmd/port/web/core.js`). A table keeps no such room, because its cells act as the button goes down.

**An image and an include show what their clauses say.** Opened from a file, the page shows an image's path, alternate text and caption, and a marked box naming an include's path. Served by the local server, it shows the image and the included blocks in place ("The file lifecycle" in [`DESIGN-ksmd.md`](DESIGN-ksmd.md)).

**An image goes in three ways: Insert ▸ Image…, a paste, or a drop.** The menu item opens the system's file chooser, so a person who has no image on the clipboard can still add one. Where the file goes, and why nothing is asked, is "Images" in [`DESIGN-ksmd.md`](DESIGN-ksmd.md). **A paste of text takes the clipboard's plain text** ("Writing text" in [`SPEC-editing-page.md`](SPEC-editing-page.md)). Each line starts a block of the caret's kind.

### An image's width, caption and alternate text

**Picture ▸ Width… takes a number, so the keyboard reaches what a drag of the image's corner does** (`images.js`). The width is a share of the text width, and the status line shows it while the corner moves.

* **A caption is what a reference names** (`[#](#caption)`), so an image that a reference needs takes one.
* **An image with no alt text is decoration, and a screen reader passes over it** (`alt=""`). Alt text… says so when it asks. A file's name, read in its place, tells a listener nothing of what the image shows.

### A picture's commands

**An image, a chart, a diagram and an include are pictures, and no button stands on them** (`picture.js`). Their commands stand in the Picture menu and in a right-click menu, as a picture's do in Word. A row of buttons on each picture would push the text down, and crowd a document of many.

* **A menu, a bar or a panel keeps the picture chosen**, so its command acts on it.
* **Tab reaches each picture in turn.** A screen reader then names the picture, and says where its commands are.
* **A command the chosen picture cannot take is greyed, not hidden**, so the menu keeps its shape.
* **Delete and Backspace remove the chosen picture, as in Word.** A shape chosen in it goes first. A key held down removes no picture: it repeats once the shape is gone, and would take the picture too.

### Drawing on an image or a chart

**An image and a chart each take the drawing tools of "Charts, images and drawing" in [`SPEC-editing-page.md`](SPEC-editing-page.md)** (`drawings.js`). The shapes are saved in the picture's clause ("Shapes over an image or a chart" in [`SPEC-file-format.md`](SPEC-file-format.md#shapes-over-an-image-or-a-chart)).

* **A new shape is chosen once it is drawn, and a moved one stays inside the picture.** Delete takes the chosen shape away, and Esc lets it go.
* **A chosen shape takes the keyboard's focus.** Where the focus then goes to the text or to a field, Delete and Backspace act there and leave the shape. Any change to the document lets the chosen shape go, as another shape can then stand in its place.
* **Each change is one step of undo.** The page sends the whole list as `draw` lines, so the file's reader checks every change.

### A chart's panel

**The Table flyout's Insert chart puts a bar chart of the first column of numbers after the table.**

**Picture ▸ Edit chart… opens a chart's panel**: the kind, series in columns or in rows, the labels column, the series drawn and the title (`chart.js`). In rows, the panel lists the rows that the editor takes as series, and asks for the first and last columns drawn. Such a row holds text written in the labels column, not a calculated value. The saved chart finds the row by that text, so the text holds no `,` and no row above it holds the same text. The view sends these rows for each column (`sr` in `ksmd/port/web/view.kspl`), so the panel and the editor apply one rule. Apply sets the chart as one step.

* **An axis mark is written as the Thousands format shows a number**: `12,000,000`, with `,` and `.` as the file has them. The left edge widens to the widest mark, so no mark loses its first digits.
* **The labels under a chart never overlap.** Past about 30 rows only every second, third or later label shows. A label wider than its room, and never wider than 120 pixels, is cut with `…`. Its whole text shows as a tooltip.

### A diagram on the page

**Insert ▸ Diagram puts an empty drawing area at the caret** (`diagram.js`). Its tools, and the keys and presses that use them, are "Diagrams" in [`SPEC-editing-page.md`](SPEC-editing-page.md). The file's form is "Diagrams" in [`SPEC-file-format.md`](SPEC-file-format.md#diagrams).

* **A moved shape stays inside the area, and the area is never resized smaller than what it holds.**
* **The box for a part's words stands outside the document**, as the chart's panel does. Inside it, the document's own keys would type into its text.

## The window, the files and print

### A compact page

**The page is compact, as a spreadsheet or a file manager's compact list is.** So more of a document stands in the window. The sizes are custom properties at the top of `page.css`, each set in that one place.

* **Prose has a line height of 1.4 and half a line between blocks.** The text keeps its size of 16 pixels, so nothing becomes harder to read.
* **A table's cells have a line height of 1.3 and a padding of 2 by 6 pixels.** A row of one line is 26 pixels tall, near a spreadsheet's 20 or 21.
* **Anything a pointer presses is at least 24 pixels tall**, the least size that the web's accessibility guidelines ask for (WCAG 2.2, "Target Size (Minimum)"). This holds for the menus, the quick access bar, the column letters and the contents.
* **View, One line per cell keeps every row one line tall.** A text of several lines shows them on one line, cut at its cell's edge with `…`, and shows whole while the cell is edited. The choice is kept by this browser and leaves the file unchanged, as the page's width does.
* **The page has no setting for a roomier look.** The zoom makes the document larger ("The zoom" below), and the browser's zoom makes everything larger. A second set of sizes would double what the checks must look at.

**The document fills the window's width by default, with a margin of 32 pixels**, so a table has a spreadsheet's room. View, Reading width keeps lines about 50 characters long instead, for long prose. The choice belongs to the browser, not to the document.

### A dark scheme

**The page follows the system's choice of a light or a dark scheme** (`prefers-color-scheme`), with no switch of its own.

* **The page's own colours are tokens, and the dark scheme gives them other values.** The document's colours are the author's, and a print shows them.
* **A cell with a colour or a fill of its own keeps a white ground and dark text in both schemes.** Yellow text on a dark ground, or light text on a yellow fill, would be unreadable.

### A touch screen

**On a touch screen, a long press on a cell opens the table's menu, and a double tap opens the cell** (`touch.js`).

* **A single tap chooses the cell**, through the mouse events the browser makes of a tap.

### The contents

**The panel stands at the window's left, for a long document a person moves about in** ("The window" in [`SPEC-editing-page.md`](SPEC-editing-page.md)).

* **A heading from an included file only scrolls**, and its file's path stands beside it: its text cannot be edited there.
* **A fold lasts while the heading keeps its level and text**, through edits elsewhere. It is not kept in the file, nor in the browser's storage: it is how one reads now.
* **Whether the panel shows is kept in the browser's storage, for each viewer.** Where storage is off, the panel starts hidden.
* **The document keeps at least 400 pixels beside the panel.** Below 48rem the panel lies over the document instead.

### The status bar

**The status bar is one line at the window's foot that says where the person works** (`status.js`). From the left it shows why the chosen cell shows an error, and the note at the cell or caret. Then come a message, the document's own functions the cell calls, a filter's count and the printed page where the caret stands. The figures and the zoom stand at the right.

* **The status bar does not show the chosen cell's address or text.** The formula bar shows them whole, and edits them ("The formula bar" above). The same text in two bars would be one more thing to read, and the status bar could only show it cut.
* **A chosen cell that shows an error shows why**, as `#VALUE!: B7 holds text, which arithmetic cannot use`. The cell's tooltip holds the same words, after any note. A mark alone makes the person guess, or look it up in the reference.
  * **The calculator writes the reason; the page only shows it** (`write_reason` in `ksmd/calc/reason.kspl`, sent with each table as `err`). So `#BLOCKED!` has no words of its own in the page's script: its reason comes the same way.
  * **The bar cuts a long reason with `…`**, and the part's tooltip holds it whole. A reason in two lines would push the bar's other parts out of the window.
  * **An error carried from another cell names that cell**, as `A3 shows #DIV/0!`. Choosing A3 shows its own reason, so the person follows the chain to the cell to fix.
* **Typed text that looks like a number, in a column of numbers, says why it is marked in the same place** ("Number formats" in [`DESIGN-ksmd.md`](DESIGN-ksmd.md)). The editor finds the cells, and sends them with each table as `nt`.
  * **The mark is an orange corner at the cell's lower left.** A note's red corner stands at the top right. An own function's blue corner stands at the top left of a formula. So a cell can show a note and this mark together.
  * **The reason says that a sum leaves the text out, and how to make it a number.** The person types it plain, as `1000` or `0.12`. A number format then shows the `,`, the currency or the `%`.
  * **No command turns the text into a number.** Retyping it is already one step of undo. A command would have to guess what `12%` or `1,000` means, which is the guess the rule avoids.
* **A filter's count shows while a cell of a filtered table is chosen**, as `5 of 120 rows shown`. A table no filter narrows shows none.
* **The bar keeps one line.** A narrow window drops the zoom and the page first. A phone's width then drops the filter's count and the error's reason. The message and the figures stay.
* **Only the parts a person presses are buttons**: the figures, and the zoom's −, level and +. Tab from the text reaches them. The other parts are text that a screen reader reads, and only the message is announced as it changes.

#### The figures

**With two or more cells chosen, the bar shows the figures the person picked for them** (`figures.js`). How a person picks them is "The status bar" in [`SPEC-editing-page.md`](SPEC-editing-page.md). Average, Count and Sum show until a person picks others, as in Excel. No document carries the choice.

* **Count takes every cell that holds a value, and the others take the numbers alone.** A figure of numbers is left out where the cells hold none. A date is not a number here, so a sum never adds days. Rows a filter hides are left out.
* **Each number is written as a cell writes a number without a format**, by the engine. The page has no rule of its own for a number's digits, so a cell, `text(A1, "")` and the bar never round one value differently.
* **Otherwise the figures are the lines and characters of the selection, or of the whole document.** A word count is absent: Japanese writes no spaces between words, so it would count a sentence as one word.
* **A line is a line as written** ("The status bar" in [`SPEC-editing-page.md`](SPEC-editing-page.md)), so the count does not change with the window's width or the zoom. A table's captions are not counted either.
* **A character is one that a person sees, and spaces are left out.** A kanji written with a variation selector, as some names are, is one character, though it takes two code points. A space, full-width or not, is not counted.
* **The lines and characters are counted once the person pauses, as the page is.** Each count reads every block, and in a document of 12,000 blocks that took a tenth of a second per key. The figures for chosen cells show on the next frame.

#### The page

**The bar names the printed page the caret or the chosen cell stands on**, such as `Page 3 of 12`. So a person in a long A3 specification knows where they are on paper, and the contents say where they are in the outline.

* **A browser tells a script nothing of its print's pages, so the page lays the document out a second time** (`pages.js`). A hidden frame holds a copy of the document, with the print's rules in force. Its width is the room inside the paper's margins, and its columns are one page high. The browser breaks lines, rows and blocks between those columns as it breaks them between printed pages.
* **The copy follows the print's own rules, read from the page's styles**, so nothing is written twice. A print rule is taken out of its `@media print`, and a screen rule is left out. A divider's page break becomes a column break.
* **A table's heading row repeats at the top of each page it goes on to**, as the print repeats it. A column of the frame does not repeat it. So the copy keeps as much room free at the top of each column that the table reaches.
* **The paper is the one that `:::document` names, and A4 where it names none.** The margin is the one `@page` sets in `print.css`, which a table's print scale reads too. The browsers' own margins differ, so the page sets its own.
* **The tooltip says that the print dialog's own paper, margins or scale can change the count.** With the dialog's defaults, the count matches the pages of the browser's print to PDF, and the browser checks compare the two.
* **The copy is made again once the person pauses**, and a document that takes long to lay out waits longer. A caret that only moved changes nothing the print shows, so nothing is laid out for it.
* **A document of more than 15,000 elements counts no pages, and the bar shows no page.** The layout's time grows faster than the document. Past this size it would hold the page up for a second or more after each pause.

#### The zoom

**View ▸ Zoom in, Zoom out and Zoom 100%, and the bar's −, level and +, scale the document alone** (`zoom.js`). The level's menu holds the steps 50, 75, 90, 100, 110, 125, 150, 175 and 200%.

* **The menus, the bars and the panels keep their size**, so a larger document leaves the tools where the hand knows them. The browser's own zoom still scales everything.
* **The keys are `Ctrl`+`Alt`+`=` and `Ctrl`+`Alt`+`-`, as in Excel.** The browser keeps `Ctrl` with `+`, `-`, `0` or the wheel for its own zoom. A page that took them would leave a person who magnifies everything without their key. Zoom 100% has no key, since `Ctrl`+`Alt`+`0` makes a paragraph.
* **The zoom is CSS `zoom` on the document, on the screen alone.** The file is unchanged, and the print keeps the document's own sizes. The block at the window's top stays in place as the level changes.

### The page and its files

Served by the local server, the page opens and saves files itself ("The file lifecycle" in [`DESIGN-ksmd.md`](DESIGN-ksmd.md)). This section gives the page's own choices.

* **One tab holds the server open for all the page's tabs on it.** A browser opens six connections to one server, so a hold in each of six tabs would leave no connection for a save. The tabs share one lock (`navigator.locks`).
* **Text typed in a cell still open is unsaved at once, and its draft holds it** beside the document's source. Taking the cell to hold a draft would close it under the person's typing.
* **A draft brought back first holds aside the edits made since the document opened**, as a draft of their own. So neither version is lost.
* **A draft is offered only once the tab that wrote it is gone** (`keep.js`). Each tab holds a Web Lock named by its opening, and the browser lets it go when the tab closes or crashes. A second tab then cannot discard a draft the first still writes, while the first still says it holds one. A browser without Web Locks offers every draft.
* **The open document's path, its file's digest and its saved text are one record in `ksmd/port/web/file.js`, changed in one place.** The editor, the menu bar, the window's title and the address follow from it, so the address cannot name a document that did not open.
* **A change time in the same second as the ask cannot rule out a later write**, since the server gives whole seconds. Until an ask comes in a later second, and once after its own save, the page compares the file's bytes too.
* **Whether a draft is held is the answer of the last write, not whether the browser has storage.** A browser whose storage is full opens its store, but every write fails.
* **Where no draft could be held, leaving a document with unsaved edits asks first**: save, discard, or cancel. A change on disk then offers to load the file's version only as a discard.
* **Leaving the page asks first while no draft holds the latest edits**: in the second after typing, and where no draft can be held. A draft written as the page goes may not land before the page closes.
* **Text typed in a cell that the editor refuses stays in its cell, and the draft holds it.** A save writes nothing, another document does not open, and a menu command does nothing until the text is put right or Esc drops it. A press in the menu bar or in a dialog leaves the cell open.
* **Save As into another folder writes each include's, image's and functions file's path again, so it names the same file from there** (`ksmd/port/web/save_as.kspl`). The file is written from a copy with the new paths. The page's document takes them, as one step of undo, only after the write succeeds. So a save that fails changes nothing, and text typed during the write stays.
* **Before the page lays another file in, a draft holds what the page shows.** Text typed while the draft is written makes the page write the draft again, so no key is lost.
* **Pasted text larger than a document can hold is refused before it reaches the editor's fixed memory.**

### Copying the document as Markdown

**File ▸ Copy as Markdown lets a document go on in another program with its structure.** A plain copy loses headings, lists and links, and a PDF keeps the look but cannot be edited. Markdown is what chats, code hosts and most editors take, and some of them export it to Word. What each part becomes is "Copying as Markdown" in [`SPEC-file-format.md`](SPEC-file-format.md#copying-as-markdown).

* **The editor writes the Markdown, not the page's script** (`ksmd/syntax/markdown.kspl`). It is a function from the model and its calculated values to text, so the specification's rows check it. A command outside the page can write the same text.
* **A cell gives the text the page shows of it**, through the function the page shows it with (`write_shown` in `ksmd/calc/value.kspl`). A formula means nothing outside ksmd, and its value is what the reader saw.
* **A line break in a cell becomes `<br>`.** A row of a pipe table stands on one line, and a break there would end the table. A backslash break does not work inside a cell, and GitHub and most editors show `<br>` as a break.
* **Every row is written, as Export as CSV writes it.** Markdown cannot hide a row, and a total under a filtered table would otherwise not add up.
* **A chart, a diagram and an include leave a line that says they are not copied.** A part dropped without a word leaves the reader unable to tell that anything is missing.
* **An image keeps its path, not its bytes.** A picture as a data URL makes the paste large, and many editors refuse one. Beside the document's folder, the path still finds the file.
* **Only what Markdown would read as markup is escaped.** A backslash before every punctuation mark is safe, but the text then reads badly where Markdown is shown as it stands.
* **The clipboard holds `text/plain` alone.** A program that reads Markdown takes it from plain text, and an HTML copy beside it would make a rich editor take the HTML instead.

### Page setup, numbers and references

**File ▸ Page setup… opens a panel for the document's settings.** It holds the paper, the orientation, the header and the footer. It also holds where heading numbers start, and the words before table and image numbers. Apply sets them as one step (`settings.js`).

* **The settings stand at the document's top as a dashed bar** that says what they set, with Edit and Remove. Paper never shows the bar.
* **Nothing can be put above the bar.** The reader refuses a file with a block before the settings. So Apply leaves the caret after the bar, and a place above it counts as the place below. A step that would still put a block above it is refused.
* **A heading's or a caption's number is drawn by CSS from an attribute, never written into the text.** The editor counts the text of each block, so a number inside it would move every caret after it. The contents list shows the numbers too.

### Print and PDF

**Print and PDF are one output, made by the same rules** ("Print and PDF" in [`SPEC-editing-page.md`](SPEC-editing-page.md)).

* **The output shows the document, and nothing only editing uses.** The menus, the bars, the status bar and the contents go. So do the column letters, row numbers, table names, filter marks and block buttons. An include's frame, a chosen picture's frame, the marks of notes and choices, and the chosen cells go too.
* **The page always prints light, and the author's fills and colours print as the page shows them.** The browser would otherwise leave background colours out.
* **A table keeps its columns' widths on paper.** A table wider than the paper prints smaller, so all its columns fit, and no text wraps to fit the paper. The paper is the one File, Page setup… names, else A4.
* **The status bar says when a table will print smaller**: "this table prints at 72%" follows the page while the person works in it. Before a print, the status bar names each such table. A shrunk table is harder to read, so the person learns of it before the paper does. A note that stood beside the table's name all the time would be in the way of a person who knows.

**Each page has a header and a footer of the page's own**, drawn with the margin boxes of CSS (`@page` in `print.css`).

* **The header holds the time of the print at the left and the document's name in the middle of the page.** The footer holds "page / pages" at the right.
* **The document's settings can put their own text in the header's middle and at the footer's left.** They also set the paper and its orientation ("The document's own settings" in [`SPEC-file-format.md`](SPEC-file-format.md#the-documents-own-settings)).
* **A document with no file yet is named "Untitled", as Excel names a new workbook Book1.** The menu bar, the window's title ("Untitled - ksmd") and the printed header show it, so each still says which document is open. Saving asks for a path as before.
* **A browser that draws margin boxes then draws no line of its own at that edge**, so the person changes no setting. Chrome 153 does so, as the checks here found.

**A table, chart, diagram, image or include can be left out of the output: `invisible="printing"` in its clause.** A table that only feeds a chart is the usual case. It still calculates, and the chart still draws from it.

* **The attribute names the exception, so a new block is in the output until its author says otherwise.**

## What the editing page does not do yet

* It does not convert a rich paste; it takes the plain text and says so.
* A paste of copied cells brings their values, formulas and number formats, not their looks, notes or links. The cells pasted on keep their own.
* The Paste options hold four kinds of paste. A paste of looks alone, a paste that turns rows into columns, and a paste that adds to the cells are absent.
* Find has no whole-word search and no regular expressions. It does not search table names.
* A browser without the highlight API (`CSS.highlights`) marks no match in text. The current match still scrolls into sight, and the count still shows.
* It never trims the undo history. A long session can use up the editor's memory, and the page then asks the person to save and open the document again.
* Choosing a diagram's shape, drawing one and joining two take the pointer. The arrow keys only move a shape already chosen.
* Drawing on an image or a chart, choosing a shape there and moving it take the pointer. On a chosen shape, the keys only do Delete, which takes it away, and Esc, which lets it go.
  * Why: a shape stands at points of the picture's own pixels. Keys would need a mark that moves over the picture to set each corner, and the page has none yet.
* The browser checks run in headless Chromium alone. Firefox, Safari, a real input method on a real keyboard and screen readers are not checked. What a screen reader is given is checked by the page's names, roles and states, and by axe-core in the states the checks open.
* A person switching tabs in a desktop browser is not checked: the checks send the focus event themselves, and hide the page by script.
