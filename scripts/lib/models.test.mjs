import { describe, expect, it } from "vitest";

import { countTriangles, MAX_TRIANGLES, modelProblem } from "./models.mjs";

function glb(document, padding = 0) {
  const json = Buffer.from(JSON.stringify(document));
  const header = Buffer.alloc(20);
  header.write("glTF", 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + json.length, 8);
  header.writeUInt32LE(json.length, 12);
  header.write("JSON", 16);
  return Buffer.concat([header, json, Buffer.alloc(padding)]);
}

const indexed = (triangles) => ({
  accessors: [{ count: 99 }, { count: triangles * 3 }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
});

describe("3D model limits", () => {
  it("counts indexed, plain, and strip triangles", () => {
    expect(countTriangles(glb(indexed(12)))).toBe(12);
    expect(
      countTriangles(
        glb({
          accessors: [{ count: 30 }, { count: 6 }],
          meshes: [{ primitives: [{ attributes: { POSITION: 0 } }, { attributes: { POSITION: 1 }, mode: 5 }] }],
        }),
      ),
    ).toBe(14);
  });

  it("accepts a light model", () => {
    expect(modelProblem("chest.glb", glb(indexed(9_170)))).toBeNull();
  });

  it("explains every limit a heavy model breaks", () => {
    expect(modelProblem("chest.glb", glb(indexed(MAX_TRIANGLES + 1), 6_000_000))).toBe(
      "chest.glb is too heavy for a weak laptop: 20,001 triangles (limit 20,000) and 6.0 MB (limit 5 MB).",
    );
  });

  it("reports a file that isn't a .glb", () => {
    expect(modelProblem("chest.glb", Buffer.from("not a model"))).toBe("chest.glb can't be read: is not a .glb file.");
  });
});
