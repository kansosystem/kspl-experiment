/* Part of the C runtime for an environment with an OS.
   Caution: **It does not build on its own** — it
 * joins behind hosted.c (the preamble) to make one translation unit. The joining order is held by
 * write_impl in ksplc/gen/runtime.kspl. */
/* ============================================================
 * The TCP and UDP socket and asynchronous-I/O reactor primitives (for std/net.kspl and
 * std/reactor.kspl). Names and address letters both go through `getaddrinfo`, IPv4 and IPv6
 * alike. Like kspl_proc_*, a handle is opaque in an I64 (a raw fd could be 0, which means failure).
 *
 * Caution: **Only one body is written.** Winsock2 is shaped as a copy of POSIX's socket API, so
 * `socket` / `bind` / `listen` / `accept` / `connect` / `getpeername` / `setsockopt` /
 * `inet_pton` / `inet_ntop` have the same names. What differs is only the few points listed under
 * "the rephrasings per environment" below, so those are drawn together and the body is shared.
 * **Split into two, a fix lands on one side** and the other keeps the old behaviour in silence.
 *
 * Caution: **Only CI confirms the Windows side.** After a fix here, put windows-ucrt64 through
 * (Linux builds the POSIX side alone).
 * ============================================================ */

/* --- The rephrasings per environment. From here down only one body is written. --- */
#ifndef _WIN32
/* Caution: **Include what is used here.** Leaning on the joining order breaks with "an unknown
 * type" once a file placed before it is taken out (including a header twice is harmless). */
#include <sys/socket.h>
#include <sys/uio.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <netdb.h>
#include <fcntl.h>
#include <errno.h>
#include <poll.h>
#include <unistd.h>

typedef int kspl_fd_t;
typedef socklen_t kspl_socklen_t;
typedef struct pollfd kspl_pollfd_t;
#define KSPL_BAD_FD (-1)
#define KSPL_POLL_IN POLLIN
#define KSPL_POLL_OUT POLLOUT
#define kspl_fd_bad(fd) ((fd) < 0)
#define kspl_net_closefd(fd) close(fd)
#define kspl_net_shutdown_wr(fd) shutdown((fd), SHUT_WR)
#define kspl_net_poll_call(p, n, t) kspl_poll_whole((p), (nfds_t)(n), (t))
#define kspl_poll_failed(r) ((r) < 0)

/* POSIX needs no preparation for a socket. */
static int kspl_net_start(void) { return 1; }

static int kspl_net_set_nb(kspl_fd_t fd) {
    int flags = fcntl(fd, F_GETFL, 0);
    if (flags < 0) return 0;
    return fcntl(fd, F_SETFL, flags | O_NONBLOCK) == 0;
}

/* Puts it back to the blocking shape.
   Caution: **Put a socket that finished connecting through here.** It is opened non-blocking,
 * so returned as is, the caller's read returns would_block without waiting. */
static int kspl_net_set_blk(kspl_fd_t fd) {
    int flags = fcntl(fd, F_GETFL, 0);
    if (flags < 0) return 0;
    return fcntl(fd, F_SETFL, flags & ~O_NONBLOCK) == 0;
}

/* Whether the last send/recv/accept/connect failed merely because "it is not ready yet".
 * Caution: Call it right after the failed call, with no other system call in between. */
static int kspl_net_wouldblock(void) {
    return errno == EWOULDBLOCK || errno == EAGAIN || errno == EINPROGRESS;
}

/* The OS's number for why the last socket call failed. */
static I32 kspl_net_os_error(void) { return (I32)errno; }

/* A write to a peer that has gone is a failed write, never a SIGPIPE. This holds in a library too,
 * where the program linking it can keep the signal's default (hosted.c's SIGPIPE section).
 * MSG_NOSIGNAL goes on each send where the OS has it, SO_NOSIGPIPE on the socket where it does not
 * (macOS). */
#if defined(MSG_NOSIGNAL)
#define KSPL_SEND_FLAGS MSG_NOSIGNAL
static void kspl_net_no_sigpipe(int fd) { (void)fd; }
#else
#define KSPL_SEND_FLAGS 0
static void kspl_net_no_sigpipe(int fd) {
    int yes = 1;
    setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, (const char *)&yes, sizeof(yes));
}
#endif

/* The four that carry data take types differing per environment (POSIX a void pointer and a
 * size_t, Windows a char pointer and an int). They are absorbed here, so the caller writes no
 * cast. A length reaching them is at most KSPL_NET_PIECE (kspl_tcp_send below), which the int
 * holds. */
/* Caution: **A call that a signal cut short is made again**, here and in kspl_net_accept. EINTR is
 * not "would block", so the caller would read it as a failed connection. Winsock has no EINTR. */
static I32 kspl_net_send(kspl_fd_t fd, const U8 *buf, Sz len) {
    ssize_t n;
    do {
        n = send(fd, buf, (size_t)len, KSPL_SEND_FLAGS);
    } while (n < 0 && errno == EINTR);
    return (I32)n;
}

static I32 kspl_net_recv(kspl_fd_t fd, U8 *buf, Sz cap) {
    ssize_t n;
    do {
        n = recv(fd, buf, (size_t)cap, 0);
    } while (n < 0 && errno == EINTR);
    return (I32)n;
}

/* Opens a socket, and accepts a connection, that no child inherits (hosted.c's "Nothing the
 * runtime opens passes to a child unasked").
 * Caution: **An accepted socket is put to blocking on every OS.** Linux gives it blocking, but
 * Windows, macOS and the BSDs copy the listener's non-blocking mode, so a read would return
 * would_block on those alone. */
static kspl_fd_t kspl_net_socket(int family, int type) {
#if KSPL_CLOEXEC_IN_CALL
    int fd = socket(family, type | SOCK_CLOEXEC, 0);
#else
    int fd = socket(family, type, 0);
    if (fd >= 0) kspl_fd_cloexec(fd);
#endif
    if (fd >= 0) kspl_net_no_sigpipe(fd);
    return fd;
}

static kspl_fd_t kspl_net_accept(kspl_fd_t listener) {
    int fd;
    do {
#if KSPL_CLOEXEC_IN_CALL
        fd = accept4(listener, NULL, NULL, SOCK_CLOEXEC);
#else
        fd = accept(listener, NULL, NULL);
#endif
    } while (fd < 0 && errno == EINTR);
#if !KSPL_CLOEXEC_IN_CALL
    if (fd >= 0) kspl_fd_cloexec(fd);
#endif
    if (fd >= 0) {
        kspl_net_no_sigpipe(fd);
        kspl_net_set_blk(fd);
    }
    return fd;
}

/* How a listening socket is opened. POSIX's `SO_REUSEADDR` only lets it attach past the
 * previous run's TIME_WAIT; it does not take a socket somebody else is listening on. */
static void kspl_net_claim_addr(kspl_fd_t fd) {
    int yes = 1;
    setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, (const char *)&yes, sizeof(yes));
}

/* A UDP socket needs nothing more on POSIX. An unconnected socket is told of no ICMP error, and
 * the port stays its own without an option (Windows's half says why it differs there).
 * Caution: **Do not give it `SO_REUSEADDR`.** On a UDP port, it lets a second socket share it. */
static void kspl_net_dgram_prepare(kspl_fd_t fd) { (void)fd; }

/* Whether the last sendto failed because the datagram is longer than one can be. */
static int kspl_net_too_large(void) { return errno == EMSGSIZE; }

static I32 kspl_net_sendto(kspl_fd_t fd, const U8 *buf, Sz len, const struct sockaddr *to,
    kspl_socklen_t to_len) {
    ssize_t n;
    do {
        n = sendto(fd, buf, (size_t)len, KSPL_SEND_FLAGS, to, to_len);
    } while (n < 0 && errno == EINTR);
    return (I32)n;
}

/* Takes one datagram and its sender; *cut becomes 1 where it was longer than cap.
 * `recvmsg` is used for its `MSG_TRUNC` mark: `recvfrom` drops the rest of the datagram unsaid. */
static I32 kspl_net_recvfrom(kspl_fd_t fd, U8 *buf, Sz cap, struct sockaddr_storage *from,
    int *cut) {
    struct iovec iov;
    struct msghdr msg;
    ssize_t n;
    iov.iov_base = buf;
    iov.iov_len = (size_t)cap;
    memset(&msg, 0, sizeof(msg));
    msg.msg_name = from;
    msg.msg_namelen = (socklen_t)sizeof(*from);
    msg.msg_iov = &iov;
    msg.msg_iovlen = 1;
    do {
        n = recvmsg(fd, &msg, 0);
    } while (n < 0 && errno == EINTR);
    *cut = (n >= 0 && (msg.msg_flags & MSG_TRUNC) != 0) ? 1 : 0;
    return (I32)n;
}
#else
#include <winsock2.h>
#include <ws2tcpip.h>
#include <mswsock.h>

typedef SOCKET kspl_fd_t;
typedef int kspl_socklen_t;
typedef WSAPOLLFD kspl_pollfd_t;
#define KSPL_BAD_FD INVALID_SOCKET
#define KSPL_POLL_IN POLLRDNORM
#define KSPL_POLL_OUT POLLWRNORM
#define kspl_fd_bad(fd) ((fd) == INVALID_SOCKET)
#define kspl_net_closefd(fd) closesocket(fd)
#define kspl_net_shutdown_wr(fd) shutdown((fd), SD_SEND)
#define kspl_net_poll_call(p, n, t) WSAPoll((p), (ULONG)(n), (t))
#define kspl_poll_failed(r) ((r) == SOCKET_ERROR)

/* Caution: **Winsock has to be started before use**, or socket() fails; every function that makes a
 * socket goes through here first (later calls do nothing). */
static int kspl_net_start(void) {
    static int started = 0;
    if (!started) {
        WSADATA wsa;
        if (WSAStartup(MAKEWORD(2, 2), &wsa) != 0) return 0;
        started = 1;
    }
    return 1;
}

static int kspl_net_set_nb(kspl_fd_t fd) {
    u_long mode = 1;
    return ioctlsocket(fd, FIONBIO, &mode) == 0;
}

/* Puts it back to the blocking shape (the same role as the POSIX function of that name). */
static int kspl_net_set_blk(kspl_fd_t fd) {
    u_long mode = 0;
    return ioctlsocket(fd, FIONBIO, &mode) == 0;
}

static int kspl_net_wouldblock(void) {
    int e = WSAGetLastError();
    return e == WSAEWOULDBLOCK || e == WSAEINPROGRESS;
}

/* The OS's number for why the last socket call failed. */
static I32 kspl_net_os_error(void) { return (I32)WSAGetLastError(); }

/* The POSIX functions' roles. `socket()` makes an inheritable handle, so the flag is asked of
 * WSASocketW. accept has no flag, so its socket is marked right after and put back to blocking
 * (the POSIX side's heading says why). */
static kspl_fd_t kspl_net_socket(int family, int type) {
    return WSASocketW(family, type, 0, NULL, 0, WSA_FLAG_OVERLAPPED | WSA_FLAG_NO_HANDLE_INHERIT);
}

static kspl_fd_t kspl_net_accept(kspl_fd_t listener) {
    SOCKET fd = accept(listener, NULL, NULL);
    if (fd != INVALID_SOCKET) {
        SetHandleInformation((HANDLE)fd, HANDLE_FLAG_INHERIT, 0);
        kspl_net_set_blk(fd);
    }
    return fd;
}

static I32 kspl_net_send(kspl_fd_t fd, const U8 *buf, Sz len) {
    return (I32)send(fd, (const char *)buf, (int)len, 0);
}

static I32 kspl_net_recv(kspl_fd_t fd, U8 *buf, Sz cap) {
    return (I32)recv(fd, (char *)buf, (int)cap, 0);
}

/* Caution: **Windows's `SO_REUSEADDR` differs from POSIX in meaning.** It lets a later socket cut
 * in on a socket somebody else is listening on, leaving undecided which one an arrival goes to. So
 * on Windows **`SO_EXCLUSIVEADDRUSE` is given**; the same name would share a socket on one OS only.
 * **The price:** re-attaching can fail until the previous run's connections close out.
 * **This one is taken even so** — waiting is visible, while a shared socket breaks in
 * silence: **only half the arrivals come**. */

static void kspl_net_claim_addr(kspl_fd_t fd) {
    int yes = 1;
    setsockopt(fd, SOL_SOCKET, SO_EXCLUSIVEADDRUSE, (const char *)&yes, sizeof(yes));
}

/* Prepares a UDP socket. It claims the port as kspl_net_claim_addr does, so no later socket cuts in.
 * Caution: **Turn `SIO_UDP_CONNRESET` off.** A datagram to a port nobody holds draws an ICMP
 * "port unreachable". Windows then fails the socket's next recvfrom with WSAECONNRESET, a failure
 * of a datagram already sent, not of the one asked for. An SNTP client would read its server's
 * answer as a failure. POSIX tells an unconnected socket nothing, so off, both OSes agree. */
static void kspl_net_dgram_prepare(kspl_fd_t fd) {
    BOOL report = FALSE;
    DWORD got = 0;
    kspl_net_claim_addr(fd);
    WSAIoctl(fd, SIO_UDP_CONNRESET, &report, sizeof(report), NULL, 0, &got, NULL, NULL);
}

static int kspl_net_too_large(void) { return WSAGetLastError() == WSAEMSGSIZE; }

static I32 kspl_net_sendto(kspl_fd_t fd, const U8 *buf, Sz len, const struct sockaddr *to,
    kspl_socklen_t to_len) {
    return (I32)sendto(fd, (const char *)buf, (int)len, 0, to, to_len);
}

/* Takes one datagram and its sender, as the POSIX function of that name does.
 * Winsock fails a datagram longer than cap with WSAEMSGSIZE, after it fills the buffer and the
 * sender. That is turned into a full buffer and *cut = 1, the shape POSIX gives. */
static I32 kspl_net_recvfrom(kspl_fd_t fd, U8 *buf, Sz cap, struct sockaddr_storage *from,
    int *cut) {
    int from_len = (int)sizeof(*from);
    int n = recvfrom(fd, (char *)buf, (int)cap, 0, (struct sockaddr *)from, &from_len);
    *cut = 0;
    if (n == SOCKET_ERROR && WSAGetLastError() == WSAEMSGSIZE) {
        *cut = 1;
        return (I32)cap;
    }
    return (I32)n;
}

#endif

/* --- From here down is the one body that does not mind the environment. --- */

typedef struct { kspl_fd_t fd; } kspl_socket_t;

/* The limit on the addresses tried.
   Caution: **One name can return any number of addresses**; without a limit, as many sockets are
 * opened as the partner's DNS returned. */
#define KSPL_ADDR_MAX 8

typedef struct {
    struct sockaddr_storage sa;
    kspl_socklen_t sa_len;
} kspl_cand_t;

/* Caution: **The port must already be inside 0..65535** (kspl_resolve refuses any other). The
 * cast below would wrap it, binding or reaching another port in silence. */
static void kspl_set_port(struct sockaddr_storage *sa, I32 port) {
    if (sa->ss_family == AF_INET6) {
        ((struct sockaddr_in6 *)sa)->sin6_port = htons((uint16_t)port);
    } else {
        ((struct sockaddr_in *)sa)->sin_port = htons((uint16_t)port);
    }
}

/* Solves a name (or an address's letters) into a run of candidates. Returns 0 where it cannot be
 * solved. flags is `AI_PASSIVE` (we are the waiting side), `AI_NUMERICHOST` (do not look a name
 * up) or 0.
 *
 * Caution: **Do not break the order the resolver gave inside an address family.** It follows RFC
 * 6724 and the connectivity at hand; forcing "IPv6 first" misses once every time where IPv6 is
 * absent. The families are only interleaved from whichever came first (RFC 8305).
 *
 * **Do not attach `AI_ADDRCONFIG`.** It empties the answer in a loopback-only
 * environment. An unusable address family is dropped by std/net's overlapping attempts. */
static int kspl_resolve(const U8 *host_ptr, Sz host_len, I32 port, int socktype, int flags,
    kspl_cand_t *out) {
    char host[256];
    struct addrinfo hints;
    struct addrinfo *res;
    struct addrinfo *p;
    kspl_cand_t lead_fam[KSPL_ADDR_MAX];
    kspl_cand_t rest_fam[KSPL_ADDR_MAX];
    int nlead = 0;
    int nrest = 0;
    int n = 0;
    int lead = 0;
    int i;
    if (!kspl_net_start()) return 0;
    /* std/net names an out-of-range port first (Net_error.bad_port); this is a backstop. */
    if (port < 0 || port > 65535) return 0;
    /* An empty string on the waiting side is IPv4's every interface (a string, since with the name
     * and service both NULL `getaddrinfo` returns EAI_NONAME).
     * Caution: **An empty string on the connecting side is refused here.** Linux answers "no such
     * name", but Windows returns **every address it holds**. So a program that forgot its
     * destination would connect to itself on Windows alone, in silence. */
    if (host_len == 0 && (flags & AI_PASSIVE) == 0) return 0;
    if (host_len == 0) {
        memcpy(host, "0.0.0.0", 8);
    } else if (!kspl_to_cstr(host_ptr, host_len, host, sizeof(host))) {
        return 0;
    }
    memset(&hints, 0, sizeof(hints));
    hints.ai_family = AF_UNSPEC;
    hints.ai_socktype = socktype;
    hints.ai_flags = flags;
    if (getaddrinfo(host, NULL, &hints, &res) != 0) return 0;
    for (p = res; p != NULL; p = p->ai_next) {
        kspl_cand_t *slot;
        if (p->ai_family != AF_INET && p->ai_family != AF_INET6) continue;
        if (lead == 0) lead = p->ai_family;
        if (p->ai_family == lead) {
            if (nlead >= KSPL_ADDR_MAX) continue;
            slot = &lead_fam[nlead++];
        } else {
            if (nrest >= KSPL_ADDR_MAX) continue;
            slot = &rest_fam[nrest++];
        }
        memset(&slot->sa, 0, sizeof(slot->sa));
        memcpy(&slot->sa, p->ai_addr, (size_t)p->ai_addrlen);
        slot->sa_len = (kspl_socklen_t)p->ai_addrlen;
        kspl_set_port(&slot->sa, port);
    }
    freeaddrinfo(res);
    for (i = 0; (i < nlead || i < nrest) && n < KSPL_ADDR_MAX; i++) {
        if (i < nlead && n < KSPL_ADDR_MAX) out[n++] = lead_fam[i];
        if (i < nrest && n < KSPL_ADDR_MAX) out[n++] = rest_fam[i];
    }
    return n;
}

/* Opens a socket for one candidate. KSPL_BAD_FD where it cannot be opened (some environments do
 * not hold that address family).
 * Caution: **An IPv6 socket pins `IPV6_V6ONLY` to 1.** The default is 0 on Linux, 1 on Windows,
 * and fixed at 1 on OpenBSD, so waiting on `"::"` would take IPv4 guests in some environments
 * only. A program wanting both opens two sockets. */
static kspl_fd_t kspl_socket_for(kspl_cand_t *c, int type) {
    kspl_fd_t fd;
    if (!kspl_net_start()) return KSPL_BAD_FD;
    fd = kspl_net_socket((int)c->sa.ss_family, type);
    if (kspl_fd_bad(fd)) return KSPL_BAD_FD;
    if (c->sa.ss_family == AF_INET6) {
        int only = 1;
        setsockopt(fd, IPPROTO_IPV6, IPV6_V6ONLY, (const char *)&only, sizeof(only));
    }
    return fd;
}

/* The longest address text kspl_addr_text writes: an IPv6 address, `%` and its scope. */
#define KSPL_HOST_TEXT_MAX (INET6_ADDRSTRLEN + 1 + 64)

/* Writes a socket address as text, with its scope (`fe80::1%eth0`), into text, which holds
 * KSPL_HOST_TEXT_MAX bytes. 0 on success, -1 where it cannot be written.
 * **Every address text the runtime gives back is written here**: a received sender and a
 * stream's peer as much as a resolved candidate. So a reply sent to the text reaches the same
 * socket address. Without the scope, `fe80::1` names no interface, and the reply cannot leave.
 * `NI_NUMERICHOST` writes the scope as the interface's name on POSIX, and as its number on
 * Windows; both read back in `getaddrinfo`. */
static int kspl_addr_text(const struct sockaddr_storage *sa, char *text) {
    kspl_socklen_t sa_len;
    if (sa->ss_family == AF_INET6) {
        sa_len = (kspl_socklen_t)sizeof(struct sockaddr_in6);
    } else if (sa->ss_family == AF_INET) {
        sa_len = (kspl_socklen_t)sizeof(struct sockaddr_in);
    } else {
        return -1;
    }
    if (getnameinfo((const struct sockaddr *)sa, sa_len, text, KSPL_HOST_TEXT_MAX, NULL, 0,
        NI_NUMERICHOST) != 0) {
        return -1;
    }
    return 0;
}

/* Writes the address as text (kspl_addr_text) and adds the port. 0 on success, -1 where it cannot
 * be written.
 *
 * Caution: **Where it does not fit, refuse rather than truncate.** A truncated `2001:db8::1` is a
 * different address, `2001:db8:` (std/net checks the width first; this is a backstop). */
static int kspl_write_addr(struct sockaddr_storage *sa, U8 *host_out, Sz host_cap,
    Sz *host_len_out, I32 *port_out) {
    char text[KSPL_HOST_TEXT_MAX];
    int port;
    size_t len;
    if (sa->ss_family == AF_INET6) {
        port = (int)ntohs(((struct sockaddr_in6 *)sa)->sin6_port);
    } else if (sa->ss_family == AF_INET) {
        port = (int)ntohs(((struct sockaddr_in *)sa)->sin_port);
    } else {
        return -1;
    }
    if (kspl_addr_text(sa, text) != 0) return -1;
    len = strlen(text);
    if (len > (size_t)host_cap) return -1;
    memcpy(host_out, text, len);
    * host_len_out = (Sz)len;
    * port_out = (I32)port;
    return 0;
}

/* Writes an address the caller builds, as a received sender is written: 16 bytes and a scope
 * where v6, else 4 bytes. It touches no network, so std's net_test checks the text on every OS, a
 * link-local scope included, on a machine without IPv6 too. */
KSPL_LINK I32 kspl_net_addr_text_of(Bool v6, const U8 *addr, U32 scope, I32 port, U8 *host_out,
    Sz host_cap, Sz *host_len_out, I32 *port_out) {
    struct sockaddr_storage sa;
    /* Caution: **Set the length field where the OS has one** (the BSDs and macOS, which define
     * SIN6_LEN). The kernel fills it in a received address; a getnameinfo there may refuse an
     * address without it. */
    /* Winsock's getnameinfo fails until it is started; a socket starts it everywhere else. */
    if (!kspl_net_start()) return -1;
    memset(&sa, 0, sizeof(sa));
    if (v6) {
        struct sockaddr_in6 *in6 = (struct sockaddr_in6 *)&sa;
        in6->sin6_family = AF_INET6;
        memcpy(&in6->sin6_addr, addr, 16);
        in6->sin6_scope_id = scope;
#ifdef SIN6_LEN
        in6->sin6_len = (uint8_t)sizeof(*in6);
#endif
    } else {
        struct sockaddr_in *in4 = (struct sockaddr_in *)&sa;
        in4->sin_family = AF_INET;
        memcpy(&in4->sin_addr, addr, 4);
#ifdef SIN6_LEN
        in4->sin_len = (uint8_t)sizeof(*in4);
#endif
    }
    kspl_set_port(&sa, port);
    return kspl_write_addr(&sa, host_out, host_cap, host_len_out, port_out);
}

/* Wraps a raw fd in an opaque handle. Closes the fd and returns 0 where it cannot be wrapped. */
static I64 kspl_socket_wrap(kspl_fd_t fd) {
    kspl_socket_t *s = (kspl_socket_t *)malloc(sizeof(kspl_socket_t));
    if (s == NULL) {
        kspl_net_closefd(fd);
        return 0;
    }
    s->fd = fd;
    return (I64)(intptr_t)s;
}

static kspl_socket_t *kspl_socket_of(I64 handle) {
    return (kspl_socket_t *)(intptr_t)handle;
}

/* Why the last connect attempt on this thread failed: the OS's error number (errno on POSIX,
 * WSAGetLastError on Windows). Set to 0 when an attempt starts, and set where one fails: at its
 * start, or when it is settled as refused. std/net.kspl reads it back (kspl_net_connect_error).
 * Caution: **Read the number before closing the socket.** A close can change errno. */
static KSPL_PER_THREAD I32 kspl_connect_error = 0;
KSPL_LINK I32 kspl_net_connect_error(void) { return kspl_connect_error; }

/* Whether a connection started non-blocking has finished connecting.
   Caution: **Do not settle it by `poll`'s answer alone.** Windows's `WSAPoll` does not report a
 * failed connection, so a timeout and a refusal look the same; `getpeername` passes only once
 * connected, so it decides. */
static int kspl_fd_connected(kspl_fd_t fd) {
    struct sockaddr_storage peer;
    kspl_socklen_t peer_len = sizeof(peer);
    return getpeername(fd, (struct sockaddr *)&peer, &peer_len) == 0;
}

/* Whether a connection started non-blocking is settled as refused. */
static int kspl_fd_refused(kspl_fd_t fd) {
    int err = 0;
    kspl_socklen_t len = sizeof(err);
    if (getsockopt(fd, SOL_SOCKET, SO_ERROR, (char *)&err, &len) != 0) {
        kspl_connect_error = kspl_net_os_error();
        return 1;
    }
    if (err != 0) kspl_connect_error = (I32)err;
    return err != 0;
}

/* The return value: a handle, 0 = it cannot wait, -1 = the name does not solve to an address.
 * **The waiting side grasps one candidate only**, the one the resolver placed first; to choose a
 * family, write an address. */
KSPL_LINK I64 kspl_tcp_listen(const U8 *host_ptr, Sz host_len, I32 port, I32 backlog) {
    kspl_cand_t cands[KSPL_ADDR_MAX];
    kspl_fd_t fd;
    if (kspl_resolve(host_ptr, host_len, port, SOCK_STREAM, AI_PASSIVE, cands) == 0) return -1;
    fd = kspl_socket_for(&cands[0], SOCK_STREAM);
    if (kspl_fd_bad(fd)) return 0;
    kspl_net_claim_addr(fd);
    if (bind(fd, (struct sockaddr *)&cands[0].sa, cands[0].sa_len) != 0) {
        kspl_net_closefd(fd);
        return 0;
    }
    if (listen(fd, backlog) != 0) { kspl_net_closefd(fd); return 0; }
    return kspl_socket_wrap(fd);
}

KSPL_LINK I64 kspl_tcp_accept(I64 handle) {
    if (handle == 0) return 0;
    kspl_fd_t fd = kspl_net_accept(kspl_socket_of(handle)->fd);
    if (kspl_fd_bad(fd)) return 0;
    return kspl_socket_wrap(fd);
}

/* The connection partner's address: the address as text, and the port in host order. 0 on success, negative on
 * failure. */
KSPL_LINK I32 kspl_tcp_peer(I64 handle, U8 *host_out, Sz host_cap, Sz *host_len_out, I32 *port_out) {
    struct sockaddr_storage peer;
    kspl_socklen_t peer_len = sizeof(peer);
    if (handle == 0) return -1;
    memset(&peer, 0, sizeof(peer));
    if (getpeername(kspl_socket_of(handle)->fd, (struct sockaddr *)&peer, &peer_len) != 0) {
        return -1;
    }
    return kspl_write_addr(&peer, host_out, host_cap, host_len_out, port_out);
}

/* The port a socket is bound to, in host order; -1 on failure. It is how a
 * socket bound to port 0 learns the port the OS chose. */
KSPL_LINK I32 kspl_net_local_port(I64 handle) {
    struct sockaddr_storage self;
    kspl_socklen_t self_len = sizeof(self);
    if (handle == 0) return -1;
    memset(&self, 0, sizeof(self));
    if (getsockname(kspl_socket_of(handle)->fd, (struct sockaddr *)&self, &self_len) != 0) {
        return -1;
    }
    if (self.ss_family == AF_INET6) return (I32)ntohs(((struct sockaddr_in6 *)&self)->sin6_port);
    if (self.ss_family == AF_INET) return (I32)ntohs(((struct sockaddr_in *)&self)->sin_port);
    return -1;
}

/* Solves a name into every candidate kspl_resolve keeps, in its order. Each is address text with
 * its scope (`fe80::1%eth0`), so connecting to the text reaches the same socket address. Writes
 * texts[i * stride ..] and lens[i]. Returns the count, or -1 where the name does not solve. It
 * returns -2 where the holder is short (fewer than KSPL_ADDR_MAX slots, or a text longer than
 * stride): that is refused rather than truncated. */
KSPL_LINK I32 kspl_net_resolve_all(const U8 *host_ptr, Sz host_len, U8 *texts, Sz stride, Sz *lens,
    Sz cap) {
    kspl_cand_t cands[KSPL_ADDR_MAX];
    char text[KSPL_HOST_TEXT_MAX];
    int n;
    int i;
    if (cap < KSPL_ADDR_MAX) return -2;
    n = kspl_resolve(host_ptr, host_len, 0, SOCK_STREAM, 0, cands);
    if (n == 0) return -1;
    for (i = 0; i < n; i++) {
        size_t len;
        if (kspl_addr_text(&cands[i].sa, text) != 0) return -1;
        len = strlen(text);
        if ((Sz)len > stride) return -2;
        memcpy(texts + (Sz)i * stride, text, len);
        lens[i] = (Sz)len;
    }
    return (I32)n;
}

/* The most bytes one send or recv is handed. A call moves a piece and returns its count, as a short
 * one can anyway. The caller's loop (`write_all` in std/net.kspl) asks for the rest.
 * Caution: **Hand no more in one call.** Windows takes the length as an int, but an int's worth is
 * not enough to stay under. Winsock takes a non-blocking send whole or refuses it with
 * WSAENOBUFS. So a send of 1 GiB fails on Windows 11, where Wine sends a piece. 64 KiB is the piece
 * Microsoft's guidance names for a send. A larger piece would save only calls: a blocking send of
 * more waits in the kernel for the same room. */
#define KSPL_NET_PIECE ((Sz)0x10000)

KSPL_LINK I32 kspl_tcp_send(I64 handle, const U8 *buf, Sz len) {
    if (handle == 0) return -1;
    return kspl_net_send(kspl_socket_of(handle)->fd, buf, len < KSPL_NET_PIECE ? len : KSPL_NET_PIECE);
}

KSPL_LINK I32 kspl_tcp_recv(I64 handle, U8 *buf, Sz cap) {
    if (handle == 0) return -1;
    return kspl_net_recv(kspl_socket_of(handle)->fd, buf, cap < KSPL_NET_PIECE ? cap : KSPL_NET_PIECE);
}

/* Closes a socket. */
KSPL_LINK void kspl_tcp_close(I64 handle) {
    if (handle == 0) return;
    kspl_socket_t *s = kspl_socket_of(handle);
    kspl_net_closefd(s->fd);
    free(s);
}

/* ============================================================
 * The UDP sockets (for std/net.kspl's Udp_socket). Each takes an address only (`AI_NUMERICHOST`),
 * as kspl_tcp_connect_nonblocking does: a name's lookup waits, and the socket is non-blocking.
 * ============================================================ */

/* The longest datagram an IP header can describe. A longer one is refused before the OS sees it.
 * The OS refuses some shorter ones as `EMSGSIZE`: over IPv4, any past 65507 bytes. */
#define KSPL_DGRAM_MAX ((Sz)65535)

/* Opens a non-blocking UDP socket bound to an address. Returns the handle, 0 where the bind fails,
 * or -1 where the text is no address.
 * Caution: **Refuse an empty text here.** kspl_resolve's passive side reads it as `0.0.0.0`, and
 * std/net's UDP gives every address in one spelling only. */
KSPL_LINK I64 kspl_udp_bind(const U8 *host_ptr, Sz host_len, I32 port) {
    kspl_cand_t cands[KSPL_ADDR_MAX];
    kspl_fd_t fd;
    int flags = AI_PASSIVE | AI_NUMERICHOST;
    if (host_len == 0) return -1;
    if (kspl_resolve(host_ptr, host_len, port, SOCK_DGRAM, flags, cands) == 0) return -1;
    fd = kspl_socket_for(&cands[0], SOCK_DGRAM);
    if (kspl_fd_bad(fd)) return 0;
    kspl_net_dgram_prepare(fd);
    if (bind(fd, (struct sockaddr *)&cands[0].sa, cands[0].sa_len) != 0 || !kspl_net_set_nb(fd)) {
        kspl_net_closefd(fd);
        return 0;
    }
    return kspl_socket_wrap(fd);
}

/* Sends one datagram to an address. Returns its size, or -1 where the send fails (ask
 * kspl_net_would_block next). It returns -2 where the text is no address, -3 where the address is
 * of the socket's other family, and -4 where the datagram is too long. */
KSPL_LINK I32 kspl_udp_send_to(I64 handle, const U8 *buf, Sz len, const U8 *host_ptr, Sz host_len,
    I32 port) {
    kspl_cand_t cands[KSPL_ADDR_MAX];
    struct sockaddr_storage self;
    kspl_socklen_t self_len = sizeof(self);
    kspl_fd_t fd;
    int n;
    int i;
    if (handle == 0) return -1;
    if (len > KSPL_DGRAM_MAX) return -4;
    fd = kspl_socket_of(handle)->fd;
    n = kspl_resolve(host_ptr, host_len, port, SOCK_DGRAM, AI_NUMERICHOST, cands);
    if (n == 0) return -2;
    memset(&self, 0, sizeof(self));
    if (getsockname(fd, (struct sockaddr *)&self, &self_len) != 0) return -1;
    for (i = 0; i < n; i++) {
        I32 sent;
        if (cands[i].sa.ss_family != self.ss_family) continue;
        sent = kspl_net_sendto(fd, buf, len, (struct sockaddr *)&cands[i].sa, cands[i].sa_len);
        if (sent < 0 && kspl_net_too_large()) return -4;
        return sent;
    }
    return -3;
}

/* Takes the next datagram, without a wait. Writes the sender's address text and port, and
 * *cut_out = 1 where the datagram was longer than cap. Returns the bytes taken, -1 where the
 * receive fails (ask kspl_net_would_block next), or -2 where the sender cannot be written. A
 * datagram fits in KSPL_NET_PIECE, so the cap it is held to cuts none. */
KSPL_LINK I32 kspl_udp_recv_from(I64 handle, U8 *buf, Sz cap, U8 *host_out, Sz host_cap,
    Sz *host_len_out, I32 *port_out, I32 *cut_out) {
    struct sockaddr_storage from;
    int cut = 0;
    I32 n;
    if (handle == 0) return -1;
    memset(&from, 0, sizeof(from));
    n = kspl_net_recvfrom(kspl_socket_of(handle)->fd, buf,
        cap < KSPL_NET_PIECE ? cap : KSPL_NET_PIECE, &from, &cut);
    if (n < 0) return -1;
    if (kspl_write_addr(&from, host_out, host_cap, host_len_out, port_out) != 0) return -2;
    *cut_out = cut;
    return n;
}

/* ============================================================
 * The asynchronous-I/O reactor primitives (for std/reactor.kspl). Every socket is a
 * kspl_socket_t{fd}, so non-blocking mode and polling work on any of them. Opt-in; the blocking
 * API of std/net.kspl stays as it is.
 * ============================================================ */

KSPL_LINK Bool kspl_net_set_nonblocking(I64 handle) {
    if (handle == 0) return false;
    return kspl_net_set_nb(kspl_socket_of(handle)->fd) ? true : false;
}

/* Puts it back to blocking: std/net's connect hands the candidate that won back so. */
KSPL_LINK Bool kspl_net_set_blocking(I64 handle) {
    if (handle == 0) return false;
    return kspl_net_set_blk(kspl_socket_of(handle)->fd) ? true : false;
}

/* Lets a datagram socket send to a broadcast address. The OS refuses it otherwise (EACCES). */
KSPL_LINK Bool kspl_net_allow_broadcast(I64 handle) {
    int yes = 1;
    if (handle == 0) return false;
    return setsockopt(kspl_socket_of(handle)->fd, SOL_SOCKET, SO_BROADCAST, (const char *)&yes,
        sizeof(yes)) == 0;
}

/* Whether the last send/recv/accept/connect failed merely because "it is not ready yet".
 * Caution: Call it right after the failed call, with no other system call in between. */
KSPL_LINK Bool kspl_net_would_block(void) {
    return kspl_net_wouldblock() ? true : false;
}

/* Looks at the read/write readiness of handles[0..n) together in one poll. interest[i] /
 * revents_out[i] are bit0 = readable, bit1 = writable, bit2 = unusable, bit3 = the partner closed
 * its sending side.
 * **The mark values must line up with `std/reactor.kspl`** (the matching is
 * `tests/support/conventions_win.kspl`). Returns the number of fds ready (0 = timeout, negative =
 * poll failed).
 * Caution: **Do not fold `POLLHUP` into `POLLERR`'s mark.** `WSAPoll` returns `POLLHUP` on a FIN
 * alone, where POSIX returns `POLLIN`; folded, Windows treats a half-closed connection as broken.
 * `events` takes `POLLIN` / `POLLOUT` alone (`WSAPoll` fails on `POLLHUP` in the input). */
KSPL_LINK I32 kspl_net_poll(I64 *handles, U8 *interest, Sz n, I32 timeout_ms, U8 *revents_out) {
    if (n == 0) return 0;
    kspl_pollfd_t *pfds = (kspl_pollfd_t *)malloc(sizeof(kspl_pollfd_t) * n);
    if (pfds == NULL) return -1;
    for (Sz i = 0; i < n; i++) {
        pfds[i].fd = (handles[i] == 0) ? KSPL_BAD_FD : kspl_socket_of(handles[i])->fd;
        short ev = 0;
        if (interest[i] & 0x1) ev |= KSPL_POLL_IN;
        if (interest[i] & 0x2) ev |= KSPL_POLL_OUT;
        pfds[i].events = ev;
        pfds[i].revents = 0;
    }
    int r = kspl_net_poll_call(pfds, n, kspl_wait_ms(timeout_ms));
    if (kspl_poll_failed(r)) { free(pfds); return -1; }
    for (Sz i = 0; i < n; i++) {
        U8 rv = 0;
        if (pfds[i].revents & KSPL_POLL_IN) rv |= 0x1;
        if (pfds[i].revents & KSPL_POLL_OUT) rv |= 0x2;
        if (pfds[i].revents & (POLLERR | POLLNVAL)) rv |= 0x4;
        if (pfds[i].revents & POLLHUP) rv |= 0x8;
        revents_out[i] = rv;
    }
    free(pfds);
    return (I32)r;
}

/* Starts a non-blocking TCP connection to an address in text form, and returns at once. The
 * handle comes back still connecting where connect() gives EINPROGRESS (POSIX) or WSAEWOULDBLOCK
 * (Windows). The caller waits for writable with kspl_net_poll, then asks kspl_net_connect_result.
 * Returns the handle, 0 where no socket started (a refusal at once, for example), or -1 where the
 * text is not an address.
 *
 * Caution: **Take an address only, never a name** (`AI_NUMERICHOST`). A name's lookup waits, and
 * std/net's `Tcp_stream.start_connect` promises an event loop that it returns at once. std/net's
 * `Tcp_stream.connect` resolves first, then overlaps the candidates over this, one address each. */
KSPL_LINK I64 kspl_tcp_connect_nonblocking(const U8 *host_ptr, Sz host_len, I32 port) {
    kspl_cand_t cands[KSPL_ADDR_MAX];
    int n = kspl_resolve(host_ptr, host_len, port, SOCK_STREAM, AI_NUMERICHOST, cands);
    int i;
    kspl_connect_error = 0;
    if (n == 0) return -1;
    for (i = 0; i < n; i++) {
        kspl_fd_t fd = kspl_socket_for(&cands[i], SOCK_STREAM);
        if (kspl_fd_bad(fd)) {
            kspl_connect_error = kspl_net_os_error();
            continue;
        }
        if (!kspl_net_set_nb(fd)) {
            kspl_connect_error = kspl_net_os_error();
            kspl_net_closefd(fd);
            continue;
        }
        if (connect(fd, (struct sockaddr *)&cands[i].sa, cands[i].sa_len) != 0 &&
            !kspl_net_wouldblock()) {
            kspl_connect_error = kspl_net_os_error();
            kspl_net_closefd(fd);
            continue;
        }
        kspl_connect_error = 0;
        return kspl_socket_wrap(fd);
    }
    return 0;
}

/* A non-blocking connection's success or failure. 1 = connected, -1 = failed, 0 = not settled
 * yet.
 * Caution: **Do not answer "it connected" merely because `SO_ERROR` is 0.** A socket just after
 * being started is 0 too, so it would answer "it connected" to a side that asked before waiting. */
KSPL_LINK I32 kspl_net_connect_result(I64 handle) {
    kspl_fd_t fd;
    if (handle == 0) return -1;
    fd = kspl_socket_of(handle)->fd;
    if (kspl_fd_connected(fd)) return 1;
    return kspl_fd_refused(fd) ? -1 : 0;
}

KSPL_LINK I32 kspl_net_raw_fd(I64 handle) {
    if (handle == 0) return -1;
    return (I32)kspl_socket_of(handle)->fd;
}

/* Closes the sending side alone to hand the partner an EOF. 0 = closed, -1 = it cannot be closed.
 *
 * Caution: **Do not declare `shutdown` in the caller.** Windows takes a 64-bit `SOCKET`, so
 * a KSPL `extern "C"` declaration conflicts with winsock2.h and **the compilation fails there
 * alone**; hence the wrapper.
 *
 * **Write the number by name too** (`SHUT_WR` and `SD_SEND`); equal today, they can drift.
 */


KSPL_LINK I32 kspl_net_shutdown_write(I64 handle) {
    if (handle == 0) return -1;
    return kspl_net_shutdown_wr(kspl_socket_of(handle)->fd) == 0 ? 0 : -1;
}
