/* Battle HUD: the top bar, phase banner, turn controls, and the rail panels. */

function renderHud() {
  const omen = currentOmen(), ready = playerPhase && !locked ? alive('blue').filter(unitReady).length : 0, phase = document.getElementById('phase');
  document.title = cfg.game.title;
  document.getElementById('hudBlock').textContent = currentBlock().name;
  document.getElementById('hudRound').textContent = 'Round ' + currentBlockCycle() + ' · Block ' + blockPositionInRound() + ' of ' + Math.max(1, blockList().length);
  document.getElementById('hudObjectives').innerHTML = objectiveItems();
  document.getElementById('hudBonus').innerHTML = bonusText() + blockRules().map(rule => '<span class="chip" title="' + escapeHtml(rule.text) + '">' + escapeHtml(rule.name) + '</span>').join('')
    + (omen ? '<span class="chip omen" title="' + escapeHtml(omen.text + ' Reward: ' + omen.reward) + '">' + escapeHtml(omen.name) + '</span>' : '');
  phase.textContent = playerPhase ? 'Player Phase' : 'Enemy Phase';
  phase.className = playerPhase ? 'phase blue' : 'phase red';
  document.getElementById('hudTurn').textContent = 'Turn ' + (blockState.turns + (playerPhase ? 1 : 0));
  document.getElementById('hudGold').textContent = partyGold().toLocaleString('en-US');
  document.getElementById('cardCount').textContent = (run.cards || []).length || '';
  const busy = !playerPhase || locked || !!tradeUnit || !!shopUnit, next = document.getElementById('nextUnit'), end = document.getElementById('endTurn');
  next.disabled = busy || !ready;
  document.getElementById('readyCount').textContent = ready;
  end.disabled = busy;
  end.classList.toggle('gold', !ready);
  end.classList.remove('asking');
  end.textContent = 'End Turn';
  document.getElementById('dangerToggle').setAttribute('aria-pressed', String(dangerZone));
  const hint = document.getElementById('hint');
  hint.textContent = targeting ? targeting.hint : '';
  hint.hidden = !targeting || forecastOpen();
  renderInfoPanel();
}

// A second click confirms when some units could still act.
let endTurnAsked = null;
function requestEndTurn() {
  const end = document.getElementById('endTurn'), ready = alive('blue').filter(unitReady).length;
  if (!playerPhase || locked || tradeUnit || shopUnit || boardBusy()) return;
  if (gamePrefs.confirmEnd && ready && endTurnAsked !== blockState.turns + ':' + ready) {
    endTurnAsked = blockState.turns + ':' + ready;
    end.textContent = ready + ' ready. End?';
    end.classList.add('asking');
    setTimeout(() => {
      endTurnAsked = null;
      if (end.classList.contains('asking')) renderHud();
    }, 2600);
    return;
  }
  endTurnAsked = null;
  endPlayerTurn();
}

function showPhaseBanner(team) {
  if (simulating) return Promise.resolve();
  const banner = document.getElementById('phaseBanner');
  banner.innerHTML = '<span>' + (team === 'blue' ? 'Player Phase' : 'Enemy Phase') + '</span><small>Turn ' + (blockState.turns + (team === 'blue' ? 1 : 0)) + '</small>';
  banner.className = 'phase-banner ' + team;
  banner.hidden = false;
  const length = developerAutoPlay || gamePrefs.fastWalk ? 550 : 1000;
  banner.style.setProperty('--sweep', length + 'ms');
  return sleep(length).then(() => { banner.hidden = true; });
}

// ---- Rail panels ----

function renderInfoPanel() {
  if (openInfoKey === 'army') document.getElementById('armyList').innerHTML = armyList('blue', 'Your company') + armyList('red', 'Enemy force');
  if (openInfoKey === 'cards') document.getElementById('cardList').innerHTML = collectionHtml();
  if (openInfoKey === 'help') document.getElementById('triangleInfo').innerHTML = triangleHtml();
}

function armyList(team, title) {
  const list = alive(team);
  return '<h3>' + title + ' <span>' + list.length + '</span></h3><ul class="army">' + list.map(u => '<li><button type="button" data-action="army-focus" data-unit="' + escapeHtml(u.id) + '" class="tone-' + unitPalette(u)
    + (team === 'blue' && playerPhase && !unitReady(u) ? ' spent' : '') + '">' + unitSpriteHtml(u) + '<span><b>' + escapeHtml(u.name) + '</b><small>Lv ' + u.level + ' ' + escapeHtml(stat(u.type).label) + '</small></span>'
    + itemIcon(u.weapon) + '<span class="army-hp"><b>' + u.hp + '</b>' + meter(u.hp, maxHitPoints(u)) + '</span></button></li>').join('') + '</ul>';
}

function focusArmyUnit(id) {
  const u = units.find(unit => unit.id === id && !unit.dead);
  if (!u || boardBusy() || tradeUnit || shopUnit) return;
  moveCursor(u.x, u.y);
  centerBattlefield(u);
  if (unitReady(u)) selectUnit(u);
  else inspectAt(u.x, u.y);
}

function cardHtml(card, { tag = 'div', attrs = '', copies = 0 } = {}) {
  const family = cardFamily(card.family);
  return '<' + tag + ' class="fate-card rarity-' + card.rarity + '" ' + attrs + '><span class="fc-family">' + iconSprite('family-' + card.family, 2) + '</span><b>' + escapeHtml(card.name) + (copies > 1 ? ' ×' + copies : '') + '</b>'
    + '<small>' + escapeHtml(card.rarity) + ' · ' + escapeHtml(family?.name || '') + '</small><p>' + escapeHtml(card.text) + '</p></' + tag + '>';
}

// Progress toward each family's set bonus.
function setProgressHtml(extra = null) {
  return '<ul class="sets">' + fateCards().families.map(family => {
    const have = familyCount(family.id), need = cardSetSize(), next = extra === family.id ? 1 : 0;
    return '<li class="' + (have >= need ? 'complete' : '') + '" title="' + escapeHtml(family.text) + '">' + iconSprite('family-' + family.id) + '<div><b>' + escapeHtml(family.name) + '</b><span class="pips">'
      + Array.from({ length: need }, (_, i) => '<i class="' + (i < have ? 'on' : i < have + next ? 'next' : '') + '"></i>').join('') + '</span><small><b>' + escapeHtml(family.set.name) + '</b> ' + escapeHtml(family.set.text) + '</small></div></li>';
  }).join('') + '</ul>';
}

function collectionHtml() {
  const cards = [...new Set(run.cards || [])].map(cardById).filter(Boolean);
  return (cards.length ? '<div class="card-row small-cards">' + cards.map(card => cardHtml(card, { copies: cardCopies(card.id) })).join('') + '</div>'
    : '<p class="hint">Win a block to draft your first Fate Card. Cards last for the whole run.</p>') + '<h3>Sets <span>collect ' + cardSetSize() + '</span></h3>' + setProgressHtml();
}

function triangleHtml() {
  const triangle = cfg.game.weaponTriangle, rel = triangle?.relationships || {};
  if (!triangle?.enabled) return '';
  return '<ul class="triangle">' + ['sword', 'axe', 'lance'].filter(type => rel[type]).map(type => '<li>' + itemIcon({ itemType: 'weapon', weaponType: type }) + '<b>' + escapeHtml(rel[type].label || type)
    + '</b> beats ' + itemIcon({ itemType: 'weapon', weaponType: rel[type].beats }) + '<b>' + escapeHtml(rel[rel[type].beats]?.label || rel[type].beats) + '</b></li>').join('') + '</ul><p>Advantage deals +'
    + triangle.damageBonus + ' damage, disadvantage −' + triangle.damageBonus + '. A unit that leads by ' + followUpSpeed() + ' Speed strikes again.</p>'
    + '<ul class="traits">' + Object.keys(cfg.units).map(type => '<li><b>' + escapeHtml(stat(type).label) + '</b> <em>' + escapeHtml(classTrait(type).name || '') + '</em> ' + escapeHtml(classTrait(type).text || '') + '</li>').join('') + '</ul>';
}
