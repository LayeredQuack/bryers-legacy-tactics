/* Campaign save/load, including existing validation and migration.
 * Extracted in Phase 2, Step 10. UI handlers and save format remain compatible.
 */

globalThis.BLT.saveLoad = globalThis.BLT.saveLoad || {};
globalThis.BLT.saveLoad.moduleName = 'save-load';

const SAVE_GAME_STORAGE_KEY = 'azureTacticsCampaignSaveV1';

// Copy a valid unit record and normalize legacy action flags and missing inventory fields.
function safeSavedUnit(unit) {
  if (!unit || !unit.id || !stat(unit.type)) return null;
  let copy = clone(unit);
  copy.bag = Array.isArray(copy.bag) ? copy.bag : [];
  copy.equipment = copy.equipment || null;
  copy.hasMoved = !!copy.hasMoved;
  copy.hasPerformedAction = !!copy.hasPerformedAction || !!copy.acted;
  delete copy.acted;
  copy.dead = !!copy.dead;
  return copy;
}

// Save a stable player-phase snapshot to browser storage without saving a pending action.
function saveGame() {
  if (locked) {
    log('A completed or ended run cannot be saved. Start or continue a campaign first.');
    return false;
  }
  if (!playerPhase) {
    log('Save Game is available during the Player Phase only.');
    return false;
  }
  if (moveOrigin || actionUnit || tradeUnit || shopUnit || (selected && (healingMode || teleportMode))) {
    log('Finish, cancel, or close the current action window before saving.');
    return false;
  }
  try {
    let save = {
      version: 5,
      savedAt: new Date().toISOString(),
      cfg: clone(cfg),
      configSource,
      units: units.map(safeSavedUnit).filter(Boolean),
      level,
      visited: [...visited],
      destroyedSites: [...destroyedSites],
      settlementLoot: clone(settlementLoot),
      mapLayout: clone(mapLayout || layoutFallback()),
      run: clone(run),
      instructorPool: [...instructorPool],
      blockState: clone(blockState)
    };
    localStorage.setItem(SAVE_GAME_STORAGE_KEY, JSON.stringify(save));
    log('<b>Game saved.</b> Block ' + blockNumber() + ' and the current roster are stored in this browser.');
    return true;
  } catch (error) {
    log('<b>Save failed.</b> Browser storage is unavailable or full.');
    return false;
  }
}

// Validate, migrate, and restore the saved campaign, then clear temporary interaction state.
function loadSavedGame() {
  let raw;
  try {
    raw = localStorage.getItem(SAVE_GAME_STORAGE_KEY);
  } catch (error) {
    log('<b>Load failed.</b> Browser storage is unavailable.');
    return false;
  }
  if (!raw) {
    log('No saved game is available in this browser.');
    return false;
  }
  try {
    let save = JSON.parse(raw);
    if (!save || ![1, 2, 3, 4, 5].includes(save.version) || !isConfig(save.cfg) || !Array.isArray(save.units))
      throw new Error('unsupported save data');
    let restored = save.units.map(safeSavedUnit).filter(Boolean);
    if (!restored.length || !restored.some(u => u.team === 'blue')) throw new Error('missing roster');
    cfg = clone(save.cfg);
    configSource = 'saved game';
    units = restored;
    level = Math.max(Number(cfg.game.startingLevel) || 1, Number(save.level) || 1);
    visited = new Set(Array.isArray(save.visited) ? save.visited : []);
    destroyedSites = new Set(Array.isArray(save.destroyedSites) ? save.destroyedSites : []);
    settlementLoot = save.settlementLoot && typeof save.settlementLoot === 'object' ? clone(save.settlementLoot)
      : {};
    if (Number(save.version || 1) < 3) {
      for (const key of Object.keys(settlementLoot))
        if (settlementLoot[key] === null)
          delete settlementLoot[key];
    }
    mapLayout = layoutIsValid(save.mapLayout) ? clone(save.mapLayout) : layoutFallback();
    run = save.run && typeof save.run === 'object' ? clone(save.run)
      : { kills: 0, damage: 0, cleared: 0, gold: startingGold() };
    if (!Number.isFinite(Number(run.gold)))
      run.gold = startingGold();
    instructorPool = Array.isArray(save.instructorPool) ? [...save.instructorPool] : [];
    blockState = save.blockState && typeof save.blockState === 'object' ? clone(save.blockState) : {
      baseId: currentBlock().id,
      waves: 0,
      turns: 0,
      vipId: null,
      strongholdCaptured: false,
      defeatedKings: []
    };
    if (!Array.isArray(blockState.defeatedKings))
      blockState.defeatedKings = [];
    blockState.recruited = !!blockState.recruited;
    currentKing = units.find(u => u.team === 'red' && u.isKing && !u.dead) || null;
    playerPhase = true;
    locked = false;
    selected = null;
    inspected = null;
    reachable = [];
    nextUnitCursor = -1;
    actionUnit = null;
    tradeUnit = null;
    tradeUsed = false;
    shopUnit = null;
    shopSite = null;
    moveOrigin = null;
    healingMode = false;
    teleportMode = false;
    combatEffects = [];
    closeActionMenu();
    closeTradePanel();
    closeShopPanel();
    document.getElementById('banner').classList.remove('show');
    log('<b>Saved game loaded.</b> Resumed at Block ' + blockNumber() + '.');
    updateUI();
    draw();
    return true;
  } catch (error) {
    log('<b>Load failed.</b> The saved game is invalid or incompatible.');
    return false;
  }
}
