const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");

// In SteamOS's Gaming Mode, this property of the main display, :0, holds the Steam number of the app that
// controllers reach. The game may run on another display, and its page stays focused and visible throughout.
const PROPERTY = "GAMESCOPE_FOCUSED_APP";
const STEAM = "769";
const WATCH_PROPERTY = ["xprop", "-display", ":0", "-root", "-spy", PROPERTY];

/**
 * Calls `onOpen` each time Steam takes the controllers, as its menu, the Quick Access menu, and its messages do.
 * Returns a function that stops watching.
 */
function watchSteamMenu(onOpen, [command, ...args] = WATCH_PROPERTY) {
  let focusedApp;
  const watcher = spawn(command, args, { stdio: ["ignore", "pipe", "ignore"] });
  // Outside Gaming Mode the tool or the property can be missing. The game then plays on without this.
  watcher.on("error", () => {});
  createInterface({ input: watcher.stdout }).on("line", (line) => {
    // Steam often sets the same value again.
    const previous = focusedApp;
    focusedApp = line.split(" = ")[1];
    if (focusedApp === STEAM && previous !== STEAM) {
      onOpen();
    }
  });
  return () => watcher.kill();
}

/** Tells the game's page whenever Steam takes the controllers, so that it can pause. */
function shareSteamMenu(window) {
  const stop = watchSteamMenu(() => {
    // Steam also takes the controllers as the game closes.
    if (!window.isDestroyed()) {
      window.webContents.send("steam-menu-opened");
    }
  });
  window.on("closed", stop);
}

module.exports = { shareSteamMenu, watchSteamMenu };
