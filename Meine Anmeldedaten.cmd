@echo off
chcp 65001 >nul
title Meine Anmeldedaten festlegen
if not exist "%~dp0server.cmd" (
  echo Bitte zuerst server.beispiel.cmd als server.cmd kopieren und anpassen.
  pause
  exit /b 1
)
call "%~dp0server.cmd"
powershell -NoProfile -Command "$t = New-Object Net.Sockets.TcpClient; try { $t.Connect('127.0.0.1', 5410) } catch { exit 1 } finally { $t.Close() }"
if errorlevel 1 (
  echo Das Büro ist noch nicht verbunden. Bitte zuerst "Büro öffnen" starten und das Fenster offen lassen.
  pause
  exit /b 1
)
echo Einen Moment, der Server erstellt einen Einmal-Code ...
powershell -NoProfile -Command "$c = [string](ssh -i $env:BUERO_SCHLUESSEL -o IdentitiesOnly=yes $env:BUERO_SERVER /opt/buero/betrieb/mein-passwort.sh | Select-Object -Last 1); if ($c -cnotmatch '^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$') { Write-Host 'Das hat nicht geklappt.'; exit 1 }; Start-Process ('http://localhost:5410/login#einladung=' + $c); Write-Host 'Im Browser jetzt ein eigenes Passwort eingeben. Der Code ist schon eingetragen und gilt eine Stunde.'"
echo.
pause
