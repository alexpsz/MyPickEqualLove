param([string]$InputDirectory = 'memory/live-census', [switch]$ScheduleOnly, [switch]$PendingLinkedNews)
$ErrorActionPreference = 'Stop'
$destination = Join-Path (Resolve-Path $InputDirectory) 'details'
New-Item -ItemType Directory -Force $destination | Out-Null
$rows = Get-ChildItem $InputDirectory -Filter '*-schedule.json' | ForEach-Object { Get-Content $_.FullName -Raw | ConvertFrom-Json }
if (-not $ScheduleOnly) { $rows += Get-ChildItem $InputDirectory -Filter '*-news.json' | ForEach-Object { Get-Content $_.FullName -Raw | ConvertFrom-Json } }
$urls = $rows | Select-Object -ExpandProperty sourceUrl -Unique
if ($PendingLinkedNews) {
 $urls=Get-ChildItem (Join-Path $InputDirectory 'pending-links') -Filter '*.json' | ForEach-Object { (Get-Content $_.FullName -Raw|ConvertFrom-Json).links } | Where-Object { $_.url -match '^https?://(equal-love|not-equal-me|nearly-equal-joy)\.jp/news/detail/\d+$' } | ForEach-Object { $_.url -replace '^http:','https:' } | Sort-Object -Unique
}
$urls | ForEach-Object -ThrottleLimit 4 -Parallel {
  $url = $_
  $key = $url -replace 'https://','' -replace '/','_'
  $path = Join-Path $using:destination "$key.json"
  if (Test-Path $path) { return }
  try {
    $html = (Invoke-WebRequest -UseBasicParsing $url -TimeoutSec 30).Content
    $detail = [regex]::Match($html, '(?s)<div class="infoDetail">(.*?)<!-- /\.infoDetail -->').Groups[1].Value
    if (-not $detail) { $detail = [regex]::Match($html, '(?s)<div class="block--detail.*?(?=<div id="footer")').Value }
    if (-not $detail) { $detail = $html.Substring([Math]::Max(0,$html.IndexOf('id="container"'))) }
    $detail = $detail -replace '(?s)<script.*?</script>','' -replace '(?s)<style.*?</style>',''
    $detail = $detail -replace '(?i)<br\s*/?>|</p>|</div>|</h[1-6]>|</li>', "`n"
    $text = [System.Net.WebUtility]::HtmlDecode(($detail -replace '<[^>]+>',''))
    $text = (($text -split "`n" | ForEach-Object Trim | Where-Object { $_ }) -join "`n")
    @{ sourceUrl=$url; text=$text } | ConvertTo-Json -Depth 3 | Set-Content -Encoding utf8 $path
    Write-Output $url
  } catch { Write-Output "FAILED $url : $_" }
}
