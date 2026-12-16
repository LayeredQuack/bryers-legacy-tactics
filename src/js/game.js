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
  run = { kills: 0, damage: 0, cleared: 0, gold: startingGold() },
  instructorPool = [],
  configSource = 'embedded roster',
  nextUnitCursor = -1,
  actionUnit = null,
  tradeUnit = null,
  tradeUsed = false,
  moveOrigin = null,
  healingMode = false,
  teleportMode = false,
  combatEffects = [],
  effectsFrame = 0,
  settlementLoot = {},
  mapLayout = null,
  blockState = {
    baseId: 'structure',
    waves: 0,
    turns: 0,
    vipId: null,
    strongholdCaptured: false,
    defeatedKings: []
  };
const starts = [
  [1, 1],
  [1, 3],
  [1, 5],
  [1, 7],
  [1, 9],
  [2, 2],
  [2, 4],
  [2, 6],
  [2, 8],
  [3, 9],
  [3, 1],
  [3, 3],
  [3, 5],
  [3, 7],
  [3, 8],
  [2, 9]
];

// Read the scenario's water-passability flag; tile traversal is handled by the map module.
function isWaterPassable() {
  return !!activeBlock().waterPassable;
}

// Build the cache key for one settlement's reward on this level.
function settlementLootKey(s) {
  return level + ':' + s.id;
}

// Reset campaign state, build the starting roster, and start the first configured block.
function newGame() {
  combatEffects = [];
  mapLayout = null;
  units = [];
  visited = new Set();
  destroyedSites = new Set();
  settlementLoot = {};
  run = { kills: 0, damage: 0, cleared: 0, gold: startingGold() };
  level = cfg.game.startingLevel;
  locked = false;
  instructorPool = [];
  selected = null;
  inspected = null;
  nextUnitCursor = -1;
  healingMode = false;
  moveOrigin = null;
  closeActionMenu();
  closeTradePanel();
  createRoster();
  startLevel(true);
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

// Check whether the unit stands on an intact, unvisited site eligible for a loot visit.
function canVisitSite(u) {
  let s = siteAt(u.x, u.y);
  return !!(s && s.kind !== 'fortress' && s.kind !== 'stronghold' && s.kind !== 'shop' && s.kind !== 'tavern'
    && !isDestroyed(s) && !visited.has(siteKey(s)));
}

// Check whether the unit stands on an intact shop or tavern.
function canShopSite(u) {
  let s = siteAt(u.x, u.y);
  return !!(s && (s.kind === 'shop' || s.kind === 'tavern') && !isDestroyed(s));
}

// Hide the unit action controls and clear the associated acting unit.
function closeActionMenu() {
  hideUnitActions();
  actionUnit = null;
}

// Select and inspect an eligible blue unit, reset targeting modes, and render its actions.
function openActionMenu(u) {
  if (!u || u.dead || u.team !== 'blue') {
    return;
  }
  healingMode = false;
  teleportMode = false;
  actionUnit = u;
  selected = u;
  inspected = u;
  renderUnitActions(u);
}

// Close the action menu and prompt for an enemy target without spending the action yet.
function chooseAttack() {
  let u = actionUnit;
  if (!u) return;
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
  if (!u || !isHealer(u)) return;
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
  if (!u || !hasItemAbility(u, 'teleportToFriendly')) return;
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
  let landing = teleportLanding(u, target);
  if (!landing) {
    log('No open tile beside ' + target.name + ' for ' + u.name + ' to teleport to.');
    return;
  }
  u.x = landing[0];
  u.y = landing[1];
  u.hasMoved = true;
  u.hasPerformedAction = true;
  teleportMode = false;
  moveOrigin = null;
  selected = null;
  inspected = u;
  closeActionMenu();
  log('<b>' + u.name + '</b> teleports beside ' + target.name + '.');
  updateUI();
  draw();
}

// Restore an ally's HP, spend the healer's action, and update the log and board.
function healUnit(healer, target) {
  let amount = healingPower(healer), before = target.hp;
  target.hp = Math.min(maxHitPoints(target), target.hp + amount);
  let restored = target.hp - before;
  queueHealEffect(healer, target, restored);
  healer.hasPerformedAction = true;
  moveOrigin = null;
  healingMode = false;
  selected = null;
  reachable = [];
  inspected = healer;
  closeActionMenu();
  closeTradePanel();
  log('<b>' + healer.name + '</b> heals ' + target.name + ' for <b>' + restored + '</b> HP.');
  updateUI();
  draw();
}

// Visit the eligible site under the acting unit and spend the action.
function chooseVisit() {
  healingMode = false;
  let u = actionUnit;
  if (!u || !canVisitSite(u)) return;
  let s = siteAt(u.x, u.y);
  closeActionMenu();
  visitSite(u, s);
  u.hasPerformedAction = true;
  moveOrigin = null;
  selected = null;
  inspected = u;
  updateUI();
  draw();
}

// End the selected blue unit's action without taking another step.
function chooseWait() {
  healingMode = false;
  let u = actionUnit || selected;
  if (!u) return;
  closeActionMenu();
  u.hasPerformedAction = true;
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
  if (selected && selected.team === 'blue' && !selected.hasPerformedAction)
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
  if (!u) return;
  let friends = adjacentFriends(u);
  if (!friends.length) {
    openActionMenu(u);
    return;
  }
  closeActionMenu();
  tradeUnit = u;
  tradeUsed = false;
  showTradePanel(friends);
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
  if (!source || !destination || !key) return;
  let entry = tradeEntry(source, key);
  if (!entry) return;
  if ((destination.bag || []).length >= bagCapacity()) {
    log(destination.name + ' cannot receive ' + entry.item.name + '; the bag is full (' + bagCapacity()
      + ' items).');
    return;
  }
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

// Spend the unit's action if items moved; otherwise cancel without spending it.
function finishTrade() {
  healingMode = false;
  let u = tradeUnit;
  if (!u) return;
  if (!tradeUsed) {
    cancelTrade();
    return;
  }
  closeTradePanel();
  u.hasPerformedAction = true;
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
  let u = tradeUnit;
  let moved = tradeUsed;
  closeTradePanel();
  if (u && !moved && !u.hasPerformedAction) {
    openActionMenu(u);
    selected = u;
    inspected = u;
    log(u.name + ' cancels the trade and keeps the post-move action.');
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
  if (!u || !site || !canShopSite(u)) return;
  closeActionMenu();
  closeTradePanel();
  u.hasPerformedAction = true;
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
}

// Clear active selection and targeting but keep the last unit available for inspection.
function unselectCurrentUnit() {
  if (locked) return;
  let prior = selected || actionUnit;
  healingMode = false;
  teleportMode = false;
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
  if (!playerPhase || locked) return;
  closeActionMenu();
  closeTradePanel();
  moveOrigin = null;
  let all = alive('blue'),
    ready = all.filter(u => !u.hasMoved && !u.hasPerformedAction);
  if (!ready.length) {
    updateUI();
    return;
  }
  let current = selected && ready.includes(selected) ? ready.indexOf(selected) : -1,
    chosen = ready[(current + 1) % ready.length];
  selected = chosen;
  inspected = chosen;
  reachable = getReach(chosen);
  nextUnitCursor = all.indexOf(chosen);
  updateUI();
  draw();
}

initInput();
loadConfig();
// Redraw when the atlas finishes loading if a battlefield is already active.
loadBoardSprites(() => {
  if (mapLayout)
    draw();
});
