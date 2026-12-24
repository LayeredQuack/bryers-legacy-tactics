/* Shared state, run setup, and the player's unit actions. */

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
  run = freshRun(),
  instructorPool = [],
  configSource = 'built-in configuration',
  nextUnitCursor = -1,
  actionUnit = null,
  tradeUnit = null,
  tradeUsed = false,
  moveOrigin = null,
  // The pending choice of a target: { kind, unit, targets, foe }. Null when nothing is being aimed.
  targeting = null,
  settlementLoot = {},
  mapLayout = null,
  blockState = freshBlockState();

function freshRun() {
  return { kills: 0, damage: 0, cleared: 0, gold: startingGold(), bloodlustClaimed: false, cards: [] };
}

function settlementLootKey(s) {
  return level + ':' + s.id;
}

// Reset campaign state and start at the configured level or an explicit developer test block.
function newGame({ startingLevel = cfg.game.startingLevel, autoPlay = false } = {}) {
  setDeveloperAutoPlay(false);
  mapLayout = null;
  units = [];
  visited = new Set();
  destroyedSites = new Set();
  settlementLoot = {};
  unitFacing.clear();
  run = freshRun();
  level = startingLevel;
  locked = false;
  instructorPool = [];
  inspected = null;
  nextUnitCursor = -1;
  shopUnit = null;
  shopSite = null;
  hideShopPanel();
  clearLog();
  createRoster();
  startLevel(true);
  if (autoPlay) setDeveloperAutoPlay(true);
}

// ---- Battle log ----

const LOG_LIMIT = 300;

// Prepend an HTML message to the battle log so the newest entry appears first.
function log(html) {
  if (simulating) return;
  const line = document.createElement('div'), host = document.getElementById('log');
  line.className = 'logline';
  line.innerHTML = html;
  host.prepend(line);
  while (host.childElementCount > LOG_LIMIT) host.lastElementChild.remove();
  document.getElementById('ticker').innerHTML = html;
}

function clearLog() {
  if (simulating) return;
  document.getElementById('log').replaceChildren();
}

// Log something the player asked for and must not miss, such as a failed save.
let noticeTimer = null;
function notify(html) {
  log(html);
  if (simulating) return;
  const notice = document.getElementById('notice');
  notice.innerHTML = html;
  notice.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 4200);
}

// ---- Who can act ----

function adjacentFriends(u) {
  return alive(u.team).filter(v => v !== u && distance(u, v) === 1);
}

function canShopSite(u) {
  const s = siteAt(u.x, u.y);
  return !!s && (s.kind === 'shop' || s.kind === 'tavern') && !isDestroyed(s);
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

// Canto: a Knight that has attacked may still move once.
function cantoAvailable(u) {
  return playerPhase && !locked && !!u?.cantoReady && !u.dead && !canUnitAct(u);
}

function canUnitMove(u) {
  return cantoAvailable(u) || canUnitAct(u) && (bonusActionAvailable(u) || !u.hasMoved);
}

function unitReady(u) {
  return canUnitAct(u) || cantoAvailable(u);
}

function spendUnitAction(u) {
  if (u.hasPerformedAction) {
    u.hasPerformedBonusAction = true;
    if (itemStats(u.equipment).bonusAction) u.equipment.bonusActionUsedAt = bonusTurnKey();
  } else {
    u.hasPerformedAction = true;
  }
}

// ---- Selection ----

// Drop every pending choice. The last unit stays visible in the side panel.
function clearSelection(show = null) {
  closeActionMenu();
  closeForecast();
  hideTradePanel();
  tradeUnit = null;
  tradeUsed = false;
  targeting = null;
  moveOrigin = null;
  selected = null;
  reachable = [];
  if (show) inspected = show;
}

// Pick up a unit: show where it can go and what it can hit.
function selectUnit(u) {
  clearSelection(u);
  selected = u;
  nextUnitCursor = alive('blue').indexOf(u);
  reachable = canUnitMove(u) ? getReach(u) : [];
  if (!canUnitMove(u) || !reachable.length) openActionMenu(u);
  updateUI();
  draw();
}

function inspectAt(x, y) {
  clearSelection(at(x, y) || { kind: 'tile', x, y });
  updateUI();
  draw();
}

// Refresh menus and highlights after gear or a potion changed what the unit can do.
function refreshActingUnit(u) {
  if (targeting) targeting = null;
  closeForecast();
  if (selected === u) {
    reachable = canUnitMove(u) ? getReach(u) : [];
    if (actionUnit === u) renderUnitActions(u);
  }
  inspected = u;
  updateUI();
  draw();
}

function openActionMenu(u) {
  if (!canUnitAct(u)) return;
  targeting = null;
  closeForecast();
  actionUnit = u;
  selected = u;
  inspected = u;
  renderUnitActions(u);
}

function closeActionMenu() {
  hideUnitActions();
  actionUnit = null;
}

// Walk the selected unit to a highlighted tile, then offer its actions.
async function moveSelectedTo(x, y) {
  const u = selected;
  if (!canUnitMove(u) || boardBusy() || !reachable.some(p => p[0] === x && p[1] === y)) return false;
  const bonus = bonusActionAvailable(u), canto = cantoAvailable(u), origin = { unit: u, x: u.x, y: u.y, tiles: u.movedTiles || 0 };
  const turnBlock = blockState, wasQuiet = !siteAt(x, y) || !['beacon', 'crate', 'stronghold'].includes(siteAt(x, y).kind);
  closeActionMenu();
  reachable = [];
  if (canto) u.cantoReady = false;
  const walk = walkUnit(u, x, y);
  updateUI();
  await walk;
  if (blockState !== turnBlock || u.dead) return false;
  if (canto || bonus) {
    if (bonus) spendUnitAction(u);
    clearSelection(u);
  } else {
    u.hasMoved = true;
    // Lighting a beacon or opening a crate cannot be taken back.
    moveOrigin = wasQuiet ? origin : null;
    if (!locked) openActionMenu(u);
  }
  updateUI();
  draw();
  return true;
}

// Step back once: forecast, then aiming, then the move, then the selection.
function stepBack() {
  if (boardBusy()) return false;
  if (tradeUnit) return void cancelTrade();
  if (shopUnit) return void closeShopPanel();
  const u = selected;
  if (closeForecast() && targeting) {
    // A move made only to preview an attack goes back with it.
    if (targeting.auto) return chooseUndo();
    if (targeting.targets.length > 1) {
      updateUI();
      draw();
      return true;
    }
  }
  if (targeting && u) {
    targeting = null;
    openActionMenu(u);
  } else if (actionUnit && moveOrigin) return chooseUndo();
  else if (selected || actionUnit) clearSelection(u || inspected);
  else return false;
  updateUI();
  draw();
  return true;
}

// Return an unspent unit to its saved pre-move tile and restore its movement options.
function chooseUndo() {
  const origin = moveOrigin, u = origin?.unit;
  if (!u || u.hasPerformedAction || boardBusy()) return false;
  [u.x, u.y] = [origin.x, origin.y];
  u.movedTiles = origin.tiles;
  u.hasMoved = false;
  selectUnit(u);
  return true;
}

function chooseWait() {
  const u = actionUnit || selected;
  if (!canUnitAct(u) || boardBusy()) return;
  spendUnitAction(u);
  clearSelection(u);
  updateUI();
  draw();
}

// Cycle to the next living blue unit that still has something to do.
function nextMovableUnit() {
  if (!playerPhase || locked || tradeUnit || shopUnit || boardBusy()) return;
  const all = alive('blue'), ready = all.filter(unitReady);
  if (!ready.length) return;
  const from = selected ? all.indexOf(selected) : nextUnitCursor;
  const chosen = ready.find(u => all.indexOf(u) > from) || ready[0];
  selectUnit(chosen);
  moveCursor(chosen.x, chosen.y);
  centerBattlefield(chosen);
}

// ---- Aiming ----

const MIRRORSTEP_RING = 'mirrorstep-ring', GRAPNEL_BRACER = 'grapnel-bracer', CLOCK_OF_ILLUSION = 'clock-of-illusion';

// Every action that needs a target works the same way: list legal targets, then act on the chosen one.
const TARGET_ACTIONS = {
  attack: { hint: 'Choose an enemy to attack.', color: 'attack', targets: enemiesInRange, act: (u, target) => openForecast(u, target) },
  heal: { hint: 'Choose an ally to heal.', color: 'heal', targets: woundedAlliesInHealRange, act: (u, target) => healUnit(u, target) },
  teleport: { hint: 'Choose an ally to teleport beside.', color: 'magic', targets: teleportTargets, act: (u, target) => teleportToAlly(u, target) },
  mirrorstep: { hint: 'Choose an ally to swap places with.', color: 'magic', targets: mirrorstepTargets, act: (u, target) => mirrorstepSwap(u, target) },
  grapnel: { hint: 'Choose an enemy to pull one tile closer.', color: 'attack', targets: grapnelTargets, act: (u, target) => grapnelPull(u, target) },
  lightning: { hint: 'Choose the first enemy the lightning strikes.', color: 'attack', targets: chainLightningTargets, act: (u, target) => castChainLightning(u, target) }
};

function chooseTarget(kind) {
  const u = actionUnit, action = TARGET_ACTIONS[kind];
  if (!canUnitAct(u) || !action || boardBusy()) return false;
  const targets = action.targets(u);
  if (!targets.length) return false;
  closeActionMenu();
  reachable = [];
  targeting = { kind, unit: u, targets, color: action.color, hint: action.hint };
  // With a single foe in range, go straight to the forecast.
  if (kind === 'attack' && targets.length === 1) openForecast(u, targets[0]);
  updateUI();
  draw();
  return true;
}

function resolveTarget(u) {
  if (!targeting?.targets.includes(u)) return false;
  return TARGET_ACTIONS[targeting.kind].act(targeting.unit, u);
}

// Clicking a foe in the red area walks to the best tile for the attack and shows the forecast.
function planPlayerAttack(u, foe) {
  if (!canUnitAct(u) || bonusActionAvailable(u)) return rangeCanHit(u, foe) ? { x: u.x, y: u.y } : null;
  const spots = [{ x: u.x, y: u.y }, ...reachable.map(([x, y]) => ({ x, y }))].filter(spot => rangeCanHit({ ...u, ...spot }, foe));
  const score = spot => (rangeCanHit(foe, { ...u, ...spot }) ? 0 : 4) + terrainDefense(spot) * 1.5
    + (u.type === 'knight' ? Math.min(6, distance(u, spot)) * .5 : -distance(u, spot) * .1);
  return spots.sort((a, b) => score(b) - score(a))[0] || null;
}

async function attackFromBestTile(foe) {
  const u = selected, spot = planPlayerAttack(u, foe);
  if (!spot || boardBusy()) return false;
  const moved = spot.x !== u.x || spot.y !== u.y;
  if (moved && !await moveSelectedTo(spot.x, spot.y)) return false;
  if (!canUnitAct(u) || foe.dead || !rangeCanHit(u, foe)) return false;
  closeActionMenu();
  reachable = [];
  targeting = { kind: 'attack', unit: u, targets: enemiesInRange(u), color: 'attack', hint: TARGET_ACTIONS.attack.hint, auto: moved && !!moveOrigin };
  openForecast(u, foe);
  updateUI();
  draw();
  return true;
}

// ---- Relics and spells ----

function teleportLanding(u, target) {
  return mapSteps.map(([dx, dy]) => [target.x + dx, target.y + dy]).find(([x, y]) => openDestination(x, y, u)) || null;
}

function teleportTargets(u) {
  return canUnitAct(u) && hasItemAbility(u, 'teleportToFriendly') ? alive('blue').filter(v => v !== u && teleportLanding(u, v)) : [];
}

// Appear on a tile without walking there, then resolve whatever waits on it.
function placeUnit(u, x, y) {
  queueBoardEffect({ kind: 'warp', x: u.x, y: u.y, duration: 360 });
  u.x = x;
  u.y = y;
  queueBoardEffect({ kind: 'warp', x, y, duration: 360 });
  arriveOnTile(u);
}

function teleportToAlly(u, target) {
  const landing = teleportLanding(u, target);
  if (!teleportTargets(u).includes(target)) return false;
  u.hasMoved = true;
  spendUnitAction(u);
  placeUnit(u, ...landing);
  log('<b>' + escapeHtml(u.name) + '</b> teleports beside ' + escapeHtml(target.name) + '.');
  clearSelection(u);
  updateUI();
  draw();
  return true;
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
  clearSelection(u);
}

function mirrorstepTargets(u) {
  if (!canActivateRelic(u, MIRRORSTEP_RING)) return [];
  return alive('blue').filter(v => v !== u && distance(u, v) <= 2 && traversableFor(u, v.x, v.y) && traversableFor(v, u.x, u.y));
}

function mirrorstepSwap(u, ally) {
  if (!mirrorstepTargets(u).includes(ally)) return false;
  spendRelic(u);
  const from = [u.x, u.y];
  placeUnit(u, ally.x, ally.y);
  placeUnit(ally, ...from);
  log('<b>' + escapeHtml(u.name) + '</b> swaps places with <b>' + escapeHtml(ally.name) + '</b>.');
  updateUI();
  draw();
  return true;
}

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

function grapnelPull(unit, enemy) {
  const landing = canActivateRelic(unit, GRAPNEL_BRACER) && grapnelLanding(unit, enemy);
  if (!landing) return false;
  [enemy.x, enemy.y] = landing;
  spendRelic(unit);
  log('<b>' + escapeHtml(unit.name) + '</b> pulls <b>' + escapeHtml(enemy.name) + '</b> one tile closer.');
  updateUI();
  draw();
  return true;
}

function illusionLanding(u) {
  if (!canActivateRelic(u, CLOCK_OF_ILLUSION) || u.isVip || isIllusion(u) || units.some(v => v.illusionOwnerId === u.id)) return null;
  return mapSteps.map(([dx, dy]) => [u.x + dx, u.y + dy]).find(([x, y]) => openDestination(x, y, u)) || null;
}

function chooseIllusion() {
  const u = actionUnit, landing = illusionLanding(u);
  if (!landing || boardBusy()) return false;
  const copyItem = item => item && !isBloodlustRing(item) ? { ...clone(item), illusionCopy: true } : null;
  const echo = {
    ...clone(u), id: 'illusion:' + u.id, illusionOwnerId: u.id, name: u.name + ' (Illusion)',
    exp: 0, kills: 0, damageDealt: 0, isVip: false, deathLevel: null,
    weapon: copyItem(u.weapon), equipment: copyItem(u.equipment), horse: copyItem(u.horse), portraitName: u.portraitName || u.name, bag: (u.bag || []).map(copyItem).filter(Boolean),
    hasMoved: true, hasPerformedAction: true
  };
  delete echo.bryersGeneration; // An illusion never counts as a living Bryers.
  spendRelic(u);
  placeUnit(u, ...landing);
  units.push(echo);
  log('<b>' + escapeHtml(u.name) + '</b> leaves an illusion behind. It can act on your next turn.');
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
    for (const item of [echo.weapon, echo.equipment]) if (item && !item.illusionCopy) lost.push(item.name);
  }
  units = units.filter(u => !isIllusion(u));
  return { recovered, lost };
}

function healUnit(healer, target) {
  if (!canUnitAct(healer) || !woundedAlliesInHealRange(healer).includes(target)) return false;
  spendUnitAction(healer);
  applyHealing(healer, target);
  clearSelection(healer);
  updateUI();
  draw();
  return true;
}

// Keep the action and undo available when the visit cannot be completed.
function chooseVisit() {
  const unit = actionUnit;
  if (!canUnitAct(unit) || boardBusy()) return false;
  if (!visitSite(unit, siteAt(unit.x, unit.y))) {
    notify('The reward does not fit: the bag is full or already holds that item. The visit is still available.');
    return false;
  }
  spendUnitAction(unit);
  clearSelection(unit);
  updateUI();
  draw();
  return true;
}

// ---- Trading ----

function closeTradePanel() {
  hideTradePanel();
  tradeUnit = null;
  tradeUsed = false;
}

function openTrade() {
  const u = actionUnit;
  if (!canUnitAct(u) || boardBusy()) return;
  const friends = adjacentFriends(u);
  if (!friends.length) return;
  closeActionMenu();
  tradeUnit = u;
  tradeUsed = false;
  reachable = [];
  showTradePanel(friends);
  updateUI();
  draw();
}

// Decode an inventory key into the item and its bag index or equipment slot.
function tradeEntry(unit, key) {
  const [area, raw] = String(key || '').split(':');
  if (area === 'bag') {
    const index = Number(raw), item = unit?.bag?.[index];
    return item ? { area, index, item } : null;
  }
  if (area === 'slot' && ['weapon', 'equipment', 'horse'].includes(raw)) {
    const item = unit?.[raw];
    return item ? { area, slot: raw, item } : null;
  }
  return null;
}

// Move the chosen item into the recipient's bag when there is room. A horse goes straight to its new rider, who gives up their own in return. The first transfer spends the action.
function transferTrade(direction, key) {
  const source = direction === 'give' ? tradeUnit : tradeTargetUnit(), destination = direction === 'give' ? tradeTargetUnit() : tradeUnit;
  if (!source || !destination || !tradeUsed && !canUnitAct(tradeUnit)) return false;
  const entry = tradeEntry(source, key), issue = tradeIssue(entry?.item, destination);
  if (!entry || issue) {
    if (issue) notify(issue);
    return false;
  }
  // Pay before moving gear, so trading away the Crown cannot duplicate its charge.
  if (!tradeUsed) spendUnitAction(tradeUnit);
  if (isHorse(entry.item)) setHorse(source, setHorse(destination, entry.item));
  else if (entry.area === 'bag') source.bag.splice(entry.index, 1);
  else {
    source[entry.slot] = null;
    source.hp = Math.min(source.hp, maxHitPoints(source));
  }
  if (!isHorse(entry.item)) (destination.bag ||= []).push(entry.item);
  tradeUsed = true;
  moveOrigin = null;
  log(escapeHtml(source.name) + ' gives ' + itemIcon(entry.item) + ' <b>' + escapeHtml(entry.item.name) + '</b> to ' + escapeHtml(destination.name) + '.');
  renderTradePanel();
  updateUI();
  draw();
  return true;
}

function tradeIssue(item, destination) {
  if (!item || item.illusionCopy) return 'That item cannot be traded.';
  if (isBloodlustRing(item) && isIllusion(destination)) return 'Illusions cannot carry the Ring of Bloodlust.';
  if (isHorse(item)) return isIllusion(destination) ? 'Illusions cannot ride a real horse.' : '';
  if ((destination.bag || []).length >= bagCapacity()) return escapeHtml(destination.name) + '’s bag is full.';
  return '';
}

function finishTrade() {
  if (!tradeUnit) return;
  if (!tradeUsed) return cancelTrade();
  clearSelection(tradeUnit);
  updateUI();
  draw();
}

function cancelTrade() {
  const u = tradeUnit;
  if (u && tradeUsed) return finishTrade();
  closeTradePanel();
  if (canUnitAct(u)) openActionMenu(u);
  updateUI();
  draw();
}

// ---- Shops ----

function closeShopPanel() {
  hideShopPanel();
  shopUnit = null;
  shopSite = null;
  updateUI();
  draw();
  scheduleDeveloperAutoPlay();
}

// Spend the unit's action to open the shop or tavern on its tile.
function openShop() {
  const u = actionUnit || selected, site = u && siteAt(u.x, u.y);
  if (!canUnitAct(u) || !canShopSite(u) || boardBusy()) return;
  spendUnitAction(u);
  clearSelection(u);
  shopUnit = u;
  shopSite = site;
  renderShopPanel();
  updateUI();
  draw();
}

// ---- Shared refresh ----

function updateUI() {
  if (simulating || !mapLayout) return;
  renderHud();
  renderSelectedUnit(selected || inspected);
  syncDeveloperTools();
}

initGamePreferences();
initDeveloperTools();
initInput();
loadArt().then(loadConfig);
