/* Playtest Lab: play many whole runs with Auto Play and no animation, then report where runs end and what helped.
 * The numbers compare blocks, cards, and omens with each other. Auto Play is not a skilled player, so its clear rates run low.
 */

const LAB_TURN_LIMIT = 45;

// Runs replace these objects instead of editing them, so holding references is enough to put the game back.
function stashGame() {
  const held = { units, selected, inspected, reachable, level, playerPhase, locked, visited, destroyedSites, currentKing, run, instructorPool, nextUnitCursor, settlementLoot,
    mapLayout, blockState, blockStartStatus, blockClearStatus, briefing, developerAutoPlay };
  return () => {
    ({ units, selected, inspected, reachable, level, playerPhase, locked, visited, destroyedSites, currentKing, run, instructorPool, nextUnitCursor, settlementLoot,
      mapLayout, blockState, blockStartStatus, blockClearStatus, briefing } = held);
    setDeveloperAutoPlay(held.developerAutoPlay);
  };
}

async function runPlaytestLab() {
  const button = document.getElementById('labStart'), output = document.getElementById('labReport'), runs = Number(document.getElementById('labRuns').value) || 10;
  if (simulating || boardBusy() || !mapLayout || (!playerPhase && !locked)) return;
  button.disabled = true;
  const restore = stashGame();
  let report = null;
  simulating = true;
  try {
    report = await simulateRuns(runs, (done, total) => { output.innerHTML = '<p class="hint">Playing run ' + done + ' of ' + total + '…</p>'; });
  } catch (error) {
    console.error('Playtest Lab failed', error);
    output.innerHTML = '<p class="warning">The simulation stopped: ' + escapeHtml(error.message) + '</p>';
  } finally {
    restore();
    simulating = false;
    sizeBattlefield(mapLayout.terrain[0].length, mapLayout.terrain.length);
    updateUI();
    draw();
    button.disabled = false;
  }
  if (report) output.innerHTML = labReportHtml(report);
}

// Call with simulating already on. Each run lasts until defeat, a stalemate, or two full rounds.
async function simulateRuns(count, onProgress = () => {}, { maxBlocks = blockList().length * 2, startingLevel = 1 } = {}) {
  const report = { runs: [], blocks: new Map(), cards: new Map(), omens: new Map() };
  for (let i = 0; i < count; i++) {
    onProgress(i + 1, count);
    await new Promise(resolve => setTimeout(resolve, 0));
    report.runs.push(await simulateRun(report, startingLevel, maxBlocks));
  }
  return report;
}

const tally = (map, key) => { if (!map.has(key)) map.set(key, { key, tries: 0, wins: 0, turns: 0, lost: 0, bonus: 0, cleared: 0 }); return map.get(key); };

async function simulateRun(report, startingLevel, maxBlocks) {
  newGame({ startingLevel });
  let party = 0;
  for (let blocks = 0; blocks < maxBlocks;) {
    if (blockStartPending()) {
      briefing.omen = pick([null, ...briefing.omens]);
      party = alive('blue').length;
      beginBlock();
    }
    const outcome = await simulateBlock(), entry = tally(report.blocks, level), omen = blockState.omen ? tally(report.omens, blockState.omen) : null;
    for (const row of [entry, omen]) {
      if (!row) continue;
      row.tries++;
      row.turns += blockState.turns + 1;
      row.lost += Math.max(0, party - alive('blue').filter(u => !isIllusion(u)).length);
      row.bonus += Number(blockState.bonusMet);
      row.wins += Number(outcome === 'won');
    }
    if (outcome !== 'won') return finishSimulatedRun(report, outcome);
    blocks++;
    const cleared = level;
    while (level === cleared && autoVictoryStep());
  }
  return finishSimulatedRun(report, 'finished');
}

function finishSimulatedRun(report, outcome) {
  for (const id of new Set(run.cards)) {
    const row = tally(report.cards, id);
    row.tries++;
    row.cleared += run.cleared;
  }
  return { outcome, cleared: run.cleared, kills: run.kills, level };
}

async function simulateBlock() {
  while (!locked) {
    if (blockState.turns >= LAB_TURN_LIMIT) return 'stalemate';
    const unit = alive('blue').find(canUnitAct);
    if (unit) await takeDeveloperAutoAction(unit);
    else {
      await endPlayerTurn();
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }
  // The victory reveal hangs off a few resolved promises.
  for (let i = 0; i < 50 && blockClearStatus && !blockClearStatus.ready; i++) await Promise.resolve();
  return currentVictoryScreen() ? 'won' : 'lost';
}

function labReportHtml(report) {
  const mean = (list, key) => list.length ? list.reduce((sum, item) => sum + item[key], 0) / list.length : 0, average = mean(report.runs, 'cleared');
  const share = row => Math.round(row.wins / row.tries * 100) + '%', per = (row, key) => (row[key] / row.tries).toFixed(1);
  const blocks = [...report.blocks.values()].sort((a, b) => a.key - b.key).map(row => '<tr><th>' + row.key + ' ' + escapeHtml(blockList()[(row.key - 1) % blockList().length]?.name || '') + '</th><td>' + row.tries + '</td><td>' + share(row) + '</td><td>' + per(row, 'turns') + '</td><td>' + per(row, 'lost') + '</td><td>' + Math.round(row.bonus / row.tries * 100) + '%</td></tr>').join('');
  const cards = [...report.cards.values()].filter(row => row.tries > 1).sort((a, b) => b.cleared / b.tries - a.cleared / a.tries).map(row => '<tr><th>' + escapeHtml(cardById(row.key)?.name || row.key) + '</th><td>' + row.tries + '</td><td>' + per(row, 'cleared') + '</td></tr>').join('');
  const omens = [...report.omens.values()].map(row => '<tr><th>' + escapeHtml(omenConfig().list.find(omen => omen.id === row.key)?.name || row.key) + '</th><td>' + row.tries + '</td><td>' + share(row) + '</td></tr>').join('');
  return '<p><b>' + report.runs.length + ' runs</b>, ' + average.toFixed(1) + ' blocks cleared on average, best ' + Math.max(...report.runs.map(entry => entry.cleared)) + '.</p>'
    + '<div class="table-wrap"><table><thead><tr><th>Block</th><th>Tries</th><th>Cleared</th><th>Turns</th><th>Units lost</th><th>Bonus</th></tr></thead><tbody>' + blocks + '</tbody></table></div>'
    + (cards ? '<div class="table-wrap"><table><thead><tr><th>Fate Card</th><th>Runs</th><th>Blocks cleared</th></tr></thead><tbody>' + cards + '</tbody></table></div>' : '')
    + (omens ? '<div class="table-wrap"><table><thead><tr><th>Omen</th><th>Tries</th><th>Cleared</th></tr></thead><tbody>' + omens + '</tbody></table></div>' : '');
}
