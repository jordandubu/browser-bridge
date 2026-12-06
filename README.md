# browser-bridge

[![Firefox Add-on](https://img.shields.io/amo/v/browser-bridge?label=Firefox%20Add-on&color=orange)](https://addons.mozilla.org/firefox/addon/browser-bridge/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%E2%89%A520-brightgreen)](https://nodejs.org)
[![Tests](https://github.com/jordandubu/browser-bridge/actions/workflows/ci.yml/badge.svg)](https://github.com/jordandubu/browser-bridge/actions/workflows/ci.yml)

**Let your coding agent drive the browser you're already logged into.** Read the DOM, run JS, click, type, upload files, capture console/network/WebSocket traffic — and audit the page for XSS, CSP and CORS flaws — from inside a real Firefox tab.

Works with [omp](https://github.com/can1357/oh-my-pi) (primary) and [opencode](https://opencode.ai); any stdio MCP client works.

<p align="center">
  <a href="docs/assets/architecture.svg"><img src="docs/assets/architecture.svg" alt="omp/opencode speaks MCP over stdio to mcp-server.js, which relays over a Unix socket to host.js, the native messaging host Firefox spawns, which talks to the addon's content script and so to the tab you are in." width="880"></a>
</p>

## Why this exists

Two things make browser automation miserable in practice:

1. **You are not logged in.** A fresh Playwright/Chromium context sees a logged-out site, so every task starts with re-authenticating or exporting cookies.
2. **The target can tell.** WebDriver-based tooling sets `navigator.webdriver = true` and enables Marionette. Cloudflare, Akamai and friends block the session before you learn anything.

browser-bridge inverts the usual design: instead of driving a browser from outside, the addon runs **inside** the tab you already have. No `navigator.webdriver`, no Marionette, no modified fingerprint, no separate profile, no cookie export. You see the same page the agent sees, which is also why it's usable for bug bounty work against real targets.

## Install

Requires [Firefox](https://www.mozilla.org/firefox/), [Node.js](https://nodejs.org) ≥ 20, and one of [omp](https://github.com/can1357/oh-my-pi) / [opencode](https://opencode.ai).

```bash
# Linux/macOS/WSL — registers the native host and wires your MCP client
curl -fsSL https://raw.githubusercontent.com/jordandubu/browser-bridge/main/install.sh | bash
```

From a checkout instead:

```bash
git clone https://github.com/jordandubu/browser-bridge
cd browser-bridge
./install.sh
```

Then install the addon from **[addons.mozilla.org/firefox/addon/browser-bridge](https://addons.mozilla.org/firefox/addon/browser-bridge/)**, restart your agent, and confirm the server is up:

```bash
# omp
/mcp list

# opencode
opencode mcp list     # → ✓ browser-bridge  connected
```

`install.sh` registers the native messaging host, wires **omp** (`~/.omp/agent/mcp.json`), and wires **opencode** too if a config exists — migrating entries written by older installers. Nothing is overwritten: unrelated config keys are preserved, and configs it can't parse (`.jsonc` with comments) are left untouched with a ready-to-paste block printed.

### Manual MCP config

omp reads `mcpServers` in `~/.omp/agent/mcp.json`:

```json
{
  "mcpServers": {
    "browser-bridge": {
      "type": "stdio",
      "command": "node",
      "args": ["/absolute/path/to/browser-bridge/host/mcp-server.js"],
      "timeout": 30000
    }
  }
}
```

opencode reads `mcp.servers` in `~/.config/opencode/opencode.json(c)`. Its servers do **not** live under a root `mcpServers` key, and `enabled` is not a valid field — use `disabled: true` to keep one configured but unconnected:

```json
{
  "mcp": {
    "servers": {
      "browser-bridge": {
        "type": "local",
        "command": ["node", "/absolute/path/to/browser-bridge/host/mcp-server.js"]
      }
    }
  }
}
```

Any other stdio MCP client: point it at `host/mcp-server.js`.

## What it can do

24 tools, grouped by what you're doing.

### Read & drive the page

| Tool | Description |
|------|-------------|
| `browser_read` | Page text (`visibleOnly`, `selector` scoping, `maxChars` truncation with `totalChars`) |
| `browser_html` | Full page HTML, optionally truncated |
| `browser_js` | Run arbitrary JS in the tab and return the result |
| `browser_navigate` | Go to a URL — new tab by default, or reuse the current one |
| `browser_tabs` | List open tabs, switch to one, close one |
| `browser_click` | Click by CSS/`#id`/`[name=value]`/`text=`/`role=`/`label=`/`:has-text()`; `\|index=N` for ambiguous matches; selecting an `<option>` fires `change` on the parent `<select>` |
| `browser_type` | Type into an input, optional Enter-to-submit, reports whether the value actually landed |
| `browser_act` | Compound click/type/wait **plus** post-state (toast, counter, verify selector) in one round trip |
| `browser_wait` | Wait for a late-injected element to exist and be visible |
| `browser_toast` | Read the current toast, or the newest one that already faded |
| `browser_upload` | Attach a real local file to an `<input type=file>` (CV uploads, etc.) |
| `browser_dialog` | Arm answers for `alert()`/`confirm()`/`prompt()`, then list what fired |
| `browser_clear_storage` | Reset `localStorage`/`sessionStorage` between runs |

### Observe

| Tool | Description |
|------|-------------|
| `browser_console` | `console.*` output collected since load (up to 500) |
| `browser_network` | Every request the tab made — page load, `fetch`, XHR |
| `browser_websocket` | WebSocket connections and messages, both directions |
| `browser_postmessage` | `window.postMessage` traffic between frames with origins |

### Hunt

| Tool | Description |
|------|-------------|
| `browser_security` | One-shot sweep: forms, scripts, cookies, storage, external domains, meta, CSP, inline scripts, iframes |
| `browser_dom_sinks` | DOM XSS sinks: `innerHTML`, `document.write`, `eval`, `setTimeout(string)`, `jQuery.html()`, `dangerouslySetInnerHTML`, `location.href`, … |
| `browser_storage` | Full cookie values plus both storage areas |
| `browser_csp` | Parse CSP, flag `unsafe-inline`/`unsafe-eval`/wildcards/missing directives |
| `browser_cors` | Cross-origin resources and external origins to test |
| `browser_event_listeners` | Inline handlers and interactive elements — the client-side attack surface |
| `browser_strip_headers` | Toggle stripping of CSP/X-XSS-Protection/X-Frame-Options/X-Content-Type-Options for testing |

`browser_strip_headers` and `browser_upload` are deliberately powerful. Read [SECURITY.md](SECURITY.md) before using this against anything you don't own.

## Example: audit a page

```
audit this page for vulnerabilities
  → browser_security    forms, scripts, cookies, external domains
  → browser_dom_sinks   innerHTML in 2 inline scripts, eval() in 1
  → browser_postmessage listener accepts any origin — potential XSS
```

## Example: dialogs

Native `alert()`/`confirm()`/`prompt()` are browser chrome, not DOM, so they can't be clicked — the addon intercepts and queues them. Because `confirm()` returns synchronously, arm the answer **before** triggering it:

```
the admin page will pop a confirm — accept it
  → browser_dialog answer type:confirm accept:true     # arm
  → browser_click selector:"Delete all users"          # trigger
  → browser_dialog list                                # confirm it fired
```

## Example: click a late-rendered button

```
→ browser_wait selector:"#save" timeout:8000
→ browser_act  action:"click" selector:"#save" verify:"#toast"
   {"clicked": true, "toast": "Saved"}
```

Ambiguous selectors fail loudly with a numbered match list rather than clicking something arbitrary; re-run with `|index=N`. Timeouts are reported as *may have landed* — check page state before retrying, so a slow click isn't executed twice.

## CLI (no agent needed)

```bash
node host/bridge.js read                      # page text
node host/bridge.js js "document.title"       # run JS
node host/bridge.js click "text=Sign in"      # click
node host/bridge.js type "#q" "hello" true    # type + Enter
node host/bridge.js security                  # security sweep
node host/bridge.js dom_sinks                 # XSS sinks
node host/bridge.js csp                       # CSP analysis
node host/bridge.js cors                      # CORS targets
node host/bridge.js storage                   # cookies + storage
node host/bridge.js postmessage               # postMessage log
node host/bridge.js websocket                 # WebSocket log
node host/bridge.js event_listeners           # handlers + controls
node host/bridge.js navigate "https://example.com"
node host/bridge.js tabs list
node host/bridge.js tabs switch 2
node host/bridge.js dialog answer confirm true
node host/bridge.js strip_headers false
```

Socket lives at `/tmp/browser-bridge.sock`; override with `BRIDGE_SOCK`.

## How it works

```
agent ──stdio (MCP)──▶ mcp-server.js ──Unix socket──▶ host.js ──native messaging──▶ addon ──▶ tab
```

- **`host/mcp-server.js`** speaks MCP over stdio and forwards commands to the socket, retrying a dead socket; mutating commands report `mayHaveExecuted` instead of silently retrying.
- **`host/host.js`** is spawned by Firefox as the native messaging host. Exactly one instance owns the socket: a dev instance yields to the Firefox one, a zombie owner is probed and stolen from, and the socket is released when Firefox closes stdin.
- **`addon/`** runs content scripts at `document_start` in every tab, so console/network/WebSocket capture starts before the page's own scripts and dialogs are intercepted, not blocked.

## Files

| Path | Role |
|------|------|
| `addon/` | Firefox extension — background relay, content script, dialog/network hooks |
| `host/` | Native messaging host, MCP server, CLI client |
| `tests/` | Tool suite (needs Firefox) + selector-logic unit test (pure Node) |
| `bench/ui/` | Multi-page shop used to bench UI navigation, with judge/grade scripts |
| `install.sh` | Native host registration + MCP client wiring |

## Development

```bash
npm install
npm run lint                      # web-ext lint the addon
npm test                          # selector + MCP/CLI relay tests, no browser needed
devbox run test-tools             # full tool suite (starts Firefox + a local server)
devbox run test-ui                # UI navigation bench
npm run dev                       # run the addon in a temp profile
npm run reload-host               # restart the host bridge
```

See [CONTRIBUTING.md](CONTRIBUTING.md) — including how to add an MCP tool end to end. CI runs lint, the packaging build, and the browser-free tests on every PR.

## FAQ

**Does it use my real browser session?** Yes — that's the point. It acts on the active tab of the Firefox you have open, with your cookies. There is no separate profile unless you make one.

**Can I point it at a different profile?** Launch Firefox with another profile and install the addon there; the host is per-user, so the socket follows whichever Firefox spawned it.

**Why not Chrome/Playwright/Puppeteer?** Those start a fresh browser and expose automation fingerprints. This runs inside an existing one. If you want headless, this is the wrong tool.

**Does it work with Cursor / Claude Code / Zed?** The server is a plain stdio MCP process, so yes in principle; only omp and opencode are wired by `install.sh`. Add the config yourself.

**Firefox closed and the agent hangs?** Restart Firefox — the addon re-spawns the host and the MCP server retries. `npm run reload-host` restarts it manually.

**The extension needs `<all_urls>`. Why?** It has to run in whichever tab you point it at, and capture requests before page scripts do. It sends nothing anywhere; there is no telemetry and no network listener outside your machine.

**Who else can talk to the bridge?** The host socket (`/tmp/browser-bridge.sock`) is `0666` and unauthenticated, so on a shared machine any local user can drive your browser through it. That is documented under [SECURITY.md](SECURITY.md), along with `BRIDGE_SOCK` if you want to scope it down. On a single-user laptop it is equivalent to "anything running as you".

## Acknowledgements

- **[@Overnightdev308](https://github.com/Overnightdev308)** — reported that opencode never saw the server ([#2](https://github.com/jordandubu/browser-bridge/issues/2)) and provided the corrected config that pinned it to `mcp.servers` instead of a root `mcpServers` key.
- **[@famewolf](https://github.com/famewolf)** — the tab-per-navigation complaint in the same thread drove the `newTab: false` guidance in the FAQ.

Contributions of any size are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT — see [LICENSE](LICENSE). Not affiliated with Mozilla. Use it only against systems you are authorized to test.
