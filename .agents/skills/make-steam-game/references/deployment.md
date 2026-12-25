# Deployment design

Status checks, setup, and deployments use the address that [setup](setup.md#2-trust-the-creator-computer-through-ssh) saved in `.steam-machine.json` in the creator's home folder on macOS and Windows, never with the password, or `deck@steamdeck.local` if there is none. `STEAM_MACHINE_HOST` and `STEAM_MACHINE_USER` each override their part of it, and `STEAM_MACHINE_TARGET` overrides the deployment's `/home/<user>/Games/<game-slug>` folder.

`npm run shipit` runs `npm run check`, then `scripts/deploy-steam-machine.mjs`, which:

1. Builds a Linux x64 Electron folder, running npm through Node because launching npm's `.cmd` file fails on Windows. If Windows security software locks Electron's extracted files, it retries from a cached copy.
2. Makes `packaging/steam-launcher` the program Steam runs, which starts the game without Steam's `LD_PRELOAD` so Electron's sandbox can stay on without crashing.
3. Uploads only the files whose checksums differ. Electron is nearly all of a game's 130 MB, so most updates send well under 1 MB.
4. Runs `packaging/install-game.sh` there, which keeps the old version unless every checksum of the new one matches, then installs the Desktop launcher.
5. Runs `packaging/update-steam-library.py` there, which finds the game's Non-Steam shortcuts by their executable path, or has SteamOS add one, and gives them its artwork and icon. It restarts Steam only when those need to change, and never while a game is open.

Safeguards to keep:

- Validate the slug, remote user, and remote folder before writing anything.
- Preserve unrelated shortcuts and artwork, change `shortcuts.vdf` only while Steam is closed, keep its one-time backup, and restart Steam even after a failure.
- Treat a game Steam couldn't add as installed, not as a failed deployment.

`npm run preview:steam` opens the Steam build in a window on the creator's computer, for problems that appear only there.
