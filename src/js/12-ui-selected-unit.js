/* Phase 3, Step 12: Selected Unit readout and action-button presentation. */

// Build the selected tile readout with terrain rules, defense, and settlement status.
function terrainInfo(target) {
  let code = tile(target.x, target.y),
    theme = currentTheme(),
    labels = { G: 'Open Ground', F: 'Forest', M: 'Mountain', W: 'Water', B: 'Bridge' },
    details = {
      G: 'Traversable open terrain.',
      F: 'Traversable. Units on forest tiles take 1 less damage.',
      M: 'Requires equipped climbing boots or a climbing relic. Units on mountains can be attacked only by ranged attackers.',
      W: 'Requires an equipped water-crossing relic. Bridges can be crossed without one.',
      B: 'A crossing open to all units. No water-crossing relic is required.'
    },
    s = siteAt(target.x, target.y),
    destroyed = s && isDestroyed(s),
    defense = (code === 'F' ? 1 : 0) + (s && s.kind === 'castle' && !destroyed ? Number((cfg.game.mapGeneration
      || {}).castleDefense ?? 2) : 0);
  let html = '<div class="unitName">' + escapeHtml(theme.label) + ' Theme — ' + labels[code]
    + '</div><div class="stat"><span>Coordinates</span><b>' + target.x + ', ' + target.y
    + '</b></div><div class="stat"><span>Movement</span><b>' + (code === 'M' ? 'Climbing gear required'
    : code === 'W' ? 'Water-crossing relic required'
    : 'Passable') + '</b></div><div class="stat"><span>Defense</span><b>'
    + (defense ? '−' + defense + ' damage' : 'None') + '</b></div><p class="help">' + details[code] + '</p>';
  if (s) {
    const landform = s.landform === 'valley' ? 'Valley floor'
      : s.landform === 'foothill' ? 'Mountain foothills' : '';
    html += '<div class="stat"><span>Settlement</span><b>' + escapeHtml(s.name) + '</b></div>' + (landform
      ? '<div class="stat"><span>Setting</span><b>' + landform + '</b></div>' : '')
      + '<div class="stat"><span>Status</span><b>' + (destroyed ? 'Ruins — no benefits'
      : visited.has(siteKey(s)) ? 'Visited' : 'Unvisited') + '</b></div>' + (s.kind === 'castle' && !destroyed
      ? '<p class="help">Castle tiles reduce incoming damage by ' + Number((cfg.game.mapGeneration
      || {}).castleDefense
      ?? 2) + '. Units on intact settlements recover ' + Math.round(settlementTurnHealFraction() * 100)
      + '% maximum HP at the start of their team turn.</p>' : destroyed ? ''
      : '<p class="help">Its possible reward is hidden and rolls from the campaign-level settlement loot table. Units on intact settlements recover '
      + Math.round(settlementTurnHealFraction() * 100) + '% maximum HP at the start of their team turn.</p>');
  }
  return html;
}

// Build the selected unit readout, including stats, gear, bag contents, and action state.
function unitInfo(target) {
  let t = stat(target.type),
    max = maxHitPoints(target),
    ws = unitItemStats(target),
    { low, high } = damageRange(target, ws),
    weapon = target.weapon,
    equipment = target.equipment,
    need = target.team === 'red' ? unitExperience(target) + ' banked'
      : target.level < cfg.game.maxUnitLevel ? unitExperience(target) + ' / ' + (target.level * 100) : 'MAX',
    team = target.isVip ? 'Protected VIP' : isIllusion(target) ? 'Azure illusion'
      : target.team === 'blue' ? 'Azure unit' : 'Crimson enemy';
  let bag = '';
  if (target.team === 'blue') {
    let items = target.bag || [];
    // Build one tile per bag item and include only the use or equip control that applies.
    let tiles = items.map((item, i) => {
      let action = potionItem(item) ? '<button type="button" ' + (!canUnitAct(target) || tradeUnit || shopUnit ? 'disabled' : '')
        + ' data-action="bag-use" data-index="' + i + '">Use</button>' : (weaponCanEquip(target, item)
        || equipmentCanEquip(target, item) ? '<button type="button" data-action="bag-equip" data-index="' + i
        + '">Equip</button>' : '');
      return '<div class="bagTile" title="' + escapeHtml(item.name) + ' — ' + escapeHtml(item.description || '')
        + (isBloodlustRing(item) ? ' ' + escapeHtml(itemEffects(item)) : '')
        + '"><span class="bagTileIcon">' + weaponIcon(item) + '</span><span class="bagTileName">'
        + escapeHtml(item.name) + (item.illusionCopy ? ' (Copy)' : '') + '</span>' + action + '</div>';
    }).join('');
    bag = '<div class="stat"><span>Bag</span><b>' + items.length + ' / ' + bagCapacity() + ' items</b></div>'
      + (items.length ? '<div class="bagGrid" aria-label="Unit bag items">' + tiles + '</div>'
      : '<p class="bagEmpty">No items in bag.</p>');
  }
  let support = isHealer(target) ? '<div class="stat"><span>Healing</span><b>+' + healingPower(target)
    + ' HP · Range ' + stat(target.type).healMinRange + '–' + stat(target.type).healMaxRange
    + '</b></div><p class="help">' + (hasChainLightning(target)
      ? 'Choose Heal Ally or use Chain Lightning to damage enemies.'
      : 'Healers cannot make regular attacks. Choose Heal Ally to restore a wounded teammate.') + '</p>'
    : '';
  const spell = hasChainLightning(target) ? '<div class="stat"><span>Chain Lightning</span><b>'
    + chainLightningPower(target).join(' / ') + ' damage · Range 1–3</b></div>' : '';
  let slots = '<div class="equipmentSlots"><div class="equipmentSlot"><span class="equipmentLabel">Equipped Weapon</span><span class="equipmentIcon">'
    + weaponIcon(weapon) + '</span><span class="equipmentName">' + escapeHtml(weapon?.name || 'None') + (weapon?.illusionCopy ? ' (Copy)' : '')
    + '</span></div><div class="equipmentSlot"><span class="equipmentLabel">Equipped Item</span><span class="equipmentIcon">'
    + (equipment ? weaponIcon(equipment) : '—') + '</span><span class="equipmentName">'
    + (equipment ? escapeHtml(equipment.name) + (equipment.illusionCopy ? ' (Copy)' : '') : 'None') + '</span></div></div>';
  return '<div class="unitName">' + (target.isKing ? '♛ ' : '') + icon(target) + ' ' + escapeHtml(target.name)
    + ' — ' + escapeHtml(t.label) + ' <span class="tag">Lv ' + target.level
    + '</span></div><div class="stat"><span>Side</span><b>' + team
    + '</b></div><div class="hpbar"><i style="width:' + clamp(target.hp / max * 100, 0, 100)
    + '%"></i></div><div class="stat"><span>HP</span><b>' + target.hp + ' / ' + max
    + '</b></div><div class="stat"><span>Damage</span><b>' + (isHealer(target) ? '—'
    : low + '–' + high + (isIllusion(target) ? ' × ½' : ''))
    + '</b></div><div class="stat"><span>Crit chance</span><b>' + Number((criticalChance(target, ws) * 100).toFixed(2)) + '%'
    + '</b></div><div class="stat"><span>Move / Range</span><b>' + effectiveMove(target) + ' / '
    + effectiveMinRange(target) + '–' + effectiveMaxRange(target) + '</b></div>' + slots
    + '<div class="stat"><span>Weapon type</span><b>' + weaponIcon(weapon) + ' '
    + escapeHtml(weaponTypeLabel(weapon)) + '</b></div><div class="stat"><span>Item effects</span><b>'
    + escapeHtml(itemEffects(weapon) + (equipment ? ' · ' + itemEffects(equipment) : ''))
    + '</b></div><div class="stat"><span>Action state</span><b>' + (bonusActionAvailable(target) ? 'Bonus action ready' : target.hasPerformedAction ? 'Done'
    : target.hasMoved ? 'Moved — choose action' : 'Ready') + '</b></div><div class="stat"><span>EXP</span><b>'
    + (isIllusion(target) ? 'Goes to ' + escapeHtml(illusionOwner(target)?.name || 'original') : need) + '</b></div>'
    + (isIllusion(target) ? '<p class="help">Copies cannot be traded or sold. Genuine bag loot returns to the original at victory if there is room.</p>' : '') + support + spell + bag + (target.isKing
    ? '<p class="help">Instructor King — defeating this unit clears the current level.</p>' : '');
}

// Choose the placeholder, terrain readout, or unit readout for the Selected Unit pane.
function renderSelectedUnit(target) {
  let box = document.getElementById('unitInfo');
  if (!target)
    box.innerHTML = '<span class="muted">Click any unit or unoccupied tile to inspect it. Select an unspent blue unit to move, attack, trade, visit, or wait.</span>';
  else
    box.innerHTML = target.kind === 'tile' ? terrainInfo(target) : unitInfo(target);
}

// Show or hide action buttons according to the selected unit and board state.
function renderUnitActions(u, hint = 'Choose the unit’s post-move action.') {
  let menu = document.getElementById('actionMenu'),
    site = siteAt(u.x, u.y),
    attack = document.getElementById('actionAttack'),
    heal = document.getElementById('actionHeal'),
    trade = document.getElementById('actionTrade'),
    teleport = document.getElementById('actionTeleport'),
    mirrorstep = document.getElementById('actionMirrorstep'),
    clock = document.getElementById('actionIllusion'),
    grapnel = document.getElementById('actionGrapnel'),
    lightning = document.getElementById('actionChainLightning'),
    shop = document.getElementById('actionShop'),
    visit = document.getElementById('actionVisit'),
    undo = document.getElementById('actionUndo');
  const bonus = bonusActionAvailable(u);
  document.getElementById('actionMenuTitle').textContent = u.name + (bonus ? ' — Bonus Action' : ' — Actions');
  document.getElementById('actionMenuHint').textContent = bonus && hint === 'Choose the unit’s post-move action.'
    ? 'Choose one more action or click a highlighted tile for one extra move.' : hint;
  attack.hidden = enemiesInRange(u).length === 0;
  lightning.hidden = !hasChainLightning(u);
  lightning.disabled = !chainLightningTargets(u).length;
  lightning.title = 'Choose an enemy within 3 tiles; the spell can jump twice, up to 2 tiles per jump.';
  heal.hidden = !isHealer(u) || woundedAlliesInHealRange(u).length === 0;
  trade.hidden = adjacentFriends(u).length === 0;
  teleport.hidden = !hasItemAbility(u, 'teleportToFriendly') || alive('blue').filter(v => v !== u).length === 0;
  mirrorstep.hidden = u.equipment?.id !== MIRRORSTEP_RING;
  mirrorstep.disabled = !mirrorstepTargets(u).length;
  mirrorstep.textContent = !relicCharged(u, MIRRORSTEP_RING) ? 'Mirrorstep (Spent)'
    : mirrorstep.disabled ? 'Mirrorstep (No Valid Ally)' : 'Mirrorstep';
  clock.hidden = u.equipment?.id !== CLOCK_OF_ILLUSION || isIllusion(u) || u.isVip;
  clock.disabled = !illusionLanding(u);
  clock.textContent = !relicCharged(u, CLOCK_OF_ILLUSION) ? 'Create Illusion (Spent)'
    : clock.disabled ? 'Create Illusion (Unavailable)' : 'Create Illusion';
  if (!clock.hidden) clock.title = clock.disabled ? 'The Clock is spent, an illusion is already active, or no adjacent tile is open.'
    : 'Blink to the first open adjacent tile. The illusion can act next Player Phase.';
  grapnel.hidden = u.equipment?.id !== GRAPNEL_BRACER;
  grapnel.disabled = !grapnelTargets(u).length;
  grapnel.textContent = relicCharged(u, GRAPNEL_BRACER) ? 'Grapnel Pull' : 'Grapnel Pull (Spent)';
  shop.hidden = !canShopSite(u);
  shop.textContent = site?.kind === 'tavern' ? 'Enter Tavern' : 'Shop';
  visit.hidden = !canVisitSite(site);
  undo.hidden = !(moveOrigin && moveOrigin.unit === u);
  menu.hidden = false;
}

// Hide the unit action panel without changing game state.
function hideUnitActions() {
  let m = document.getElementById('actionMenu');
  if (m)
    m.hidden = true;
}
