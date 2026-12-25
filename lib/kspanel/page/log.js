// A log of a kspanel window's page: lines of text that keep coming, with the newest in sight.
// **The lines stand in blocks of `BLOCK_LINES`, each one text node.** The browser lays out and
// paints only the blocks in sight (`content-visibility` in kspanel.css). Every line is still in the
// page, so the mouse selects across them, a copy takes them, and the browser's search finds them.
// **The view follows the newest line while it stands at the bottom.** Once the person scrolls
// up it stays where they read, and follows again when they come back to the bottom.
// The members are set in lib/kspanel/docs/SPEC-page.md, and the reasons in lib/kspanel/docs/DESIGN-gui.md.

const BLOCK_LINES = 256;
// How near the bottom still counts as at the bottom [CSS pixels]: a scroll position can be a
// fraction of a pixel short of the end.
const NEAR_END = 2;
// A line this young does not count as below the view [ms]. The browser moves the view to the end
// smoothly, and to where the end stood at the key or the wheel, while new lines put it lower.
const LATE_MS = 500;

export function makeLog(one, tools) {
  const id = one.id;
  const el = tools.element("div", "log");
  // It takes the keyboard's focus, so the arrow keys and Page Up scroll it.
  el.tabIndex = 0;
  el.setAttribute("role", "log");
  // A log that flows would have a screen reader speak without end; the person reads it by
  // moving into it.
  el.setAttribute("aria-live", "off");
  // Each block: { el, text, sizes }, `sizes` holding each line's length with its line break.
  let blocks = [];
  let following = true;
  // One line's height [CSS pixels], which the page's look fixes; read once the log is shown.
  let lineHeight = 0;

  // The lines that came within `LATE_MS`: { at, height } for each arrival.
  let late = [];
  const young = () => late.filter((some) => performance.now() - some.at < LATE_MS);
  // Where the view stood last.
  let top = 0;
  // Where the page itself last put the view. **A scroll event that finds the view there is the
  // page's own, and says nothing of the person.** The event comes a frame after the scroll, and
  // the log's room can change in between: read then, a log that follows looked scrolled up.
  let own = -1;
  const toEnd = () => {
    el.scrollTop = el.scrollHeight;
    own = el.scrollTop;
    top = own;
  };
  el.addEventListener("scroll", () => {
    if (el.scrollTop === own) return;
    own = -1;
    // **Only a view that moves down comes back to the end.** One that a person scrolls up leaves
    // it, however many lines arrive.
    const room = el.scrollTop > top ? young().reduce((sum, some) => sum + some.height, 0) : 0;
    top = el.scrollTop;
    following = el.scrollHeight - top - el.clientHeight <= NEAR_END + room;
    if (following) toEnd();
  });
  // A window that changes its size moves the bottom; a log that follows stays there.
  new ResizeObserver(() => {
    if (following) toEnd();
  }).observe(el);

  // A block's height is set, so a block out of sight takes its room without being laid out.
  function size(block) {
    if (lineHeight === 0) lineHeight = parseFloat(getComputedStyle(el).lineHeight) || 0;
    if (lineHeight > 0) block.el.style.height = `${block.sizes.length * lineHeight}px`;
  }

  function append(lines) {
    let at = 0;
    while (at < lines.length) {
      let block = blocks[blocks.length - 1];
      if (!block || block.sizes.length === BLOCK_LINES) {
        block = { el: tools.element("div", "log-block"), text: document.createTextNode(""), sizes: [] };
        block.el.append(block.text);
        el.append(block.el);
        blocks.push(block);
      }
      const some = lines.slice(at, at + BLOCK_LINES - block.sizes.length);
      at += some.length;
      // Every line ends with a line break, so an empty line still takes a line.
      block.text.appendData(some.map((line) => `${line}\n`).join(""));
      for (const line of some) block.sizes.push(line.length + 1);
      size(block);
    }
  }

  // Takes `count` lines off the top. A person who reads further down keeps their place.
  function drop(count) {
    const before = el.scrollHeight;
    while (count > 0 && blocks.length > 0) {
      const block = blocks[0];
      if (count >= block.sizes.length) {
        count -= block.sizes.length;
        block.el.remove();
        blocks.shift();
        continue;
      }
      const gone = block.sizes.splice(0, count);
      block.text.deleteData(0, gone.reduce((sum, length) => sum + length, 0));
      size(block);
      count = 0;
    }
    if (following) return;
    el.scrollTop -= before - el.scrollHeight;
    top = el.scrollTop;
  }

  function take(change) {
    if (change.reset) {
      el.replaceChildren();
      blocks = [];
      following = true;
    }
    if (change.drop) drop(change.drop);
    if (change.lines) {
      append(change.lines);
      late = [...young(), { at: performance.now(), height: change.lines.length * lineHeight }];
    }
    if (following) toEnd();
    // The lines are in the page: the program can send the next piece.
    if (change.more) tools.send(id, "more");
  }

  return { el, says: el, take };
}
