import { spawn } from "node:child_process";
import { lookup } from "node:dns/promises";
import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { createConnection } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";

const namePattern = /^[A-Za-z0-9._-]+$/u;
const wakeRemedy = "Power on or wake the Steam Machine, confirm it is on the same network, and try again.";

// Outside the project, since every game on this computer shares one Steam Machine.
const savedAddressFile = join(homedir(), ".steam-machine.json");

function readSavedAddress(file) {
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if (error?.code === "ENOENT") {
      return {};
    }
    throw error;
  }
  try {
    const { host, user } = JSON.parse(text);
    if ([host, user].every((name) => typeof name === "string" && namePattern.test(name))) {
      return { host, user };
    }
  } catch {
    // Reported below, like any other unusable content.
  }
  throw new Error(`${file} is damaged. Delete it, then set up the Steam Machine again.`);
}

/** Remembers the address for every later command on this computer. */
export async function saveSteamMachineAddress({ host, user }, file = savedAddressFile) {
  await writeFile(file, `${JSON.stringify({ host, user }, null, 2)}\n`, "utf8");
}

/** Removes the variables that earlier setups saved in Windows, which would override the saved address. */
export function removeWindowsVariables(names = ["STEAM_MACHINE_HOST", "STEAM_MACHINE_USER"]) {
  const list = names.map((name) => `'${name}'`).join(", ");
  const command = `${list} | ForEach-Object { [Environment]::SetEnvironmentVariable($_, $null, 'User') }`;
  return new Promise((resolveRun, reject) => {
    const child = spawn("powershell", ["-NoProfile", "-NonInteractive", "-Command", command], { stdio: "inherit" });
    child.once("error", reject);
    child.once("close", resolveRun);
  });
}

/** Resolves each part of the address from the environment, then the saved file, then the default. */
export function steamMachineTarget(env = process.env, file = savedAddressFile) {
  const saved = readSavedAddress(file);
  const host = env.STEAM_MACHINE_HOST || saved.host || "steamdeck.local";
  const user = env.STEAM_MACHINE_USER || saved.user || "deck";
  if (!namePattern.test(host)) {
    throw new Error("STEAM_MACHINE_HOST contains unsupported characters.");
  }
  if (!namePattern.test(user)) {
    throw new Error("STEAM_MACHINE_USER contains unsupported characters.");
  }
  return { host, user, remote: `${user}@${host}` };
}

/** Reports whether any address answers. A Steam Machine can also announce one that never does. */
export function answersOnPort(addresses, port, timeoutMs) {
  return new Promise((resolveAnswer) => {
    const waiting = new Set();
    const finish = (socket, answered) => {
      waiting.delete(socket);
      socket.destroy();
      if (answered) {
        waiting.forEach((other) => other.destroy());
      }
      if (answered || waiting.size === 0) {
        resolveAnswer(answered);
      }
    };
    for (const address of addresses) {
      const socket = createConnection({ host: address, port });
      waiting.add(socket);
      socket.setTimeout(timeoutMs, () => finish(socket, false));
      socket.once("error", () => finish(socket, false));
      socket.once("connect", () => finish(socket, true));
    }
  });
}

async function lookupAddresses(host) {
  return [...new Set((await lookup(host, { all: true })).map(({ address }) => address))];
}

function runQuietSsh(args) {
  return new Promise((resolveRun, reject) => {
    const child = spawn("ssh", args, { stdio: "ignore", windowsHide: false });
    child.once("error", reject);
    child.once("close", (code) => resolveRun(code ?? 1));
  });
}

// Reports whether the Steam Machine is ready, unreachable, or untrusted, with a
// creator-facing message. Tests replace the network steps.
export async function probeSteamMachine(
  { host, remote },
  { lookupHost = lookupAddresses, connectPort = answersOnPort, runSsh = runQuietSsh } = {},
) {
  let addresses;
  try {
    addresses = await lookupHost(host);
  } catch {
    return { status: "unreachable", message: `Cannot find ${host}. ${wakeRemedy}` };
  }
  if (!(await connectPort(addresses, 22, 5000))) {
    return { status: "unreachable", message: `The Steam Machine did not answer on ${host}. ${wakeRemedy}` };
  }
  const sshStatus = await runSsh(["-o", "BatchMode=yes", "-o", "ConnectTimeout=5", remote, "true"]);
  if (sshStatus === 0) {
    return { status: "ready", message: "The Steam Machine accepts this computer's SSH key." };
  }
  return { status: "untrusted", message: "The Steam Machine is reachable but does not trust this computer yet." };
}
