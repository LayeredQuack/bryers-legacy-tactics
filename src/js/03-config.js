/* Configuration fallback, validation, and loader.
 * Kept separate from gameplay so config schema changes are isolated.
 */

// DEFAULT_CONFIG is embedded by the build from src/data/bltConfigs.json, so there is one copy to edit.

// Check that the required top-level sections and roster arrays exist; this is not deep validation.
function isConfig(value) {
  return !!(value && value.units && value.game && value.roster && Array.isArray(value.specialItems) && value.map
    && (!Object.hasOwn(value.game, 'enableDeveloperTools') || typeof value.game.enableDeveloperTools === 'boolean')
    && Array.isArray(value.roster.preferredPlayerNames) && Array.isArray(value.roster.instructors));
}

// Bring an older configuration up to the current rules without touching its other edits.
// Version 23: class Speed decides follow-up attacks. Version 24: horses are gear, so Knights walk at foot speed.
const CONFIG_VERSION = 24;
function upgradeConfig(config, force = false) {
  const version = force ? 0 : Number(config.game.configVersion || 0);
  if (version >= CONFIG_VERSION) return;
  for (const item of DEFAULT_CONFIG.specialItems) {
    if (!config.specialItems.some(entry => entry.id === item.id)) config.specialItems.push(clone(item));
  }
  const knight = config.units.knight;
  if (knight?.moveDistance === 9) knight.moveDistance = DEFAULT_CONFIG.units.knight.moveDistance;
  if (knight?.speed === 15) knight.speed = DEFAULT_CONFIG.units.knight.speed;
  if (version < 23) {
    for (const [type, unit] of Object.entries(config.units)) {
      if (DEFAULT_CONFIG.units[type]) unit.speed = DEFAULT_CONFIG.units[type].speed;
    }
    for (const key of ['combat', 'eliteEnemies', 'enemyDifficulty', 'reinforcements']) config.game[key] = clone(DEFAULT_CONFIG.game[key]);
  }
  config.fateCards ||= clone(DEFAULT_CONFIG.fateCards);
  config.omens ||= clone(DEFAULT_CONFIG.omens);
  config.game.configVersion = CONFIG_VERSION;
}

// Validate and copy a configuration into active game state, recording where it came from.
function applyConfig(value, source) {
  if (!isConfig(value)) throw new Error('Invalid configuration schema.');
  const next = clone(value);
  upgradeConfig(next);
  cfg = next;
  configSource = source;
}

// Use the JSON beside the page when it can be fetched, or the copy built into the page. Then show the title.
async function loadConfig() {
  try {
    const response = await fetch('bltConfigs.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not fetch bltConfigs.json.');
    applyConfig(await response.json(), 'bltConfigs.json');
  } catch {
    cfg = clone(DEFAULT_CONFIG);
    configSource = 'built-in configuration';
  }
  showTitleScreen();
}

// Read a chosen JSON file and start a fresh run only if it can be applied.
async function loadConfigFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    applyConfig(JSON.parse(await file.text()), file.name);
    newGame();
    notify('Loaded configuration ' + escapeHtml(file.name) + '.');
  } catch (e) {
    notify('<b>Configuration not loaded.</b> ' + escapeHtml(e.message || 'Invalid JSON.'));
  } finally {
    event.target.value = '';
  }
}
