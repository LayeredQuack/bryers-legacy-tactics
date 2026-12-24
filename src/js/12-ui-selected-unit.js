/* The side panel (unit, terrain, or mission), the command menu beside a unit, and the attack forecast. */

const meter = (value, max, tone = '') => '<span class="hpbar ' + tone + '"><i class="' + (value * 4 <= max ? 'low' : value * 2 <= max ? 'mid' : '')
  + '" style="width:' + hpShare(value, max) + '%"></i></span>';

function renderSelectedUnit(target) {
  const host = document.getElementById('unitPanel');
  if (!target || target.dead) host.innerHTML = missionInfo();
  else host.innerHTML = target.kind === 'tile' ? terrainInfo(target) : unitInfo(target);
}

// ---- Mission card ----

function objectiveItems() {
  return objectiveList().map(entry => '<li class="' + (entry.done ? 'done' : '') + '"><i aria-hidden="true">' + (entry.done ? '✔' : '') + '</i><span>' + escapeHtml(entry.text)
    + '</span>' + (entry.progress && !entry.done ? '<b>' + escapeHtml(entry.progress) + '</b>' : '') + '</li>').join('');
}

function bonusText() {
  const bonus = blockText(currentBlock(), 'bonus');
  return bonus ? '<p class="bonus ' + (blockState.bonusMet ? 'done' : '') + '"><b>Bonus</b> ' + escapeHtml(bonus.text)
    + '<em>' + (blockState.bonusMet ? '✔ +' + bonusGold() + 'g' : [bonusProgress(), '+' + bonusGold() + 'g'].filter(Boolean).join(' · ')) + '</em></p>' : '';
}

function ruleCards() {
  return blockRules().map(rule => '<div class="rule"><b>' + escapeHtml(rule.name) + '</b><p>' + escapeHtml(rule.text) + '</p></div>').join('');
}

function missionInfo() {
  const omen = currentOmen(), turns = turnsUntilReinforcements();
  return '<h2 class="panel-title">Mission</h2><ul class="objectives">' + objectiveItems() + '</ul>' + bonusText() + ruleCards()
    + (omen ? '<div class="rule omen"><b>Omen: ' + escapeHtml(omen.name) + '</b><p>' + escapeHtml(omen.text) + ' <em>' + escapeHtml(omen.reward) + '</em></p></div>' : '')
    + (turns === null ? '' : '<p class="warning">' + (turns ? 'The King calls for reinforcements in <b>' + turns + (turns === 1 ? ' turn' : ' turns') + '</b>.' : 'Reinforcements arrive after this turn!') + '</p>')
    + '<p class="hint">Click one of your units to move it. Click an enemy to see its reach.</p>';
}

// ---- Terrain ----

const TERRAIN_INFO = Object.freeze({
  G: ['Open Ground', 'Easy walking, no cover.'], F: ['Forest', 'Units here take 1 less damage.'], B: ['Bridge', 'Anyone can cross here.'],
  M: ['Mountain', 'Only units with climbing gear can enter. Only ranged attacks can hit them.'], W: ['Water', 'Only units with a water relic can cross.']
});
const SITE_INFO = Object.freeze({
  town: 'Visit once for a gift.', castle: 'Visit once for a gift. Units here take less damage.', shop: 'Buy and sell gear with party gold.', tavern: 'Hire one recruit per block.',
  fortress: 'An enemy base. Strong cover.', stronghold: 'Move onto this tile to capture it.', beacon: 'End a move here to light it.', crate: 'End a move here to open it. Enemies smash it.'
});

function terrainInfo({ x, y }) {
  const [name, text] = TERRAIN_INFO[tile(x, y)] || TERRAIN_INFO.G, site = siteAt(x, y), ruined = isDestroyed(site), guard = terrainDefense({ x, y });
  const rows = '<li><span>Cover</span><b>' + (guard ? '−' + guard + ' damage taken' : 'None') + '</b></li>'
    + (isSettlement(site) ? '<li><span>Shelter</span><b>+' + Math.round(settlementTurnHealFraction() * 100) + '% HP each turn</b></li>' : '')
    + (site && VISITABLE_SITES.includes(site.kind) ? '<li><span>Gift</span><b>' + (ruined ? 'Lost' : canVisitSite(site) ? 'Waiting' : 'Claimed') + '</b></li>' : '');
  return '<h2 class="panel-title">' + escapeHtml(site ? site.name : name) + '</h2><p>' + escapeHtml(ruined ? 'In ruins. No benefits remain.' : site ? SITE_INFO[site.kind] || text : text)
    + '</p><ul class="facts">' + rows + '</ul>' + (site ? '<p class="hint">' + name + '</p>' : '');
}

// ---- Units ----

function rangeText(u) {
  const near = isHealer(u) ? Number(stat(u.type).healMinRange ?? 1) : effectiveMinRange(u), far = isHealer(u) ? effectiveHealRange(u) : effectiveMaxRange(u);
  return near === far ? String(far) : near + '–' + far;
}

// Everything temporary that is changing this unit right now.
function unitTags(u) {
  const tags = [], affix = eliteAffix(u), add = (when, label, text, tone = '') => { if (when) tags.push('<span class="tag ' + tone + '" title="' + escapeHtml(text) + '">' + escapeHtml(label) + '</span>'); };
  add(u.isKing, 'King', 'Defeat the King to win most blocks.', 'gold');
  add(u.isVip, 'VIP', 'If this unit falls, the run is over.', 'green');
  add(u.captain, 'Captain', 'Enemies within ' + CAPTAIN_RANGE + ' tiles deal +' + captainAura() + ' damage. The King takes half damage while a Captain lives.', 'gold');
  add(affix, affix?.name || '', (affix?.text || '') + ' Bounty: ' + Number(cfg.game.eliteEnemies?.bountyGold || 0) + ' gold.', 'violet');
  add(isIllusion(u), 'Illusion', 'Deals half damage and fades after the block.', 'violet');
  add(kingShielded(u), 'Shielded', 'Takes half damage while a Captain lives.');
  add(u.inspired, 'Inspired +' + u.inspired, 'Extra damage in the next fight.', 'green');
  add(u.momentum, 'Momentum +' + u.momentum, 'Extra damage for this block.', 'red');
  add(u.blockDamage, 'Wrath +' + u.blockDamage, 'Extra damage for this block.', 'red');
  add(phalanxGuard(u), 'Guarded −' + phalanxGuard(u), 'Heavy Infantry nearby reduce damage taken.');
  add(chargeBonus(u), 'Charge +' + chargeBonus(u), 'Extra damage for the distance covered this turn.', 'red');
  add(cantoAvailable(u), 'Canto', 'May still move.', 'green');
  return tags.length ? '<div class="tags">' + tags.join('') + '</div>' : '';
}

function gearRow(item, label) {
  return '<div class="gear' + (item ? '' : ' empty') + '">' + itemIcon(item) + '<div><small>' + label + '</small><b>' + escapeHtml(item?.name || 'None') + '</b>'
    + (item ? '<span>' + escapeHtml(itemEffects(item)) + '</span>' : '') + '</div></div>';
}

function bagRow(u, item, i) {
  const equip = weaponCanEquip(u, item) || equipmentCanEquip(u, item), usable = itemType(item) === 'consumable', issue = usable ? consumableIssue(u, item) : '';
  const busy = tradeUnit || shopUnit || locked || !playerPhase;
  const button = usable ? '<button type="button" class="small" data-action="bag-use" data-index="' + i + '"' + (issue ? ' disabled title="' + escapeHtml(issue) + '"' : '') + '>Use</button>'
    : equip ? '<button type="button" class="small" data-action="bag-equip" data-index="' + i + '"' + (busy ? ' disabled' : '') + '>Equip</button>' : '<small class="cannot">Can’t equip</small>';
  return '<li class="gear">' + itemIcon(item) + '<div><b>' + escapeHtml(item.name) + (item.illusionCopy ? ' (copy)' : '') + '</b><span>' + escapeHtml(itemEffects(item)) + '</span></div>' + button + '</li>';
}

function unitInfo(u) {
  const max = maxHitPoints(u), healer = isHealer(u), blue = u.team === 'blue', trait = classTrait(u.type), topLevel = u.level >= cfg.game.maxUnitLevel;
  const stats = [healer ? ['Heal', healingPower(u) >= 999 ? 'Full' : healingPower(u)] : ['Damage', damageText(damageRange(u))], ['Crit', percent(criticalChance(u))], ['Speed', effectiveSpeed(u)],
    ['Move', effectiveMove(u)], ['Range', rangeText(u)], ['Guard', signed(unitItemStats(u).defenseBonus + unitMods(u).defense + terrainDefense(u) - unitItemStats(u).damageTaken - unitMods(u).damageTaken)]];
  return '<div class="unit-head tone-' + unitPalette(u) + '">' + portraitHtml(u) + '<div><h2>' + escapeHtml(u.name) + (blue && !isIllusion(u) ? '<button type="button" class="rename" data-action="unit-rename" data-unit="' + escapeHtml(u.id) + '" title="Rename" aria-label="Rename ' + escapeHtml(u.name) + '"></button>' : '') + '</h2><p>Lv ' + u.level + ' ' + escapeHtml(stat(u.type).label) + '</p>'
    + '<div class="hp-line"><b>HP ' + u.hp + '<small>/' + max + '</small></b>' + meter(u.hp, max) + '</div>'
    + (blue ? '<div class="hp-line"><b>EXP ' + (topLevel ? 'MAX' : unitExperience(u) + '<small>/' + experienceToLevel(u.level) + '</small>') + '</b><span class="expbar"><i style="width:' + (topLevel ? 100 : hpShare(unitExperience(u), experienceToLevel(u.level))) + '%"></i></span></div>' : '')
    + '</div></div>' + unitTags(u)
    + '<ul class="stats">' + stats.map(([label, value]) => '<li><span>' + label + '</span><b>' + value + '</b></li>').join('') + '</ul>'
    + (trait.name ? '<p class="trait"><b>' + escapeHtml(trait.name) + '</b> ' + escapeHtml(trait.text) + '</p>' : '')
    + gearRow(u.weapon, weaponTypeLabel(u.weapon)) + (blue || u.equipment ? gearRow(u.equipment, 'Relic') : '') + (blue || u.horse ? gearRow(u.horse, 'Horse') : '')
    + (blue ? '<h3 class="bag-title">Bag <span>' + (u.bag || []).length + '/' + bagCapacity() + '</span></h3>'
      + (u.bag?.length ? '<ul class="bag">' + u.bag.map((item, i) => bagRow(u, item, i)).join('') + '</ul>' : '<p class="hint">Empty</p>') : '');
}

const UNIT_NAME_LIMIT = 18;

// Keep names readable and safe to put in the log and in save files.
function cleanUnitName(text) {
  return String(text).replace(/[<>&"]/g, '').replace(/\s+/g, ' ').trim().slice(0, UNIT_NAME_LIMIT).trim();
}

function renameUnit(u, text) {
  const name = cleanUnitName(text);
  if (!name || name === u.name || u.team !== 'blue' || isIllusion(u)) return false;
  u.portraitName ||= u.name;
  log('<b>' + escapeHtml(u.name) + '</b> will be known as <b>' + escapeHtml(name) + '</b>.');
  u.name = name;
  return true;
}

// Turn the name in the panel into a text box. Enter or clicking away saves; Escape keeps the old name.
function startRename(id, button) {
  const u = alive('blue').find(unit => unit.id === id), title = button?.closest('h2');
  if (!u || !title || boardBusy()) return;
  const input = Object.assign(document.createElement('input'), { type: 'text', value: u.name, maxLength: UNIT_NAME_LIMIT, className: 'rename-input' });
  let open = true;
  input.setAttribute('aria-label', 'New name');
  const close = save => {
    if (!open) return;
    open = false;
    if (save) renameUnit(u, input.value);
    if (blockStartPending()) renderBriefing();
    else updateUI();
  };
  input.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Enter' || event.key === 'Escape') {
      event.preventDefault();
      close(event.key === 'Enter');
    }
  });
  input.addEventListener('blur', () => close(true));
  title.replaceChildren(input);
  input.focus();
  input.select();
}

// ---- Command menu ----

const commandMenu = document.getElementById('commandMenu');

// List only what this unit can do from here, in the order players reach for.
function unitCommands(u) {
  const site = siteAt(u.x, u.y), list = [], add = (when, action, icon, label) => { if (when) list.push([action, icon, label]); };
  add(enemiesInRange(u).length, 'attack', itemSprite(u.weapon), 'Attack');
  add(woundedAlliesInHealRange(u).length, 'heal', itemSprite(u.weapon), 'Heal');
  add(chainLightningTargets(u).length, 'lightning', itemSprite(u.equipment), 'Chain Lightning');
  add(teleportTargets(u).length, 'teleport', itemSprite(u.equipment), 'Teleport');
  add(mirrorstepTargets(u).length, 'mirrorstep', itemSprite(u.equipment), 'Swap places');
  add(grapnelTargets(u).length, 'grapnel', itemSprite(u.equipment), 'Grapple');
  add(illusionLanding(u), 'illusion', itemSprite(u.equipment), 'Illusion');
  add(canVisitSite(site), 'visit', 'family-fortune', 'Visit');
  add(canShopSite(u), 'shop', 'family-fortune', site?.kind === 'tavern' ? 'Tavern' : 'Shop');
  add(adjacentFriends(u).length, 'trade', null, 'Trade');
  list.push(['wait', null, 'Wait']);
  add(moveOrigin?.unit === u, 'undo', null, 'Undo move');
  return list;
}

function renderUnitActions(u) {
  if (simulating) return;
  commandMenu.innerHTML = unitCommands(u).map(([action, icon, label]) => '<button type="button" role="menuitem" data-action="command-' + action + '">'
    + (icon ? iconSprite(icon) : '<span class="icon icon-none"></span>') + '<span>' + label + '</span></button>').join('');
  commandMenu.hidden = false;
  placeBoardPopups();
  if (!tileInView(u, 1)) centerBattlefield(u);
  if (!developerAutoPlay) commandMenu.querySelector('button').focus({ preventScroll: true });
}

function hideUnitActions() {
  if (!commandMenu.hidden && commandMenu.contains(document.activeElement)) boardViewport.focus({ preventScroll: true });
  commandMenu.hidden = true;
  commandMenu.replaceChildren();
}

// Keep the menu beside its unit, on whichever side has room.
function placeBoardPopups() {
  if (!actionUnit || commandMenu.hidden) return;
  const size = tileSize(), { offsetWidth: w, offsetHeight: h } = commandMenu, gap = 10;
  const viewLeft = boardViewport.scrollLeft, viewTop = boardViewport.scrollTop, right = (actionUnit.x + 1) * size + gap;
  const left = right + w <= viewLeft + boardViewport.clientWidth ? right : actionUnit.x * size - w - gap;
  commandMenu.style.left = Math.max(viewLeft + 4, left) + 'px';
  commandMenu.style.top = clamp((actionUnit.y + .5) * size - h / 2, viewTop + 4, Math.max(viewTop + 4, viewTop + boardViewport.clientHeight - h - 4)) + 'px';
}

// ---- Forecast ----

const forecastPanel = document.getElementById('forecast');

function forecastOpen() {
  return !forecastPanel.hidden;
}

function closeForecast() {
  if (forecastPanel.hidden) return false;
  forecastPanel.hidden = true;
  forecastPanel.replaceChildren();
  if (targeting) targeting.foe = null;
  return true;
}

// Show what the exchange will look like before the player commits.
function openForecast(u, foe) {
  if (simulating || !targeting) return false;
  if (targeting.foe === foe && forecastOpen()) return confirmForecast();
  targeting.foe = foe;
  const { attacker, defender } = forecastExchange(u, foe);
  faceToward(u, foe);
  const side = (p, opponent, className) => {
    const sure = p.hits && p.low * p.hits >= opponent.hp, likely = p.hits && !sure && p.high * p.hits >= opponent.hp, edge = p.triangle.state;
    return '<section class="fc-side ' + className + '"><header>' + unitSpriteHtml(p.unit, 2) + '<div><b>' + escapeHtml(p.unit.name) + '</b><small>Lv ' + p.unit.level + ' ' + escapeHtml(stat(p.unit.type).label) + '</small></div></header>'
      + '<p class="fc-weapon">' + itemIcon(p.unit.weapon) + '<span>' + escapeHtml(p.unit.weapon?.name || 'Unarmed') + '</span>' + (edge === 'neutral' ? '' : '<i class="tri ' + edge + '">' + (edge === 'advantage' ? '▲' : '▼') + '</i>') + '</p>'
      + '<dl><dt>HP</dt><dd>' + p.hp + '<small>/' + p.maxHp + '</small></dd><dt>Damage</dt><dd>' + (p.hits ? damageText(p) + (p.hits > 1 ? ' <em>×' + p.hits + '</em>' : '') : '—') + '</dd><dt>Crit</dt><dd>' + (p.hits ? percent(p.crit) : '—') + '</dd></dl>'
      + '<p class="fc-verdict">' + (sure ? 'Defeats the target' : likely ? 'Can defeat the target' : p.hits ? '' : 'Cannot counter') + '</p></section>';
  };
  const many = targeting.targets.length > 1;
  forecastPanel.innerHTML = '<div class="fc-sides">' + side(attacker, defender, 'fc-blue') + side(defender, attacker, 'fc-red') + '</div><div class="fc-actions">'
    + (many ? '<button type="button" class="small" data-action="forecast-next" title="Next target (Tab)">Next target</button>' : '')
    + '<button type="button" class="small" data-action="step-back">Back</button><button type="button" class="gold" data-action="forecast-confirm">Attack</button></div>';
  forecastPanel.hidden = false;
  if (!tileInView(foe, 1)) centerBattlefield(foe);
  forecastPanel.querySelector('.gold').focus({ preventScroll: true });
  draw();
  return true;
}

function confirmForecast() {
  if (!forecastOpen() || !targeting?.foe || boardBusy()) return false;
  const { unit, foe } = targeting;
  closeForecast();
  return attack(unit, foe);
}

function forecastNextTarget() {
  if (targeting?.kind !== 'attack') return false;
  const { targets, foe, unit } = targeting;
  return openForecast(unit, targets[(targets.indexOf(foe) + 1) % targets.length]);
}
