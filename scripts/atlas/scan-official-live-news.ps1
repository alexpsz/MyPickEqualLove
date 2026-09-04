param([string]$OutputDirectory = "memory/live-census")
$ErrorActionPreference = "Stop"
# Read-only discovery: downloaded text is an internal review input, never runtime data.
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$sites = @(
  @{ Id = 'equal-love'; Base = 'https://equal-love.jp'; Path = '/news/list/6' },
  @{ Id = 'not-equal-me'; Base = 'https://not-equal-me.jp'; Path = '/news/list/1/6' },
  @{ Id = 'nearly-equal-joy'; Base = 'https://nearly-equal-joy.jp'; Path = '/news/list/1/6' }
)
function Plain([string]$value) {
  [System.Net.WebUtility]::HtmlDecode(($value -replace '<[^>]+>', ' ')) -replace '\s+', ' '
}
foreach ($site in $sites) {
  $rows = [System.Collections.Generic.List[object]]::new()
  $seen = [System.Collections.Generic.HashSet[string]]::new()
  for ($page = 1; $page -le 300; $page++) {
    $url = "$($site.Base)$($site.Path)?page=$page"
    $html = (Invoke-WebRequest -UseBasicParsing $url).Content
    $matches = [regex]::Matches($html, '(?s)<a[^>]+href="(?<url>/news/detail/\d+)"[^>]*>(?<body>.*?)</a>')
    $newCount = 0
    foreach ($match in $matches) {
      $detailUrl = "$($site.Base)$($match.Groups['url'].Value)"
      if (-not $seen.Add($detailUrl)) { continue }
      $body = $match.Groups['body'].Value
      $title = [regex]::Match($body, '(?s)<(?:p|span)[^>]+class="(?:tit|title)"[^>]*>(.*?)</(?:p|span)>').Groups[1].Value
      $rows.Add(@{ sourceUrl = $detailUrl; title = (Plain $title).Trim(); text = (Plain $body).Trim(); indexUrl = $url })
      $newCount++
    }
    Write-Output "$($site.Id) page $page : $newCount entries"
    if ($newCount -eq 0) { break }
    Start-Sleep -Milliseconds 150
  }
  $rows | ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8 (Join-Path $OutputDirectory "$($site.Id)-news.json")
}
