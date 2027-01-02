# Porting a Python tool to KSPL

**This guide finds the KSPL form of each Python habit a small tool uses**: strings, lists, dictionaries, files, processes, regular expressions and JSON. You need `ksplc` and a `.kspl` file you can run ([`HOWTO-set-up-a-project.md`](HOWTO-set-up-a-project.md)), and you know Python.

1. **Find the Python form in a table below.** Each row gives the KSPL form, the `std` file that holds it, and the import it needs.
2. **Add the import at the top of the file.** A method of another file's type, such as `trim_spaces` on a `U8[]`, needs its file imported too. Without the import, the compiler names the file to add.
3. **Run the file**: `ksplc run tool.kspl`.
4. **For a function's parameters, ask the compiler**: `ksplc doc std/<file>` lists one file's declarations, such as `ksplc doc std/fs`.

**Each section ends with one program that uses the KSPL forms of its table**, with the Python it replaces in a comment. `make test-docsnippet` compiles each program and lints it, so the forms stay current.

Three differences meet a Python programmer on every line:

* **Text is `U8[]`, a view of UTF-8 bytes.** `len` counts bytes, and `==` is refused on text: write `a.equals(b)`.
* **A function that allocates takes an arena**, the memory its result goes into. `defer arena: = Arena(1 << 16)` makes one that is freed when the function returns. `null` puts the result on the heap, and the caller frees it.
* **A failure is a value, not an exception.** `f()!` passes it to the caller, and `f() catch v` gives `v` in its place ("8.3 Error handling" in [`SPEC-programming-language.md`](SPEC-programming-language.md#83-error-handling)). One `try:` around several calls becomes a function whose calls end in `!`. Its caller writes one `catch`.

## Strings

| Python | KSPL | File | Import |
| :-- | :-- | :-- | :-- |
| `s.strip()`, `lstrip()`, `rstrip()` | `s.trim_spaces()`, `trim_start()`, `trim_end()`: views, no copy. **They drop only space, tab, CR and LF.** For Python's whole set (NBSP, U+3000), walk the ends with `codepoint_at` and `I32.is_unicode_space` | `std/chars` | `import std/chars` |
| `s.split(",")` | `s.split(',', arena)`: one separator byte, gives a `List` of views | `std/str` | `import std/str` |
| `s.splitlines()` | `s.lines(arena)` | `std/str` | `import std/str` |
| `s.replace(a, b)` | `s.replace(a, b, arena)` | `std/str` | `import std/str` |
| `", ".join(parts)` | `", ".join(parts, arena)`; a `List` passes `parts.view()` | `std/str` | `import std/str` |
| `s.lower()` | `s.to_lower_ascii(arena)`: ASCII letters only | `std/str` | `import std/str` |
| `s.casefold()` | `s.fold_case(arena)`, to compare by: every script's letters, one for one (`ß` stays) | `std/letters` | `import std/letters as _letters` |
| `s.startswith(p)`, `s.endswith(p)` | `s.starts_with(p)`, `s.ends_with(p)` | `std/chars` | `import std/chars` |
| `s.find(t)` | `s.find_str(t)`: an `Sz?`, none where Python gives -1 | `std/chars` | `import std/chars` |
| `s.partition(t)` | `s.cut(t)`: `before` and `after`, both views; none where `t` is not there | `std/chars` | `import std/chars` |
| `t in s` | `s.find_str(t).is_some()` | `std/chars` | `import std/chars` |
| `a == b` on text | `a.equals(b)` | `std/list` | `import std/list` |
| `int(s)` | `s.to_i64()`, which fails with `Strnum_error` | `std/strnum` | `import std/strnum` |
| `int(s, 16)` | `s.to_u64_hex()`: with or without `0x`, no sign | `std/strnum` | `import std/strnum` |
| `f"{x} and {y}"` | `arena.text().s("\{x\} and \{y\}").take()` | `std/str` | `import std/str` |
| `print(f"{x}")` | `io.out().s("\{x\}\n")`: a literal formats `\{x\}` itself | `std/io` | `import std/io` |
| `chr(n)` | `arena.text().codepoint(n).take()`; a known one stands in the text, as `"\u{E9}"` | `std/str` | `import std/str` |
| `len(s)` | `s.len`, in bytes | None | None |

```kspl
import std/chars
import std/io
import std/list
import std/mem { Arena }
import std/str
import std/strnum

fn main()
    defer arena: = Arena(1 << 16)
    line: = "  name=Kanso, kind=lang  "
    text: = line.trim_spaces() // line.strip()
    left: = line.trim_start() // line.lstrip()
    right: = line.trim_end() // line.rstrip()
    parts: = text.split(',', arena) // text.split(",")
    rows: = "a\nb\r\nc\n".lines(arena) // s.splitlines()
    swapped: = text.replace("=", ": ", arena) // text.replace("=", ": ")
    joined: = " | ".join(parts.view(), arena) // " | ".join(parts)
    lower: = text.to_lower_ascii(arena) // text.lower()
    named: = text.starts_with("name") && text.ends_with("lang") // startswith / endswith
    at: = text.find_str("kind").unwrap_or(text.len) // text.find("kind"), -1 becomes none
    has: = text.find_str("Kanso").is_some() // "Kanso" in text
    same: = parts[0].equals("name=Kanso") // parts[0] == "name=Kanso"
    number: = "42".to_i64() catch -1 // int("42"), ValueError becomes -1
    out: = arena.text().s("\{parts.len\} \{rows.len\} \{at\} \{has\}").take() // f"{a} {b}"
    io.out().s("\{left.len\} \{right.len\} \{text.len\}\n") // print(len(left), ...)
    io.out().s("\{swapped\}\n\{joined\}\n\{lower\} \{named\} \{same\} \{number\} \{out\}\n")
```

## Lists, tuples and dictionaries

A Python list becomes a `List` when it grows, and a slice (`T[]`) when it is fixed, such as a `const` table. `xs.view()` gives a read-only slice of a `List`.

| Python | KSPL | File | Import |
| :-- | :-- | :-- | :-- |
| `x in (a, b)`, `x in KEYWORDS` | `T[]::{ a, b }.contains(x)`, `KEYWORDS.contains(x)`: by the element's `equals` | `std/list` | `import std/list` |
| `xs = []`, `xs.append(x)` | `$xs: = List<\|T\|>(arena)`, `xs.push(x)` | `std/list` | `import std/list { List }` |
| `xs.extend(ys)` | `xs.push_all(ys)`, where `ys` is a slice | `std/list` | `import std/list { List }` |
| `xs = [a, b]`, `xs = list(ys)` | `$xs: = List<\|T\|>.from(T[]::{ a, b }, arena)`: a copy of a slice | `std/list` | `import std/list { List }` |
| `xs.extend(f(y) for y in ys)` | `xs.push_each(ys.select(f))`: what a chain yields | `std/list` | `import std/list { List }` |
| `xs == ys` | `xs.equals(ys)`, on a `List` or a slice; another `List` passes `ys.view()` | `std/list` | `import std/list` |
| `[f(x) for x in xs if p(x)]` | `xs.where(p).select(f).to_list(arena)`, on a `List` or a slice | `std/list` | `import std/list` |
| `any(p(x) for x in xs)`, `all(...)` | `xs.any(p)`, `xs.all(p)`, on a `List` or a slice | `std/list` | `import std/list` |
| `sorted(xs)`, `sorted(xs, key=...)` | `xs.order_by(compare, arena)`: stable, as Python's. Compare a key with its `compare` (`a.n.compare(b.n)`); `b.n.compare(a.n)` is `reverse=True`, and a second key is compared only where the first gives 0 | `std/list` | `import std/list` |
| `{}`, `d[k] = v` | `$d: = Map<\|K, V\|>(arena)`, `d[k] = v` | `std/map` | `import std/map { Map }` |
| `d.get(k, default)` | `d[k].unwrap_or(default)`: `d[k]` is a `V?` | `std/map` | `import std/map { Map }` |
| `for k, v in d.items()` | `for e in d.items()`, then `e.key` and `e.value`. **The order is the table's, not that of insertion.** To keep Python's order, push each new key into a `List` too | `std/map` | `import std/map { Map }` |
| `for k, v in sorted(d.items())` | Push each `e.key` into a `List`, go through `keys.order_by(compare, arena)`, and read `d[k]` | `std/list` | `import std/list { List }` |
| `d.setdefault(k, []).append(x)` | `d.at_or_add(k, List<\|T\|>(arena)).push(x)`: the value in place | `std/map` | `import std/map { Map }` |
| `collections.Counter(xs)` | A `Map` from the element to an `I32`: `d.at_or_add(x, 0)$ += 1` in a `for` loop | `std/map` | `import std/map { Map }` |
| `sum(xs)` | A `for` loop: `std/list` has no `sum` | None | None |

A test passed to `where`, `any` or `all` receives a read-only pointer to the element (`T@`). `select` receives the element itself. Write the `;` in an anonymous function even where it captures nothing, as `fn(word: U8[]@; ): Bool`.

```kspl
import std/chars
import std/io
import std/list { List }
import std/map { Map }
import std/mem { Arena }

const KEYWORDS: U8[][] = ::{ "if", "for", "fn" }

fn main()
    defer arena: = Arena(1 << 16)
    word: = "for"
    reserved: = KEYWORDS.contains(word) // word in KEYWORDS
    small: = I32[]::{ 1, 2 }.contains(2) // 2 in (1, 2)
    $words: = List<|U8[]|>(arena) // words = []
    words.push_all(U8[][]::{ "pear", "fig", "apple", "fig" }) // words.extend([...])
    words.push("plum") // words.append("plum")
    short: = fn(word: U8[]@; ): Bool
        return word.len <= 4
    size: = fn(word: U8[]; ): Sz
        return word.len
    lens: = words.where(short).select(size).to_list(arena) // [len(w) for w in words if ...]
    any_short: = words.any(short) && KEYWORDS.all(short) // any(...) and all(...)
    by_text: = fn(left: U8[]@, right: U8[]@; ): I32
        return left.compare(right$)
    sorted: = words.order_by(by_text, arena) // sorted(words)
    $counts: = Map<|U8[], I32|>(arena) // collections.Counter(words)
    for item in words
        counts.at_or_add(item, 0)$ += 1
    $ages: = Map<|U8[], I32|>(arena) // ages = {"ann": 31}
    ages["ann"] = 31
    found: = ages["bob"].unwrap_or(-1) // ages.get("bob", -1)
    io.out().s("\{reserved\} \{small\} \{lens.len\} \{any_short\} \{sorted[0]\}\n")
    io.out().s("\{counts["fig"].unwrap_or(0)\} \{found\} \{words.equals(sorted.view())\}\n")
    $names: = List<|U8[]|>(arena)
    for e in counts.items() // for k, v in counts.items(), in the table's order
        names.push(e.key)
    for name in names.order_by(by_text, arena) // for k, v in sorted(counts.items())
        io.out().s("\{name\}=\{counts[name].unwrap_or(0)\}\n")
```

## Files, paths, processes and data formats

| Python | KSPL | File | Import |
| :-- | :-- | :-- | :-- |
| `open(p).read()` | `io.read_file(p, arena)` | `std/io` | `import std/io` |
| `input()` | `io.read_line(arena)`: none at the input's end | `std/io` | `import std/io` |
| Python's `sys.stdin.read()` | `io.read_stdin(arena)` | `std/io` | `import std/io` |
| `open(p, "w").write(s)` | `io.write_file(p, s)` | `std/io` | `import std/io` |
| `open(p, "a")` | `io.open(p, "a")`, a `File_stream` | `std/io` | `import std/io` |
| Python's `sys.argv` | `sys.args()`, indexed as `args[i]` | `std/sys` | `import std/sys` |
| `os.path.join(a, b)` | `filepath.join(a, b, arena)` | `std/filepath` | `import std/filepath` |
| `os.path.basename(p)`, `dirname(p)` | `filepath.get_file_name(p)`, `filepath.get_dir_name(p)` | `std/filepath` | `import std/filepath` |
| `os.path.splitext(p)` | `filepath.strip_last_ext(p)` and `filepath.last_ext(p)` | `std/filepath` | `import std/filepath` |
| `os.path.exists(p)`, `isdir(p)` | `fs.exists(p)`, `fs.is_dir(p)` | `std/fs` | `import std/fs` |
| `os.path.abspath(p)` | `filepath.absolute(p, arena)` | `std/filepath` | `import std/filepath` |
| `os.listdir(d)` | `fs.read_dir(d, arena)` | `std/fs` | `import std/fs` |
| `os.walk(d)` | `fs.walk_files(d, fs.skip_none, arena)`: every file under `d` | `std/fs` | `import std/fs` |
| `os.makedirs(d, exist_ok=True)` | `fs.mkdir_all(d)` | `std/fs` | `import std/fs` |
| `os.remove(p)`, `os.rename(a, b)` | `fs.remove_path(p)`, `fs.rename_path(a, b)` | `std/fs` | `import std/fs` |
| `tempfile.mkdtemp()` | `fs.mkdir_unique(base, prefix, arena)` | `std/fs` | `import std/fs` |
| `shutil.copy(a, b)` | `fs.copy_file(a, b)` | `std/fs` | `import std/fs` |
| `shutil.copytree(a, b)` | `fs.copy_tree(a, b, fs.skip_none, arena)`; `b` must not exist yet | `std/fs` | `import std/fs` |
| `shutil.rmtree(d)` | Not offered: remove the files and folders your program made one by one | — | — |
| `subprocess.check_output(argv)` | `subproc.run(argv, cwd, timeout_ms, output_cap, arena)`: fails on an exit code other than 0 | `std/subproc` | `import std/subproc` |
| `subprocess.run(argv, capture_output=True)` | `subproc.run_capture(...)`, with the same parameters, and the exit code in its result | `std/subproc` | `import std/subproc` |
| `subprocess.call(argv)` | `subproc.spawn_wait(argv, cwd)`: the child shares the terminal | `std/subproc` | `import std/subproc` |
| `re.compile(p)` | `Regex.compile(p)`, freed with `free()` | `std/regex` | `import std/regex { Regex }` |
| `re.search(p, s)`, `m.group(1)` | `r.find(s)`, a `Match?`; `m.group(1, s)` | `std/regex` | `import std/regex { Regex }` |
| `re.finditer(p, s)` | `r.find_all(s, arena)` | `std/regex` | `import std/regex { Regex }` |
| `re.sub(p, r, s)`, `re.sub(p, fn, s)`, `re.MULTILINE`, `re.I` | `rx.replace(s, r, arena)`; `rx.replace_by(s, make, arena)`, with a function per match; `Regex.compile_with(p, ::{ .multi_line = true, .ignore_case = true })`. The text `r` is copied as it is: `\1` is no group | `std/regex` | `import std/regex { Regex }` |
| Python's `json.loads(s)`, `data["k"]` | `json.parse(s, arena)`, then `doc.val.get("k").as_str()` | `std/json` | `import std/json` |
| Python's `data["srcs"]`, a list of strings | `doc.val.get("srcs").str_list(arena)`: a `List<\|U8[]\|>`, or `.none` unless every element is a string | `std/json` | `import std/json` |
| Python's `json.dumps(data)` | `value.dump(out@)` into a `Str` | `std/json`, `std/str` | `import std/json` |

**After an empty match, `find_all` goes on one character later.** Python's `re` first looks for a longer match at the same place, so it can give one match more. The pattern `(^|,)([^,]*)` on the text `,a,b` shows it, by the second group of each match:

* KSPL's `find_all` gives an empty text and `b`.
* Python's `re.finditer` gives an empty text, `a` and `b`.

To cut a line into its fields, call `line.split(',', arena)`.

**A child process gets an argument list, never a shell line**, so no quoting is needed and none can go wrong. A time limit is required: past it, the child and all it started are stopped.

```kspl
import std/filepath
import std/fs
import std/io
import std/json
import std/mem { Arena }
import std/regex { Regex }
import std/str { Str }
import std/subproc
import std/sys

fn tidy(dir: U8[], arena: Arena$@): Void!fs.Fs_error
    path: = filepath.join(dir, "notes.txt", arena) // os.path.join(dir, "notes.txt")
    name: = filepath.get_file_name(path) // os.path.basename(path)
    parent: = filepath.get_dir_name(path) // os.path.dirname(path)
    ext: = filepath.last_ext(path) // os.path.splitext(path)[1]
    stem: = filepath.strip_last_ext(path) // os.path.splitext(path)[0]
    whole: = filepath.absolute(path, arena) catch path // os.path.abspath(path)
    fs.mkdir_all(filepath.join(dir, "out", arena))! // os.makedirs(..., exist_ok=True)
    fs.copy_file(path, filepath.join(dir, "out/copy.txt", arena))! // shutil.copy(src, dst)
    // shutil.copytree(src, dst), into a destination that does not exist yet
    kept: = filepath.join(dir, "kept", arena)
    fs.copy_tree(filepath.join(dir, "out", arena), kept, fs.skip_none, arena)!
    for entry in fs.read_dir(dir, arena)! // os.listdir(dir)
        io.out().s("\{entry\} \{fs.is_dir(filepath.join(dir, entry, arena))\}\n") // os.path.isdir
    for file in fs.walk_files(dir, fs.skip_none, arena)! // os.walk(dir)
        io.out().s("\{file\}\n")
    moved: = filepath.join(dir, "moved.txt", arena)
    fs.rename_path(filepath.join(dir, "out/copy.txt", arena), moved)!
    fs.remove_path(moved)! // os.remove(path), after os.rename
    io.out().s("\{name\} \{parent\} \{ext\} \{stem\} \{whole\} \{fs.exists(path)\}\n")

fn main(): Void!io.Io_error
    defer arena: = Arena(1 << 16)
    dir: = fs.mkdir_unique(".", "py_", arena) catch // tempfile.mkdtemp(dir=".")
        return
    path: = filepath.join(dir, "notes.txt", arena)
    io.write_file(path, "id: 42\n")! // open(path, "w").write(...)
    $log: = io.open(path, "a")! // open(path, "a")
    log.s("id: 7\n")
    log.free()
    text: = io.read_file(path, arena)! // open(path).read()
    tidy(dir, arena) catch e
        io.err().s("tidy failed: \{e\}\n")
    defer ids: = Regex.compile("id: ([0-9]+)") catch // re.compile(r"id: (\d+)")
        return
    if first: = ids.find(text) // re.search(...)
        io.out().s("\{first.group(1, text).unwrap_or("")\}\n")
    for m in ids.find_all(text, arena) // re.finditer(...)
        io.out().s("\{m.group(1, text).unwrap_or("")\}\n") // m.group(1)
    listing: = subproc.run(::{ "ls", dir }, "", 5000, 1 << 20, arena) catch // check_output
        return
    io.out().s(listing)
    done: = subproc.run_capture(::{ "ls", dir }, "", 5000, 1 << 20, arena) catch // subprocess.run
        return
    code: = subproc.spawn_wait(::{ "true" }, "") catch -1 // subprocess.call(["true"])
    io.out().s("\{done.exit_code.unwrap_or(-1)\} \{code\}\n")
    doc: = json.parse("{\"name\": \"Kanso\"}", arena) catch // json.loads(...)
        return
    io.out().s("\{doc.val.get("name").as_str().unwrap_or("?")\}\n") // data["name"]
    defer $dumped: = Str()
    doc.val.dump(dumped@) // json.dumps(data)
    io.out().s(dumped.view()).s("\n")
    args: = sys.args() // sys.argv
    io.out().s("\{args.len\} \{args[0]\}\n") // print(len(sys.argv), sys.argv[0])
```
