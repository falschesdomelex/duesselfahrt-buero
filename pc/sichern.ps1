# Holt jeden Tag eine Sicherung des Büros vom Server auf diesen PC. Einrichten mit „Sicherung einrichten.cmd“.
#   sichern.ps1 -Einrichten    kopiert sich in den Zielordner, legt die tägliche Aufgabe an und sichert sofort
#   sichern.ps1 -Entfernen     löscht nur die Aufgabe, die Sicherungen bleiben
param([switch]$Einrichten, [switch]$Entfernen)
$ErrorActionPreference = 'Stop'
$aufgabe = 'Buero-Sicherung'
$behalten = 14
$ziel = Join-Path $env:USERPROFILE 'Buero-Sicherung'

if ($Entfernen) { Unregister-ScheduledTask -TaskName $aufgabe -Confirm:$false; 'Die tägliche Sicherung ist aus. Vorhandene Sicherungen bleiben.'; exit 0 }
if ($Einrichten) {
  if (-not $env:BUERO_SERVER -or -not (Test-Path $env:BUERO_SCHLUESSEL)) { throw 'Server oder Schlüssel fehlt in server.cmd.' }
  New-Item -ItemType Directory -Force $ziel | Out-Null
  $skript = Join-Path $ziel 'sichern.ps1'
  if ($PSCommandPath -ne $skript) { Copy-Item $PSCommandPath $skript -Force }
  @{ server = $env:BUERO_SERVER; schluessel = $env:BUERO_SCHLUESSEL } | ConvertTo-Json | Set-Content (Join-Path $ziel 'einstellungen.json') -Encoding utf8
  $tun = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$skript`""
  $wann = New-ScheduledTaskTrigger -Daily -At '18:00'
  # Ist der PC um 18 Uhr aus, wird die Sicherung nachgeholt.
  $wie = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -MultipleInstances IgnoreNew -Priority 5 # Ab Werk 7, damit kommt die Aufgabe auf einem ausgelasteten PC kaum zum Zug.
  Register-ScheduledTask -TaskName $aufgabe -Action $tun -Trigger $wann -Settings $wie -Description 'Sichert das Büro vom Server auf diesen PC.' -Force | Out-Null
}

$protokoll = Join-Path $ziel 'protokoll.txt'
function Write-Protokoll($t) { "$(Get-Date -Format 'dd.MM.yyyy HH:mm')  $t" | Tee-Object -FilePath $protokoll -Append }
trap { Write-Protokoll "FEHLER: $($_.Exception.Message)"; exit 1 }
$e = Get-Content (Join-Path $ziel 'einstellungen.json') -Raw | ConvertFrom-Json
$datei = Join-Path $ziel "buero-$(Get-Date -Format 'yyyy-MM-dd_HHmm').tgz"
$neu = "$datei.neu"
$probe = Join-Path $ziel 'probe.tmp'
$grund = ''
Get-ChildItem $ziel -Filter 'buero-*.tgz.neu' | Remove-Item -Force -ErrorAction SilentlyContinue # Reste eines abgebrochenen Laufs
foreach ($versuch in 1..3) {
  try {
    # cmd leitet die Bytes unverändert in die Datei, PowerShell 5 würde sie beschädigen.
    cmd /c "ssh -i `"$($e.schluessel)`" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=20 $($e.server) /opt/buero/betrieb/sichern.sh > `"$neu`" 2>nul"
    if ($LASTEXITCODE -ne 0) { throw 'Der Server war nicht erreichbar oder konnte nicht sichern. Läuft Tailscale?' }
    # Auspacken und jede Datei gegen ihre Prüfsumme halten. Erst dann gilt die Sicherung.
    if (Test-Path $probe) { Remove-Item $probe -Recurse -Force }
    New-Item -ItemType Directory $probe | Out-Null
    & "$env:SystemRoot\System32\tar.exe" -xzf $neu -C $probe
    if ($LASTEXITCODE -ne 0) { throw 'Das Archiv ist beschädigt.' }
    $namen = foreach ($z in Get-Content (Join-Path $probe 'pruefsummen.txt')) {
      $soll, $name = $z -split '\s+\*?', 2
      if ((Get-FileHash (Join-Path $probe $name) -Algorithm SHA256).Hash -ne $soll) { throw "Prüfsumme falsch: $name" }
      $name
    }
    if ($namen -notcontains 'buero.sqlite' -or $namen -notcontains 'spiel.bundle') { throw 'Die Sicherung ist unvollständig.' }
    Move-Item $neu $datei -Force
    $grund = ''; break
  } catch { $grund = $_.Exception.Message; if ($versuch -lt 3) { Start-Sleep 60 } }
  finally { foreach ($x in $probe, $neu) { if (Test-Path $x) { Remove-Item $x -Recurse -Force -ErrorAction SilentlyContinue } } }
}
$alle = @(Get-ChildItem $ziel -Filter 'buero-????-??-??_????.tgz' | Sort-Object Name -Descending)
if (-not $grund) {
  $alle | Select-Object -Skip $behalten | Remove-Item -Force
  Write-Protokoll "Gesichert und geprüft: $(Split-Path $datei -Leaf), $([math]::Round((Get-Item $datei).Length / 1MB)) MB"
  exit 0
}
Write-Protokoll "FEHLER: $grund"
if (-not $alle -or $alle[0].LastWriteTime -lt (Get-Date).AddDays(-3)) {
  (New-Object -ComObject WScript.Shell).Popup("Seit über 3 Tagen gibt es keine neue Sicherung des Büros.`n`n$grund", 0, 'Büro-Sicherung', 48) | Out-Null
}
exit 1
