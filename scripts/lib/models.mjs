// Limits for one 3D model that a weak laptop's graphics chip can still draw many of.
export const MAX_TRIANGLES = 20_000;
export const MAX_MEGABYTES = 5;

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const TRIANGLES_MODE = 4;

/** Counts the triangles in a .glb file's meshes. */
export function countTriangles(glb) {
  if (glb.length < 20 || glb.readUInt32LE(0) !== GLB_MAGIC || glb.readUInt32LE(16) !== JSON_CHUNK) {
    throw new Error("is not a .glb file");
  }
  const { accessors = [], meshes = [] } = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)));
  let triangles = 0;
  for (const { primitives } of meshes) {
    for (const { attributes, indices, mode = TRIANGLES_MODE } of primitives) {
      const corners = accessors[indices ?? attributes.POSITION]?.count ?? 0;
      triangles += mode === TRIANGLES_MODE ? corners / 3 : Math.max(0, corners - 2);
    }
  }
  return Math.round(triangles);
}

/** Explains why a model is too heavy, or returns null. */
export function modelProblem(name, glb) {
  let triangles;
  try {
    triangles = countTriangles(glb);
  } catch (error) {
    return `${name} can't be read: ${error.message}.`;
  }
  const megabytes = glb.length / 1_000_000;
  const problems = [
    triangles > MAX_TRIANGLES && `${triangles.toLocaleString("en-US")} triangles (limit ${MAX_TRIANGLES.toLocaleString("en-US")})`,
    megabytes > MAX_MEGABYTES && `${megabytes.toFixed(1)} MB (limit ${MAX_MEGABYTES} MB)`,
  ].filter(Boolean);
  return problems.length > 0 ? `${name} is too heavy for a weak laptop: ${problems.join(" and ")}.` : null;
}
