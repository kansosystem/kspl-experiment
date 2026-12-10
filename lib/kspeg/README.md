# kspeg

**kspeg reads a grammar and parses text with it, with no code generation.** A grammar is a short `.kspeg` file of named rules saying what valid input looks like. An example is "an expression is a number, then any number of `+ number`". kspeg reads that file while your program runs and turns input text into a tree. KSPL's own grammar is written this way.

It is for whoever writes a grammar for a format or a language, and for whoever changes the engine. The words used below:

| Word | What it means here |
| :-- | :-- |
| **grammar** | The `.kspeg` file: a list of rules |
| **rule** | One named definition, such as `term = Number`. A rule can name other rules, and itself |
| **PEG** (parsing expression grammar) | The kind of grammar kspeg reads. Its choice `a \| b` tries `a` first and takes `b` only if `a` fails, so any input has at most one reading |
| **parse** | Reading input by following the rules, to get a tree of what matched where |
| **backtracking** | Going back to an earlier position after an alternative fails, to try the next one |
| **memo table** | A table that remembers "rule R at position P gave this answer", so the same attempt is never parsed twice |

"1.1 What a PEG is (for a reader new to it)" in [`lib/kspeg/docs/SPEC-notation.md`](docs/SPEC-notation.md) compares PEG with BNF and with regular expressions.

## Run it

**Read the grammar once, then make one `Target` for each input text.** A `Target` is one input being parsed, borrowing the rules and the memo table from the grammar you read. Calling `parse_grammar` per input would rebuild both every time.

```kspl
import "kspeg/engine" as kspeg
import "kspeg/notation" as kspeg_notation

$meta: = kspeg_notation.Meta(grammar_text, arena)
parser: = meta.parse_grammar()!
defer parser.free_memo()

$t: = kspeg.Target(source, arena)
defer t.free_memo()
t.share_grammar_from(parser)
node: = t.parse_rule("program")!
```

| Line | What it does |
| :-- | :-- |
| `kspeg_notation.Meta(…)` / `parse_grammar` | Reads the grammar text into rules, and checks them. A bad grammar fails here. Calling the type runs `Meta.new` |
| `kspeg.Target(…)` | Starts one parse of `source`, through `Target.new` |
| `share_grammar_from` | Borrows the rules and the memo table read above (`Target.share_grammar_from`) |
| `parse_rule("program")` | Parses the whole source from the rule named `program`. Returns the tree's root `Node`, or none where the rule built no node. Text other than whitespace left unread fails with `.mismatch`, its labels led by `end of input` |

**`Target`s that borrow one grammar parse one at a time**, since they share its memo table (`Target.share_grammar_from`). Two at once would each empty the table under the other.

**`make test` runs the tests from this folder** with only a `ksplc` ([`lib/kspeg/Makefile`](Makefile)). kspeg names itself in [`lib/kspeg/ksplc.toml`](ksplc.toml), so a copy of this folder alone runs them the same way.

**`make test-fuzz` feeds broken grammars and broken input on a fixed seed** ([`lib/kspeg/tests/fuzz_main.kspl`](tests/fuzz_main.kspl)); `make test-kspeg-fuzz` runs it from the root. A grammar that loads is run on three inputs, and the JSON and scripting examples parse broken input. It wants a C compiler, and the address sanitizer's runtime where it holds one.

The engine's two default rules, `_Space` and `_Boundary`, never run under a grammar that defines its own, so only [`lib/kspeg/tests/engine_test.kspl`](tests/engine_test.kspl) tests them.

Three complete grammars sit in `lib/kspeg/docs/`: [`json.kspeg`](docs/json.kspeg) (the shortest; read it first), [`script.kspeg`](docs/script.kspeg) (a small scripting language), and [`kspeg.kspeg`](docs/kspeg.kspeg) (the notation written in itself, the normative grammar).

## What is here

**The engine is five files.** Each arrow points from the importer to what it imports.

```mermaid
flowchart TD
    notation["notation<br/>reads a .kspeg text"] --> engine["engine<br/>applies the rules to input"]
    notation --> rule["rule<br/>the rule tree"]
    engine --> expected["expected<br/>what could have been written"]
    engine --> memo["memo<br/>each rule's answer at each position"]
    engine --> rule
    expected --> rule
```

Caution: The dependencies run one way, downward; do not add an `import` in the reverse direction, which makes a cycle.

| File | Role |
| :-- | :-- |
| [`lib/kspeg/notation.kspl`](notation.kspl) | **Reads a `.kspeg` text** into the rule tree and returns a `Target`. |
| [`lib/kspeg/engine.kspl`](engine.kspl) | **Applies the rule tree to input**: backtracking, memoization, whitespace skipping, and the profile (how often each rule runs). |
| [`lib/kspeg/memo.kspl`](memo.kspl) | **What each rule answered at each position** — one table for every input of a grammar. Each slot carries the generation that wrote it, so starting a new generation empties the table with no zeroing. |
| [`lib/kspeg/expected.kspl`](expected.kspl) | The position where the parse failed and **what could have been written** there; it never advances the input. |
| [`lib/kspeg/rule.kspl`](rule.kspl) | **The rule tree's representation**, and the operations on it alone. |

## Pitfalls

* **Do not mix the two readers.** [`lib/kspeg/notation.kspl`](notation.kspl) reads a `.kspeg` grammar file with a hand-written recursive descent parser. [`lib/kspeg/engine.kspl`](engine.kspl) reads your input by following a grammar. They are separate code.
* **kspeg reaches only what `std` publishes.** The compiler rejects a name under `std/` that is not marked `pub` (`cannot access symbol`). Making one `pub` is a decision to weigh: an engine depending on `std/`'s internals cannot be swapped out.
* **Inside the grammar, only `try_parse` in `lib/kspeg/engine.kspl` swallows a backtracking signal** ("A backtracking signal can be swallowed, a real failure cannot" in [`lib/kspeg/docs/SPEC-notation.md`](docs/SPEC-notation.md)). The one other place is the top. A run that skipped rules by the next byte runs again without skipping, and that run reports the mismatch.

## Further reading

| Document | What it is for | Who reads it |
| :-- | :-- | :-- |
| [`lib/kspeg/docs/SPEC-notation.md`](docs/SPEC-notation.md) | The notation, and the requirements an engine has to meet. | Whoever writes a grammar (Part I alone); whoever writes an engine (the rest) |
| [`lib/kspeg/docs/DESIGN-engine.md`](docs/DESIGN-engine.md) | Why the engine took this shape, and what each choice gives up. | Whoever changes kspeg |
| [`lib/kspeg/SURFACE.txt`](SURFACE.txt) | The record of the published API, remade by `make surface` and held against the tree by `make test-surface` ("The record of a published API" in [`docs/SPEC-gates.md`](../../docs/SPEC-gates.md)). | Whoever changes kspeg |
| [std](../../std/README.md) | The standard library kspeg builds on; `ksplc doc std` lists every file it publishes. | Whoever changes kspeg |
