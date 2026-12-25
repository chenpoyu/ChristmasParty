<#
  產生活動用離線包：release-out/Xmas2026/
  需先執行 npm run build。只複製，不修改 dist 與原始素材。
#>
$ErrorActionPreference = 'Stop'
$repo = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$dist = Join-Path $repo 'dist'
if (-not (Test-Path (Join-Path $dist 'index.html'))) { throw '找不到 dist/index.html，請先 npm run build' }
$out = Join-Path $repo 'release-out\Xmas2026'
if (Test-Path $out) { Remove-Item -Recurse -Force $out }
New-Item -ItemType Directory -Force (Join-Path $out 'app') | Out-Null
Copy-Item -Recurse -Path (Join-Path $dist '*') -Destination (Join-Path $out 'app')
Copy-Item (Join-Path $repo 'release\server.ps1'), (Join-Path $repo 'release\Start-Event.cmd'), (Join-Path $repo 'release\Stop-Event.cmd'), (Join-Path $repo 'release\README.txt') -Destination $out
$files = Get-ChildItem -Recurse -File $out
$sum = ($files | Measure-Object Length -Sum).Sum
Write-Host ("離線包：{0}（{1} 個檔案，{2:N1} MB）" -f $out, $files.Count, ($sum / 1MB))
