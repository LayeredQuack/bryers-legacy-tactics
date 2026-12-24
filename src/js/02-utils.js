/* Shared general-purpose helpers. */

// Copy JSON-compatible game data so changes to the copy do not affect the original.
function clone(o) {
  return JSON.parse(JSON.stringify(o));
}

// Limit a number to the inclusive lower and upper bounds.
function clamp(n, a, b) {
  return Math.max(a, Math.min(b, n));
}

// Choose a uniformly random element from a list.
function pick(a) {
  return a[Math.floor(Math.random() * a.length)];
}

// Draw a uniformly random integer between the two inclusive endpoints.
function rint(a, b) {
  return a + Math.floor(Math.random() * (b - a + 1));
}

// Convert array entries to text, trim them, and discard empty names.
function cleanNames(names) {
  return Array.isArray(names) ? names.map(n => String(n).trim()).filter(Boolean) : [];
}

// Return a shuffled copy using a Fisher–Yates pass, leaving the input list untouched.
function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = rint(0, i);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Return a promise that resolves after the requested delay, in milliseconds. Simulated battles never wait.
function sleep(ms) {
  return simulating ? Promise.resolve() : new Promise(r => setTimeout(r, ms));
}

// Escape characters that have special meaning in HTML text or double-quoted attributes.
function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
