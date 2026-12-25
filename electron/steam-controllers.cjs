const fs = require("node:fs");
const path = require("node:path");

// Steam Input adds a virtual controller for each one a player uses, and some, such as Steam Controllers, exist
// only that way. Chromium on Linux takes all virtual controllers for a single device and sees only the newest,
// so the Steam build reads Steam's directly. The browser still reports every ordinary controller.
const VENDOR = "28de";
const PRODUCT = "11ff";

// Linux's joystick interface: 8-byte events holding a time, a signed 16-bit value, a type, and a number.
const EVENT_BYTES = 8;
const BUTTON = 1;
const AXIS = 2;
const TYPE_MASK = 0x7f;
const MAX_VALUE = 32767;

const SCAN_MS = 500;
const READ_MS = 4;

/** Reads every virtual controller Steam Input has connected, in the shape of the browser's gamepads. */
class SteamControllers {
  constructor({ devices = "/dev/input", system = "/sys/class/input" } = {}) {
    this.devices = devices;
    this.system = system;
    this.open = new Map();
    this.buffer = Buffer.alloc(EVENT_BYTES * 64);
  }

  get gamepads() {
    return [...this.open.values()].map(toGamepad);
  }

  /** Finds controllers that connected or disconnected. Returns whether any did. */
  scan() {
    const nodes = new Set(fs.readdirSync(this.devices).filter((node) => /^js\d+$/u.test(node)));
    let changed = false;
    for (const node of this.open.keys()) {
      if (!nodes.has(node)) {
        this.disconnect(node);
        changed = true;
      }
    }
    for (const node of nodes) {
      changed = (!this.open.has(node) && this.connect(node)) || changed;
    }
    return changed;
  }

  /** Reads what players pressed and moved since the last call. Returns whether anything changed. */
  read() {
    let changed = false;
    for (const [node, controller] of this.open) {
      try {
        let length;
        do {
          length = fs.readSync(controller.file, this.buffer);
          for (let offset = 0; offset + EVENT_BYTES <= length; offset += EVENT_BYTES) {
            const value = this.buffer.readInt16LE(offset + 4);
            const type = this.buffer[offset + 6] & TYPE_MASK;
            const number = this.buffer[offset + 7];
            if (type === BUTTON) {
              controller.buttons[number] = value;
            } else if (type === AXIS) {
              controller.axes[number] = value / MAX_VALUE;
            }
            changed = true;
          }
        } while (length === this.buffer.length);
      } catch (error) {
        // EAGAIN only means that nothing new happened.
        if (error.code !== "EAGAIN") {
          this.disconnect(node);
          changed = true;
        }
      }
    }
    return changed;
  }

  close() {
    for (const node of [...this.open.keys()]) {
      this.disconnect(node);
    }
  }

  connect(node) {
    try {
      const describe = (file) => fs.readFileSync(path.join(this.system, node, "device", file), "utf8").trim();
      if (describe("id/vendor") !== VENDOR || describe("id/product") !== PRODUCT) {
        return false;
      }
      this.open.set(node, {
        axes: [],
        buttons: [],
        file: fs.openSync(path.join(this.devices, node), fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0)),
        // Keeps these apart from the browser's own numbers.
        index: 100 + Number(node.slice(2)),
        name: describe("name"),
      });
      return true;
    } catch {
      // It disconnected already, or Linux hasn't allowed access yet. The next scan tries again.
      return false;
    }
  }

  disconnect(node) {
    fs.closeSync(this.open.get(node).file);
    this.open.delete(node);
  }
}

/** Reorders Linux's Xbox controller layout into the browser's "standard" one. */
function toGamepad({ axes, buttons, index, name }) {
  const button = (value) => ({ pressed: value > 0.1, touched: value > 0.1, value });
  const press = (number) => button(buttons[number] ?? 0);
  const trigger = (number) => button(((axes[number] ?? -1) + 1) / 2);
  const direction = (number, sign) => button((axes[number] ?? 0) * sign > 0.5 ? 1 : 0);
  return {
    axes: [0, 1, 3, 4].map((number) => axes[number] ?? 0),
    buttons: [
      ...[0, 1, 2, 3, 4, 5].map(press),
      ...[2, 5].map(trigger),
      ...[6, 7, 9, 10].map(press),
      direction(7, -1), direction(7, 1), direction(6, -1), direction(6, 1),
      press(8),
    ],
    connected: true,
    id: `${name} (STANDARD GAMEPAD Vendor: ${VENDOR} Product: ${PRODUCT})`,
    index,
    mapping: "standard",
  };
}

/** Sends Steam's controllers to the game's page whenever they change. */
function shareSteamControllers(window) {
  const controllers = new SteamControllers();
  const share = () => window.webContents.send("steam-controllers", controllers.gamepads);
  const update = (changed) => changed && share();
  const timers = [
    setInterval(() => update(controllers.scan()), SCAN_MS),
    setInterval(() => update(controllers.read()), READ_MS),
  ];
  window.webContents.on("did-finish-load", share);
  window.on("closed", () => {
    timers.forEach(clearInterval);
    controllers.close();
  });
}

module.exports = { shareSteamControllers, SteamControllers };
