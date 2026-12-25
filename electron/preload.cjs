const { contextBridge, ipcRenderer } = require("electron");

let gamepads = [];
ipcRenderer.on("steam-controllers", (_event, next) => {
  gamepads = next;
});

// src/engine/gamepads.ts reads this.
contextBridge.exposeInMainWorld("steamControllers", { read: () => gamepads });

// src/engine/app.ts uses this.
contextBridge.exposeInMainWorld("steamMenu", {
  onOpen: (listener) => {
    ipcRenderer.on("steam-menu-opened", () => listener());
  },
});
