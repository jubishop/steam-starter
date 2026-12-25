import "./style.css";

import project from "../game.config.json";
import { App } from "./engine/app";
import { ArenaGame } from "./game/arena-game";
import { ArenaScreens } from "./game/arena-screens";

document.title = project.title;

const root = document.getElementById("app");
if (!root) {
  throw new Error("Missing #app element");
}

const game = new ArenaGame();
const screens = new ArenaScreens(root, project.title, game.rules);
new App(root, game, screens).start();
