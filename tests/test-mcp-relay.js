#!/usr/bin/env node
// Relay tests: MCP tool -> socket message, and CLI arg -> socket message.
// These cover the two paths where a tool's schema and the message actually
// sent were allowed to drift apart (browser_dialog dropped `type`; the CLI
// dropped every positional argument). No browser needed.
//
// Usage: node tests/test-mcp-relay.js
const net = require("net");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const ROOT = path.join(__dirname, "..");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "bridge-relay-"));
let passed = 0;
let failed = 0;

function ok(name) {
  console.log(`PASS ${name}`);
  passed++;
}
function fail(name, reason) {
  console.log(`FAIL ${name}: ${reason}`);
  failed++;
}
function check(name, cond, detail) {
  cond ? ok(name) : fail(name, detail || "assertion failed");
}

// A fake host: records every message a client sends, replies generically.
function fakeHost(sockPath) {
  const seen = [];
  const server = net.createServer((s) => {
    let buf = "";
    s.on("data", (c) => {
      buf += c;
      const lines = buf.split("\n");
      buf = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        const m = JSON.parse(line);
        seen.push(m);
        s.write(JSON.stringify({ _id: m._id, result: { echo: true } }) + "\n");
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(sockPath, () =>
      resolve({
        seen,
        close: () =>
          new Promise((r) => {
            try { server.close(r); } catch (e) { r(); }
          }),
      })
    );
  });
}

// Drive the real MCP server with JSON-RPC lines and collect the messages it
// relays to the socket.
function mcpCalls(sockPath, calls) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, "host/mcp-server.js")], {
      env: { ...process.env, BRIDGE_SOCK: sockPath },
      stdio: ["pipe", "pipe", "pipe"],
    });
    child.stdout.on("data", () => {});
    child.stderr.on("data", () => {});
    const write = (o) => child.stdin.write(JSON.stringify(o) + "\n");
    write({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "relay-test", version: "1" } } });
    calls.forEach((c, i) =>
      write({ jsonrpc: "2.0", id: i + 2, method: "tools/call", params: { name: c.name, arguments: c.args } })
    );
    setTimeout(() => { child.kill(); resolve(); }, 800);
  });
}

function cli(sockPath, args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, "host/bridge.js"), ...args], {
      env: { ...process.env, BRIDGE_SOCK: sockPath },
      stdio: ["ignore", "ignore", "pipe"],
    });
    child.on("close", resolve);
  });
}

(async () => {
  // --- MCP tool -> socket -------------------------------------------------
  {
    const sock = path.join(TMP, "mcp.sock");
    const host = await fakeHost(sock);
    await mcpCalls(sock, [
      { name: "browser_dialog", args: { action: "answer", type: "confirm", accept: false } },
      { name: "browser_dialog", args: { action: "answer", type: "prompt", value: "yes please" } },
      { name: "browser_click", args: { selector: "text=Delete" } },
      { name: "browser_type", args: { selector: "#q", value: "hi", pressEnter: true } },
      { name: "browser_navigate", args: { url: "https://example.invalid", newTab: false } },
    ]);
    await host.close();

    const dialogAnswer = host.seen.find((m) => m.cmd === "dialog" && m.type === "confirm");
    check(
      "browser_dialog relays type/accept",
      !!dialogAnswer && dialogAnswer.action === "answer" && dialogAnswer.accept === false,
      JSON.stringify(host.seen.filter((m) => m.cmd === "dialog"))
    );
    const promptAnswer = host.seen.find((m) => m.cmd === "dialog" && m.type === "prompt");
    check("browser_dialog relays prompt value", !!promptAnswer && promptAnswer.value === "yes please");
    check("browser_click relays selector", !!host.seen.find((m) => m.cmd === "click" && m.selector === "text=Delete"));
    check(
      "browser_type relays selector/value/pressEnter",
      !!host.seen.find((m) => m.cmd === "type" && m.selector === "#q" && m.value === "hi" && m.pressEnter === true)
    );
    check(
      "browser_navigate relays newTab:false",
      !!host.seen.find((m) => m.cmd === "navigate" && m.newTab === false)
    );
  }

  // --- CLI args -> socket -------------------------------------------------
  {
    const sock = path.join(TMP, "cli.sock");
    const host = await fakeHost(sock);

    await cli(sock, ["read", "#main"]);
    await cli(sock, ["html", "500"]);
    await cli(sock, ["click", "text=Sign in"]);
    await cli(sock, ["type", "#q", "hello", "true"]);
    await cli(sock, ["wait", "#save", "8000"]);
    await cli(sock, ["act", "click", "#save"]);

    const filePath = path.join(TMP, "upload.txt");
    fs.writeFileSync(filePath, "payload");
    await cli(sock, ["upload", "input[type=file]", filePath]);
    await host.close();

    const pick = (cmd) => host.seen.filter((m) => m.cmd === cmd);
    check("cli read sends selector", pick("read").some((m) => m.selector === "#main"), JSON.stringify(pick("read")));
    check("cli html sends maxChars", pick("html").some((m) => m.maxChars === 500), JSON.stringify(pick("html")));
    check("cli click sends selector", pick("click").some((m) => m.selector === "text=Sign in"));
    check(
      "cli type sends selector/value/pressEnter",
      pick("type").some((m) => m.selector === "#q" && m.value === "hello" && m.pressEnter === true)
    );
    check("cli wait sends selector/timeout", pick("wait").some((m) => m.selector === "#save" && m.timeout === 8000));
    check(
      "cli act sends action/selector",
      pick("act").some((m) => m.action === "click" && m.selector === "#save")
    );
    const up = pick("upload")[0];
    check(
      "cli upload base64-encodes the file",
      !!up && up.fileName === "upload.txt" && up.size === 7 && Buffer.from(up.base64, "base64").toString() === "payload",
      JSON.stringify(up)
    );
  }

  fs.rmSync(TMP, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
