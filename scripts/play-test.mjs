// Plays the built game with simulated controllers, fails if the menus or controllers misbehave,
// and saves screenshots to look at. Run it with `npm run test:play`, or add `-- --slow` to
// imitate a processor six times slower. Its graphics are this computer's own, unless
// `--software-graphics` replaces them on a Linux computer without a graphics card, such as in CI.
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import { app, BrowserWindow } from "electron";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputDirectory = resolve(projectRoot, "release", "play-test");
const slow = process.argv.includes("--slow");
const PRESS_MS = 120;
const TIMEOUT_MS = 60_000;

if (process.argv.includes("--software-graphics")) {
  app.commandLine.appendSwitch("use-angle", "swiftshader");
  app.commandLine.appendSwitch("enable-unsafe-swiftshader");
}

const problems = [];
let window;

const inPage = (code) => window.webContents.executeJavaScript(`{ ${code} }`);
const shown = (name) => inPage(`document.getElementById("app").dataset.${name}`);

// Runs in the page: replaces the browser's controllers with ones this script can press.
const FAKE_CONTROLLERS = `
  const pads = Array.from({ length: 8 }, () => null);
  navigator.getGamepads = () => pads;
  window.playTest = {
    connect(index, id) {
      const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
      pads[index] = { axes: [0, 0, 0, 0], buttons, connected: true, id, index, mapping: "standard" };
    },
    disconnect(index) { pads[index] = null; },
    hold(index, button, held) {
      Object.assign(pads[index].buttons[button], { pressed: held, value: Number(held) });
    },
    sticks(index, axes) { pads[index].axes = axes; },
  };
  0
`;
const REAL = "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)";
const STEAM_ONLY = "Microsoft X-Box 360 pad 0 (STANDARD GAMEPAD Vendor: 28de Product: 11ff)";
const BUTTON = { a: 0, b: 1, rightTrigger: 7, start: 9 };

const connect = (index, id = REAL) => inPage(`playTest.connect(${index}, ${JSON.stringify(id)}); 0`);
const disconnect = (index) => inPage(`playTest.disconnect(${index}); 0`);
const hold = (index, button, held) => inPage(`playTest.hold(${index}, ${BUTTON[button]}, ${held}); 0`);

/** Waits for a human-length press that the game has also had time to notice, however slowly it draws. */
const pressTime = () =>
  Promise.all([
    sleep(PRESS_MS),
    inPage(`new Promise((done) => {
      let frames = 3;
      const next = () => (frames-- > 0 ? requestAnimationFrame(next) : done(0));
      next();
    })`),
  ]);

async function press(index, button) {
  await hold(index, button, true);
  await pressTime();
  await hold(index, button, false);
  await pressTime();
}

async function expectShown(name, expected, action) {
  const deadline = Date.now() + 3000;
  while ((await shown(name)) !== expected) {
    if (Date.now() > deadline) {
      problems.push(`After ${action}, ${name} should be "${expected}" but is "${await shown(name)}".`);
      return;
    }
    await sleep(50);
  }
}

const expectPhase = (expected, action) => expectShown("phase", expected, action);

async function screenshot(name) {
  await sleep(250);
  const image = await window.webContents.capturePage();
  const pixels = image.toBitmap();
  const colors = new Set();
  for (let offset = 0; offset < pixels.length && colors.size < 8; offset += 4 * 997) {
    colors.add(pixels.readUInt32LE(offset));
  }
  if (colors.size < 8) {
    problems.push(`The ${name} screen looks blank.`);
  }
  await writeFile(resolve(outputDirectory, `${name}.png`), image.toPNG());
}

/** Measures how long frames take while everybody moves, aims, and shoots. */
async function playAndMeasure(players, milliseconds) {
  await inPage(`
    playTest.frames = [];
    let last = performance.now();
    const measure = (time) => {
      playTest.frames.push(time - last);
      last = time;
      if (!playTest.stopped) requestAnimationFrame(measure);
    };
    requestAnimationFrame(measure);
    0
  `);
  for (const index of players) {
    await hold(index, "rightTrigger", true);
  }
  for (let elapsed = 0; elapsed < milliseconds; elapsed += 250) {
    for (const index of players) {
      const angle = elapsed / 700 + index * 1.7;
      await inPage(`playTest.sticks(${index}, ${JSON.stringify([
        Math.cos(angle), Math.sin(angle), Math.cos(-angle * 1.3), Math.sin(-angle * 1.3),
      ])}); 0`);
    }
    await sleep(250);
  }
  const frames = await inPage(`playTest.stopped = true; playTest.frames.slice(5).sort((a, b) => a - b)`);
  const at = (share) => frames[Math.floor(frames.length * share)]?.toFixed(1);
  const scale = await shown("resolution");
  console.log(
    `Frame time${slow ? " with a slowed processor" : ""}: ${at(0.5)} ms typical, ${at(0.95)} ms at worst ` +
      `(16.7 ms is 60 FPS). 3D resolution: ${Math.round(Number(scale) * 100)}%.`,
  );
}

/** Opens the game with simulated controllers, as a browser does or, given its preload script, as the Steam build does. */
async function openGame(preload) {
  const previous = window;
  window = new BrowserWindow({
    height: 1080,
    show: false,
    useContentSize: true,
    webPreferences: { backgroundThrottling: false, contextIsolation: true, offscreen: true, preload, sandbox: true },
    width: 1920,
  });
  previous?.destroy(); // Only now, because Electron quits once no window is left.
  window.webContents.setFrameRate(60);
  window.webContents.on("console-message", ({ level, message }) => {
    if (level === "error") {
      problems.push(`The page logged an error: ${message}`);
    }
  });
  window.webContents.on("render-process-gone", (_event, { reason }) => {
    problems.push(`The page crashed: ${reason}.`);
  });
  await window.loadFile(resolve(projectRoot, "dist", "index.html"));
  await inPage(FAKE_CONTROLLERS);
  if (slow) {
    window.webContents.debugger.attach("1.3");
    await window.webContents.debugger.sendCommand("Emulation.setCPUThrottlingRate", { rate: 6 });
  }
  await expectPhase("lobby", "loading");
}

async function play() {
  await rm(outputDirectory, { recursive: true, force: true });
  await mkdir(outputDirectory, { recursive: true });
  await openGame();
  if (problems.length > 0) {
    return; // Nothing after this can work, and its problems would hide the real one.
  }
  await connect(0);
  await connect(1, STEAM_ONLY);
  await press(0, "a");
  await press(1, "a");
  await expectShown("players", "2", "an Xbox controller and a Steam Controller joined");
  await screenshot("1-lobby");
  await press(0, "start");
  await expectPhase("playing", "pressing Start");

  await playAndMeasure([0, 1], 4000);
  await screenshot("2-playing");

  await disconnect(1);
  await expectPhase("paused", "a controller disconnected");
  await screenshot("3-disconnected");
  await connect(2);
  await press(2, "a");
  await press(2, "start");
  await expectPhase("playing", "another controller took over and pressed Start");

  await press(0, "start");
  await expectPhase("paused", "pressing Start during play");
  await screenshot("4-paused");
  await press(0, "b");
  await expectPhase("lobby", "pressing B while paused");

  await openGame(resolve(projectRoot, "electron", "preload.cjs"));
  await connect(0);
  await press(0, "start");
  await expectPhase("playing", "pressing Start in the Steam build");
  window.webContents.send("steam-menu-opened");
  await expectPhase("paused", "the Steam menu opened");
  await press(0, "start");
  await expectPhase("playing", "pressing Start after the Steam menu closed");
}

const timeout = setTimeout(() => {
  console.error("The play test took too long.");
  app.exit(1);
}, TIMEOUT_MS);

app.whenReady().then(play).catch((error) => problems.push(error.message)).then(() => {
  clearTimeout(timeout);
  for (const problem of problems) {
    console.error(`Problem: ${problem}`);
  }
  console.log(`Screenshots: ${outputDirectory}`);
  console.log(problems.length === 0 ? "The play test passed." : "The play test failed.");
  app.exit(problems.length === 0 ? 0 : 1);
});
