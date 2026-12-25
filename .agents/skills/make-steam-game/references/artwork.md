# Steam artwork

Replace the starter artwork with one cohesive, original master illustration from the creator's game idea. The included images are placeholders and must not influence the new game's palette, composition, characters, or logo. Use your own image generation when you have it. Otherwise, make the master illustration from a dramatic screenshot of the finished game, never from a paid service. Do not imitate protected characters, logos, or a named game's distinctive art.

`npm run art:build` cuts every picture but the logo from the middle of the master, so the portrait cover loses its sides, and the wide hero its top and bottom. Make the master about 3:2, and keep the important subject inside the center 40 percent of both its width and height.

1. Generate and inspect `assets/master-art.png` without text.
2. Restyle the placeholder wordmark in `logoSvg` in `scripts/build-artwork.mjs` to suit the game. The script fits the exact title into the transparent logo.
3. Run `npm run art:build`, and don't edit the images it writes to `assets/`, since every rerun overwrites them.
4. Look at each image, and at the 32×32 icon preview, `release/steam-icon-32.png`. The icon needs a bold face, symbol, or central silhouette to stay readable that small. If the master's center doesn't give it one, save a square `assets/icon-art.png` and rerun `art:build`, which then cuts both icons from it.
