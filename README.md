# Steam Game Starter

Make a 3D controller game with an AI coding app, and play it in a browser and on a Steam Machine.

## Start with one message

The creator needs no experience making games, and no Git, GitHub account, or copy of this repository. Everything the starter uses is free. Open an AI coding app, such as Codex or Claude Code, and say:

> Read https://github.com/jubishop/steam-starter and help me make a new game.

The assistant will ask for the game's name, what it is about, and where to keep it. It will download the starter into a new local folder and make that folder the game's project. If the app requires the creator to select the folder, the assistant will preserve the game idea in the prepared folder and give one short instruction for opening it.

## Bootstrap instructions for the assistant

When a creator references this repository but has not downloaded it:

1. Ask for the game name, a one-sentence idea, and where to store it. Suggest `Documents\Games\<game-slug>` on Windows or `~/Games/<game-slug>` on macOS. Use only a new or empty destination folder.
2. Download `https://github.com/jubishop/steam-starter/archive/refs/heads/main.zip` to a temporary location. Extract the contents of its `steam-starter-main` folder directly into the chosen destination.
3. Write `.agents/game-brief.md` in the destination with the title, derived slug, one-sentence idea, and this status: `Starter copied; not yet personalized, built, tested, or deployed.` This carries the creator's choices into a new chat.
4. Do not require Git, GitHub, GitHub CLI, or a GitHub account. Do not initialize or publish a repository unless a parent later asks for that optional backup.
5. Open the destination as a local project and make it the primary folder. If the current chat cannot change projects itself, stop and give the creator one short action with the exact path and prompt: open that folder as a local project, then say `Continue from .agents/game-brief.md and build my first playable version.`
6. Do not continue game work or deployment in the bootstrap chat. If the creator asks there, explain that the starter is prepared but the game is not built yet, then repeat the exact project-opening action.
7. In the game project's new chat, read `AGENTS.md`, `.agents/skills/make-steam-game/SKILL.md`, and `.agents/game-brief.md`. Establish a fresh creative direction from the brief, replace the starter's sample identity and mechanics, then build and validate the first playable version before offering deployment.
8. Check the local tools the skill lists. Ask a parent before installing missing system software. Never ask for a password in chat.

The framework is already selected: Three.js, TypeScript, Vite, Vitest, and npm, with Electron only for the Steam build.

## Play it in a browser

Connect a controller and say:

> Let me play my game.

The assistant starts the game and opens it in the browser. Press any button on the controller to wake it. `npm run build` writes the finished game to `dist/`, which any web host that uses `https` can serve, such as [itch.io](https://itch.io), which is free.

## Put it on the Steam Machine

After the first playable version has been built, say this in the game project's chat:

> Deploy my game so I can play the latest version.

The assistant runs the checks and `npm run shipit` for you. The creator computer can use macOS or Windows; the deployment tools do not require Fish or `rsync`. Each new game appears in the Steam library by itself, and updates need no terminal commands.

The assistant probes SSH before discussing setup. If the Steam Machine does not respond, it asks the creator to power it on or wake it and retries; it does not repeat the one-time `sshd` instructions. If `deck@steamdeck.local` accepts the creator computer's key, deployment continues without setup guidance. Otherwise, the first computer-trust setup needs a parent to enter the Steam Machine password once. Enter it only into the password prompt; never put it in chat.

## Included foundation

- One to four local controllers, including Steam Controllers, with Steam Input duplicate protection
- Controller-only lobby, pause, replay, and recovery when a controller disconnects
- Pausing by itself when a player opens the Steam menu on the Steam Machine
- Smooth motion on any screen, and automatic resolution for weak laptops
- Disposable 3D arena example and data-driven tuning
- Automated tests, and a play test that uses simulated controllers and saves screenshots
- Full-screen Linux packaging, Steam artwork, and SSH deployment
- Portable Node-based creator tools for macOS and Windows
- Optional Git and GitHub backup, never a prerequisite
- GitHub Actions validation for copies that are later published

Detailed guidance lives in [the project skill](.agents/skills/make-steam-game/SKILL.md).

## Project maintenance

These optional maintainer tools apply to Git checkouts on macOS or Linux.
Game creation and deployment retain the Node-only macOS/Windows workflow.

Run `bin/setup` to prepare local knowledge search and Git hooks. It needs
Git, Python 3, and QMD, plus direnv when the project has an `.envrc`. Install
ShellCheck for checks.

Use `bin/check --documents-only` for Markdown changes, `bin/check` for
foundation static checks, and `bin/check --full` to add the application checks
listed in the [development workflow](docs/development-workflow.md).
Use `bin/doctor` to inspect setup. Keep application tools out of routine checks.

- [Memory](memory/README.md): durable project guidance and context.
- [Documents](docs/README.md): designs, decisions, research, and reference guides.
- [Git remotes](docs/git-remotes.md): existing hosts and fresh-clone push setup.
