param(
  [string]$InputDirectory = 'memory/live-census',
  [switch]$ScheduleOnly,
  [switch]$PendingLinkedNews,
  [switch]$Refresh,
  [int]$MaxAgeHours = 168,
  [string]$Site = 'all'
)
$ErrorActionPreference = 'Stop'
$crawlerArgs = @('details', '--input-dir', $InputDirectory, '--site', $Site, '--max-age-hours', "$MaxAgeHours")
if ($ScheduleOnly) { $crawlerArgs += '--schedule-only' }
if ($PendingLinkedNews) { $crawlerArgs += '--pending-linked-news' }
if ($Refresh) { $crawlerArgs += '--refresh' }
& node (Join-Path $PSScriptRoot 'official-live-crawler.mjs') @crawlerArgs
exit $LASTEXITCODE
