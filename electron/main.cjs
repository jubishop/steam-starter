const { app, BrowserWindow } = require("electron");
const path = require("node:path");
const game = require("../game.config.json");
const { shareSteamControllers } = require("./steam-controllers.cjs");
const { shareSteamMenu } = require("./steam-menu.cjs");

// Steam always gets full screen; `npm run preview:steam` opens a window on the creator's computer.
const windowed = process.argv.includes("--windowed");
const onSteamMachine = process.platform === "linux";

app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
app.setName(game.title);
// Saves live here. The slug names the folder because it stays fixed when a game is renamed.
app.setPath("userData", path.join(app.getPath("appData"), game.slug));

function createWindow() {
  const window = new BrowserWindow({
    width: 1920,
    height: 1080,
    minWidth: 960,
    minHeight: 540,
    fullscreen: !windowed,
    autoHideMenuBar: true,
    backgroundColor: "#08090d",
    title: game.title,
    show: false,
    webPreferences: {
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
      ...(onSteamMachine ? { preload: path.join(__dirname, "preload.cjs") } : {}),
      sandbox: true,
    },
  });

  window.once("ready-to-show", () => {
    window.show();
    window.focus();
  });

  if (onSteamMachine) {
    shareSteamControllers(window);
    shareSteamMenu(window);
  }

  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));

  void window.loadFile(path.join(__dirname, "..", "dist", "index.html"));
}

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  app.quit();
});
