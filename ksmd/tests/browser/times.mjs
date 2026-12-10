// Where a browser gate's seconds go: for each section, its wall seconds, its checks, and the part
// of the time the driver can name. A gate prints the slowest sections before its verdict, and
// writes every section to the file `KANSO_SECTION_TIMES` names (`sectionTimes`).
// Caution: **A time here is recorded and printed, never judged.** Nothing compares one with a
// constant, and no verdict reads one ("No fixed time bound in a test" in docs/SPEC-gates.md).
// A section starts where `verdict.part` is given a name (`drive.mjs`), and ends at the next one.
import fs from "fs";
import path from "path";

// The parts of a section's time that have a name. What is left is `rest`: the calls to the page
// that are no wait, the work in Node, and a wait a section wrote by hand.
//   tabs   a tab opened or closed, a page loaded, and the browser's start (`cdp.mjs`); for a
//          served tab, also the wait until the page is ready (`tab` in `served.mjs`)
//   wait   a wait for a state or a time: `until`, `waitFor`, `wait`, `settle`, `frames` (`drive.mjs`)
//   quiet  the wait after each key or press until the page is quiet (`quiet` in `drive.mjs`)
const KINDS = ["tabs", "wait", "quiet"];
// How many sections the gate's log shows; the file holds them all.
const SHOWN = 15;
// The time before a script names its first section: the browser's start and the page's first load.
const BEFORE = "(before the first section)";

const rows = new Map();
let row = null;
let since = performance.now();
// The named parts that are open now. **Only the outermost counts**, so a wait inside a tab's
// opening is not counted twice, and the parts never add up to more than the section.
let depth = 0;
let outer = "";
let from = 0;

// Starts the section `name`; the one before it ends here. A name given again goes on with its row.
export function section(name) {
  const now = performance.now();
  if (row !== null) row.wall += now - since;
  since = now;
  row = rows.get(name);
  if (row === undefined) {
    row = { name, wall: 0, checks: 0, tabs: 0, wait: 0, quiet: 0 };
    rows.set(name, row);
  }
}
section(BEFORE);

// One check of the section that runs now.
export function checked() {
  row.checks += 1;
}

// Runs `run`, and counts its time as `kind` in the section that runs when it ends.
export async function spent(kind, run) {
  if (depth === 0) {
    outer = kind;
    from = performance.now();
  }
  depth += 1;
  try {
    return await run();
  } finally {
    depth -= 1;
    if (depth === 0) row[outer] += performance.now() - from;
  }
}

const seconds = (ms) => (ms / 1000).toFixed(1);

function line(r) {
  const rest = Math.max(0, r.wall - r.tabs - r.wait - r.quiet);
  return `#   ${seconds(r.wall).padStart(6)}s  ${String(r.checks).padStart(4)} checks  ` +
    `tabs ${seconds(r.tabs).padStart(5)}  wait ${seconds(r.wait).padStart(5)}  ` +
    `quiet ${seconds(r.quiet).padStart(5)}  rest ${seconds(rest).padStart(5)}  ${r.name}`;
}

// Prints the slowest sections and the total, and writes every section to the file that
// `KANSO_SECTION_TIMES` names, where it names one. Call it once, before the verdict's line.
// **It fails nothing**: a file that cannot be written gives a `NOTE:` line.
export function sectionTimes() {
  section(BEFORE);
  const all = [...rows.values()].filter((r) => r.name !== BEFORE || r.wall >= 50)
    .sort((a, b) => b.wall - a.wall);
  const sum = (key) => all.reduce((n, r) => n + r[key], 0);
  const head = (shown) => `# section seconds, slowest first (${shown}; tabs, wait and quiet are ` +
    "parts of a section's seconds, and rest is what is left):";
  const total = `# section wall total: ${seconds(sum("wall"))}s, ${sum("checks")} checks in ` +
    `${all.length} sections (${KINDS.map((k) => `${k} ${seconds(sum(k))}s`).join(", ")})`;
  const file = process.env.KANSO_SECTION_TIMES;
  const few = all.length > SHOWN;
  console.log(head(few ? `the ${SHOWN} slowest of ${all.length}` : `all ${all.length}`));
  for (const r of all.slice(0, SHOWN)) console.log(line(r));
  console.log(total);
  if (!file) return;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, [head(`all ${all.length}`), ...all.map(line), total, ""].join("\n"));
    if (few) console.log(`# every section's seconds: ${file}`);
  } catch (e) {
    console.log(`NOTE: the sections' seconds could not be written to ${file}: ${e.message}`);
  }
}
