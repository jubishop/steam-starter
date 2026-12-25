import { createHash } from "node:crypto";
import { access, readFile } from "node:fs/promises";

import { starterLeftovers } from "./lib/personalization.mjs";

const config = JSON.parse(
  await readFile(new URL("../game.config.json", import.meta.url), "utf8"),
);

const failures = [];
if (typeof config.title !== "string" || !config.title.trim() || /[\r\n]/u.test(config.title)) {
  failures.push("title must be a nonempty single line");
}
if (typeof config.slug !== "string" || !/^[a-z0-9][a-z0-9-]*$/u.test(config.slug)) {
  failures.push("slug must contain lowercase letters, digits, and hyphens");
}
if (typeof config.appId !== "string" || !/^[A-Za-z][A-Za-z0-9.-]+$/u.test(config.appId)) {
  failures.push("appId must be a reverse-domain application ID");
}
if (
  typeof config.description !== "string" ||
  !config.description.trim() ||
  /[\r\n]/u.test(config.description)
) {
  failures.push("description must be a nonempty single line");
}

const isStarter = await access(new URL("../.starter-template", import.meta.url)).then(() => true, () => false);
if (!isStarter) {
  const masterArt = await readFile(new URL("../assets/master-art.png", import.meta.url));
  const instructions = await readFile(new URL("../AGENTS.md", import.meta.url), "utf8").catch(() => "");
  failures.push(...starterLeftovers(config, createHash("sha256").update(masterArt).digest("hex"), instructions));
}

if (failures.length > 0) {
  console.error(`This game's identity isn't ready:\n- ${failures.join("\n- ")}`);
  process.exit(1);
}

console.log("Game configuration is valid.");
