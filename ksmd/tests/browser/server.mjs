// The local server for the checks that serve the page: ksmd's server started on a workspace,
// and one raw request to it. `served.mjs` and `measure.mjs` use it.
import http from "http";
import path from "path";
import { started } from "./started.mjs";

// Starts the server on the root, and reads the URL it prints: the port and the token (`started.mjs`).
// `more` holds further options, such as `--idle=<seconds>`.
export async function start(serverExe, root, pageFile, logFile, more = []) {
  const { child, port, token } = await started(serverExe,
    ["0", root, `--page=${path.resolve(pageFile)}`, ...more], logFile);
  return {
    port, token, child,
    url: (query = "") => `http://127.0.0.1:${port}/${query}#t=${token}`,
    async stop() {
      await request(port, "POST", "/api/stop", { Authorization: `Bearer ${token}` });
      await Promise.race([new Promise((r) => child.on("exit", r)),
        new Promise((r) => setTimeout(r, 5000))]);
      child.kill("SIGKILL");
    },
  };
}

// One raw request, so a check can send a Host or no token as another program would.
export function request(port, method, target, headers = {}, body = null) {
  return new Promise((resolve) => {
    const length = body ? { "Content-Length": body.length } : {};
    const req = http.request({ host: "127.0.0.1", port, method, path: target,
      headers: { Host: `127.0.0.1:${port}`, ...length, ...headers } }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (c) => {
        body += c;
      });
      res.on("end", () => resolve({ status: res.statusCode, body }));
    });
    req.on("error", () => resolve({ status: 0, body: "" }));
    req.end(body ?? undefined);
  });
}
