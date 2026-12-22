# ksmd's server

**This document is the agreement between ksmd's server and whoever starts it or calls it.** That is ksmd's launcher, a person at a terminal, or the editing page. It sets the server's command line, and the endpoints it adds to the local server: the window's place, and a page's own functions.

**Everything else the server answers is the local server's protocol**, [`docs/SPEC-local-server.md`](../../docs/SPEC-local-server.md): the token, the host, the files, watching, listing, holding and stopping. kssrv, the library it is built on, serves them. The server listens on the loopback alone, so it takes no certificate and links no OpenSSL.

## The command line

**The command is `out/ksmd_server.exe`**, built by `make ksmd`, or by `make server` in `ksmd/`. ksmd's launcher starts it beside itself ("Opening a document" in [`SPEC-commands.md`](SPEC-commands.md)). This document writes it `ksmd_server`.

```sh
ksmd_server <port> <root> --page=<file> [--idle=<seconds>] [--window=<file>]
            [--builder=<program> --allowed=<file>]
```

The port and the root are **positional**. The port is a whole number from 0 to 65535; 0 lets the system choose a free one. Options follow in any order.

| Option | What it does |
| :-- | :-- |
| `--page=<file>` | **Names the editing page, returned for `/` and `/index.html`.** It is required: the URL the server prints carries the token, and a file the root holds must not get it. The server does not start when it names a folder, a FIFO or a device, or nothing |
| `--idle=<seconds>` | **Stops the server once no page has held it, and nothing has been asked, for that long.** It takes 1 to 604800 (one week). Absent, it stays up ("Keeping the server alive while a page is open" in [`docs/SPEC-local-server.md`](../../docs/SPEC-local-server.md)) |
| `--window=<file>` | **Names the file that keeps the window's place and size between runs.** ksmd's launcher names `window.txt` in the system's folder for state. Absent, `/api/window` does not exist (404) |
| `--builder=<program>` | **Names the program that builds a page's own functions**: ksmd's `ksmd_own_build`. It goes with `--allowed`, and the server does not start when the program cannot be run. Absent, `/api/allow` and `/api/build` do not exist (404) |
| `--allowed=<file>` | **Names the file that records which functions files the person allowed to build.** It goes with `--builder`, and its folder must stand. **The server does not start with a file under `<root>`**, since anyone who can write the root could then allow their own file |

**It prints the URL to open once, at start**: `kssrv: I: open http://127.0.0.1:<port>/#t=<token>`. The token is the part after `#t=`. The other lines it prints are the local server's ("What the console says" in [kssrv](../../lib/kssrv/README.md)). **A start it refuses exits with 1 and one line that says why.** Wrong arguments exit with 2 and the usage.

## The window's place

**The page reports where its window settles, and the server keeps it in the file `--window` names.** On the next run, the page asks for it and sets its window there.

| Request | Answer |
| :-- | :-- |
| `GET /api/window` | `{"x":<x>,"y":<y>,"width":<w>,"height":<h>}`, or `{}` where no place is kept, or the file cannot be read |
| `PUT /api/window` | Keeps the place its JSON body names, in the same form, and answers `{}`. 400 when the body is not four whole numbers, or a side is outside 100 to 10000. 500 when the file cannot be written |

* **The file is one line, `x y width height`.** A person can read it, and remove it to open the browser's own size again.
* **The token and the host guard it** as they guard the file endpoints.

## Building a page's own functions

A page whose document names a file of functions in KSPL asks the server to build it. The page then runs the result in the browser's sandbox, with no access to anything outside the page. **Nothing is built until the person allows that exact file.** The server keeps the allows, and refuses to build any other file, whatever the page asks.

| Request | Response |
| :-- | :-- |
| `GET /api/allow?path=<p>` | `{"allowed":true}` when the person allowed the bytes the file holds now, else `{"allowed":false}`. 404 when the server has no builder, or no such file |
| `POST /api/allow?path=<p>` | Allows the bytes that `X-Kanso-If-Content` names, the 64-character lowercase SHA-256 digest of the file. `{"allowed":true}`. 409 when the file holds other bytes, 400 when the digest is missing or malformed |
| `DELETE /api/allow?path=<p>` | Takes the allow back. `{"allowed":false}` |
| `POST /api/build?path=<p>` | The built module, typed `application/wasm`. 403 with `{"error":<message>}` when the person has not allowed the bytes the file holds. 422 with `{"error":<message>}` when the file does not build. 404 when the server has no builder, or no such file |

* **Both endpoints pass every check of the local server first**: the token, the host, the path under the root ("How it refuses" in [`docs/SPEC-local-server.md`](../../docs/SPEC-local-server.md)). Any other method is a 405.
* **An allow holds for one file and its exact bytes.** A file whose bytes changed since is not allowed, so the page asks again.
* **Only the person's press on Allow sends `POST /api/allow`.** The token keeps every other program out, and nothing a document holds makes the page send it. The page sends `POST /api/build` by itself where a document names a file, and the server builds only bytes already allowed.
* **The record of allows stands outside the root**, in the file `--allowed` names. It holds the SHA-256 of each file's path and of its allowed bytes. A page, or a document's folder, cannot write it through the file endpoints.
* **The server does not start with a record under the root.** Both paths are made absolute and compared step by step, with ASCII case ignored. A link is not followed, so whoever starts the server names no record that a link leads into the root.
* **A record that cannot be read allows nothing.**

**The server builds only through the builder named when it starts**, by whoever starts it, never by a request. With no builder named, the endpoints do not exist (404). **The builder gets the digest of the allowed bytes**, and builds only bytes that match it. A file changed between the server's check and the builder's read is refused, not built.

**The build is closed**: it reads the one file named, the standard library, and the sources the builder ships. A path in that file that climbs out of its folder, or names anything else, fails the build. **So does any way to C in it**: `extern`, `##link`, assembler text and the attributes that hand text to the C side. The assembler and the linker would otherwise read files the paths never name. So a request reads nothing the token does not already reach, and the result is code for the page's sandbox, not for the machine.

**The server answers once the build ends**, at most 60 seconds later. It handles no other request in that time. A module larger than 16 MiB is refused with 422, not sent cut.

## Further reading

* [`docs/SPEC-local-server.md`](../../docs/SPEC-local-server.md) — the protocol every other request follows.
* [`SPEC-commands.md`](SPEC-commands.md) — the launcher, which starts this server.
* "Your own functions" in [`DESIGN-ksmd.md`](DESIGN-ksmd.md#your-own-functions) — why a page builds its own functions this way.
