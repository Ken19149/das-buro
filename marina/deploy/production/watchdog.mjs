// Watchdog for the server, run by Docker as the server's health check (see
// compose.yml). Docker already restarts a server that crashes; this handles
// one that still runs but no longer answers (frozen, or lost its database
// connection).
//
// Each run asks GET /health. After FAILS_BEFORE_RESTART failures in a row it
// kills the server process, so the container stops and Docker's restart
// policy starts it again. No container needs access to Docker for this.
//
// Plain Node, no dependencies: it is mounted into the server container.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const URL = "http://127.0.0.1:3001/health";
const FAILS_BEFORE_RESTART = 3; // with a check every 30 s: about 1.5 minutes
const GRACE_SECONDS = 180; // after a start, migrations may take a while
const COUNT_FILE = "/tmp/marina-watchdog-fails";

// Writes to the server's own output, so it shows in ./marina.sh log server.
function log(message) {
  const line = `[watchdog] ${new Date().toISOString()} ${message}\n`;
  try {
    writeFileSync("/proc/1/fd/1", line);
  } catch {
    process.stdout.write(line);
  }
}

function secondsSinceContainerStart() {
  const uptime = Number(readFileSync("/proc/uptime", "utf8").split(" ")[0]);
  const stat = readFileSync("/proc/1/stat", "utf8");
  // Field 22 (starttime, in clock ticks of 1/100 s); fields after the
  // command name, which is in parentheses and may contain spaces.
  const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
  return uptime - Number(fields[19]) / 100;
}

function readFails() {
  try {
    return Number(readFileSync(COUNT_FILE, "utf8")) || 0;
  } catch {
    return 0;
  }
}

async function healthy() {
  try {
    const res = await fetch(URL, { signal: AbortSignal.timeout(10_000) });
    return res.ok;
  } catch {
    return false;
  }
}

function killServer() {
  for (const pid of readdirSync("/proc").filter((d) => /^\d+$/.test(d))) {
    if (pid === "1" || Number(pid) === process.pid) continue;
    let cmd = "";
    try {
      cmd = readFileSync(`/proc/${pid}/cmdline`, "utf8");
    } catch {
      continue;
    }
    if (cmd.startsWith("node") && cmd.includes("bundle/server.js")) {
      try {
        process.kill(Number(pid), "SIGKILL");
      } catch {}
    }
  }
}

if (await healthy()) {
  if (readFails() > 0) log("the server answers again");
  writeFileSync(COUNT_FILE, "0");
  process.exit(0);
}

if (secondsSinceContainerStart() < GRACE_SECONDS) process.exit(1);

const fails = readFails() + 1;
writeFileSync(COUNT_FILE, String(fails));
if (fails >= FAILS_BEFORE_RESTART) {
  log(`no answer from /health ${fails} times in a row: restarting the server`);
  writeFileSync(COUNT_FILE, "0");
  killServer();
} else {
  log(`no answer from /health (${fails}/${FAILS_BEFORE_RESTART})`);
}
process.exit(1);
