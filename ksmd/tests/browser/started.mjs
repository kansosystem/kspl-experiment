// A program started for a check, and the URL of its local server read from what it prints.
// Every program here that serves a page prints one line that holds
// `http://127.0.0.1:<port>/#t=<token>` ("How the token gets across" in docs/SPEC-local-server.md):
// ksmd's server (`server.mjs`), the launchers (`tools/tests/chat_page.mjs`) and a kspanel program
// (`tools/tests/kspanel_page.mjs`). This is the one reader of that line.
import { spawn } from "child_process";
import fs from "fs";

// How long the URL may take to appear. It only stops a hang: a slower start on a loaded runner
// is still a start, so the limit is far past any run.
const URL_LIMIT_MS = 20000;
// The token is 48 lowercase hexadecimal digits; nothing of another form is taken for one.
const URL_FORM = /(http:\/\/127\.0\.0\.1:(\d+)\/)#t=([0-9a-f]{48})/;

// Starts `exe` with `args`, copies what it prints to `logFile`, and resolves once the URL has
// appeared: `{ child, url, base, port, token }`, where `base` is the URL without its fragment.
// `options` are `spawn`'s own, such as `detached` or `env`; the three streams are set here.
// `end(child)` ends the program where no URL comes. Caution: **End it before the failure is
// told**: one left running keeps its executable locked on Windows, and every later run then
// fails to write it.
export function started(exe, args, logFile, options = {}, end = (child) => child.kill("SIGKILL")) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { ...options, stdio: ["ignore", "pipe", "pipe"] });
    const log = fs.createWriteStream(logFile);
    let seen = "";
    let found = false;
    const timer = setTimeout(() => {
      end(child);
      reject(new Error(`no URL in ${URL_LIMIT_MS / 1000} s: ${seen}`));
    }, URL_LIMIT_MS);
    const take = (chunk) => {
      log.write(chunk);
      if (found) return;
      seen += chunk;
      const m = URL_FORM.exec(seen);
      if (!m) return;
      found = true;
      clearTimeout(timer);
      resolve({ child, url: m[0], base: m[1], port: Number(m[2]), token: m[3] });
    };
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
  });
}
