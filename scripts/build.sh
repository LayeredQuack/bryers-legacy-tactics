#!/usr/bin/env bash
# Build Bryer's Legacy Tactics. Needs only bash and the standard base64, tr, sed, and find tools.
#   ./scripts/build.sh               both versions
#   ./scripts/build.sh --standalone  only the single-file version
set -euo pipefail

usage() {
  printf 'Usage: %s [--standalone]\n' "${0##*/}"
  printf '  No flags: build the folder version and the standalone version.\n'
  printf '  --standalone (or --embed-assets): build only the single-file version.\n'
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
CONFIG="$SRC/data/bltConfigs.json"
VERSION="$(tr -d ' \r\n' < "$ROOT/version.txt")"

fail() { printf 'Build failed: %s\n' "$1" >&2; exit 1; }

[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "version.txt must look like 1.2.3 (found '$VERSION')."
[[ -s "$CONFIG" ]] || fail "missing $CONFIG"

# Every PNG under src/assets ships with the game. Adding an image needs no build change.
assets=()
while IFS= read -r file; do assets+=("${file#"$SRC"/}"); done \
  < <(find "$SRC/assets" -type f -name '*.png' | LC_ALL=C sort)
(( ${#assets[@]} > 0 )) || fail 'no PNG files found under src/assets'

entries=()
while IFS= read -r line || [[ -n "$line" ]]; do
  line="${line%$'\r'}"
  [[ -z "$line" || "$line" == \#* ]] && continue
  [[ "$line" == @config || "$line" == @assets || -f "$SRC/$line" ]] || fail "build-order.txt lists a missing file: $line"
  entries+=("$line")
done < "$SRC/build-order.txt"

# Emit the image table. Keys drop the leading assets/ so game code never sees which build it is in.
write_assets() {
  local embed="$1" asset
  printf 'globalThis.BLT.assetUrls = {\n'
  for asset in "${assets[@]}"; do
    if [[ "$embed" == true ]]; then
      printf "  '%s': 'data:image/png;base64,%s',\n" "${asset#assets/}" "$(base64 < "$SRC/$asset" | tr -d '\r\n')"
    else
      printf "  '%s': '%s',\n" "${asset#assets/}" "$asset"
    fi
  done
  printf '};\n'
}

# Write one HTML variant from the same source files, in dependency order.
write_html() {
  local output="$1" embed="$2" entry
  {
    cat "$SRC/html/head.html"
    printf '<style>\n'
    cat "$SRC/css/"*.css
    printf '</style>\n'
    sed "s/@@GAME_VERSION@@/$VERSION/g" "$SRC/html/body.html"
    printf '<script>\n'
    for entry in "${entries[@]}"; do
      case "$entry" in
        @config) printf 'const DEFAULT_CONFIG = '; cat "$CONFIG"; printf ';\n' ;;
        @assets) write_assets "$embed" ;;
        *) cat "$SRC/$entry"; printf '\n' ;;
      esac
    done
    printf '</script>\n'
    cat "$SRC/html/foot.html"
  } > "$output"
}

mkdir -p "$DIST"
if [[ "$standalone_only" == false ]]; then
  write_html "$DIST/bryersLegacyTactics.html" false
  cp "$CONFIG" "$DIST/bltConfigs.json"
  for asset in "${assets[@]}"; do
    mkdir -p "$DIST/$(dirname "$asset")"
    cp "$SRC/$asset" "$DIST/$asset"
  done
  printf 'Folder build %s:\n  %s\n  %s\n  %s (%d images)\n' "$VERSION" \
    "$DIST/bryersLegacyTactics.html" "$DIST/bltConfigs.json" "$DIST/assets/" "${#assets[@]}"
fi

write_html "$DIST/bryersLegacyTactics.standalone.html" true
printf 'Standalone build %s:\n  %s\n' "$VERSION" "$DIST/bryersLegacyTactics.standalone.html"
