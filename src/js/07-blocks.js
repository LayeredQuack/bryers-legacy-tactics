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
    vip = makeBlue(type, 'Bryers', 2, 5);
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
  let set = cfg.map && cfg.map.themes || BUILTIN_THEMES;
  return set[themeKey()] || set.field || BUILTIN_THEMES.field;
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
    baseEnemyCount: 4,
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
  generateMapLayout();
  applyBlockMapFeatures();
  prepareSettlementLoot();
  let blues = alive('blue').filter(u => !u.isVip);
  // Move surviving regular blue units to spawn tiles and apply any between-block recovery.
  blues.forEach((u, i) => {
    let p = starts[i];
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
}

// Return the ordered default deployment tiles for the red side.
function enemySpawnPoints() {
  return [[12, 1], [13, 3], [11, 5], [13, 7], [11, 9], [12, 8], [13, 5], [12, 4], [12, 2], [11, 3]];
}

// Append an enemy only when the requested deployment point exists and is unoccupied.
function spawnEnemyAt(type, name, point, isKing = false, instructor = null) {
  if (point && !at(point[0], point[1]))
    units.push(makeEnemy(type, name, point[0], point[1], isKing, instructor));
}

// Create and register an instructor King, optionally increasing its HP further.
function spawnKing(point, scale = 0) {
  let types = Object.keys(cfg.units).filter(t => t !== 'healer'),
    instructor = pickInstructor(),
    type = types[(level + scale + 1) % types.length],
    p = point || enemySpawnPoints()[0],
    king = makeEnemy(type, instructor.name, p[0], p[1], true, instructor);
  if (scale) {
    king.hp = Math.ceil(king.hp * (1 + .35 * scale));
    king.maxHp = king.hp;
  }
  currentKing = currentKing || king;
  units.push(king);
  return king;
}

// Advance the wave counter and spawn reinforcements on available tiles near enemy fortresses.
function spawnStrategyWave() {
  let points = mapSites().filter(s => s.kind === 'fortress').map(s => [s.x, s.y]);
  if (!points.length)
    points = [[13, 2], [13, 8]];
  let types = Object.keys(cfg.units).filter(t => t !== 'healer'),
    wave = ++blockState.waves,
    count = 3 + wave;
  for (let i = 0; i < count; i++) {
    let p = points[i % points.length],
      spots = [[p[0] - 1, p[1]], [p[0] - 2, p[1]], [p[0] - 1, p[1] + 1], [p[0] - 1, p[1] - 1]];
    let target = spots.find(q => mapCellIsFree(q[0], q[1]));
    if (target)
      spawnEnemyAt(types[(i + wave) % types.length], 'Wave ' + wave + ' Enemy ' + (i + 1), target);
  }
  log('<b>Strategy Wave ' + wave + ' / ' + activeBlock().waves + '</b> enters from the enemy fortresses.');
}

// Assemble and deploy the red force and Kings according to the block's scenario rules.
function spawnEnemies() {
  let allTypes = Object.keys(cfg.units),
    combatTypes = allTypes.filter(t => t !== 'healer'),
    points = enemySpawnPoints(),
    names = cfg.roster.enemyNames || ['Enemy'],
    block = activeBlock(),
    current = currentBlock();
  if (block.id === 'strategy' && !isGauntletBlock()) {
    spawnStrategyWave();
    return;
  }
  let force = [];
  if (block.id === 'tactics')
    force = [
      'warrior',
      'heavyInfantry',
      'knight',
      'archer',
      'healer',
      'warrior',
      'heavyInfantry',
      'knight',
      'archer'
    ];
  else {
    let d = enemyDifficulty(),
      count = Math.min(Number(d.maxEnemyCount || 8), Number(d.baseEnemyCount
        || 4) + difficultyTier() * Number(d.extraEnemiesPerTier || 1)),
      h = cfg.game.enemyHealers || {},
      healerCount = Math.min(count, Math.max(0, rint(Number(h.minPerLevel || 0), Number(h.maxPerLevel ?? 2)))),
      healerSlots = new Set(shuffle([...Array(count).keys()]).slice(0, healerCount));
    for (let i = 0; i < count; i++)
      force.push(healerSlots.has(i) ? 'healer' : combatTypes[(i + level) % combatTypes.length]);
  }
  force.forEach((t, i) => spawnEnemyAt(t, t === 'healer' ? 'Crimson Healer ' + (i + 1)
    : pick(names) + ' ' + (i + 1), points[i]));
  let kingCount = current.id === 'gauntlet' ? 3 : 1;
  for (let i = 0; i < kingCount; i++) {
    let p = points[force.length + i] || (mapLayout?.terrainStyle === 'ridges' ? [14, 2 + i * 2]
      : [12 - i, 2 + i * 2]);
    spawnKing(p, block.id === 'blade' ? 2 : 0);
  }
  log('Enemy force: ' + force.length + ' units' + (current.id === 'gauntlet' ? ' and 3 Kings' : '') + '.');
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
  setTimeout(() => showLevelClear(k), 250);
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
