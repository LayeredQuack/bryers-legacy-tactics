/* Campaign, block, objective, and victory subsystem.
 * Extracted in Phase 2, Step 7.
 */

globalThis.BLT.blocks = globalThis.BLT.blocks || {};
globalThis.BLT.blocks.moduleName = 'campaign-blocks-victory';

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
    vipId: null,
    strongholdCaptured: false,
    defeatedKings: []
  };
  if (base.id === 'gauntlet') {
    let choices = blockList().filter(b => b.id !== 'gauntlet');
    blockState.baseId = pick(choices).id;
  }
}

// Add Bryers as a non-healer VIP whose class is randomized and whose maximum HP is reduced.
function createVip() {
  let types = Object.keys(cfg.units).filter(t => t !== 'healer'),
    type = pick(types),
    point = deploymentPoints('blue').find(([x, y]) => !at(x, y)),
    vip = makeBlue(type, 'Bryers', ...(point || [1, 1]));
  vip.isVip = true;
  vip.hp = unitMaxHp(vip);
  blockState.vipId = vip.id;
  units.push(vip);
  log('<b>Bryers</b> joins as a VIP ' + stat(type).label + ' with reduced HP.');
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
function currentBlockCycle() {
  let list = blockList();
  return list.length ? Math.floor((blockNumber() - 1) / list.length) + 1 : 1;
}

// Return the one-based position within the current pass through the block sequence.
function blockPositionInRound() {
  let list = blockList();
  return list.length ? (blockNumber() - 1) % list.length + 1 : 1;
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
  combatEffects = [];
  selected = null;
  reachable = [];
  moveOrigin = null;
  healingMode = false;
  teleportMode = false;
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
    if (!first)
      u.hp = Math.min(unitMaxHp(u), u.hp + Math.ceil(unitMaxHp(u) * .5));
  });
  if (isShieldBlock())
    createVip();
  spawnEnemies();
  healUnitsOnSettlements('blue');
  document.getElementById('banner').classList.remove('show');
  let b = currentBlock();
  log('<b>Block ' + blockNumber() + ': ' + escapeHtml(b.name) + '</b> — ' + escapeHtml(b.objective
    || 'Defeat the enemy.'));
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

function spawnEnemyAt(type, name, point) {
  if (!point || at(point[0], point[1])) return null;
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
    spawnEnemyAt(types[(i + wave) % types.length], 'Wave ' + wave + ' Enemy ' + (i + 1), enemyPodTile(anchor, true));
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
  const troops = buildEnemyForce(kingCount), names = cfg.roster.enemyNames || ['Enemy'];
  const boost = block.id === 'blade' ? 2 : 0;
  const king = spawnKing(enemyPodTile(anchors.king), boost);
  const garrison = mapSites().filter(s => s.kind === 'fortress')
    .sort((a, b) => distance(a, anchors.northBase) - distance(b, anchors.northBase))[0] || anchors.northBase;
  let serial = 0;
  const deploy = (count, point, atBase = false) => {
    for (let i = 0; i < count && troops.length; i++) {
      const type = troops.shift();
      serial++;
      const name = type === 'healer' ? 'Crimson Healer' : pick(names) || 'Enemy';
      spawnEnemyAt(type, name + ' ' + serial, enemyPodTile(point, atBase));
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
function finishBlock(k = null) {
  if (locked) return;
  locked = true;
  run.cleared++;
  for (let king of blockState.defeatedKings || [])
    log('<b>King ' + escapeHtml(king.name) + ':</b> ' + escapeHtml(king.message));
  // Wait briefly so the final hit can animate before the victory banner appears.
  const clearedBlock = blockState;
  setTimeout(() => {
    if (blockState === clearedBlock && locked) showLevelClear(k);
  }, 250);
}

// Apply the scheduled block's win condition for Kings, waves, VIP survival, or capture.
function checkBlockVictory() {
  let block = activeBlock(),
    current = currentBlock(),
    kings = alive('red').filter(u => u.isKing);
  if (current.id === 'gauntlet') {
    if (!kings.length)
      finishBlock();
    return;
  }
  if (block.id === 'strategy') {
    if (blockState.waves >= Number(block.waves || 3) && !alive('red').length)
      finishBlock();
    return;
  }
  if (block.id === 'shield') {
    if (!alive('red').length && vipUnit() && !vipUnit().dead)
      finishBlock();
    return;
  }
  if (block.id === 'blade') {
    if (blockState.strongholdCaptured && !alive('red').length)
      finishBlock();
    return;
  }
  if (!kings.length)
    finishBlock();
}

// Record the fallen King's quote once and recheck the win condition.
function kingDefeated(k) {
  if (k) {
    if (!Array.isArray(blockState.defeatedKings))
      blockState.defeatedKings = [];
    if (!blockState.defeatedKings.some(king => king.id === k.id))
      blockState.defeatedKings.push({ id: k.id, name: k.name || 'King', message: randomDefeatMessage() });
  }
  checkBlockVictory();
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

// Show the cleared block, defeat quotes, and the button to advance the campaign.
function showLevelClear(k) {
  let block = currentBlock(),
    quotes = kingQuotes() || (k ? kingQuote({ name: k.name, message: randomDefeatMessage() }) : '');
  document.getElementById('bannerBody').innerHTML = '<b>Block ' + blockNumber() + ': ' + escapeHtml(block.name)
    + ' Cleared!</b>' + quotes + '<p>Next block: <b>Block ' + (level + 1) + ': ' + escapeHtml(nextThemeLabel())
    + '</b>. Surviving units recover 50% HP between blocks.</p><button type="button" data-action="campaign-continue">Continue to Block '
    + (level + 1) + '</button>';
  document.getElementById('banner').classList.add('show');
}

// Advance the campaign, carrying blue roster records forward but dropping the scenario VIP.
function nextLevel() {
  level++;
  units = units.filter(u => u.team === 'blue' && !u.isVip);
  startLevel(false);
}

// Keep the existing campaign-clear entry point routed to the block-clear banner.
function showCampaignClear(k) {
  showLevelClear(k);
}

// End the run if the protected VIP falls or no blue units remain alive.
function checkRunEnd() {
  let vip = vipUnit();
  if (vip && vip.dead) {
    locked = true;
    log('<b>Bryers has fallen. The Way of the Shield is lost.</b>');
    showScoreScreen();
    return;
  }
  if (!alive('blue').length)
    showScoreScreen();
}

// Lock the run and show the score, fallen roster, and restart button.
function showScoreScreen() {
  locked = true;
  let fallen = units.filter(u => u.team === 'blue' && u.dead);
  let rows = fallen.map(u => '<tr><td>' + escapeHtml(u.name) + '</td><td>' + u.kills + '</td><td>' + u.exp
    + '</td><td>' + u.damageDealt + '</td><td>' + u.deathLevel + '</td></tr>').join('')
    || '<tr><td colspan="5">No permanent losses recorded.</td></tr>';
  document.getElementById('bannerBody').innerHTML = '<b>Run Over</b><p>All Azure units have fallen. Score: <b>'
    + score() + '</b> · Levels cleared: ' + run.cleared + ' · Total kills: ' + run.kills + ' · Damage dealt: '
    + run.damage
    + '.</p><table class="scoreTable"><thead><tr><th>Fallen character</th><th>Kills</th><th>EXP</th><th>Damage</th><th>Level lost</th></tr></thead><tbody>'
    + rows + '</tbody></table><button type="button" data-action="campaign-restart">Begin New Run</button>';
  document.getElementById('banner').classList.add('show');
}

// Total points from cleared blocks, kills, damage, and surviving unit levels.
function score() {
  return run.cleared * 1000 + run.kills * 100 + run.damage + alive('blue').reduce((n, u) => n + u.level * 25, 0);
}
