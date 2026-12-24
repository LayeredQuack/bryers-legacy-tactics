# Build Bryer's Legacy Tactics. Works with Windows PowerShell 5.1 and PowerShell 7; no other tools needed.
#   ./scripts/build.ps1              both versions
#   ./scripts/build.ps1 -Standalone  only the single-file version
[CmdletBinding()]
param([Alias('EmbedAssets')][switch]$Standalone)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Src = Join-Path $Root 'src'
$Dist = Join-Path $Root 'dist'
$Config = Join-Path $Src 'data/bltConfigs.json'
$Utf8 = New-Object System.Text.UTF8Encoding($false)

function Read-Source([string]$Path) { [System.IO.File]::ReadAllText($Path, $Utf8) }

$Version = (Read-Source (Join-Path $Root 'version.txt')).Trim()
if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "version.txt must look like 1.2.3 (found '$Version')." }

# Every PNG under src/assets ships with the game. Adding an image needs no build change.
$AssetRoot = Join-Path $Src 'assets'
$Assets = @(Get-ChildItem -LiteralPath $AssetRoot -Recurse -File -Filter '*.png' |
  ForEach-Object { 'assets/' + $_.FullName.Substring($AssetRoot.Length + 1).Replace('\', '/') } | Sort-Object)
if ($Assets.Count -eq 0) { throw 'No PNG files found under src/assets.' }

$Entries = @([System.IO.File]::ReadAllLines((Join-Path $Src 'build-order.txt'), $Utf8) |
  ForEach-Object { $_.Trim() } | Where-Object { $_ -and -not $_.StartsWith('#') })
foreach ($Entry in $Entries) {
  if (-not $Entry.StartsWith('@') -and -not [System.IO.File]::Exists((Join-Path $Src $Entry))) {
    throw "build-order.txt lists a missing file: $Entry"
  }
}

# Emit the image table. Keys drop the leading assets/ so game code never sees which build it is in.
function Get-AssetTable([bool]$Embed) {
  $Lines = foreach ($Asset in $Assets) {
    $Url = $Asset
    if ($Embed) {
      $Url = 'data:image/png;base64,' + [System.Convert]::ToBase64String([System.IO.File]::ReadAllBytes((Join-Path $Src $Asset)))
    }
    "  '" + $Asset.Substring('assets/'.Length) + "': '" + $Url + "',"
  }
  "globalThis.BLT.assetUrls = {`n" + ($Lines -join "`n") + "`n};`n"
}

# Write one HTML variant from the same source files, in dependency order.
function Write-GameHtml([string]$OutputName, [bool]$Embed) {
  $Html = New-Object System.Text.StringBuilder
  [void]$Html.Append((Read-Source (Join-Path $Src 'html/head.html'))).Append("<style>`n")
  Get-ChildItem -LiteralPath (Join-Path $Src 'css') -Filter '*.css' | Sort-Object Name |
    ForEach-Object { [void]$Html.Append((Read-Source $_.FullName)) }
  [void]$Html.Append("</style>`n")
  [void]$Html.Append((Read-Source (Join-Path $Src 'html/body.html')).Replace('@@GAME_VERSION@@', $Version))
  [void]$Html.Append("<script>`n")
  foreach ($Entry in $Entries) {
    if ($Entry -eq '@config') {
      [void]$Html.Append('const DEFAULT_CONFIG = ').Append((Read-Source $Config)).Append(";`n")
    } elseif ($Entry -eq '@assets') {
      [void]$Html.Append((Get-AssetTable $Embed))
    } else {
      [void]$Html.Append((Read-Source (Join-Path $Src $Entry))).Append("`n")
    }
  }
  [void]$Html.Append("</script>`n").Append((Read-Source (Join-Path $Src 'html/foot.html')))
  $OutputPath = Join-Path $Dist $OutputName
  [System.IO.File]::WriteAllText($OutputPath, $Html.ToString(), $Utf8)
  $OutputPath
}

New-Item -ItemType Directory -Force -Path $Dist | Out-Null
if (-not $Standalone) {
  $Page = Write-GameHtml 'bryersLegacyTactics.html' $false
  Copy-Item -LiteralPath $Config -Destination (Join-Path $Dist 'bltConfigs.json') -Force
  $DistAssets = Join-Path $Dist 'assets'
  foreach ($Asset in $Assets) {
    $Target = Join-Path $Dist $Asset
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Target) | Out-Null
    Copy-Item -LiteralPath (Join-Path $Src $Asset) -Destination $Target -Force
  }
  Write-Host "Folder build ${Version}:`n  $Page`n  $(Join-Path $Dist 'bltConfigs.json')`n  $DistAssets ($($Assets.Count) images)"
}

$Single = Write-GameHtml 'bryersLegacyTactics.standalone.html' $true
Write-Host "Standalone build ${Version}:`n  $Single"
