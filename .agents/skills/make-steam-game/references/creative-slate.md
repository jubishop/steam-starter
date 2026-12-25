# Start from a clean creative slate

The starter demonstrates working controller, game-state, rendering, packaging, and deployment systems. Its game design and visual identity are disposable. Do not produce a lightly renamed or recolored version of the sample arena.

## Prepare the game's folder

1. If this is the source `jubishop/steam-starter` repository, do not turn it into the creator's game. Ask where to create the game's new folder and export this checkout's committed files there with `git archive`, which leaves behind its ignored files and those only its maintainer uses. Then delete everything in the new folder's `AGENTS.md` from the line `<!-- project-starter:begin -->` through the line `<!-- project-starter:end -->`.
2. If this is a downloaded starter, confirm its folder is the local project's primary folder before personalizing it. If not, give the creator one short instruction to add or open that exact folder and start a new chat there.
3. Take the title and one-sentence idea from `.agents/game-brief.md` when it exists; otherwise ask for whichever is missing, since a folder name or title alone is not a game idea. Derive the slug yourself, and update `game.config.json`.

## Establish the new direction first

Before changing sample content, derive a compact creative direction solely from the creator's title and one-sentence idea. Make routine choices without adding a questionnaire. Decide:

- the player fantasy and core verb;
- the visual mood, palette, lighting, and material language;
- distinctive player, enemy, weapon, and environment silhouettes;
- the camera and arena presentation that best serve the idea;
- the UI tone, typography, terminology, and feedback style.

Use those decisions as acceptance criteria. Similarities to the sample should come from the creator's idea, not from convenience.

## Keep infrastructure, replace identity

Keep `src/engine/`, Electron security, packaging, and deployment. Replace everything in `src/game/`, renaming its files to suit the new game, along with `src/style.css` and every image in `assets/`, following [artwork.md](artwork.md). That includes:

- scene composition, arena treatment, camera choices, lighting, geometry, materials, effects, and animation;
- player and enemy forms, movement, attacks, damage rules, progression, scoring, and tuning;
- in-game display, palette, typography, labels, title treatment, and menu copy.

Do not preserve a sample feature merely because it already works. In particular, the example arena, projectile weapon, wave structure, character shapes, dark red presentation, and arcade HUD are not defaults for the new game.

## Verify personalization

Finish the smallest playable version of the creator's core loop and creative direction before offering deployment. Then confirm that:

1. The requested core loop is actually playable.
2. The screenshots from `npm run test:play` would not be mistaken for the starter with a different title.
3. No visible starter title, credit, UI phrase, palette, or placeholder artwork remains.
4. Unused sample mechanics, data, and tests have been removed or rewritten.

Only then remove `.starter-template` and the game brief, and run `npm run check` again. Without `.starter-template`, it also rejects the starter's name, identifiers, and master art, and its maintainer's instructions in `AGENTS.md`.
