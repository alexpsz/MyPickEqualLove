param(
  [string]$OutputDirectory = "memory/live-census",
  [string]$Site = "all",
  [int]$FromYear = 0,
  [int]$ToYear = (Get-Date).Year,
  [int]$Month = 0
)
$ErrorActionPreference = 'Stop'
$crawlerArgs = @('schedule', '--output-dir', $OutputDirectory, '--site', $Site, '--to-year', "$ToYear")
if ($FromYear) { $crawlerArgs += @('--from-year', "$FromYear") }
if ($Month) { $crawlerArgs += @('--month', "$Month") }
& node (Join-Path $PSScriptRoot 'official-live-crawler.mjs') @crawlerArgs
exit $LASTEXITCODE
