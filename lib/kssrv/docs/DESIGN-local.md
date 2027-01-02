# The guard and the browser window, taken alone

## A page served by its own program needs three parts

**A program can show its screen as a browser page that it serves itself on the loopback.** Such a program needs the guard of a local server, a browser window for its page, and a place for that window.

| Part | Where it stands | Who uses it |
| :-- | :-- | :-- |
| The guard: the token, its comparison, the `Bearer` header, the host check, the answer's headers | [`kssrv/guard.kspl`](../guard.kspl) | kssrv's own server, and kspanel's server |
| The window: each system's browsers, the `--app` command, the tab's tool, the handed page | [`kssrv/window.kspl`](../window.kspl) | The launchers under `tools/`, and kspanel |
| The window's place: the system's folder for state, the file that keeps the place, and the page's script | [`kssrv/place.kspl`](../place.kspl), [`kssrv/page/place.js`](../page/place.js) | ksmd, through its launcher, and kspanel |

**None imports kssrv's server.** `guard.kspl`, `window.kspl` and `place.kspl` import `std` and each other alone. So kspanel, which serves its own fixed files on a simple loop, takes them without kssrv's connection engine, and links nothing more. A second copy would drift from the first, and the guard is where a difference becomes a hole.

## What the guard holds

**The guard is a set of rules over `std/http` values.** Each function takes a request, a token or a header builder, and answers. None holds a socket or a connection's state. So kssrv calls them from its loop over many connections, and kspanel from a simple loop of its own.

**The rules themselves are not the guard's.** "Where it listens", "How the token gets across" and "What guards the page in the browser" in [`../../../docs/SPEC-local-server.md`](../../../docs/SPEC-local-server.md) set them, with their reasons. This document does not repeat them.

**`guarded` takes whether the server is for local use.** A server facing outward sends `nosniff` alone, since framing and the referrer are a public site's own choice. The function holds both answers, so the two cannot drift apart.

## What stays in kssrv's server

**kssrv's connection engine is not in these files.** It is the accept loop, the table of connections, the timers, TLS, and the routes under `/api/`. Two reasons keep it apart:

* **It is one server's design, not a rule.** It serves many connections on one thread, in constant memory, facing outward too. A program that serves one page to one person needs none of that.
* **The order of the checks is the server's.** kssrv checks the host and the token as soon as a request's head arrives. Where to ask is part of each server's loop; the guard answers what it is asked.

**TLS stands in one file of its own**, [`kssrv/https.kspl`](../https.kspl). So even kssrv's server links OpenSSL only in a program that imports that file ("HTTPS" in [`lib/kssrv/docs/DESIGN-server.md`](DESIGN-server.md#https)).

## What the window holds

**The window is four answers about a page and a browser.**

| Call | What it answers |
| :-- | :-- |
| `start_window` | Starts Chrome or Edge in app mode on this system, or says that none was found |
| `start_tab` | Opens the page in a tab of the default browser, or says that no tool for it started |
| `page_text` | Writes the page that is handed over, which moves on to the URL with the token |
| `page_dir` | Names the folder the page goes in: the caller's own, or a snap's where the browser is one. A snap reads neither `/tmp` nor a hidden folder under home |

**The lists of browsers and tools, and both commands, take the system as a parameter.** A test on Linux then checks Windows's and macOS's answers too.

**The page is here because the token must stay off every command line.** Each caller hands the browser a page's path. The page's text is one rule, so the launchers and kspanel share it.

**What the caller does next stays with the caller.** It chooses the window or the tab, and the folder the handed page goes in. It prints how to open the page by hand. The launchers under `tools/` also keep the note of running servers.

**`on_mac` is published.** `std` has no predicate for macOS, and a test of a launcher needs the same answer to name its tool.

## A window opens where it was left

**A window of its own opens where the person left it, at the size they left.** Without it, Chrome and Edge open each run at their own size, and the person drags the window back each time.

**The page sets its window, and reports where it settles** (`page/place.js`). A browser's window of its own takes `resizeTo` and `moveTo` from its page, and keeps the window on a screen. A tab takes neither, so in a tab nothing changes.

* **The window takes its place as early as it can, so it does not show at the browser's size first.** Three steps each set it, and the first that works wins:
  1. **The flags at start** (`window_argv`): a browser that starts opens the window there at once.
  2. **A script at the top of the handed page** (`page_text`). A browser already running drops the flags, and this sets the place before the page moves on. It resizes before it moves, as the served page does. Measured on Linux, the window then shows at the browser's size for about 30 ms, not about 500 ms.
  3. **The served page** (`page/place.js`), for a window opened by hand from the URL.
* **The program keeps the place in a file of one line**: `x y width height`. A person can read it and remove it. A side outside `MIN_SIDE` to `MAX_SIDE` is refused, so a broken file opens the browser's own size.
* **`state_dir` names the folder each system sets aside for such state**: `%LOCALAPPDATA%\<app>` on Windows, `$HOME/Library/Application Support/<app>` on macOS, and `$XDG_STATE_HOME/<app>` or `$HOME/.local/state/<app>` elsewhere. A place is state, not a setting: losing it costs one drag.
* **The page reports a place once the window settles.** That is half a second after the last resize, within a second of a move, and as the page goes. So a drag writes the file once, not at each step.
* **The page sets the place once per load.** A stream that opens again would otherwise undo the person's own resizing.
* **How the report reaches the program is the program's.** kspanel sends it as an event on its stream; ksmd's page sends it to an endpoint of ksmd's server.
