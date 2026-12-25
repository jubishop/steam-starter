import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import { starterLeftovers } from "./personalization.mjs";

const starterConfig = JSON.parse(await readFile(new URL("../../game.config.json", import.meta.url), "utf8"));
const starterArt = await readFile(new URL("../../assets/master-art.png", import.meta.url));
const starterArtHash = createHash("sha256").update(starterArt).digest("hex");
const marker = await readFile(new URL("../../.starter-template", import.meta.url)).catch(() => null);

describe("starterLeftovers", () => {
  it("accepts a game with its own identity", () => {
    const config = { title: "Moon Goats", slug: "moon-goats", appId: "com.example.moongoats", description: "Goats." };
    expect(starterLeftovers(config, "0".repeat(64))).toEqual([]);
  });

  // A finished game has its own config and art, so only the starter can check these.
  it.runIf(marker)("recognizes everything that identifies the starter", () => {
    expect(starterLeftovers(starterConfig, starterArtHash)).toEqual([
      "title is still the starter's",
      "slug is still the starter's",
      "appId is still the starter's",
      "description is still the starter's",
      "assets/master-art.png is still the starter's picture",
    ]);
  });
});
