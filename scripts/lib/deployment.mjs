import { createHash } from "node:crypto";
import { access, readdir, readFile } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";

/** Where a deployed game lists every file's checksum. packaging/install-game.sh reads it. */
export const FILE_LIST = "resources/deployed-files.sha256";

export function npmInvocation({
  execPath = process.execPath,
  npmExecPath = process.env.npm_execpath,
} = {}) {
  if (!npmExecPath) {
    throw new Error("Run deployment through npm so the npm CLI path is available.");
  }
  return { command: execPath, args: [npmExecPath] };
}

export async function isMatchingElectronDistribution(directory, expectedVersion) {
  try {
    const version = (await readFile(resolve(directory, "version"), "utf8")).trim();
    await access(resolve(directory, "electron"));
    await access(resolve(directory, "resources"));
    return version === expectedVersion;
  } catch {
    return false;
  }
}

/** Returns the SHA-256 of each file under a directory by its path, written with forward slashes. */
export async function hashFiles(directory) {
  const hashes = new Map();
  for (const entry of await readdir(directory, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) {
      continue;
    }
    const file = resolve(entry.parentPath, entry.name);
    const path = relative(directory, file).split(sep).join("/");
    if (!entry.isFile() || !/^[\w@+., /-]+$/u.test(path)) {
      throw new Error(`The packaged game has a file that can't be deployed: ${path}`);
    }
    if (path !== FILE_LIST) {
      hashes.set(path, createHash("sha256").update(await readFile(file)).digest("hex"));
    }
  }
  return hashes;
}

/** Writes checksums the way `sha256sum` does. */
export function formatHashes(hashes) {
  return [...hashes].map(([path, hash]) => `${hash}  ${path}\n`).join("");
}

/** Reads the output of `sha256sum`, run on paths that start with `./`. */
export function parseHashes(output) {
  return new Map(
    [...output.matchAll(/^([0-9a-f]{64}) [ *]\.\/(.+)$/gmu)].map(([, hash, path]) => [path, hash]),
  );
}

export function changedFiles(local, deployed) {
  return [...local.keys()].filter((path) => local.get(path) !== deployed.get(path));
}
