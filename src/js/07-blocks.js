/* Campaign, block, objective, and victory subsystem.
 * Extracted in Phase 2, Step 7.
 */

globalThis.BLT.blocks = globalThis.BLT.blocks || {};
globalThis.BLT.blocks.moduleName = 'campaign-blocks-victory';

// Session-only token: a locked board might be either a victory or a defeat.
let blockClearStatus = null;

// Check whether the active rule set is Navigation, including a Gauntlet trial using it.
function isNavigationBlock() {
  return activeBlock().id === 'navigation';
}

// Check whether the active rule set uses Strategy's reinforcement waves.
function isStrategyBlock() {
  return activeBlock().id === 'strategy';
}

// Check whether the active rule set uses Way of the Shield's VIP mechanics.
function isShieldBlock() {
  return activeBlock().id === 'shield';
}

// Check whether the active rule set uses Way of the Blade's stronghold mechanics.
function isBladeBlock() {
  return activeBlock().id === 'blade';
}

// Check the scheduled block itself, not the borrowed rule set used inside it.
function isGauntletBlock() {
  return currentBlock().id === 'gauntlet';
}

// Reset per-block progress and choose the underlying trial type when entering the Gauntlet.
function configureBlockState() {
  let base = currentBlock();
  blockState = {
    baseId: base.id,
    waves: 0,
    turns: 0,
    ransDeployed: false,
    vipId: null,
    strongholdCaptured: false,
    defeatedKings: []
  };
  if (base.id === 'gauntlet') {
    let choices = blockList().filter(b => b.id !== 'gauntlet');
    blockState.baseId = pick(choices).id;
  }
}

// Use compact parenthesized thousands for unusually long campaigns.
function bryersRomanNumeral(n) {
  if (n >= 4000) return '(' + bryersRomanNumeral(Math.floor(n / 1000)) + ')' + bryersRomanNumeral(n % 1000);
  const symbols = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
    [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let result = '';
  for (const [value, symbol] of symbols) {
    result += symbol.repeat(Math.floor(n / value));
    n %= value;
  }
  return result;
}

// A living Bryers stays in the company. The new VIP matches his class and level, but not his gear.
function createVip() {
  const lineage = units.filter(u => u.team === 'blue' && !isIllusion(u) && Number.isSafeInteger(u.bryersGeneration)
    && u.bryersGeneration > 0);
  const livingBryers = lineage.find(u => !u.dead);
  const generation = livingBryers ? null : 1 + lineage.reduce((n, u) => Math.max(n, u.bryersGeneration), 0);
  const name = livingBryers ? pickRosterName('recruitNames', 'blue', 'Shield Recruit')
    : generation === 1 ? 'Bryers' : 'BRYERS ' + bryersRomanNumeral(generation);
  const type = livingBryers?.type || pick(Object.keys(cfg.units).filter(t => t !== 'healer'));
  const point = deploymentPoints('blue').find(([x, y]) => !at(x, y));
  const vip = makeBlue(type, name, ...(point || [1, 1]));
  if (generation !== null) vip.bryersGeneration = generation;
  vip.level = livingBryers?.level ?? 1;
  vip.isVip = true;
  vip.hp = unitMaxHp(vip);
  blockState.vipId = vip.id;
  units.push(vip);
  log('<b>' + escapeHtml(vip.name) + '</b> joins as a VIP ' + escapeHtml(stat(type).label) + ' with reduced HP.');
}

// A rescued VIP becomes a normal deployable ally. Preserve identity, equipment, and earned progress.
function recruitRescuedVip() {
  const vip = vipUnit();
  if (!isShieldBlock() || !vip?.isVip || vip.dead) return null;
  // Saves made before recruitment was supported already identify the original VIP by name.
  if (vip.bryersGeneration == null && vip.name === 'Bryers') vip.bryersGeneration = 1;
  vip.isVip = false;
  log('<b>' + escapeHtml(vip.name) + '</b> joins your party.');
  return vip;
}

// Keep both new campaigns and older saved objectives in sync with the active VIP's name.
function blockObjective(fallback = 'Defeat the enemy.') {
  const objective = currentBlock().objective;
  const vip = isShieldBlock() && vipUnit();
  if (!vip) return objective || fallback;
  if (isGauntletBlock()) return (objective || fallback) + ' Keep ' + vip.name + ', the VIP, alive.';
  if (objective && /\bBryers\b/i.test(objective)) return objective.replace(/\bBryers\b/gi, () => vip.name);
  return (objective || 'Defeat all enemies.') + ' Keep ' + vip.name + ', the VIP, alive.';
}

// Find the tracked VIP even if the unit has fallen.
function vipUnit() {
  return blockState.vipId ? units.find(u => u.id === blockState.vipId) : null;
}

// Record the first capture when a unit steps onto the stronghold.
function captureStronghold(unit) {
  let site = siteAt(unit.x, unit.y);
  if (site?.kind === 'stronghold' && !blockState.strongholdCaptured) {
    blockState.strongholdCaptured = true;
    log('<b>' + unit.name + '</b> captures the Crimson Stronghold!');
  }
}

// Read the configured sequence of campaign blocks.
function blockList() {
  return cfg.game.blockSystem?.blocks || [];
}

// Return the campaign block number, with a minimum of one.
function blockNumber() {
  return Math.max(1, level);
}

// Find the scheduled block by cycling through the configured sequence.
function currentBlock() {
  let list = blockList();
  return list.length ? list[(blockNumber() - 1) % list.length]
    : { id: 'structure', name: 'Structure', theme: 'field' };
}

// Count which pass of the configured block sequence the campaign is on.
function currentBlockCycle(campaignBlock = blockNumber()) {
  const count = blockList().length;
  return count ? Math.floor((campaignBlock - 1) / count) + 1 : 1;
}

// Return the one-based position within the current pass through the block sequence.
function blockPositionInRound(campaignBlock = blockNumber()) {
  return (campaignBlock - 1) % (blockList().length || 1) + 1;
}

// Read enemy-level progression settings or supply the default King bonuses.
function enemyLevelProgression() {
  return cfg.game.enemyLevelProgression || {
    blocksPerRound: 8,
    baseEnemyLevel: 'round-number',
    kingLevelBonus: { blocks1To4: 1, blocks5To8: 2 }
  };
}

// Use the campaign cycle as the base enemy unit level.
function enemyBaseLevel() {
  return Math.max(1, currentBlockCycle());
}

// Read the bonus levels Kings receive in the first or second part of the round.
function kingLevelBonus() {
  let bonuses = enemyLevelProgression().kingLevelBonus || {};
  return blockPositionInRound() <= 4 ? Math.max(0, Number(bonuses.blocks1To4 ?? 1) || 0)
    : Math.max(0, Number(bonuses.blocks5To8 ?? 2) || 0);
}

// Return the rule set in play, resolving a Gauntlet trial to its chosen base block.
function activeBlock() {
  let current = currentBlock();
  if (current.id === 'gauntlet' && blockState.baseId) {
    return blockList().find(b => b.id === blockState.baseId) || current;
  }
  return current;
}

// Choose the scheduled block's visual theme, falling back to the active block or field.
function themeKey() {
  return (currentBlock().theme || activeBlock().theme || 'field');
}

// Resolve the theme's display data from the config or built-in defaults.
function currentTheme() {
  const key = themeKey();
  const fallbackKey = key === 'snow' ? 'ice' : key;
  const themes = cfg.map?.themes;
  const defaults = DEFAULT_CONFIG.map.themes;
  return (themes && Object.hasOwn(themes, key) ? themes[key] : null)
    || (key === 'snow' ? themes?.ice : null)
    || (Object.hasOwn(defaults, fallbackKey) ? defaults[fallbackKey] : null) || themes?.field || defaults.field;
}

// Look up a color in the current theme or use the caller's fallback.
function themeColor(key, fallback) {
  let colors = currentTheme().colors || {};
  return colors[key] || fallback;
}

// Convert enemy base level into a zero-based difficulty tier.
function difficultyTier() {
  return Math.max(0, enemyBaseLevel() - 1);
}

// Read enemy difficulty and scaling settings or use built-in defaults.
function enemyDifficulty() {
  return cfg.game.enemyDifficulty || {
    levelsPerTier: 8,
    baseEnemyCount: 7,
    extraEnemiesPerTier: 1,
    maxEnemyCount: 8,
    hpScalePerTier: .18,
    damageBonusPerTier: 1,
    kingDamageBonus: 0
  };
}

// Reset turn state, build the map, deploy both sides, and recover survivors between blocks.
function startLevel(first = false) {
  blockClearStatus = null;
  cancelDeveloperAutoTimer();
  if (characterDialog.open) characterDialog.close();
  if (ransArrivalDialog.open) ransArrivalDialog.close();
  combatEffects = [];
  selected = null;
  reachable = [];
  moveOrigin = null;
  healingMode = false;
  teleportMode = false;
  mirrorstepMode = false;
  grapnelMode = false;
  chainLightningMode = false;
  closeActionMenu();
  closeTradePanel();
  playerPhase = true;
  locked = false;
  currentKing = null;
  configureBlockState();
  sizeBattlefield(WORLD_WIDTH, WORLD_HEIGHT);
  generateMapLayout();
  applyBlockMapFeatures();
  prepareSettlementLoot();
  let blues = alive('blue').filter(u => !u.isVip);
  const starts = deploymentPoints('blue');
  // Move surviving regular blue units to spawn tiles and apply any between-block recovery.
  blues.forEach((u, i) => {
    let p = starts[i] || [0, 0];
    u.x = p[0];
    u.y = p[1];
    u.hasMoved = false;
    u.hasPerformedAction = false;
    u.hasPerformedBonusAction = false;
    if (!first)
      u.hp = Math.min(unitMaxHp(u), u.hp + Math.ceil(unitMaxHp(u) * .5));
  });
  if (isShieldBlock())
    createVip();
  spawnEnemies();
  healUnitsOnSettlements('blue');
  let b = currentBlock();
  log('<b>Block ' + blockNumber() + ': ' + escapeHtml(b.name) + '</b> — ' + escapeHtml(blockObjective()));
  showBlockStart();
  updateUI();
  draw();
  if (blues.length) centerBattlefield(blues[0]);
}

// Match the deployment clearing reserved by the map generator.
function deploymentColumn(team) {
  const inset = Math.round((W - 1) * .18);
  return team === 'blue' ? inset : W - 1 - inset;
}

// Use clear cells ordered around each side's center, excluding structures and blocked tiles.
function deploymentPoints(team) {
  const cx = deploymentColumn(team), cy = Math.floor(H / 2);
  const options = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!terrainBlocked(tile(x, y)) && tile(x, y) !== 'B' && !siteAt(x, y)) options.push([x, y]);
    }
  }
  const score = ([x, y]) => Math.abs(x - cx) * 1.5 + Math.abs(y - cy);
  return options.sort((a, b) => score(a) - score(b));
}

// Try the anchor, its immediate neighbors, and then the closest available map tile.
function enemyPodTile(anchor, useBase = false) {
  const clear = (x, y) => {
    if (!mapInBounds(x, y) || terrainBlocked(tile(x, y)) || tile(x, y) === 'B' || at(x, y)) return false;
    const site = siteAt(x, y);
    return !site || (useBase && site.kind === 'fortress' && x === anchor.x && y === anchor.y);
  };
  const offsets = [[0, 0], [0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dx, dy] of offsets) {
    const x = anchor.x + dx, y = anchor.y + dy;
    if (clear(x, y)) return [x, y];
  }
  let best = null, steps = Infinity;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const d = distance({ x, y }, anchor);
      if (d < steps && clear(x, y)) { best = [x, y]; steps = d; }
    }
  }
  return best;
}

// Assign a roster name to any regular enemy, including healers and wave reinforcements.
function spawnEnemyAt(type, point) {
  if (!point || at(point[0], point[1])) return null;
  const name = pickRosterName('nonKingEnemyNames', 'red', 'Enemy');
  const unit = makeEnemy(type, name, point[0], point[1]);
  units.push(unit);
  return unit;
}

// Preserve the stronger Blade King and keep the centered King as the primary target.
function spawnKing(point, scale = 0) {
  if (!point) return null;
  const types = Object.keys(cfg.units).filter(t => t !== 'healer');
  const instructor = pickInstructor(), type = types[(level + scale + 1) % types.length];
  const king = makeEnemy(type, instructor.name, point[0], point[1], true, instructor);
  if (scale) {
    king.hp = Math.ceil(king.hp * (1 + .35 * scale));
    king.maxHp = king.hp;
  }
  currentKing = currentKing || king;
  units.push(king);
  return king;
}

// Open Strategy with eight foes split into three pods. Later waves retain their prior counts.
function spawnStrategyWave() {
  const anchors = enemyGroupAnchors();
  const forts = mapSites().filter(s => s.kind === 'fortress');
  const fallback = W === 15 ? [{ x: 13, y: 2 }, { x: 13, y: 8 }] : [anchors.northBase, anchors.southBase];
  const bases = forts.length ? forts : fallback;
  const types = Object.keys(cfg.units).filter(t => t !== 'healer');
  const wave = ++blockState.waves, count = wave === 1 ? 8 : 3 + wave;
  for (let i = 0; i < count; i++) {
    const anchor = wave === 1 && i >= 5 ? anchors.patrol : bases[i % bases.length];
    spawnEnemyAt(types[(i + wave) % types.length], enemyPodTile(anchor, true));
  }
  log('<b>Strategy Wave ' + wave + ' / ' + activeBlock().waves + '</b> '
    + (wave === 1 ? 'deploys from the fortresses and forward patrol.' : 'enters from the enemy fortresses.'));
}

// Create non-King troops. Old configurations with lower totals still respect the new floor.
function buildEnemyForce(kingCount) {
  if (activeBlock().id === 'tactics') {
    return ['warrior', 'heavyInfantry', 'knight', 'archer', 'healer', 'warrior', 'heavyInfantry', 'knight', 'archer'];
  }
  const types = Object.keys(cfg.units).filter(t => t !== 'healer');
  const d = enemyDifficulty(), h = cfg.game.enemyHealers || {};
  const floor = Math.max(0, 8 - kingCount);
  const whole = (value, fallback) => Number.isFinite(Number(value)) && value != null
    ? Math.floor(Number(value)) : fallback;
  const base = Math.max(floor, whole(d.baseEnemyCount, 7));
  const cap = clamp(whole(d.maxEnemyCount, 8), floor, 30);
  const extra = Math.max(0, whole(d.extraEnemiesPerTier, 1));
  const count = Math.min(cap, base + difficultyTier() * extra);
  const lowHealers = clamp(whole(h.minPerLevel, 0), 0, count);
  const highHealers = clamp(whole(h.maxPerLevel, 2), lowHealers, count);
  const healers = rint(lowHealers, highHealers);
  const healerSlots = new Set(shuffle([...Array(count).keys()]).slice(0, healers));
  return Array.from({ length: count }, (_, i) => healerSlots.has(i) ? 'healer' : types[(i + level) % types.length]);
}

// Split the opening force: a guarded King, a base pod five squares away, and a forward patrol.
function spawnEnemies() {
  const block = activeBlock(), gauntlet = isGauntletBlock();
  if (block.id === 'strategy' && !gauntlet) {
    spawnStrategyWave();
    return;
  }
  const anchors = enemyGroupAnchors(), kingCount = gauntlet ? 3 : 1;
  const troops = buildEnemyForce(kingCount);
  const boost = block.id === 'blade' ? 2 : 0;
  const king = spawnKing(enemyPodTile(anchors.king), boost);
  const garrison = mapSites().filter(s => s.kind === 'fortress')
    .sort((a, b) => distance(a, anchors.northBase) - distance(b, anchors.northBase))[0] || anchors.northBase;
  const deploy = (count, point, atBase = false) => {
    for (let i = 0; i < count && troops.length; i++) {
      spawnEnemyAt(troops.shift(), enemyPodTile(point, atBase));
    }
  };
  deploy(2, king || anchors.king);
  deploy(Math.min(rint(2, 3), troops.length - 1), garrison, true);
  if (gauntlet) {
    spawnKing(enemyPodTile(anchors.southBase), boost);
    spawnKing(enemyPodTile(anchors.reserve), boost);
  }
  deploy(Math.min(3, troops.length), anchors.patrol);
  deploy(troops.length, anchors.reserve);
  log('Enemy force: <b>' + alive('red').length + '</b> across the royal guard, base, and forward positions.');
}

// Draw a defeat quote from configured messages or instructor dialogue.
function randomDefeatMessage() {
  let messages = Array.isArray(cfg.roster?.defeatMessages) ? cfg.roster.defeatMessages : [];
  if (!messages.length)
    messages = (cfg.roster?.instructors || []).map(i => i?.defeatDialogue).filter(Boolean);
  return String(pick(messages) || 'The enemy has fallen.');
}

// Lock the board once, increment the cleared count, and schedule the victory banner.
function finishBlock(k = null, revealDelay = 250) {
  if (locked) return;
  locked = true;
  cancelDeveloperAutoTimer();
  run.cleared++;
  for (let king of blockState.defeatedKings || [])
    log('<b>King ' + escapeHtml(king.name) + ':</b> ' + escapeHtml(king.message));
  // Wait briefly so the final hit can animate before the victory banner appears.
  const result = blockClearStatus = { block: blockState, ready: false };
  setTimeout(() => {
    if (blockClearStatus === result && blockState === result.block && locked) showLevelClear(k);
  }, revealDelay);
}

// Apply the scheduled block's win condition for Kings, waves, VIP survival, or capture.
function checkBlockVictory(revealDelay = 250) {
  let block = activeBlock(),
    current = currentBlock(),
    kings = alive('red').filter(u => u.isKing);
  if (current.id === 'gauntlet') {
    if (!kings.length)
      finishBlock(null, revealDelay);
    return;
  }
  if (block.id === 'strategy') {
    if (blockState.waves >= Number(block.waves || 3) && !alive('red').length)
      finishBlock(null, revealDelay);
    return;
  }
  if (block.id === 'shield') {
    if (!alive('red').length && vipUnit() && !vipUnit().dead)
      finishBlock(null, revealDelay);
    return;
  }
  if (block.id === 'blade') {
    if (blockState.strongholdCaptured && !alive('red').length)
      finishBlock(null, revealDelay);
    return;
  }
  if (!kings.length)
    finishBlock(null, revealDelay);
}

// Record the fallen King's quote once and recheck the win condition.
function kingDefeated(k, checkVictory = true) {
  if (k) {
    if (!Array.isArray(blockState.defeatedKings))
      blockState.defeatedKings = [];
    if (!blockState.defeatedKings.some(king => king.id === k.id))
      blockState.defeatedKings.push({ id: k.id, name: k.name || 'King', message: randomDefeatMessage() });
  }
  if (checkVictory) checkBlockVictory();
}

// Render one King's name and defeat dialogue as escaped HTML.
function kingQuote(k) {
  if (!k) return '';
  let name = escapeHtml(k.name || 'King'),
    message = escapeHtml(k.message || k.defeatMessage || 'The enemy has fallen.');
  return '<p class="kingQuote"><span>King ' + name + ':</span> &ldquo;' + message + '&rdquo;</p>';
}

// Render the collected defeat quotes for the current block.
function kingQuotes() {
  return (blockState.defeatedKings || []).map(kingQuote).join('');
}

// Read the display name of the next scheduled block.
function nextThemeLabel() {
  let next = level + 1,
    list = blockList(),
    block = list.length ? list[(next - 1) % list.length] : null;
  return block?.name || 'Unknown';
}

// Open the victory screen and deal its rewards only once for this completed block.
function showLevelClear(k) {
  const result = blockClearStatus;
  if (!locked || result?.block !== blockState || result.ready) return;
  result.rescuedName = recruitRescuedVip()?.name;
  result.illusionLoot = resolveBlockIllusions();
  if (isIllusion(inspected)) inspected = null;
  draw();
  result.quotes = kingQuotes() || (k ? kingQuote({ name: k.name, message: randomDefeatMessage() }) : '');
  result.rewards = rollVictoryRewards();
  result.selected = null;
  result.resolved = false;
  result.ready = true;
  renderVictoryScreen();
  focusBlockScreen('victoryTitle');
  scheduleDeveloperAutoPlay();
}

// Advance only after the current victory's reward decision is resolved.
function nextLevel() {
  if (!locked || blockClearStatus?.block !== blockState || !blockClearStatus.ready || !blockClearStatus.resolved) return false;
  level++;
  units = units.filter(u => u.team === 'blue' && !u.isVip && !isIllusion(u));
  startLevel(false);
  return true;
}

// Route the legacy campaign-clear entry point through the same win and reward flow.
function showCampaignClear(k) {
  finishBlock(k);
}

// End the run if the protected VIP falls or no blue units remain alive.
function checkRunEnd() {
  let vip = vipUnit();
  if (vip?.isVip && vip.dead) {
    locked = true;
    log('<b>' + escapeHtml(vip.name) + ' has fallen. The Way of the Shield is lost.</b>');
    showScoreScreen();
    return;
  }
  if (!alive('blue').some(u => !isIllusion(u)))
    showScoreScreen();
}

// Use the same within-round block numbering as the Developer Tools selector.
function deathBlockLabel(savedLevel) {
  const n = Number(savedLevel);
  return Number.isSafeInteger(n) && n > 0
    ? 'Block ' + blockPositionInRound(n) + ' - Round ' + currentBlockCycle(n) : '\u2014';
}

// Lock the run and show the score, fallen roster, and restart button.
function showScoreScreen() {
  locked = true;
  blockClearStatus = null;
  dismissBlockStart();
  setDeveloperAutoPlay(false);
  const vip = vipUnit();
  const exp = unit => Number(unit.exp) || 0;
  const fallen = units.filter(u => u.team === 'blue' && u.dead && !isIllusion(u)).sort((a, b) => exp(b) - exp(a));
  let rows = fallen.map(u => '<tr><td>' + escapeHtml(u.name) + '</td><td>' + u.kills + '</td><td>' + exp(u)
    + '</td><td>' + u.damageDealt + '</td><td>' + deathBlockLabel(u.deathLevel) + '</td></tr>').join('')
    || '<tr><td colspan="5">No permanent losses recorded.</td></tr>';
  document.getElementById('bannerBody').innerHTML = '<section class="defeat-screen" aria-labelledby="defeatTitle"><h2 id="defeatTitle">Game Over</h2><p>'
    + (vip?.isVip && vip.dead ? escapeHtml(vip.name) + ' has fallen.' : 'All Azure units have fallen.') + ' Score: <b>'
    + score() + '</b> · Levels cleared: ' + run.cleared + ' · Total kills: ' + run.kills + ' · Damage dealt: '
    + run.damage
    + '.</p><div class="defeat-roster" role="region" aria-label="Fallen units, highest EXP first" tabindex="0">'
    + '<table class="scoreTable"><thead><tr><th>Fallen character</th><th>Kills</th><th aria-sort="descending">EXP</th><th>Damage</th><th>Level Lost</th></tr></thead><tbody>'
    + rows + '</tbody></table></div><button type="button" data-action="campaign-restart">Begin New Run</button></section>';
  document.getElementById('banner').classList.add('show');
}

// Total points from cleared blocks, kills, damage, and surviving unit levels.
function score() {
  return run.cleared * 1000 + run.kills * 100 + run.damage + alive('blue').filter(u => !isIllusion(u)).reduce((n, u) => n + u.level * 25, 0);
}
