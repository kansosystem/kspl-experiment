// An image of a kspanel window's page: the program's pixels on a canvas, enlarged with sharp edges.
// The canvas holds one canvas pixel for each pixel of the program, and the page's look enlarges it
// with no smoothing (`image-rendering: pixelated` in kspanel.css). The members are set in
// lib/kspanel/docs/SPEC-page.md.

// The bytes a base64 text spells.
function bytesOf(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function makeImage(one, tools) {
  // The canvas keeps its size inside a holder, so a holder that stretches does not bend it.
  const el = tools.element("div", "image");
  const canvas = tools.element("canvas");
  canvas.width = one.width;
  canvas.height = one.height;
  // Set through the element's style object, which the page's policy allows.
  canvas.style.width = `${one.width * one.scale}px`;
  canvas.style.height = `${one.height * one.scale}px`;
  canvas.setAttribute("role", "img");
  el.append(canvas);
  const pen = canvas.getContext("2d");
  const shown = pen.createImageData(one.width, one.height);
  const out = shown.data;
  // The colours of a mono image's 0 bits and 1 bits, each 0xRRGGBB.
  let colours = [0x000000, 0xffffff];

  function draw(bytes) {
    const pixels = one.width * one.height;
    if (one.format === "mono") {
      const rowBytes = Math.ceil(one.width / 8);
      for (let y = 0; y < one.height; y++) {
        for (let x = 0; x < one.width; x++) {
          const colour = colours[(bytes[y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1];
          const at = (y * one.width + x) * 4;
          out[at] = colour >> 16;
          out[at + 1] = (colour >> 8) & 0xff;
          out[at + 2] = colour & 0xff;
          out[at + 3] = 0xff;
        }
      }
    } else if (one.format === "rgb") {
      for (let i = 0; i < pixels; i++) {
        out[i * 4] = bytes[i * 3];
        out[i * 4 + 1] = bytes[i * 3 + 1];
        out[i * 4 + 2] = bytes[i * 3 + 2];
        out[i * 4 + 3] = 0xff;
      }
    } else {
      out.set(bytes.subarray(0, pixels * 4));
    }
    pen.putImageData(shown, 0, 0);
  }

  function take(change) {
    if ("colours" in change) colours = change.colours;
    if ("pixels" in change) draw(bytesOf(change.pixels));
  }

  // `picture` gives the canvas and the scale, for a copy of the picture as the window shows it.
  return { el, says: canvas, take, picture: () => ({ canvas, scale: one.scale }) };
}
