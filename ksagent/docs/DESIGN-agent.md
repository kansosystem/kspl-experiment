# The design of ksagent

This document gives the reasons behind ksagent's shape: how a question is answered, and what keeps an answer honest. It is for whoever changes ksagent. How to run it is in [`ksagent/README.md`](../README.md), and what each command, option and file does is [`ksagent/docs/SPEC-commands.md`](SPEC-commands.md).

Words used here:

| Word | What it means |
| :-- | :-- |
| *root* | The one folder whose files ksagent reads |
| *source* | A place an answer cites: a file under the root, a first and a last line, and a quote |
| *conversation* | Three files that share a name under the root: the ask, chat and live files |
| *ask file* (`team.ask.jsonl`) | The questions the chat page asks |
| *chat file* (`team.chat.jsonl`) | Each question ksagent took, and the answer it got |
| *live file* (`team.live.json`) | The answer being written |
| *pending* question | One in an ask file with no stop and no answer yet |
| *text view* | The lines of text a Word or Excel file is read as |

## One question, one loop

**The model finds the files itself, through four tools, and ends by calling `answer`.** ksagent sends the question with a system prompt and the tools' descriptions (`agent.run`). The model asks for tool calls; ksagent runs each one and sends back what it gave.

| Tool | What it gives back |
| :-- | :-- |
| `list(path)` | The entries of one folder under the root |
| `search(text, path)` | The lines that hold every word of the text, or else those that hold the most of them, as `path:line: text`, at most 50 |
| `read(path, from_line, to_line)` | Numbered lines of one text file, at most 400 lines or 32 KiB |
| `answer(text, sources)` | The final answer, and the sources it comes from |

**The system prompt is the main control over a small model**, so it states each rule once, in a short numbered sentence. It tells the model to answer only from the tools' results, in the question's language. When the files do not hold the answer, the model calls `answer` with the text `NOT_FOUND` and no sources. **That text is a marker, not a sentence**: a small model copies one word reliably. ksagent then writes the not-found sentence itself, in the question's language.

**Plain text with no `answer` call is asked once to become one** (`REMIND_ANSWER`), and so is a reply that ends with its thinking. A small model often ends that way, with even its sources written as text, which no check can read. One reminder turns most of these into a checked answer, and a second would only cost time. **If the model answers in plain text again, that text counts as an answer with no sources.** It is marked unverified, since it can still help the person. **An `answer` call with no text is refused as the call's result**, so that no empty answer stands as a checked one.

**An end with no source, before any reading tool, is sent back once to look** (`REMIND_LOOK`). A small model often skips the files: it greets back, or copies the not-found answer of an earlier turn. An `answer` call with no sources is then refused as the call's result, and plain text gets this reminder in place of `REMIND_ANSWER`. **An answer with sources is checked at once**, since its quotes are checked against the files anyway. A second end without looking stands, so the loop never circles.

## Search instead of a vector index

**Each tool reads the files as they stand when the question is asked.** The common alternative builds an index ahead of time, through a second model that turns passages into vectors. ksagent does not, for three reasons:

* **The answer is always current.** An index is as old as its last rebuild, and a changed regulation would be answered from the old text.
* **No copy of confidential text exists.** An index is a second store of the documents, which needs its own access rules and its own deletion.
* **Nothing else runs.** There is no second model and no index to rebuild.

**The price is that the model must guess the words the files use**, so a synonym needs another search. A large folder also makes each search slower, since it walks every file.

**A search skips hidden folders, and every folder named `out`** (`files.skip_dir`). A checkout keeps build output in `out`, often in each package, and its generated text would bury the real lines. A regulations folder seldom names a folder so. A search given a path inside one still reads it.

**A search matches words, not the whole phrase** (`files.tool_search`):

* **A line matches when it holds every word, in any order**, ASCII case ignored. A model writes its own phrase, which a document almost never holds word for word.
* **Where no line holds every word, the lines that hold the most of them come back, under a line that says so.** An empty answer would tell the model nothing about which word to change.
* **A word is found inside a longer one**, so `quote` finds `quoted`. The other way round does not work, so the model is told to give each word in its shortest form.
* **An Excel line is matched by its cells**, not by its head (`excel.cells_of`). Every line of a sheet names the sheet, so a word of the name would match each one. A sheet named `休暇一覧` would fill the list before the lines that hold `休暇`.
* **Japanese has no spaces, so a Japanese text is one word**, matched as it is written. Words are split at the ideographic space too, the one a Japanese keyboard types.

## The citation check

**A small model invents, and an invented rule reads like a real one.** So each source is checked by machine against the file (`answer.check_source`):

* **The quote must stand within the lines the source names.** Both are compared with every space, tab and line break left out, the full-width and the no-break space too. A Japanese file often breaks a sentence across lines with no space, and the model copies it with none. A file can also hold a full-width space where the model writes an ASCII one. Every other difference fails: a letter's case, a changed word, a full-width digit, a curly apostrophe for a straight one, or `…` for left-out words.
* **An Excel line is compared by its cells**, not by its head (`excel.cells_of`). Every line of a sheet starts with its name. So a quote of `Payroll2024` alone, or of a head such as `Payroll2024!12:`, stood in each line. A head the model copied into its quote is taken out of the quote too, so a quote of a whole line still passes.
* **A source that fails is removed**, and one line says how many were removed. In `ask`, each removed source is named with the reason, so whoever tries a model sees what it got wrong.
* **The range may span at most 50 lines.** Any quote stands somewhere in a long range, so a wider one points at no evidence. Without this cap, `eval` would pass an answer that cites a whole file.
* **A quote must hold at least 8 characters.** One word, or one Japanese character, stands in almost any range. Characters are counted, not bytes, so a Japanese quote needs as many as an English one. Spaces and an Excel line's head are not counted, since the comparison leaves them out.
* **An answer with no checked source is marked unverified** in one line, the not-found answer aside.

Caution: **The check shows that the words stand at those lines, not that they back the answer.** A model can quote a real line and still draw the wrong conclusion. So the answer shows the quote beside it, for the person to read, and the check is not presented as more.

**A conversation's files are never a source.** The answers in them are the model's own words, so citing one would check a claim against itself. The questions are no evidence either. The tools leave all three files out of every listing and search, and refuse to read one. A name counts whatever its ASCII case, since Windows and macOS open `team.CHAT.jsonl` as `team.chat.jsonl`. A short name such as `TEAM~1.JSO` is refused before it is opened (below). The earlier turns the model needs reach it as the conversation so far ("The caps" below), not through a tool.

**During `eval`, the questions file and the `--out` file are left out in the same way.** Either may stand in the folder: the command in [`ksagent/README.md`](../README.md) puts both there. The questions are no evidence, and a table of an earlier run holds the model's own answers. A path names one of them when it reaches the same file step by step, ASCII case ignored, so `./eval.ksmd` counts too. Only ASCII case is ignored. Windows and macOS also open `Ä.md` as `ä.md`, so that spelling of a left-out file with a non-ASCII name is not caught.

## The guards on paths

**Every path the model gives passes one check before anything opens it** (`files.resolve`). A refusal goes back to the model as the tool's result, so the loop goes on.

* **The path must stay under the root, in a form every OS reads alike.** `fs.join_under` refuses an absolute path, a `..` step and a link anywhere on the path. It also refuses every form Windows reads as another name, such as a `\`, a name shaped like a short name (`PROGRA~1`) or a wildcard. The refusal names its reason, so the model can give the path again. kssrv's static serving uses the same check. The forms are "A path from outside goes through one door" in `std/docs/DESIGN-system.md`.
* **A name that starts with a dot is hidden.** A root that is a checkout holds `.git/` and `.env`. `fs.join_under` checks each segment, by its long name too, because Windows opens `.git` by its short name `GIT~1`.
* **Only text is read.** A file with a NUL byte, or one that is not valid UTF-8, is skipped by a search and refused by a read. A Word or Excel file is read as its text view ("Word and Excel files" below).
* **The answer names each document that could not be read, and why** (`files.Unread`). An old Shift_JIS text, a `.doc` or a PDF can hold the answer, and "not found" alone would hide that. So can a file whose name no tool takes, such as `What is leave?.md`. A binary file, such as a picture, is skipped without a line, since a folder can hold many.

## Word and Excel files

**A Word or Excel file becomes one text view, made in one place** (`files.read_text`). Search, read and the citation check then work on its lines unchanged, and a line number means one line everywhere.

* **The view is made each time a tool reads the file.** Nothing is stored beside the file, and no cache keeps views, so the view is as current as the file. A stored view would be a second copy of confidential text, as an index would ("Search instead of a vector index" above).
* **The old `.doc` and `.xls` formats are refused**, with a line saying to save the file as `.docx` or `.xlsx`. They are a different container, the compound file, which would double the code for formats Office has long stopped saving by default.

### A view shows what the person reading the file sees

**A citation is checked against the view, so the view must hold the text a person reads in Word or Excel.** Text the person does not see would let a model cite it. Text the person sees but the view lacks could not be cited.

| In Word | In the view | Why |
| :-- | :-- | :-- |
| A paragraph | One line | A paragraph is the unit a regulation's sentence stands in |
| A heading | One `#` per level, before its text | The model sees where a chapter begins. A heading is known by its outline level, or by its style's name, `heading N`, which a Japanese Word does not translate |
| A list number (`第3条`, `（２）`, `①`) | Written out before the text | A regulation numbers its articles this way, and a person asks for `第3条`. Two parts of one list continue each other's counters, as Word shows them |
| A table row | One line, its cells joined by ` \| ` | A cell is read beside its neighbours. A cell merged down from the row above repeats its text, so each row reads whole |
| A text box | Its paragraphs after the paragraph it stands in | Word's second copy for older readers (`mc:Fallback`) is left out, or the text would stand twice |
| A tracked change | The text as changed: insertions kept, deletions left out | The person reads the changed text. A quote of deleted text then fails the check |
| A footnote or endnote | `[^1]` where it is referred to, and `[^1]: …` at the end | The note stays one line, and its mark ties it to its place |
| Hidden text, comments, field codes | Left out | The reader of the document does not see them. A field's result, such as a date, is kept. Text is hidden by its run, or by a character or paragraph style |
| Furigana (`rt`) | Left out | The reading stands over its base text, as in Excel below |
| A symbol from a symbol font (`w:sym`) | The character it draws: `☑`, `✓`, `±` | A form's check box is a Wingdings symbol. Each box becomes ☐, ☑ or ☒, so a search finds one sign for each. A symbol with no such character is left out |
| Headers and footers | Left out | They repeat on every page, and hold page numbers and the company's name |

| In Excel | In the view | Why |
| :-- | :-- | :-- |
| A row | One line, `規程一覧!12: 有給休暇 \| 20日` | The sheet and the row tell the person where to look. So an Excel source is shown by the sheet and rows its lines name (`answer.Sheet_rows`). Its line numbers count the view's lines, which Excel does not show: after an empty row, line 8 is row 9 |
| A column | The same place on every line of the sheet | An empty cell keeps its place, from the sheet's first used column. So a model can match a value to the heading row |
| A number | Its stored value, to 15 significant digits | Excel keeps 15. The digits are worked on as text, so `0.25` shown as `25%` is never `25.000000000000004` |
| A date or a time | `yyyy-mm-dd`, `hh:mm`, or both | A date is stored as a count of days. One spelling, whatever the cell's format, is what a search can find |
| A percentage | A hundred times the value, and `%` | `25%` is what the person sees, not `0.25` |
| A formula | The value Excel last computed | The person sees the value. A file no program has computed (one a library wrote) holds no value, so its formula is shown, as `=SUM(D2:D5)` |
| A merged cell | Its text in every row of the merge | A category merged down a column then stands on each of its rows. A merge within one row shows its text once |
| A hidden sheet | Left out | The person who opens the file does not see it, and it often holds old or working data |
| A hidden row or column | Kept | A filter hides rows the same way, and a view cannot tell the two apart |
| A character Excel escapes (`_x000D_`) | The character: a line break or a tab becomes a space | Excel writes a character XML cannot hold this way, often in text pasted from another program. The person sees the character |
| Furigana (`rPh`) | Left out | It is no part of the cell's text: `社内規程` would become `社内規程シャナイキテイ` |
| An empty row | No line | It holds nothing to find. The next line names its own row, so no place is lost |

### Files from anyone

**A Word or Excel file can come from anyone.** So every malformed one is refused with a reason, and none can make ksagent take unbounded memory or time.

* **A zip bomb is refused before anything unpacks.** kszip checks each part's declared size against the caps first ("The caps" below), and a part that declares far more than it packs. zlib then writes at most that size, so a part that lies about its size fails.
* **The XML reader, ksxml, reads no DTD and expands no entity** but XML's five predefined ones and numeric references. A part that declares a DTD is refused, so no entity can grow a part, or reach a file outside it.
* **Every damaged part is refused, never read wrong.** A part's checksum is checked after it unpacks. A part must be well-formed UTF-8 XML, and each prefix it uses must be declared.
* **Each item is charged to one work budget before it is made** (`text_view.Work`). The items are paragraphs, table rows and cells, sheets, a sheet's rows and cells, lists, and the bytes of labels. A file that asks for more is refused. So the memory and time of one file stay bounded by its caps, not by what its markup asks for.
* **Each string a reader builds is charged its bytes before it is built** (`View.charge_text`): a paragraph's or cell's text, a row's line, a shared string. A table copies a cell's text into each row merged down, and into each table around it. So a few bytes can ask for many copies. A string longer than the view's room is refused at once, since it could never be shown.

**ksagent finds the parts through ksoffice** ([`lib/ksoffice/README.md`](../../lib/ksoffice/README.md)), which names the main part and each part's relationships. Below it, kszip unpacks each part with zlib and checks every size, offset and cap. So ksagent links zlib, as it links OpenSSL.

* **ksoffice gives an error, not a sentence**, since another program words its own. `ksagent/office/parts.kspl` turns each into the sentence the person reads. It also sets the total a file's parts may unpack to.
* **The work budget stays in ksagent** (`text_view.Work`). It bounds the lines ksagent builds from a file, which ksoffice does not make.

**ksagent reads each part through ksxml** ([`lib/ksxml/README.md`](../../lib/ksxml/README.md)). ksxml checks well-formedness and every cap but the depth, which ksagent sets to 256. `ksagent/office/xml.kspl` adds only the shape ksagent's readers use. Each refusal becomes a sentence the person reads.

## Files are the only channel

**A page in the browser and ksagent share nothing but files.** An arrow shows where what is written or read goes.

```mermaid
flowchart LR
    Page["chat page"] <-->|HTTP| Server["the local server<br/>(ksagent_server)"]
    Server -->|writes a question| Ask["team.ask.jsonl"]
    Ask -->|every 2 seconds| Watch["ksagent watch"]
    Watch -->|the question and its answer| Chat["team.chat.jsonl"]
    Watch -->|the answer as it grows| Live["team.live.json"]
    Chat -->|every second| Server
    Live -->|every second| Server
    Watch <-->|HTTP| Model["model server"]
    Files["the person's files"] -->|only read| Watch
```

**The local server's rules stay as they are** ([`docs/SPEC-local-server.md`](../../docs/SPEC-local-server.md)). kssrv holds no model, and ksagent's server adds no endpoint to it. The one endpoint that starts a program is ksmd's build, on a file the person allowed. An endpoint that reached a model would let any page with the token ask for work beyond files. Every guard of that protocol would then have to hold for that work too.

**The price is a wait.** ksagent looks at the folder every 2 seconds, and the page looks at its files every second. A look reads an ask file again only when its size or change time moved, or its chat file's did. An ask file and a chat file only grow, so each new record changes the size. The stamps are taken before the files are read, so a question added meanwhile is seen at the next look.

## The chat files

**A conversation is stored as JSON Lines: one JSON record a line, holding the model's text as the Markdown it wrote.** Programs exchange a conversation this way, and only the screen reads the Markdown. So nothing is escaped on the way in or out:

* **The model's answer is kept as it wrote it.** A list stays a list and `**10 days**` stays bold on the page, where an escaped copy would show the marks.
* **The question reaches the model as the person typed it**, and so do the earlier turns. A `*` the person typed is a `*`, not an escape.

**The chat files are not ksmd documents**, and ksmd's reader does not read them. A Markdown document needs every mark in the model's text escaped. Otherwise the text becomes structure: a `## Question` line in an answer would ask a new question. A string inside JSON has no marks to escape.

### One writer per file

**Each file has one writer, so no save can be lost between a read and a write.** Two writers of one file race: the second write can replace the first, which is then lost.

| File | Writer | What it holds |
| :-- | :-- | :-- |
| `team.ask.jsonl` | The page | `{"type":"question","id":…,"text":…}` for each question, and `{"type":"stop","id":…}` to stop one |
| `team.chat.jsonl` | ksagent | `{"type":"question",…,"lang":…}` for each question it took, then `{"type":"answer","id":…,"state":…}` with the text, the checked sources, the sources removed and the lines it adds. An Excel source also holds `sheet`, `from_row`, `to_sheet` and `to_row` |
| `team.live.json` | ksagent | One record, replaced as a whole: the question's id, what the model is doing, and the unchecked text so far. Where ksagent answers none of the conversation's questions, the id is empty, the phase `refused`, and `why` says why |

* **The page gives each question its id**, and the answer names the same id. Ids match a question to its answer whatever their order. An id holds 1 to 64 ASCII letters, digits, `-` and `_`, since it names a question in three files and on the console.
* **ksagent replaces the chat file as a whole** (`fs.replace_file`), so a power cut leaves the old file or the new one. An append in place can leave half a line, and the next append lands on it.
* **ksagent reads the chat file again just before it writes**, so a line a person changed by hand meanwhile is checked, never buried.
* **An ask file or a chat file that is a link gets no answer.** Followed, a chat file's link would have the file it names read, and its text written into the folder with the answer.
* **One `watch` runs per folder.** It holds a lock (`.ksagent.lock` in the root), and a second `watch` refuses to start. Two would answer one question and both write its chat file.

### Asking, stopping and a refused save

**A question is pending while the ask file holds it, with no stop record and no answer in the chat file.** `watch` answers the pending questions of one ask file in the order they were asked.

**The page stops an answer by appending a stop record.** While an answer grows, `watch` reads the ask file every 2 seconds (`Progress.go_on`). A stop record, or a question gone from the ask file, stops it. The model's time then goes to the next question.

**A stopped answer is recorded as `stopped`**, with ksagent's line saying why. The text shown before the stop goes into its own member, `partial`, never into `text`, so no reader can take it for an answer. A question stopped before ksagent took it gets no record: no work was done for it.

**The page writes the ask file through the local server's conditional write.** It reads the file, adds its line, and names the digest of what it read. Where another tab wrote meanwhile, the server refuses with 409. The page then reads the file again and adds its line again, up to five times, and else says so.

### A line that cannot be read

**A broken line is refused with its number and the reason, never passed over in silence.**

* **In an ask file, a broken line is refused alone.** Its question gets no answer, and the console names the line. The page writes only lines it can read, so a broken line comes from a hand edit.
* **A chat file with a broken line gets no further answer** until the line is repaired. A turn written after it would hide it, and reading up to it would drop the turns after it without a word.

## The chat page

**The chat page is the one place a person asks** ([`ksagent/page/chat.html`](../page/chat.html)). It lists the conversations at the top of the root, starts a new one, asks, stops, and shows each answer as it grows. **The page is served as one file**, since the local server serves one file for the page and nothing else without the token. That holds for the built page, not its source. The build puts the Markdown reader ([`ksagent/page/markdown.js`](../page/markdown.js)) inside it, and kssrv's client for the local server (`kssrv/page/client.js`), the same client ksmd's page holds. The reader stands in its own file, so it can be read and changed apart from the page's own script.

### Showing the model's Markdown

**The page reads the model's Markdown leniently: it never refuses, and shows a half-written answer too.** Headings, lists, emphasis, code, quotes, tables and links are shown as such; anything else stays text. Plain text with its line breaks kept would leave `**10 days**` with its marks, the complaint this page answers.

* **No HTML ever becomes markup.** The reader builds a tree of allowed elements, and text enters the page only as text nodes. So there is no sanitizer to get past, and a `<script>` in an answer shows as text.
* **Only the page's own scripts run, even where markup got in.** The build writes the hash of each of its scripts into its content security policy (`__SCRIPT_HASHES__`, filled by `kssrv/page/bundle.kspl`), with no `'unsafe-inline'` for scripts. So an `onerror=`, a `<script>` or a `javascript:` link that reached the page runs nothing. `test-ksagent-chat` puts such markup into the page and checks that the policy refuses it. It also checks that the built page's policy lists exactly the hash of each of its scripts.
* **A link goes only to http, https or mailto.** Any other link shows as its text alone.
* **No image is ever loaded.** An image shows as a link to its address, and the page's content security policy refuses images too. An image would be fetched with no click, so an address holding text the model was led to write would carry it away.
* **A half-written answer reads too.** An unclosed code fence runs to the end. A table shows once its delimiter row arrives. An unclosed `**` stays as text until it closes, so `2 * 3` never turns bold for a moment.
* **A hostile or runaway answer reads in time in step with its length.** Each mark's closings, and each bracket's match, are found in one pass, never by a scan from each opening.
* **Quotes, lists and emphasis nest at most 8 deep**, and deeper text reads as text. Thousands of `>` would otherwise nest the reader as deep, and overflow the browser's stack.
* **A table has at most 64 columns** (`MAX_COLUMNS` in `ksagent/page/markdown.js`), and a wider header reads as text. Each row is filled out to the header's width. So a header of N `|` over N short rows would make N² cells, and run the tab out of memory.

### What a turn shows

**An answer whose sources were not checked never looks checked.**

| State | What the page shows |
| :-- | :-- |
| Waiting | The question, "Waiting for ksagent", and a Stop button. After 15 seconds, a line asks the person to check that `ksagent watch` runs. It does not show while ksagent writes an earlier answer of this conversation |
| Being written | The growing text, set apart by a dashed border, under a line saying its sources are not checked yet. What the model is doing, and a Stop button. Once the live file has not changed for 15 seconds, a line asks the person to check that `ksagent watch` runs |
| `checked` | The answer, its checked sources with their quotes, and the lines ksagent adds |
| `unverified`, `not_found` | The answer or the not-found line, under its state, and ksagent's lines |
| `stopped`, `failed` | The state, ksagent's line saying why, any partial text marked as not whole and not checked, and "Ask again" |
| Not recorded | ksagent could not record the answer, and its live file says `stopped`. The page shows it as stopped, with why, the text marked as not checked, and "Ask again" |

* **A screen reader reads an answer once it is whole.** The turns stand in a log, which reads out what is added to it. So the box of an answer still open is marked busy (`aria-busy`), and its growing text is not read out again each second.
* **Each control has a name a screen reader says, and keys alone reach each one.** The conversations are a list in a navigation region, and a notice is read out at once. Each turn is an article named by its question, so a screen reader goes from turn to turn. The box to ask in has a name of its own, since its placeholder goes once text is typed. Tab goes from the box to Ask. `make test-ksagent-chat` reads each name and region from the browser's accessibility tree. It also runs axe-core, an automated accessibility checker, on the page empty and with a checked answer; any violation fails it.
* **The page's colours are roles in [`ksagent/page/chat.css`](../page/chat.css)**, as ksmd's page has them. So `make test-conventions` measures each pair that meets on the page, in the light and the dark scheme, against 4.5:1. The build puts the style inside the page. A colour written in a page's `.html` is refused, since the check reads only CSS files.
* **A page shows only the turns its conversation's files hold.** A read that comes back after the person opened another conversation is dropped. A turn whose question goes from the files goes from the page.
* **A request to the local server gives up after 15 seconds, and the page says so.** The next look that gets through removes the notice. A look reads the list of conversations too, until it comes. So a page that cannot read the list at its start still opens a conversation. A slow model never makes a request slow, since the answer reaches the page through files. Only the request that holds the server open has no limit.
* **A question whose save fails goes back into the text box once the box is empty.** Put there at once, it would join the words typed meanwhile, and the two would go out as one question. Until then, the notice names it. The question keeps its id: asked again, it stands in the file once, even where the first save reached the file late. It goes back in its own conversation alone. Where the person opened another one meanwhile, the notice names the question and its conversation. The list holds that conversation, though it may have no file yet.

### Opening the page

**`ksagent watch` starts no server and opens no browser.** The chat page's server is a program of its own (`ksagent/server.kspl`). It and `watch` do not know each other, so only a program outside both starts them together. The repository's `make chat` runs that program, which starts the model server too; [`TUTORIAL-ask-about-your-files.md`](TUTORIAL-ask-about-your-files.md) says how to run it.

**Starting the model server belongs to that program, not to ksagent.** ksagent asks one protocol of any server, on this machine or another, so it stays free of which server runs and how. The program chooses and starts a server only on this machine, and only while the person's command runs.

## The caps

**Every loop ends.** A cap that is reached ends the question with a line that names the cap.

| Cap | Value | Why |
| :-- | :-- | :-- |
| Requests to the model per question | 12 | A small model that has not found the answer in a dozen calls rarely finds it later. Each round can take a minute |
| Bytes of one request | 64 KiB | The whole conversation goes out on every round. This bounds what the model must read. It fits the context of 32k tokens the launcher starts llama-server with: Japanese takes about 3 bytes a token, and the rest holds the reply. A context twice as long would not fit a graphics card of 6 GB |
| Tool calls in one reply | 64 | A model asks for one call at a time, or a few at once to read several files. Without a cap, a reply of a few MiB could open many thousands of empty calls |
| Lines or bytes of one read | 400 lines or 32 KiB | One read fills no context alone. The last line says where to read on. A first line longer than this comes cut at a character's start, with a line that says so; otherwise no read could show it |
| Hits of one search | 50 | A longer list buries the right line. The last line says that the list was cut |
| A hit's text | 200 bytes | A long line would push the other hits out. `read` gives the line whole |
| Lines kept that hold some of the words | 10,000 | It bounds the memory of a search for common words |
| What one tool gives back | The room the request has left, less 4 KiB | Each result stays in every later request, so two full reads would pass the request's cap. A result stops where the room ends, with a last line that says so. With less than 1 KiB left, the call is refused with a sentence that tells the model to answer |
| Names of one listing | 500 | The same reason |
| An ask file's size | 1 MiB | It is read again for each question, and every 2 seconds while an answer is written. Ids are found by halving, so a read takes time in step with the file |
| Earlier turns sent from a chat file | 4, and 16 KiB | A follow-up question refers to what was asked just before. A stopped or failed turn holds no answer, so it is not sent |
| A text file's size, or a text view's | 8 MiB | It bounds the memory one tool call takes. Each tool call, each file a search reads, and each question works in memory of its own, so these do not add up |
| A Word or Excel file's size | 32 MiB | Pictures make most of such a file, and only its text parts are unpacked |
| One part unpacked, and all of one file's parts | 64 MiB, and 128 MiB | XML spends most of its bytes on markup |
| One part unpacked, for each byte it packs | 200 times, for a part over 1 MiB | Real XML packs at most about 150 times smaller. A zip bomb packs about 1,000 times |
| Parts in one zip, and XML nesting | 10,000 parts, 256 levels | A Word or Excel file holds tens of parts, and nests far less deep |
| Work of reading one Word or Excel file | 32 units for each byte of its view's cap; a unit is about a byte of memory | A few bytes of XML can ask for millions of empty cells. Text alone reaches the view's cap first |
| A list's number pattern (`lvlText`) | 256 bytes | Word's own are a few characters, and each numbered paragraph repeats its pattern |

## The model server

**ksagent speaks one protocol: `POST /v1/chat/completions` with `"tools"`.** Many local servers speak it, so a person can change servers without changing ksagent.

* **It asks for a stream (`"stream": true`), and reads a reply sent as one JSON body too.**
* **A server that refuses a stream with HTTP 400 is asked again for a whole reply** (`agent.opened`). If that reply comes, ksagent asks for whole replies from then on, and says so once on the console. If it fails too, its own message ends the question.
* **One connection per request, closed after it.** A turn waits seconds or minutes for the model, so a connection kept alive saves nothing worth its state. Closing it also stops the model: `llama-server` and `chat_server` stop generating once a write to a closed connection fails.
* **`--timeout` bounds one whole reply**, from the request to its last piece. A bound on the silence between pieces alone would let a server that never ends hold the question for good.
* **http or https.** A model server on another machine receives the key, the questions and the file excerpts. Over plain http, anyone on the network between can read them. So `https://` goes through kscrypt's TLS client.
  * **The certificate and the host name are checked, and no option turns the check off.** A switch made for one test tends to stay on, and the check then passes in silence while the key crosses in the clear.
  * **A server with its own certificate is trusted with `--model-ca`**, the PEM file of the CA that made it. Such a server, on a home or office network, is the case a switch would be wanted for. Naming its CA keeps the check on.
  * **Whether a CA has withdrawn a certificate (revocation) is not checked.** A server's own CA publishes no list of withdrawn certificates, and public CAs now shorten their certificates' lives instead.
  * **So ksagent links OpenSSL on every platform**, as kssrv's HTTPS does. Its server for the chat page links none. A build that left https out would be an option that compiles and does nothing (Principle 5). What it gives up: a machine without OpenSSL cannot build ksagent.
* **A reply's end must be told.** A chunked reply ends with its last chunk, and another one names its `Content-Length`. **A stream's `[DONE]` tells it too**, so a stream that runs to the close is read, as a server of HTTP/1.0 sends it. One that closes before `[DONE]` broke off, and a whole reply that runs to the close is refused: cut short, each reads the same.
* **A stream must end with a finish reason or `[DONE]`.** One whose body ends first broke off, and so does one that brings an `error` event. Either ends the question with a line that says so, and no part of it counts as an answer.
* **A reply whose finish reason is `length` is used in no part**, whole or streamed. The server's length limit cut it, and a call cut short can still be valid JSON, such as `{"path": "a.md"}` cut before its lines. It would run with the wrong arguments, or answer with half a text. The question ends as `stopped`, with a line saying the limit cut the reply. Asking again would most often meet the same limit.
* **A call whose arguments are not a JSON object goes back with `{}` in their place.** A server reads the arguments of the earlier turns too, and refuses the whole request where it cannot. The call's result tells the model what was wrong with them.
* **An API key comes only from the environment variable `KSAGENT_API_KEY`.** The command line shows in the process list, so an option would expose the key.
* **A server that cannot be reached, or fails, ends the question with one line** saying what went wrong and what to do. The chat file records the answer as `failed` with that line, so the person waiting on the page sees it.

## Watching an answer grow

**A local model takes minutes, so each reply shows as it arrives** (`ksagent/progress.kspl`). The chat file is written once a question ends, with its answer and the answer's state.

| Where | What it shows | Which command |
| :-- | :-- | :-- |
| The console's standard error | The model's thinking after `thinking:`, then its text under a line saying its sources are not checked yet | `ask`, `watch` and `eval` |
| The live file: `team.live.json` beside `team.ask.jsonl` | The question's id, what the model is doing (`waiting`, `thinking`, `reading` with the tools called, `writing`) and the unchecked text so far | `watch` |
| The chat file | The question and its answer, with its state, once the work on it ends | `watch` |
| Standard output | The checked answer and its sources, once | `ask` |

* **The console gets no control character but a line break and a tab** (`answer.write_shown`); each other one shows as `�`. Text from the model, a file or a server can hold an escape sequence, which a terminal would obey.
* **The live file is written at most once a second**, and the page reads it every second while a question is open. The tools leave it out, as they leave out the other two files.
* **While ksagent works on an answer, it writes the live file again at least every 5 seconds**, even where nothing changed. So a live file that grows old names a ksagent that no longer runs. A search writes it too, between files, since one search of a very large folder can take longer than 15 seconds. The same look hears a stop, and the search then ends.
* **The answer's text is read from the `answer` call while its arguments arrive.** They are JSON cut anywhere, so the `text` member is decoded up to its last whole character. Each byte is read once (`progress.Text_reader`), so a long answer takes time and memory in step with its length. The not-found marker shows nothing: ksagent writes its own sentence at the end.

**An unchecked answer never looks checked.**

* On the console, the checked answer and its sources come after the growing text, apart from it.
* The chat file names `checked` only for an answer with a source that passed the check. Text shown before a stop stands in `partial`, never in `text`.
* Once the turn is recorded, the live file says `done` and holds no text; where it cannot be recorded, it says `stopped`, and why. The page shows each as "What a turn shows" above says.
* A process stopped by Ctrl+C leaves the live file as it last was. The chat file holds no answer for the question, so the next `watch` asks it again. The page's 15-second line keeps the turn from saying for good that the model is writing.

**The thinking shows on the console and nowhere else**, as a sign that the model works. It is the model's draft, not its answer, so the live file and the chat file leave it out. **A server that does not read a model's thinking leaves it in the text**, between `<think>` and `</think>`. ksagent takes it out there. Where a model's prompt holds the `<think>`, only the `</think>` comes, so the live file shows the thinking until then.

**Stopping an answer:**

* **Ctrl+C stops ksagent**, which closes its connection and so stops the model. KSPL's standard library catches no signal, so nothing is written on the way out; the files stand as above.
* **The page's Stop button stops an answer within about 2 seconds.** It adds a stop record to the ask file ("Asking, stopping and a refused save" above). ksagent looks for it while the reply arrives and before each tool call. A page cannot stop it any other way, since a page may not start anything.

Caution: **While `llama-server` reads a long prompt, nothing comes back, not even the reply's head.** So the console shows nothing new for that time, and a stopped question stops its answer only once the first piece arrives. ksai's `chat_server` sends its head at once.

## Scoring with `eval`

**A source passes when its lines overlap the expected range in the expected file.** Overlap, not equality: a model may cite one line more or less than the person who wrote the question. The 50-line cap keeps a wide range from passing by accident.

**`Expect: none` passes only on the not-found answer.** These questions measure whether a model invents an answer, so a model that always answers something passes none of them.

**The table goes to standard output as Markdown.** `--out` also writes it under the root: as Markdown, or as a ksmd table when the name ends in `.ksmd`. The two forms differ, since a ksmd table holds quoted text and bare numbers.
