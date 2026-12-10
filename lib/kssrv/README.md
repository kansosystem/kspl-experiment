# kssrv

kssrv is a small web server written in KSPL, as a library. A program hands it a folder, and kssrv serves the files under it over HTTP. It also answers a JSON API under `/api/`: the server's status, and the file endpoints that a local page uses.

Three programs are built on it, each with a `main` of a few lines:

| Program | What it serves | HTTPS |
| :-- | :-- | :-- |
| `serve_folder`, this package's example ([`kssrv/examples/serve_folder/main.kspl`](examples/serve_folder/main.kspl)) | A folder, to any machine on the network | With `--cert` and `--key`. It links OpenSSL |
| ksmd's server | ksmd's editing page and a folder's documents, on this machine alone. It adds the endpoints of a page's own functions | No. It links no OpenSSL |
| ksagent's server | ksagent's chat page and the folder it asks about, on this machine alone | No. It links no OpenSSL |

This page is for whoever wants to run `serve_folder`, build a server on kssrv, call one, or change kssrv. The quickest try is the first four lines under "Run it", then opening `http://localhost:8080/` in a browser, which shows `./public/index.html`.

## Run it

```sh
make serve-folder                          # -> out/serve_folder.exe
mkdir -p public                            # the folder to serve; the repository has none
echo '<h1>Hello</h1>' > public/index.html
./out/serve_folder.exe 8080 ./public       # serves ./public on 0.0.0.0:8080
./out/serve_folder.exe 8080 ./docs --page=ui/app.html   # `/` is returned as this file
./out/serve_folder.exe 8443 ./public --cert=cert.pem --key=key.pem   # HTTPS on 0.0.0.0:8443
```

**Building `serve_folder` needs OpenSSL 1.1.1 or later**, which it links for HTTPS: `libssl-dev` on Debian and Ubuntu, `mingw-w64-ucrt-x86_64-openssl` on MSYS2. On macOS, install Homebrew's `openssl@3` and point `LIBRARY_PATH` at its `lib` folder ("Pitfalls" in [kscrypt](../kscrypt/README.md)).

The port and the root are **positional**; no environment variable fills either in. The port is a whole number from 0 to 65535, and options follow in any order.

**Port 0 lets the system choose a free port.** The line `kssrv: I: listening on <host>:<port>` names the port the server got. The tests start every server this way, so two runs on one machine do not ask for the same port.

| Option | What it does |
| :-- | :-- |
| (none) | Serves the files to any machine on the network. No file endpoint exists |
| `--page=<file>` | **Names the one file returned for `/` and `/index.html`.** The server does not start when it names a folder, a FIFO or a device, or nothing. It can sit outside the root ("Where it listens" in [`docs/SPEC-local-server.md`](../../docs/SPEC-local-server.md)) |
| `--idle=<seconds>` | **Stops the server once nothing has been asked for that long.** It takes 1 to 604800 (one week); the server does not start on another value. Absent, it stays up |
| `--cert=<file>` | **Answers HTTPS on the port, with this PEM certificate chain**: the server's own certificate first, then each one that issued the one before it. It needs `--key` |
| `--key=<file>` | **The private key of `--cert`**, in PEM, with no passphrase, readable by this account alone ("Serve HTTPS" below) |

## Build a server of your own

**A program serves through three calls of [`kssrv/server.kspl`](server.kspl)**: `offer` adds the shared options to its command line, `check` reads them, and `run` serves.

```kspl
import "kssrv/server"
import "std/argparse"
import "std/mem" { Arena }

fn main(): I32
    $lg: = server.log_new()
    defer lg.done()
    defer arena: = Arena(4 * 1024)
    $options: server.Options = ::{ .local = true }
    cli: = argparse.Parser.create("my_server", "serves my page on this machine alone", arena)
    server.offer(cli, options@)
    cli.parse_or_exit()
    failed: = server.check(cli, options@, lg@)
    if failed != 0
        return failed
    return server.run(options@, lg@, .none, .none)
```

* **`Options.local` makes a local server**, reachable from this machine only. It prints a token (a secret string) that every request but the page must carry, and opens the file endpoints. It needs `--page`, since the token's URL opens the page. The rules are [`docs/SPEC-local-server.md`](../../docs/SPEC-local-server.md).
* **A program adds endpoints of its own** under `/api/` with a `conn.Endpoints` value, the third argument of `run`. They exist for local use alone, behind the same checks. ksmd's server adds `/api/allow` and `/api/build` this way.
* **HTTPS is a `conn.Secure` value**, the fourth argument, which `https.load` makes from a certificate and its key. **Only [`kssrv/https.kspl`](https.kspl) names kscrypt**, so a program that does not import it links no OpenSSL. A local server takes no certificate, since its traffic never leaves the machine.

## Serve HTTPS

**With `--cert` and `--key`, the port answers HTTPS only.** A plain HTTP request there gets a 400 in plain text that says to use `https://`.

**The certificate and the key are checked before the port is taken.** The server does not start when one is wrong, and its error line says what to do. It refuses a key that does not belong to the certificate. Each other check and warning, and why it is made, is in "HTTPS" in [`lib/kssrv/docs/DESIGN-server.md`](docs/DESIGN-server.md#https).

To make a certificate for a test, with OpenSSL 1.1.1 or later:

1. Make a key and a certificate that the key signs itself. Put your server's name in both places:

   ```sh
   openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 90 \
     -subj /CN=myhost.example -addext subjectAltName=DNS:myhost.example \
     -keyout key.pem -out cert.pem
   ```

2. Make the key readable by you alone: `chmod 600 key.pem`.
3. Start `serve_folder` with `--cert=cert.pem --key=key.pem`.

**A browser warns about such a certificate, because no authority it trusts signed it.** For other people's browsers, get a certificate from an authority. Let's Encrypt gives `fullchain.pem`, which holds the intermediate certificate, and `privkey.pem`.

To take the passphrase off a key, run `openssl pkey -in locked.pem -out key.pem`, type the passphrase once, then `chmod 600 key.pem`. `openssl x509 -in cert.pem -noout -enddate` prints when a certificate expires.

## Keep it running as a service

**After a panic, the server stops and does not start itself again.** For a site that must stay up, let the service manager of the OS start it and restart it. The reason is "A panic ends the server; the service manager restarts it" in [`lib/kssrv/docs/DESIGN-server.md`](docs/DESIGN-server.md#a-panic-ends-the-server-the-service-manager-restarts-it).

### On Linux, with systemd

1. Make an account for the server alone, and install the program:

   ```sh
   sudo useradd --system --no-create-home --shell /usr/sbin/nologin serve_folder
   sudo install -m 755 out/serve_folder.exe /usr/local/bin/serve_folder
   ```

2. Give the key to that account, readable by it alone. The server does not start with a key that others can read, or that another account owns:

   ```sh
   sudo mkdir -p /etc/serve_folder
   sudo cp fullchain.pem privkey.pem /etc/serve_folder/
   sudo chown serve_folder:serve_folder /etc/serve_folder/privkey.pem
   sudo chmod 600 /etc/serve_folder/privkey.pem
   ```

3. Write this unit to `/etc/systemd/system/serve_folder.service`. Change the port, the folder and the file names to yours. Keep the folder out of `/home`, which the unit hides:

   ```ini
   [Unit]
   Description=serve_folder web server
   After=network-online.target
   Wants=network-online.target
   # At most 5 starts in 60 seconds; then the unit stays failed until a person acts.
   StartLimitIntervalSec=60
   StartLimitBurst=5

   [Service]
   User=serve_folder
   Group=serve_folder
   ExecStart=/usr/local/bin/serve_folder 443 /srv/www --cert=/etc/serve_folder/fullchain.pem --key=/etc/serve_folder/privkey.pem
   Restart=on-failure
   RestartSec=2
   # Ports below 1024 need this capability, and the server gets no other.
   AmbientCapabilities=CAP_NET_BIND_SERVICE
   CapabilityBoundingSet=CAP_NET_BIND_SERVICE
   NoNewPrivileges=true
   ProtectSystem=strict
   ProtectHome=true
   PrivateTmp=true
   ReadOnlyPaths=/srv/www /etc/serve_folder

   [Install]
   WantedBy=multi-user.target
   ```

4. Start it now and at each boot: `sudo systemctl enable --now serve_folder`. `journalctl -u serve_folder` shows its log.

**What each line buys:**

* **`Restart=on-failure`** starts the server again after a panic, a signal, or an exit code other than 0. `systemctl stop` is not a failure, so a stop stays a stop.
* **`StartLimitBurst` bounds a crash loop.** A key that the server refuses fails each start at once. After five tries in a minute, systemd stops trying and `systemctl status serve_folder` shows why.
* **The rest takes away what the server never needs.** Facing outward, it writes no file and starts no program. So the whole file system can be read-only for it, `/tmp` its own, and `/home` hidden.
* **Leave out `--cert` and `--key` for plain HTTP**, and the key's steps with them.

**A renewed certificate takes effect at the next start.** Copy the new files as in step 2, then run `sudo systemctl restart serve_folder`. A renewal tool's deploy hook can do both.

### On Windows

**`serve_folder` is a console program, with no Windows service of its own.** Windows's service manager cannot start it directly. Task Scheduler restarts a task only when it fails to start, not when it ends with an error. A service wrapper fills the gap. WinSW, for example, restarts the program with this in its XML file:

```xml
<service>
  <id>serve_folder</id>
  <name>serve_folder</name>
  <description>serve_folder web server</description>
  <executable>C:\serve_folder\serve_folder.exe</executable>
  <arguments>443 C:\www --cert=C:\serve_folder\fullchain.pem --key=C:\serve_folder\privkey.pem</arguments>
  <onfailure action="restart" delay="10 sec"/>
</service>
```

**On Windows the server does not check who can read the key**, since an ACL decides that. Give the service's account alone the right to read the key file.

## What is here

| File | What it holds |
| :-- | :-- |
| [`kssrv/server.kspl`](server.kspl) | The shared options, the accept loop (the loop that takes new connections and serves the open ones) and `run`. Also the one logger that a run writes through |
| [`kssrv/static.kspl`](static.kspl) | Every request's first step, which sends `/api/` to `api.kspl`, and static serving: which file a request names under the root, and the answer that returns it |
| [`kssrv/conn.kspl`](conn.kspl) | One connection's state, how a response is queued, and the traits a program fills: its own endpoints and HTTPS |
| [`kssrv/link.kspl`](link.kspl) | Each connection's bytes, through TLS where it has some, without naming a TLS library |
| [`kssrv/api.kspl`](api.kspl) | The endpoints under `/api/` and their routing table |
| [`kssrv/https.kspl`](https.kspl) | The checks on the certificate and key at start, and TLS for each connection. The one file that names kscrypt |
| [`kssrv/guard.kspl`](guard.kspl) | What guards a local server: its token, the host a request names, and the headers on an answer |
| [`kssrv/window.kspl`](window.kspl) | The start of a browser window for a page served on this machine, or of a tab |
| [`kssrv/place.kspl`](place.kspl) | A window's place and size, kept in a file between runs, and the system's folder for such state |
| [`kssrv/page/`](page/) | The browser's side of the local protocol (`client.js`), and the step that builds a page into the one file `--page` names (`bundle.kspl`). ksmd's page and ksagent's chat page are built with both. `place.js` sets a window's place |
| [`kssrv/examples/serve_folder/`](examples/serve_folder/) | The example: a folder served to other machines |
| [`kssrv/tests/`](tests/) | The tests `make test` runs ("The tests" below) |
| [`lib/kssrv/docs/`](docs/) | The client agreement and the design ("Further reading" below) |

## What the console says

The server prints one line when a connection opens and one when it closes, with the peer's address and how many are open.

```
kssrv: I: conn #4 from 192.168.137.50:54323 (open 2)
kssrv: I: conn #4 closed (open 1)
```

Every line gives kssrv's name, the severity (`E` error, `W` warning, `I` information, `H` hint) and what happened, in `std/log`'s format. So a run can keep only the lines severe enough. Every program built on kssrv writes `kssrv:`, so a launcher reads one form.

## How it holds up under load

Idle, it uses no CPU. **What it holds on its heap comes back to the same figure** after waves of badly behaved clients. They never finish a request, send headers past the cap, or disconnect mid-response. The run `memory` ([`kssrv/tests/memory.kspl`](tests/memory.kspl)) reads `heap_bytes` from `/api/status` after each wave.

## The tests

**`make test` runs them from this folder** ([`kssrv/Makefile`](Makefile)). It needs a `ksplc`, a C compiler and OpenSSL 1.1.1 or later, which the tests' server links for HTTPS through [kscrypt](../kscrypt/README.md) (`libssl-dev` on Debian and Ubuntu).

* **The unit tests come first**: the guard's rules and each system's browser command ([`kssrv/tests/units.kspl`](tests/units.kspl)).
* **Then a real server, driven from outside** ([`kssrv/tests/main.kspl`](tests/main.kspl)). The tests' server ([`kssrv/tests/server.kspl`](tests/server.kspl)) takes every option the library offers, `--local` among them. The tests start it again and again, and check what it answers.
* **Last, the example**: `serve_folder` serves a file, and has no file endpoint.

kssrv names itself in [`kssrv/ksplc.toml`](ksplc.toml), so a copy of this folder, with kscrypt beside it, runs them the same way. `make` alone builds both servers into this folder's `out/`.

**The run `paths` throws generated paths at every endpoint that takes one** ([`kssrv/tests/paths.kspl`](tests/paths.kspl)). It checks that nothing outside the root is reached, and that no write lands on a dot name. `make test` replays one fixed seed. `make test-fuzz` sends ten times as many paths, and `FUZZ_ARGS="--seed=N --trials=N"` picks others. A failure prints the line that runs it again.

**A failing check does not stop the run.** The closing `RESULT:` line is printed after every server the run started has stopped, so none is left on its port for the next run ([`std/verdict.kspl`](../../std/verdict.kspl)).

## Further reading

| Document | What it is for | Who reads it |
| :-- | :-- | :-- |
| [`lib/kssrv/docs/SPEC-api.md`](docs/SPEC-api.md) | What each request returns, the JSON API under `/api/`, and the limits a caller writes against. | Whoever calls a server built on kssrv from their own code |
| [`lib/kssrv/docs/DESIGN-server.md`](docs/DESIGN-server.md) | Why it is shaped this way: one thread for every connection, a fixed-size connection table, an arena per connection, and HTTPS in one file. | Whoever changes kssrv |
| [`lib/kssrv/docs/DESIGN-local.md`](docs/DESIGN-local.md) | Why the guard and the browser window are parts a program can take alone, and what stays outside them. | Whoever changes kssrv, or serves a page of their own |
| [`kssrv/SURFACE.txt`](SURFACE.txt) | The published API. `make surface` writes it, and `make test-surface` checks it ([`docs/SPEC-gates.md`](../../docs/SPEC-gates.md)). | Whoever builds on kssrv |
| [std](../../std/README.md) | The `net` / `reactor` / `http` / `json` it is built on; `ksplc doc std` lists every file std publishes. | Whoever changes kssrv |
