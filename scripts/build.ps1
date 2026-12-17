# Build both release variants by default; standalone always embeds the sprite sheet.
[CmdletBinding()]
param([Alias('EmbedAssets')][switch]$Standalone)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Src = Join-Path $Root 'src'
$Dist = Join-Path $Root 'dist'
$SpriteRelative = 'assets/sprites/blt-sprites.png'
$Sprite = Join-Path $Src $SpriteRelative
$ManifestPath = Join-Path $Src 'assets/sprite-manifest.js'
$Manifest = [System.IO.File]::ReadAllText($ManifestPath)

if (-not ([System.IO.File]::Exists($Sprite)) -or (Get-Item -LiteralPath $Sprite).Length -eq 0) {
  throw "Missing or empty sprite sheet: $Sprite"
}

# Prepare the portable manifest once. The regular build uses the source manifest.
$Expected = "globalThis.BLT.spriteSheetUrl = '$SpriteRelative';"
if (-not $Manifest.Contains($Expected)) {
  throw "Expected sprite URL assignment not found in $ManifestPath."
}
$SpriteBase64 = [System.Convert]::ToBase64String([System.IO.File]::ReadAllBytes($Sprite))
$EmbeddedManifest = $Manifest.Replace($Expected, "globalThis.BLT.spriteSheetUrl = 'data:image/png;base64,$SpriteBase64';")

$BiomeNames = @('field', 'snow', 'plains', 'desert')
$BiomeManifest = [System.IO.File]::ReadAllText((Join-Path $Src 'assets/biome-manifest.js'))
$EmbeddedBiomeManifest = $BiomeManifest
foreach ($Biome in $BiomeNames) {
  $Relative = "assets/biomes/$Biome.png"
  $Sheet = Join-Path $Src $Relative
  if (-not ([System.IO.File]::Exists($Sheet)) -or (Get-Item -LiteralPath $Sheet).Length -eq 0) {
    throw "Missing or empty biome sheet: $Sheet"
  }
  $Expected = "biomeUrls.$Biome = '$Relative';"
  if (-not $EmbeddedBiomeManifest.Contains($Expected)) {
    throw "Expected biome URL assignment not found: $Expected"
  }
  $Encoded = [System.Convert]::ToBase64String([System.IO.File]::ReadAllBytes($Sheet))
  $EmbeddedBiomeManifest = $EmbeddedBiomeManifest.Replace($Expected, "biomeUrls.$Biome = 'data:image/png;base64,$Encoded';")
}

New-Item -ItemType Directory -Force -Path $Dist | Out-Null

$Utf8NoBom = [System.Text.UTF8Encoding]::new($false)
$BeforeManifest = @(
  [System.IO.File]::ReadAllText((Join-Path $Src 'html/head.html')),
  '<style>',
  [System.IO.File]::ReadAllText((Join-Path $Src 'css/game.css')),
  '</style>',
  [System.IO.File]::ReadAllText((Join-Path $Src 'html/body.html')),
  '<script>',
  [System.IO.File]::ReadAllText((Join-Path $Src 'js/00-namespace.js')),
  "`n",
  [System.IO.File]::ReadAllText((Join-Path $Src 'js/01-state.js')),
  "`n",
  [System.IO.File]::ReadAllText((Join-Path $Src 'js/02-utils.js')),
  "`n",
  [System.IO.File]::ReadAllText((Join-Path $Src 'js/03-config.js')),
  "`n",
  [System.IO.File]::ReadAllText((Join-Path $Src 'js/04-items.js')),
  "`n",
  [System.IO.File]::ReadAllText((Join-Path $Src 'js/05-units.js')),
  "`n",
  [System.IO.File]::ReadAllText((Join-Path $Src 'js/06-map-generation.js')),
  "`n",
  [System.IO.File]::ReadAllText((Join-Path $Src 'js/07-blocks.js')),
  "`n",
  [System.IO.File]::ReadAllText((Join-Path $Src 'js/08-combat.js')),
  "`n",
  [System.IO.File]::ReadAllText((Join-Path $Src 'js/09-economy.js')),
  "`n",
  [System.IO.File]::ReadAllText((Join-Path $Src 'js/10-save-load.js')),
  "`n"
)
$AfterManifest = @(
  "`n",
  [System.IO.File]::ReadAllText((Join-Path $Src 'js/11-render-board.js')),
  "`n",
  [System.IO.File]::ReadAllText((Join-Path $Src 'js/12-ui-selected-unit.js')),
  "`n",
  [System.IO.File]::ReadAllText((Join-Path $Src 'js/13-ui-run-status.js')),
  "`n",
  [System.IO.File]::ReadAllText((Join-Path $Src 'js/14-ui-trade.js')),
  "`n",
  [System.IO.File]::ReadAllText((Join-Path $Src 'js/15-ui-shop-tavern.js')),
  "`n",
  [System.IO.File]::ReadAllText((Join-Path $Src 'js/16-ui-settings.js')),
  "`n",
  [System.IO.File]::ReadAllText((Join-Path $Src 'js/17-input.js')),
  "`n",
  [System.IO.File]::ReadAllText((Join-Path $Src 'js/18-ui-minimap.js')),
  "`n",
  [System.IO.File]::ReadAllText((Join-Path $Src 'js/game.js')),
  '</script>',
  [System.IO.File]::ReadAllText((Join-Path $Src 'html/foot.html'))
)
# Write one HTML variant using the shared prefix and suffix in dependency order.
function Write-GameHtml {
  param([string]$OutputName, [string]$ManifestText)

  $OutputPath = Join-Path $Dist $OutputName
  $Parts = $BeforeManifest + @($ManifestText) + $AfterManifest
  [System.IO.File]::WriteAllText($OutputPath, ($Parts -join ''), $Utf8NoBom)
}

if (-not $Standalone) {
  Write-GameHtml 'bryersLegacyTactics.html' ($Manifest + "`n" + $BiomeManifest)
  Copy-Item -LiteralPath (Join-Path $Src 'data/bltConfigs.json') -Destination (Join-Path $Dist 'bltConfigs.json') -Force
  $SpriteDir = Join-Path $Dist 'assets/sprites'
  New-Item -ItemType Directory -Force -Path $SpriteDir | Out-Null
  Copy-Item -LiteralPath $Sprite -Destination (Join-Path $Dist $SpriteRelative) -Force
  New-Item -ItemType Directory -Force -Path (Join-Path $Dist 'assets/biomes') | Out-Null
  foreach ($Biome in $BiomeNames) {
    $Relative = "assets/biomes/$Biome.png"
    Copy-Item -LiteralPath (Join-Path $Src $Relative) -Destination (Join-Path $Dist $Relative) -Force
  }
  $RegularPath = Join-Path $Dist 'bryersLegacyTactics.html'
  Write-Host "Regular build complete: $RegularPath"
}

Write-GameHtml 'bryersLegacyTactics.standalone.html' ($EmbeddedManifest + "`n" + $EmbeddedBiomeManifest)
$StandalonePath = Join-Path $Dist 'bryersLegacyTactics.standalone.html'
Write-Host "Standalone build complete: $StandalonePath"
