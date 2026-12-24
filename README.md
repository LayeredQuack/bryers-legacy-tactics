# Bryer's Legacy: Duck Duck Boom

A turn-based tactics roguelike that runs from one HTML file. No framework, server, or install is needed to play it, and building it needs only Bash or PowerShell.

## Build and play

```bash
./scripts/build.sh               # both versions
./scripts/build.sh --standalone  # only the single file
```

On Windows, use `./scripts/build.ps1` or `./scripts/build.ps1 -Standalone`.

| Output | Use it for |
| --- | --- |
| `dist/bryersLegacyTactics.standalone.html` | Sharing. One file with the images and configuration inside. |
| `dist/bryersLegacyTactics.html`, `bltConfigs.json`, `assets/` | Configuring. Edit the JSON or swap images without rebuilding. |

Browsers block a page opened from disk from reading a neighboring JSON file. When you open the folder version with a double click, it uses its built-in configuration. Serve the folder over HTTP to use `bltConfigs.json`, or choose **Settings → Load Config File…**.

Each build overwrites `dist/`, so keep your own configuration somewhere else. The version shown in the game comes from `version.txt`.

## How a run works

A round is eight blocks. Clear the eighth and the next round starts with more enemies, better gear, and elites. The run ends when your company falls, or when the VIP does in Way of the Shield.

| Block | Goal | Twist | Bonus goal |
| --- | --- | --- | --- |
| Structure | Defeat the King | Towns and castles you visit raise banners: +1 damage each, up to +3 | Raise 3 banners |
| Navigation | Defeat the King | Each unlit beacon costs your party 1 Move | Light both beacons |
| Sorcery | Defeat the King | Runes show where lightning strikes after the enemy phase | Storm strikes 3 enemies |
| Tactics | Defeat the King | Captains strengthen nearby enemies and halve damage to the King | Win within 7 turns |
| Strategy | Survive three waves | A supply crate lands after each wave | Collect 2 crates |
| Way of the Shield | Protect the VIP, rout the enemy | A healthy ally next to the VIP takes hits for them | Keep the VIP above half HP |
| Way of the Blade | Take the stronghold, defeat the King, rout the enemy | Every defeat gives the victor +1 damage, up to +5 | Capture it by turn 8 |
| The Gauntlet | Defeat three Kings | Each fallen King enrages the rest. The rules of an earlier block also apply | Lose no one |

If a King stands too long, the RANS minions arrive from the east.

Before a block, you can accept an **omen**: a danger with a better reward. After a block come the battle report, a **Fate Card**, and an item for one of your units. You can reroll cards for gold, or skip the card and take gold. Three cards from one family complete its set bonus. Cursed cards pair a large advantage with a large cost.

### Horses

Everyone in your company starts on foot, Knights included. A tavern stable sells up to two horses per block, and any class can ride.

- A horse has its own slot, apart from the weapon, relic, and bag.
- It stays with its rider for the whole run and dies with them.
- Trade it to an adjacent ally at any time. If both units ride, they swap.
- Better breeds appear as the run goes on. Enemy Knights are always mounted.

### Taverns and shops

- **Tavern:** choose one of three recruits, buy a horse, buy a round for the company (20% HP and +2 damage in the next fight), or play dice.
- **Shop:** one item a day is 40% off. Pay to replace the rare finds, or have the smith improve the weapon in hand, up to +3.

### Names

Click the pencil beside a unit's name to rename it, in battle or in the briefing. The portrait does not change.

### Combat

- Sword beats axe, axe beats lance, lance beats sword.
- A unit that leads by 5 Speed strikes twice.
- Every class has a trait. The Help panel lists them.
- The forecast shows damage, critical chance, and the counterattack before you commit.

### Controls

Click a unit, then a blue tile to move or an enemy to attack.

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| Arrows | Move the cursor | T | Danger zone |
| Enter | Select or confirm | M | Map |
| Esc | Back, or undo a move | O | Whole map |
| N | Next unit | + and − | Zoom |
| Shift+E | End turn | | |

Settings has battle scene length (Full, Quick, Map only), walking speed, the grid, and the End Turn confirmation.

### Saves

**Save As…** writes the run to a file during your phase, and **Load Save File…** opens it. A save includes its own configuration. Saves from version 6 load and receive the current rules. Knights in saves from before 1.1.0 keep a Courser.

## Source layout

`src/build-order.txt` lists the scripts in load order. They share one global scope, so there is no import step. To add a script, add its path there.

| Files in `src/js` | Contents |
| --- | --- |
| `00`–`03`, `game.js` | Shared state, helpers, configuration, selection and turn flow |
| `04`–`06` | Items, units, map generation and movement |
| `07`, `24` | Block flow, then each block's twist and bonus goal |
| `08`, `22` | Combat and enemy AI, RANS reinforcements |
| `09`, `10` | Shops and taverns, saves |
| `11`, `26`, `27` | Board drawing, unit movement, sprites |
| `12`–`18`, `20`, `21` | Panels, input, briefing and victory screens, dialogue |
| `23` | Fate Cards, sets, and omens |
| `25` | Battle scene |
| `19`, `28`, `29` | Developer Tools, the Playtest Lab, and the Auto Play tactician |

## Tuning the game

Everything here is in `src/data/bltConfigs.json`. Rebuild after a change.

| Key | Controls |
| --- | --- |
| `game.enemyDifficulty` | Enemy count, HP, and damage per round. `troopHpScale` affects everyone except Kings. |
| `game.betweenBlockHeal` | Share of HP survivors recover between blocks |
| `game.experienceToLevel`, `experiencePer…` | Leveling speed |
| `game.combat` | Follow-up Speed, base critical chance, class traits |
| `game.eliteEnemies` | When elites start, how common they are, and their affixes |
| `game.reinforcements` | RANS turn, pod size, and lines. A block can set its own `reinforcementTurn`. |
| `game.blockSystem.blocks` | Block order, terrain, text, and bonus gold |
| `game.economy` | Starting gold, party size, and the prices and limits of every shop and tavern service |
| `units`, `roster`, `specialItems` | Class stats, names, items. A horse is an item with `itemType` `horse` and a `coat`: `bay`, `cream`, `slate`, `dapple`, or `nightmare`. |
| `fateCards`, `omens` | See below |

Rule and bonus text in `blocks` is display text. The thresholds behind it are constants at the top of `24-block-rules.js`.

`blockSystem.blockCount`, `weaponTierProgression.schedule`, `terrainTraversalSystem`, `settlementLootProgression.guaranteedItem`, `map.themeSequence`, and an item's `unlockTier` are notes only. The game does not read them.

### Fate Cards

```json
{ "id": "war-paint", "family": "vanguard", "name": "War Paint", "rarity": "common", "max": 2,
  "text": "Warriors gain +4 HP and +10% critical chance.",
  "effects": [{ "who": "warrior", "hp": 4, "crit": 0.1 }] }
```

- `who` is a class, `all`, `mounted` for anyone on a horse, or `run` for effects on the whole run.
- `rarity` is `common`, `rare`, `epic`, or `cursed`. `max` is how many copies a run can hold.
- `onPick` gives `gold` or `levels` once.
- Stats: `hp`, `hpPercent`, `damage`, `damagePercent`, `damageTaken`, `defense`, `crit`, `critDamage`, `speed`, `move`, `range`, `exp`
- Combat: `initiateStrikes`, `chargeCap`, `phalanx`, `thorns`, `execute`, `lifesteal`, `killHeal`, `regen`, `canto`, `battleTrance`, `unbreakable`, `bloodmoon`
- Healing: `heal`, `healRange`, `inspire`, `fullHeal`, `healCost`, `splashHeal`, `healersBlocked`, `healingBlocked`
- Run: `goldPerBlock`, `goldPerKill`, `shopDiscount`, `recruitDiscount`, `enemyHp`, `noExp`, `cardOptions`, `freeRerolls`

### Omens

- Dangers: `enemies`, `party`, and `everyone` take card stats. Others are `extraEnemies`, `kingHp`, `reinforcementTurn`, and `noSettlementHealing`.
- `rewards` takes `gold`, `cardPicks`, `itemPicks`, `itemOptions`, or `rarity`.
- `requiresKing` keeps an omen out of blocks without a King.

## Playtesting

**Settings → Developer Tools** can start any block in any round, turn on Auto Play, and run the **Playtest Lab**. The lab plays whole runs without animation, then reports where runs end and how each card and omen did. Your current game is kept.

Use it to compare two versions of a change. Auto Play compares every attack, heal, visit, and move by the damage it expects to deal and take, and picks gear and cards by how much they strengthen the party. It does not plan beyond the next enemy phase. It cannot tell you whether something is fun.

Set `game.enableDeveloperTools` to `false` to hide the tools.

## Art

Every image in the game is drawn by the Python scripts in `scripts/art`. The results are committed, so a normal build never needs Python.

```bash
python3 scripts/art/build_art.py   # needs numpy and Pillow
./scripts/build.sh
```

| Script | Draws |
| --- | --- |
| `fighters.py`, `weapons.py` | Battle scene characters on foot and mounted, horses, and weapons |
| `map_units.py`, `tiles.py` | Map units, terrain, buildings, and battle backgrounds |
| `portraits.py` | Faces and Kings |
| `icons.py`, `ui.py` | Item, card, and omen icons, and window frames |

`art-manifest.js` is generated with the images. To replace an image by hand, keep its size and layout.
