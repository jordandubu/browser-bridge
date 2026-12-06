#!/usr/bin/env node
const net = require("net");

const SOCK = process.env.BRIDGE_SOCK || "/tmp/browser-bridge.sock";
const sock = net.createConnection(SOCK);

let buf = "";
let printed = false;
sock.on("data", chunk => {
  buf += chunk;
  const lines = buf.split("\n");
  buf = lines.pop();
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const msg = JSON.parse(line);
      // The host echoes probe replies too; the first real response is the
      // answer to our command. Print it and exit immediately — the old fixed
      // 5s setTimeout made every CLI call take 5s even for 5ms responses.
      if (printed) continue;
      console.log(JSON.stringify(msg));
      printed = true;
      sock.destroy();
      process.exit(0);
    } catch (e) {}
  }
});

const cmd = process.argv[2] || "read";
const arg1 = process.argv[3] || "";
const arg2 = process.argv[4] || "";
const arg3 = process.argv[5] || "";

const msg = { cmd };

if (cmd === "js") {
  msg.code = arg1;
} else if (cmd === "read") {
  msg.selector = arg1 || undefined;
  if (arg2) msg.maxChars = parseInt(arg2, 10) || undefined;
  if (arg3 === "true") msg.visibleOnly = true;
} else if (cmd === "html") {
  msg.maxChars = parseInt(arg1, 10) || undefined;
} else if (cmd === "click") {
  msg.selector = arg1;
} else if (cmd === "type") {
  msg.selector = arg1;
  msg.value = arg2;
  msg.pressEnter = arg3 === "true";
} else if (cmd === "wait") {
  msg.selector = arg1;
  msg.timeout = parseInt(arg2, 10) || undefined;
} else if (cmd === "act") {
  msg.action = arg1;
  msg.selector = arg2;
  msg.value = arg3 || undefined;
  if (process.argv[6] === "true") msg.pressEnter = true;
  if (process.argv[7]) msg.verify = process.argv[7];
} else if (cmd === "upload") {
  // The addon can't read the disk; the host base64-encodes the file here.
  msg.selector = arg1;
  try {
    const filePath = require("path").resolve(arg2);
    const data = require("fs").readFileSync(filePath);
    msg.fileName = require("path").basename(filePath);
    msg.mime = msg.fileName.toLowerCase().endsWith(".pdf") ? "application/pdf" : "application/octet-stream";
    msg.base64 = data.toString("base64");
    msg.size = data.length;
  } catch (e) {
    console.error("browser-bridge: cannot read file: " + e.message);
    process.exit(1);
  }
} else if (cmd === "navigate") {
  msg.url = arg1;
  msg.newTab = arg2 !== "false";
} else if (cmd === "tabs") {
  msg.action = arg1 || "list";
  msg.tabId = parseInt(arg2) || 0;
} else if (cmd === "strip_headers") {
  msg.active = arg1 === "true";
} else if (cmd === "dialog") {
  msg.action = arg1 || "list";
  if (msg.action === "answer") {
    msg.type = arg2 || "alert";
    if (arg3 === "true" || arg3 === "false") msg.accept = arg3 === "true";
    else if (arg3) msg.value = arg3;
  }
}

sock.write(JSON.stringify(msg) + "\n");

// Backstop only: a response normally arrives in milliseconds and the data
// handler exits. navigate waits for page load inside the addon, so allow it.
setTimeout(() => { sock.end(); process.exit(0); }, cmd === "navigate" ? 30000 : 10000);
