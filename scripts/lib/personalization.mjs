const STARTER_CONFIG = {
  title: "Steam Starter",
  slug: "steam-starter",
  appId: "com.jubishop.steamstarter",
  description: "A controller-first local multiplayer arena game",
};

/** SHA-256 of the starter's own assets/master-art.png. */
export const STARTER_ART_HASH = "6c8c22c25fe63484a6956d888cba9a1e532f12c8f852444f90ac91479153ad38";

/** Lists what a finished game still shares with the starter. */
export function starterLeftovers(config, masterArtHash) {
  const leftovers = Object.keys(STARTER_CONFIG)
    .filter((key) => config[key] === STARTER_CONFIG[key])
    .map((key) => `${key} is still the starter's`);
  if (masterArtHash === STARTER_ART_HASH) {
    leftovers.push("assets/master-art.png is still the starter's picture");
  }
  return leftovers;
}
