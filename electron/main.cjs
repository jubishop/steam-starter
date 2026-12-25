const { app, BrowserWindow } = require("electron");
const path = require("node:path");
const game = require("../game.config.json");

// Steam always gets full screen; `npm run preview:steam` opens a window on the creator's computer.
const windowed = process.argv.includes("--windowed");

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
      sandbox: true,
    },
  });

  window.once("ready-to-show", () => {
    window.show();
    window.focus();
  });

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
