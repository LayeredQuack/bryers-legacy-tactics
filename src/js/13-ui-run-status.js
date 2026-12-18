/* Phase 3, Step 12: Run Status, campaign header, board control display, and weapon triangle reference. */

// Render the board badge key and configured weapon matchups in the Battlefield panel.
function renderTriangleInfo() {
  let host = document.getElementById('triangleInfo');
  if (!host) return;
  const key = ['staff', 'axe', 'sword', 'bow', 'lance'].map(weaponType => {
    const weapon = { weaponType };
    return '<span>' + weaponIcon(weapon) + ' ' + escapeHtml(weaponTypeLabel(weapon)) + '</span>';
  }).join('');
  const legend = '<strong>Equipped Weapons</strong><div class="weaponKey">' + key + '</div>';
  let triangle = cfg.game && cfg.game.weaponTriangle,
    relationships = triangle && triangle.relationships || {};
  if (!triangle || !triangle.enabled) {
    host.innerHTML = legend + '<strong>Weapon Triangle</strong><div class="triangleNote">Disabled.</div>';
    return;
  }
  let order = ['sword', 'axe', 'lance'], rows = [];
  for (let type of order) {
    let entry = relationships[type];
    if (!entry) continue;
    const from = { weaponType: type }, to = { weaponType: entry.beats };
    rows.push('<div>' + weaponIcon(from) + ' <b>' + escapeHtml(weaponTypeLabel(from)) + '</b> beats '
      + weaponIcon(to) + ' <b>' + escapeHtml(weaponTypeLabel(to)) + '</b></div>');
  }
  let bonus = Number(triangle.damageBonus || 0),
    description = triangle.description || ('Advantage +' + bonus + ' damage; disadvantage −' + bonus + ' damage.');
  host.innerHTML = legend + '<strong>Weapon Triangle</strong><div class="triangleRows">' + rows.join('')
    + '</div><div class="triangleNote">' + escapeHtml(description) + '</div>';
}

// Refresh the title and the current phase, campaign block, and theme labels.
function renderRunHeader() {
  document.title = cfg.game.title;
  document.querySelector('h1').textContent = '⚔ ' + cfg.game.title;
  document.getElementById('phase').textContent = (playerPhase ? 'Player' : 'Enemy') + ' Phase · Round '
    + currentBlockCycle() + ' · Block ' + blockNumber() + ': ' + currentBlock().name + ' · '
    + currentTheme().label + ' Theme';
}

// Refresh end-turn, unselect, and next-unit controls for the current phase.
function renderTurnControls() {
  let available = alive('blue').filter(canUnitMove),
    next = document.getElementById('nextUnit'),
    unselect = document.getElementById('unselectUnit'),
    end = document.getElementById('endTurn');
  next.disabled = !playerPhase || locked || !!tradeUnit || !!shopUnit || !available.length;
  document.getElementById('nextUnitLabel').textContent = available.length
    ? 'Next Unit (' + available.length + ')' : 'No Units Ready';
  if (unselect)
    unselect.disabled = locked || !(selected || actionUnit || healingMode);
  end.disabled = !playerPhase || locked || !!tradeUnit || !!shopUnit;
}

// Refresh the run summary with the objective, roster, sites, King, gold, and totals.
function renderRunStatus() {
  let ready = mapSites().filter(canVisitSite).length,
    ruins = destroyedSites.size;
  document.getElementById('runInfo').innerHTML = '<div class="stat"><span>Config</span><b>'
    + escapeHtml(configSource) + '</b></div><div class="stat"><span>Party Gold</span><b>' + partyGold()
    + ' g</b></div><div class="stat"><span>Block</span><b>' + blockNumber() + ' · '
    + escapeHtml(currentBlock().name) + ' · Cycle ' + currentBlockCycle()
    + '</b></div><div class="objectivePanel"><strong>Block Goal / Win Condition</strong><span>'
    + escapeHtml(blockObjective('Defeat the enemy force.')) + '</span></div><div class="stat"><span>Theme</span><b>'
    + escapeHtml(currentTheme().label) + '</b></div><div class="stat"><span>Difficulty Tier</span><b>'
    + (difficultyTier() + 1) + ' (every 2 levels)</b></div><div class="stat"><span>Company alive</span><b>'
    + alive('blue').filter(u => !isIllusion(u)).length + ' / ' + cfg.game.startingPlayerCount
    + '</b></div><div class="stat"><span>Instructor King</span><b>' + (currentKing && !currentKing.dead
      ? 'Lv ' + currentKing.level : 'Defeated') + '</b></div><div class="stat"><span>Settlements</span><b class="'
    + (ready ? 'ready' : 'used') + '">' + ready + ' active · ' + ruins
    + ' ruins</b></div><div class="stat"><span>Run kills / damage</span><b>' + run.kills + ' / ' + run.damage
    + '</b></div><p class="help">After moving, choose Attack, Trade, Visit, Undo Move, or Wait. Undo returns the unit to where it started; trading an item spends the action.</p>';
}
