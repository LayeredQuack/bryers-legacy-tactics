'use strict';

// Shared campaign and UI state read by the modules in this classic script bundle.
let cfg = structuredClone(DEFAULT_CONFIG),
  units = [],
  selected = null,
  inspected = null,
  reachable = [],
  level = 1,
  playerPhase = true,
  locked = false,
  visited = new Set(),
  destroyedSites = new Set(),
  currentKing = null,
  run = { kills: 0, damage: 0, cleared: 0, gold: startingGold(), bloodlustClaimed: false },
  instructorPool = [],
  configSource = 'embedded roster',
  nextUnitCursor = -1,
  actionUnit = null,
  tradeUnit = null,
  tradeUsed = false,
  moveOrigin = null,
  healingMode = false,
  teleportMode = false,
  mirrorstepMode = false,
  grapnelMode = false,
  chainLightningMode = false,
  combatEffects = [],
  effectsFrame = 0,
  settlementLoot = {},
  mapLayout = null,
  blockState = {
    baseId: 'structure',
    waves: 0,
    turns: 0,
    ransDeployed: false,
    vipId: null,
    strongholdCaptured: false,
    defeatedKings: []
  };
// Read the scenario's water-passability flag; tile traversal is handled by the map module.
function isWaterPassable() {
  return !!activeBlock().waterPassable;
}

// Build the cache key for one settlement's reward on this level.
function settlementLootKey(s) {
  return level + ':' + s.id;
}

// Reset campaign state and start at the configured level or an explicit developer test block.
function newGame({ startingLevel = cfg.game.startingLevel, autoPlay = false } = {}) {
  setDeveloperAutoPlay(false);
  combatEffects = [];
  mapLayout = null;
  units = [];
  visited = new Set();
  destroyedSites = new Set();
  settlementLoot = {};
  run = { kills: 0, damage: 0, cleared: 0, gold: startingGold(), bloodlustClaimed: false };
  level = startingLevel;
  locked = false;
  instructorPool = [];
  selected = null;
  inspected = null;
  nextUnitCursor = -1;
  healingMode = false;
  moveOrigin = null;
  closeActionMenu();
  closeTradePanel();
  shopUnit = null;
  shopSite = null;
  hideShopPanel();
  createRoster();
  startLevel(true);
  if (autoPlay) setDeveloperAutoPlay(true);
}

// Return a shuffled copy using a Fisher–Yates pass, leaving the input list untouched.
function shuffle(list) {
  let copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    let j = rint(0, i);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Prepend an HTML message to the battle log so the newest entry appears first.
function log(s) {
  let d = document.getElementById('log');
  d.innerHTML = '<div class="logline">' + s + '</div>' + d.innerHTML;
}

// List living teammates one orthogonal step from the unit.
function adjacentFriends(u) {
  return alive(u.team).filter(v => v !== u && distance(u, v) === 1);
}

// Check whether the unit stands on an intact shop or tavern.
function canShopSite(u) {
  let s = siteAt(u.x, u.y);
  return !!(s && (s.kind === 'shop' || s.kind === 'tavern') && !isDestroyed(s));
}

// Extra actions reuse the ordinary controls. Track both the unit and the physical item's turn charge.
function bonusTurnKey() { return level + ':' + blockState.turns; }

function bonusActionAvailable(u) {
  const gear = u?.equipment;
  return !!(playerPhase && !locked && u?.team === 'blue' && !u.dead && u.hasPerformedAction && !u.hasPerformedBonusAction
    && !isIllusion(u) && !gear?.illusionCopy && itemStats(gear).bonusAction
    && gear.bonusActionUsedAt !== bonusTurnKey());
}

function canUnitAct(u) {
  return playerPhase && !locked && u?.team === 'blue' && !u.dead
    && (!u.hasPerformedAction || bonusActionAvailable(u));
}

function canUnitMove(u) {
  return canUnitAct(u) && (bonusActionAvailable(u) || !u.hasMoved);
}

function spendUnitAction(u) {
  if (u.hasPerformedAction) {
    u.hasPerformedBonusAction = true;
    if (itemStats(u.equipment).bonusAction) u.equipment.bonusActionUsedAt = bonusTurnKey();
  } else {
    u.hasPerformedAction = true;
  }
}

// Hide the unit action controls and clear the associated acting unit.
function closeActionMenu() {
  hideUnitActions();
  actionUnit = null;
}

// Select and inspect an eligible blue unit, reset targeting modes, and render its actions.
function openActionMenu(u) {
  if (!canUnitAct(u)) return;
  healingMode = false;
  teleportMode = false;
  mirrorstepMode = false;
  grapnelMode = false;
  chainLightningMode = false;
  actionUnit = u;
  selected = u;
  inspected = u;
  renderUnitActions(u);
}

// Close the action menu and prompt for an enemy target without spending the action yet.
function chooseAttack() {
  let u = actionUnit;
  if (!canUnitAct(u)) return;
  closeActionMenu();
  healingMode = false;
  selected = u;
  reachable = [];
  if (!enemiesInRange(u).length) {
    log('No enemy is in range for ' + u.name + '.');
  } else
    log('Choose a highlighted enemy to attack.');
  updateUI();
  draw();
}

// Enter healing target mode if a wounded ally is in range and highlight valid targets.
function chooseHeal() {
  let u = actionUnit;
  if (!canUnitAct(u) || !isHealer(u)) return;
  closeActionMenu();
  selected = u;
  reachable = [];
  healingMode = true;
  if (!woundedAlliesInHealRange(u).length) {
    healingMode = false;
    log('No wounded ally is in ' + u.name + '\'s healing range.');
  } else
    log('Choose a teal-highlighted ally for ' + u.name + ' to heal.');
  updateUI();
  draw();
}

// Find the first adjacent tile where the teleporting unit may legally land.
function teleportLanding(u, target) {
  let spots = [[target.x + 1, target.y], [target.x - 1, target.y], [target.x, target.y + 1], [target.x, target.y - 1]];
  return spots.find(p => traversableFor(u, p[0], p[1]) && openDestination(p[0], p[1], u)) || null;
}

// Enter ally-targeting mode if the acting unit has the teleport ability.
function chooseTeleport() {
  let u = actionUnit;
  if (!canUnitAct(u) || !hasItemAbility(u, 'teleportToFriendly')) return;
  closeActionMenu();
  healingMode = false;
  teleportMode = true;
  selected = u;
  reachable = [];
  log('Choose a friendly unit; ' + u.name + ' will teleport to an open adjacent tile.');
  updateUI();
  draw();
}

// Move beside the chosen ally and spend the unit's movement and action if a landing tile exists.
function teleportToAlly(u, target) {
  if (!canUnitAct(u) || !hasItemAbility(u, 'teleportToFriendly')) return;
  let landing = teleportLanding(u, target);
  if (!landing) {
    log('No open tile beside ' + target.name + ' for ' + u.name + ' to teleport to.');
    return;
  }
  u.x = landing[0];
  u.y = landing[1];
  u.hasMoved = true;
  spendUnitAction(u);
  teleportMode = false;
  moveOrigin = null;
  selected = null;
  inspected = u;
  closeActionMenu();
  log('<b>' + u.name + '</b> teleports beside ' + target.name + '.');
  updateUI();
  draw();
}

// The charge lives on the equipped item, so equipping or trading it cannot refresh it.
function relicCharged(u, id) {
  return u?.equipment?.id === id && !u.equipment.illusionCopy && u.equipment.activeRelicUsedAt !== level;
}

function canActivateRelic(u, id) {
  return canUnitAct(u) && relicCharged(u, id);
}

function spendRelic(u) {
  u.equipment.activeRelicUsedAt = level;
  u.hasMoved = true;
  spendUnitAction(u);
  mirrorstepMode = false;
  grapnelMode = false;
  moveOrigin = null;
  selected = null;
  inspected = u;
  reachable = [];
  closeActionMenu();
}

const MIRRORSTEP_RING = 'mirrorstep-ring';

function mirrorstepTargets(u) {
  if (!canActivateRelic(u, MIRRORSTEP_RING)) return [];
  return alive('blue').filter(v => v !== u && distance(u, v) <= 2
    && traversableFor(u, v.x, v.y) && traversableFor(v, u.x, u.y));
}

function chooseMirrorstep() {
  const u = actionUnit;
  if (!mirrorstepTargets(u).length) return false;
  closeActionMenu();
  selected = u;
  reachable = [];
  mirrorstepMode = true;
  log('Mirrorstep: choose a violet-highlighted ally. Press Esc to cancel.');
  updateUI();
  draw();
  return true;
}

function cancelMirrorstep() {
  if (!mirrorstepMode) return false;
  mirrorstepMode = false;
  if (canUnitAct(selected)) openActionMenu(selected);
  updateUI();
  draw();
  return true;
}

function mirrorstepSwap(u, ally) {
  if (!mirrorstepTargets(u).includes(ally)) return false;
  [u.x, u.y, ally.x, ally.y] = [ally.x, ally.y, u.x, u.y];
  spendRelic(u);
  log('<b>' + escapeHtml(u.name) + '</b> swaps tiles with <b>' + escapeHtml(ally.name) + '</b> using Mirrorstep Ring.');
  const captured = blockState.strongholdCaptured;
  captureStronghold(u);
  captureStronghold(ally);
  if (!captured && blockState.strongholdCaptured) checkBlockVictory();
  updateUI();
  draw();
  return true;
}

const GRAPNEL_BRACER = 'grapnel-bracer';

function grapnelLanding(unit, enemy) {
  if (enemy?.team !== 'red' || enemy.dead || unit.x !== enemy.x && unit.y !== enemy.y) return null;
  const steps = distance(unit, enemy);
  if (steps < 2 || steps > 3) return null;
  const x = enemy.x + Math.sign(unit.x - enemy.x), y = enemy.y + Math.sign(unit.y - enemy.y);
  return openDestination(x, y, enemy) ? [x, y] : null;
}

function grapnelTargets(unit) {
  return canActivateRelic(unit, GRAPNEL_BRACER) ? alive('red').filter(enemy => grapnelLanding(unit, enemy)) : [];
}

function chooseGrapnel() {
  const unit = actionUnit;
  if (!grapnelTargets(unit).length) return false;
  closeActionMenu();
  selected = unit;
  reachable = [];
  grapnelMode = true;
  log('Grapnel: choose a highlighted enemy in the same row or column. Press Esc to cancel.');
  updateUI();
  draw();
  return true;
}

function cancelGrapnel() {
  if (!grapnelMode) return false;
  grapnelMode = false;
  if (canUnitAct(selected)) {
    openActionMenu(selected);
    reachable = canUnitMove(selected) ? getReach(selected) : [];
  }
  updateUI();
  draw();
  return true;
}

function grapnelPull(unit, enemy) {
  if (!canActivateRelic(unit, GRAPNEL_BRACER)) return false;
  const landing = grapnelLanding(unit, enemy);
  if (!landing) return false;
  [enemy.x, enemy.y] = landing;
  spendRelic(unit);
  log('<b>' + escapeHtml(unit.name) + '</b> pulls <b>' + escapeHtml(enemy.name) + '</b> one tile closer.');
  updateUI();
  draw();
  return true;
}

const CLOCK_OF_ILLUSION = 'clock-of-illusion';

function illusionLanding(u) {
  if (!canActivateRelic(u, CLOCK_OF_ILLUSION) || u.isVip || isIllusion(u)
    || units.some(v => v.illusionOwnerId === u.id)) return null;
  return mapSteps.map(([dx, dy]) => [u.x + dx, u.y + dy]).find(([x, y]) => openDestination(x, y, u)) || null;
}

function chooseIllusion() {
  const u = actionUnit, landing = illusionLanding(u);
  if (!landing) return false;
  const copyItem = item => item && !isBloodlustRing(item) ? { ...clone(item), illusionCopy: true } : null;
  const echo = {
    ...clone(u), id: 'illusion:' + u.id, illusionOwnerId: u.id, name: u.name + ' (Illusion)',
    exp: 0, kills: 0, damageDealt: 0, isVip: false, deathLevel: null,
    weapon: copyItem(u.weapon), equipment: copyItem(u.equipment), bag: (u.bag || []).map(copyItem).filter(Boolean),
    hasMoved: true, hasPerformedAction: true
  };
  delete echo.bryersGeneration; // An illusion never counts as a living Bryers.
  [u.x, u.y] = landing;
  units.push(echo);
  spendRelic(u);
  log('<b>' + escapeHtml(u.name) + '</b> leaves an illusion and blinks to (' + u.x + ', ' + u.y
    + '). The illusion can act next Player Phase.');
  const captured = blockState.strongholdCaptured;
  captureStronghold(u);
  if (!captured && blockState.strongholdCaptured) checkBlockVictory();
  updateUI();
  draw();
  return true;
}

// Select only the initial enemy; follow-up targets are chosen by the spell.
function chooseChainLightning() {
  const caster = actionUnit;
  if (!chainLightningTargets(caster).length) return false;
  closeActionMenu();
  selected = caster;
  reachable = [];
  chainLightningMode = true;
  log('Chain Lightning: choose a highlighted enemy within 3 tiles. Press Esc to cancel.');
  updateUI();
  draw();
  return true;
}

function cancelChainLightning() {
  if (!chainLightningMode) return false;
  chainLightningMode = false;
  if (canUnitAct(selected)) {
    openActionMenu(selected);
    reachable = canUnitMove(selected) ? getReach(selected) : [];
  }
  updateUI();
  draw();
  return true;
}

// Reconcile genuine bag loot before the victory draft checks bag space. Phantom items vanish.
function resolveBlockIllusions() {
  const recovered = [], lost = [];
  for (const echo of alive('blue').filter(isIllusion)) {
    const owner = illusionOwner(echo);
    for (const item of echo.bag.filter(item => !item.illusionCopy)) {
      if (owner && !owner.dead && addToBag(owner, item, 'the fading illusion')) recovered.push(item.name);
      else lost.push(item.name);
    }
    for (const item of [echo.weapon, echo.equipment])
      if (item && !item.illusionCopy) lost.push(item.name);
    log('<b>' + escapeHtml(echo.name) + '</b> fades at the end of the block.');
  }
  units = units.filter(u => !isIllusion(u));
  return { recovered, lost };
}

// Restore an ally's HP, spend the healer's action, and update the log and board.
function healUnit(healer, target) {
  if (!canUnitAct(healer) || !target || target.dead || target.team !== healer.team || target === healer
    || target.hp >= maxHitPoints(target) || !healRangeCanHit(healer, target)) return;
  spendUnitAction(healer);
  applyHealing(healer, target);
  moveOrigin = null;
  healingMode = false;
  selected = null;
  reachable = [];
  inspected = healer;
  closeActionMenu();
  closeTradePanel();
  updateUI();
  draw();
}

// Keep the action and undo available when the visit cannot be completed.
function chooseVisit() {
  const unit = actionUnit;
  if (!canUnitAct(unit)) return false;
  const site = siteAt(unit.x, unit.y);
  if (!visitSite(unit, site)) {
    renderUnitActions(unit, canVisitSite(site)
      ? 'Reward unclaimed: the bag is full or already contains that item. Your action is still available.'
      : 'This tile has no unclaimed settlement visit.');
    return false;
  }
  healingMode = false;
  closeActionMenu();
  spendUnitAction(unit);
  moveOrigin = null;
  selected = null;
  reachable = [];
  inspected = unit;
  updateUI();
  draw();
  return true;
}

// End the selected blue unit's action without taking another step.
function chooseWait() {
  healingMode = false;
  let u = actionUnit || selected;
  if (!canUnitAct(u)) return;
  closeActionMenu();
  spendUnitAction(u);
  moveOrigin = null;
  selected = null;
  inspected = u;
  reachable = [];
  log(u.name + ' waits.');
  updateUI();
  draw();
}

// Return an unspent unit to its saved pre-move tile and restore its movement options.
function chooseUndo() {
  healingMode = false;
  let u = actionUnit || selected, origin = moveOrigin;
  if (!u || !origin || origin.unit !== u || u.hasPerformedAction) return;
  u.x = origin.x;
  u.y = origin.y;
  u.hasMoved = false;
  moveOrigin = null;
  closeActionMenu();
  closeTradePanel();
  selected = u;
  inspected = u;
  reachable = getReach(u);
  log(u.name + ' returns to the original position.');
  updateUI();
  draw();
}

// Use the wait action only when the current selection is a blue unit with an action left.
function waitSelected() {
  if (canUnitAct(selected))
    chooseWait();
}

// Hide trade controls and clear the temporary trade session state.
function closeTradePanel() {
  hideTradePanel();
  tradeUnit = null;
  tradeUsed = false;
}

// Start a trade with adjacent allies, or return to the action menu if there are none.
function openTrade() {
  let u = actionUnit;
  if (!canUnitAct(u)) return;
  let friends = adjacentFriends(u);
  if (!friends.length) {
    openActionMenu(u);
    return;
  }
  closeActionMenu();
  tradeUnit = u;
  tradeUsed = false;
  reachable = [];
  showTradePanel(friends);
  updateUI();
  draw();
}

// Find the living blue unit currently chosen as the trade partner.
function tradeTargetUnit() {
  let id = selectedTradeTargetId();
  return alive('blue').find(u => u.id === id) || null;
}

// Decode an inventory key into the item and its bag index or equipment slot.
function tradeEntry(unit, key) {
  let [area, raw] = String(key || '').split(':');
  if (area === 'bag') {
    let index = Number(raw), item = unit?.bag?.[index];
    return item ? { area, index, item } : null;
  }
  if (area === 'slot' && (raw === 'weapon' || raw === 'equipment')) {
    let item = unit?.[raw];
    return item ? { area: 'slot', slot: raw, item } : null;
  }
  return null;
}

// Move the chosen item into the recipient's bag when there is room and record the transfer.
function transferTrade(direction) {
  let source = direction === 'give' ? tradeUnit : tradeTargetUnit(),
    destination = direction === 'give' ? tradeTargetUnit() : tradeUnit,
    key = selectedTradeItemKey(direction);
  if (!source || !destination || !key || (!tradeUsed && !canUnitAct(tradeUnit))) return;
  let entry = tradeEntry(source, key);
  if (!entry || entry.item.illusionCopy) return;
  if (isBloodlustRing(entry.item) && isIllusion(destination)) {
    log('Illusions cannot carry the Ring of Bloodlust.');
    return;
  }
  if ((destination.bag || []).length >= bagCapacity()) {
    log(destination.name + ' cannot receive ' + entry.item.name + '; the bag is full (' + bagCapacity()
      + ' items).');
    return;
  }
  // Pay before moving gear, so trading away the Crown cannot duplicate its charge.
  if (!tradeUsed) spendUnitAction(tradeUnit);
  if (entry.area === 'bag')
    source.bag.splice(entry.index, 1);
  else
    source[entry.slot] = null;
  destination.bag = destination.bag || [];
  destination.bag.push(entry.item);
  tradeUsed = true;
  log(tradeUnit.name + ' trades ' + weaponIcon(entry.item) + ' <b>' + entry.item.name + '</b> with '
    + destination.name + '.');
  inspected = tradeUnit;
  renderTradePanel();
  updateUI();
  draw();
}

// The first transfer spends the action. Done closes the already-paid trade.
function finishTrade() {
  healingMode = false;
  let u = tradeUnit;
  if (!u) return;
  if (!tradeUsed) {
    cancelTrade();
    return;
  }
  closeTradePanel();
  moveOrigin = null;
  selected = null;
  inspected = u;
  reachable = [];
  log(u.name + ' completes the trade and ends the action.');
  updateUI();
  draw();
}

// Close the trade and restore the acting unit's menu if nothing moved and it can still act.
function cancelTrade() {
  healingMode = false;
  if (tradeUnit && tradeUsed) return finishTrade();
  const u = tradeUnit;
  closeTradePanel();
  if (canUnitAct(u)) {
    openActionMenu(u);
    reachable = canUnitMove(u) ? getReach(u) : [];
    log(u.name + ' cancels the trade and keeps the action.');
  }
  updateUI();
  draw();
}

// Clear the shop visit and refresh the board and sidebar.
function closeShopPanel() {
  hideShopPanel();
  shopUnit = null;
  shopSite = null;
  updateUI();
  draw();
}

// Spend the unit's action to open the eligible shop or tavern on its tile.
function openShop() {
  let u = actionUnit || selected, site = u && siteAt(u.x, u.y);
  if (!canUnitAct(u) || !site || !canShopSite(u)) return;
  spendUnitAction(u);
  closeActionMenu();
  closeTradePanel();
  moveOrigin = null;
  selected = null;
  inspected = u;
  shopUnit = u;
  shopSite = site;
  log('<b>' + u.name + '</b> visits ' + site.name + '.');
  renderShopPanel();
  updateUI();
  draw();
}

// Refresh the shared sidebar panes and header from current game state.
function updateUI() {
  renderTriangleInfo();
  renderRunHeader();
  renderTurnControls();
  renderSelectedUnit(selected || inspected);
  renderRunStatus();
  syncDeveloperTools();
}

// Clear active selection and targeting but keep the last unit available for inspection.
function unselectCurrentUnit() {
  if (locked || tradeUnit || shopUnit) return;
  let prior = selected || actionUnit;
  healingMode = false;
  teleportMode = false;
  mirrorstepMode = false;
  grapnelMode = false;
  chainLightningMode = false;
  closeActionMenu();
  closeTradePanel();
  selected = null;
  reachable = [];
  if (prior)
    inspected = prior;
  updateUI();
  draw();
}

// Cycle to the next living blue unit that can still move and act.
function nextMovableUnit() {
  if (!playerPhase || locked || tradeUnit || shopUnit) return;
  mirrorstepMode = false;
  grapnelMode = false;
  chainLightningMode = false;
  closeActionMenu();
  closeTradePanel();
  moveOrigin = null;
  let all = alive('blue'),
    ready = all.filter(canUnitMove);
  if (!ready.length) {
    updateUI();
    return;
  }
  let current = selected && ready.includes(selected) ? ready.indexOf(selected) : -1,
    chosen = ready[(current + 1) % ready.length];
  selected = chosen;
  inspected = chosen;
  if (bonusActionAvailable(chosen)) openActionMenu(chosen);
  reachable = getReach(chosen);
  nextUnitCursor = all.indexOf(chosen);
  centerBattlefield(chosen);
  updateUI();
  draw();
}

initDeveloperTools();
initInput();
loadConfig();
// Redraw when the atlas finishes loading if a battlefield is already active.
loadBoardSprites(() => {
  if (mapLayout)
    draw();
});
