param([string]$OutputDirectory = "memory/live-census")
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$sites = @(@{Id='equal-love';Start=2017}, @{Id='not-equal-me';Start=2019}, @{Id='nearly-equal-joy';Start=2022})
foreach ($site in $sites) {
  $rows = [System.Collections.Generic.List[object]]::new()
  for ($year=$site.Start; $year -le 2026; $year++) {
    for ($month=1; $month -le 12; $month++) {
      $url="https://$($site.Id).jp/schedule/list/$year/$month/"
      $html=(Invoke-WebRequest -UseBasicParsing $url).Content
      foreach ($day in [regex]::Matches($html,'(?s)<li class="schedule_entry_box[^>]*>(.*?)</li>')) {
        $dayNumber=[regex]::Match($day.Value,'class="md">(\d+)').Groups[1].Value
        foreach ($entry in [regex]::Matches($day.Value,'(?s)<a[^>]+href="(?<path>/schedule/detail/\d+)"[^>]*>(?<body>.*?)</a>')) {
          $body=$entry.Groups['body'].Value
          if ($body -notmatch 'ライブ/イベント|握手会|ミニライブ|ミニライヴ|コンサート|フェス|FESTIVAL') { continue }
          $title=[regex]::Match($body,'(?s)class="tit">(.*?)</p>').Groups[1].Value
          $rows.Add(@{siteId=$site.Id; date=('{0}-{1:00}-{2:00}' -f $year,$month,[int]$dayNumber); title=[System.Net.WebUtility]::HtmlDecode(($title -replace '<[^>]+>','')).Trim(); sourceUrl="https://$($site.Id).jp$($entry.Groups['path'].Value)"; indexUrl=$url })
        }
      }
    }
    $rows | ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8 (Join-Path $OutputDirectory "$($site.Id)-schedule.json")
    Write-Output "$($site.Id) through $year : $($rows.Count) candidate dates"
  }
}
