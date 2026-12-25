# Deployment design

`npm run shipit` runs `npm run check`, then the Node deployment script, which invokes the current npm CLI through Node to avoid Windows `.cmd` process-launch failures.

Status checks, setup, and deployments use the address that [setup](setup.md#2-trust-the-creator-computer-through-ssh) saved in `.steam-machine.json` in the creator's home folder on macOS and Windows, never with the password, or `deck@steamdeck.local` if there is none. `STEAM_MACHINE_HOST` and `STEAM_MACHINE_USER` each override their part of it, and `STEAM_MACHINE_TARGET` overrides the deployment's `/home/<user>/Games/<game-slug>` folder.

The deployment:

1. Reads the title, stable application ID, and slug from `game.config.json`, and builds a Linux x64 Electron folder. On Windows, if security software briefly locks electron-builder's extracted staging folder, the deployer validates and caches that exact Electron version, then retries from the unpacked distribution.
2. Adds a wrapper that removes Steam's `LD_PRELOAD` only for Electron, avoiding Chromium zygote crashes while keeping the Electron sandbox enabled.
3. Compares every file's checksum with the installed game and uploads only the files that differ. Electron is nearly all of a game's 130 MB, so most updates send well under 1 MB.
4. Runs `packaging/install-game.sh` there. It assembles the new version beside the old one, reusing unchanged files, and switches over only after every checksum matches. If anything fails, the old version stays or returns. It then installs the Desktop launcher.
5. Runs `packaging/update-steam-library.py` there. It finds the game's Non-Steam shortcuts by their exact executable path, first adding one with SteamOS's `steamos-add-to-steam` if there is none, and gives them the game's artwork and icon.

Steam restarts only when that artwork or icon needs to change, since restarting it closes any running game. While a game is open, the update waits for a later deployment instead.

Safeguards to keep:

- Validate the slug, remote user, and remote folder before writing anything.
- Preserve unrelated shortcuts and artwork, change `shortcuts.vdf` only while Steam is closed, keep its one-time backup, and restart Steam even after a failure.
- Treat a game Steam couldn't add as installed, not as a failed deployment.

`npm run preview:steam` opens the Steam build in a window on the creator's computer, for problems that appear only there.
