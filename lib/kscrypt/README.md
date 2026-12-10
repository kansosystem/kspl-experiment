# kscrypt

kscrypt provides a binding for OpenSSL. A *binding* lets KSPL code call a C library. OpenSSL provides Transport Layer Security (TLS), the encryption used by `https://`. It also provides the algorithms under TLS. The binding contains only KSPL code and calls the library directly. Install the library where you build the program.

**A program imports `kscrypt/tls`, `kscrypt/tls_server` or `kscrypt/session` for TLS.** It imports `kscrypt/kem` and `kscrypt/sign` for the post-quantum algorithms, which hold against an attacker with a quantum computer. The package holds all of OpenSSL's binding, the TLS half (libssl) and the cryptography half (libcrypto) alike, so its name says cryptography, not TLS.

Use kscrypt for encrypted connections, and for keys and signatures that must hold in the future. The library is not part of the toolchain (KSPL's compiler and the C compiler it uses), so kscrypt stays outside `std`, which needs no additional libraries. [`lib/kscrypt/docs/DESIGN-bindings.md`](docs/DESIGN-bindings.md) explains this separation and how OpenSSL's macros are reached without headers.

## Run it

Run `make test` from this folder with `ksplc`, a C compiler, and the library installed ([`lib/kscrypt/Makefile`](Makefile)). If a library cannot link, the tests report `SKIPPED` and name it. [`lib/kscrypt/ksplc.toml`](ksplc.toml) declares the package name. A copy of this folder runs the same tests independently.

`make test-kscrypt-fuzz` from the root, or `make test-fuzz` here, sends broken handshakes to both halves over the loopback, on a fixed seed ([`lib/kscrypt/tests/fuzz_main.kspl`](tests/fuzz_main.kspl)). The seeds are a real handshake's bytes, which [`lib/kscrypt/tests/make_fuzz_seeds.kspl`](tests/make_fuzz_seeds.kspl) captured. It skips as the tests do without the libraries, and uses the address sanitizer's runtime where the C compiler holds one.

## What is here

| File | Content | What it needs installed |
| :-- | :-- | :-- |
| [`lib/kscrypt/tls.kspl`](tls.kspl) | A TLS client using a `std/net` connection. It verifies the certificate and host name | OpenSSL 1.1.0 or later (`libssl-dev`) |
| [`lib/kscrypt/tls_server.kspl`](tls_server.kspl) | The server half: a PEM certificate chain and its key, and one connection's TLS on a non-blocking `std/net` connection | OpenSSL 1.1.1 or later |
| [`lib/kscrypt/session.kspl`](session.kspl) | The client half on a non-blocking `std/net` connection, for one event loop where nothing waits. It holds the core both halves share | OpenSSL 1.1.0 or later |
| [`lib/kscrypt/kem.kspl`](kem.kspl) | A key encapsulation (KEM): ML-KEM-512, 768 and 1024 (FIPS 203), and the hybrid X25519MLKEM768 that TLS uses | OpenSSL 3.5 or later |
| [`lib/kscrypt/sign.kspl`](sign.kspl) | Signatures: ML-DSA-44, 65 and 87 (FIPS 204), and the twelve SLH-DSA sets (FIPS 205) | OpenSSL 3.5 or later |
| [`lib/kscrypt/crypto.kspl`](crypto.kspl) | What the other files share: `Crypto_error`, and `clear` for secret bytes | OpenSSL 3.0 or later, where a program calls it |
| [`lib/kscrypt/tests/`](tests/) | Tests using loopback connections. [`lib/kscrypt/tests/cert.kspl`](tests/cert.kspl) makes each key and certificate in memory, and a package that uses kscrypt can take them for its own tests | OpenSSL 1.1.1 or later, for the Ed25519 keys. The post-quantum tests need 3.5, and say `SKIP` on an older one. [`lib/kscrypt/tests/kat_data.kspl`](tests/kat_data.kspl) holds NIST's known-answer vectors |

Run `ksplc doc lib/kscrypt/<file>` to list a file's published API.

## The post-quantum algorithms

**Two programs agree on a secret with `kem`.** The receiver makes a key pair and sends its public key. The sender encapsulates to that key, and sends the ciphertext:

```kspl
import "kscrypt/crypto"
import "kscrypt/kem" { Kem_key, Kem_kind }

fn agree(): Void!crypto.Crypto_error
    kind: = Kem_kind.ml_kem_768
    defer $receiver: = Kem_key.generate(kind)!
    $public: U8[1184] = ::{} // kind.public_key_len()
    receiver.public_key(U8$[]::public)!
    // The sender, holding only `public`:
    $ciphertext: U8[1088] = ::{} // kind.ciphertext_len()
    $sent: U8[32] = ::{} // kind.secret_len()
    kind.encapsulate(U8[]::public, U8$[]::ciphertext, U8$[]::sent)!
    // The receiver, given `ciphertext`:
    $got: U8[32] = ::{}
    receiver.decapsulate(U8[]::ciphertext, U8$[]::got)!
    // `sent` and `got` hold the same secret. Derive the keys from it, then clear it.
    crypto.clear(U8$[]::sent)
    crypto.clear(U8$[]::got)
```

**A signer signs with `sign`, and anyone holding its public key verifies:**

```kspl
import "kscrypt/crypto"
import "kscrypt/sign" { Sign_key, Sign_kind }

fn sign_and_check(message: U8[]): Bool!crypto.Crypto_error
    kind: = Sign_kind.ml_dsa_65
    defer $key: = Sign_key.generate(kind)!
    $public: U8[1952] = ::{} // kind.public_key_len()
    key.public_key(U8$[]::public)!
    $signature: U8[3309] = ::{} // kind.signature_len()
    key.sign(message, U8$[]::signature, "example.org release v1")!
    return kind.verify(U8[]::public, message, U8[]::signature, "example.org release v1")
```

* **Use ML-KEM-768 and ML-DSA-65 where nothing decides otherwise.** Other sets are for a rule that names one, or for keys that must stay small or strong.
* **Every byte string has one length per set**, which `public_key_len`, `ciphertext_len`, `secret_len`, `signature_len` and `seed_len` give. A buffer of another length is `bad_input`, and nothing is written.
* **OpenSSL before 3.5 answers `unsupported`.** `kind.supported()` tells in advance, so a program can fall back or say so. The TLS files still work on 1.1.0 and later.

## Pitfalls

**`read` and `write` have no deadline; `read_for` and `write_all_for` do.** `Tls_stream.connect` opens the TCP connection with the wait of `std/net`'s `Tcp_stream.connect`. It then gives the handshake `handshake_ms` milliseconds, and fails with `handshake_timed_out` past that time. `read`, `write` and closing the stream wait for the peer for as long as it takes, so a silent peer can hold the caller. Where every move must end in time, use `read_for` and `write_all_for`, which `std/net`'s `Byte_stream` names. `std/http` speaks HTTP over a `Tls_stream` through them.

**The client trusts the system's CAs, or only those in `ca_file`.** `Tls_stream.connect` takes a PEM file of CAs for a server the system's CAs do not vouch for. An example is a server a person set up on their own network. Given, the file replaces the system's CAs.

**The certificate's name can differ from the address connected to.** `Tls_stream.connect` checks the certificate against `host`, unless `server_name` names another. Use it for a server reached at an address its certificate does not hold, such as a test server on `127.0.0.1` that holds the certificate for `192.168.0.10`. The name is also sent as SNI. No parameter turns the check off.

**The server half never waits, so its caller keeps every deadline.** Each call on a `Tls_session` returns `would_block` where the socket is not ready. The caller waits for the socket, and closes a connection whose handshake takes too long.

**A client in one event loop uses `Tls_client_session`, not `Tls_stream`.** Connect the socket, make it non-blocking, then call `start` with the certificate's name. Call `step` until the handshake finishes, and keep the deadline in your loop. It verifies as `Tls_stream.connect` does. `start` reads the CA store, so it takes longer than any `step`.

**A server can ask clients for their certificates, and be held to TLS 1.2.** `require_client_cert` takes the CAs a client's certificate must come from. `limit_to_tls12` and `use_tls12_ciphers` meet a device that speaks one version and one suite. The client sends its own certificate through `own_cert_file` and `own_key_file` of `Tls_stream.connect`.

**A changed ciphertext decapsulates without an error.** It gives a secret unrelated to the sender's (FIPS 203's implicit rejection). So derive keys from the secret and check the first message under them, rather than trusting the secret itself.

**Sign and verify with the same context string, and choose one per purpose.** The context names what a signature is for, so a signature made for one purpose does not verify for another. It is a parameter of each call, never defaulted, so a caller cannot forget it without writing `""`.

**Store a private key as its seed, and clear the seed's buffer after use.** `seed` writes the smallest form a key is made from again: 64 bytes for ML-KEM, 32 for ML-DSA. `crypto.clear` overwrites a secret in a way the C compiler cannot leave out. The keys themselves stay inside OpenSSL, which clears them when `free` runs.

**TLS takes the hybrid on its own.** With OpenSSL 3.5 or later, a kscrypt client and server agree on X25519MLKEM768 with no setting. An older peer, or an older OpenSSL, falls back to X25519.

**The server half never asks for a passphrase.** `Tls_server.load` refuses a key protected by one as `key_encrypted`, so no start waits for a person at the keyboard.

Linking combines the compiled program with its libraries:

* A missing library causes a link failure after compilation, and the linker message names `-l<name>`. If the library is outside the search path, such as Homebrew's OpenSSL on macOS, set `LIBRARY_PATH`.
* The binding links OpenSSL as `ssl` and `crypto` on Linux, macOS, and MSYS2. The MSVC toolchain uses `libssl` and `libcrypto`, so it cannot link this binding.

## Further reading

* [`lib/kscrypt/docs/DESIGN-bindings.md`](docs/DESIGN-bindings.md) explains the separation from `std`, access to C macros and `long`, and each binding's checks.
* [`lib/kscrypt/SURFACE.txt`](SURFACE.txt) records the published API. `make surface` writes it. `make test-surface` checks it. See [`docs/SPEC-gates.md`](../../docs/SPEC-gates.md).
* [std](../../std/README.md) introduces kscrypt's only KSPL dependency. `ksplc doc std` lists its published files.
