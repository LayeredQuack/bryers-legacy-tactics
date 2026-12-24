/* Campaign checkpoints: write portable JSON files and recover legacy browser saves. */

const SAVE_GAME_STORAGE_KEY = 'azureTacticsCampaignSaveV1';
const SAVE_GAME_VERSION = 8;
const SAVE_FILE_MAX_BYTES = 5 * 1024 * 1024;
let saveFileBusy = false;

// Normalize old action flags and inventory fields using the configuration that belongs to the unit.
function safeSavedUnit(unit, config = cfg) {
  if (!unit || typeof unit.type !== 'string' || !Object.hasOwn(config.units, unit.type)) return null;
  const copy = clone(unit);
  copy.bag = Array.isArray(copy.bag) ? copy.bag : [];
  copy.equipment = copy.equipment || null;
  copy.horse = copy.horse || null;
  copy.hasMoved = !!copy.hasMoved;
  copy.hasPerformedAction = !!copy.hasPerformedAction || !!copy.acted;
  copy.hasPerformedBonusAction = copy.hasPerformedBonusAction === true;
  delete copy.acted;
  copy.dead = !!copy.dead;
  copy.exp = unitExperience(copy);
  for (const key of ['movedTiles', 'inspired', 'momentum', 'blockDamage', 'healingDone', 'kills', 'damageDealt']) copy[key] = Math.max(0, Number(copy[key]) || 0);
  if (!isSaveRecord(copy.blockStats)) copy.blockStats = freshBlockStats(copy);
  return copy;
}

// Prevent saves without a live battlefield or halfway through a turn action.
function canSaveCampaign() {
  if (!mapLayout || locked) {
    notify('Start or continue an active campaign before saving.');
    return false;
  }
  if (!playerPhase) {
    notify('You can save during the Player Phase only.');
    return false;
  }
  if (moveOrigin || actionUnit || tradeUnit || shopUnit || targeting || boardBusy()) {
    notify('Finish, cancel, or close the current action before saving.');
    return false;
  }
  return true;
}

// Capture the campaign and its configuration, not temporary UI state or file permissions.
function campaignSaveData() {
  return {
    version: SAVE_GAME_VERSION,
    savedAt: new Date().toISOString(),
    cfg: clone(cfg),
    configSource,
    units: units.map(unit => safeSavedUnit(unit)),
    level,
    visited: [...visited],
    destroyedSites: [...destroyedSites],
    settlementLoot: clone(settlementLoot),
    mapLayout: clone(mapLayout),
    run: clone(run),
    instructorPool: [...instructorPool],
    blockState: clone(blockState)
  };
}

// Download the same JSON produced by Save As without claiming the browser wrote it to disk.
function downloadCampaignBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.hidden = true;
  try {
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  notify('<b>Save download requested.</b> Check your browser’s downloads or save dialog.');
}

// Open a native Save As picker from the click, or use the ordinary browser download path.
async function saveCampaignFile(downloadOnly = false) {
  if (saveFileBusy || !canSaveCampaign()) return false;
  saveFileBusy = true;
  let writer;
  try {
    const save = campaignSaveData();
    const text = JSON.stringify(save, null, 2) + '\n';
    const blob = new Blob([text], { type: 'application/json' });
    if (blob.size > SAVE_FILE_MAX_BYTES) {
      notify('<b>Save failed.</b> The campaign is larger than the 5 MiB save-file limit.');
      return false;
    }
    // Reject a snapshot that this same build would be unable to load.
    prepareCampaignSave(text);
    const filename = 'bryers-legacy-block-' + save.level + '.json';
    if (downloadOnly || typeof globalThis.showSaveFilePicker !== 'function') {
      downloadCampaignBlob(blob, filename);
      return true;
    }
    const handle = await globalThis.showSaveFilePicker({
      id: 'blt-campaign-save',
      suggestedName: filename,
      types: [{ description: 'Bryer’s Legacy Tactics save', accept: { 'application/json': ['.json'] } }],
      excludeAcceptAllOption: true
    });
    writer = await handle.createWritable();
    await writer.write(blob);
    await writer.close();
    notify('<b>Game saved.</b> Block ' + save.level + ' saved to ' + escapeHtml(handle.name || filename) + '.');
    return true;
  } catch (error) {
    if (writer) {
      try { await writer.abort(); } catch { /* The browser may already have closed the stream. */ }
    }
    if (error.name === 'AbortError' && !writer) return false;
    const message = error instanceof CampaignSaveError ? escapeHtml(error.message) : downloadOnly
      ? 'The browser could not start the download.'
      : 'The file could not be written. Try another location or use Download Save Copy.';
    notify('<b>Save failed.</b> ' + message);
    return false;
  } finally {
    saveFileBusy = false;
  }
}

// Distinguish known save validation errors from unexpected browser and rendering errors.
class CampaignSaveError extends Error { }

// A save record is a JSON object rather than a list or scalar.
function isSaveRecord(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

// Throw a user-readable validation error without changing any live state.
function requireSaveData(condition, message) {
  if (!condition) throw new CampaignSaveError(message);
}

// Check persisted equipment records before gameplay calls item rules on them.
function isSaveItem(item) {
  return isSaveRecord(item) && typeof item.name === 'string'
    && (item.illusionCopy == null || typeof item.illusionCopy === 'boolean')
    && (item.activeRelicUsedAt == null || (Number.isSafeInteger(item.activeRelicUsedAt) && item.activeRelicUsedAt > 0))
    && (item.bonusActionUsedAt == null || (typeof item.bonusActionUsedAt === 'string' && /^\d+:\d+$/.test(item.bonusActionUsedAt)))
    && (item.stats == null || isSaveRecord(item.stats));
}

// Check tile codes and site objects in either a saved or legacy static map.
function isSaveLayout(layout) {
  return layoutIsValid(layout) && layout.terrain.every(row => /^[GFMWB]+$/.test(row))
    && layout.sites.every(site => isSaveRecord(site) && typeof site.id === 'string'
      && typeof site.kind === 'string' && typeof site.name === 'string'
      && Number.isInteger(site.x) && Number.isInteger(site.y) && site.x >= 0 && site.y >= 0
      && site.x < layout.terrain[0].length && site.y < layout.terrain.length);
}

// Validate the configuration sections the renderer and campaign rules expect to read.
function checkSavedConfig(config) {
  requireSaveData(isConfig(config) && [config.game, config.map, config.units, config.roster].every(isSaveRecord)
    && config.specialItems.every(isSaveItem), 'The save does not contain a usable game configuration.');
  const numericStats = ['hp', 'moveDistance', 'minDamage', 'maxDamage', 'attackMinRange', 'attackMaxRange'];
  const classes = Object.values(config.units);
  requireSaveData(classes.length > 0 && classes.every(entry => isSaveRecord(entry)
    && numericStats.every(key => Number.isFinite(entry[key])) && entry.hp > 0 && entry.moveDistance >= 0),
    'A unit class in the save has invalid stats.');
  const blocks = config.game.blockSystem?.blocks;
  requireSaveData(blocks == null || (Array.isArray(blocks) && blocks.every(block => isSaveRecord(block)
    && typeof block.id === 'string' && (block.theme == null || typeof block.theme === 'string'))),
    'The save has an invalid block list.');
  // Some older saves lack the field theme the current renderer uses as a fallback.
  if (config.map.themes == null) config.map.themes = {};
  requireSaveData(isSaveRecord(config.map.themes) && Object.values(config.map.themes).every(isSaveRecord),
    'The save has an invalid battlefield theme.');
  config.map.themes.field ??= clone(DEFAULT_CONFIG.map.themes.field);
}

// Load and migrate the complete checkpoint into temporary data before touching the active campaign.
function prepareCampaignSave(text) {
  let save;
  try {
    // The existing UI builds HTML strings from display data. Save files carry text, not markup.
    save = JSON.parse(text, (key, value) => {
      requireSaveData(!['__proto__', 'toString', 'valueOf'].includes(key) && !key.includes('<')
        && (typeof value !== 'string' || !value.includes('<'))
        && (typeof value !== 'number' || Number.isFinite(value)), 'The save contains unsupported data.');
      return value;
    });
  } catch (error) {
    if (error instanceof CampaignSaveError) throw error;
    throw new CampaignSaveError('The file is not valid JSON.');
  }
  requireSaveData(isSaveRecord(save) && Number.isInteger(save.version)
    && save.version >= 1 && save.version <= SAVE_GAME_VERSION && Array.isArray(save.units),
    'This is not a supported Bryer’s Legacy Tactics save.');
  const config = save.cfg;
  checkSavedConfig(config);
  // Older saves keep their custom catalog and gain the items and rules added since.
  upgradeConfig(config, save.version < 7);
  const startingLevel = Number(config.game.startingLevel ?? 1);
  requireSaveData(Number.isSafeInteger(startingLevel) && startingLevel > 0, 'The save has an invalid starting block.');
  // An explicit checkpoint can be earlier than the configured starting block (developer test).
  const campaignLevel = Number(save.level ?? startingLevel);
  requireSaveData(Number.isSafeInteger(campaignLevel) && campaignLevel > 0, 'The save has an invalid block number.');

  // Old checkpoints can omit the generated layout and resume on their saved configuration’s static map.
  const layout = save.mapLayout ?? {
    terrain: config.map.terrain,
    sites: config.map.sites ?? [],
    generated: false,
    level: campaignLevel
  };
  requireSaveData(isSaveLayout(layout), 'The saved battlefield is invalid.');
  const savedWidth = layout.terrain[0].length, savedHeight = layout.terrain.length;
  const roster = save.units.map(unit => {
    requireSaveData(isSaveRecord(unit) && typeof unit.id === 'string' && unit.id.length > 0
      && typeof unit.name === 'string' && (unit.team === 'blue' || unit.team === 'red')
      && Number.isFinite(unit.hp) && unit.hp >= 0 && Number.isSafeInteger(unit.level) && unit.level > 0
      && (unit.dead == null || typeof unit.dead === 'boolean')
      && (unit.illusionOwnerId == null || (typeof unit.illusionOwnerId === 'string' && unit.team === 'blue'
        && unit.id === 'illusion:' + unit.illusionOwnerId && !unit.isVip))
      && (unit.dead || (Number.isInteger(unit.x) && Number.isInteger(unit.y) && unit.x >= 0 && unit.y >= 0
        && unit.x < savedWidth && unit.y < savedHeight))
      && (unit.bag == null || (Array.isArray(unit.bag) && unit.bag.every(isSaveItem)))
      && (unit.weapon == null || isSaveItem(unit.weapon)) && (unit.equipment == null || isSaveItem(unit.equipment))
      && (unit.horse == null || isSaveItem(unit.horse) && isHorse(unit.horse)) && (unit.portraitName == null || typeof unit.portraitName === 'string'),
      'A saved unit or its inventory is invalid.');
    const restored = safeSavedUnit(unit, config);
    // Knights were always mounted before horses had their own slot, so they keep one.
    if (restored && save.version < 8 && unit.type === 'knight' && !restored.dead) restored.horse = standardHorse();
    requireSaveData(restored, 'A saved unit references a class not included in the save.');
    return restored;
  });
  requireSaveData(roster.some(unit => unit.team === 'blue' && !unit.dead && !isIllusion(unit)),
    'The save has no living player roster.');
  requireSaveData(roster.every(unit => !isIllusion(unit) || roster.some(owner => owner.id === unit.illusionOwnerId
    && owner.team === 'blue' && !owner.isVip && !isIllusion(owner))), 'A saved illusion has no original unit.');

  const loot = save.settlementLoot ?? {};
  requireSaveData(isSaveRecord(loot) && Object.values(loot).every(id => id == null || typeof id === 'string'),
    'The saved settlement rewards are invalid.');
  if (save.version < 3) {
    for (const key of Object.keys(loot)) {
      if (loot[key] === null) delete loot[key];
    }
  }
  const list = config.game.blockSystem?.blocks ?? [];
  const currentId = list.length ? list[(campaignLevel - 1) % list.length].id : 'structure';
  requireSaveData(save.run == null || isSaveRecord(save.run), 'The saved run totals are invalid.');
  requireSaveData(save.blockState == null || isSaveRecord(save.blockState), 'The saved block state is invalid.');
  const totals = {
    kills: 0, damage: 0, cleared: 0, gold: Math.max(0, Number(config.game.economy?.startingGold ?? 1000) || 0),
    ...save.run
  };
  const ringHolders = roster.flatMap(unit => [unit.weapon, unit.equipment, ...(unit.bag || [])]
    .filter(isBloodlustRing).map(ring => ({ unit, ring })));
  requireSaveData(ringHolders.length <= 1 && ringHolders.every(({ unit, ring }) => unit.team === 'blue'
    && !isIllusion(unit) && !ring.illusionCopy && (ring.bloodlustKills == null
      || (Number.isInteger(ring.bloodlustKills) && ring.bloodlustKills >= 0))),
    'The saved Ring of Bloodlust is duplicated or invalid.');
  totals.bloodlustClaimed = totals.bloodlustClaimed === true || ringHolders.length === 1;
  totals.cards = Array.isArray(totals.cards) ? totals.cards.filter(id => typeof id === 'string') : [];
  const block = { ...freshBlockState(currentId), ...save.blockState };
  for (const key of ['defeatedKings', 'banners', 'lit', 'storm']) if (!Array.isArray(block[key])) block[key] = [];
  block.storm = block.storm.filter(mark => Array.isArray(mark) && mark.length === 2 && mark.every(Number.isInteger));
  if (!isSaveRecord(block.tavern) || ![block.tavern.recruits, block.tavern.horses].every(Array.isArray)) block.tavern = null;
  block.recruited = !!block.recruited;
  block.ransDeployed = block.ransDeployed === true;
  requireSaveData([totals.kills, totals.damage, totals.cleared, totals.gold, block.waves, block.turns]
    .every(value => Number.isFinite(value) && value >= 0)
    && block.defeatedKings.every(isSaveRecord), 'The save contains invalid campaign counters.');
  const visitedKeys = save.visited ?? [], destroyedKeys = save.destroyedSites ?? [];
  const pool = save.instructorPool ?? [];
  requireSaveData([visitedKeys, destroyedKeys].every(keys => Array.isArray(keys)
    && keys.every(key => typeof key === 'string')) && Array.isArray(pool)
    && pool.every(index => Number.isInteger(index) && index >= 0 && index < config.roster.instructors.length),
    'The save contains invalid settlement or instructor progress.');
  return {
    config, roster, campaignLevel, layout, loot, totals, block, pool,
    visitedKeys: new Set(visitedKeys), destroyedKeys: new Set(destroyedKeys)
  };
}

// Apply a prepared checkpoint and reset UI actions that are intentionally not saved.
function restoreCampaignSave(save, source) {
  // Use the active config's UI policy; checkpoints do not enable developer features.
  const allowDeveloperTools = developerToolsEnabled();
  setDeveloperAutoPlay(false);
  cfg = { ...save.config, game: { ...save.config.game, enableDeveloperTools: allowDeveloperTools } };
  configSource = source;
  units = save.roster;
  level = save.campaignLevel;
  visited = save.visitedKeys;
  destroyedSites = save.destroyedKeys;
  settlementLoot = save.loot;
  mapLayout = save.layout;
  sizeBattlefield(mapLayout.terrain[0].length, mapLayout.terrain.length);
  run = save.totals;
  instructorPool = save.pool;
  blockState = save.block;
  currentKing = units.find(unit => unit.team === 'red' && unit.isKing && !unit.dead) || null;
  playerPhase = true;
  locked = false;
  nextUnitCursor = -1;
  inspected = null;
  pendingBlasts = [];
  clearBoardEffects();
  clearSelection();
  shopUnit = null;
  shopSite = null;
  hideShopPanel();
  blockClearStatus = null;
  closeStoryScreens();
  updateUI();
  draw();
  const first = alive('blue')[0];
  if (first) centerBattlefield(first);
}

// Defer loading until startup or the active enemy turn has finished.
function canLoadCampaign() {
  if (!playerPhase && !locked || boardBusy()) {
    notify('Wait for the current action to finish before loading a save.');
    return false;
  }
  return true;
}

// Validate first so a bad file cannot replace the active campaign or trigger a confirmation.
function loadCampaignText(text, source, label) {
  let save;
  try {
    save = prepareCampaignSave(text);
  } catch (error) {
    notify('<b>Load failed.</b> ' + escapeHtml(error.message));
    return false;
  }
  if (!canLoadCampaign() || (mapLayout && !titleScreenOpen() && (!locked || blockStartPending() || currentVictoryScreen())
    && !globalThis.confirm('Replace the current campaign with this save?'))) {
    return false;
  }
  restoreCampaignSave(save, source);
  notify('<b>Game loaded.</b> Resumed Block ' + blockNumber() + ' from ' + escapeHtml(label) + '.');
  return true;
}

// Let the user select a local file without sending it to a server.
function openSaveFilePicker() {
  if (saveFileBusy || !canLoadCampaign()) return;
  document.getElementById('campaignSaveFile').click();
}

// Read the selected file, allowing it to be selected again after success or failure.
async function loadCampaignFile(event) {
  const input = event.target;
  const file = input.files?.[0];
  input.value = '';
  if (!file || saveFileBusy || !canLoadCampaign()) return false;
  if (file.size > SAVE_FILE_MAX_BYTES) {
    notify('<b>Load failed.</b> The file exceeds the 5 MiB save-file limit.');
    return false;
  }
  saveFileBusy = true;
  try {
    let text;
    try {
      text = await file.text();
    } catch {
      notify('<b>Load failed.</b> The selected file could not be read.');
      return false;
    }
    return loadCampaignText(text, 'saved game file', file.name);
  } finally {
    saveFileBusy = false;
  }
}

// Recover the old browser checkpoint without modifying or deleting it.
function loadBrowserCampaignSave() {
  if (saveFileBusy || !canLoadCampaign()) return false;
  let raw;
  try {
    raw = localStorage.getItem(SAVE_GAME_STORAGE_KEY);
  } catch {
    notify('<b>Load failed.</b> Browser storage is unavailable.');
    return false;
  }
  if (!raw) {
    notify('No legacy save was found in this browser for this game address.');
    return false;
  }
  return loadCampaignText(raw, 'browser save', 'browser storage');
}
