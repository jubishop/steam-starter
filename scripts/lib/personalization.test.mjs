import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import { starterLeftovers } from "./personalization.mjs";

const starterConfig = JSON.parse(await readFile(new URL("../../game.config.json", import.meta.url), "utf8"));
const starterArt = await readFile(new URL("../../assets/master-art.png", import.meta.url));
const starterArtHash = createHash("sha256").update(starterArt).digest("hex");
const marker = await readFile(new URL("../../.starter-template", import.meta.url)).catch(() => null);

const ownConfig = { title: "Moon Goats", slug: "moon-goats", appId: "com.example.moongoats", description: "Goats." };
const ownArtHash = "0".repeat(64);
const ownInstructions = "# Project instructions\n\n## Project purpose\n";

describe("starterLeftovers", () => {
  it("accepts a game with its own identity", () => {
    expect(starterLeftovers(ownConfig, ownArtHash, ownInstructions)).toEqual([]);
  });

  it.each(["<!-- project-starter:begin -->", "<!-- project-starter:end -->"])(
    "rejects the maintainer's instructions while %s remains",
    (line) => {
      expect(starterLeftovers(ownConfig, ownArtHash, `${line}\n${ownInstructions}`)).toEqual([
        expect.stringContaining("AGENTS.md still has the starter maintainer's instructions"),
      ]);
    },
  );

  // A finished game has its own config and art, so only the starter can check these.
  it.runIf(marker)("recognizes everything that identifies the starter", () => {
    expect(starterLeftovers(starterConfig, starterArtHash, ownInstructions)).toEqual([
      "title is still the starter's",
      "slug is still the starter's",
      "appId is still the starter's",
      "description is still the starter's",
      "assets/master-art.png is still the starter's picture",
    ]);
  });
});
