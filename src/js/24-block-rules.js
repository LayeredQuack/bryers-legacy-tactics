/* The special mechanic, bonus goal, and live objectives of each block.
 * currentBlock() is the scheduled block; activeBlock() is the rule set the Gauntlet borrows.
 */

const MAX_MOMENTUM = 5, MAX_BANNERS = 3, CAPTAIN_RANGE = 2, CRATE_GOLD = 100, STORM_GOAL = 3, TACTICS_TURNS = 7;

function ruleActive(id) {
  return activeBlock().id === id || currentBlock().id === id;
}

// Read a block's text, falling back to the built-in copy for configs saved before rules had names.
function blockText(block, key) {
  return block?.[key] ?? DEFAULT_CONFIG.game.blockSystem.blocks.find(entry => entry.id === block?.id)?.[key] ?? null;
}

function sitesOfKind(kind) {
  return mapSites().filter(site => site.kind === kind);
}

function unlitBeacons() {
  return sitesOfKind('beacon').filter(site => !(blockState.lit || []).includes(site.id));
}

function bannerCount() {
  return ruleActive('structure') ? Math.min(MAX_BANNERS, (blockState.banners || []).length) : 0;
}

function livingCaptains() {
  return ruleActive('tactics') ? alive('red').filter(u => u.captain) : [];
}

function captainAura() {
  return Math.min(3, enemyBaseLevel());
}

// Called for every stat lookup, so each branch stays cheap.
function addBlockRuleMods(mods, u) {
  const blue = u.team === 'blue';
  if (blue && ruleActive('structure')) mods.damage += bannerCount();
  if (blue && ruleActive('navigation')) mods.move -= unlitBeacons().length;
  if (!blue && ruleActive('tactics') && !u.captain
    && livingCaptains().some(captain => distance(captain, u) <= CAPTAIN_RANGE)) mods.damage += captainAura();
  if (!blue && u.isKing) {
    if (blockState.kingWeakened) mods.damage -= 2;
    if (blockState.enraged) {
      mods.damage += 2 * blockState.enraged;
      mods.move += blockState.enraged;
    }
  }
}

// The drilled force in Tactics shields its King until the Captains fall.
function kingShielded(u) {
  return !!u?.isKing && u.team === 'red' && livingCaptains().length > 0;
}

// The healthiest ally beside the VIP takes the blow, if there is one.
function vipBodyguard(vip) {
  if (!vip?.isVip) return null;
  return alive('blue').filter(u => u !== vip && !isIllusion(u) && distance(u, vip) === 1 && u.hp > 1)
    .sort((a, b) => b.hp - a.hp)[0] || null;
}

function gainMomentum(u) {
  const blade = ruleActive('blade') ? 1 : 0, moon = unitMods(u).bloodmoon ? 1 : 0;
  if (blade + moon) u.momentum = Math.min(MAX_MOMENTUM * (blade && moon ? 2 : 1), (u.momentum || 0) + blade + moon);
}

// Place the block's own map features and pick its Captains once both armies are on the field.
function setupBlockRules() {
  blockState.bonusMet = false;
  if (ruleActive('navigation')) {
    const mid = Math.floor(W / 2);
    for (const [name, y] of [['North Beacon', Math.round(H * .2)], ['South Beacon', Math.round(H * .8)]]) {
      const spot = nearestOpenTile({ x: mid - 3, y }, p => p.x < mid + 1 && p.x > deploymentColumn('blue') + 2);
      if (spot) addScenarioSite('beacon', name, spot.x, spot.y);
    }
  }
  if (ruleActive('tactics')) {
    const troops = alive('red').filter(u => !u.isKing && !isHealer(u));
    shuffle(troops).slice(0, 2 + (enemyBaseLevel() > 2 ? 1 : 0)).forEach(u => {
      u.captain = true;
      u.name = 'Capt. ' + u.name;
      if (enemyBaseLevel() > 1) u.weapon = enemySpawnWeapon({ ...u, isKing: true });
      u.maxHp = Math.ceil(u.maxHp * 1.15);
      u.hp = u.maxHp;
    });
  }
  if (ruleActive('sorcery')) markStorm();
  if (ruleActive('strategy') && !isGauntletBlock()) dropCrate();
}

function nearestOpenTile(anchor, allowed = () => true) {
  let best = null, steps = Infinity;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const d = distance({ x, y }, anchor);
      if (d < steps && mapCellIsFree(x, y) && tile(x, y) !== 'B' && allowed({ x, y })
        && !mapSites().some(site => isLargeSettlement(site.kind) && inSettlementPlaza(x, y, site))) {
        best = { x, y };
        steps = d;
      }
    }
  }
  return best;
}

// Choose the tiles for the next strike: near units on both sides, plus a little chaos.
function markStorm() {
  const marks = new Map(), count = 6 + 2 * enemyBaseLevel(), everyone = shuffle(alive());
  for (let i = 0; i < count * 4 && marks.size < count; i++) {
    const near = everyone[i % Math.max(1, everyone.length)];
    if (!near) break;
    const x = near.x + rint(-1, 1), y = near.y + rint(-1, 1);
    if (mapInBounds(x, y)) marks.set(x + ',' + y, [x, y]);
  }
  blockState.storm = [...marks.values()];
}

async function resolveStorm() {
  if (!ruleActive('sorcery') || !blockState.storm?.length) return;
  const strikes = blockState.storm;
  log('<b>Lightning strikes the runes!</b>');
  blockState.storm = [];
  for (const [x, y] of strikes) queueBoardEffect({ kind: 'bolt', x, y, duration: 420 });
  shakeBoard(6, 380);
  const damage = 5 + 2 * enemyBaseLevel();
  for (const [x, y] of strikes) {
    const u = at(x, y);
    if (!u) continue;
    if (u.team === 'red' && (blockState.struck = (blockState.struck || 0) + 1) >= STORM_GOAL) earnBonus('sorcery');
    hurtUnit(u, damage, 'the lightning storm');
  }
  settleBattlefield();
  await sleep(480);
  if (!locked) markStorm();
}

function dropCrate() {
  const anchor = { x: Math.floor(W / 2) + rint(-3, 2), y: rint(4, H - 5) }, spot = nearestOpenTile(anchor);
  if (!spot) return;
  const site = addScenarioSite('crate', 'Supply Crate', spot.x, spot.y);
  queueBoardEffect({ kind: 'drop', x: site.x, y: site.y, duration: 500 });
  log('<b>A supply crate</b> lands in the middle of the field.');
}

function removeSite(site) {
  mapLayout.sites = mapLayout.sites.filter(other => other !== site);
}

// Things that happen when a unit finishes a move on a special tile.
function arriveOnTile(u) {
  const site = siteAt(u.x, u.y);
  if (!site) return;
  if (site.kind === 'crate') {
    removeSite(site);
    if (u.team !== 'blue') return void log(escapeHtml(u.name) + ' smashes the supply crate.');
    const gold = CRATE_GOLD * enemyBaseLevel(), potion = allItems().filter(potionItem).filter(item => itemTierRank(item) <= weaponTierIndex()).pop();
    blockState.crates = (blockState.crates || 0) + 1;
    setPartyGold(partyGold() + gold);
    floatText(u, '+' + gold + 'g', '#ffe07a');
    log('<b>' + escapeHtml(u.name) + '</b> opens the supply crate: <b>' + gold + ' gold</b>.');
    if (potion) addToBag(u, potion, 'the supply crate');
    if (blockState.crates >= 2) earnBonus('strategy');
    return;
  }
  if (site.kind === 'beacon' && u.team === 'blue' && unlitBeacons().includes(site)) {
    (blockState.lit ||= []).push(site.id);
    log('<b>' + escapeHtml(u.name) + '</b> lights the ' + escapeHtml(site.name) + '. The snow eases: +1 Move for the party.');
    floatText(u, 'Beacon lit!', '#ffb648');
    if (!unlitBeacons().length) earnBonus('navigation');
  }
  if (site.kind === 'stronghold' && u.team === 'blue' && !blockState.strongholdCaptured) {
    blockState.strongholdCaptured = true;
    blockState.kingWeakened = true;
    log('<b>' + escapeHtml(u.name) + '</b> captures the Crimson Stronghold! The King loses 25% of his HP and 2 damage.');
    floatText(u, 'Captured!', '#ffe07a');
    for (const king of alive('red').filter(unit => unit.isKing)) king.hp = Math.max(1, king.hp - Math.ceil(king.maxHp * .25));
    if (blockState.turns < 8) earnBonus('blade');
    checkBlockVictory();
  }
}

// Visiting a town or castle in Structure raises a banner.
function raiseBanner(site) {
  if (!ruleActive('structure') || (blockState.banners || []).includes(site.id)) return;
  (blockState.banners ||= []).push(site.id);
  if (blockState.banners.length <= MAX_BANNERS) log('<b>A rally banner rises over ' + escapeHtml(site.name) + '!</b> The party deals +' + bannerCount() + ' damage.');
  if (blockState.banners.length >= MAX_BANNERS) earnBonus('structure');
}

// Royal Fury: called after a King falls while others still stand.
function enrageKings() {
  if (!isGauntletBlock() || !alive('red').some(u => u.isKing)) return;
  blockState.enraged = (blockState.enraged || 0) + 1;
  for (const u of alive('blue')) restoreHp(u, unitMaxHp(u) * .25, 'triumph');
  log('<b>A King has fallen.</b> The party rallies for 25% HP. The remaining Kings are furious!');
  shakeBoard(5, 300);
}

// Bonus goals that can only be judged once the block is won.
function finishBonusGoal() {
  const block = currentBlock(), vip = vipUnit();
  if (block.id === 'tactics' && blockState.turns < TACTICS_TURNS) earnBonus('tactics');
  if (block.id === 'shield' && vip && !vip.dead && vip.hp * 2 >= unitMaxHp(vip)) earnBonus('shield');
  if (block.id === 'gauntlet' && !units.some(u => u.team === 'blue' && u.dead && u.deathLevel === level && !isIllusion(u))) earnBonus('gauntlet');
}

function bonusGold() {
  return Number(blockText(currentBlock(), 'bonus')?.gold || 0) * enemyBaseLevel();
}

// Only the scheduled block's own goal pays; a rule borrowed by the Gauntlet does not.
function earnBonus(blockId) {
  if (blockState.bonusMet || currentBlock().id !== blockId) return;
  blockState.bonusMet = true;
  log('<b>Bonus goal complete:</b> ' + escapeHtml(blockText(currentBlock(), 'bonus')?.text || '') + ' (+' + bonusGold() + ' gold at victory).');
}

// The rules card shown on the briefing and in the HUD.
function blockRules() {
  const scheduled = currentBlock(), borrowed = activeBlock(), rules = [];
  const push = block => { const rule = blockText(block, 'rule'); if (rule) rules.push(rule); };
  push(scheduled);
  if (borrowed.id !== scheduled.id) push(borrowed);
  return rules;
}

function turnsUntilWave() {
  const every = Number(activeBlock().waveInterval || 3);
  return every - blockState.turns % every;
}

// Live checklist for the HUD: text, whether it is done, and optional progress.
function objectiveList() {
  const id = currentBlock().id, foes = alive('red'), kings = foes.filter(u => u.isKing), vip = vipUnit();
  const list = [], add = (text, done, progress = '') => list.push({ text, done, progress });
  const rout = () => add('Rout all enemies', !foes.length, foes.length + ' left');
  if (id === 'gauntlet') add('Defeat the three Kings', !kings.length, (3 - kings.length) + '/3');
  else if (id === 'strategy') {
    const waves = Number(activeBlock().waves || 3), more = blockState.waves < waves;
    add('Face every wave', !more, blockState.waves + '/' + waves + (more ? ' · next in ' + turnsUntilWave() : ''));
    rout();
  } else if (id === 'shield') {
    add('Protect ' + (vip?.name || 'the VIP'), false, vip ? vip.hp + '/' + unitMaxHp(vip) + ' HP' : '');
    rout();
  } else {
    if (id === 'blade') add('Capture the stronghold', !!blockState.strongholdCaptured);
    const king = kings[0] || currentKing;
    add('Defeat King ' + (king?.name || ''), !kings.length, kings.length ? kings[0].hp + '/' + kings[0].maxHp + ' HP' : '');
    if (id === 'blade') rout();
  }
  if (isGauntletBlock() && vip && !vip.dead) add('Protect ' + vip.name, false, vip.hp + '/' + unitMaxHp(vip) + ' HP');
  return list;
}

function bonusProgress() {
  switch (currentBlock().id) {
    case 'structure': return (blockState.banners || []).length + '/3';
    case 'navigation': return (blockState.lit || []).length + '/2';
    case 'sorcery': return Math.min(STORM_GOAL, blockState.struck || 0) + '/' + STORM_GOAL;
    case 'tactics': return 'turn ' + (blockState.turns + 1) + '/' + TACTICS_TURNS;
    case 'strategy': return (blockState.crates || 0) + '/2';
    case 'blade': return 'turn ' + (blockState.turns + 1) + '/8';
    default: return '';
  }
}
