param(
  [string]$OutputDirectory = "memory/live-census",
  [string]$Site = "all",
  [int]$MaxPages = 300
)
$ErrorActionPreference = 'Stop'
$crawlerArgs = @('news', '--output-dir', $OutputDirectory, '--site', $Site, '--max-pages', "$MaxPages")
& node (Join-Path $PSScriptRoot 'official-live-crawler.mjs') @crawlerArgs
exit $LASTEXITCODE
