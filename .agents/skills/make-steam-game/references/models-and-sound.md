# 3D models and sound

Choose for the creator and tell them what you picked; don't ask them to compare tools or sources. Use the first of these that suits the game, and only one pack for each kind of thing, so everything looks like it belongs together:

1. **Shapes built in code**, with strong colors and silhouettes. Start here: a whole first version often needs nothing else.
2. **Characters: [KayKit](https://github.com/KayKit-Game-Assets).** Download a pack's ZIP from GitHub. Its characters already walk, run, jump, and fight.
3. **Props, scenery, vehicles, and all sound: [Kenney](https://kenney.nl/assets).**

Both are free, CC0, and need no account. Check the license file in each pack you download, and list what you used, with its source and license, in `CREDITS.md`.

Paid or account-based generators, such as Higgsfield, are not part of this starter. Use one only when the creator asks for it and a parent agrees to the cost, and set its triangle limit: without one, a single treasure chest can reach over a million triangles.

## Models

Copy only the `.glb` files the game uses into `src/game/models/`. `npm run models:check`, part of `npm run check`, rejects any over 20,000 triangles or 5 MB, which weak laptops struggle with. Aim far lower for anything that appears many times.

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

## Sound

Browsers block sound until a click or key press, and a controller button doesn't count. In the browser, ask for one click before play; the Steam build needs none.
