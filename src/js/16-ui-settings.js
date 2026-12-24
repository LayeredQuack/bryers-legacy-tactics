/* Settings menu, saved display preferences, and the information panels opened from the rail. */

const PREFS_KEY = 'bltPreferencesV1';
const PREF_CHOICES = Object.freeze({
  battleScenes: { label: 'Battle scenes', values: [['full', 'Full'], ['quick', 'Quick'], ['off', 'Map only']] },
  fastWalk: { label: 'Unit movement', values: [[false, 'Normal'], [true, 'Fast']] },
  grid: { label: 'Map grid', values: [[true, 'On'], [false, 'Off']] },
  confirmEnd: { label: 'Confirm End Turn', values: [[true, 'On'], [false, 'Off']] }
});
let gamePrefs = { battleScenes: 'full', fastWalk: false, grid: true, confirmEnd: true };

function initGamePreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY)) || {};
    for (const [key, { values }] of Object.entries(PREF_CHOICES)) if (values.some(([value]) => value === saved[key])) gamePrefs[key] = saved[key];
  } catch { /* Preferences are optional. */ }
  const host = document.getElementById('preferences');
  for (const [key, { label, values }] of Object.entries(PREF_CHOICES)) {
    const slot = document.createElement('div');
    host.append(slot);
    mountSegmentedControl(slot, {
      label, choices: values.map(([value, text]) => ({ value, label: text })), value: gamePrefs[key],
      onChange: value => {
        gamePrefs[key] = value;
        try { localStorage.setItem(PREFS_KEY, JSON.stringify(gamePrefs)); } catch { /* Keep the choice for this session. */ }
        draw();
      }
    });
  }
}

function settingsOpen() {
  return !document.getElementById('settingsMenu').hidden;
}

function toggleSettings(show = !settingsOpen()) {
  if (show === settingsOpen()) return;
  document.getElementById('settingsMenu').hidden = !show;
  document.getElementById('settingsButton').setAttribute('aria-expanded', String(show));
  scheduleDeveloperAutoPlay();
}

function closeSettings() {
  toggleSettings(false);
}

// Open the browser's file picker for a local game configuration.
function openConfigPicker() {
  document.getElementById('configFile').click();
}

let openInfoKey = null;

// Keep at most one panel open. Selecting its own button again closes it.
function toggleInfoPopover(key) {
  if (openInfoKey === key) return closeInfoPopover();
  closeInfoPopover(false);
  openInfoKey = key;
  document.getElementById('panel-' + key).hidden = false;
  document.getElementById('rail-' + key).setAttribute('aria-expanded', 'true');
  renderInfoPanel();
}

function closeInfoPopover(restoreFocus = true) {
  if (!openInfoKey) return false;
  const opener = document.getElementById('rail-' + openInfoKey);
  document.getElementById('panel-' + openInfoKey).hidden = true;
  opener.setAttribute('aria-expanded', 'false');
  openInfoKey = null;
  if (restoreFocus) opener.focus({ preventScroll: true });
  return true;
}
