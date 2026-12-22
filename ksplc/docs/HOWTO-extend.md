# Extending the compiler

**This guide gives the steps for the changes to `ksplc` that touch several places at once.** They are a diagnostic code, an AST node kind, a primitive type, a subcommand, a target machine, and the seed. Each step names the file, the command, and what fails if the step is left out. You need a clone that builds (`make` passes, [`docs/HOWTO-build.md`](../../docs/HOWTO-build.md)). Read "The compiler as a whole" in [`DESIGN-compiler.md`](DESIGN-compiler.md) first.

**Every change here ends with the seed.** The compiler is built from `ksplc/seed.c`, so a change under `ksplc/` reaches the tools only after "Updating the seed" below.

## A diagnostic code (a `W`, `I` or `H` code)

1. **Emit it from sema** with its code at the head of the message: `ctx.warn(node, "[W0xxx] ...")`, `ctx.information(...)` or `ctx.hint(...)` (`ksplc/sema/session/ctx.kspl`; `[W0203]` in `ksplc/sema/body/stmt.kspl` is an example). Ask `ctx.is_code_off(node, code)` before costly work. An information or a hint prints only under `ksplc lint`.
2. **Register it** in `CODES` in [`../base/lint_codes.kspl`](../base/lint_codes.kspl), and raise the array's length. A code off by default also goes into `OFF_BY_DEFAULT`. Left out, `make test-conventions` fails with "every code the compiler writes is registered".
3. **Write its section**, `### [W0xxx] <title>`, in [`SPEC-diagnostics.md`](SPEC-diagnostics.md) under "2. The list of warnings (W)", "3. The list of information diagnostics (I)" or "4. The list of hints (H)". Left out, `make test-conventions` fails with "the diagnostic codes agree between the implementation and the spec".
4. **Add material that fires it**: a case in its subject's file under `ksplc/tests/lint/`, opened by `// ==== case <name>` ([`HOWTO-add-a-fixture.md`](HOWTO-add-a-fixture.md)), with a `// EXPECT: [W0xxx] ...` line. For a code off by default, add `// ARGS: --lint=W0xxx=on` too. Without one, `make test-conventions` fails with "every diagnostic code has material holding it"; `make test-lint` runs the material.
5. **Rebuild and check `ksplc explain`**, which prints the section from the built-in `SPEC-diagnostics.md`. `make test-cli` checks every registered code prints its own section.
6. **Run `make lint`.** A code on by default that fires on the repository's own sources fails it with `LINT FAILED`; fix those sources in the same change.

## An AST node kind

1. **Add the rule** to [`../kspl.kspeg`](../kspl.kspeg). A rule that opens, ends or keeps a block also joins the role lists in the grammar's header (`[opens]`, `[ends]`); `make test-notation` counts them.
2. **Add `k_<rule>`** to `Ast_kind` in [`../base/ast_kinds.kspl`](../base/ast_kinds.kspl), before `k_max`. A capitalised token rule also needs its case in `builtin_name`. Left out, stage1 stops at start-up with `Grammar sync error: Rule '<rule>' is defined in kspl.kspeg but missing from Ast_kind enum.`
3. **Give it one shape** in `normalize` (`ksplc/parse/normalize*.kspl`), then handle it in each stage that meets it ("Keeping the grammar and the AST node kinds in step" in [`DESIGN-compiler.md`](DESIGN-compiler.md)).
4. **Run `make test-conventions`**: "there is no remnant in Ast_kind" fails for a kind no grammar rule makes and no code tests.
5. **Update the seed before writing the new syntax anywhere** (below). `make fmt` runs the seed, so it refuses the syntax until then.

## A primitive type

1. **The grammar**: `Primitive_type` in [`../kspl.kspeg`](../kspl.kspeg).
2. **Sema**:
   * `Builtin_type_id` and its row in `BUILTIN_TYPES` in `ksplc/sema/type/env.kspl`. The C backend spells a built-in by that row's name. `is_builtin` takes `f64_type` as its last id, so a new id past it moves that bound.
   * `is_integer`, `is_unsigned`, `is_float` and `get_primitive_bit_size` in `ksplc/sema/type/query.kspl`.
   * The literal suffixes in `ksplc/sema/body/literal.kspl` and `ksplc/sema/decl/eval.kspl`.
3. **The backends**: `llvm_prim_name` in `ksplc/gen/llvm/types.kspl`, whose switch does not compile until the new id has a case. Also `c_scalar` in `ksplc/tools/interface.kspl`, and a `typedef` in `ksplc/gen/runtime/core.h`.
4. **The editor's colouring**: the primitive types' match in `.vscode/extensions/kspl/tmLanguage.json`. Left out, `make test-conventions` fails with "a keyword of ksplc's the grammar does not colour".
5. **The language specification**: the table in "3.1 Primitive types" in [`../../docs/SPEC-programming-language.md`](../../docs/SPEC-programming-language.md). Nothing checks this row, so read it against the code once.
6. **Update the seed** (below): the grammar and the runtime are both built into the compiler.

## A subcommand

1. **`ksplc/cli.kspl`**: a `Face` variant (its name, with `_` written `-`, is the subcommand's), its row in `FACES` (raise the array's length), a `Mode` variant, and its case in `read_mode`. The row gives its line in the usage, its usage line, and whether it lays values out. Add the subcommand's name to the `only_for` of each option it takes.
2. **`ksplc/main.kspl`**: its cases in `needs_grammar` and `dispatch`.
3. **[`SPEC-tools.md`](SPEC-tools.md)**: a row in the table of commands and a section of its own. Left out, `make test-conventions` fails with "ksplc's command line agrees"; the only name let through is `KSPLC_UNDOCUMENTED_OK` in `tests/support/conventions_iface.kspl`.
4. **Run `make test-cli`**: `case_help_matches_behavior` tries every subcommand and option `--help` lists.
5. **Update the seed** (below).

## A target machine

1. **Add a row** to `MACHINES` in [`../base/target.kspl`](../base/target.kspl) and raise the array's length. Leave `llvm_triple` empty for a machine with 4-byte pointers: the LLVM backend lays out 8-byte pointers only.
2. **A machine ksplc can run on** must be named as `kspl_host_machine` builds the name, `KSPL_HOST_ARCH "-" KSPL_HOST_OS` in `ksplc/gen/runtime/hosted.c`; add an `#elif` there if needed. Left out, `make test-conventions` fails with "every hosted machine in the table is a name the runtime can build".
3. **Run `make test-layout-targets`**: it compiles a probe for every row and checks clang lays each value out the same. For a machine clang has no target for, add a row to `STAND_INS` there: a target clang has that lays values out alike. `UNLISTED_HOST` in `ksplc/tests/suite/layout_targets_test.kspl` must stay a machine with no row.
4. **Update the seed** (below): `hosted.c` is built into the compiler.

## Updating the seed

**The order depends on one question**: does the change alter the C that ksplc writes?

```mermaid
flowchart TD
    Q{"Does the change alter<br/>the C ksplc writes?"} -->|no| A1[make self-host]
    A1 -->|green| A2[make commit-seed]
    A1 -->|red| A3["It does alter it,<br/>or the compiler is broken:<br/>look at the difference"]
    A3 -->|"the difference is the change"| B1
    Q -->|yes| B1[make commit-seed]
    B1 --> B2[make self-host]
    B2 -->|green| OK[done]
    A2 --> OK
    B2 -->|red| B3["git checkout ksplc/seed.c,<br/>then look for the cause"]
```

1. **Prove the stages reproduce each other**:

   ```sh
   make self-host            # last line: RESULT: ALL PASS (self-hosting, c backend)
   ```

2. **Re-bake the seed**:

   ```sh
   make commit-seed          # last line: Seed updated successfully.
   ```

   Caution: `make commit-seed` takes Stage1's C whatever the check said. So a seed baked first is kept only once `make self-host` is green.
3. **Some changes take the seed in a set order**: a new C runtime function that `std/` calls, and a language change a suite or `make fmt` must use. The order is "The bootstrap, and keeping the seed in step" in [`DESIGN-compiler.md`](DESIGN-compiler.md).
4. **Run the gates**: `make ci` runs every one on Linux ([`docs/SPEC-gates.md`](../../docs/SPEC-gates.md)).
