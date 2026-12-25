<#
  歡樂聖誕 2026｜本機離線活動伺服器
  - 只綁定 127.0.0.1（loopback），不對外開放，不觸發防火牆，不需要系統管理員權限。
  - 使用 System.Net.Sockets.TcpListener（不使用 HttpListener，避免 http.sys URL ACL 需要管理員）。
  - 不修改任何系統設定、登錄檔或安全政策；關閉此視窗即停止服務。
  - 相容 Windows PowerShell 5.1。
#>
param(
  [int]$Port = 8426,
  [string]$Root = (Join-Path $PSScriptRoot 'app')
)
$ErrorActionPreference = 'Stop'
$Root = [System.IO.Path]::GetFullPath($Root)
if (-not (Test-Path (Join-Path $Root 'index.html'))) { Write-Host "找不到 $Root\index.html" -ForegroundColor Red; exit 1 }

$mime = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'; '.webp' = 'image/webp'; '.png' = 'image/png'; '.jpg' = 'image/jpeg'
  '.jpeg' = 'image/jpeg'; '.svg' = 'image/svg+xml'; '.ico' = 'image/x-icon'; '.woff' = 'font/woff'; '.woff2' = 'font/woff2'
  '.mp3' = 'audio/mpeg'; '.ogg' = 'audio/ogg'; '.wav' = 'audio/wav'; '.txt' = 'text/plain; charset=utf-8'
}

$listener = New-Object System.Net.Sockets.TcpListener ([System.Net.IPAddress]::Loopback), $Port
try { $listener.Start() } catch {
  Write-Host "無法使用連接埠 $Port（可能已有伺服器在執行）。若活動網站已開啟，可直接使用。" -ForegroundColor Yellow
  exit 2
}
Set-Content -Path (Join-Path $PSScriptRoot 'server.pid') -Value $PID -Encoding ascii
$Host.UI.RawUI.WindowTitle = "歡樂聖誕 2026 本機伺服器 http://127.0.0.1:$Port/（關閉此視窗即停止）"
Write-Host "已啟動：http://127.0.0.1:$Port/   根目錄：$Root"
Write-Host "只接受本機連線。關閉此視窗即停止服務。"

function Send-Response($stream, [int]$code, [string]$status, [string]$type, [byte[]]$body, [bool]$head, [string]$cache) {
  $hdr = "HTTP/1.1 $code $status`r`nContent-Type: $type`r`nContent-Length: $($body.Length)`r`nCache-Control: $cache`r`nX-Content-Type-Options: nosniff`r`nConnection: close`r`n`r`n"
  $hb = [System.Text.Encoding]::ASCII.GetBytes($hdr)
  $stream.Write($hb, 0, $hb.Length)
  if (-not $head -and $body.Length -gt 0) { $stream.Write($body, 0, $body.Length) }
  $stream.Flush()
}

function Invoke-Request($client) {
  $stream = $client.GetStream()
  $buf = New-Object byte[] 16384
  $ms = New-Object System.IO.MemoryStream
  $deadline = [DateTime]::UtcNow.AddSeconds(2)
  while ([DateTime]::UtcNow -lt $deadline) {
    if ($client.Available -gt 0) {
      $n = $stream.Read($buf, 0, $buf.Length); if ($n -le 0) { break }
      $ms.Write($buf, 0, $n)
      $text = [System.Text.Encoding]::ASCII.GetString($ms.ToArray())
      if ($text.Contains("`r`n`r`n")) { break }
    } else { Start-Sleep -Milliseconds 2 }
  }
  $req = [System.Text.Encoding]::ASCII.GetString($ms.ToArray())
  $line = ($req -split "`r`n")[0]
  $parts = $line -split ' '
  if ($parts.Length -lt 2) { return }
  $method = $parts[0]; $target = $parts[1]
  $empty = New-Object byte[] 0
  if ($method -ne 'GET' -and $method -ne 'HEAD') { Send-Response $stream 405 'Method Not Allowed' 'text/plain' $empty $false 'no-store'; return }
  $path = ($target -split '\?')[0]
  $path = [System.Uri]::UnescapeDataString($path)
  if ($path -eq '/' -or $path -eq '') { $path = '/index.html' }
  $full = [System.IO.Path]::GetFullPath((Join-Path $Root ($path.TrimStart('/') -replace '/', '\')))
  if (-not $full.StartsWith($Root, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $full -PathType Leaf)) {
    Send-Response $stream 404 'Not Found' 'text/plain; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes('404')) ($method -eq 'HEAD') 'no-store'
    return
  }
  $ext = [System.IO.Path]::GetExtension($full).ToLowerInvariant()
  $type = $mime[$ext]; if (-not $type) { $type = 'application/octet-stream' }
  $cache = if ($ext -eq '.html' -or $ext -eq '.json') { 'no-cache' } else { 'max-age=3600' }
  Send-Response $stream 200 'OK' $type ([System.IO.File]::ReadAllBytes($full)) ($method -eq 'HEAD') $cache
}

# 非阻塞：同時保留多個連線，只處理已送出資料者（避免瀏覽器預先連線卡住）
$clients = New-Object System.Collections.ArrayList
try {
  while ($true) {
    while ($listener.Pending()) {
      $c = $listener.AcceptTcpClient()
      [void]$clients.Add(@{ c = $c; t = [DateTime]::UtcNow })
    }
    $busy = $false
    foreach ($e in @($clients)) {
      $c = $e.c
      if ($c.Available -gt 0) {
        $busy = $true
        try { Invoke-Request $c } catch { } finally { $c.Close(); $clients.Remove($e) }
      } elseif (([DateTime]::UtcNow - $e.t).TotalSeconds -gt 15) {
        $c.Close(); $clients.Remove($e)
      }
    }
    if (-not $busy) { Start-Sleep -Milliseconds 5 }
  }
} finally {
  $listener.Stop()
  Remove-Item -LiteralPath (Join-Path $PSScriptRoot 'server.pid') -ErrorAction SilentlyContinue
}
