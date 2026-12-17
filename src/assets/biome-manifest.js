/* Four interchangeable 32 px biome sheets. Structures and mountain formations include multi-tile frames. */
const biomeUrls = {};
biomeUrls.field = 'assets/biomes/field.png';
biomeUrls.snow = 'assets/biomes/snow.png';
biomeUrls.plains = 'assets/biomes/plains.png';
biomeUrls.desert = 'assets/biomes/desert.png';
globalThis.BLT.biomeUrls = Object.freeze(biomeUrls);

// Shared pixel rectangles keep all four atlas layouts interchangeable. Coordinates are 32 px tiles.
const biomeFrames = {
  "ground": [[0, 0, 32, 32], [32, 0, 32, 32], [64, 0, 32, 32], [96, 0, 32, 32]],
  "forest": [[128, 0, 32, 32], [160, 0, 32, 32]],
  "mountain": [[192, 0, 32, 32], [224, 0, 32, 32], [0, 32, 32, 32]],
  "mountain-massif": [0, 160, 64, 64],
  "mountain-range": [64, 160, 96, 64],
  "water": [[32, 32, 32, 32], [64, 32, 32, 32], [96, 32, 32, 32]],
  "bridge-ew": [128, 32, 32, 32],
  "bridge-ns": [160, 32, 32, 32],
  "town": [192, 32, 32, 32],
  "shop": [224, 32, 32, 32],
  "tavern": [0, 64, 32, 32],
  "ruin": [32, 64, 32, 32],
  "castle": [0, 96, 64, 64],
  "fortress": [64, 96, 64, 64],
  "stronghold": [128, 96, 64, 64],
};
globalThis.BLT.biomeFrames = Object.freeze(biomeFrames);
globalThis.BLT.biomeSheetSize = Object.freeze({ width: 256, height: 224 });
