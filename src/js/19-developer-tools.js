/* Developer-only test controls and the Auto Play driver, which the Playtest Lab also uses. */

const developerDialog = document.getElementById('developerToolsDialog');
const developerRound = document.getElementById('developerRound');
const developerStart = document.getElementById('developerStart');
const developerMenuItem = document.getElementById('developerToolsMenuItem');
const DEV_BLOCK_CHOICES = Array.from({ length: 8 }, (_, i) => ({ value: i + 1, label: String(i + 1) }));
const DEV_AUTO_DELAY = 260;
const DEV_AUTO_SCREEN_DELAY = 1200;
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
    if (briefing) {
      briefing.omen = autoChooseOmen(briefing.omens);
      return beginBlock();
    }
    if (locked) return;
    const unit = autoPickUnit();
    if (!unit) return void endPlayerTurn();
    developerActing = true;
    takeAutoAction(unit).catch(error => console.error('Auto Play failed', error)).finally(() => {
      developerActing = false;
      scheduleDeveloperAutoPlay();
    });
  }, advancing || briefing ? DEV_AUTO_SCREEN_DELAY : DEV_AUTO_DELAY);
}
