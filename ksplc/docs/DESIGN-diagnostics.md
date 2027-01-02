# Checks and diagnostics

The package-wide design and reading guide are in [DESIGN-compiler.md](DESIGN-compiler.md).

## The design rules for the checks and the diagnostics

This chapter holds the implementation's rules for the checks that produce diagnostics. Each rule stops a check that is written but does not work (Principle 5).

## A check of one kind lives in one place

**Put a verdict in one function, and have every caller look only at its return value.** If the same check is written twice, a fix reaches one copy and not the other. The cases easily missed:

* **When a `defer` body is analysed.** It runs when the scope is left (docs/DESIGN-programming-language.md "Why `defer` has no capture list"). Analysed in the state at registration, `b.free();` after `defer b.free()`, a double free, would pass. `df_stmt_block_scope` applies the registered bodies at the block's end, to the state on leaving, in reverse order of registration. **Every early exit applies them too, to its own state** (`df_check_defers_on_exit` in `sema/flow/stmt.kspl`):
  * `return`, `throw` and `!` apply the bodies of every enclosing block;
  * `break` and `continue` apply those inside the statement sema resolved the jump to (the jump's `def_node`);
  * `fallback` applies those inside its `catch`.

  Checked only at the block's end, `defer use(x)` followed by `if early { return; }` and `x = 4` would pass, and the early path would read `x` uninitialized.
* **Building the generics' registry.** A generic instance's `Struct_def` / `Enum_def` is assembled on its own path in `sema/decl/mono.kspl`. So the visibility check on fields and payloads goes there as well as in `sema/decl/collect.kspl`. Otherwise `pub struct W<|T|> { pub h: Hidden; }` leaks a `priv` type into another file.
* **The walk over the structural markers.** Deriving `Move_only` or `Interior_mutable` follows an `enum`'s payloads and an array's elements as well as a `struct`'s fields, in the one walk `derives_marker` (`sema/type/arc.kspl`). Without them, a struct holding `H[2]` of owning handles can be copied silently.
* **Resolving an operator trait.** Unary and binary operators, `[]` reads and `[]=` writes all use the one `resolve_operator_call` in `sema/decl/trait_check.kspl`. Each caller handles all three `Op_method` cases (`user` / `builtin` / `failed`). A trait implemented with no method found by name is the compiler's own inconsistency, and must not fall back to the built-in path.
* **The operand an operator takes.** On the `builtin` path, `refuses_operator_operand` in `sema/body/binary.kspl` refuses a struct, a tagged union, an array, a trait value or a slice. Binary and unary operators and an array's compound assignment all ask it. So `%` on a struct, or `1 + v`, stops in ksplc, not in the C compiler. A simple enum passes it but takes only the comparisons: `refuses_enum_operand` in the same file refuses the rest, the unary `-` and `~` included.
* **The subscript's type.** `Index` / `Index_mut` / `Index_place` take it from the implementation's declaration, for reads and writes alike (`operator_index_param_id` in `sema/decl/trait_check.kspl`). Fixed at `Sz`, `m["k"]` on a `Map<|U8[], I32|>` would always fail. An instantiated method's parameter node can lack its `type_id`, so the type is resolved again in the declaring file's context.
* **`!` and `catch`.** `!` accepts a Result alone, and `catch` a Result or an Option (`sema/body/postfix.kspl`, and `infer_catch_chain` in `sema/body/expr.kspl`). Miss the check in one, and the C compiler fails with zero diagnostics from ksplc (Principle 2).

**`a[i]` on a type that implements `Index_place` is resolved before `Index` / `Index_mut`** (`infer_postfix_array` in `sema/body/postfix.kspl`, probing with `has_implemented_operator_trait`). `at` returns a pointer, but the node's `type_id` is the element type. `lower_postfix_index_operator` in `lower/expr.kspl` rebuilds the node as `a.at(i)$`. The `get` side returns a value via a temporary, so `a[i]@` there is refused.

* **Do not tell the two apart by the method's name.** Monomorphization renames `def_node`'s identifier (`std_ds_List_I32_at`). `Env.is_place_index_node` decides on the types instead: the target returns a pointer whose pointee is the node's `type_id`.

**Decide "pointer or slice" before matching an explicit impl.** `has_implemented_trait_fqn` strips the pointer (`strip_ptr`) before consulting the impl table, so methods are found on a pointer receiver too. Matched first, an `H$@` would match as `H`, and copying a borrowed view would count as a move.

## Measuring what suppression costs

At receiver positions in `sema/flow/track.kspl` (a field access, a method call), one flag carries both the move verdict and the use-after-free verdict. It rightly carries the move verdict, since a receiver does not duplicate the value.

Caution: **Do not use this flag to suppress the use-after-free check as well.** Many types' `.free()` frees only an internal buffer, so other fields are legitimately read afterwards. But suppressing both leaves only the most harmless shape detected:

| The shape | Suppressed along with the receiver position |
| --- | --- |
| `p.free(); _x: = p.v;` (reading freed heap) | no diagnostic |
| `p.free(); p.v = 2;` (writing freed heap) | no diagnostic |
| `p.free(); p.get();` (a method call) | no diagnostic |
| `p.free(); _c: = p;` (a whole copy) | detected |

**Before adding a suppression, measure what it hides.** Without this one, the check reports two places in the whole code base, both a fragile order.

**A freeing is recognized in one place**: the method form (`x.free()` / `x.dealloc()`) and the function form (`dealloc(x)`), by `get_free_call_receiver` / `is_free_fn_path` in `sema/flow/release.kspl`. Copied out to each user, the verdict loses a form. To add a name for freeing, change `get_free_call_receiver` alone.

**A pointer's `free()` leaves a block that `dealloc` can still name** (`p.free()` then `dealloc(Void$@::p)`, the rule in 8.4.5 of [`../../docs/SPEC-programming-language.md`](../../docs/SPEC-programming-language.md#845-tracking-a-free-with-manual_free)). `Df_state` keeps two may-sets:
* `freed_vars`, what is released, any use of which is refused;
* `gone_vars`, what has nothing left to give back.

`p.free()` on a pointer enters only the first. Every other release enters both, so a `free()` whose body gives back its receiver leaves nothing. Before a `dealloc` call is walked, `release_kept_block_if_any` takes its local out of `freed_vars` where it is not in `gone_vars`. **Only the cast is stripped there** (`get_dealloc_of_name`): `dealloc(p@)` gives back the variable's own address. Both sets merge as a union, so a local given back on one branch only is still refused.

## A diagnostic points at 'the position the user wrote'

**An error is reported at the line in your code that caused it, in the names you wrote.** It is never reported inside the standard library, or in the compiler's internal names. So a violated generic bound points at the instantiation the user wrote, not at the template's constraint. A beginner reads a position inside the standard library as "the error is in the standard library".

1. **A diagnostic takes its source from the node** (`file_for_node` / `source_for_node`).
   * Caution: During monomorphization the current file is the template's. A diagnostic taking "the current file" prints the template's file, line and caret. This holds for every node of another file, not only for generics.
2. **The position that caused the instantiation is recorded in `Generic_state.inst_site`.** The constraint check runs partway through the monomorphization, on the template's constraint node. Only the three entry points set it: a generic function's call, a generic type in a type expression, and a generic path inside an expression.

**The spelling is the user's too.** `display_str` in `sema/type/display.kspl` is the only way a type is shown to a person. Build no second one showing the internal name.

| The user wrote | Shown as | Not shown as |
| :-- | :-- | :-- |
| `I32?` | `I32?` | `Option_I32` |
| a function the compiler synthesized | as the source calls it | `_anon_fn_1` |
| a closure, whose type is an environment the compiler synthesized | the `Callable` it conforms to (`closure_trait`) | `_anon_env_1` |
| `Names` from `typedef Names = List<\|U8[]\|>;` | `Names` | `List<\|U8[]\|>` |

An alias is shown by its own name, unresolved: resolving it would name a type the line does not spell.

## An undefined name: one error, saying what to write

**An undefined name's error says what to write, as far as ksplc can tell** ("1. Diagnostic codes, and the errors that have none" in [`SPEC-diagnostics.md`](SPEC-diagnostics.md)). `append_name_hint` in `sema/body/resolve_path.kspl` tries these in order:

1. **Another language's word** (`True`, `print`, `range`): a table beside it gives KSPL's spelling. A type's table is in `sema/decl/type_check.kspl` (`int`, `String`, and Rust's `i32` in lower case).
2. **A name of the standard library**, with the `import` line it needs. `base/std_names.kspl` reads std's own files as text, after an error alone (about 2 ms). So no list of names has to be kept in step with std.
3. **A variant with no `.` before it**, of an enum that this file or a file it imports declares (`append_variant_note` in `sema/decl/name_hint.kspl`).
4. **The nearest name that fits the place.** `sema/decl/name_hint.kspl` holds the search and its one wording, for a member, a variant and a name of an imported file too. `Nearest` in `base/near.kspl` says what is near, for a misspelt subcommand (`cli.kspl`) as well.
5. Otherwise, the general advice.

**A missing member is told in the same order** (`append_known_member` in `sema/body/dot.kspl`). std's own method comes first, then another language's name for a member (`append` for `push`, in `base/near.kspl`), then the nearest name. A row of that table counts only where the receiver has KSPL's member, or std gives its type one.

**`x = 5` with no `x` declared names the declaration** (`Fn_ctx.assign_target`, read by `report_undefined_path`), since Python and JavaScript declare by assigning. Inside an anonymous function the capture's note stands instead.

**An undefined type is the unknown type**, as a refused typedef is. The report records the name (`Resolving_state.missing_types`), and `is_reported_missing` in `sema/decl/resolve.kspl` reads it. As a type of its own, each use added "expected 'int', but got 'I32'", which suggests `int` exists.

* **Only the report can tell an undefined name from a type parameter**, since it knows the parameters in scope. A resolver that asked again took a generic's `N` for undefined.
* **A message that this report explains is held back, yet counted as met** (`Diag_state.hold_back`). So `has_error_in_fn` holds back what follows from it in the same function. Dropped uncounted, it left the next message to say something wrong.

## No diagnostic that depends on a generic's type argument

**Inside a generic function's body, advice whose verdict changes with the type argument is not given at all.** The worked examples are [I0301]'s unnecessary `::` cast and [I0307]'s empty block.

```kspl
fn blas_gemm<|T|>(...)
    if sizeof(T) == 4
        cblas_sgemm(..., F32$@::(a), ...)
    else
        cblas_dgemm(..., F64$@::(a), ...)
```

In the `T=F32` instance, `F32$@::(a)` is an identity cast, so [I0301] fires. In the `T=F64` instance it is a real conversion. Likewise, the folded `if sizeof(T) == 4` looks like [I0307] in one instance. **It is advice that stops the code compiling if followed**.

**The line is soundness.** These two are not reported while `Sema_ctx.is_instantiating()` is true. That covers resolving the type arguments (`inst_site`) and analysing the body from the pending queue (`in_generic_instance`). Only the latter catches a diagnostic inside the body.

**A missed finding is the cost accepted.** Reporting what is redundant in every instance would need machinery to pool diagnostics across instances. No advice is safer than wrong advice.

**An error that keeps an instance's code right is still given there.** Three such values are refused in an instance whose type argument they do not fit. They are a literal (`y = 300` with `T = U8`), a constant operand (`a + 1000`) and a shift amount. Silent, they change the value: the `U8` instance stores 44. Such an error does depend on the type argument, so the rule above would drop it. It is not advice, though, and the instance has no other way to be right. The error names its instance as the next section says, and other instances are not affected (`literal.kspl`, `binary.kspl`).

**The import an extension method requires is a third case, and an error rather than advice.** That rule is "A file using an extension method imports its defining file" in [`DESIGN-compiler.md`](DESIGN-compiler.md). Inside the body the receiver can be the type argument's. A generic cannot import every file that serves its bound: `put<|W, T: Formattable|>` in `std/lang` reaches each type's `fmt` wherever its `impl` stands. The ledger is still asked, so a hit marks the template file's import used for [I0401].

## An error in a generic's body names its instantiation

**A generic's body is checked once per instantiation, so an error there can come from the caller's type argument.** So the error carries one Note per instantiation it stands in, innermost first, up to the caller's own line (`instance_notes` in `sema/session/instance_error.kspl`). Each Note names the instance and the line that asked for it (`in 'app.smaller<|app.Pt|>', instantiated at app.kspl:8:12`).

* **It stands at your own line, not the generic's.** The report goes out to the first of those lines in the package being compiled, and the first Note names the generic's line (`report_in_instance`). In the editor it goes out to the open file, whose marks are all that an editor is sent.
* **The first to ask is named.** A body is queued once (`queue_fn_body`). Its record keeps what asked for it and which body was being analysed then (`Pending_inst.site` / `from`).
* **A method is named by its first call.** Its body is queued with its type, whose first place is often a line of the library. The first call takes that place's part (`note_first_call` in `sema/decl/mono_queue.kspl`).
* **A type's instance is named as well.** A field or a variant of a generic type can be wrong for one argument (the elements of `I32[2][]`). `Generic_state.making` holds the instances being filled in, each with the type that asked for it.
* **Once per error.** An error in a body is reported once whichever instance finds it ("error in an instance" in `report_core`), so the Notes are the first instance's.

## The pass/fail verdict is checked apart from each diagnostic

**It is not enough that each diagnostic fires.** The step that turns findings into a failed build, the Makefile's `lint` target, needs a check of its own.

**`make lint` analyses entry points, and code unreachable from them is not analysed.** A generic is analysed only once instantiated, so every source holding `fn main` is an entry point. Which sources, and what `make test-lint-gate` checks, are in "What each platform runs" in [`docs/SPEC-gates.md`](../../docs/SPEC-gates.md).

**A severity and a CI policy are different things**: Hint does not stop the user's build, but findings left standing bury each new one. So the gate requires zero at Hint and above.

**A skip is reported**, never passed silently (the caution under "The shape of a per-item pass/fail line" in [`docs/SPEC-gates.md`](../../docs/SPEC-gates.md)).

**A reproduction test is added only after it is seen to fail on the broken code.** One never seen failing checks nothing.

## A type check covers every declared type

**`check_infinite_size_types` in `sema/decl/layout.kspl` refuses a struct that contains itself. It measures every declared `struct` / `enum`, used or not.** Narrowed to the types whose size was needed, a type named only by a local, a parameter or a field slips through. The user then gets the C compiler's incomplete-type error ("Failing fast through an exception or an ICE" in [`DESIGN-compiler.md`](DESIGN-compiler.md)).

Caution: **Call this check inside Sema.** Later, `ksplc lint` would never report it. A cyclic type would first hit one of Lower's depth ceilings, whose cut-off has no position.

**This sweep does not report a too-deep but non-cyclic chain.** The layer that needs the size or the code refuses it. Reported here first, the later ceilings (`MAX_ARC_EMIT_DEPTH` in `lower/arc.kspl` and the like) would never be hit.

**Three walks follow a value's parts**, at the owning positions of the chapter "The rules for implementing ARC" in [`DESIGN-lower.md`](DESIGN-lower.md). They are the size in `sema/decl/layout.kspl`, and the ARC contents and the structural markers in `sema/type/arc.kspl`. They run in no guaranteed order, so each cuts cycles itself.

## The static-initializer check is applied to both `var` and `const`

**A global's starting value must be computable before the program runs, for `var` and `const` alike**: both become file-scope initializers in the generated C. **Sema decides each top-level initializer once, and Lower and both backends follow that decision** (`check_static_initializer` in `sema/body/static_init.kspl`). Each part of an initializer falls into one of three classes:

| Class | What it is | What the later stages do |
| :-- | :-- | :-- |
| A folded value | A node whose type is an integer, `Bool`, character, scalar enum or float, and which folds | Both backends write the value recorded in `Static_state.values`. Lower leaves the node alone |
| A shape | A compound literal, a string, `null`, a function, a variant or a trait value. A fixed address, a slice over an array, a pointer cast and a constant of a shape count too | Each backend writes it as it stands. A conditional with a folded condition is the branch it picks (`Static_state.picks`), which Lower puts in its place |
| Refused | Anything else | ksplc reports it with its own message |

**No later stage decides again.** A second copy of the rule in Lower or a backend would disagree, and stop the C compiler or LLVM with zero diagnostics (Principle 2). So a shape is in the table only when both backends write it; anything else reaching a backend is an ICE.

**What is refused, and why:**

* **A run-time computation** (a call, a dereference, a variable's value) reports `top-level variable initializer is not a compile-time constant`.
* **A read of a part of another value** (an element, a field, a slice's `.len`) has its own message, even from a `const`. C99 has no constant expression that reads one.
* **An address reached through a pointer or a computed index** reports that only a fixed address can be taken. `is_static_place` decides which addresses are fixed, and genllvm's constant `getelementptr` writes exactly those.
* **Any other scalar that does not fold**, such as a comparison of two addresses, reports that it cannot stand there.

Caution: **Folding where a constant is used does not cover this.** A `pub const X: I32 = f();` that nothing uses is never folded there. Only this check sees it.

**Follow a constant's references**, or the cycle `const A = B; const B = A;` slips through. **The value check sits here for the same reason** (`fold_static`): an overflow or a division by zero is reported, used or not.

**Fold quietly first, then report by folding again.** The quiet fold tells "not a constant" from an overflow. Only an overflow, a division by zero or a cut chain is folded again loudly, so one reporting point names the failing step.

**Each constant is folded once, and its value is kept** (`Static_state.ints` and `.floats`), or `const C2 = C1 + C1` chains cost 2^n. A kept value carries its fold's depth, so the limit cuts the same chains. **A value is kept only for one typing state** (`Static_state.epoch`).

Note: **An unsigned wrap is not an overflow**: `U8::255 + U8::1` is 0, `mod 2^8`, as docs/SPEC-programming-language.md §6.8 says.

## Each depth limit is set by what breaks first

**ksplc has several depth limits, and each guards against a different breakdown.** So each keeps its own value: do not borrow one limit's value or owner for another.

| The ceiling | What it guards | How it breaks down |
| :-- | :-- | :-- |
| KSPEG's parse depth (`lib/kspeg/rule.kspl`) | the parser's own native stack | a crash on a deep expression |
| the AST's copying / validation / walking (`base/ast.kspl`) | each walk's recursion | the same |
| the type chain, the alias chain, the layout, the monomorphization | each layer's mutual recursion | the same |
| the method table's chain (`MAX_METHOD_CHAIN_DEPTH` in `sema/decl/mono_queue.kspl`) | **the instantiation queue** | it never returns, with no diagnostic |
| the constant folding (`MAX_CONSTEXPR_DEPTH` in `sema/decl/eval.kspl`) | the folding's recursion and the translation time | a crash, or no return, at the declaration count × the depth |
| block nesting (`MAX_BLOCK_NESTING` in `sema/body/stmt.kspl`) | **the C backend's output** | the generated C exceeds the C compiler's bracket-depth limit |
| the zero initializer's braces (`MAX_ZERO_INIT_BRACES` in `gen/c/ctx.kspl`) | **the C backend's output** | the same |

**The method table's limit cannot be replaced by call depth.** The instantiation queue (`Mono_state.pending_methods`) resets `mono_depth` per item, while a chain of methods returning a deeper self advances ("Where the instantiation queue is drained" in [`DESIGN-sema.md`](DESIGN-sema.md)). **Do not set it to `MAX_MONO_DEPTH`** (128): each level builds a whole method table, so at 128 a runaway looks like a hang.

**Return the cut-off apart from `not_constant`** (`Sema_error.nesting_too_deep`). Otherwise the quiet entry point (`eval_constexpr_quiet`) swallows it as "not a constant", and the user sees another diagnostic. Kept apart, the re-folding in `fold_static` (`sema/body/static_init.kspl`) reports the depth.

**A chain cut at the limit is one error, reported at the head of the fold that met it** (`report_cut_chain` in `sema/decl/eval.kspl`), as "Implementation limits" in [`../../docs/SPEC-programming-language.md`](../../docs/SPEC-programming-language.md) asks. Each constant down the chain is checked on its own, so the constants a reported cut went through are kept (`Resolving_state.cut_reported`). An array length taken from a cut chain names the depth too.

**A refused typedef (too deep, circular) is the unknown type** (`resolve_written_type` in `sema/decl/resolve.kspl`). As a type of its own, each use added a mismatch that hid the refusal. An alias whose chain ends in a refused one is refused with no second error.

**The bottom two exist for the C compiler.** Past them the generated C stops with `bracket nesting level exceeded` (clang's `-fbracket-depth` defaults to 256). The values sit well below 256: C's depth also counts parentheses, and MSVC and others have other limits. Block depth is read off the scope stack (`symtab.scope_stack.len`), which grows by one per block.

**A zero initializer's brace pairs are not one per type level**, nor can one `{0}` stand for them ("Genc (C99): the topological output order" in [`DESIGN-backends.md`](DESIGN-backends.md)). Each array level takes two (`zero_init_depth`). Set the limit above twice the guaranteed postfix depth. The diagnostic names the guaranteed depth, not the doubled value.

## Explanations come from the specification, and only codes have one

**`ksplc explain <code>` prints that code's section of [`SPEC-diagnostics.md`](SPEC-diagnostics.md), compiled into ksplc** (`ksplc/tools/explain.kspl`). An edit to the specification reaches the command on the next build, with no second copy (Principle 6). `ksplc/base/lint_codes.kspl` says which codes exist: an unregistered code is rejected before the text is searched.

**`ksplc explain` with no code lists the codes, from the specification's section headings**, so a code given a section is listed with no other edit.

**A code's start is refused rather than narrowing the list.** A search of the list's output already filters it (Principle 6), and a mistyped code must give an error.

**Only a warning, an information or a hint has an explanation, because only they carry a code** ("An error has no number" in [`SPEC-tools.md`](SPEC-tools.md)). So an error's message itself says what went wrong and what to write instead.

**The closing summary names the command and each code that came out, once** (`Diagnostic_counts.codes`, kept by `report_core`). A text nobody is told about goes unread. A clean run names no code, and the lint gate reads only the count line above it.

**The terminal view puts the explanation before its references**, and names the document once at the end (the layout is "1. Diagnostic codes, and the errors that have none" in [`SPEC-diagnostics.md`](SPEC-diagnostics.md)). **It is written for a model as much as for a person**: an agent asks for one section, and no pager is used.

**What is given up**: the executable carries the whole specification, and an edit to it rebuilds ksplc (it is in `KSPL_SRCS`). **The seed is not re-baked for an edit to the document alone**: only the seed's own binary keeps the older text, and nothing asks it.

## A line about the run goes to standard error

**Every line ksplc writes about its own run goes to standard error. Standard output holds only what the command was asked for.** The rule and its list are in [§2.3 of `SPEC-tools.md`](SPEC-tools.md#23-the-other-compiler-options).

* **A status line describes the run, not its product**: the summary, the closing line, `--stats`'s report, the folder `clean` emptied. `ksplc run script.kspl > out.txt` must not leave the compiler's lines in `out.txt`.
* **The summary counts the diagnostics written**, as the closing object does (`Written` in `base/diag.kspl`). The analysis's tally misses an error the parse or its desugaring stopped on, so a summary read from it left such a compile without one.
* **Under `--diagnostic-format=json`, standard error stays a stream of objects**: the summary and the closing line become one closing object (the next section).

Caution: **A reader taking the count from the text matches the head of the line (`Finished with `).** A message can say `error(s)` too.

## Diagnostics for a program are one JSON object per line

**For tools and AI agents, `--diagnostic-format=json` writes each diagnostic as one line of JSON as it is found** ([§2.11 of `SPEC-tools.md`](SPEC-tools.md#211-diagnostics-a-program-reads---diagnostic-format)). An agent reads the code, the place and the message as fields, not from prose a reworded message breaks.

* **A line per diagnostic, not one document at the end**, so a compile that dies midway leaves every earlier line readable.
* **One writer for both forms**: `print_diagnostic` in `base/diag.kspl` (and `print_unplaced`, for an error with no place) passes one place to the text or the JSON.
* **The place is the file as written**, since a byte offset would count the braces put in.
* **The run ends with a closing object** (`print_json_closing` in `base/diag.kspl`). A key no diagnostic has tells it apart, so a reader need not skip a fake diagnostic.
  * **Its counts are of the objects written**, not the analysis's tally, which misses an error the parse stopped on.
  * **A stream with no closing object ended early**, so a reader can tell a cut run from a clean one.
* **A syntax error is told apart by a key, not by a code.** A code family for syntax errors would let `off` silence one.
