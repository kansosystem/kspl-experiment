// A browser window's place and size: set once as the page loads, and reported where it settles.
// ksmd's page and kspanel's page each take this file; the program keeps the place between runs
// (`lib/kssrv/place.kspl`). The reasons are "A window opens where it was left" in
// `lib/kssrv/docs/DESIGN-local.md`.
// **A window of the browser's own takes `resizeTo` and `moveTo` from its page**, and the browser
// keeps it on a screen. A tab takes neither, so in a tab this changes nothing.
"use strict";

// `bounds` holds `width` and `height` where a size is asked, `x` and `y` where a place is.
// `report(at)` hears each place the window settles at, as { x, y, width, height }; null hears
// none. It runs once per page: a stream or a request that comes again must not undo the
// person's own resizing.
let kssrvPlaced = false;
function kssrvPlace(bounds, report) {
  if (kssrvPlaced) return;
  kssrvPlaced = true;
  // Caution: **Resize first, then move.** A window still at the browser's size can be too tall
  // for the place asked. The browser then pulls it up to keep it on the screen.
  if (bounds && "width" in bounds) resizeTo(bounds.width, bounds.height);
  if (bounds && "x" in bounds) moveTo(bounds.x, bounds.y);
  if (!report) return;
  let last = "";
  const tell = () => {
    const at = { x: screenX, y: screenY, width: outerWidth, height: outerHeight };
    const key = JSON.stringify(at);
    if (key === last) return;
    last = key;
    report(at);
  };
  // A drag reports once: half a second after the last resize. No event tells of a move, so the
  // place is read every second, and a report goes only on a change; and once more as the page goes.
  let settle = 0;
  addEventListener("resize", () => {
    clearTimeout(settle);
    settle = setTimeout(tell, 500);
  });
  setInterval(tell, 1000);
  addEventListener("pagehide", tell);
  // The place the window opened at counts as reported, so a run that moves nothing writes nothing.
  last = JSON.stringify({ x: screenX, y: screenY, width: outerWidth, height: outerHeight });
}
