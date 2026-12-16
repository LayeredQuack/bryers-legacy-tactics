# Bryer's Legacy Tactics — Rivers, Ridges, and Valleys

This repository is a behavior-preserving, framework-free refactor of the standalone game. Source is divided into document layers and progressively extracted JavaScript subsystems; `dist/` contains the regular game with its companion configuration and PNG, plus a single-file release with the sprite sheet embedded.

## Source layout

- `src/html/head.html` — document opening, metadata, and HTML before the style block
- `src/css/game.css` — all current game CSS
- `src/html/body.html` — all current body markup between the style and script blocks
- `src/js/00-namespace.js` through `src/js/10-save-load.js` — extracted shared, configuration, item, unit, map, block, combat, economy, and save/load subsystems
- `src/assets/sprite-manifest.js` — named source rectangles and the relative sprite sheet path
- `src/assets/sprites/blt-sprites.png` — Lantern & Lintel battlefield atlas
- `src/js/11-render-board.js` — canvas rendering for the battlefield and combat effects
- `src/js/12-ui-selected-unit.js` through `src/js/16-ui-settings.js` — extracted UI panes
- `src/js/17-input.js` — input listeners, action dispatch, and pane drag/drop
- `src/js/game.js` — bootstrap, retained gameplay actions, and UI orchestration
- `src/html/foot.html` — closing markup after the script block
- `src/data/bltConfigs.json` — active companion configuration
- `archive/` — untouched working baseline copies
- `dist/` — generated deployment artifacts

## Build

### Default: build both versions

Run from the project root:

```bash
./scripts/build.sh
```

If needed, make the script executable first with `chmod +x scripts/build.sh`.

```powershell
./scripts/build.ps1
```

| Version | Files in `dist/` |
| --- | --- |
| Regular | `bryersLegacyTactics.html`, `bltConfigs.json`, and `assets/sprites/blt-sprites.png` |
| Standalone | `bryersLegacyTactics.standalone.html` (sprite sheet embedded; built-in config available) |

### Build only the standalone version

```bash
./scripts/build.sh --standalone
```

```powershell
./scripts/build.ps1 -Standalone
```

`--embed-assets` (Bash) and `-EmbedAssets` (PowerShell) remain aliases for standalone-only mode. All standalone builds embed the sprite sheet. Standalone-only mode does not create, refresh, or remove regular-build files already in `dist/`.

The Bash build uses `base64` and `tr`; PowerShell uses its built-in .NET encoder. Neither requires Node.js nor Python.

### Editing JavaScript

Edit `src/js/` and `src/assets/sprite-manifest.js`, not the generated files in `dist/`. Source uses two spaces per indentation level. Function comments describe responsibilities and state changes; the build preserves those comments in the HTML.

## Phase 1 verification (historical checkpoint)

1. Run the build script.
2. Confirm the generated HTML and config are byte-identical to their baseline counterparts.
3. Open the generated game and smoke-test selection, movement, combat, enemy phase, shop, tavern, trade, and save/load.

Do not split game logic until this baseline build is working in your local environment.

## Phase 2 — Step 2: Namespace and shared-state scaffold

The build now concatenates these JavaScript files in order:

```text
src/js/00-namespace.js
src/js/01-state.js
src/js/game.js
```

`globalThis.BLT` is the project namespace. `BLT.state` is a live compatibility view over the current monolithic game variables. This step deliberately leaves gameplay logic in `game.js`; later steps will move one concern at a time into standalone modules that consume `BLT.state`.

Examples after game initialization:

```js
BLT.state.units
BLT.state.gold
BLT.state.level
BLT.getStateSnapshot()
```

## Phase 2 — Step 3: Utilities and configuration extraction

The build order now includes:

```text
00-namespace.js → 01-state.js → 02-utils.js → 03-config.js → game.js
```

### Extracted modules

- `02-utils.js`: cloning, clamp, random selection, random integer, name cleanup, delay, and HTML escaping.
- `03-config.js`: embedded `DEFAULT_CONFIG`, schema validation, configuration application, external `bltConfigs.json` loading, manual config-file loading, and configuration-file picker access.

All remaining game behavior stays in `game.js`. The application still automatically requests `bltConfigs.json` when served, and still uses the matching embedded configuration when opened directly from disk.

## Phase 2 — Step 4: Item and inventory extraction

The build order now includes:

```text
00-namespace.js → 01-state.js → 02-utils.js → 03-config.js → 04-items.js → game.js
```

`04-items.js` now owns the item subsystem without changing its public behavior:

- `specialItems` catalog access and weapon/equipment/consumable classification
- item stat aggregation and tier selection
- weapon compatibility, effective movement/range/speed, and item effect descriptions
- settlement reward selection and enemy weapon selection
- bag capacity, adding items, equipping weapon/equipment slots, and potion use
- eligible weapon selection and item acquisition helpers

The remaining game file continues to call the same function names. Later modules will replace those direct global references with a cleaner namespaced API.

## Phase 2 — Step 5: Unit logic extraction

The build order now includes:

```text
00-namespace.js → 01-state.js → 02-utils.js → 03-config.js → 04-items.js → 05-units.js → game.js
```

`05-units.js` now owns unit/roster behavior while retaining the original function interfaces:

- unit class lookup, Healer identification, and unit icon lookup
- health, maximum-health, healing power, and healing-range calculations
- player and enemy unit construction
- initial roster construction and instructor selection
- alive-unit and tile-occupancy lookups
- experience awards and player level advancement

Campaign flow, map logic, combat orchestration, UI, and saves remain in `game.js` for later extraction steps.

## Phase 2 — Step 6: Map and terrain extraction

The build order now includes:

```text
00-namespace.js → 01-state.js → 02-utils.js → 03-config.js → 04-items.js → 05-units.js → 06-map-generation.js → game.js
```

`06-map-generation.js` now owns the map subsystem:

- map layout access, validation, fallback, and random generation
- terrain, terrain traversal, water/mountain equipment rules, and movement destinations
- map sites: settlements, castle, shop, tavern, fortresses, and stronghold placement helpers
- block-specific terrain/map features
- distance and reachability calculations
- terrain/castle defense and settlement start-turn healing
- settlement visits and enemy settlement destruction

Block victory rules, enemy spawning, combat, rendering, UI, economy, and saves remain in `game.js` for subsequent steps.

## Phase 2 — Step 7: Blocks and campaign extraction

`07-blocks.js` owns campaign block selection, round/difficulty progression, scenario setup, King and wave spawns, VIP/stronghold rules, victory checks, defeat messages, clear screens, and run-end scoring.

Build order:

```text
00-namespace → 01-state → 02-utils → 03-config → 04-items → 05-units → 06-map-generation → 07-blocks → game
```

## Phase 2 — Step 8: Combat, effects, and enemy AI extraction

`08-combat.js` now owns the combat resolution and enemy-phase subsystem while preserving the original global interfaces used by the standalone game. It includes:

- weapon-triangle outcomes, attack-range checks, and in-range enemy selection
- combat visual-effect queuing, animation, and drawing
- damage rolls, criticals, counters, defeat handling, weapon stealing/pushing, and enemy weapon claims
- player attack resolution plus the complete enemy-phase controller, targeting, movement, healer behavior, and enemy attacks

Build order:

```text
00-namespace → 01-state → 02-utils → 03-config → 04-items → 05-units → 06-map-generation → 07-blocks → 08-combat → game
```

`src/js/game.js` retains rendering, player interaction menus, economy, save/load, and UI orchestration.

## Phase 2 — Step 9: Economy and commerce extraction

`09-economy.js` owns shared gold, purchase and resale pricing, current-tier shop stock, item purchases and sales, and tavern recruitment with its per-block and party-size limits. Both build scripts load it after `08-combat.js` and before `game.js`.

The shop and tavern panels, inventory rules, and save/load procedures stay in their existing locations. Gold still lives in `run.gold`, and the recruitment flag still lives in `blockState.recruited`. The storage key and save format did not change. Keep the Step 8 ZIP separately as this checkpoint’s rollback build.

To smoke-test the build, buy and resell a weapon or potion, then verify the shared gold balance. With the supplied config, confirm that recruitment costs 500 gold, stops after one recruit per block, and cannot exceed 16 living non-VIP player units. Close the commerce panel before saving, then load and confirm that gold and the recruit are restored.

## Phase 2 — Step 10: Campaign save/load extraction

`10-save-load.js` owns browser storage reads/writes, version checks, state serialization, validation, legacy migration, and state restoration. Both build scripts load it after `09-economy.js` and before `game.js`. The save format remains at version 5, the storage key is unchanged, and Settings still calls the same save/load actions. Pane-order preferences are separate and stay in `game.js`.

Save Game already rejected pending moves and open action, trade, and commerce panels. It now also rejects an active heal or teleport target selection started without moving. Cancel targeting or complete the action before saving.

For a browser smoke test, save during the player phase with all action panels closed. Change health, gold, equipped gear, bag items, and map progress, then load and verify that the saved versions are restored. Also try saving during an unfinished action and confirm that the existing save is not overwritten. To reuse an existing save, run the game in the same browser profile and storage context (typically the same site origin; for direct file use, a new file path may not see the old save). Keep the Step 9 ZIP as the rollback point.

## Phase 3 — Step 11: Canvas rendering extraction

`11-render-board.js` draws terrain, structures, highlights, unit and weapon icons, health bars, King labels, and combat effects. Both build scripts load it after `10-save-load.js` and before `game.js`. The renderer reads existing board state and rule queries; it does not change campaign state. Combat still queues, schedules, and expires effects. A unit without an equipped weapon shows a stable fallback icon rather than rolling a new icon on every redraw.

The canvas input handlers, pane UI, gameplay rules, and save/load behavior remain in their existing modules. To smoke-test in a browser, select a unit, move and undo a move, check the attack and healing highlights, and trigger an attack and counter. Confirm that the damage effects fade out and the board remains responsive. Keep the Step 10 ZIP as the rollback point.

## Phase 3 — Step 12: UI pane extraction

| Module | Responsibility |
| --- | --- |
| `12-ui-selected-unit.js` | Unit and terrain inspection, equipped slots, bag tiles, and action-button visibility |
| `13-ui-run-status.js` | Run Status, phase header, turn-control display, and weapon-triangle reference |
| `14-ui-trade.js` | Trade panel, ally and item selectors, and trade feedback |
| `15-ui-shop-tavern.js` | Merchant stock, sale prices, tavern recruitment display, and panel visibility |
| `16-ui-settings.js` | Settings menu, configuration picker, and saved pane-order preferences |

The pane renderers read gameplay state. Gameplay changes still go through the existing actions, including item equip/use, trade, purchases, sales, recruitment, save/load, and config application. Unit inspection no longer consumes a random roll when displaying the fallback for a unit without an equipped weapon. HTML, CSS, and the position of the Selected Unit action controls are unchanged. Input registration and inline handlers stay in place until Step 13.

To smoke-test in a browser, inspect a unit with gear and bag items, verify that its action buttons appear in the sidebar, trade with an adjacent ally, buy and sell at a shop, recruit at a tavern, and use Settings to save, load, and reset pane order. Keep the Step 11 ZIP as the rollback point.

## Phase 3 — Step 13: Consolidate input

`17-input.js` owns canvas click and right-click, keyboard dismissal, control clicks, trade and config changes, and pane drag/drop. Buttons use `data-action` and are routed by a single delegated click listener, including controls generated for the bag, shop, tavern, and campaign banners. Gameplay actions remain in their existing modules. The visual layout and save format are unchanged. Archive copies retain their original markup.

To smoke-test, select a unit, move and undo, try its sidebar actions and bag buttons, then test trade, shop, tavern, and Settings. Check that Escape and outside clicks dismiss Settings, pane arrows and dragging still reorder panes, and the campaign banner buttons advance or restart the run. Keep the Step 12 ZIP as the rollback point.

## Phase 4 — Step 14: Original pixel-art direction

See [Lantern & Lintel: Pixel-Art Direction](docs/pixel-art-direction.html) for the original art style, palette swatches, class and faction silhouettes, terrain patterns, frame sizes, and review checklist. The guide is standalone and opens locally in a browser.

This is a design-only checkpoint. The game, build scripts, and `dist/` output are unchanged. Keep the Step 13 ZIP as the rollback point. Step 15 will add the sprite manifest and placeholder assets.

## Phase 4 — Step 15: Sprite manifest and placeholder assets

The 128 × 96 px RGBA sheet supplies six 32 × 32 unit placeholders (Warrior, Healer, and Archer for both sides), a 32 × 32 Field forest tile, a 32 × 32 castle overlay, and five 16 × 16 board weapon icons. The manifest is included in the game script. Both build scripts copy the PNG to `dist/assets/sprites/blt-sprites.png`; keep that path relative to the HTML. No new build dependency or embedding mode is needed.

The board draws immediately with its existing visuals. When the PNG loads, only mapped visuals switch to nearest-neighbor sprites, while unmatched or out-of-bounds frames keep the existing icons or procedural tiles. If the image fails to load, the legacy board remains playable. Health bars, King labels, selection, effects, and sidebar artwork are unchanged. To check the fallback locally, temporarily rename the PNG and reload, then restore it and reload again. Keep the Step 14 ZIP as the rollback point.

## Phase 4 — Step 16: Lantern & Lintel battlefield art

The 256 × 160 px atlas has 41 original frames: ten class sprites (all five classes on both teams), five weapon badges, twelve terrain tiles (forest, mountain, and water for each of four themes), seven structures including ruins, and seven overlays for projectile, melee, heal, damage, and King visuals. The Knight reads as a mounted unit; Heavy Infantry has a broad tower shield. The blue forked and red pointed faction tabs supplement the existing team colors.

The display still uses the original board size, hitboxes, input, save format, and combat timings. Open ground and sidebar icons keep their existing art. Sprite loading is optional and does not block the game; missing frames or a missing or mismatched atlas retain the prior fallback visuals. If you resize the source sheet when editing it, update `BLT.spriteSheetSize` and the frame coordinates in `src/assets/sprite-manifest.js`, then rebuild.

Open `dist/bryersLegacyTactics.html` with `dist/assets/sprites/blt-sprites.png` in place. For a quick check, select a Knight and a Heavy Infantry unit, inspect the forest and castle, and try melee, a bow attack, and healing. Keep the Step 15 ZIP as the rollback point. Sprite embedding is deferred to Step 17.

## Phase 4 — Step 17: Optional sprite embedding

For development, continue to edit the PNG and manifest in `src/assets/` and run the default build. To generate just the portable release, use standalone-only mode. The standalone build writes the exact source PNG bytes as a Base64 data URL in the generated manifest; the source manifest and PNG stay untouched. The single-file release has the full battlefield art even when opened on its own without the PNG or JSON file.

Configuration behavior is unchanged: an available companion `bltConfigs.json` can still be loaded when served alongside either build. With no companion config, the game uses the existing embedded roster. Use **Settings → Load Config File** to load a customized JSON file manually; sprite embedding does not replace the embedded roster with a separately edited config. Browser saves still use local storage and may not follow the file to a new path or browser.

To smoke-test the release, copy only `dist/bryersLegacyTactics.standalone.html` to an empty folder and open it in a browser. Verify that sprites display and that selection, movement, and save/load still work. Keep the Step 16 project ZIP as the rollback point.

## Map generation update

New maps can roll an edge-to-edge river with a single wooden bridge. The bridge is normal passable terrain, not a settlement, and requires no special equipment. Water elsewhere still requires a water-crossing relic. Generated maps are checked for connectivity across all walkable terrain before play. Contiguous ridges and occasional paired ranges replace scattered mountain tiles. Towns prefer flat valley floors or foothills on some rolls; these settings are visible when inspecting the settlement tile.

Edit `game.mapGeneration` in `src/data/bltConfigs.json` to tune the generation (values from 0 to 1):

- `riverChance`: probability of a river, default `0.26`. Navigation overrides it with `0.48` in `game.blockSystem.blocks`.
- `valleyChance`: probability of attempting a second ridge, default `0.42`.
- `foothillSettlementChance`: probability of preferring available valley or foothill sites for a town placement, default `0.55`.
- `mountainChance`: controls how much the ridge broadens; `0` disables ridges unless a block overrides it. `waterChance` controls small ponds independently of rivers.

The river and bridge are stored in the existing map terrain rows (`B` marks the bridge), so no save format bump is needed. Existing saves keep the terrain on their saved map; new maps use the updated generator. A save still carries its own configuration: an older one may keep its older block objective wording. Existing fixed maps still work. Enemy movement on newly generated maps considers terrain routes so the enemy can head for a bridge even when that is not the direct line toward the target.
