// A diagram: Insert, Diagram, its tools that draw shapes and the arrows between them, moving a
// shape with its arrows, a group carrying what it holds, a shape's words, Delete and undo. Each is
// driven through the browser's own input events, as `main.mjs` drives the rest, and checked by the
// saved source.
// `diagrams(t)` takes the driver's calls and `main.mjs`'s helpers, and returns its sections.
import { CTRL, H, check } from "./drive.mjs";


export function diagrams({ page, js, settle, press, type, click, menu, load, saves, source }) {
  // A place in the diagram's own pixels, on the page.
  const at = async (x, y) => {
    const [left, top] = await js("(() => { const r = document.querySelector('#doc .diagram svg')" +
      ".getBoundingClientRect(); return [r.left, r.top]; })()");
    return [left + x, top + y];
  };
  const mouse = (type, [x, y], buttons = 0, more = {}) =>
    page("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons, clickCount: 1, ...more });
  // A press at one place in the diagram, a move to another in steps, and a release there.
  async function dragIn(x0, y0, x1, y1) {
    const a = await at(x0, y0);
    const b = await at(x1, y1);
    await mouse("mousePressed", a, 1);
    for (const t of [0.25, 0.5, 0.75, 1]) {
      await mouse("mouseMoved", [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], 1);
    }
    await mouse("mouseReleased", b);
    await settle();
  }
  async function pressIn(x, y) {
    const p = await at(x, y);
    await mouse("mousePressed", p, 1);
    await mouse("mouseReleased", p);
    await settle();
  }
  // Two presses as a double-click's: they carry times 0.1 s apart, however slow the machine is.
  async function pressTwice(x, y) {
    const now = Date.now() / 1000;
    for (const timestamp of [now, now + 0.1]) {
      const p = await at(x, y);
      await mouse("mousePressed", p, 1, { timestamp });
      await mouse("mouseReleased", p, 0, { timestamp });
      await settle();
    }
  }
  // The diagram's lines in the saved source, without its opening and closing lines.
  const parts = async () => {
    const lines = (await source()).split("\n");
    const from = lines.findIndex((l) => l.startsWith(":::diagram"));
    return lines.slice(from + 1, lines.indexOf(":::", from)).join("|");
  };

  return {
    async diagram() {
      await load(`${H}Intro\n`);
      await click("#doc p");
      await menu("diagram");
      check(/:::diagram size="800,400"\n:::\n/.test(await source()), "Insert, Diagram puts an empty diagram in",
        await source());
      await click("#doc .diagram");
      await menu("pic-box");
      await dragIn(40, 40, 200, 120);
      await click("#doc .diagram");
      await menu("pic-box");
      await pressIn(400, 200);
      check(await parts() === 'box id="s1" at="40,40" size="160,80"|box id="s2" at="400,200" size="160,80"',
        "the Box tool draws a box by a drag, and one of its own size by a press", await parts());
      await click("#doc .diagram");
      await menu("pic-arrow");
      await dragIn(100, 80, 470, 240);
      check((await parts()).endsWith('|arrow from="s1" to="s2"'), "the Arrow tool joins the two shapes it is dragged between",
        await parts());
      await dragIn(470, 240, 570, 270);
      check((await parts()).includes('box id="s2" at="500,230"') && (await parts()).endsWith('arrow from="s1" to="s2"'),
        "a moved box keeps its arrow", await parts());
      // Two presses on a shape write its words; Ctrl+Enter takes them.
      await pressTwice(100, 80);
      check(await js("document.activeElement.classList.contains('diagram-text')"),
        "a second press on a shape opens a box for its words");
      await type("MENU");
      await press("Enter");
      await type("1.SET");
      await press("Enter", CTRL);
      check((await parts()).includes('box id="s1" at="40,40" size="160,80" text="MENU\\n1.SET"'),
        "its words take the lines typed", await parts());
      // A drag the browser takes away, as for a swipe that scrolls, moves nothing.
      const before = await parts();
      await mouse("mousePressed", await at(100, 80), 1);
      await mouse("mouseMoved", await at(200, 180), 1);
      await js("document.querySelector('#doc .diagram svg').dispatchEvent(" +
        "new PointerEvent('pointercancel', { bubbles: true })), 0");
      await mouse("mouseMoved", await at(220, 200));
      await mouse("mouseReleased", await at(220, 200));
      await settle();
      check(await parts() === before, "a shape's drag that the browser cancels moves nothing", await parts());
      // A tab in the words, as a spreadsheet's copy has, becomes spaces.
      await pressTwice(100, 80);
      await js("document.activeElement.value = 'MENU\\t1', 0");
      await press("Enter", CTRL);
      check((await parts()).includes('text="MENU    1"'), "a tab in a shape's words becomes spaces", await parts());
      await press("z", CTRL);
      await pressIn(100, 80);
      await menu("pic-mono");
      check((await parts()).includes('text="MENU\\n1.SET" font="mono"'), "Mono gives them a fixed-width font",
        await parts());
      await pressIn(560, 250);
      await press("Delete");
      check(await parts() === 'box id="s1" at="40,40" size="160,80" text="MENU\\n1.SET" font="mono"',
        "Delete takes the chosen box away, and its arrow with it", await parts());
      await press("z", CTRL);
      check((await parts()).endsWith('arrow from="s1" to="s2"'), "one undo brings both back", await parts());
      // A group carries the shapes it holds whole.
      await load(`${H}:::diagram size="600,300"\ngroup id="g" at="20,20" size="300,200"\n` +
        'box id="a" at="40,60" size="100,60"\n:::\n');
      await dragIn(250, 190, 300, 210);
      await saves("a moved group carries the box inside it", `${H}:::diagram size="600,300"\n` +
        'group id="g" at="70,40" size="300,200"\nbox id="a" at="90,80" size="100,60"\n:::\n');
      check(await js("document.querySelectorAll('#doc .diagram svg [data-fig]').length") === 2,
        "the page draws each shape");
    },

    // The box for a shape's words leaves the keys with the shape, or where a press went.
    async wordsLeft() {
      const shape = (words) => `${H}above\n\n:::diagram size="400,200"\nbox id="a" at="40,40" size="100,60" text="${words}"\n:::\n`;
      const written = async (words) => {
        await load(shape("One"));
        await pressTwice(80, 70);
        await type(words);
      };
      const none = shape("One").replace(/box.*\n/, "");
      for (const [what, words, keys] of [["Esc", "Two", ["Escape"]], ["Ctrl+Enter", "", ["Enter", CTRL]]]) {
        await written(words);
        await press(...keys);
        await press("Delete");
        check(await source() === none, `after ${what} in a shape's words, Delete takes the shape away`,
          JSON.stringify(await source()));
      }
      await written("Two");
      await click("#doc p");
      await type("X");
      check(await source() === shape("Two").replace("above", "aboveX"), "a press in a paragraph takes a shape's words, " +
        "and what is typed next goes there", JSON.stringify(await source()));
    },

    // An arrow's bends, and a shape's and the area's size, each by its handle. The dot that adds a
    // bend stands where a person presses twice for the arrow's words, and such a press still opens them.
    async handles() {
      const joined = (more, a = "100,60", size = "600,300") => `${H}:::diagram size="${size}"\nbox id="a" at="40,100" ` +
        `size="${a}"\nbox id="b" at="400,100" size="100,60"\narrow from="a" to="b"${more}\n:::\n`;
      await load(joined(""));
      await pressIn(200, 130);
      await dragIn(270, 130, 270, 40);
      await saves("a chosen arrow is bent by the dot halfway along it", joined(' via="270,40"'));
      await dragIn(270, 40, 300, 60);
      await saves("a bend moves by a drag", joined(' via="300,60"'));
      await pressTwice(300, 60);
      await saves("two presses on a bend take it away", joined(""));
      await press("Escape");
      await pressTwice(270, 130);
      await type("yes");
      await press("Enter", CTRL);
      await saves("two presses on an arrow's middle open its words", joined(' text="yes"'));
      await load(joined(""));
      await pressIn(90, 130);
      await dragIn(139, 159, 169, 179);
      await saves("a shape takes its size from its corner", joined("", "130,80"));
      await dragIn(595, 295, 100, 100);
      await saves("the area shrinks as far as its shapes let it", joined("", "130,80", "500,180"));
    },

    // Another program writes above a chosen shape: the keys still act on that shape. Delete took the
    // whole diagram away.
    async chosenKept() {
      for (const [what, figure, spot, mine] of [
        ["shape", ':::diagram size="400,150"\nbox id="a" at="20,40" size="60,40"\nbox id="b" at="110,40" size="60,40"\n:::\n',
          "[data-fig='0'] rect", /box id="a".*\n/],
        ["drawn rectangle", ':::table name="t"\n| "a" | "n" |\n| "x" | 1 |\n:::\n\n:::chart table="t" kind="bar" labels="a" ' +
          'values="n"\ndraw shape="rect" from="100,40" to="180,100"\n:::\n', ".drawing rect", /draw .*\n/]]) {
        await load(`${H}one\n\n${figure}`);
        const p = await js(`(() => { const e = document.querySelector("#doc ${spot}"); e.scrollIntoView({ block: "center" });
          const r = e.getBoundingClientRect(); return [r.left + 1, r.top + r.height / 2]; })()`);
        await mouse("mousePressed", p, 1);
        await mouse("mouseReleased", p);
        await settle();
        await js(`ksmd.load(${JSON.stringify(`${H}zero\n\none\n\n${figure}`)}, true)`);
        await settle();
        await press("Delete");
        await saves(`Delete takes the chosen ${what} alone, after another program wrote above it`,
          `${H}zero\n\none\n\n${figure}`.replace(mine, ""));
      }
    },

    // A change to the document lets a chosen shape go, on the page too: Delete then took a letter
    // of the text, with the shape still drawn as chosen.
    async shapeLetGo() {
      await load(`${H}above\n\n:::diagram size="400,200"\nbox id="a" at="40,40" size="100,60" text="One"\n:::\n`);
      await click("#doc p");
      await type("X");
      await pressIn(80, 70);
      await press("z", CTRL);
      check(await js("document.querySelectorAll('#doc .dg-chosen').length") === 0, "an undo in the text lets a chosen shape go");
    },

    // A change elsewhere lets a picked tool go: a drag of a shape then drew a new box over it.
    async toolLetGo() {
      const drawn = (at) => `${H}above\n\n:::diagram size="400,200"\nbox id="a" at="${at}" size="100,60" text="One"\n:::\n`;
      await load(drawn("40,40"));
      await click("#doc .diagram");
      await menu("pic-box");
      await click("#doc p");
      await press("End");
      await type("X");
      await dragIn(80, 70, 120, 110);
      await saves("a diagram's tool goes with an edit of the text", drawn("80,80").replace("above", "aboveX"));
      await load(drawn("40,40"));
      await pressIn(80, 70);
      await click("#doc p");
      await dragIn(80, 70, 120, 110);
      await saves("a shape pressed, left and dragged at once moves", drawn("80,80"));
      const chart = (draw) => `${H}above\n\n:::table name="t"\n| "a" | "n" |\n| "x" | 1 |\n:::\n\n` +
        `:::chart table="t" kind="bar" labels="a" values="n"\n${draw}:::\n`;
      await load(chart('draw shape="rect" from="100,40" to="180,100"\n'));
      await click("#doc .chart");
      await menu("pic-line");
      await click("#doc p");
      await press("End");
      await type("X");
      check(await js("document.querySelectorAll('.drawing-now').length") === 0, "and so does a chart's");
    },

    // Words over a line or a chart stand on a ground, from the moment the document opens.
    async groundsAtOpening() {
      const width = (at) => js(`Array.from(document.querySelectorAll('${at}'), (r) => r.getBBox().width)[0] || 0`);
      await load(`${H}:::diagram size="600,300"\nbox id="a" at="40,60" size="100,60"\nbox id="b" at="320,60" size="100,60"\n` +
        'arrow from="a" to="b" text="pressed"\n:::\n');
      check(await width("#doc .dg-label-ground") > 20, "an arrow's words stand on a ground at opening",
        await width("#doc .dg-label-ground"));
      await load(`${H}:::table name="t"\n| "a" | "b" |\n| "x" | 1 |\n:::\n\n:::chart table="t" kind="bar" labels="a" ` +
        'values="b"\ndraw shape="rect" from="40,40" to="200,90" text="pressed"\n:::\n');
      check(await width("#doc .drawing rect:nth-child(2)") > 20, "so do the words drawn over a chart",
        await width("#doc .drawing rect:nth-child(2)"));
    },
  };
}
