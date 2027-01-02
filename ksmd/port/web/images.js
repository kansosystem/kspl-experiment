// ksmd page: an image's own commands beside the drawing ones: its width, its caption and its
// alternate text. Picture ▸ Width…, Caption… and Alt text… run them (`picture.js`).
// An image's width is a share of the text width. Its height follows, so the picture
// keeps its shape. A drag of the handle at the picture's lower right corner sets it, and so does
// Picture ▸ Width…, as a number; an empty answer fits the image to the text again.
// Images side by side that each have a width share a row while their widths fit, as pictures in
// a line of Word's text do (`.figure.sized` in `page.css`). The file keeps it as `width="40%"`
// on the image's clause (`set_image_width` in `ksmd/edit/editor_drawings.kspl`).
// Caption… gives the image a caption, which a reference names (`[#](#caption)`), and Alt text…
// the words a screen reader says. An image goes in with neither, so nothing is asked then.
"use strict";

function ksmdImages(ks) {
  const blockOf = (fig) => ks.view.blocks().indexOf(fig);
  // The width a share is of: the text's, inside the document's padding.
  const textWidth = (fig) => {
    const doc = fig.parentElement;
    const s = getComputedStyle(doc);
    return doc.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
  };
  const set = (fig, percent) => ks.act("ksmd_web_image_width", blockOf(fig), percent);

  // Each image the page can edit gets its handle, once per drawing. It shows while the image is
  // chosen (`.picked` in `page.css`).
  function add() {
    for (const fig of ks.root.querySelectorAll("#doc > .figure")) {
      const pic = fig.querySelector(".picture");
      if (!pic || fig.dataset.draws !== "1" || pic.querySelector(".size-handle")) continue;
      const handle = ks.el("span", "size-handle");
      handle.title = "Drag to change the image's width";
      pic.appendChild(handle);
    }
  }
  ks.rendered.push(add);

  // Caption… and Alt text… ask for words, the image's own as they stand now; an empty answer
  // takes them away.
  function askWords(fig, caption) {
    const now = caption ? (fig.querySelector("figcaption") || { textContent: "" }).textContent
      : fig.dataset.alt || "";
    return ks.ask(caption ? "The caption under the image. Leave it empty for none." :
      "Describe the image for someone who cannot see it. Leave it empty if it only decorates.", now,
    (typed) => ks.act("ksmd_web_image_words", blockOf(fig), caption ? 1 : 0,
      ks.put(typed.replace(/\s+/g, " ").trim())));
  }

  // Width… takes a number, as Column width… does, so the keyboard reaches it too.
  function askWidth(fig) {
    const now = fig.classList.contains("sized") ? parseInt(fig.style.getPropertyValue("--image-width"), 10) : "";
    return ks.ask("The image's width, in percent of the text width, 1 to 100. " +
      "Leave it empty to fit the text width.", String(now), (typed) => {
      const text = typed.trim().replace(/%$/, "");
      const n = Number(text);
      if (text !== "" && !(Number.isInteger(n) && n >= 1 && n <= 100)) {
        return { why: "The width is a whole number from 1 to 100, the percent of the text width." };
      }
      return set(fig, text === "" ? 0 : n);
    });
  }

  // A drag of the handle shows the new width as it goes, and sends it when the button comes up.
  ks.root.addEventListener("pointerdown", (e) => {
    const handle = e.target.closest && e.target.closest(".size-handle");
    if (!handle || ks.readOnly || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const fig = handle.closest(".figure");
    const full = textWidth(fig);
    const start = fig.querySelector(".picture").getBoundingClientRect();
    const x0 = e.clientX;
    let percent = null;
    const sized = fig.classList.contains("sized");
    const width = fig.style.getPropertyValue("--image-width");
    const move = (m) => {
      // The pointer moves in the window's pixels, which the zoom scales; the text's width does not.
      const px = Math.max(16, (start.width + m.clientX - x0) / ks.zoom.factor());
      fig.classList.add("sized");
      // The share holds the space beside the picture too, so its corner stays under the pointer.
      const beside = parseFloat(getComputedStyle(fig).paddingRight);
      percent = Math.max(1, Math.min(100, Math.round(((px + beside) / full) * 100)));
      fig.style.setProperty("--image-width", `${percent}%`);
      ks.say(`Width ${percent}% of the text`);
    };
    const end = (e) => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", end);
      document.removeEventListener("pointercancel", end);
      if (percent === null) return;
      if (e.type === "pointerup") {
        set(fig, percent);
        return;
      }
      // The browser took the pointer, as for a swipe that scrolls: the width stays as it was.
      fig.classList.toggle("sized", sized);
      fig.style.setProperty("--image-width", width);
      ks.say("");
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", end);
    document.addEventListener("pointercancel", end);
  }, true);

  ks.images = { width: askWidth, caption: (fig) => askWords(fig, true), alt: (fig) => askWords(fig, false) };
}
