# Contributing to browser-bridge

Thanks for helping out. This is a small project: a Firefox addon, a native
messaging host, and a stdio MCP server. Keep changes focused and explain the
behavior they affect.

## Development setup

You need Firefox and Node.js ≥ 18. There are two equivalent paths.

### With devbox (pinned Node 22)

```bash
devbox shell
npm install
```

`devbox.json` also exposes scripts: `test-tools`, `test-ui`, `bench-ui`, and
`sign`.

### With plain npm

```bash
npm install
```

No build step is needed for the host; the addon is loaded from source by
`web-ext`.

## Checks

Run these before opening a PR. Each is also what CI runs, except the
Firefox-dependent ones which you should run locally when you touch runtime
behavior.

| Command | What it does | Needs |
|---|---|---|
| `npm run lint` | `web-ext lint` on `addon/` | Node + `npm install` |
| `npm test` | Browser-free unit tests: selector resolution (runs `addon/content.js` against a stubbed `document`) and the MCP/CLI relay paths (tool schema vs. the message actually sent) | Node only — no browser, no network |
| `bash tests/test-tools.sh` | Full tool suite against a real Firefox via `web-ext run`, with local HTTP servers on `:8766` | Firefox installed, `npm install`; starts and cleans up its own processes |
| `bash bench/ui/run.sh` | UI navigation bench over the multi-page shop in `bench/ui/` | Firefox; serves the bench pages locally |

A quick manual loop:

```bash
npm run dev           # load the addon into a temporary profile
npm run reload-host   # restart host/host.js after editing it
```

## Adding an MCP tool end to end

A tool touches up to four places. Follow the existing naming (`browser_*`,
snake_case `cmd` strings) and error shapes.

1. **Declare it** in the `TOOLS` array in `host/mcp-server.js`: `name`,
   `description`, and an `inputSchema` (JSON Schema). Descriptions are what the
   agent sees — say what the tool returns and any non-obvious caveat (timeouts
   that may have landed, ambiguity handling).
2. **Route it** in the `tools/call` switch in the same file: map the tool to a
   `send({ cmd: ... })` call. If the response may be lost on a mutating action,
   add the command to `MUTATING_CMDS`.
3. **Implement it** in `addon/content.js` — add a `case "<cmd>":` to the
   `browser.runtime.onMessage` switch and return a plain JSON-serializable
   object. Return `{ error: "..." }` for expected failures rather than throwing.
4. **Expose it in the addon** if it is not page-scoped: message types that need
   tab APIs, `webRequest`, or native-messaging passthrough are handled in
   `addon/background.js` (see `navigate`, `tabs`, `network`, `strip_headers`).
   Page-scoped commands are forwarded to `content.js` automatically.
5. **Test it.** Add coverage to `tests/test-tools.js` for runtime behavior
   (a `send({ cmd })` assertion against the test server), or to
   `tests/` if it is pure selector/DOM logic or a message-shape assertion that can run
   without a browser.

## The socket and single-owner invariant

`host/host.js` owns a Unix socket (`/tmp/browser-bridge.sock`, or `BRIDGE_SOCK`)
and bridges it to the native-messaging port. Firefox spawns a new host instance
on every addon reconnect, but **only one instance may own the socket**. If a
second instance blindly unlinked and rebound the path, MCP clients would stay
attached to the dying owner and requests would vanish into 30s timeouts.

The rules implemented there, and what any change must preserve:

- The Firefox-spawned instance (stdin is not a TTY) takes ownership.
- A manual/dev instance (TTY stdin) yields to a live owner.
- A silent "owner" is probed (`{_probe:1}` echo) and its stale socket stolen.
- When Firefox closes stdin, the host releases the socket and exits — no
  zombies.

If you touch connection handling, verify the probe/steal/yield paths by hand;
they are the usual source of "it hangs" reports.

## Commit convention

Use [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): summary`,
lowercase, imperative. Existing history as examples:

```
fix(install): wire opencode under mcp.servers, not mcpServers (#3)
feat: bump to 1.7 — request header capture, tab load/content readiness
ci: make sign workflow reusable for sibling repos
chore: bump nodejs from 20 to 22 (EOL)
```

Keep the subject under ~72 characters; put the "why" in the body.

## Pull requests

- One concern per PR. Unrelated cleanups belong in their own PR.
- Behavior changes need tests. If you cannot test something without a browser,
  say so in the PR and explain what you did run.
- `npm run lint` must be green, and `npm test` should
  pass.
- Update docs (`README.md`, `CHANGELOG.md` under `Unreleased`) when you change
  user-visible behavior — tool names, config shape, install steps.
- `main` is **squash-merged**, so PR title and body become the commit message.
  Write the title in Conventional Commit form.

## Reporting bugs and security issues

Bugs and feature requests go in the GitHub issue templates. Security problems
must not be filed publicly — see [SECURITY.md](SECURITY.md).

By contributing you agree that your contribution is licensed under the
project's [MIT License](LICENSE) and that you will follow the
[Code of Conduct](CODE_OF_CONDUCT.md).
