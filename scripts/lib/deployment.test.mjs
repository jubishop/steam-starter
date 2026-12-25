import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  changedFiles,
  FILE_LIST,
  formatHashes,
  hashFiles,
  isMatchingElectronDistribution,
  npmInvocation,
  parseHashes,
} from "./deployment.mjs";

const testDirectory = resolve(tmpdir(), `steam-starter-deployment-${process.pid}`);

afterEach(async () => {
  await rm(testDirectory, { recursive: true, force: true });
});

describe("deployment helpers", () => {
  it("runs npm through the current Node executable instead of spawning npm.cmd", () => {
    expect(
      npmInvocation({ execPath: "C:/Node/node.exe", npmExecPath: "C:/npm/npm-cli.js" }),
    ).toEqual({
      command: "C:/Node/node.exe",
      args: ["C:/npm/npm-cli.js"],
    });
  });

  it("rejects deployment outside an npm script", () => {
    expect(() => npmInvocation({ execPath: "node", npmExecPath: "" })).toThrow(
      "Run deployment through npm",
    );
  });

  it("accepts only a complete Electron distribution with the expected version", async () => {
    await mkdir(resolve(testDirectory, "resources"), { recursive: true });
    await writeFile(resolve(testDirectory, "electron"), "binary");
    await writeFile(resolve(testDirectory, "version"), "43.4.0\n");

    await expect(isMatchingElectronDistribution(testDirectory, "43.4.0")).resolves.toBe(true);
    await expect(isMatchingElectronDistribution(testDirectory, "43.5.0")).resolves.toBe(false);
  });

  it("finds the files that differ from the deployed ones", async () => {
    await mkdir(resolve(testDirectory, "resources"), { recursive: true });
    await writeFile(resolve(testDirectory, "engine"), "same");
    await writeFile(resolve(testDirectory, "resources/app.asar"), "new game");
    await writeFile(resolve(testDirectory, FILE_LIST), "an older list");
    const local = await hashFiles(testDirectory);
    expect([...local.keys()].sort()).toEqual(["engine", "resources/app.asar"]);

    const deployed = parseHashes(
      `${local.get("engine")}  ./engine\n${"0".repeat(64)}  ./resources/app.asar\n${"1".repeat(64)}  ./removed\n`,
    );
    expect(changedFiles(local, deployed)).toEqual(["resources/app.asar"]);
    expect(changedFiles(local, new Map()).sort()).toEqual(["engine", "resources/app.asar"]);
    expect(formatHashes(new Map([["a b", "f".repeat(64)]]))).toBe(`${"f".repeat(64)}  a b\n`);
  });
});
