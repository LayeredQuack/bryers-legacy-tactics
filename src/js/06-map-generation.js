/* Map, terrain, settlement, and movement subsystem.
 * Extracted in Phase 2, Step 6. Interfaces remain stable while later steps
 * migrate map callers to BLT.map.
 */

globalThis.BLT.map = globalThis.BLT.map || {};
globalThis.BLT.map.moduleName = 'map-terrain-generation';

// Read the current terrain rows or use the configured static map.
function mapTerrain() {
  return mapLayout && Array.isArray(mapLayout.terrain) ? mapLayout.terrain : cfg.map.terrain;
}

// Read the current site list or use configured static sites.
function mapSites() {
  return mapLayout && Array.isArray(mapLayout.sites) ? mapLayout.sites : (cfg.map.sites || []);
}

// Keep existing terrain callers pointed at the active map terrain.
function terrain() {
  return mapTerrain();
}

// Read the map generation settings or supply built-in defaults.
function generatedMapSettings() {
  return cfg.game.mapGeneration || {
    enabled: true,
    width: W,
    height: H,
    forestChance: .12,
    mountainChance: .04,
    waterChance: .04,
    townCount: 2,
    castleDefense: 2
  };
}

// Check that a saved layout has the expected board dimensions and a site list.
function layoutIsValid(layout) {
  return !!(layout && Array.isArray(layout.terrain) && layout.terrain.length === H
    && layout.terrain.every(r => typeof r === 'string' && r.length === W) && Array.isArray(layout.sites));
}

// Create an independent layout from the configured static map.
function layoutFallback() {
  return {
    terrain: (cfg.map.terrain || []).slice(),
    sites: clone(cfg.map.sites || []),
    generated: false,
    level: level
  };
}

// Identify terrain an ordinary unit cannot enter; bridges are not blocked.
function terrainBlocked(code) {
  return code === 'M' || code === 'W';
}

// Check climbing and water-crossing gear before treating a tile as impassable.
function terrainBlockedFor(unit, code) {
  return code === 'M' ? !hasItemAbility(unit, 'climbMountains') : code === 'W'
    ? !hasItemAbility(unit, 'crossWater') : false;
}

// Check that a tile is in bounds, passable without gear, and free of units and sites.
function mapCellIsFree(x, y) {
  return x >= 0 && x < W && y >= 0 && y < H && !terrainBlocked(tile(x, y)) && !at(x, y) && !siteAt(x, y);
}

// Add a scenario-specific site to the current map and assign it a unique ID within the layout.
function addScenarioSite(kind, name, x, y) {
  if (!mapLayout) return null;
  let id = kind + '-l' + level + '-' + mapLayout.sites.length,
    site = { id, kind, name, x, y };
  mapLayout.sites.push(site);
  return site;
}
const mapSteps = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const westEdge = 4, eastEdge = 10;

// Check whether coordinates lie inside the battlefield grid.
function mapInBounds(x, y) {
  return x >= 0 && x < W && y >= 0 && y < H;
}

// Convert a setting into a probability between zero and one, using a fallback for invalid values.
function mapProbability(value, fallback) {
  const n = Number(value ?? fallback);
  return Number.isFinite(n) ? clamp(n, 0, 1) : fallback;
}

// Create an editable board filled with open ground.
function plainTerrain() {
  return Array.from({ length: H }, () => Array(W).fill('G'));
}

// Carve a continuous north-to-south river and put one bridge on the crossing row.
function cutRiver(rows, crossing) {
  // Each bend joins both columns so the water never breaks at a diagonal seam.
  const bridgeX = rint(7, 9);
  rows[crossing][bridgeX] = 'B';
  for (const direction of [-1, 1]) {
    let x = bridgeX;
    for (let y = crossing + direction; y >= 0 && y < H; y += direction) {
      const next = Math.abs(y - crossing) > 1 && Math.random() < .58
        ? clamp(x + (Math.random() < .5 ? -1 : 1), 7, 9) : x;
      rows[y][x] = rows[y][next] = 'W';
      x = next;
    }
  }
}

// Build a connected mountain spine on one side of the reserved crossing row.
function raiseRidge(rows, crossing, side, density) {
  // The valley floor/crossing row never becomes a peak. The ridge bends and
  // widens in places, but its spine uses joined cells rather than scattered dots.
  const lo = side < 0 ? 1 : crossing + 2, hi = side < 0 ? crossing - 2 : H - 2;
  const x0 = westEdge + rint(0, 1), x1 = eastEdge - rint(0, 1);
  let y = rint(lo, hi);
  // Place a peak only on open ground outside the reserved crossing row.
  const mountain = (x, yy) => {
    if (rows[yy]?.[x] === 'G' && yy !== crossing)
      rows[yy][x] = 'M';
  };
  for (let x = x0; x <= x1; x++) {
    mountain(x, y);
    if (x > x0 && x < x1 && Math.random() < .56) {
      const old = y;
      y = clamp(y + (Math.random() < .5 ? -1 : 1), lo, hi);
      mountain(x, old);
      mountain(x, y);
    }
    if (Math.random() < .23 + density * .65)
      mountain(x, y + (Math.random() < .55 ? side : -side));
  }
}

// Remove mountain groups of fewer than three orthogonally connected tiles.
function trimMountainFragments(rows) {
  const seen = new Set();
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (rows[y][x] !== 'M' || seen.has(i)) continue;
      const group = [[x, y]];
      seen.add(i);
      for (let at = 0; at < group.length; at++) {
        const [px, py] = group[at];
        for (const [dx, dy] of mapSteps) {
          const nx = px + dx, ny = py + dy, j = ny * W + nx;
          if (rows[ny]?.[nx] === 'M' && !seen.has(j)) {
            seen.add(j);
            group.push([nx, ny]);
          }
        }
      }
      if (group.length < 3)
        for (const [px, py] of group)
          rows[py][px] = 'G';
    }
}

// Add ponds and forests to open ground while preserving the crossing row.
function decorateLand(rows, crossing, forest, water) {
  const ponds = water === 0 ? 0 : Math.floor(water * 12) + (Math.random() < water * 3 ? 1 : 0);
  for (let n = 0; n < ponds; n++) {
    const x = rint(westEdge + 1, eastEdge - 1), y = rint(1, H - 2);
    if (y === crossing || rows[y][x] !== 'G') continue;
    for (const [dx, dy] of [[0, 0], pick(mapSteps)]) {
      const nx = x + dx, ny = y + dy;
      if (ny !== crossing && rows[ny]?.[nx] === 'G')
        rows[ny][nx] = 'W';
    }
  }
  for (let y = 1; y < H - 1; y++)
    for (let x = westEdge; x <= eastEdge; x++) {
      if (y !== crossing && rows[y][x] === 'G' && Math.random() < forest)
        rows[y][x] = 'F';
    }
}

// Flood-fill passable terrain to verify that ordinary units can reach every walkable tile.
function allDryCellsConnected(rows) {
  const queue = [[0, 0]], seen = new Set([0]);
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i];
    for (const [dx, dy] of mapSteps) {
      const nx = x + dx, ny = y + dy, j = ny * W + nx;
      if (mapInBounds(nx, ny) && !seen.has(j) && !terrainBlocked(rows[ny][nx])) {
        seen.add(j);
        queue.push([nx, ny]);
      }
    }
  }
  return seen.size === rows.reduce((sum, row) => sum + row.filter(code => !terrainBlocked(code)).length, 0);
}

// Classify a candidate town tile as valley, foothill, or neither.
function townLandform(rows, x, y) {
  // Look for a mountain two to four tiles away in the specified north or south direction.
  const peak = dir =>
    [2, 3, 4].some(d => rows[y + d * dir]?.[x] === 'M');
  if (peak(-1) && peak(1)) return 'valley';
  if (mapSteps.some(([dx, dy]) => rows[y + dy]?.[x + dx] === 'M')) return 'foothill';
  return null;
}

// Choose a free walkable site, optionally favoring valleys and foothills.
function chooseMapSite(rows, sites, minX, maxX, preferLandforms = false) {
  const choices = [], valleys = [], foothills = [];
  for (let y = 1; y < H - 1; y++)
    for (let x = minX; x <= maxX; x++) {
      if (terrainBlocked(rows[y][x]) || rows[y][x] === 'B' || sites.some(site => site.x === x
        && site.y === y)) continue;
      const cell = { x, y };
      choices.push(cell);
      if (preferLandforms) {
        const mark = townLandform(rows, x, y);
        if (mark === 'valley')
          valleys.push(cell);
        else if (mark === 'foothill')
          foothills.push(cell);
      }
    }
  if (preferLandforms && (valleys.length || foothills.length))
    return pick(valleys.length && (!foothills.length || Math.random() < .62) ? valleys : foothills);
  return choices.length ? pick(choices) : null;
}

// Add towns, fortresses, or a stronghold when the current scenario calls for them.
function applyBlockMapFeatures() {
  const block = activeBlock(), current = currentBlock();
  if (!mapLayout) return;
  if (block.id === 'structure')
    while (mapLayout.sites.length < Number(block.settlements || 5)) {
      const p = chooseMapSite(terrain(), mapLayout.sites, westEdge, eastEdge,
        Math.random() < mapProbability(generatedMapSettings().foothillSettlementChance, .55));
      if (!p) break;
      const site = addScenarioSite('town',
        ['Oakrest', 'Lakeside', 'Dawnford', 'Highmere'][mapLayout.sites.length % 4], p.x, p.y);
      const landform = townLandform(terrain(), p.x, p.y);
      if (landform)
        site.landform = landform;
    }
  if (block.id === 'strategy') {
    addScenarioSite('fortress', 'Eastwatch Fortress', 13, 2);
    addScenarioSite('fortress', 'Redgate Fortress', 13, 8);
  }
  if (block.id === 'blade') {
    addScenarioSite('stronghold', 'Crimson Stronghold', 13, 5);
  }
  if (current.id === 'gauntlet')
    log('<b>The Gauntlet trial:</b> ' + activeBlock().name + '. Defeat all three Kings.');
}

// Generate a connected battlefield, retry invalid layouts, and place the standard sites.
function generateMapLayout() {
  const opt = generatedMapSettings();
  if (opt.enabled === false) {
    mapLayout = layoutFallback();
    return mapLayout;
  }
  const block = activeBlock(), nav = block.id === 'navigation';
  const forest = mapProbability(block.forestChance ?? opt.forestChance, nav ? .24 : .12);
  const mountain = mapProbability(block.mountainChance ?? opt.mountainChance, nav ? .12 : .04);
  const water = mapProbability(block.waterChance ?? opt.waterChance, nav ? .16 : .04);
  const riverChance = mapProbability(block.riverChance ?? opt.riverChance, nav ? .48 : .26);
  const valleyChance = mapProbability(block.valleyChance ?? opt.valleyChance, .42);
  const hasRiver = Math.random() < riverChance,
    pair = mountain > 0 && Math.random() < valleyChance;
  const crossing = rint(3, H - 4), side = Math.random() < .5 ? -1 : 1;
  let rows;
  for (let attempt = 0; attempt < 16; attempt++) {
    const candidate = plainTerrain();
    if (hasRiver)
      cutRiver(candidate, crossing);
    if (mountain) {
      raiseRidge(candidate, crossing, side, mountain);
      if (pair)
        raiseRidge(candidate, crossing, -side, mountain);
      trimMountainFragments(candidate);
    }
    decorateLand(candidate, crossing, forest, water);
    if (mountain && !candidate.some(row => row.includes('M'))) continue;
    if (allDryCellsConnected(candidate)) {
      rows = candidate;
      break;
    }
  }
  // Bounded backstop: a river and a short west-bank ridge still preserve the
  // crossing, both deployment zones, and access to all passable tiles.
  if (!rows) {
    rows = plainTerrain();
    if (hasRiver)
      cutRiver(rows, crossing);
    if (mountain)
      for (let x = 4; x <= 6; x++)
        rows[side < 0 ? 1 : H - 2][x] = 'M';
  }
  const sites = [];
  // Choose a tile and append a standard site, tagging its terrain setting when requested.
  const put = (id, kind, name, minX, maxX, prefer = false) => {
    const p = chooseMapSite(rows, sites, minX, maxX, prefer);
    if (!p) return;
    const site = { id, kind, name, ...p };
    const landform = kind === 'town' && townLandform(rows, p.x, p.y);
    if (landform)
      site.landform = landform;
    sites.push(site);
  };
  put('castle-l' + level, 'castle', 'Azure Castle', 4, 5);
  put('shop-l' + level, 'shop', "Wanderer's Shop", westEdge, eastEdge);
  put('tavern-l' + level, 'tavern', 'The Lantern Tavern', westEdge, eastEdge);
  const townCount = Math.min((eastEdge - westEdge + 1) * (H - 2), Math.max(0, Number(opt.townCount ?? 2) || 0));
  for (let i = 0; i < townCount; i++)
    put('town-l' + level + '-' + (i + 1), 'town',
      ['Greenfield', 'Riverwatch', 'Stonebridge', 'Willowmere'][i % 4], westEdge, eastEdge,
      Math.random() < mapProbability(opt.foothillSettlementChance, .55));
  mapLayout = {
    terrain: rows.map(r => r.join('')),
    sites,
    generated: true,
    terrainStyle: 'ridges',
    level
  };
  return mapLayout;
}

// Flood-fill outward from the target so enemies can route around rivers and ridges.
// This ignores occupancy; getReach enforces occupancy and movement limits on actual moves.
function terrainRouteDistances(unit, target) {
  const distances = new Map([[target.y * W + target.x, 0]]),
    queue = [[target.x, target.y]];
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i], steps = distances.get(y * W + x) + 1;
    for (const [dx, dy] of mapSteps) {
      const nx = x + dx, ny = y + dy, j = ny * W + nx;
      if (mapInBounds(nx, ny) && !distances.has(j) && !terrainBlockedFor(unit, tile(nx, ny))) {
        distances.set(j, steps);
        queue.push([nx, ny]);
      }
    }
  }
  return distances;
}

// Return the damage reduction from an intact castle under the unit.
function siteDefense(u) {
  let s = u && siteAt(u.x, u.y);
  return s && s.kind === 'castle' && !isDestroyed(s) ? Number((cfg.game.mapGeneration || {}).castleDefense
    ?? cfg.map.castleDefense ?? 2) : 0;
}

// Add forest cover and any intact-castle defense for the tile.
function terrainDefense(u) {
  return (tile(u.x, u.y) === 'F' ? 1 : 0) + siteDefense(u);
}

// Read the share of maximum HP restored at intact sites at phase start.
function settlementTurnHealFraction() {
  return Math.max(0, Math.min(1, Number((cfg.game.settlementLootProgression || {}).startTurnHealFraction ?? .15)
    || 0));
}

// Apply start-of-phase recovery to living teammates on intact sites and log actual healing.
function healUnitsOnSettlements(team) {
  let fraction = settlementTurnHealFraction();
  if (!fraction) return;
  for (const unit of alive(team)) {
    let site = siteAt(unit.x, unit.y);
    if (!site || isDestroyed(site)) continue;
    let max = maxHitPoints(unit),
      before = unit.hp,
      amount = Math.max(1, Math.ceil(max * fraction));
    unit.hp = Math.min(max, unit.hp + amount);
    if (unit.hp > before)
      log(site.name + ' restores ' + unit.name + ' for <b>' + (unit.hp - before) + ' HP</b>.');
  }
}

// Read the terrain code, treating a missing or out-of-bounds tile as blocked mountain.
function tile(x, y) {
  return terrain()[y]?.[x] || 'M';
}

// Find the map site located at the supplied coordinates.
function siteAt(x, y) {
  return mapSites().find(s => s.x === x && s.y === y);
}

// Build a level-specific key for tracking whether a site has been visited.
function siteKey(s) {
  return level + ':' + s.id;
}

// Return the site ID used to track destruction.
function destroyKey(s) {
  return s.id;
}

// Check whether the site has been recorded as destroyed.
function isDestroyed(s) {
  return !!(s && destroyedSites.has(destroyKey(s)));
}

// Check terrain and blockers for pathfinding; allies may be passed through.
function traversableFor(u, x, y) {
  if (x < 0 || y < 0 || x >= W || y >= H || terrainBlockedFor(u, tile(x, y))) return false;
  let blocker = at(x, y);
  return !blocker || blocker === u || blocker.team === u.team;
}

// Check that a unit can end movement on a passable, unoccupied tile.
function openDestination(x, y, u = null) {
  return x >= 0 && y >= 0 && x < W && y < H && !terrainBlockedFor(u, tile(x, y)) && !at(x, y);
}

// Measure Manhattan distance: horizontal plus vertical tiles, without diagonals.
function distance(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

// Find empty landing tiles within the unit's movement budget by breadth-first search.
function getReach(u) {
  let seen = new Map([[u.x + ',' + u.y, 0]]), q = [[u.x, u.y, 0]], out = [];
  while (q.length) {
    let [x, y, d] = q.shift();
    if (d === effectiveMove(u)) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      let nx = x + dx, ny = y + dy, k = nx + ',' + ny;
      if (!seen.has(k) && traversableFor(u, nx, ny)) {
        seen.set(k, d + 1);
        q.push([nx, ny, d + 1]);
        if (openDestination(nx, ny, u))
          out.push([nx, ny]);
      }
    }
  }
  return out;
}

// Keep existing combat callers pointed at the combined terrain defense calculation.
function forestDef(u) {
  return terrainDefense(u);
}

// Record a visit and try to give the visiting unit the site's cached reward, or heal the unit if there is no item.
function visitSite(u, s) {
  if (!s || isDestroyed(s) || visited.has(siteKey(s))) return;
  visited.add(siteKey(s));
  log(u.name + ' visits <b>' + s.name + '</b>.');
  let item = settlementRewardFor(s);
  if (item) {
    addToBag(u, item, s.name);
  } else {
    let heal = Math.ceil(unitMaxHp(u) * .35);
    u.hp = Math.min(unitMaxHp(u), u.hp + heal);
    log(s.name + ' provides supplies and restores ' + u.name + ' for <b>' + heal + ' HP</b>.');
  }
}

// Mark an eligible site as destroyed when an enemy reaches it and let the enemy claim a compatible upgrade from its loot.
function destroySite(enemy, s) {
  if (!s || isDestroyed(s) || s.kind === 'fortress' || s.kind === 'stronghold' || s.kind === 'shop'
    || s.kind === 'tavern') return;
  // The reward was rolled for this specific settlement and level before either side reached it.
  let item = settlementRewardFor(s);
  destroyedSites.add(destroyKey(s));
  log('<b>' + enemy.name + '</b> destroys <b>' + s.name + '</b>; it becomes ruins.');
  if (item && weaponCanEquip(enemy, item) && weaponScore(item) > weaponScore(enemy.weapon)) {
    enemy.weapon = clone(item);
    log('<b>' + enemy.name + '</b> recovers ' + weaponIcon(item) + ' <b>' + item.name
      + '</b> from the ruins and equips it.');
  } else if (item) {
    log('A hidden reward is lost in the ruins.');
  }
}
