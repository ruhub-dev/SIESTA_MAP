$ErrorActionPreference = 'Stop'
$port = 8765
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$file = Join-Path $root 'index.html'
if (!(Test-Path $file)) { Write-Host 'index.html missing'; exit 1 }
$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Any, $port)
try { $listener.Start() } catch { Write-Host "Could not start on port $port : $_"; Read-Host 'Press Enter'; exit 1 }
Write-Host ''
Write-Host 'SOSEDI map - local Wi-Fi access' -ForegroundColor Green
Write-Host 'Keep this window open while viewing the map on your phone.'
Write-Host 'Your phone and this PC must be on the same Wi-Fi network.'
Write-Host ''
$ips = @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.|0\.)' -and $_.AddressState -eq 'Preferred' } | Select-Object -ExpandProperty IPAddress -Unique)
foreach ($ip in $ips) { Write-Host "Open in Chrome: http://${ip}:${port}/" -ForegroundColor Cyan }
Write-Host "On this PC: http://localhost:${port}/"
Write-Host 'Stop: Ctrl+C or close this window.'
Write-Host ''
while ($true) {
  try {
    $client = $listener.AcceptTcpClient()
    $client.ReceiveTimeout = 5000
    $client.SendTimeout = 5000
    $stream = $client.GetStream()
    $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)
    $first = $reader.ReadLine()
    while ($true) { $line = $reader.ReadLine(); if ($null -eq $line -or $line.Length -eq 0) { break } }
    if ($first -match '^GET /(?:\?|\s|HTTP|$)' -or $first -match '^GET /index\.html(?:\?|\s|$)') {
      $body = [System.IO.File]::ReadAllBytes($file)
      $header = "HTTP/1.1 200 OK`r`nContent-Type: text/html; charset=utf-8`r`nContent-Length: $($body.Length)`r`nCache-Control: no-store`r`nConnection: close`r`n`r`n"
    } else {
      $body = [System.Text.Encoding]::UTF8.GetBytes('Not Found')
      $header = "HTTP/1.1 404 Not Found`r`nContent-Type: text/plain`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n`r`n"
    }
    $headBytes = [System.Text.Encoding]::ASCII.GetBytes($header)
    $stream.Write($headBytes, 0, $headBytes.Length)
    $stream.Write($body, 0, $body.Length)
    $stream.Flush()
  } catch { Write-Host "Connection error: $_" } finally {
    if ($null -ne $reader) { $reader.Dispose(); $reader = $null }
    if ($null -ne $client) { $client.Close(); $client = $null }
  }
}
