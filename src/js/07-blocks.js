/* Campaign blocks: scheduling, deployment, victory, and defeat. */

// Session-only token: a locked board might be either a victory or a defeat.
let blockClearStatus = null;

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

// Start every block, loaded save, and new game from the same set of fields.
function freshBlockState(baseId = 'structure') {
  return {
    baseId, waves: 0, turns: 0, ransDeployed: false, vipId: null, strongholdCaptured: false, kingWeakened: false, defeatedKings: [],
    recruited: false, omen: null, bonusMet: false, banners: [], lit: [], storm: [], crates: 0, struck: 0, enraged: 0, relicStock: null, shopDeal: null, restocks: 0, tavern: null
  };
}

// Reset per-block progress and choose the underlying trial type when entering the Gauntlet.
function configureBlockState() {
  const base = currentBlock();
  blockState = freshBlockState(base.id);
  if (base.id === 'gauntlet') {
    const choices = blockList().filter(b => b.id !== 'gauntlet');
    if (choices.length) blockState.baseId = pick(choices).id;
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
  resetBlockBonuses(vip);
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

// Name the real VIP in the objective text.
function blockObjective(fallback = 'Defeat the enemy.') {
  const objective = currentBlock().objective || fallback, vip = isShieldBlock() && vipUnit();
  if (!vip) return objective;
  if (/\bBryers\b/i.test(objective)) return objective.replace(/\bBryers\b/gi, () => vip.name);
  return objective + ' Keep ' + vip.name + ', the VIP, alive.';
}

// Find the tracked VIP even if the unit has fallen.
function vipUnit() {
  return blockState.vipId ? units.find(u => u.id === blockState.vipId) : null;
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

// Convert enemy base level into a zero-based difficulty tier.
function difficultyTier() {
  return Math.max(0, enemyBaseLevel() - 1);
}

// Read enemy difficulty and scaling settings or use built-in defaults.
function enemyDifficulty() {
  return cfg.game.enemyDifficulty || DEFAULT_CONFIG.game.enemyDifficulty;
}

// Build the map, deploy both sides, and recover survivors between blocks.
function startLevel(first = false) {
  blockClearStatus = null;
  cancelDeveloperAutoTimer();
  closeStoryScreens();
  clearBoardEffects();
  pendingBlasts = [];
  clearSelection();
  playerPhase = true;
  locked = false;
  currentKing = null;
  configureBlockState();
  sizeBattlefield(WORLD_WIDTH, WORLD_HEIGHT);
  generateMapLayout();
  applyBlockMapFeatures();
  prepareSettlementLoot();
  const blues = alive('blue').filter(u => !u.isVip), starts = deploymentPoints('blue');
  const recovery = Number(cfg.game.betweenBlockHeal ?? .5);
  blues.forEach((u, i) => {
    [u.x, u.y] = starts[i] || [0, 0];
    resetBlockBonuses(u);
    if (!first) u.hp = Math.min(unitMaxHp(u), u.hp + Math.ceil(unitMaxHp(u) * recovery));
  });
  if (isShieldBlock()) createVip();
  spawnEnemies();
  setupBlockRules();
  log('<b>Block ' + blockNumber() + ': ' + escapeHtml(currentBlock().name) + '.</b> ' + escapeHtml(blockObjective()));
  showBlockStart();
  updateUI();
  draw();
  if (blues.length) centerBattlefield(blues[0], false);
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
  const wave = ++blockState.waves, count = (wave === 1 ? 6 : 3 + wave) + difficultyTier();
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
    const drilled = ['warrior', 'heavyInfantry', 'knight', 'archer', 'healer', 'warrior', 'heavyInfantry', 'knight', 'archer'];
    const extra = difficultyTier() * Number(enemyDifficulty().extraEnemiesPerTier ?? 2);
    return [...drilled, ...Array.from({ length: Math.min(8, extra) }, (_, i) => drilled[i])];
  }
  const types = Object.keys(cfg.units).filter(t => t !== 'healer');
  const d = enemyDifficulty(), h = cfg.game.enemyHealers || {};
  const floor = Math.max(0, 8 - kingCount);
  const whole = (value, fallback) => Number.isFinite(Number(value)) && value != null
    ? Math.floor(Number(value)) : fallback;
  const base = Math.max(floor, whole(d.baseEnemyCount, 7));
  const cap = clamp(whole(d.maxEnemyCount, 16), floor, 30);
  const extra = Math.max(0, whole(d.extraEnemiesPerTier, 2));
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
  const deploy = (count, point, post, atBase = false) => {
    for (let i = 0; i < count && troops.length; i++) {
      const unit = spawnEnemyAt(troops.shift(), enemyPodTile(point, atBase));
      if (unit && post) unit.post = post;
    }
  };
  // Guards stay with the King and the garrison holds the base until the fight reaches them.
  deploy(2 + Math.min(2, difficultyTier()), king || anchors.king, 'guard');
  deploy(Math.max(0, Math.min(rint(2, 3) + Math.min(2, difficultyTier()), troops.length - 1)), garrison, 'garrison', true);
  if (gauntlet) {
    spawnKing(enemyPodTile(anchors.southBase), boost);
    spawnKing(enemyPodTile(anchors.reserve), boost);
  }
  deploy(Math.min(3 + Math.min(2, difficultyTier()), troops.length), anchors.patrol);
  deploy(troops.length, anchors.reserve, 'garrison');
}

// Draw a defeat quote from configured messages or instructor dialogue.
function randomDefeatMessage() {
  let messages = Array.isArray(cfg.roster?.defeatMessages) ? cfg.roster.defeatMessages : [];
  if (!messages.length)
    messages = (cfg.roster?.instructors || []).map(i => i?.defeatDialogue).filter(Boolean);
  return String(pick(messages) || 'The enemy has fallen.');
}

// Lock the board once, then show the victory screens after the last fight has played out.
function finishBlock() {
  if (locked) return;
  locked = true;
  cancelDeveloperAutoTimer();
  run.cleared++;
  finishBonusGoal();
  const result = blockClearStatus = { block: blockState, ready: false };
  presentationIdle().then(() => sleep(350)).then(() => {
    if (blockClearStatus === result && blockState === result.block && locked) showLevelClear();
  });
}

// Apply the scheduled block's win condition for Kings, waves, VIP survival, or capture.
function checkBlockVictory() {
  if (locked || !mapLayout) return;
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

// Record the fallen King's quote once for the victory screen.
function kingDefeated(king) {
  blockState.defeatedKings ||= [];
  if (blockState.defeatedKings.some(entry => entry.id === king.id)) return;
  const message = randomDefeatMessage();
  blockState.defeatedKings.push({ id: king.id, name: king.name || 'King', portrait: portraitIndex(king), message });
  lastWords.push({ speaker: { ...king }, text: message });
  enrageKings();
}

// Name the block that follows this one.
function nextBlock() {
  const list = blockList();
  return list.length ? list[level % list.length] : currentBlock();
}

// Settle the block's rewards once and open the victory screens.
function showLevelClear() {
  const result = blockClearStatus;
  if (!locked || result?.block !== blockState || result.ready) return;
  result.rescuedName = recruitRescuedVip()?.name;
  result.illusionLoot = resolveBlockIllusions();
  if (isIllusion(inspected)) inspected = null;
  result.gold = blockGoldRewards();
  setPartyGold(partyGold() + result.gold.reduce((sum, entry) => sum + entry.amount, 0));
  result.cards = { hand: dealCards(omenReward('rarity', 'common')), picksLeft: omenReward('cardPicks', 1), rerolls: 0, taken: [] };
  result.items = { rewards: rollVictoryRewards(omenReward('itemOptions', 3)), picksLeft: omenReward('itemPicks', 1), selected: null, recipient: null };
  result.step = 'report';
  result.resolved = false;
  result.ready = true;
  draw();
  renderVictoryScreen(true);
  scheduleDeveloperAutoPlay();
}

// Itemize gold so the report can explain it.
function blockGoldRewards() {
  const list = [{ label: 'Block cleared', amount: 100 * enemyBaseLevel() }];
  if (blockState.bonusMet) list.push({ label: 'Bonus goal', amount: bonusGold() });
  if (omenReward('gold')) list.push({ label: 'Omen: ' + currentOmen().name, amount: omenReward('gold') });
  if (runBonus('goldPerBlock')) list.push({ label: 'Royal Stipend', amount: runBonus('goldPerBlock') });
  return list;
}

// Advance only after the current victory's reward decision is resolved.
function nextLevel() {
  if (!locked || blockClearStatus?.block !== blockState || !blockClearStatus.ready || !blockClearStatus.resolved) return false;
  level++;
  units = units.filter(u => u.team === 'blue' && !u.isVip && !isIllusion(u));
  dismissVictory();
  startLevel(false);
  return true;
}

// End the run if the protected VIP falls or no blue units remain alive.
function checkRunEnd() {
  if (locked || !mapLayout) return;
  const vip = vipUnit(), vipLost = vip?.isVip && vip.dead;
  if (!vipLost && alive('blue').some(u => !isIllusion(u))) return;
  locked = true;
  cancelDeveloperAutoTimer();
  log('<b>' + (vipLost ? escapeHtml(vip.name) + ' has fallen.' : 'The whole company has fallen.') + ' The run is over.</b>');
  const ended = blockState;
  presentationIdle().then(() => sleep(350)).then(() => { if (blockState === ended && locked) showScoreScreen(); });
}

// Use the same within-round block numbering as the Developer Tools selector.
function deathBlockLabel(savedLevel) {
  const n = Number(savedLevel);
  return Number.isSafeInteger(n) && n > 0
    ? 'Block ' + blockPositionInRound(n) + ' - Round ' + currentBlockCycle(n) : '\u2014';
}

// Total points from cleared blocks, kills, damage, and surviving unit levels.
function score() {
  return run.cleared * 1000 + run.kills * 100 + run.damage + alive('blue').filter(u => !isIllusion(u)).reduce((n, u) => n + u.level * 25, 0);
}
