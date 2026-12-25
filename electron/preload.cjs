const { contextBridge, ipcRenderer } = require("electron");

let gamepads = [];
ipcRenderer.on("steam-controllers", (_event, next) => {
  gamepads = next;
});

// src/engine/gamepads.ts reads this.
contextBridge.exposeInMainWorld("steamControllers", { read: () => gamepads });
