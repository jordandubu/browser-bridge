# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses
versions that track the Firefox addon's `manifest.json`.

## [1.7.1] - 2026-12-06

### Added

- CI workflow: shell syntax, Node syntax, `web-ext lint`, the selector-logic
  suite, and a packaging build run on every pull request and push to `main`.
- `LICENSE` (MIT), `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`,
  issue/PR templates, and this changelog.
- README: architecture diagram, per-client install paths, FAQ, and the full
  tool reference (24 tools, previously 19 documented).

### Changed

- The addon description names omp as well as opencode, in both `manifest.json`
  and the AMO listing. `amo-metadata.json` now carries the store summary,
  categories, homepage, and license so uploads stop drifting from the repo.
- The signing workflow runs on published releases and manual dispatch only.
  Stale AMO credentials were failing every push to `main`; signing is a
  release step, not a per-commit one.
- `package.json` gains license, repository, homepage, keywords, `engines`, and
  npm scripts (`test`, `test:tools`); its version tracks the addon.
- `web-ext` 8 -> 10 for the lint/build/test toolchain. Dev-only: nothing in the
  shipped addon or host changes. An `overrides` entry pins the one remaining
  transitive `minimatch` advisory (a glob-DoS in `multimatch`), so `npm audit`
  reports zero.
- Dependabot watches npm and GitHub Actions monthly.

### Fixed

- opencode MCP entries are now written under `mcp.servers`, where opencode
  looks for them; they were previously written to a root `mcpServers` key that
  opencode ignores. Stale `mcpServers.browser-bridge` entries are migrated on
  reinstall.
- The installer now reports when a config file is JSONC (comments or trailing
  commas) instead of silently skipping it, and prints the exact block to add by
  hand.

### Documentation

- README documents the per-client MCP config for omp and opencode.

## [1.7.0] - 2026-12-06

### Added

- Request header capture in network logs.
- Tab load and content-script readiness detection, so navigation resolves when
  the page is actually ready.
- Selector logic test suite (`tests/test-selector-logic.js`) that runs the real
  `content.js` against a stubbed document.

### Changed

- Event-driven load waits; the CLI exits as soon as work is done.
- Toast reads guard against returning the same toast twice in a row.

### Fixed

- Single-owner socket handling in the host: zombie instances are probed and
  stolen from instead of silently black-holing requests.
- `tools/call` success responses are emitted correctly (a missing response
  caused a 30s hang in some MCP clients).
- One-liner, cross-OS installer wiring for omp.
