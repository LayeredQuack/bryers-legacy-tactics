/* Phase 3, Step 12: Run Status, campaign header, board control display, and weapon triangle reference. */

// Display configured weapon matchups and damage adjustments in the sidebar.
function renderTriangleInfo() {
  let host = document.getElementById('triangleInfo');
  if (!host) return;
  let triangle = cfg.game && cfg.game.weaponTriangle,
    relationships = triangle && triangle.relationships || {};
  if (!triangle || !triangle.enabled) {
    host.innerHTML = '<strong>Weapon Triangle</strong><div class="triangleNote">Disabled.</div>';
    return;
  }
  let order = ['sword', 'axe', 'lance'], rows = [];
  for (let type of order) {
    let entry = relationships[type];
    if (!entry) continue;
    let beaten = relationships[entry.beats] || {},
      fromIcon = entry.icon || weaponIcon({ weaponType: type }),
      toIcon = beaten.icon || weaponIcon({ weaponType: entry.beats }),
      fromLabel = entry.label || weaponTypeLabel({ weaponType: type }),
      toLabel = beaten.label || weaponTypeLabel({ weaponType: entry.beats });
    rows.push('<div>' + escapeHtml(fromIcon) + ' <b>' + escapeHtml(fromLabel) + '</b> beats '
      + escapeHtml(toIcon) + ' <b>' + escapeHtml(toLabel) + '</b></div>');
  }
  let bonus = Number(triangle.damageBonus || 0),
    description = triangle.description || ('Advantage +' + bonus + ' damage; disadvantage −' + bonus + ' damage.');
  host.innerHTML = '<strong>Weapon Triangle</strong><div class="triangleRows">' + rows.join('')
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
  let available = alive('blue').filter(u => !u.hasMoved && !u.hasPerformedAction),
    next = document.getElementById('nextUnit'),
    unselect = document.getElementById('unselectUnit'),
    end = document.getElementById('endTurn');
  next.disabled = !playerPhase || locked || !available.length;
  document.getElementById('nextUnitLabel').textContent = available.length
    ? 'Next Unit (' + available.length + ')' : 'No Units Ready';
  if (unselect)
    unselect.disabled = locked || !(selected || actionUnit || healingMode);
  end.disabled = !playerPhase || locked;
}

// Refresh the run summary with the objective, roster, sites, King, gold, and totals.
function renderRunStatus() {
  let ready = mapSites().filter(s => !visited.has(siteKey(s)) && !isDestroyed(s)).length,
    ruins = destroyedSites.size;
  document.getElementById('runInfo').innerHTML = '<div class="stat"><span>Config</span><b>'
    + escapeHtml(configSource) + '</b></div><div class="stat"><span>Party Gold</span><b>' + partyGold()
    + ' g</b></div><div class="stat"><span>Block</span><b>' + blockNumber() + ' · '
    + escapeHtml(currentBlock().name) + ' · Cycle ' + currentBlockCycle()
    + '</b></div><div class="objectivePanel"><strong>Block Goal / Win Condition</strong><span>'
    + escapeHtml(currentBlock().objective
      || 'Defeat the enemy force.') + '</span></div><div class="stat"><span>Theme</span><b>'
    + escapeHtml(currentTheme().label) + '</b></div><div class="stat"><span>Difficulty Tier</span><b>'
    + (difficultyTier() + 1) + ' (every 2 levels)</b></div><div class="stat"><span>Company alive</span><b>'
    + alive('blue').length + ' / ' + cfg.game.startingPlayerCount
    + '</b></div><div class="stat"><span>Instructor King</span><b>' + (currentKing && !currentKing.dead
      ? 'Lv ' + currentKing.level : 'Defeated') + '</b></div><div class="stat"><span>Settlements</span><b class="'
    + (ready ? 'ready' : 'used') + '">' + ready + ' active · ' + ruins
    + ' ruins</b></div><div class="stat"><span>Run kills / damage</span><b>' + run.kills + ' / ' + run.damage
    + '</b></div><p class="help">After moving, choose Attack, Trade, Visit, Undo Move, or Wait. Undo returns the unit to where it started; trading an item spends the action.</p>';
}
