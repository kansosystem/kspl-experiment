// The clipboard of a kspanel window's page: it copies a text, or an image's picture, that the
// program names, and tells the program whether the copy arrived.
// **A browser allows a copy for a few seconds after the person pressed something**, and only
// while its window is in front. So the program asks from a press's function, and a copy the
// browser refuses is reported as such.
// **A picture is made here, as a PNG, from the canvas that shows it**: each pixel as a square of
// the image's scale, with sharp edges, as the window shows it, or of the scale the program asks.
// The members are set in lib/kspanel/docs/SPEC-page.md, and the reasons in lib/kspanel/docs/DESIGN-gui.md.

// The PNG of an image part's picture, enlarged as the window shows it, or by the scale asked.
function pictureOf(image, asked) {
  const { canvas, scale: shown } = image.picture();
  const scale = asked || shown;
  const large = document.createElement("canvas");
  large.width = canvas.width * scale;
  large.height = canvas.height * scale;
  const pen = large.getContext("2d");
  pen.imageSmoothingEnabled = false;
  pen.drawImage(canvas, 0, 0, large.width, large.height);
  return new Promise((resolve, reject) => {
    large.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no picture"))), "image/png");
  });
}

export function makeClipboard(one, tools) {
  const id = one.id;

  // The write is started at once, with the picture still being made: some browsers allow a copy
  // only inside the turn that the person's press started.
  async function copy(asked) {
    const image = "image" in asked ? tools.part(asked.image) : null;
    if ("image" in asked && !(image && image.picture)) throw new Error("no such image");
    if (image) {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": pictureOf(image, asked.scale) })]);
    } else {
      await navigator.clipboard.writeText(asked.text);
    }
  }

  function take(change) {
    if (!("copy" in change)) return;
    const serial = change.copy.serial;
    copy(change.copy).then(() => tools.send(id, "done", true, { serial }),
      () => tools.send(id, "done", false, { serial }));
  }

  return { take };
}
