/* Phase 3, Step 12: Settings menu, configuration picker, and pane-order preferences. */

// Toggle the menu and keep its accessibility expansion state in sync.
function toggleSettings() {
  let menu = document.getElementById('settingsMenu'),
    button = document.getElementById('settingsButton'),
    show = !menu.classList.contains('show');
  menu.classList.toggle('show', show);
  button.setAttribute('aria-expanded', String(show));
}

// Close the menu and report its collapsed state to assistive technology.
function closeSettings() {
  let menu = document.getElementById('settingsMenu'),
    button = document.getElementById('settingsButton');
  if (menu) {
    menu.classList.remove('show');
    button.setAttribute('aria-expanded', 'false');
  }
}
const DEFAULT_PANE_ORDER = ['selected', 'orders', 'run', 'battlefield'],
  PANE_STORAGE_KEY = 'azureTacticsPaneOrderV3';

// Return the sidebar panes in their current document order.
function paneNodes() {
  return [...document.querySelectorAll('#sidePanes .pane')];
}

// Save the current pane order in browser storage, tolerating storage failures.
function savePaneOrder() {
  try {
    localStorage.setItem(PANE_STORAGE_KEY, JSON.stringify(paneNodes().map(p => p.dataset.pane)));
  } catch (e) {}
}

// Reorder known panes, then append any omitted panes in their default order.
function applyPaneOrder(order) {
  let host = document.getElementById('sidePanes'),
    byId = Object.fromEntries(paneNodes().map(p => [p.dataset.pane, p]));
  for (let id of order || []) {
    if (byId[id])
      host.appendChild(byId[id]);
  }
  for (let id of DEFAULT_PANE_ORDER) {
    if (byId[id] && !order?.includes(id))
      host.appendChild(byId[id]);
  }
}

// Move a pane one position in the chosen direction and save the new order.
function movePane(id, direction) {
  let panes = paneNodes(),
    index = panes.findIndex(p => p.dataset.pane === id),
    destination = index + direction;
  if (index < 0 || destination < 0 || destination >= panes.length) return;
  let host = document.getElementById('sidePanes');
  if (direction < 0)
    host.insertBefore(panes[index], panes[destination]);
  else
    host.insertBefore(panes[destination], panes[index]);
  savePaneOrder();
}

// Discard the stored preference and restore the default sidebar order.
function resetPaneOrder() {
  try {
    localStorage.removeItem(PANE_STORAGE_KEY);
  } catch (e) {}
  applyPaneOrder(DEFAULT_PANE_ORDER);
}

// Read the stored sidebar order or fall back to the default if unavailable.
function restorePaneOrder() {
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(PANE_STORAGE_KEY));
  } catch (e) {}
  if (Array.isArray(stored))
    applyPaneOrder(stored);
  else
    applyPaneOrder(DEFAULT_PANE_ORDER);
}

// Open the browser's file picker for a local game configuration.
function openConfigPicker() {
  document.getElementById('configFile').click();
}
