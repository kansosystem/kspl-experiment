# ==========================================
# The self-test of the LLDB pretty printer, `../kspl_lldb.py` (no argument; `make test-pytools`).
#
# It builds `lldb_sample.kspl` with the compiler and checks the printer's names against its C,
# then runs the printer in LLDB on it.
# ==========================================
import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PRINTER = os.path.join(ROOT, "tools", "kspl_lldb.py")
sys.dont_write_bytecode = True  # an import leaves no `__pycache__` in the tree
sys.path.insert(0, os.path.dirname(PRINTER))
from kspl_lldb import (  # noqa: E402  (the path above comes first)
    C_NAME_SUFFIX, PANIC_STOPS, STD_ENUM_CASES, SUMMARY_PATTERNS, demangle, demangle_fn)

# Caution: **The mark for a failure is `FAIL`** (the source is the table in
# `tests/support/conventions_line.kspl`).
# `mk/ci.mk`'s summary picks up that spelling; spelt otherwise, the failure misses the summary.
# This runs outside any KSPL harness, so only the shape of a line is matched.

# Caution: **Take the samples from the generated C.** What rots is the compiler's names changing
# under this side, which a made-up sample cannot notice. `check_c` fails a sample the sample
# program's C does not hold.
DEMANGLE_CASES = [
    ("std_list_List_I32", "List<|I32|>"),
    ("std_map_Map_Slice_U8_Const_I32", "Map<|U8[], I32|>"),
    ("std_map_Map_entry_Slice_U8_Const_I32", "Map_entry<|U8[], I32|>"),
    ("Option_Slice_U8_Const", "U8[]?"),
    ("Option_U8_Ptr", "U8@?"),
    ("Option_std_map_Map_entry_Slice_U8_Const_I32_Ptr", "Map_entry<|U8[], I32|>@?"),
    ("Result_I32_tools_tests_lldb_sample_Made_err", "I32!Made_err"),
    ("tools_tests_lldb_sample_Shape", "Shape"),
    ("std_str_Str", "Str"),
    ("Slice_U8", "U8[]"),
    ("std_list_Hashable_Slice_U8_Const", "Hashable<|U8[]|>"),
]

DEMANGLE_FN_CASES = [
    ("kspl_std_lang_bounds_panic", "std.lang.bounds_panic"),
    ("kspl_priv_tools_tests_lldb_sample_stop_here", "priv tools_tests_lldb_sample_stop_here"),
]

SAMPLE = "tools/tests/lldb_sample.kspl"
SAMPLE_STOP = "kspl_priv_tools_tests_lldb_sample_stop_here"

# What `frame variable` shows in the sample's `main`, local by local. A compile to an executable
# keeps the enum `Shape`'s names in the debug information, so its case shows by name.
LLDB_WANTS = [
    ("list", ("(List<|I32|>) len=2",)),
    ("map", ("(Map<|U8[], I32|>) entries=1",)),
    ("builder", ('(Str) "built"',)),
    ("cut", ('(Str) "',)),
    ("big", ("(List<|I32|>) len=10001, cap=16384 {",)),
    ("text", ('(U8[]) "hello"',)),
    ("_shape", ("(Shape) .square(side: 2)",)),
    ("_int", ("(Shape) .int(v: 7)",)),
    ("bad", ("(I32!Made_err) .err(.too_big)",)),
    ("good", ("(I32!Made_err) .ok(1)",)),
    ("_some_text", ('(U8[]?) .some("abc")',)),
    ("_no_text", ("(U8[]?) .none",)),
    ("_err", (".too_small",)),
    ("_shape_err", (".too_flat",)),
    ("_texts", ('(U8[][2]) {',)),
    ("_view", (".square(side: 2)",)),
]


class _Report:
    def __init__(self):
        self.bad = 0

    def check(self, name, ok, detail=""):
        if ok:
            print("pass " + name)
        else:
            print("FAIL " + name + ("\n       " + detail.replace("\n", "\n       ")
                                    if detail else ""))
            self.bad += 1

    def skip(self, name, why):
        print("SKIP " + name + ": " + why)


def _check_names(rep):
    for got_in, want in DEMANGLE_CASES:
        got = demangle(got_in)
        rep.check("demangle(%s)" % got_in, got == want, "got %r, want %r" % (got, want))
    for got_in, want in DEMANGLE_FN_CASES:
        got = demangle_fn(got_in)
        rep.check("demangle_fn(%s)" % got_in, got == want, "got %r, want %r" % (got, want))


# The structs a C file defines, each with its fields and, for an enum, its payload's cases.
def _c_structs(c_text):
    out = {}
    for m in re.finditer(r'^struct (\w+) \{\n(.*?)^\};', c_text, re.M | re.S):
        fields, cases, depth = [], [], 0
        for line in m.group(2).splitlines():
            s = line.strip()
            closes = s.startswith("}")
            if closes:
                depth -= 1
            name = re.search(r'(\w+)\s*(\[\w*\])?;$', s)
            if name and depth == 0:
                fields.append(name.group(1))
            elif name and closes and depth == 1:
                cases.append(name.group(1))
            if s.endswith("{"):
                depth += 1
        out[m.group(1)] = (fields, cases)
    return out


def check_c(rep, c_text):
    structs = _c_structs(c_text)
    typedefs = set(re.findall(r'^typedef [\w ]+? (\w+);', c_text, re.M))
    for got_in, _want in DEMANGLE_CASES:
        rep.check("the sample's C holds the type %s" % got_in, got_in in typedefs | set(structs))
    for fn, pattern, needs in SUMMARY_PATTERNS:
        if fn == "kspl_ast_node_summary":
            continue
        hits = [n for n in structs if re.match(pattern, n)]
        wrong = [n for n in hits
                 if structs[n][0] != ["data"] and  # an array of them, which the summary tells apart
                 not any(all(f in structs[n][0] for f in alt) for alt in needs)]
        rep.check("%s's pattern matches the sample's C, every match with the fields %s"
                  % (fn, " or ".join(", ".join(alt) for alt in needs)), hits and not wrong,
                  "matches: %s; without those fields: %s" % (hits, wrong))
    enums = {n: v for n, v in structs.items() if v[0] in (["tag"], ["tag", "payload"])}
    for generic, cases in STD_ENUM_CASES.items():
        names = [n for n in enums if n.startswith(generic + "_")]
        wrong = [n for n in names if not set(enums[n][1]) <= set(cases) or
                 any("kspl_%s_%s = %d," % (n, c, i) not in c_text for i, c in enumerate(cases))]
        rep.check("every %s in the sample's C has the cases %s, in that order"
                  % (generic, " ".join(cases)), names and not wrong, "wrong: %s" % wrong)
    for name, cases in (("tools_tests_lldb_sample_Shape", ("circle", "square", "dot")),
                        ("tools_tests_lldb_sample_Made_err", ("too_big", "too_small"))):
        missing = [c for i, c in enumerate(cases) if "kspl_%s_%s = %d," % (name, c, i)
                   not in c_text]
        rep.check("the enumerators of %s are named kspl_<type>_<case>" % name, not missing,
                  "missing: %s" % missing)
        # A name given by a `typedef` alone is left out of what `-g` writes.
        rep.check("the enum of %s has a name of its own" % name,
                  "enum __k_tag_%s {" % name in c_text)
    rep.check("an enum's payload holds one member per case with a payload",
              enums.get("tools_tests_lldb_sample_Shape", ([], []))[1] ==
              ["circle", "square", "int" + C_NAME_SUFFIX],
              repr(enums.get("tools_tests_lldb_sample_Shape")))
    rep.check("a trait value is obj and vtable", structs.get("Writer", ([],))[0] ==
              ["obj", "vtable"], repr(structs.get("Writer")))
    rep.check("a vtable's symbol is kspl_vtable_impl_<type>_<trait>",
              "kspl_vtable_impl_std_str_Str_Writer" in c_text)
    for stop in PANIC_STOPS:
        rep.check("the panic stop %s is a function in the C" % stop,
                  re.search(r'\bvoid %s\(' % stop, c_text) is not None)
    rep.check("the sample's stop %s is a function in the C" % SAMPLE_STOP,
              re.search(r'\b%s\(I32 value\) \{' % SAMPLE_STOP, c_text) is not None)


# `kspl_ast_node_summary` reads the compiler's own node, which the sample cannot hold.
def check_ast_node(rep, root):
    try:
        with open(os.path.join(root, "ksplc", "base", "ast.kspl"), encoding="utf-8") as f:
            src = f.read()
    except OSError as e:
        rep.skip("Ast_node holds the fields kspl_ast_node_summary reads", str(e))
        return
    m = re.search(r'^struct Ast_node\n((?:    .*\n|\n)+)', src, re.M)
    fields = re.findall(r'^    (\w+):', m.group(1), re.M) if m else []
    rep.check("Ast_node holds the fields kspl_ast_node_summary reads",
              "kind_id" in fields and "text" in fields, "fields: %s" % fields)


# Runs LLDB in batch mode, and gives back what it printed, or None after a timeout, said as a failure.
# **LLDB gets no input.** In batch mode, a process that stops for another reason than the commands
# expect leaves LLDB at its prompt, reading its input; with the caller's input left open it waited
# until the timeout, and nothing said why. A timeout now shows what LLDB had printed.
# **LLDB fetches no symbols from the network here**: a test must not wait on a server. Ubuntu's
# login shell sets `DEBUGINFOD_URLS`, and LLDB then asks one for libc's symbols as the sample loads.
def offline_env():
    return {k: v for k, v in os.environ.items() if k != "DEBUGINFOD_URLS"}


# **A timeout also shows the state of LLDB and the program it runs, taken before they are killed.**
# Into a pipe, LLDB holds its output back, so a hang showed nothing after `run`.
# **A timeout also shows the end of LLDB's own log**, each line with its thread: `api` on `lldb` is
# our callback or stop hook, and `dyld` or `break` on `intern-state` is a library loading.
def run_lldb(rep, what, args, log=None):
    with subprocess.Popen(args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, text=True, env=offline_env()) as proc:
        try:
            out, err = proc.communicate(timeout=120)
        except subprocess.TimeoutExpired:
            state = process_states()
            stacks = thread_stacks(proc.pid)
            proc.kill()
            out, err = proc.communicate()
            rep.check(what + " ends within 120 s", False,
                      (out + err)[-1500:] + "\nthe processes then:\n" + state +
                      "\nthe end of LLDB's log:\n" + _log_tail(log) +
                      "\nLLDB's threads then:\n" + stacks)
            return None
    return out + err


# **A timeout also shows each of LLDB's threads**, from a second LLDB attached to it. The log names
# only the last step logged; on WSL that was the list of libraries, and the wait left no line.
def thread_stacks(pid):
    try:
        got = subprocess.run(["lldb", "--batch", "--no-lldbinit", "-p", str(pid),
                              "-o", "thread backtrace all", "-o", "process detach"],
                             capture_output=True, text=True, timeout=60, env=offline_env())
    except (OSError, subprocess.SubprocessError) as e:
        return "no stacks: %s" % e
    lines = [ln[:200] for ln in (got.stdout + got.stderr).splitlines()
             if "thread #" in ln or "frame #" in ln or "error" in ln]
    return "\n".join(lines[:200]) or "no stacks: LLDB printed none"


def _log_tail(log):
    try:
        with open(log, encoding="utf-8", errors="replace") as f:
            return "".join(f.readlines()[-60:])
    except (OSError, TypeError) as e:
        return "no log: %s" % e


def process_states():
    """Each LLDB process and each run of the sample: its state and what it waits in, as `ps` says."""
    try:
        listed = subprocess.run(["ps", "-eo", "pid,ppid,stat,wchan:24,args"],
                                capture_output=True, text=True, timeout=10).stdout
    except (OSError, subprocess.SubprocessError) as e:
        return "ps could not run: %s" % e
    lines = listed.splitlines()
    me = str(os.getpid())
    return "\n".join(lines[:1] + [ln[:200] for ln in lines[1:] if "lldb" in ln and
                                   ln.split()[0] != me and "ps -eo" not in ln])


def check_lldb(rep, exe):
    # A container refuses to turn off address randomisation, and the launch would fail on it.
    log = os.path.join(os.path.dirname(exe), "lldb.log")
    base = ["lldb", "--batch", "--no-lldbinit",
            "-o", "log enable -T -n -f \"%s\" lldb api break dyld process script state" % log,
            "-o", "command script import \"%s\"" % PRINTER, "-o", "settings set target.disable-aslr false"]
    out = run_lldb(rep, "LLDB at the sample's stop",
                   base + ["-o", "breakpoint set -n " + SAMPLE_STOP, "-o", "run",
                           "-o", "up", "-o", "frame variable", "--", exe], log)
    if out is None:
        return
    if "stop reason" not in out:
        rep.skip("the printer shows the sample's values in LLDB",
                 "lldb cannot start a process here\n" + out[-800:])
        return
    rep.check("the printer loads in LLDB", "[Kanso] LLDB" in out and "error:" not in out,
              out[-1500:])
    for local, wants in LLDB_WANTS:
        line = next((ln for ln in out.splitlines() if re.search(r'\) %s = ' % local, ln)), "")
        rep.check("LLDB shows %s as %s" % (local, " or ".join(wants)),
                  any(w in line for w in wants),
                  "the line: %r" % line)
    out = run_lldb(rep, "LLDB at the panic",
                   base + ["-o", "run", "-o", "frame info", "--", exe, "panic"], log)
    if out is None:
        return
    rep.check("the panic stop fires on an index past the end", "Panic Intercepted" in out,
              out[-1500:])
    rep.check("the panic stop selects the user's frame",
              re.search(r'frame #\d+: .*main.* at lldb_sample\.kspl', out) is not None,
              out[-1500:])


def _selftest():
    rep = _Report()
    _check_names(rep)
    check_ast_node(rep, ROOT)
    exe_ext = ".exe" if os.name == "nt" else ""
    ksplc = os.path.join(ROOT, "out", "ksplc_stage1.exe")
    if not os.path.isfile(ksplc):
        rep.skip("the names against the sample's C", "no compiler at %s (run make)" % ksplc)
        return rep
    with tempfile.TemporaryDirectory() as tmp:
        exe = os.path.join(tmp, "lldb_sample" + exe_ext)
        built = subprocess.run([ksplc, "--cflags=-O0", SAMPLE, exe], cwd=ROOT,
                               capture_output=True, text=True, timeout=240)
        rep.check("the sample builds", built.returncode == 0, built.stdout + built.stderr)
        c_file = os.path.join(tmp, "lldb_sample.c")
        if built.returncode != 0 or not os.path.isfile(c_file):
            return rep
        with open(c_file, encoding="utf-8") as f:
            check_c(rep, f.read())
        if shutil.which("lldb") is None:
            rep.skip("the printer shows the sample's values in LLDB", "lldb is not installed")
        else:
            check_lldb(rep, exe)
    return rep


def selftest():
    rep = _selftest()
    if rep.bad:
        print("RESULT: SOME FAILED (%d)" % rep.bad)
        return 1
    print("RESULT: ALL PASS")
    return 0


# **With no argument it is the self-test**, as in `lib/ksai/tools/*.py`, so the gate running them
# together needs no branch per tool.
if __name__ == "__main__":
    sys.exit(selftest())
