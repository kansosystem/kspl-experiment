// The served page's pictures: one pasted, one chosen in a file chooser, and one wider than a
// document's largest coordinate, made smaller by its handle and drawn on.
// It also makes the PNG files that the served page's checks open.
// `pictures(t)` takes `served.mjs`'s helpers, and returns its sections.
import fs from "fs";
import path from "path";
import zlib from "zlib";
import { H, check, waitFor } from "./drive.mjs";

// A 1 by 1 PNG that a browser decodes.
export const DOT = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAC" +
  "hwGA60e6kgAAAABJRU5ErkJggg==", "base64");

// A PNG's signature and IHDR chunk naming a size; nothing after it is ever decoded.
export function pngHeader(width, height) {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write("IHDR", 12, "latin1");
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  b[24] = 8;
  b[25] = 2;
  return b;
}

// A grey PNG that a browser decodes, of any size: one byte per pixel, each row unfiltered.
export function grayPng(width, height) {
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes) => {
    let c = 0xffffffff;
    for (const b of bytes) c = table[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const b = Buffer.alloc(body.length + 8);
    b.writeUInt32BE(data.length, 0);
    body.copy(b, 4);
    b.writeUInt32BE(crc(body), body.length + 4);
    return b;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  const rows = Buffer.alloc((width + 1) * height, 0xee);
  for (let r = 0; r < height; r++) rows[r * (width + 1)] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", head),
    chunk("IDAT", zlib.deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

export function pictures({ withTab, idle, said, snapshot }) {
  return {
    // An image pasted is written in the document's data folder under a free name, and its clause goes in.
    async pasteImage(ctx) {
      fs.writeFileSync(path.join(ctx.root, "paste.ksmd"), `${H}Text.\n`);
      fs.mkdirSync(path.join(ctx.root, "paste-data"), { recursive: true }); fs.writeFileSync(path.join(ctx.root, "paste-data/image-1.png"), "taken");
      await withTab(ctx, "?doc=paste.ksmd", async (d) => {
        await d.select(0, 0, 5);
        ctx.browser.answerPrompts("A dot");
        await d.js(`(() => {
          const dt = new DataTransfer();
          const bytes = Uint8Array.from(atob(${JSON.stringify(DOT.toString("base64"))}), (c) => c.charCodeAt(0));
          dt.items.add(window.__dot = new File([bytes], "image.png", { type: "image/png" }));
          document.querySelector("#doc p").dispatchEvent(new ClipboardEvent("paste",
            { clipboardData: dt, bubbles: true, cancelable: true }));
        })()`);
        await idle(d);
        ctx.browser.answerPrompts(null);
        const file = path.join(ctx.root, "paste-data/image-2.png");
        check(fs.existsSync(file) && fs.readFileSync(file).equals(DOT) && ctx.disk("paste-data/image-1.png") === "taken",
          "a pasted PNG is written in the document's data folder, past a name already taken");
        const source = await d.js("ksmd.source()");
        check(source === `${H}Text.\n\n:::image src="paste-data/image-2.png" alt=""\n:::\n`,
          "its clause goes in after the caret's paragraph, asking for no description", JSON.stringify(source));
        check(await d.until("(() => { const i = document.querySelector('figure[data-to=\"paste-data/image-2.png\"] img'); " +
          "return !!i && i.complete && i.naturalWidth === 1; })()"), "and the image shows at once");
        // Edit ▸ Paste reads the clipboard itself, and takes the picture as Ctrl+V does.
        await d.js("Object.defineProperty(navigator, 'clipboard', { value: { read: async () => " +
          "[new ClipboardItem({ 'image/png': window.__dot })] } })");
        await d.menu("paste");
        check(await d.until("ksmd.source().includes('paste-data/image-3.png')"), "Edit, Paste takes a picture too", await said(d));
      });
      for (const name of ["paste.ksmd", "paste-data"]) {
        fs.rmSync(path.join(ctx.root, name), { force: true, recursive: true });
      }
    },

    // Insert ▸ Image… opens the system's chooser; the file chosen goes in as a pasted one does, and a
    // chooser cancelled writes nothing.
    async insertImage(ctx) {
      fs.writeFileSync(path.join(ctx.root, "pick.ksmd"), `${H}Text.\n`);
      // **The browser reads the file chosen, so its path is absolute**: the work folder is relative.
      const picked = path.resolve(ctx.work, "picked.png");
      fs.writeFileSync(picked, DOT);
      await withTab(ctx, "?doc=pick.ksmd", async (d) => {
        await d.select(0, 0, 5);
        const before = snapshot(ctx.root);
        ctx.browser.chooseFiles(null);
        await d.menu("image");
        await idle(d);
        check(d.page.choosers === 1 && snapshot(ctx.root) === before,
          "Insert, Image opens a file chooser, and a chooser cancelled writes nothing", `${d.page.choosers} chooser(s)`);
        ctx.browser.answerPrompts("A chosen dot");
        ctx.browser.chooseFiles([picked]);
        await d.menu("image");
        const file = path.join(ctx.root, "pick-data/image-1.png");
        check(await d.until("ksmd.source().includes('pick-data/image-1.png')") && fs.existsSync(file) &&
          fs.readFileSync(file).equals(DOT), "the image chosen is written in the document's data folder",
        await said(d));
        ctx.browser.answerPrompts(null);
        ctx.browser.chooseFiles(null);
        const source = await d.js("ksmd.source()");
        check(source === `${H}Text.\n\n:::image src="pick-data/image-1.png" alt=""\n:::\n`,
          "its clause goes in after the caret's paragraph, asking for no description", JSON.stringify(source));
        check(await d.until("(() => { const i = document.querySelector('figure[data-to=\"pick-data/image-1.png\"] img'); " +
          "return !!i && i.complete && i.naturalWidth === 1; })()"), "and the image shows at once");
      });
      for (const name of ["pick.ksmd", "pick-data"]) fs.rmSync(path.join(ctx.root, name), { force: true, recursive: true });
    },

    // A drag of an image's handle sets its width. A shape drawn on an image wider than the reader's
    // largest coordinate stays within it, so the file takes it.
    async wideImage(ctx) {
      fs.writeFileSync(path.join(ctx.root, "pics/wide.png"), grayPng(30000, 500));
      fs.writeFileSync(path.join(ctx.root, "wideimg.ksmd"), `${H}:::image src="pics/wide.png" alt="Wide"\n:::\n`);
      await withTab(ctx, "?doc=wideimg.ksmd", async (d) => {
        const img = "document.querySelector('#doc .figure .picture img')";
        await d.until(`!!${img} && ${img}.complete && ${img}.naturalWidth === 30000`);
        await d.click("#doc .figure");
        const share = async () => Number((await d.js("ksmd.source()")).match(/alt="Wide"(?: width="(\d+)%")?/)[1]);
        const full = await d.js(`${img}.getBoundingClientRect().width`);
        await d.drag("#doc .size-handle", -full / 4);
        const first = await share();
        await d.drag("#doc .size-handle", 1);
        check(first > 70 && first < 80 && await share() === first,
          "a drag of an image's handle sets its width, and a drag of one pixel leaves it", `${first}%, then ${await share()}%`);
        await d.menu("pic-rect");
        const [left, top, width, height] = JSON.parse(await d.js("JSON.stringify((({ left, top, width, height }) => " +
          "[left, top, width, height])(document.querySelector('#doc .figure svg.drawings').getBoundingClientRect()))"));
        const mouse = (type, fx, fy) => d.page("Input.dispatchMouseEvent", { type, x: left + width * fx,
          y: top + height * fy, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
        await mouse("mousePressed", 0.6, 0.2);
        await mouse("mouseMoved", 0.8, 0.5);
        await mouse("mouseReleased", 0.95, 0.8);
        const drawn = /draw shape="rect" from="1\d{4},\d+" to="20000,\d+"/;
        await waitFor(async () => drawn.test(await d.js("ksmd.source()")));
        const source = await d.js("ksmd.source()");
        check(drawn.test(source),
          "a shape drawn past 20,000 pixels on an image stops there, and the file takes it", `${source} | ${await said(d)}`);
      });
      fs.rmSync(path.join(ctx.root, "pics/wide.png"), { force: true });
      fs.rmSync(path.join(ctx.root, "wideimg.ksmd"), { force: true });
    },
  };
}
