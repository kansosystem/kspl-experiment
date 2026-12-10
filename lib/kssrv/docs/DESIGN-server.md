# kssrv — the design

kssrv (Kanso Server) is an HTTP server written in KSPL on `std`, as a library: a server stays up and answers requests without end. This document holds its decisions and their grounds. Building a server on it and starting one are in [kssrv](../README.md), and what a client can ask for in [`SPEC-api.md`](SPEC-api.md).

## A library, with a short program on top

**kssrv is a library, and each program that serves holds its own `main`.** `serve_folder` serves a folder to other machines. ksmd's server and ksagent's serve their own page on this machine alone.

* **Why not one program for all**: ksmd's endpoints for a page's own functions would then sit in a server that serves folders to the network. Each program now holds what is its own, and nothing else.
* **A program adds endpoints through `conn.Endpoints`.** They exist only for local use, and `queue_api` runs the token's checks before them, as before the shared ones. A program cannot forget a guard on its own endpoint.
* **Every program speaks as `kssrv:` in its log** (`log_new` in `kssrv/server.kspl`). The launchers and the tests then read one form of the start-up lines.

## The command line and the two modes

A server runs either as a *local* server for one person's browser (`Options.local`) or as an *outward-facing* server anyone on the network can reach. Only the outward-facing server answers HTTPS ("HTTPS faces outward only" below). ksmd's and ksagent's servers are local by themselves; `serve_folder` faces outward. The tests' server takes `--local` to reach both.

### The CLI takes positional arguments and named options only

**No setting comes from an environment variable.** Two ways into the settings would let a server run under a value nobody can see (Principle 5). The port is read by `to_i64`, which refuses trailing rubbish.

Caution: **Read the options by name.** Told apart by the argument count, the premise "the third must be `--page`" breaks silently once there are two options.

`--page` names the file returned for `/`, which can lie outside the root: the agreement's one exception ("Where it listens" in [`../../../docs/SPEC-local-server.md`](../../../docs/SPEC-local-server.md)). **For local use it is required** ("Do not start a local server without a named page" in [`../../../docs/SPEC-local-server.md`](../../../docs/SPEC-local-server.md)).

### Local use and outward-facing use are split by one decision

The one choice `Options.local` sets three things together, and the body cap follows it, so no unsafe mix of them can be written.

| What it decides | Local use (`Options.local`) | Outward-facing use |
| :-- | :-- | :-- |
| The address it listens on | `127.0.0.1` only (the *loopback*: this machine alone) | every address (`0.0.0.0`) |
| A token needed on each request | yes (a secret string made at start-up) | no |
| The endpoints for local use: every one but `/api/status` (the rows of `ROUTES` in `kssrv/api.kspl` that reach `.local`) | exist | answer **404** |
| The cap on a request's body | large: files are written back through it | small: each connection holds its part-read body |

**They are not separate options.** Made separate, "facing outward, no token needed, endpoints for local use open" becomes writable, and a combination that can be written is written eventually.

**Facing outward, the endpoints for local use answer 404 rather than 401.** A 401 would tell the client that a token would open something.

How the token is made, passed on and compared is "How the token gets across" in [`../../../docs/SPEC-local-server.md`](../../../docs/SPEC-local-server.md).

**The server checks the Host and token as soon as the request head arrives**, so a refused request never waits for its declared body. `http.parse_request_head` shares the complete reader's validation. The page needs no token only for GET or HEAD with no body.

**The checks themselves stand in one file**, `kssrv/guard.kspl`, which imports `std` alone ([`DESIGN-local.md`](DESIGN-local.md)). It makes the token, compares it, and judges the host. It also adds the headers that guard an answer. ksgui, which serves its own page on a loop of its own, then runs the same code. kssrv's server decides where each check is asked.

### Every page speaks the protocol through one client

**kssrv keeps the browser's half of the protocol too**, in [`kssrv/page/client.js`](../page/client.js). It takes the token from the fragment and sends each request with it. It makes the digest a conditional write names, and holds the server while a tab is open. ksmd's page and ksagent's chat page both use it, and say in their own words what an answer means.

* **Why one copy**: the token is handled there. Two copies drifted apart before: one rewrote the address without guarding against a browser that refuses.
* **Why in kssrv**: kssrv owns the protocol, and both pages already depend on its server. A page cannot import across packages at run time, so the client stands beside the step that builds a page.
* **A page is still one file.** [`kssrv/page/bundle.kspl`](../page/bundle.kspl) puts each script a page names, from the page's folder or from `kssrv/page/`, inside that page. The server hands out the page alone, so it can fetch nothing beside it.
* **The step also writes the page's script hashes.** Where a page's policy holds `__SCRIPT_HASHES__`, the step puts the SHA-256 of each script there. That policy then lets those scripts run and no other, opened from a file or served.

## HTTPS

With `--cert` and `--key`, kssrv answers HTTPS on its port. TLS itself is OpenSSL's, through `kscrypt/tls_server` ([kscrypt](../../kscrypt/README.md)); this chapter holds what kssrv decides around it.

### kssrv answers HTTPS itself, rather than behind a proxy

**A colleague's browser reaches the server directly**, so the encryption has to end in it or in a second program in front of it. A second program is one more thing to install, configure and keep running, for a server meant to start with one command.

### HTTPS stands in one file, imported or not

**Only `kssrv/https.kspl` names kscrypt**, and so OpenSSL. It implements two traits of `kssrv/conn.kspl`: `Secure`, what a run serves with, and `Secure_link`, one connection's TLS. The loop reads and writes each connection through `kssrv/link.kspl`, which names no TLS library.

* **A program that imports `kssrv/https` links OpenSSL**, and serves HTTPS where it is given a certificate. `serve_folder` does.
* **A program that does not links none.** ksmd's and ksagent's servers serve this machine alone, where HTTPS adds nothing, so they build where OpenSSL is absent.
* **Why not a build switch** (`#cfg(tls)`): the same library would then build two ways, by who uses it, and each way would need its own tests. With the import, the library builds one way, and its tests cover both forms in one run.

**What it gives up**: `serve_folder` cannot build without OpenSSL. A machine without it still builds ksmd and ksagent.

### HTTPS faces outward only

**Local use with a certificate is refused** (`run` in `kssrv/server.kspl`). A local server listens on the loopback, so its traffic never leaves the machine. Browsers treat `http://127.0.0.1` as a secure origin already. A certificate for the loopback would have to be trusted by hand in each browser, for no gain.

### Two PEM files, read once at start

**`--cert` names the chain, the server's own certificate first, and `--key` its private key.** This is the shape most servers and certificate authorities use, so a file an authority hands out works as it is. Either option alone is refused.

* **A chain in the wrong order is refused**: a client fails on it with a message that names no file.
* **A file holding one certificate that another issued is warned of.** A browser often has the missing intermediate cached, so the gap shows only in other clients, after the server has gone live.

**What it gives up**: a renewed certificate takes effect at the next start.

### A key under a passphrase is refused, never asked for

**kssrv never waits for a typed passphrase.** A server restarted unattended, after a crash or a reboot, would wait at the prompt for good, and nothing would show why. A passphrase kept in a file beside the key protects the key no better than the key file's own permissions. So kssrv refuses such a key, and its error names the `openssl pkey` command that writes a copy without one.

**The key's protection is its file's permissions** (the next section).

### The key file must be private

**kssrv refuses a key file that its group or everyone can read or change, or that another user owns** (`fs.secret_trust`). A key others can read lets them pose as the server. The error names the `chmod` that fixes it. Group read counts too, so a key that a group shares with the server's account is refused; a copy the account owns, with mode 600, works.

**On Windows nothing is checked.** Who can read a file there is an ACL, which `std` does not read, and a guess either way would mislead.

### The dates are checked at start, and while it runs

**An expired certificate, or one not valid yet, stops the start.** Served, it makes every browser show a warning page, while the server's own log shows nothing wrong.

**The start prints the certificate's subject and expiry.** It warns when 30 days or fewer are left. **The accept loop looks again at each flush of the log**, and warns once when 30 days are left and once when the day has passed. A server stays up for months, so the start's check alone cannot see the day come.

### Plain HTTP on the HTTPS port gets a plain answer

**A plain HTTP request on the HTTPS port gets a 400 whose body says to use `https://`**, and the connection closes. Closed without an answer, the connection shows the person an empty failure, and they cannot tell what to change. `kscrypt/tls_server` tells it apart before OpenSSL reads the first byte.

### A handshake must finish within `HANDSHAKE_TIME_US`

**A connection whose TLS handshake has not finished `HANDSHAKE_TIME_US` after accept is closed** (`handshake_late` in `kssrv/link.kspl`). A handshake takes two round trips. Without the cap, a client sending part of a handshake holds a slot until the idle timer, three times as long.

**A handshake never stops the loop.** `kscrypt/tls_server` returns at once where the socket is not ready, so a client that never finishes its handshake holds only its own slot.

### Every byte goes through one pair of functions

**`https.read_some` and `https.write_some` move every connection's bytes**, through TLS where it has it. So `inbuf` and `outbuf` hold plain HTTP either way, and everything above them is shared.

* **TLS can hold bytes the socket did not take yet**: a handshake's reply, or the end of an answer. The connection is then watched for writable, as for `outbuf`, and `conn_pump` sends them first.
* **A connection's last answer ends with TLS's close_notify**, sent before the sending side closes. Then the peer reads a complete stream, not a cut one. A client that closed its own sending side gets it too, since it still reads the answer.
* **A lingering connection drains raw bytes**: its answer is out, so what the peer still sends is thrown away unread.

## One thread, many connections

Kssrv serves every client from one thread. It asks the operating system which sockets are ready and does a little work on each.

**The limits below are named by their constants.** Their values stand only in "What a client can rely on" in [`SPEC-api.md`](SPEC-api.md), which `make test-conventions` holds to the constants.

One round of the loop (the accept loop in `main` in `kssrv/server.kspl`):

```mermaid
flowchart TD
    A[answer requests left waiting from the last round] --> B[rebuild the list of what to watch on each socket]
    B --> C[flush the log if its interval has passed]
    C --> D{asked to stop and the answer is out,<br/>or idle for too long?}
    D -->|yes| E[exit]
    D -->|no| F[wait until some socket is ready]
    F --> G[for each ready socket: accept, or read, build and send<br/>a capped amount]
    G --> H[close connections that are finished]
    H --> A
```

And this is the life of one connection:

```mermaid
stateDiagram-v2
    [*] --> Reading: accepted into a free slot
    Reading --> Building: a whole request has arrived
    Building --> Sending: the response is queued in outbuf
    Building --> Backlog: the cap is reached with requests still read
    Backlog --> Building: driven before the next wait
    Sending --> Reading: all sent, the connection stays open
    Sending --> Lingering: all sent, the connection closes after it
    Reading --> Closed: the peer sent its last byte and nothing is left to answer
    Lingering --> Closed: the peer closes, or 5 seconds pass
    Closed --> [*]
```

### Memory robustness comes first

In a long-running server, a leak or a double free is worse than a little hidden work. So `Rc<|Conn|>` holds a connection's memory (below), and `defer` and arenas free the rest. Seeing when ARC's hidden `retain`/`release` runs ([W0601]) matters less here, so kssrv leaves it off.

### Every socket is non-blocking and multiplexed on one thread

**A blocking read or write cannot be used**: waiting partway through one connection would stop every other. `std/reactor` watches all sockets together for readable or writable. Instead:

* **Receiving** validates the head once, then waits for the declared byte count before parsing the complete request.
* **Sending** builds the bytes with `http.format_response`, and `Conn` holds how far it has sent.

**The interests are rebuilt before every wait** (`reactor.clear`, then registration). Kept by difference, they can leave a closed peer registered, or a connection never switched back from part-sent to part-read.

Caution: **Watch writable only while part-sent.** A socket whose send buffer is empty is always writable. Watched permanently, it makes `wait()` return at once, over and over, burning the CPU.

### The connection table is fixed-length; free slots are zero handles

The table is one `Rc<|Conn|>[MAX_CONNS]` (in `kssrv/conn.kspl`), indexed by `reactor`'s token for each socket. A free slot is `Rc.empty()`, told apart by `is_empty()`.

* **Why fixed-length**: concurrent connections need a cap anyway. A capped table need not grow, and going from token to slot is one subscript.
* **Why `Rc`**: read, build and send borrow from the slot, which only the outer loop drops, so those phases carry no ownership transitions.
* **`Rc<|Conn|>` looks after the memory's lifetime and nothing else.** `table_drop` calls `conn_close` to free the socket, arena, buffers and file before emptying the slot, at shutdown too.

### Each connection holds an arena, rewound per request

Several requests are in flight at once, so each connection has its own arena, `restore`d when a request finishes. The response has already been copied into the heap-side `outbuf`, so rewinding loses nothing.

### Memory is checked by the server's own heap count

**`/api/status` reports `heap_bytes`, the bytes the server holds on its heap** (`mem.heap_used_bytes`). The run `memory` (`kssrv/tests/memory.kspl`) checks that it comes back to its figure after each wave of clients that misbehave.

**The count, not the resident size the OS reports.** The resident size moves with the allocator's caching, so a check on it either fails at random or hides a leak in its slack. The count does not see memory held outside the allocator: the OS's socket buffers and the C library's own.

### A response is split into 'building' and 'sending'

`queue_*` only appends to `outbuf` and never touches the socket.

Caution: **Do not let the building code write to the socket.** When not everything can be sent, nobody would own how far it got.

### One readiness notification drives a capped amount of work

Each time a socket is reported ready, kssrv does a capped amount of work on it, so one busy client cannot starve the others (`conn_read` in `kssrv/server.kspl`).

| What is capped | By what |
| :-- | :-- |
| `read`'s repeats, and the requests handled in a row | `MAX_READ_ROUNDS` |
| The bytes held part-read | `http.MAX_HEAD_BYTES` plus the body cap |

Bytes not yet read stay in the socket and come back as readable at the next `wait()`.

**Requests already read do not come back**: no notification comes for bytes already in `inbuf`, as when a client sends several requests in one write. So a connection the cap stops with requests left is marked (`backlog` in `kssrv/conn.kspl`). The loop drives it before the next `wait()`, which then does not sleep (`drive_backlog` in `kssrv/server.kspl`).

**Records that TLS took in do not come back either.** One TLS read gives one record, and the records that came with it wait inside OpenSSL, not in the socket. So a connection whose TLS holds such bytes is driven the same way, once nothing waits to go out (`reads_held` in `kssrv/server.kspl`). A head longer than one record, or a head and its body sent as two records, arrives like this.

**A connection with a backlog is not read further** until the backlog is answered. So a client's later requests wait in TCP's window rather than piling up in `inbuf`.

Note: The check is "requests past the cap in one write are all answered" in `kssrv/tests/main.kspl`, once with the sending side left open and once closed. The records TLS holds are checked by `records_cases` in `kssrv/tests/https.kspl`.

### At a cap, the connection idle the longest makes room

**A browser keeps up to six connections to a host open, idle, for its next request.** Held against the caps, they would shut out a newcomer, or a second browser behind the same address, until the idle timer ran out. So at the table's cap, or at an address's (below), the connection idle the longest is closed and the newcomer takes its place (`make_room` in `kssrv/server.kspl`).

* **Idle means waiting with nothing under way** (`idle_kept`). No request is partly read and nothing is left to send. No page holds it, and no close or TLS work is in progress. Closing any other would cut something short. A client whose idle connection closes sends its next request on a new one (RFC 9112 §9.3.1).
* **The one quiet the longest goes** (`moved_us`): the one a client spoke on last is the likeliest to be used again.

**With none idle, an accepted connection is closed without a response.** Making it wait would mean tracking who is waiting, since when, and how many.

**The refusal is not silent.** The log says once that every slot is taken, and again when one comes free, with how many were refused meanwhile. `/api/status` counts them (`connections_refused`).

### A connection that passes nothing for a while is dropped

**A connection that has neither sent nor received a byte for `IDLE_CONN_US` is closed** by `sweep_done` (`kssrv/server.kspl`, which reads `moved_us` in `kssrv/conn.kspl`). Otherwise `MAX_CONNS` clients that connect and go quiet shut everyone else out.

* **A page's hold is exempt** (`GET /api/here`, `holding`): it is quiet by design, and closing it would read as the page having gone.
* **The clock restarts on every byte either way**, so a slow but moving transfer is not cut.

### A request has a deadline from its first byte

**A request still arriving `REQUEST_TIME_US` after its first byte is closed** by `sweep_done` (`request_since_us` in `kssrv/conn.kspl`). The idle timer alone does not bound it, because it restarts on every byte. A client sending one byte every few seconds would hold its slot for good (the attack called Slowloris).

* **One deadline for the head and body together.** The bodies taken facing outward are small (`MAX_REQUEST_BODY`), and a minimum rate would add a second figure to tune.
* **The clock starts at the request's first byte**, not at accept, so a keep-alive connection waiting between requests is the idle timer's to judge.

### One address holds only a few connections, facing outward

**A connection from an address that already holds `MAX_CONNS_PER_PEER` busy ones is closed at accept**, and counted in `connections_refused`. Where one of that address's is idle, the one idle the longest is closed instead (above). Without the cap one machine takes every slot. With `--local` every peer is this machine, so only the table's cap applies.

**Accepting comes last in each wakeup**, after its closes and the sweep (`accept_all` in `kssrv/server.kspl`). Accepted first, a connection already gone would still count against its address. So a client that closes one and reconnects at once would be refused.

### Parsing waits until there is something new to decide

**`conn_build` checks the head once it ends** (`head_decided`), including local authorization, before waiting for the declared body (`need`). `http.parse_request_head` uses the same parser as `http.parse_request`. So nothing is parsed again on every incoming byte.

**The head decides what can be answered before the body comes:**

* **Empty lines before a request line are dropped** (`skip_blank_lines`), as RFC 9112 §2.2 asks. A client may end a body with an extra CRLF.
* **Only HTTP/1.x is read.** A line naming `HTTP/2.0` gets a 505: read as 1.1, it would be answered in a protocol it did not ask for.
* **A body is asked for only where it would be taken.** A client waiting on `Expect: 100-continue` gets `100 Continue` only for a method its path takes (`static.takes_method`). Otherwise the refusal goes at once and the connection closes (`refuse_early`). Asked for, a body that a 405 then throws away would come in full, up to the cap.
* **A body in chunks gets a 411** whose body says to send a `Content-Length`. `std/http` reads no chunked request ("Chunks are read in a response only" in [`../../../std/docs/DESIGN-system.md`](../../../std/docs/DESIGN-system.md)). It tells a lone `chunked` (`chunked_request`) from the codings that stay a 400.

### A refusal of a whole request keeps the connection

**After a 403, 404, 405, 412 or 416, the connection stays open** (`keeps_after` in `kssrv/conn.kspl`). Each refuses what was asked for, of a request read whole, so the next request starts where it ended. A missing image would otherwise cost the browser its connection, and a request pipelined behind it would go unanswered.

Caution: **Close after any other refusal.** After a request that could not be read (a 400, a 411, a 413, a 431, a 505), there is no telling where the next one starts. A refusal answered before its body comes (`refuse_early`) closes too, for the same reason.

### A file is sent in chunks as the connection drains

**A file's body is read 16 KiB at a time as `outbuf` empties** (`queue_file`, `refill_from_file`), so a connection holds one chunk, not the file. Slow readers of a large file read whole would each hold a copy of it. The head names the size `stat` gave, and a file that shrinks meanwhile ends the connection short. The chunks per notification are capped, as reads are.

**A part of a file starts with a seek** (`io.File_stream.seek_to`), before the head is queued. A seek that fails can then still become a 500; after the head it could only cut the answer short.

### Every answer names its time, a file's its version

**Every answer carries `Date`** (`dated` in `kssrv/conn.kspl`), as RFC 9110 §6.6.1 asks of a server with a clock. `std/http`'s `Http_date` writes it from the seconds alone, with no C library, so every OS writes the same text.

**A file's answer names its validators** (`kssrv/cache.kspl`): a strong `ETag` and `Last-Modified`. A client sends them back and gets a 304 with no body while the file is unchanged.

* **The tag is the change time, to the nanosecond, and the size.** Hashing the bytes would cost a whole read for every check. Times to the second, as nginx keeps them, give two saves of one length in one second the same tag. The browser then keeps showing the first.
* **`Cache-Control: no-cache` makes the browser ask each time.** Without it a browser guesses how long a copy stays fresh from the file's age. A style edited and reloaded would then still show the old copy.
* **`If-Modified-Since` matches only the date sent, written the same**, as nginx's default does. A browser sends back what it was given, and a tag decides first anyway.

**One range is answered in part** (206, with `Content-Range`), so a video can be scrubbed and a download resumed. **Several ranges get the whole file**, which RFC 9110 §14.2 allows. A body of many parts serves no browser, and many overlapping ranges once exhausted Apache. A range that holds no byte gets a 416 naming the size.

### A folder named without its `/` is redirected

**`GET /sub` answers a 301 to `/sub/` where `sub` is a folder holding an `index.html`** (`path_to_rel`'s `folder` in `kssrv/static.kspl`). A browser resolves a page's relative links against its address, so `/sub` would fetch `/sub`'s images from the folder above.

* **The `Location` is the path as the client wrote it**, a `/` and the query, with no host. A host named there would be wrong behind a proxy or on another port.
* **Only a folder with an index is sent on.** One without is a 404 either way, so the redirect tells no more than before. The page under `--local` is `/`, which needs none.

### A file named with a `/` at its end is absent

**`GET /sub/f.txt/` answers 404 where `f.txt` is a file** (`path_to_rel`'s `not_folder` in `kssrv/static.kspl`). A `/` at the end names a folder, and the file is not one.

* **Served, the page would break.** Its relative links would resolve one level too deep, as `/sub/f.txt/pic.svg`.
* **A 404, not a redirect to `/sub/f.txt`.** The link that adds the `/` is the mistake, and a 404 shows it at once. A redirect would hide it, and give the file a second name that works.

### A name starting with a dot is not served

**A path with a name starting with `.` at any level answers 404**, as if absent (`fs.join_under`'s `hidden`). A root that is a checkout or holds settings has `.git/` and `.env`. **`.well-known` is served** (RFC 8615): certificate issuance and other discovery protocols read under it.

Each segment's long name is checked too, because Windows opens `.git` by its short name `GIT~1`. The rules are "A hidden name is found by its long name too" in `std/docs/DESIGN-system.md`.

### `read` returning 0 does not mean the connection is over

**A TCP connection has two directions, and `read`'s 0 only means the client closed its sending side** (a *half-close*). It can still be waiting for the response. Closing the connection there would lose the part of the answer still unsent.

**A half-closed connection is kept until nothing is left to send.**

* `peer_done` is raised, and the connection is not read again (EOF would come back as readable every time).
* Caution: **Do not watch it for readable.** `wait()` would return at once, over and over, burning the CPU. Once there is something to send, it is watched for writable.
* **Put the decision to close in one place** (`sweep_done`). No notification will come, so nothing else decides it, and without it the slot stays filled.

**Decide it by `read`'s answer, not by the event mark.** POSIX's `poll` shows a half-close only as `POLLIN`, while `WSAPoll` (Windows) raises `POLLHUP`. Folding `POLLHUP` into "it became unusable" would set off the chain above on Windows alone. `std/reactor` keeps the two marks apart (`ERR_OR_CLOSED`, `HANGUP`), and kssrv reads even on `HANGUP` until `read` returns 0. `make test-conventions` checks that the marks agree on both platforms.

Note: The check is in `keepalive_cases` in `kssrv/tests/main.kspl`. It closes only the sending side after a request, and waits for the answer.

### A connection reads what the peer sends after the answer

**Before closing a connection after its last answer, kssrv closes its sending side, then reads and throws away what the client still sends.** This goes on until the client closes or `LINGER_US` (5 seconds) passes (`lingering_since_us` in `kssrv/conn.kspl`, `conn_read` and `sweep_done` in `kssrv/server.kspl`). The same reader handles both phases with the same fairness cap and socket-error rules.

**Closing the socket with the peer's bytes unread makes the OS answer with a reset** (a TCP RST). The usual case is a client still sending a body past the cap, refused with a 413 as soon as the head names its length. On Windows a reset throws away what the client has not yet read, so the client sees a broken connection in place of the 413.

* **A lingering connection counts as closed for `open_serial`**: its answer is all sent, so a stop asked on it does not wait out the linger.
* **The time is capped**, so a peer that never stops sending cannot hold a slot.

Note: The check is "after a 413 it reads the rest of the body rather than resetting" in `kssrv/tests/main.kspl`.

### The server stops when no page is holding it

**`--idle=<seconds>` stops the server once no page has held it and nothing has been asked for that long.** The rule is "Keeping the server alive while a page is open" in [`../../../docs/SPEC-local-server.md`](../../../docs/SPEC-local-server.md). Why a held connection, and not a timer, is "A page asks the local machine through one protocol" in [`../../../docs/DESIGN-repository.md`](../../../docs/DESIGN-repository.md). Without the option the server stays up: a server told nothing must not stop itself.

Caution: **Stamp the clock for every request, in one place** (`queue_for_request` in `kssrv/static.kspl`). Stamped per entry point, the next one added is the one forgotten.

Caution: **Stamp it too when a page lets go of its hold** (`table_drop` in `kssrv/conn.kspl`). A page sends nothing while it holds the server. Counted from its last request alone, the wait would stop the server the moment a long-held page closed, and a reload would find no server.

`kssrv/tests/main.kspl` tests both halves: "a page holding it keeps it up past the wait" and "it stops itself once nothing holds it". With only the second, a server that never stayed up would pass. "It waits the whole time after the last page lets go" checks the second caution.

### The server stops when asked, once the answer is out

**`POST /api/stop` marks the connection that asked, and the accept loop stops once that connection is gone** (`stop_asked_by` / `open_serial` in `kssrv/conn.kspl`). A connection is dropped only after its last byte is sent, so the answer is out before the listener closes. The rule is "Stopping it when asked" in [`../../../docs/SPEC-local-server.md`](../../../docs/SPEC-local-server.md). Why it is a request and not a signal is "A page asks the local machine through one protocol" in [`../../../docs/DESIGN-repository.md`](../../../docs/DESIGN-repository.md).

`kssrv/tests/main.kspl` tests both halves ("a refused stop leaves it answering" and "it stops once it has answered"), for the same reason as the idle stop.

### The server stops when it cannot wait

**A failed wait pauses before the next one, and ten failures in a row stop the server with exit code 1** (`MAX_POLL_FAILURES` in `kssrv/server.kspl`). The pause starts at 10 ms and doubles up to 1 s. Without it, a wait that fails at once each time would take a whole core and write a log line each turn. A failure that passes clears within those three seconds. One that stays never clears, and a server that cannot wait answers nobody while it holds the port.

No test makes the wait fail. `poll` refuses only on a limit of the OS or on memory, and a test cannot bring either about in the server.

### A panic ends the server; the service manager restarts it

**A panic stops the whole process, and kssrv does not catch it or restart itself.** A panic means a check inside kssrv found its own state wrong. A connection's slot, the table or the heap count may then be wrong too. Serving on from that state could hand one client another's bytes, or a file outside the root.

**Starting it again is the service manager's job**: systemd on Linux, a service wrapper on Windows ("Keep it running as a service" in [kssrv](../README.md#keep-it-running-as-a-service)). It starts a new process, so nothing from the old state survives. It also restarts the server after a signal, after ten failed waits (`MAX_POLL_FAILURES`) and after a reboot. A restart inside kssrv could do none of these.

* **A crash loop is bounded by the manager's limits**: the README's unit stops after five starts in a minute and shows the unit as failed. A loop inside kssrv would need limits of its own, and its log would hide them.
* **A second process that watches the first is not added.** It would be a service manager written again, one more program to keep running, and it could crash too.
* **What it gives up**: run by hand, a crashed kssrv stays down until a person starts it. The servers that ksmd and ksagent start are replaced at the next opening, as their launcher does not reuse a server that no longer answers.

## Files and the API

Kssrv serves files from under its root and answers JSON under `/api/`. Every path is checked so that no request reaches a file outside the root.

### The path is checked after the decode

**The path part of the request target is *percent-decoded* (`%2e` becomes `.`) once, by `url.decode_component`.** **Only then does `fs.join_under` check that it stays under the root. The order is everything.** Checked first, `%2e%2e` passes the check and then becomes `..`. So the regression in `kssrv/tests/main.kspl` sends encoded strings too.

Caution: **Decode a path with `decode_component`, which keeps a `+`.** `+` means a space only where a form wrote the query (`parse_query` reads it so; `parse_uri_query` does not). **`path=` keeps its `+` too** (`path_param` in `kssrv/api.kspl`): no form writes it, and it names a file. Mistaking one for the other makes a file with `+` in its name unreachable.

**A target may name the server too** (`GET http://host/path`, the absolute form), which RFC 9112 §3.2.2 asks a server to take. `conn.split_target` takes the host out of it. Under `--local`, the host check then judges that host, not `Host`, as the RFC has the server ignore `Host` here.

**A refused path returns 403, not 404.** What was refused is the path's shape; whether a file of that name exists was never checked.

**A name longer than the file system holds returns 404, not 403**, on every OS. No file can stand there, so it is not found; nothing was refused. The OS cannot look such a name up, so `fs.join_under` takes it as absent. The rule is "A path stays under the root by refusal, not comparison" in `std/docs/DESIGN-system.md`. `fs.join_under` also refuses every spelling that Windows reads as another name, on every OS: a `\`, a short name's `~1`, a wildcard, a device name and the rest. A read of `COM1` never returns when nothing is attached, so one request would stop this single-loop server. The forms and their reasons are "A path from outside goes through one door" in `std/docs/DESIGN-system.md`.

Caution: **Do not add a check of a path's parts here.** Each of the four Windows holes that kssrv once fixed alone was a form that one check missed. A form found later is added to `fs.join_under`, which ksagent shares.

**A test made of generated paths holds the door to its outcome, not to a list of forms** (`kssrv/tests/paths.kspl`). Each hole so far was found by a review, never by a test, since each was a form nobody had listed. So the test builds paths at random from pieces each OS reads in its own way. It checks each path two ways:

* **At the door alone**, against a model of how POSIX and Windows read the text, on every OS. The model follows each OS, not the door's list. So a form the door forgets fails, whichever rule it slips past.
* **Through a running server**, where every answer must agree with the door. Afterwards nothing outside the root and no dot name under it may have changed.

**Both parts also count each path's file-system lookups** (`fs.lookups`), as thousands of `/` once cost one lookup each, 19 ms a request. The door may make a few for each name in the path, never one for each `/`. The server's count comes from `fs_lookups` in `/api/status`, read before and after each request. A listing also reads its folder, so it may make a few more for each name there.

**A count, not a time.** A time bound failed on Windows while the code was right: a busy runner or a virus scanner made one request 50 times slower than another. A count is the same on every machine.

### `/api/` does not go through static serving

Everything under `/api/` is dispatched by the routing table alone, even over a directory named `api` under the root. **Every answer there is JSON, a refusal's included**, so a client of the API reads one form ("The JSON API" in [`SPEC-api.md`](SPEC-api.md)).

Caution: **Check a path in the query too.** An API taking `?path=` goes through the same `fs.join_under` as static serving. **A read lets a dot name through, and a write refuses it with 403.** Only the holder of the token reaches either, and the page reads what the person keeps under the root. A write to `.git/config` can set a command that the next `git status` runs, so the token would run that command on the machine. `GET /api/list` leaves out every name that `fs.join_under` would refuse with dot names kept back, so the dialog offers no name that the server then refuses. It also refuses to list a hidden folder, as no listing names one.

### The counters are held in plain global variables

The counters `/api/status` returns sit in one `priv $stats`. On a one-thread server, handling a connection and reading the counters happen in the same loop, so no locking is needed.

### No process is started

**kssrv starts no program on a request.** A program's own endpoints may: ksmd's server runs its builder for a page's own functions, and only for bytes the person allowed. Its own documents set that build. The rule is "Only five things can be asked for" in [`../../../docs/SPEC-local-server.md`](../../../docs/SPEC-local-server.md). The reason is "No program is started, except one closed build", inside "A page asks the local machine through one protocol" in [`../../../docs/DESIGN-repository.md`](../../../docs/DESIGN-repository.md).

## The log

Every log line goes through one buffered logger on the server's one thread. The buffer is written out at most every 0.2 seconds, except for start-up lines, errors and warnings.

### The log is flushed at fixed intervals, not per line

`stdout` stays buffered and is flushed just before `wait()`, **once `FLUSH_GAP_US` has passed since the last flush** (`kssrv/server.kspl`).

* **Only the start-up lines are written at once**, before the loop, because whoever waits for the server watches for them. `kssrv/tests/start.kspl` waits for `kssrv: I: listening on`, and an opener that starts the server for `kssrv: I: open `.
* **An idle server still flushes a new line in the same round**, since an arriving connection makes `wait()` return at once.

Caution: **Do not flush per line.** A flush blocks the accepting thread and happens twice per connection, so a slow destination stalls static serving, on Windows most. No gate measures this.

**A line that must show in the log after a crash is written at `error` or `warning`.** `std/log` writes a line of either severity out the moment it closes ("Error and warning lines are flushed at once" in [`../../../std/docs/DESIGN-core.md`](../../../std/docs/DESIGN-core.md)).

**A line written through `at` stays open until the next one starts.** Every way out of `main` runs `done` (the logger's `defer`), so the lines before a crash are written. The accept loop's `accept failed` and `poll failed` close with the next line or at the flush interval.

### One buffered logger

Every line goes through one `std/log` logger, made by `prog.log_new()` and passed on. **It writes to `io.out()`** for the flush discipline above; `io.err()` is unbuffered.

**No logging thread is added.** `std/log` writes on the caller's thread, and kssrv has one thread, so every line is written without a lock.

Caution: **Do not write from a second thread.** A logger used from two threads cuts a line in two, since a line stays open until the next one starts.

**Do not hold the logger in a file-level variable.** `Log`'s fields belong to `std/log`, so it could only be a null pointer filled in later. The server could then be up but unable to speak.

The usage text is not a log line: it has no severity and is always printed, so it stays a plain write to `io.err()`.
