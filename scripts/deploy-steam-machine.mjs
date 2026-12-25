import { spawn } from "node:child_process";
import { access, chmod, copyFile, cp, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  changedFiles,
  FILE_LIST,
  formatHashes,
  hashFiles,
  isMatchingElectronDistribution,
  npmInvocation,
  parseHashes,
} from "./lib/deployment.mjs";
import { probeSteamMachine, steamMachineTarget } from "./lib/steam-machine.mjs";

process.on("uncaughtException", reportFailure);
process.on("unhandledRejection", reportFailure);

let failureReported = false;
function reportFailure(error) {
  if (failureReported) {
    return;
  }
  failureReported = true;
  const message = error instanceof Error ? error.message : String(error);
  console.error(`\nDeployment failed: ${message}`);
  process.exitCode = 1;
}

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const releaseDirectory = resolve(projectRoot, "release");
const buildDirectory = resolve(releaseDirectory, "linux-unpacked");
const buildTempDirectory = `${buildDirectory}.tmp`;
const electronDistDirectory = resolve(releaseDirectory, "electron-linux-x64");
const game = JSON.parse(await readFile(resolve(projectRoot, "game.config.json"), "utf8"));
const packageMetadata = JSON.parse(await readFile(resolve(projectRoot, "package.json"), "utf8"));
const electronVersion = packageMetadata.devDependencies?.electron;
const steamMachine = steamMachineTarget();
const { user: steamUser, remote } = steamMachine;

if (!/^[a-z0-9][a-z0-9-]*$/u.test(game.slug)) {
  throw new Error("game.config.json slug must contain lowercase letters, digits, and hyphens.");
}
if (!/^[A-Za-z][A-Za-z0-9.-]+$/u.test(game.appId)) {
  throw new Error("game.config.json appId is not valid.");
}
if (typeof electronVersion !== "string" || !/^\d+\.\d+\.\d+$/u.test(electronVersion)) {
  throw new Error("package.json must pin Electron to an exact version for deployment.");
}
try {
  await access(resolve(projectRoot, ".starter-template"));
  throw new Error("Finish personalizing the game and remove .starter-template before deployment.");
} catch (error) {
  if (error?.code !== "ENOENT") {
    throw error;
  }
}

const remoteDirectory = process.env.STEAM_MACHINE_TARGET || `/home/${steamUser}/Games/${game.slug}`;
const expectedRemote = new RegExp(`^/home/${escapeRegExp(steamUser)}/Games/[A-Za-z0-9._-]+$`, "u");
if (!expectedRemote.test(remoteDirectory)) {
  throw new Error("STEAM_MACHINE_TARGET must be a game folder under /home/<user>/Games/.");
}

const launcherPath = `/home/${steamUser}/.local/share/applications/${game.appId}.desktop`;
const remoteArchive = `/home/${steamUser}/Games/.${game.slug}.deploy.tar.gz`;
const localArchive = resolve(releaseDirectory, `${game.slug}-linux-x64.tar.gz`);
const wrapperPath = resolve(buildDirectory, game.slug);
const binaryPath = resolve(buildDirectory, `${game.slug}-bin`);
const uploadList = resolve(releaseDirectory, "upload-files.txt");

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

function shellQuote(value) {
  return `'${String(value).replaceAll("'", `'"'"'`)}'`;
}

function desktopStringEscape(value) {
  return String(value)
    .replaceAll("\\", "\\\\")
    .replaceAll("\n", "\\n")
    .replaceAll("\r", "\\r")
    .replaceAll("\t", "\\t");
}

function run(command, args, { input = undefined, capture = false } = {}) {
  return new Promise((resolveRun, reject) => {
    let stdout = "";
    const child = spawn(command, args, {
      cwd: projectRoot,
      // Keeps macOS from adding its own metadata files to the archive.
      env: { ...process.env, COPYFILE_DISABLE: "1" },
      stdio: input === undefined
        ? capture ? ["ignore", "pipe", "inherit"] : "inherit"
        : ["pipe", capture ? "pipe" : "inherit", "inherit"],
      windowsHide: false,
    });
    if (capture) {
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk) => {
        stdout += chunk;
      });
    }
    child.once("error", reject);
    child.once("close", (code) => resolveRun({ code: code ?? 1, stdout }));
    if (input !== undefined) {
      child.stdin.end(input);
    }
  });
}

async function mustRun(command, args, options = {}) {
  const result = await run(command, args, options);
  if (result.code !== 0) {
    throw new Error(`${command} exited with status ${result.code}.`);
  }
  return result.stdout.trim();
}

/** Runs one of the packaging scripts on the Steam Machine and returns what it prints. */
async function runRemoteScript(interpreter, name, args) {
  return mustRun("ssh", [remote, `${interpreter} ${args.map(shellQuote).join(" ")}`], {
    capture: true,
    input: await readFile(resolve(projectRoot, "packaging", name), "utf8"),
  });
}

async function packageLinux() {
  await rm(buildDirectory, { recursive: true, force: true });
  await rm(buildTempDirectory, { recursive: true, force: true });

  if (await isMatchingElectronDistribution(electronDistDirectory, electronVersion)) {
    process.env.STEAM_GAME_ELECTRON_DIST = electronDistDirectory;
  } else {
    delete process.env.STEAM_GAME_ELECTRON_DIST;
    await rm(electronDistDirectory, { recursive: true, force: true });
  }

  const npm = npmInvocation();
  const firstAttempt = await run(npm.command, [...npm.args, "run", "package:linux"]);
  if (firstAttempt.code === 0) {
    return;
  }

  const canRecoverWindowsExtraction =
    process.platform === "win32" &&
    !process.env.STEAM_GAME_ELECTRON_DIST &&
    await isMatchingElectronDistribution(buildTempDirectory, electronVersion);
  if (!canRecoverWindowsExtraction) {
    throw new Error(`${npm.command} exited with status ${firstAttempt.code}.`);
  }

  console.log("Windows held Electron's extracted folder open; caching it and retrying the package...");
  await cp(buildTempDirectory, electronDistDirectory, { recursive: true });
  await rm(buildDirectory, { recursive: true, force: true });
  await rm(buildTempDirectory, { recursive: true, force: true });
  process.env.STEAM_GAME_ELECTRON_DIST = electronDistDirectory;
  await mustRun(npm.command, [...npm.args, "run", "package:linux"]);
}

const probe = await probeSteamMachine(steamMachine);
if (probe.status === "unreachable") {
  throw new Error(probe.message);
}
if (probe.status === "untrusted") {
  throw new Error(`${probe.message} Run npm run setup:steam once, then deploy again.`);
}

console.log("Building the Linux x64 game...");
await packageLinux();

await rename(resolve(buildDirectory, game.slug), binaryPath);
await copyFile(resolve(projectRoot, "packaging/steam-launcher"), wrapperPath);
await chmod(wrapperPath, 0o755);
await chmod(binaryPath, 0o755);
await copyFile(resolve(projectRoot, "assets/icon.png"), resolve(buildDirectory, "resources/game-icon.png"));

const steamArtDirectory = resolve(buildDirectory, "resources/steam-art");
await mkdir(steamArtDirectory, { recursive: true });
for (const filename of [
  "steam-icon.jpg",
  "steam-grid-portrait.png",
  "steam-grid-landscape.png",
  "steam-hero.png",
  "steam-logo.png",
]) {
  await copyFile(resolve(projectRoot, "assets", filename), resolve(steamArtDirectory, filename));
}

const launcherTemplate = await readFile(resolve(projectRoot, "packaging/game.desktop.in"), "utf8");
const launcherValues = {
  PRODUCT_NAME: desktopStringEscape(game.title),
  DESCRIPTION: desktopStringEscape(game.description),
  EXECUTABLE: `${remoteDirectory}/${game.slug}`,
  WORKING_DIRECTORY: remoteDirectory,
  ICON: `${remoteDirectory}/resources/game-icon.png`,
  DESKTOP_NAME: game.appId,
};
const launcher = launcherTemplate.replace(
  /@(PRODUCT_NAME|DESCRIPTION|EXECUTABLE|WORKING_DIRECTORY|ICON|DESKTOP_NAME)@/gu,
  (_match, key) => launcherValues[key],
);
await writeFile(resolve(buildDirectory, "resources/launcher.desktop"), launcher, "utf8");

// Electron makes up nearly all of a game's size and rarely changes, so send only what differs.
const files = await hashFiles(buildDirectory);
const deployedFiles = parseHashes(
  await mustRun(
    "ssh",
    [
      remote,
      `mkdir -p ${shellQuote(`/home/${steamUser}/Games`)} && if cd ${shellQuote(remoteDirectory)} 2>/dev/null; then find . -type f -exec sha256sum {} +; fi`,
    ],
    { capture: true },
  ),
);
const changed = changedFiles(files, deployedFiles);
await writeFile(resolve(buildDirectory, FILE_LIST), formatHashes(files), "utf8");
await writeFile(uploadList, [...changed, FILE_LIST].join("\n"), "utf8");
await rm(localArchive, { force: true });
// Without --no-xattrs, archives made on macOS cause a warning for every file on the Steam Machine.
await mustRun("tar", ["--no-xattrs", "-czf", localArchive, "-C", buildDirectory, "-T", uploadList]);

const { size } = await stat(localArchive);
console.log(
  `Uploading ${changed.length} of ${files.size} files (${(size / 1_000_000).toFixed(1)} MB) to ${remote}:${remoteDirectory}...`,
);
await mustRun("scp", [localArchive, `${remote}:${remoteArchive}`]);
await runRemoteScript("bash -s --", "install-game.sh", [remoteDirectory, remoteArchive, game.slug, launcherPath]);
console.log("Installed the game and verified every file.");

const library = await runRemoteScript("python3 -", "update-steam-library.py", [
  `${remoteDirectory}/${game.slug}`,
  `${remoteDirectory}/resources/steam-art`,
  launcherPath,
]);
const libraryMessage = {
  added: `Added ${game.title} to the Steam library with its artwork.`,
  current: "The Steam library already has this game's artwork, so Steam kept running.",
  missing: `Steam couldn't add ${game.title} to its library. Make sure Steam is open there, then deploy again.`,
  postponed: "A game is open on the Steam Machine, so Steam kept running. Close it and deploy again to update this game's artwork in Steam.",
  updated: "Updated this game's artwork in the Steam library.",
}[library];
if (!libraryMessage) {
  throw new Error(`Unexpected Steam library result: ${library}`);
}
console.log(libraryMessage);

console.log(`Deployment complete. ${game.title} is installed on the Steam Machine.`);
console.log("If it is already running, exit and relaunch it to use the new build.");
