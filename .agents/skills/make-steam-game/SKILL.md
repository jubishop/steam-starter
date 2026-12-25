---
name: make-steam-game
description: Build and maintain a beginner-friendly, controller-only Three.js game that plays in a browser and on a Steam Machine, from macOS or Windows. Use when the user wants to start, personalize, or play a game from this template; add gameplay, levels, menus, multiplayer, controllers, 3D models, tests, or artwork; configure SSH; package the Linux app; or deploy, update, ship, sync, or play the latest version on the Steam Machine.
disable-model-invocation: false
---

# Make a Steam Game

Creators may never have made a game or written code. Guide them with short, plain explanations about their game, not the tools, and ask only for choices that change their game.

## Start a game safely

To start a game, or continue one that still has `.starter-template`, first follow [references/creative-slate.md](references/creative-slate.md), which covers the game's folder and replacing the sample. In every game:

- The tools need `node` 24 or newer, `npm`, `ssh`, `scp`, and `tar`. If one is missing, explain its purpose in one sentence and ask a parent before installing it. On Windows 11, the SSH tools come from the **OpenSSH Client** optional feature.
- Don't raise Git or GitHub. Keep the game local, use Git only when it is already configured or a parent asks for version control or online backup, and never make a child's game public by default.
- Keep `slug` and `appId` in `game.config.json` stable once the game is in Steam, since its launcher, shortcut, and saves depend on them.

## Build the game

`src/engine/` handles controllers, the lobby, pausing, disconnects, timing, and resolution. A game implements its `Game` and `Screens` interfaces in `src/engine/app.ts`, as `src/game/` does. Change the engine only for something no game could do through them.

- Run `npm run dev` and open the address it prints in the creator's browser. They play with a controller, which browsers hide until one of its buttons is pressed. Browsers offer controllers only on `localhost` or an `https` address.
- Put rules in `step`, which always advances 1/60 second, and use `controller.pressed(...)` there for single presses. Remember each moving thing's previous position and place it between the two in `draw(alpha)`, or motion looks jerky.
- Keep rules in separate files from drawing, and test them directly.
- Keep it light enough for a weak laptop: avoid allocating while playing, draw repeated objects with Three.js instancing, and use few lights with one small shadow map. The engine lowers the 3D resolution when drawing is slow, which can't make up for a heavy scene.
- Read [references/models-and-sound.md](references/models-and-sound.md) before adding 3D models or sound.
- Save progress in `localStorage` or IndexedDB, which work in the browser and on the Steam Machine, where updates never touch them.
- Keep Electron `contextIsolation`, sandboxing, and disabled Node integration.

After material changes, run `npm run check`, then `npm run test:play`, which plays the built game with simulated controllers and prints its frame time. Look at the screenshots it saves, and update `scripts/play-test.mjs` when the game's menus work differently on purpose. Add `-- --slow` to imitate a slow processor.

## Create artwork

Read [references/artwork.md](references/artwork.md) before creating or changing the game's artwork.

## Set up the Steam Machine

Before discussing setup, run `npm run status:steam`. It prints which SSH case applies. `npm run shipit` runs the same check, and only it can report that Steam couldn't add the game.

- **Key accepted (`ready`):** SSH setup is complete, so don't mention passwords or computer trust.
- **No answer (`unreachable`):** ask the creator to power on or wake the Steam Machine, then retry. Propose the one-time `sshd` activation in [references/setup.md](references/setup.md) only after they confirm it is definitely on and on the same network but port 22 still doesn't answer.
- **Port 22 answers but rejects the key (`untrusted`):** perform only setup.md's computer-trust step.
- **Steam couldn't add the game:** make sure Steam is open there and deploy again. If it still fails, guide the creator through setup.md's Non-Steam Game step.

## Deploy without sending the creator to a terminal

Run `npm run shipit` yourself, which includes `npm run check`. Fix check failures from the current work, handle setup states as the section above says, and rerun it until it succeeds without asking for another deployment. Then tell the creator the game is ready and what to select in Gaming Mode.

Read [references/deployment.md](references/deployment.md) when changing deployment scripts, diagnosing Steam launch behavior, or adding another Steam Machine.
