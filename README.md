# Bryer's Legacy Tactics — Field, Snow, Plains & Desert

This repository is a behavior-preserving, framework-free refactor of the standalone game. Source is divided into document layers and progressively extracted JavaScript subsystems; `dist/` contains the regular game with its companion configuration and PNG atlases, plus a single-file release with all the PNGs embedded.

## Source layout

- `src/html/head.html` — document opening, metadata, and HTML before the style block
- `src/css/game.css` — all current game CSS
- `src/html/body.html` — all current body markup between the style and script blocks
- `src/js/00-namespace.js` through `src/js/10-save-load.js` — extracted shared, configuration, item, unit, map, block, combat, economy, and save/load subsystems
- `src/assets/sprite-manifest.js` — named source rectangles and the relative sprite sheet path
- `src/assets/sprites/blt-sprites.png` — retained unit, weapon, effect, and fallback art
- `src/assets/biome-manifest.js` and `src/assets/biomes/*.png` — four interchangeable 32 × 32 biome sheets
- `src/js/11-render-board.js` — canvas rendering for the battlefield and combat effects
- `src/js/12-ui-selected-unit.js` through `src/js/16-ui-settings.js` — extracted UI panes
- `src/js/17-input.js` — input listeners, action dispatch, and keyboard shortcuts
- `src/js/18-ui-minimap.js` — live, read-only sidebar overview of terrain, sites, and units
- `src/js/19-developer-tools.js` — Developer Tools and reusable segmented controls
- `src/js/20-ui-block-screens.js` — pre-battle briefing, victory reward choices, and reward claim flow
- `src/js/21-ui-character-dialog.js` — reusable two-column Character Dialog Box
- `src/js/22-rans-reinforcements.js` — one-time King reinforcements and the arrival sequence
- `src/js/game.js` — bootstrap, retained gameplay actions, and UI orchestration
- `src/html/foot.html` — closing markup after the script block
- `src/data/bltConfigs.json` — active companion configuration
- `archive/` — untouched working baseline copies
- `dist/` — generated deployment artifacts

## Active relics

- **Mirrorstep Ring:** Appears at the first Structure victory if someone can take it; also available in normal unlocked loot. Equip it from the bag. Choose **Mirrorstep**, then click a highlighted ally within two orthogonal steps (Manhattan distance). Both terrain checks must pass. The caster spends their action; the ally keeps their existing movement and action state. Esc cancels without spending a charge. The charge resets each block and follows the Ring when it is traded.

- **Clock of Illusion:** Featured in Sorcery's victory draft when an eligible continuing party member has room and the party does not own a Clock. Equip it and choose **Create Illusion**. The wearer blinks to an open orthogonal neighbor (east, west, south, then north); no legal landing means no use spent. The illusion starts with matching current HP and its first player-controlled action is next Player Phase. It can attack and counter (half final damage, round down, minimum 1), heal normally, visit sites, and trade genuine loot. Enemies target it normally. Copied items cannot be traded or sold. Genuine loot still in the illusion's bag transfers at victory subject to space and duplicate rules; equipped or excess items are lost. If the illusion is defeated, untraded loot is lost. EXP goes directly to the original. Illusions never count as continuing recruits or reward recipients, and the Clock cannot copy the VIP. Each physical Clock recharges next block.

Auto Play uses standard actions but does not activate either relic. Existing checkpoints keep the item catalog they were saved with; start a fresh run to get both relics. Version 6 checkpoints retain the illusion, its item provenance and spent charges.

## Build

`version.txt` in the project root is the version source. Update it and rebuild to change the **Version** line at the bottom of the Settings gear menu. Both HTML builds embed that value directly, so the standalone file shows it offline without fetching `version.txt`. For each changed release, increment the final (patch) number (for example, `0.0.1` to `0.0.2`). Name the release archive `bryers-legacy-tactics-<version>.zip` using the same version.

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
| Regular | `bryersLegacyTactics.html`, `bltConfigs.json`, and the two asset folders `assets/sprites/` and `assets/biomes/` |
| Standalone | `bryersLegacyTactics.standalone.html` (all five PNGs embedded; built-in config available) |

### Build only the standalone version

```bash
./scripts/build.sh --standalone
```

```powershell
./scripts/build.ps1 -Standalone
```

`--embed-assets` (Bash) and `-EmbedAssets` (PowerShell) remain aliases for standalone-only mode. All standalone builds embed the base sprite sheet and the four biome atlases. Standalone-only mode does not create, refresh, or remove regular-build files already in `dist/`.

The Bash build uses `base64`, `tr`, and `sed`; PowerShell uses its built-in .NET encoder. Neither requires Node.js nor Python.

### Editing JavaScript

Edit `src/js/` and `src/assets/sprite-manifest.js`, not the generated files in `dist/`. Source uses two spaces per indentation level. Function comments describe responsibilities and state changes; the build preserves those comments in the HTML.

### Editing unit names

In `src/data/bltConfigs.json`, edit the `roster.recruitNames` and `roster.nonKingEnemyNames` arrays. The first supplies medieval English and Anglo-Saxon given names for tavern recruits. The second supplies medieval French and Italian given names for all regular enemies, including healers and Strategy reinforcements. The starting party still uses `roster.preferredPlayerNames`, and Kings still use `roster.instructors`.

New units draw unused names on their side; when a custom pool runs out, they receive numbered fallback names. Missing or empty pools use the built-in medieval lists. Units already saved keep their existing names. To change the defaults in the standalone build, update the same two arrays in `src/js/03-config.js` before rebuilding.

## 30 × 24 battlefield and Mini Map

New blocks use a **30 × 24** board. The page fills the browser width, with **Selected Unit** and **Controls** fixed in the right-hand layout. In **Detail**, scroll the battlefield if needed; **Next Unit** centers the view on the selected unit. Use **Overview** to fit the entire board. On narrow screens, scroll the workspace horizontally to reach the right sidebar.

### Battlefield window size

Open **Settings → Battlefield Size**. Drag the height slider to see the view resize immediately; use **Width (px)** or **Height (px)** for exact values. An empty field means Auto, and **Reset Battlefield Size** restores both automatic dimensions. Width cannot exceed the space before the right sidebar. Height may extend below the browser window, so a taller view can require page scrolling. These controls affect only the visible window, not tile size rules or the 30 × 24 grid. The preference is stored locally when browser storage is available and is not written to campaign saves.

### Opening enemy groups

New battles start with at least **eight enemies**, counting Kings. In King battles, the primary King deploys on the far edge's side at the vertical midpoint, with one guard just above and one just below. A pod of **two or three** units starts at Eastwatch Fortress, exactly **five squares north of the royal pod's center** on generated maps. The remaining opening troops start as a forward patrol closer to the middle, with reserves when the scenario or difficulty supplies more troops. The generator clears space for the groups; custom maps can use nearby passable tiles if a position is unavailable.

Strategy retains its wave objective: eight units deploy across the two fortresses and the forward patrol in its opening wave, with no King. Gauntlet still has three Kings, and the Tactics roster stays at ten enemies including the King. These changes apply to new battles, not to deployment already recorded in an in-progress save.

### Equipped weapon badges

The bottom-left corner of each armed unit’s tile shows its currently equipped weapon beside a shortened HP bar: healing staff, axe, sword, bow, or lance. This applies to allies, enemies, and Kings, and the badge updates when equipment changes. The battlefield badge sits flush with the bottom-left tile edges, without a padded border. Only its background is 50% transparent; the weapon pixels stay opaque. An unarmed unit has no weapon badge and keeps a full-width HP bar. Open the **Battlefield** panel for the icon key and the weapon triangle; inventory, shops, and the combat log reuse the same sprite atlas.

The [weapon icon preview](docs/weapon-icons-preview.png) shows the new 32 × 32 sprites and their separate 10 px battlefield glyphs. The sword has a light silver blade and crossguard, the lance has a slim wooden shaft and a dark-silver point angled down-right, and the reference-inspired axe has a double-bladed blue-and-silver head at the top and a wrapped wooden grip pointing down. `scripts/build_weapon_icons.py` defines both sizes and is also used by the full art build.

### Information rail and controls

[Preview the new panel layout with Mini Map open](docs/panels-preview.html).

The four icon buttons at the left of the board open **Mini Map**, **Orders** (including the combat log), **Run Status**, or **Battlefield** reference to their right. One panel is open at a time. Click the active icon again, click the **×** in the corner, or press **Escape** to close it. The panels do not block play. Selected Unit and Controls stay in that order on the right; the old drag handles and reset-order command are no longer used.

Controls has both clickable buttons and shortcuts: **N** (Next Unit), **U** (Unselect), **D** (Detail), **O** (Overview), and **Shift+E** (End Player Phase). Click a blue unit, then a highlighted destination to move; right-click a ready blue unit to act without moving. Choose unit actions in Selected Unit.

The Mini Map is a live reference: white-rimmed blue and red squares are living units; green, purple, and blue roof-colored squares mark settlements, taverns, and shops. Castles and forts use a biome-specific color drawn from their art. Trees are dark green, mountains gray, and water light blue on white. Bridges and ruins have their own markers. A site remains visible around the corners of a unit occupying it.

Older **15 × 11** and **43 × 36** saves keep their stored current battlefield, including in the Mini Map. On the next block, they switch to 30 × 24. The save schema is unchanged; earlier releases do not understand the new dimensions.

[Open the Mini Map preview](docs/minimap-preview.html). The [earlier 43 × 36 art comparison](docs/biome-tiles-preview.html) illustrates unchanged sprites. The four PNG sheets in `src/assets/biomes/` use a **32 × 32 px** grid and the shared rectangles in `src/assets/biome-manifest.js`. A sheet is **256 × 224 px** (8 columns × 7 rows of 32 px tiles). Mountain art includes 64 × 64 and 96 × 64 frames. The battlefield draws each tile at **32 × 32** canvas pixels (1:1 with the art) and displays Detail mode at a pixel-perfect **2×** CSS scale. The renderer matches these **2 × 2** and **3 × 2** formations to contiguous mountain terrain, retaining smaller pieces for edge or legacy cells. Every covered cell still follows the same climbing and attack rules.

Settlements have **green roofs and no sign**, taverns have **purple roofs and a tankard sign**, and shops have **blue roofs and an anvil sign**. The earlier art comparison includes close-ups.

**Visit Settlement** is available only on a visitable, unclaimed site. Shops and taverns use their own actions; fortresses, strongholds, and ruins do not offer loot visits. If the visiting unit has a full bag or already carries the reward in its bag, the game explains the failed pickup without spending the action or claiming the site. The same reward remains available for an eligible unit later in the block.

The castle reserves a **3 × 3 open plaza** centered on its gameplay tile as part of new map generation. All eight neighbors, including diagonals, stay free of other sites, forest, mountains, bridges, and water. Fortresses and strongholds also reserve clearance. A large building still uses only its marked anchor for gameplay; an unmodified legacy checkpoint with crowded neighbors renders it smaller rather than covering that terrain. Unit map sprites are 32 × 32 (2× the 16 px map chips) with idle, attack, and grey wait frames.

### Source and adaptation notes

The clean sand tile is the most common Desert ground frame, with sparse, low-contrast sand ripples for variety. Green scrub remains on its own terrain overlay rather than in the sand edges. Run `python scripts/refresh_biome_ground_water.py` (Pillow required) to reproduce the revised Snow water, Plains water, and Desert sand frames.

- **Field:** selected ground and water from `fieldTilesets.png`; fortification cutouts from the lower-right region (source tile columns 19–30, rows 26–28). The Field ruin uses material sampled from `field_night.png` (column 23, row 29); there is no separate night biome in this build.
- **Snow:** ground and masonry samples from `Custom Snow Castle - 91009293.png`. The river uses directionless Field-style ripples in an icy-blue palette. The larger snowy gatehouses are composed using the sample masonry, not pasted as opaque squares on the board. Existing `ice` theme IDs display Snow art.
- **Plains:** ground from `plainsTileset.png` and blue water without purple undertones; fortification silhouettes are adapted from the Field cutouts with a Plains palette. New default campaigns use Plains for Sorcery and the Gauntlet. Older saves retain their own campaign configurations and can still use legacy Swamp art.
- **Desert:** full-sand ground tiles, water adapted from `desertTilesets.png`, and fortification cutouts from the lower portion (columns 18–23, rows 29–30). Mountains, woodland/scrub, bridge decks, and the small buildings in the four sheets are composed/recolored using selected materials instead of assuming loose parts in the flattened references are ready-to-use sprites.

All coordinates above are zero-based on the supplied 16 px reference grid, then doubled for the 32 px atlases. Only the project atlases are included; source rights and attribution requirements for the supplied images were not verified. Verify them before public distribution.

Map units use the 16 px chips from each class sheet, scaled 2× to 32 px. Ready units play a three-frame idle; combat plays the attack frames; a unit freezes on a grey wait pose only after it spends its action (moved units that can still act stay colored). Kings use uniquely colored royal-purple class sprites instead of a floating crown. HP bars on the board have a 1 px white outline so they stay readable on grass.

## Block Start and Victory screens

Each new block starts with a briefing for the actual deployed units. The **Win condition** appears above two rosters: your units with names, levels, and sprites on the left, and the opponents with sprites, levels, and equipped weapons on the right. Select **Begin Battle** to unlock the player phase. Loading an in-progress save returns directly to that battle rather than showing a new briefing.

The Victory Screen lists **Fallen This Block** with portraits, names, classes, and levels. Losses from earlier blocks and shattered Clock of Illusion copies do not appear.

After victory, you get three distinct, randomly dealt item cards from `specialItems` (or fewer if a custom catalog has fewer distinct non-starting items). Starting gear is excluded; items at or below the cleared block’s tier are used when at least three are available. Select **one** card, then choose a continuing party member and **Claim & Continue**. The item goes to their bag, not their equipped slot. Full bags and bags already holding that item are unavailable for the selected card. A rescued VIP becomes a continuing party member and may take a reward. If no offered item can be accepted by anyone, you can continue without a reward. Auto Play handles both screens automatically and still stops on defeat. On the Victory Screen, it randomly picks a card that at least one continuing party member can accept, then randomly picks an eligible recipient for that card. If none can accept any offered card, it advances without a reward.

## Way of the Shield: Bryers and VIP recruitment

The active escort VIP wears green on the battlefield and in the briefing, with a gold shield on their tile and a green Mini Map marker. Once recruited, they return to Azure blue. A VIP who survives a victory joins your party and can take the victory reward. The recruit keeps their gear, bag, level, and experience, and is no longer subject to the active escort's 25% maximum HP penalty. Rescue recruits are kept even if the party has reached the tavern hiring cap.

The first protected member of the lineage is **Bryers**. On later visits, if a Bryers is still in your party, the new escort starts at his class and level with a different name drawn from the recruit list and their own starter gear. If no Bryers survives, the next protected member of the lineage is named **BRYERS II**, **BRYERS III**, and so on. Only losing the current escort target ends the run; a previously rescued Bryers does not remain the VIP. The lineage is retained by campaign saves. An older save from an unfinished escort can still recruit its VIP on victory; past escorts discarded by earlier versions cannot be recovered.

## Grapnel, bonus actions, and defense

- **Grapnel Bracer:** Once per block, **Grapnel Pull** spends an action to pull an enemy one tile closer. Target an enemy 2–3 tiles away in the same row or column. The landing tile must be empty and legal for the enemy. No damage or counterattack is triggered.
- **King’s Crown:** After the normal action, select the wearer again for one bonus action per Player Phase. Repeat an action (for example Attack, Heal, Trade, Visit, or use an item) **or** move again up to the normal movement limit. An extra move spends the bonus immediately. Each unit and physical Crown are limited to one bonus use per phase; charge state survives saving and trading. Illusions do not get bonus actions.
- **Bulwark Vambraces:** Reduce incoming damage by 2, to a minimum of 1. A wearer who can retaliate makes up to two counterattacks per exchange against the same attacker. The second is skipped if the first defeats that attacker.

All three enter the standard tiered equipment pool and are available on existing campaigns. If the party does not already have the item and can accept a reward, the Grapnel Bracer is featured after a Navigation victory, the King’s Crown after a Gauntlet victory, and Bulwark Vambraces after a Way of the Shield victory.

## Bracelet of Chain Lightning

This tier-2 relic lets an equipped healer choose **Chain Lightning** instead of healing for their action. Target one enemy within three tiles. Lightning can then jump up to twice to distinct enemies, each within two tiles of the previous target. The spell favors a full chain when possible. Its three hits deal 6, 4, and 2 base damage, each gaining 1 per three levels after level 1. Terrain and defense still apply; no weapon-triangle bonus, critical roll, or counterattack. The bracelet enters the regular equipment pool, including in existing campaigns.

Already-owned featured rewards are excluded from victory drafts while a living party member holds one, whether equipped or in a bag. Their slot is filled by a random reward from the ordinary pool. The Ring of Bloodlust still never drops a second time in the same campaign.

## Ring of Bloodlust

An untiered, one-of-a-kind **Way of the Blade** victory reward. It starts at **+2/+2** damage and gains **+1/+1**, without a gameplay cap, each time its wearer defeats an enemy while it is equipped. Finishing blows from counters count. Growth stays on the ring across trades and saves. The ring cannot be copied or carried by illusions, and it never appears again in the same run once claimed, even if it is sold or lost with its wearer.

## RANS reinforcements

If an opening King is still alive after the **fifth Enemy Phase**, a surviving King calls for reinforcements once per block. The wave requests **one three-unit pod per current round** (Round 3 requests three pods). Pods use open ground connected to the east edge, preferring the far-right columns. If there is space for fewer complete pods, the log reports the actual count; with no open entry, a still-living King can try again after a later Enemy Phase. A block without a King keeps its normal rules. Multiple Kings still share one call. New minions arrive before the next Player Phase and do not attack on the phase in which they enter. A save made after deployment keeps the one-time flag and the deployed units.

The reusable **Character Dialog Box** divides the panel evenly between the speaker's enlarged sprite on the left and their line on the right. `showCharacterDialog(unit, text, { label, autoAdvanceMs })` resolves on Continue, Escape, or an optional timeout. The RANS scene then shows a cropped view of the actual eastern battlefield as each unit marches in from offscreen. **Skip March** skips the animation, not the reinforcements; the scene closes automatically and respects reduced-motion settings. Auto Play also advances the dialogue automatically.

## Critical hits and heals

Both teams have a **5%** base chance to land a critical attack, counterattack, or healer action. A critical hit adds the attacker’s maximum damage (including gear and level bonuses) to the normal roll. The weapon triangle and terrain defense still modify the total once. A critical heal doubles the healer’s normal healing, capped at the ally’s missing HP. Potions, settlement recovery, and between-block recovery do not crit. The Selected Unit panel shows the current crit chance, and the combat log marks criticals.

**The Clover Pendant** adds **30 percentage points** while equipped (35% total with no other bonuses). **Fortuneweaver’s Brooch** is a later-tier relic that adds **45 points** (50% total with no other bonuses). Both enter the standard settlement and victory reward pools in the updated catalog. Carrying a relic without equipping it grants no bonus. Custom items can use `stats.criticalChance` (for example, `0.30` for +30 points); equipped bonuses stack up to a 100% total chance. Critical damage follows the shared rule instead of the legacy `stats.criticalDamageBonus` field. Existing saves retain their own item catalogs; start a new run with the updated configuration to use the new default loot pool.

## Experience (EXP)

- Attacks and counterattacks grant **1 EXP per HP actually removed**. Overkill damage gives no extra EXP. A defender who survives without counterattacking earns **1 EXP** for defending.
- An opposing unit's defeat adds **its level + its current EXP** to the final hit's damage EXP. This replaces the previous enemy and King level multipliers. Crimson units earn and bank EXP in combat but keep their scenario-assigned levels; inspect one to see how much EXP it has banked.
- An active heal that restores HP earns the healer **9 EXP**. Critical heals still give 9; potions and passive recovery do not count. All EXP earned by a Clock of Illusion double goes to its original.
- Existing saves use the new rules. Older enemies without a saved EXP value start at 0. Custom configs can tune `game.experiencePerDamage`, `game.experienceForDefending`, and `game.experiencePerHeal`.

## Developer Tools

Open **Settings → Developer Tools**. Select a block slot (1–8) and enter a positive whole round number (default: 1), then choose **Start Test Block** and confirm. Round 2, slot 1 is campaign Block 9 with the standard eight-block list. A custom sequence uses its actual length, and slots not present in that sequence are disabled. Test starts replace the active run with a fresh standard roster; they don't award skipped blocks or auto-save.

**AUTO PLAY** defaults to **OFF**. **ON** lets the test driver move, attack, heal, take the Blade stronghold, and end blue phases using existing game rules. It works on the current battle or a newly selected block, pauses while Settings or Developer Tools is open, automatically claims one victory reward when possible and begins the next battle, and stops at Game Over without restarting. There is no automatic turn limit. When all enemies are more than six grid steps from both the unit and its destination, it prioritizes reachable, unvisited settlements with an item the unit can carry. If no suitable loot is reachable, it can visit a nearby tavern and spend party gold to recruit under the standard cost, party limit, placement, and once-per-block rules. It equips stronger compatible weapons and relics and may switch weapons for a better matchup. It prioritizes advantage over neutral and disadvantage, approaching a better target when it can make progress; it can still take a disadvantaged attack when it has no better route. A unit can spend its action trading gear it cannot use to an adjacent ally who can equip it as an upgrade (including after moving next to them). When advancing without an attack, it favors reachable forests, intact settlements, and other tiles with a defense bonus, while still making progress toward its target. If it has no useful approach, it improves its cover or holds position. It does not buy shop stock or sell items. An enemy phase already underway finishes normally. The Game Over table sorts fallen units by the displayed EXP, highest first, and lists each loss as `Block # - Round #` using block position within the round.

Set `game.enableDeveloperTools` to `false` in `src/data/bltConfigs.json` and rebuild, or set it in the companion `dist/bltConfigs.json` and reload the served game. When opening from disk, you can load a JSON config with the setting via the gear menu. For an offline standalone build using only its embedded defaults, make the same edit in `src/js/03-config.js` and run `bash scripts/build.sh --embed-assets` (PowerShell: `./scripts/build.ps1 -EmbedAssets`). The supplied configs set it to `true`. A custom config without the key leaves the tools disabled. Loading a save preserves the currently active Developer Tools setting and stops Auto Play.

The shared `BLT.ui.mountSegmentedControl(container, { label, choices, value, onChange, describedBy })` builds a keyboard-accessible row of mutually exclusive buttons. Each choice supplies `{ value, label }` and can be disabled through `setChoiceDisabled(value, disabled)`; `setValue(value)` synchronizes the selected border without triggering the callback. AUTO PLAY and the block picker use the same control. CSS variables `--segment-columns`, `--segment-accent`, and `--segment-selected-bg` can be overridden per container.

## Campaign save files

- **Settings → Save As…** saves a JSON checkpoint to a location you choose when the browser offers a native save dialog. You can pick the folder containing the game if your browser and operating system permit it. Save As opens the picker each time; the game does not keep permission to update a file in the background.
- If the native picker is unavailable, **Save As…** requests an ordinary download. If the picker is blocked or the file cannot be written, try **Download Save Copy**. The browser controls the download folder and any prompts. Canceling the picker does not start a download.
- **Settings → Load Save File…** opens a local JSON checkpoint. A valid save restores its own game configuration, roster, battlefield, and progress. Loading a valid file asks before replacing an active campaign; an invalid file does not replace it. Save files stay on the device and are not uploaded.
- **Settings → Load Browser Save (Legacy)** reads your old checkpoint without overwriting or removing it. Use the same browser profile and game address or local HTML path where you originally saved, then use **Save As…** to move the checkpoint to a file. Loading a file works independently of browser storage.

Save during the Player Phase, after finishing or canceling a pending unit action. The save-file limit is 5 MiB. Both builds use the same versioned save format and remain usable offline.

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

## Phase 2 — Step 10: Campaign save/load extraction (historical checkpoint)

At this checkpoint, `10-save-load.js` owned browser storage reads/writes, version checks, state serialization, validation, legacy migration, and state restoration. Both build scripts load it after `09-economy.js` and before `game.js`. The save format remains at version 5, the storage key is unchanged, and Settings still calls the same save/load actions. Pane-order preferences are separate and stay in `game.js`.

Save Game already rejected pending moves and open action, trade, and commerce panels. It now also rejects an active heal or teleport target selection started without moving. Cancel targeting or complete the action before saving.

For a browser smoke test, save during the player phase with all action panels closed. Change health, gold, equipped gear, bag items, and map progress, then load and verify that the saved versions are restored. Also try saving during an unfinished action and confirm that the existing save is not overwritten. To reuse an existing save, run the game in the same browser profile and storage context (typically the same site origin; for direct file use, a new file path may not see the old save). Keep the Step 9 ZIP as the rollback point.

## Phase 3 — Step 11: Canvas rendering extraction

`11-render-board.js` draws terrain, structures, highlights, unit and weapon icons, health bars, King labels, and combat effects. Both build scripts load it after `10-save-load.js` and before `game.js`. The renderer reads existing board state and rule queries; it does not change campaign state. Combat still queues, schedules, and expires effects. A unit without an equipped weapon shows a stable fallback icon rather than rolling a new icon on every redraw.

The canvas input handlers, pane UI, gameplay rules, and save/load behavior remain in their existing modules. To smoke-test in a browser, select a unit, move and undo a move, check the attack and healing highlights, and trigger an attack and counter. Confirm that the damage effects fade out and the board remains responsive. Keep the Step 10 ZIP as the rollback point.

## Phase 3 — Step 12: UI pane extraction (historical)

| Module | Responsibility |
| --- | --- |
| `12-ui-selected-unit.js` | Unit and terrain inspection, equipped slots, bag tiles, and action-button visibility |
| `13-ui-run-status.js` | Run Status, phase header, turn-control display, and weapon-triangle reference |
| `14-ui-trade.js` | Trade panel, ally and item selectors, and trade feedback |
| `15-ui-shop-tavern.js` | Merchant stock, sale prices, tavern recruitment display, and panel visibility |
| `16-ui-settings.js` | Settings menu, configuration picker, and saved pane-order preferences |

The pane renderers read gameplay state. Gameplay changes still go through the existing actions, including item equip/use, trade, purchases, sales, recruitment, save/load, and config application. Unit inspection no longer consumes a random roll when displaying the fallback for a unit without an equipped weapon. HTML, CSS, and the position of the Selected Unit action controls are unchanged. Input registration and inline handlers stay in place until Step 13.

To smoke-test in a browser, inspect a unit with gear and bag items, verify that its action buttons appear in the sidebar, trade with an adjacent ally, buy and sell at a shop, recruit at a tavern, and use Settings to save, load, and reset pane order. Keep the Step 11 ZIP as the rollback point.

## Phase 3 — Step 13: Consolidate input (historical)

`17-input.js` consolidated canvas and keyboard input, control clicks, and trade and config changes. Buttons use `data-action` and are routed by a single delegated click listener, including controls generated for the bag, shop, tavern, and campaign banners. Gameplay actions remain in their existing modules. The visual layout and save format are unchanged. Archive copies retain their original markup.

To smoke-test, select a unit, move and undo, try its sidebar actions and bag buttons, then test trade, shop, tavern, and Settings. Check that Escape and outside clicks dismiss Settings and that the campaign banner buttons advance or restart the run. Keep the Step 12 ZIP as the rollback point.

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

Configuration behavior is unchanged: an available companion `bltConfigs.json` can still be loaded when served alongside either build. With no companion config, the game uses the existing embedded roster. Use **Settings → Load Config File** to load a customized JSON file manually; sprite embedding does not replace the embedded roster with a separately edited config. Legacy browser saves may not follow the HTML to a new path or browser; JSON save files are portable.

To smoke-test the release, copy only `dist/bryersLegacyTactics.standalone.html` to an empty folder and open it in a browser. Verify that sprites display and that selection, movement, and save/load still work. Keep the Step 16 project ZIP as the rollback point.

## Map generation update

New maps can roll an edge-to-edge river with **2–4 wooden bridges**. The crossings are spread along the river, with a straight section at each bridge. Bridges are normal passable terrain, not settlements, and require no special equipment. Water elsewhere still requires a water-crossing relic. Generated maps are checked for connectivity across all walkable terrain before play. Contiguous ridges and occasional paired ranges replace scattered mountain tiles. Towns prefer flat valley floors or foothills on some rolls; these settings are visible when inspecting the settlement tile.

Edit `game.mapGeneration` in `src/data/bltConfigs.json` to tune the generation (values from 0 to 1):

- `riverChance`: probability of a river, default `0.26`. Navigation overrides it with `0.48` in `game.blockSystem.blocks`.
- `valleyChance`: probability of attempting a second ridge, default `0.42`.
- `foothillSettlementChance`: probability of preferring available valley or foothill sites for a town placement, default `0.55`.
- `mountainChance`: controls how much the ridge broadens; `0` disables ridges unless a block overrides it. `waterChance` controls small ponds independently of rivers.

Rivers and bridges are stored in the existing map terrain rows (`B` marks each bridge), so no save format bump is needed. Existing saves keep the terrain on their saved map; new maps use the updated generator. A save still carries its own configuration: an older one may keep its older block objective wording. Existing fixed maps still work. Enemy movement on newly generated maps considers terrain routes so the enemy can head for a bridge even when that is not the direct line toward the target.
