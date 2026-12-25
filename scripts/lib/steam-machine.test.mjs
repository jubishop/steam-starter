import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  answersOnPort,
  probeSteamMachine,
  removeWindowsVariables,
  saveSteamMachineAddress,
  steamMachineTarget,
} from "./steam-machine.mjs";

const runFile = promisify(execFile);
const target = { host: "steamdeck.local", user: "deck", remote: "deck@steamdeck.local" };
const wakeRemedy = "Power on or wake the Steam Machine, confirm it is on the same network, and try again.";

// Preloaded into a real script so that its result never depends on the creator's network.
const failLookups = `data:text/javascript,${encodeURIComponent(`
  import dns from "node:dns/promises";
  import { syncBuiltinESMExports } from "node:module";
  dns.lookup = async () => { throw new Error("offline"); };
  syncBuiltinESMExports();
`)}`;

function fakeNetwork({ lookupHost, connectPort, runSsh } = {}) {
  return {
    lookupHost: vi.fn(lookupHost ?? (async () => ["fe80::10", "192.0.2.10"])),
    connectPort: vi.fn(connectPort ?? (async () => true)),
    runSsh: vi.fn(runSsh ?? (async () => 0)),
  };
}

let server;
afterEach(async () => {
  if (server) {
    await new Promise((resolveClose) => server.close(resolveClose));
    server = undefined;
  }
});

describe("steamMachineTarget", () => {
  const saved = { host: "living-room.local", user: "player" };
  let home;
  let addressFile;

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "steam-starter home "));
    addressFile = join(home, ".steam-machine.json");
  });

  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  it("defaults to deck@steamdeck.local", () => {
    expect(steamMachineTarget({}, addressFile)).toEqual(target);
  });

  it("uses the address setup saved instead of the default", async () => {
    await saveSteamMachineAddress({ ...saved, remote: "player@living-room.local" }, addressFile);

    expect(steamMachineTarget({}, addressFile)).toEqual({ ...saved, remote: "player@living-room.local" });
    expect(JSON.parse(await readFile(addressFile, "utf8"))).toEqual(saved);
  });

  it("lets each environment variable override the saved address", async () => {
    await saveSteamMachineAddress(saved, addressFile);

    expect(steamMachineTarget({ STEAM_MACHINE_HOST: "den.local" }, addressFile).remote).toBe("player@den.local");
    expect(steamMachineTarget({ STEAM_MACHINE_USER: "guest" }, addressFile).remote).toBe("guest@living-room.local");
    expect(
      steamMachineTarget({ STEAM_MACHINE_HOST: "den.local", STEAM_MACHINE_USER: "guest" }, addressFile).remote,
    ).toBe("guest@den.local");
  });

  it("gives a new status check the address saved in the home folder", async () => {
    await saveSteamMachineAddress(saved, addressFile);
    const { STEAM_MACHINE_HOST: _host, STEAM_MACHINE_USER: _user, ...env } = process.env;
    const statusScript = fileURLToPath(new URL("../steam-ssh-status.mjs", import.meta.url));

    await expect(
      runFile(process.execPath, ["--import", failLookups, statusScript], {
        env: { ...env, HOME: home, USERPROFILE: home },
      }),
    ).rejects.toMatchObject({ code: 1, stdout: `unreachable: Cannot find living-room.local. ${wakeRemedy}\n` });
  });

  it("rejects a host or user that could reach a shell", () => {
    expect(() => steamMachineTarget({ STEAM_MACHINE_HOST: "steamdeck.local; rm -rf ~" }, addressFile)).toThrow(
      "STEAM_MACHINE_HOST contains unsupported characters.",
    );
    expect(() => steamMachineTarget({ STEAM_MACHINE_USER: "deck@other" }, addressFile)).toThrow(
      "STEAM_MACHINE_USER contains unsupported characters.",
    );
  });

  it("names a saved file it cannot use", async () => {
    for (const text of ["", "null", "{}", JSON.stringify({ host: "steamdeck.local; rm -rf ~", user: "deck" })]) {
      await writeFile(addressFile, text, "utf8");
      expect(() => steamMachineTarget({}, addressFile)).toThrow(`${addressFile} is damaged.`);
    }
  });
});

// CI only, so a creator's own checks never touch their Windows settings.
describe.runIf(process.platform === "win32" && process.env.CI)("removeWindowsVariables", () => {
  it("removes saved variables and ignores missing ones", async () => {
    const name = `STEAM_STARTER_TEST_${process.pid}`;
    const query = () => runFile("reg", ["query", "HKCU\\Environment", "/v", name]);
    await runFile("setx", [name, "steamdeck.local"]);
    await expect(query()).resolves.toMatchObject({ stdout: expect.stringContaining("steamdeck.local") });

    await removeWindowsVariables([name, `${name}_MISSING`]);

    await expect(query()).rejects.toMatchObject({ code: 1 });
  }, 30_000);
});

describe("probeSteamMachine", () => {
  it("reports ready when batch-mode SSH accepts this computer's key", async () => {
    const network = fakeNetwork();

    await expect(probeSteamMachine(target, network)).resolves.toMatchObject({ status: "ready" });
    expect(network.lookupHost).toHaveBeenCalledWith("steamdeck.local");
    expect(network.connectPort).toHaveBeenCalledWith(["fe80::10", "192.0.2.10"], 22, 5000);
    expect(network.runSsh).toHaveBeenCalledWith([
      "-o",
      "BatchMode=yes",
      "-o",
      "ConnectTimeout=5",
      "deck@steamdeck.local",
      "true",
    ]);
  });

  it("reports unreachable without connecting when the host name does not resolve", async () => {
    const network = fakeNetwork({
      lookupHost: async () => {
        throw new Error("getaddrinfo ENOTFOUND steamdeck.local");
      },
    });

    await expect(probeSteamMachine(target, network)).resolves.toEqual({
      status: "unreachable",
      message: `Cannot find steamdeck.local. ${wakeRemedy}`,
    });
    expect(network.connectPort).not.toHaveBeenCalled();
    expect(network.runSsh).not.toHaveBeenCalled();
  });

  it("reports unreachable without SSH when port 22 does not answer", async () => {
    const network = fakeNetwork({ connectPort: async () => false });

    await expect(probeSteamMachine(target, network)).resolves.toEqual({
      status: "unreachable",
      message: `The Steam Machine did not answer on steamdeck.local. ${wakeRemedy}`,
    });
    expect(network.runSsh).not.toHaveBeenCalled();
  });

  it("reports untrusted when port 22 answers but batch-mode SSH fails", async () => {
    const network = fakeNetwork({ runSsh: async () => 255 });

    await expect(probeSteamMachine(target, network)).resolves.toEqual({
      status: "untrusted",
      message: "The Steam Machine is reachable but does not trust this computer yet.",
    });
  });
});

describe("answersOnPort", () => {
  it("is true only while something listens on the port", async () => {
    server = createServer((socket) => socket.destroy());
    await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
    const { port } = server.address();

    await expect(answersOnPort(["127.0.0.1"], port, 5000)).resolves.toBe(true);
    // A Steam Machine can announce an address that never answers. This one is reserved for examples.
    await expect(answersOnPort(["192.0.2.1", "127.0.0.1"], port, 60_000)).resolves.toBe(true);

    await new Promise((resolveClose) => server.close(resolveClose));
    server = undefined;
    await expect(answersOnPort(["127.0.0.1"], port, 5000)).resolves.toBe(false);
  });
});
