import { spawnSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { FILE_LIST, formatHashes, hashFiles } from "./deployment.mjs";

const script = await readFile(new URL("../../packaging/install-game.sh", import.meta.url), "utf8");
const LAUNCHER = "resources/launcher.desktop";

let base;
let target;
let launcher;
let tools;

async function write(path, content) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}

async function tool(name, body) {
  await write(join(tools, name), `#!/bin/sh\n${body}\n`);
  await chmod(join(tools, name), 0o755);
}

/** Installs `files`, uploading only those named in `upload`, as the deployment does. */
async function install(files, upload = Object.keys(files)) {
  const build = join(base, "build");
  await rm(build, { recursive: true, force: true });
  for (const [path, content] of Object.entries(files)) {
    await write(join(build, path), content);
  }
  await write(join(build, FILE_LIST), formatHashes(await hashFiles(build)));
  const archive = join(base, "upload.tar.gz");
  spawnSync("tar", ["-czf", archive, "-C", build, ...upload, FILE_LIST], {
    env: { ...process.env, COPYFILE_DISABLE: "1" },
  });
  return spawnSync("bash", ["-s", "--", target, archive, "demo", launcher], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${tools}${delimiter}${process.env.PATH}` },
    input: script,
  });
}

const game = (version) => ({
  demo: "wrapper",
  "demo-bin": "electron",
  [LAUNCHER]: `launcher ${version}`,
  "resources/app.asar": `game ${version}`,
});
const installed = (path) => readFile(join(target, path), "utf8");
const leftovers = async () => (await readdir(base)).filter((name) => /^(game\.|upload)/u.test(name));

// The Steam Machine runs this script, so Windows computers can't test it.
describe.skipIf(process.platform === "win32")("install-game.sh", () => {
  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), "steam-starter install "));
    target = join(base, "game");
    launcher = join(base, "applications/demo.desktop");
    tools = join(base, "tools");
    await tool("desktop-file-validate", "test -s \"$1\"");
    await tool("update-desktop-database", `echo refreshed >> "${base}/refreshes"`);
  });

  afterEach(() => rm(base, { recursive: true, force: true }));

  it("installs a new game with its launcher and makes its programs runnable", async () => {
    const result = await install(game(1));
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(await installed("resources/app.asar")).toBe("game 1");
    expect((await stat(join(target, "demo"))).mode & 0o777).toBe(0o755);
    expect(await readFile(launcher, "utf8")).toBe("launcher 1");
    expect(await leftovers()).toEqual([]);
  });

  it("updates from only the changed files and drops files the new version lacks", async () => {
    await install({ ...game(1), "old-file": "old" });
    const result = await install({ ...game(1), "resources/app.asar": "game 2" }, ["resources/app.asar"]);
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(await installed("resources/app.asar")).toBe("game 2");
    expect(await installed("demo-bin")).toBe("electron");
    await expect(installed("old-file")).rejects.toThrow("ENOENT");
    expect(await readFile(join(base, "refreshes"), "utf8")).toBe("refreshed\n");
  });

  it("keeps the installed game when a file on the Steam Machine is damaged", async () => {
    await install(game(1));
    await writeFile(join(target, "demo-bin"), "damaged");
    const result = await install(game(2), ["resources/app.asar", LAUNCHER]);
    expect(result.status).not.toBe(0);
    expect(await installed("resources/app.asar")).toBe("game 1");
    expect(await leftovers()).toEqual([]);
  });

  it("puts the old version back when the final switch fails", async () => {
    await install(game(1));
    await tool("mv", `case "$*" in *".next"*) exit 1 ;; esac\nexec /bin/mv "$@"`);
    const result = await install(game(2));
    expect(result.status).not.toBe(0);
    expect(await installed("resources/app.asar")).toBe("game 1");
    expect(await leftovers()).toEqual([]);
  });

  it("recovers a game that an interrupted deployment left set aside", async () => {
    await install(game(1));
    spawnSync("mv", [target, `${target}.previous`]);
    const result = await install(game(2), ["resources/app.asar", LAUNCHER]);
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(await installed("resources/app.asar")).toBe("game 2");
    expect(await installed("demo-bin")).toBe("electron");
  });
});
