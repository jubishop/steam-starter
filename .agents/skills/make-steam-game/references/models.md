# 3D models

Simple shapes built in code are the lightest choice and often enough. For more, use `.glb` files.

Look for models in this order:

1. Free CC0 packs, which need no account or credit: [KayKit](https://kaylousberg.itch.io), [Quaternius](https://quaternius.com), and [Kenney](https://kenney.nl/assets). Some include characters that already walk, run, and jump.
2. A generator the creator's family already pays for, such as [Higgsfield](https://higgsfield.ai) or [Tripo](https://www.tripo3d.ai). Each model costs money, so ask a parent first, and never make one a requirement. Set the triangle limit when generating: without one, a single treasure chest can reach over a million triangles.

Save models in `src/game/models/` with a note of where each came from and its license. `npm run models:check`, part of `npm run check`, rejects any over 20,000 triangles or 5 MB, which weak laptops struggle with. Aim far lower for anything that appears many times.

Load each file once, before play starts, and copy it for each use:

```ts
import { AnimationMixer } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import heroUrl from "./models/hero.glb?url";

const hero = await new GLTFLoader().loadAsync(heroUrl);
const player = clone(hero.scene);
const mixer = new AnimationMixer(player);
const [walk] = hero.animations;
if (walk) mixer.clipAction(walk).play();
```

Advance each mixer by the time that passed since the last drawn frame.
