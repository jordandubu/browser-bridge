# Security Policy

browser-bridge drives your real Firefox session: it can read the DOM of any tab,
run JavaScript in the page, read cookies and web storage for the active tab, and
modify request headers before they leave the browser. It is a powerful tool by
design, so please read the threat model below before reporting.

## Reporting a vulnerability

Please **do not open a public issue** for a security problem.

1. **Preferred:** open a private report through GitHub Security Advisories at
   <https://github.com/jordandubu/browser-bridge/security/advisories/new>.
   This keeps the discussion private until a fix is ready.
2. **Fallback:** email <admin@dubujordan.fr> with a description, reproduction
   steps, and the versions involved.

This is a small, single-maintainer project. Reports are handled on a
**best-effort** basis: there is no guaranteed response time, no bounty, and no
formal disclosure deadline. You will get an acknowledgement and an honest
assessment of whether the issue is in scope. If a fix is warranted, credit is
given in the advisory unless you ask otherwise.

## Supported versions

Only the **latest release published on
[addons.mozilla.org](https://addons.mozilla.org/firefox/addon/browser-bridge/)**
(1.7 at the time of writing) is supported. Older versions are not patched —
upgrade first, then report if the issue persists.

## In scope

- `addon/` — the Firefox extension (`manifest.json`, `background.js`,
  `content.js`), including its message handling and selector resolution.
- `host/` — `host.js` (native messaging host, Unix socket server),
  `mcp-server.js` (stdio MCP server), and `bridge.js`.
- `install.sh` — native host registration and MCP client config writing,
  including handling of existing user config files.
- The project's own published configuration and docs where they would lead a
  user into an unsafe setup.

Examples of in-scope bugs: a page being able to reach privileged addon APIs, a
malicious local process escalating through the socket beyond its stated ability,
command or path injection in the installer or in `browser_upload`, or secrets
being written with unsafe permissions.

## Out of scope

- **Firefox itself**, its WebExtension platform, or bugs in Mozilla's code.
  Report those to Mozilla.
- **Third-party sites you point the tool at.** Findings in a target site are
  yours to report to that site's owner, not here.
- Anything that requires an attacker who already has code execution as your
  user account, unless the tool makes that materially worse than expected.
- Missing hardening that is already documented below as a known design
  trade-off.

## Threat model (honest version)

browser-bridge is a local developer tool. It assumes the machine and the user
account are trusted, and it is not sandboxed beyond what Firefox provides.

- **The addon is broad.** It requires `<all_urls>`, `nativeMessaging`,
  `webRequest`, `webRequestBlocking`, `tabs`, and `activeTab`. That is what lets
  it act on whichever tab you point it at and capture requests before page
  scripts do. It has no telemetry and does not send data off your machine, but
  it can read the cookies and storage of the active tab and run arbitrary
  JavaScript there.
- **The host socket has no authentication.** `host/host.js` listens on a Unix
  domain socket — `/tmp/browser-bridge.sock` by default, overridable with the
  `BRIDGE_SOCK` environment variable. The only access control is filesystem
  permissions, and the host explicitly `chmod`s the socket to `0666`: **any
  local user or process that can reach that path can send commands to your
  browser** and read the replies. There is no token, no peer-credential check,
  and no origin validation. On a single-user machine this is roughly equivalent
  to "any process running as you can drive your browser"; on a shared machine or
  in a container it is broader than that. If that matters to you, set
  `BRIDGE_SOCK` to a path inside a directory only you can access.
- **Some tools are intentionally dangerous.**
  `browser_strip_headers` disables security headers in the browser so you can
  test how a page behaves without them; while active it weakens the protection
  of every page you browse in that session. `browser_upload` reads a local file
  you name and pushes its contents into a page's file input, so an agent (or a
  compromised MCP client) can exfiltrate any file your user can read if you ask
  it to upload one. Treat both as actions you invoke deliberately.
- **The MCP client is in the trust boundary.** Anything that can speak to the
  MCP server can control the browser. Only wire up clients you trust.

## Your responsibility

You are responsible for using browser-bridge only against systems you own or are
explicitly authorized to test. It is built for bug bounty and authorized
security work; using it against third-party systems without permission may be
illegal where you live. The maintainers accept no liability for misuse — see
[LICENSE](LICENSE).
