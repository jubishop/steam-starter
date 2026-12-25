import { glob, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { modelProblem } from "./lib/models.mjs";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
let count = 0;
for await (const path of glob("{src,public}/**/*.glb", { cwd: projectRoot })) {
  count += 1;
  const problem = modelProblem(path, await readFile(resolve(projectRoot, path)));
  if (problem) {
    console.error(problem);
    process.exitCode = 1;
  }
}
if (!process.exitCode) {
  console.log(`3D models are light enough for a weak laptop (${count} found).`);
}
