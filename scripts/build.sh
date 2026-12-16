#!/usr/bin/env bash
# Build both release variants by default; standalone always embeds the sprite sheet.
set -euo pipefail

usage() {
  printf 'Usage: %s [--standalone | --embed-assets]\n' "${0##*/}"
  printf '  No flags: build both the regular and the standalone versions.\n'
  printf '  --standalone: build only the embedded version (--embed-assets is an alias).\n'
}

standalone_only=false
if (( $# > 1 )); then usage >&2; exit 2; fi
if (( $# == 1 )); then
  case "$1" in
    --standalone|--embed-assets) standalone_only=true ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; exit 2 ;;
  esac
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="$ROOT/src"
DIST="$ROOT/dist"
SPRITE_REL='assets/sprites/blt-sprites.png'
SPRITE="$SRC/$SPRITE_REL"
MANIFEST="$SRC/assets/sprite-manifest.js"

if [[ ! -r "$SPRITE" || ! -s "$SPRITE" ]]; then
  printf 'Missing or empty sprite sheet: %s\n' "$SPRITE" >&2
  exit 1
fi

# Prepare the portable manifest once. The regular build uses the source manifest.
manifest_text="$(cat "$MANIFEST")"
expected="globalThis.BLT.spriteSheetUrl = '$SPRITE_REL';"
if [[ "$manifest_text" != *"$expected"* ]]; then
  printf 'Expected sprite URL assignment not found in %s.\n' "$MANIFEST" >&2
  exit 1
fi
# No platform-specific base64 wrap flags: normalize both GNU and BSD output.
sprite_base64="$(base64 < "$SPRITE" | tr -d '\r\n')"
replacement="globalThis.BLT.spriteSheetUrl = 'data:image/png;base64,$sprite_base64';"
embedded_manifest="${manifest_text/"$expected"/"$replacement"}"

mkdir -p "$DIST"

# Write one HTML variant from the same source files, in dependency order.
write_html() {
  local output="$1" embed="$2"
  {
    cat "$SRC/html/head.html"
    printf '<style>'
    cat "$SRC/css/game.css"
    printf '</style>'
    cat "$SRC/html/body.html"
    printf '<script>'
    cat "$SRC/js/00-namespace.js"
    printf '\n'
    cat "$SRC/js/01-state.js"
    printf '\n'
    cat "$SRC/js/02-utils.js"
    printf '\n'
    cat "$SRC/js/03-config.js"
    printf '\n'
    cat "$SRC/js/04-items.js"
    printf '\n'
    cat "$SRC/js/05-units.js"
    printf '\n'
    cat "$SRC/js/06-map-generation.js"
    printf '\n'
    cat "$SRC/js/07-blocks.js"
    printf '\n'
    cat "$SRC/js/08-combat.js"
    printf '\n'
    cat "$SRC/js/09-economy.js"
    printf '\n'
    cat "$SRC/js/10-save-load.js"
    printf '\n'
    if [[ "$embed" == true ]]; then
      printf '%s\n' "$embedded_manifest"
    else
      cat "$MANIFEST"
    fi
    printf '\n'
    cat "$SRC/js/11-render-board.js"
    printf '\n'
    cat "$SRC/js/12-ui-selected-unit.js"
    printf '\n'
    cat "$SRC/js/13-ui-run-status.js"
    printf '\n'
    cat "$SRC/js/14-ui-trade.js"
    printf '\n'
    cat "$SRC/js/15-ui-shop-tavern.js"
    printf '\n'
    cat "$SRC/js/16-ui-settings.js"
    printf '\n'
    cat "$SRC/js/17-input.js"
    printf '\n'
    cat "$SRC/js/game.js"
    printf '</script>'
    cat "$SRC/html/foot.html"
  } > "$output"
}

if [[ "$standalone_only" == false ]]; then
  regular="$DIST/bryersLegacyTactics.html"
  write_html "$regular" false
  cp "$SRC/data/bltConfigs.json" "$DIST/bltConfigs.json"
  mkdir -p "$DIST/assets/sprites"
  cp "$SPRITE" "$DIST/$SPRITE_REL"
  printf 'Regular build complete:\n  %s\n  %s\n  %s\n' "$regular" "$DIST/bltConfigs.json" "$DIST/$SPRITE_REL"
fi

standalone="$DIST/bryersLegacyTactics.standalone.html"
write_html "$standalone" true
printf 'Standalone build complete:\n  %s\n' "$standalone"
