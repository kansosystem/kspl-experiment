# Reporting a security problem

**Do not report a vulnerability in an Issue**, which anyone can read before the fix. Report it from GitHub's `Security` tab → `Report a vulnerability`, which only the administrators see.

## What counts as a vulnerability

**A vulnerability is anything that lets the author of an input take over execution or writing.** A crafted file, frame or request makes the program run code, or reach memory or files, that it must not. These are in scope:

| Part | In scope when a crafted input makes it … |
| :-- | :-- |
| `ksplc` (the compiler) | Execute arbitrary code, or write outside its allowed range |
| An analyzer in `std/` (JSON, URL, regex, etc.), or `ksai`'s safetensors reader | Read or write out of range |
| `ksos/net`'s receive path (the OS's network code), on a crafted frame | Read or write out of range |
| `ksmd` (the document editor) | Read or write a file outside its workspace, write unintentionally, or run a script in the page, depending on an opened document's contents |
| kssrv (the server library), on a crafted request | Serve or list a file outside its root, or read or write out of range |
| A local server built on kssrv, such as ksmd's | Answer `/api/` without the token |
| `ksagent` (the folder assistant), on a crafted `.docx` or `.xlsx`, `ksoffice` or `kszip` on a crafted zip, `ksxml` on a crafted XML document, or `ksimage` on a crafted PNG | Read or write out of range |
| `kssound` (the sound library), on a crafted WAV file | Read or write out of range |
| `ksagent`'s chat page | Run a script in the page from a file's or an answer's contents, or give another site its token, which reads and writes the folder |
| A document's own functions (ksmd's server with `--builder`, and ksmd's worker) | Build or run any of a document's own code before the person allows that exact file: its path and its bytes. Read a file outside the closed build, or run anything on the machine but the build. Or, from the worker, reach the page, the files or the network |

**Nothing of a document's own code is built or run until you allow that exact file.** A build or a run of bytes not allowed is in scope, whatever asked for it.

**A compiler crash on corrupted input is not by itself a vulnerability.** It is an ordinary defect, so an Issue is fine. So is a program that announces a stop, or runs for very long, on a crafted input: it takes over nothing.

## What Kanso does not promise

**Know these limits before you give Kanso something from a stranger.**

| What you do | What Kanso does not do |
| :-- | :-- |
| Run a stranger's KSPL program, with `ksplc run` or as an executable | Confine it. It can do whatever you can do on the machine |
| Write a program in KSPL | Prove that every program keeps its memory safe. Pointer arithmetic, a hand-built slice and a call into C are not checked. `ksplc lint --lint=W0602=on <file>` lists those places |
| Put a program of your own on the network | Bound its cost for you beyond each reader's caps on size. Set a limit on time and memory outside it |

**The readers cap what one input can cost, and the caps are part of each package's API** (`Limits` in `ksxml`, `kszip` and `ksimage`). Within those caps, an input can still take seconds.

## Out of scope, and what goes upstream

| Where the problem is | What to do |
| :-- | :-- |
| OpenSSL, which `kscrypt` passes its work to | Report it to that project |
| OpenBLAS, which the optional BLAS build passes its work to | Report it to that project |
| `.devcontainer/`, a local tool and not something shipped | Out of scope |
