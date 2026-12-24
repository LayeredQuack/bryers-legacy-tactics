/* Developer-only test controls and the Auto Play driver, which the Playtest Lab also uses. */

const developerDialog = document.getElementById('developerToolsDialog');
const developerRound = document.getElementById('developerRound');
const developerStart = document.getElementById('developerStart');
const developerMenuItem = document.getElementById('developerToolsMenuItem');
const DEV_BLOCK_CHOICES = Array.from({ length: 8 }, (_, i) => ({ value: i + 1, label: String(i + 1) }));
const DEV_AUTO_DELAY = 260;
const DEV_AUTO_SCREEN_DELAY = 1200;
const DEV_COVER_ROUTE_SLACK = 2;
let developerBlock = 1;
let developerBlockControl, developerAutoControl;
let developerAutoPlay = false, developerAutoTimer = null, developerActing = false;

// Mount a labeled group of choices; state and presentation do not depend on the caller's feature.
function mountSegmentedControl(container, { label, choices, value, onChange, describedBy }) {
  const group = document.createElement('div');
  const caption = document.createElement('span');
  const row = document.createElement('div');
  group.className = 'segmented-control';
  caption.className = 'segmented-label';
  caption.textContent = label;
  row.className = 'segmented-options';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', label);
  if (describedBy) row.setAttribute('aria-describedby', describedBy);
  const buttons = new Map();
  function setValue(nextValue) {
    value = nextValue;
    for (const [choice, button] of buttons) {
      button.setAttribute('aria-pressed', String(choice === value));
    }
  }
  for (const choice of choices) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = choice.label;
    button.addEventListener('click', () => {
      if (button.disabled || value === choice.value) return;
      setValue(choice.value);
      onChange?.(choice.value);
    });
    buttons.set(choice.value, button);
    row.append(button);
  }
  group.append(caption, row);
  container.replaceChildren(group);
  setValue(value);
  return { setValue, setChoiceDisabled(choice, disabled) { buttons.get(choice).disabled = disabled; } };
}

function developerToolsEnabled() {
  return cfg.game.enableDeveloperTools === true;
}

// An empty block list falls back to Structure, just as regular play does.
function developerCycleLength() {
  return blockList().length || 1;
}

function developerTargetLevel(round, slot, cycleLength) {
  if (!Number.isSafeInteger(round) || round < 1 || !Number.isSafeInteger(slot)
    || slot < 1 || slot > Math.min(8, cycleLength)) return null;
  const target = (round - 1) * cycleLength + slot;
  return Number.isSafeInteger(target + 1) ? target : null;
}

function syncDeveloperTools() {
  const enabled = developerToolsEnabled();
  developerMenuItem.hidden = !enabled;
  if (!enabled && developerDialog.open) developerDialog.close();
  if (developerDialog.open) developerStart.disabled = document.getElementById('labStart').disabled = !mapLayout || (!playerPhase && !locked) || boardBusy();
  scheduleDeveloperAutoPlay();
}

function openDeveloperTools() {
  if (!developerToolsEnabled() || !mapLayout || developerDialog.open) return;
  closeSettings();
  const length = developerCycleLength();
  developerRound.max = String(Math.floor((Number.MAX_SAFE_INTEGER - 1) / length));
  developerRound.setCustomValidity('');
  for (const choice of DEV_BLOCK_CHOICES) {
    developerBlockControl.setChoiceDisabled(choice.value, choice.value > length);
  }
  if (developerBlock > length) developerBlock = 1;
  developerBlockControl.setValue(developerBlock);
  developerDialog.showModal();
  syncDeveloperTools();
}

function submitDeveloperTestBlock(event) {
  event.preventDefault();
  if (!developerToolsEnabled() || !developerDialog.open || !mapLayout || (!playerPhase && !locked)) return;
  const round = developerRound.valueAsNumber;
  const target = developerTargetLevel(round, developerBlock, developerCycleLength());
  if (target === null) {
    developerRound.setCustomValidity('Enter a valid positive whole round number.');
    developerRound.reportValidity();
    return;
  }
  if (!globalThis.confirm(`Start Round ${round}, Block ${developerBlock} (campaign Block ${target}) with a fresh roster? This replaces the active run.`)) return;
  newGame({ startingLevel: target, autoPlay: developerAutoPlay });
  developerDialog.close();
}

function initDeveloperTools() {
  developerBlockControl = mountSegmentedControl(document.getElementById('developerBlocks'), {
    label: 'Block', choices: DEV_BLOCK_CHOICES, value: 1, onChange: value => { developerBlock = value; }
  });
  developerAutoControl = mountSegmentedControl(document.getElementById('developerAutoPlay'), {
    label: 'AUTO PLAY', choices: [{ value: true, label: 'ON' }, { value: false, label: 'OFF' }],
    value: false, onChange: setDeveloperAutoPlay, describedBy: 'developerAutoPlayHint'
  });
  document.getElementById('developerToolsClose').addEventListener('click', () => developerDialog.close());
  document.getElementById('developerToolsForm').addEventListener('submit', submitDeveloperTestBlock);
  document.getElementById('labStart').addEventListener('click', runPlaytestLab);
  developerRound.addEventListener('input', () => developerRound.setCustomValidity(''));
  developerDialog.addEventListener('close', () => {
    document.getElementById('settingsButton').focus({ preventScroll: true });
    if (locked && !developerAutoVictoryPending() && !blockStartPending() && developerAutoPlay) setDeveloperAutoPlay(false);
    scheduleDeveloperAutoPlay();
  });
}

function cancelDeveloperAutoTimer() {
  if (developerAutoTimer !== null) clearTimeout(developerAutoTimer);
  developerAutoTimer = null;
}

function developerAutoVictoryPending() {
  return locked && blockClearStatus?.block === blockState;
}

function developerAutoVictoryReady() {
  return developerAutoVictoryPending() && blockClearStatus.ready;
}

// Toggling OFF cancels pending blue actions and block transitions; an active enemy phase can finish.
function setDeveloperAutoPlay(enabled) {
  developerAutoPlay = enabled === true && developerToolsEnabled() && !!mapLayout
    && (!locked || developerAutoVictoryPending() || blockStartPending() || developerDialog.open);
  cancelDeveloperAutoTimer();
  developerAutoControl.setValue(developerAutoPlay);
  scheduleDeveloperAutoPlay();
}

function canScheduleDeveloperAutoPlay() {
  return developerAutoPlay && developerToolsEnabled() && !!mapLayout
    && ((!locked && playerPhase) || developerAutoVictoryReady() || blockStartPending())
    && !shopUnit && !tradeUnit && !developerDialog.open
    && !settingsOpen();
}

// Run one blue action per tick, or handle the Start or Victory Screen after a short preview.
function scheduleDeveloperAutoPlay() {
  if (simulating || developerAutoTimer !== null || !canScheduleDeveloperAutoPlay()) return;
  const activeTrial = blockState;
  const advancing = developerAutoVictoryReady(), briefing = blockStartPending();
  developerAutoTimer = setTimeout(() => {
    developerAutoTimer = null;
    if (activeTrial !== blockState || !canScheduleDeveloperAutoPlay()) return;
    if (saveFileBusy || developerActing || boardBusy() || dialogueOpen()) return scheduleDeveloperAutoPlay();
    if (advancing) {
      if (developerAutoVictoryReady()) autoVictoryStep();
      scheduleDeveloperAutoPlay();
      return;
    }
    if (briefing) return beginBlock();
    if (locked) return;
    const unit = alive('blue').find(canUnitAct);
    if (!unit) return void endPlayerTurn();
    developerActing = true;
    takeDeveloperAutoAction(unit).catch(error => console.error('Auto Play failed', error)).finally(() => {
      developerActing = false;
      scheduleDeveloperAutoPlay();
    });
  }, advancing || briefing ? DEV_AUTO_SCREEN_DELAY : DEV_AUTO_DELAY);
}

// Prioritize a reachable item, then a tavern, only if both the unit and landing are clear of foes.
async function takeDeveloperSiteAction(unit, moves, foes, kit) {
  const safe = position => foes.every(enemy => distance(enemy, position) > 6);
  if (!safe(unit)) return false;
  let recruit = null, loot = null;
  // getReach supplies positions in walking-distance order; the current tile is first.
  const bag = unit.bag || [];
  const canCarry = bag.length < bagCapacity();
  for (const landing of [unit, ...moves]) {
    const site = siteAt(landing.x, landing.y);
    if (!site || !safe(landing)) continue;
    if (canCarry && canVisitSite(site)) {
      const reward = settlementRewardFor(site);
      if (reward && !bag.some(item => item.id && item.id === reward.id)) {
        loot = { landing, site };
        break;
      }
    }
    if (!recruit && site.kind === 'tavern' && !tavernRecruitFailure(site)
      && tavernRecruitLanding(site, null, landing !== unit ? unit : null)) {
      recruit = { landing, site };
    }
  }
  const choice = loot || recruit;
  if (!choice) return false;
  equipDeveloperKit(unit, kit);
  await moveDeveloperUnit(unit, choice.landing);
  if (loot) {
    // A gear swap can change whether the planned reward fits. The move stands; the turn goes on from here.
    if (!visitSite(unit, choice.site)) return false;
    equipDeveloperKit(unit, developerKits(unit)[0]);
  } else {
    hireTavernRecruit(unit, choice.site);
  }
  finishDeveloperAction(unit);
  return true;
}

// Rate gear by tier and useful stats. Healers favor healing and don't score attack-only bonuses.
function developerGearScore(unit, item) {
  if (!item) return -1;
  const s = itemStats(item), rank = itemTierRank(item) * 100;
  const common = s.speedBonus / 2 + s.moveDistanceBonus * 2 + s.maxHpBonus / 2 + s.weaponTypesAdded.length;
  if (isHealer(unit)) {
    const heal = s.healBonus * 120 + Number(s.alwaysMaxHeal) * 1200 + s.criticalChance * 10;
    const staff = weaponType(item) === 'staff';
    return (staff || !isWeapon(item) ? rank : 0) + common + heal + (staff ? 5 : 0);
  }
  return weaponScore(item) + s.speedBonus / 2 + s.weaponTypesAdded.length
    + Number(s.alwaysMaxDamage) * 6 + Number(s.stealWeapon) * 3 + s.pushDistance;
}

// Score legal combinations together so a weapon unlocked by relic equipment stays usable.
function developerKits(unit) {
  const bag = (unit.bag || []).filter(Boolean);
  const gear = [unit.equipment, ...bag.filter(item => equipmentCanEquip(unit, item))];
  const weapons = [unit.weapon, ...bag.filter(isWeapon)];
  const kits = [];
  for (const equipment of gear) {
    // A weapon cannot grant itself its own equip permission.
    const wearing = { ...unit, equipment, weapon: null };
    for (const weapon of weapons) {
      if (weapon && !weaponCanEquip(wearing, weapon)) continue;
      const profile = { ...wearing, weapon };
      if (terrainBlockedFor(profile, tile(unit.x, unit.y))) continue;
      kits.push({ profile, score: developerGearScore(unit, equipment) + developerGearScore(unit, weapon) });
    }
  }
  if (!kits.length) kits.push({ profile: unit, score: -Infinity });
  return kits.sort((a, b) => b.score - a.score);
}

// Equip only the chosen kit, using the regular bag swap and HP rules.
function equipDeveloperKit(unit, kit) {
  for (const slot of ['equipment', 'weapon']) {
    const item = kit.profile[slot];
    if (item && item !== unit[slot]) equipUnitBagItem(unit, unit.bag.indexOf(item));
  }
}

function developerMovementKey(profile) {
  return [effectiveMove(profile), hasItemAbility(profile, 'crossWater'), hasItemAbility(profile, 'climbMountains')].join(':');
}

async function moveDeveloperUnit(unit, landing) {
  if (landing.x === unit.x && landing.y === unit.y) return false;
  unit.hasMoved = true;
  await walkUnit(unit, landing.x, landing.y);
  return true;
}

function finishDeveloperAction(unit) {
  spendUnitAction(unit);
  updateUI();
  draw();
}

function developerMatchup(profile, foe) {
  const state = triangleResult(profile, foe).state;
  return state === 'advantage' ? 1 : state === 'disadvantage' ? -1 : 0;
}

// Prefer advantage, then neutral. For equal matchups, favor stronger gear, staying put, and weak foes.
function planDeveloperAttack(unit, kits, foes, movesFor, capture) {
  let best = null;
  const ranges = new Map();
  for (const kit of kits) {
    const profile = kit.profile;
    const key = [developerMovementKey(profile), effectiveMinRange(profile), effectiveMaxRange(profile)].join(':');
    if (!ranges.has(key)) ranges.set(key, new Map());
    const byFoe = ranges.get(key);
    const moves = movesFor(profile);
    const positions = capture ? moves.filter(p => distance(p, capture) === 0) : [unit, ...moves];
    for (const foe of foes) {
      const matchup = developerMatchup(profile, foe);
      if (best && (matchup < best.matchup || matchup === best.matchup && kit.score < best.kit.score)) continue;
      if (!byFoe.has(foe)) {
        byFoe.set(foe, positions.find(p => rangeCanHit({ ...profile, x: p.x, y: p.y }, foe)));
      }
      const landing = byFoe.get(foe);
      if (!landing) continue;
      const stays = landing === unit;
      if (!best || matchup > best.matchup || kit.score > best.kit.score
        || (stays && best.landing !== unit) || (stays === (best.landing === unit) && foe.hp < best.foe.hp)) {
        best = { kit, foe, landing, matchup };
      }
    }
  }
  return best;
}

// Use the same defense value as combat. Intact settlements also let units recover at phase start.
function developerCoverScore(position) {
  const site = siteAt(position.x, position.y);
  return terrainDefense(position) * 2 + Number(!!site && !isDestroyed(site));
}

// Prefer cover within a short detour of the best route, but still move closer to the goal.
function developerCoveredProgress(unit, moves, cost) {
  const start = cost(unit);
  const forward = moves.map(landing => ({ landing, remaining: cost(landing) })).filter(p => p.remaining < start);
  const shortest = forward.reduce((best, p) => Math.min(best, p.remaining), Infinity);
  let best = null;
  for (const p of forward) {
    if (p.remaining > shortest + DEV_COVER_ROUTE_SLACK) continue;
    p.cover = developerCoverScore(p.landing);
    if (!best || p.cover > best.cover || p.cover === best.cover && p.remaining < best.remaining) best = p;
  }
  return best;
}

// Without a useful approach, improve cover or hold the current tile; don't shuffle on ties.
function developerHoldInCover(unit, moves) {
  return moves.reduce((best, p) => developerCoverScore(p) > developerCoverScore(best) ? p : best, unit);
}

// Pursue a better matchup only if this move makes real terrain-route progress. Otherwise fall back
// to the reachable disadvantaged attack so a party that can't counter a weapon won't stall there.
function planDeveloperApproach(unit, kits, foes, movesFor) {
  if (unit.hasMoved) return null;
  let best = null;
  for (const foe of foes) {
    const routesByMovement = new Map();
    for (const kit of kits) {
      const profile = kit.profile;
      const matchup = developerMatchup(profile, foe);
      if (matchup < 0 || (best && matchup < best.matchup) || (tile(foe.x, foe.y) === 'M' && !isRangedAttacker(profile))) continue;
      const key = developerMovementKey(profile);
      if (!routesByMovement.has(key)) routesByMovement.set(key, terrainRouteDistances(profile, foe));
      const routes = routesByMovement.get(key);
      const cost = p => routes.get(p.y * W + p.x) ?? Infinity;
      if (!Number.isFinite(cost(unit))) continue;
      const advance = developerCoveredProgress(unit, movesFor(profile), cost);
      if (advance && (!best || matchup > best.matchup || kit.score > best.kit.score
        || kit.score === best.kit.score && (advance.remaining < best.remaining
          || advance.remaining === best.remaining && advance.cover > best.cover))) {
        best = { kit, matchup, ...advance };
      }
    }
  }
  return best;
}

// Trade one unusable weapon or relic to an adjacent ally (or move next to that ally first).
// It spends the giver's action, uses a real bag slot, and must improve the receiver's gear.
async function takeDeveloperTradeAction(unit, kits, moves, kit) {
  const gifts = (unit.bag || []).filter(item => item && !item.illusionCopy && (isWeapon(item)
    ? !kits.some(candidate => weaponCanEquip(candidate.profile, item)) : isEquipment(item) && !equipmentCanEquip(unit, item)));
  if (!gifts.length) return false;
  const allies = alive('blue').filter(ally => ally !== unit && (ally.bag || []).length < bagCapacity());
  let best = null;
  for (const ally of allies) {
    const adjacent = [unit, ...moves].filter(p => distance(p, ally) === 1);
    const landing = adjacent.reduce((best, p) => !best || developerCoverScore(p) > developerCoverScore(best) ? p : best, null);
    if (!landing) continue;
    const bag = ally.bag || [];
    const currentKit = developerKits(ally)[0];
    for (const item of gifts) {
      const slot = isWeapon(item) ? 'weapon' : 'equipment';
      if (bag.some(owned => owned.id && owned.id === item.id)
        || developerGearScore(ally, item) <= developerGearScore(ally, ally[slot])) continue;
      // This also accepts an upgrade that the ally can equip by donning a relic from their bag.
      const upgradedKit = developerKits({ ...ally, bag: [...bag, item] })[0];
      const gain = upgradedKit.score - currentKit.score;
      if (upgradedKit.profile[slot] === item && gain > 0
        && (!best || gain > best.gain || gain === best.gain && landing === unit && best.landing !== unit)) {
        best = { ally, landing, item, gain, kit: upgradedKit };
      }
    }
  }
  if (!best) return false;
  equipDeveloperKit(unit, kit);
  await moveDeveloperUnit(unit, best.landing);
  unit.bag.splice(unit.bag.indexOf(best.item), 1);
  (best.ally.bag ||= []).push(best.item);
  log('<b>' + escapeHtml(unit.name) + '</b> trades ' + itemIcon(best.item) + ' <b>' + escapeHtml(best.item.name)
    + '</b> to ' + escapeHtml(best.ally.name) + '.');
  equipDeveloperKit(best.ally, best.kit);
  finishDeveloperAction(unit);
  return true;
}

function developerLightningTarget(profile) {
  let best = null, hits = 0;
  for (const enemy of chainLightningTargets(profile)) {
    const count = chainLightningPath(enemy).length;
    if (count > hits) { best = enemy; hits = count; }
  }
  return best;
}

// Drink, throw, or read whatever is clearly worth using right now.
function takeDeveloperSupplies(unit) {
  for (const [index, item] of (unit.bag || []).entries()) {
    const s = item.stats || {};
    const worth = s.healAmount ? unit.hp * 5 < maxHitPoints(unit) * 2 : s.bombDamage ? bombTargets(unit, item).length > 1 : s.levels || s.blockDamage;
    if (worth && !consumableIssue(unit, item) && useBagItem(index)) return unit.hasPerformedAction;
  }
  return false;
}

// The VIP keeps away from the enemy and close to an ally who can step in front.
async function takeDeveloperVipAction(unit, foes) {
  const friends = alive('blue').filter(u => u !== unit), spots = [{ x: unit.x, y: unit.y }, ...getReach(unit).map(([x, y]) => ({ x, y }))];
  const score = p => Math.min(9, ...foes.map(foe => distance(p, foe))) + Math.min(2, friends.filter(u => distance(p, u) === 1).length) * 1.5 + terrainDefense(p);
  await moveDeveloperUnit(unit, spots.reduce((best, p) => score(p) > score(best) ? p : best));
  const friend = isHealer(unit) && woundedAlliesInHealRange(unit)[0], foe = foes.find(target => rangeCanHit(unit, target) && !rangeCanHit(target, unit));
  if (friend) healUnit(unit, friend);
  else if (foe) attack(unit, foe);
  else finishDeveloperAction(unit);
}

// Walk onto an unlit beacon or a supply crate when one is within reach.
async function takeDeveloperErrand(unit, moves) {
  const landing = moves.find(p => { const site = siteAt(p.x, p.y); return site?.kind === 'crate' || site?.kind === 'beacon' && unlitBeacons().includes(site); });
  if (!landing) return false;
  await moveDeveloperUnit(unit, landing);
  if (!unit.hasPerformedAction) finishDeveloperAction(unit);
  return true;
}

// Safe sites, good attacks and needed heals take priority; use quiet turns for useful trades.
async function takeDeveloperAutoAction(unit) {
  clearSelection(unit);
  const foes = alive('red').sort((a, b) => a.hp - b.hp);
  if (bonusActionAvailable(unit)) {
    // Use the Crown already equipped; bonus movement and bonus acting are mutually exclusive.
    const friend = isHealer(unit) && woundedAlliesInHealRange(unit)[0];
    if (friend) { healUnit(unit, friend); return; }
    const spell = developerLightningTarget(unit);
    if (spell) { castChainLightning(unit, spell); return; }
    const enemy = foes.find(foe => rangeCanHit(unit, foe));
    if (enemy) { attack(unit, enemy); return; }
    const moves = getReach(unit).map(([x, y]) => ({ x, y }));
    const hold = isBladeBlock() && !blockState.strongholdCaptured ? mapSites().find(site => site.kind === 'stronghold') : null;
    const goal = hold || (isHealer(unit) ? healerTargets(unit)[0] : foes[0]);
    if (goal && moves.length) {
      const routes = terrainRouteDistances(unit, goal);
      const landing = developerCoveredProgress(unit, moves, p => routes.get(p.y * W + p.x) ?? Infinity)?.landing;
      if (landing) await moveDeveloperUnit(unit, landing);
    }
    finishDeveloperAction(unit);
    return;
  }
  const kits = developerKits(unit), primary = kits[0];
  const moveCache = new Map();
  const movesFor = profile => {
    if (unit.hasMoved) return [];
    const key = developerMovementKey(profile);
    if (!moveCache.has(key)) moveCache.set(key, getReach(profile).map(([x, y]) => ({ x, y })));
    return moveCache.get(key);
  };
  const moves = movesFor(primary.profile);
  if (unit.isVip && !bonusActionAvailable(unit)) return takeDeveloperVipAction(unit, foes);
  if (takeDeveloperSupplies(unit) || await takeDeveloperErrand(unit, moves) || await takeDeveloperSiteAction(unit, moves, foes, primary) || locked) return;

  const healer = isHealer(unit);
  const wounded = healer ? healerTargets(unit).sort((a, b) => a.hp / maxHitPoints(a) - b.hp / maxHitPoints(b)) : [];
  const stronghold = isBladeBlock() && !blockState.strongholdCaptured
    ? mapSites().find(site => site.kind === 'stronghold') : null;
  const capture = stronghold && moves.find(p => distance(p, stronghold) === 0);
  const hit = healer ? null : planDeveloperAttack(unit, kits, foes, movesFor, capture);
  const healLanding = healer && (capture ? [capture] : [unit, ...moves])
    .find(p => wounded.some(friend => healRangeCanHit({ ...primary.profile, x: p.x, y: p.y }, friend)));
  if (healer && !healLanding && !capture) {
    for (const kit of kits.filter(k => hasChainLightning(k.profile))) {
      for (const landing of [unit, ...movesFor(kit.profile)]) {
        const enemy = developerLightningTarget({ ...kit.profile, x: landing.x, y: landing.y });
        if (!enemy) continue;
        equipDeveloperKit(unit, kit);
        await moveDeveloperUnit(unit, landing);
        if (castChainLightning(unit, enemy)) return;
        // Do not allow a second movement if an unexpected gear/target change made the cast illegal.
        finishDeveloperAction(unit);
        return;
      }
    }
  }
  if (!capture && !healLanding && (!hit || hit.matchup < 0) && await takeDeveloperTradeAction(unit, kits, moves, primary)) return;
  const approach = !healer && !capture && (!hit || hit.matchup < 0)
    ? planDeveloperApproach(unit, kits, foes, movesFor) : null;
  const chosenHit = approach ? null : hit;
  let landing = chosenHit?.landing || capture || healLanding || approach?.landing;
  if (!landing && moves.length) {
    const nearest = list => list.reduce((best, other) => !best || distance(unit, other) < distance(unit, best) ? other : best, null);
    const support = healer && !wounded.length && !stronghold;
    const goal = (healer ? nearest(wounded) : nearest(foes)) || stronghold || nearest(foes);
    if (goal) {
      const routes = terrainRouteDistances(primary.profile, goal);
      const route = p => routes.get(p.y * W + p.x) ?? Infinity;
      const metric = Number.isFinite(route(unit)) ? route : p => distance(p, goal);
      const score = p => support ? Math.abs(metric(p) - 3) : metric(p);
      landing = developerCoveredProgress(unit, moves, score)?.landing;
    }
    if (!landing) landing = developerHoldInCover(unit, moves);
  }
  equipDeveloperKit(unit, chosenHit?.kit || approach?.kit || primary);
  if (landing) await moveDeveloperUnit(unit, landing);
  if (!locked) {
    if (chosenHit) { attack(unit, chosenHit.foe); return; }
    const friend = healLanding && wounded.find(target => healRangeCanHit(unit, target));
    if (friend) { healUnit(unit, friend); return; }
  }
  finishDeveloperAction(unit);
}
