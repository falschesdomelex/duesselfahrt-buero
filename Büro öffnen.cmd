@echo off
chcp 65001 >nul
title Büro auf dem Server - Fenster offen lassen
if not exist "%~dp0server.cmd" (
  echo Bitte zuerst server.beispiel.cmd als server.cmd kopieren und anpassen.
  pause
  exit /b 1
)
call "%~dp0server.cmd"
echo Verbindung zum Büro wird aufgebaut. Dieses Fenster offen lassen, solange du im Büro bist.
rem Der Spielordner steht hinter dem #. Er bleibt im Browser und geht nicht an den Server.
start "" /min powershell -NoProfile -Command "Start-Sleep 3; $p = (Resolve-Path -LiteralPath $env:SPIEL -ErrorAction SilentlyContinue).Path; Start-Process ('http://localhost:5410/#spiel=' + [uri]::EscapeDataString([string]$p))"
ssh -i "%BUERO_SCHLUESSEL%" -o IdentitiesOnly=yes -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -N -L 127.0.0.1:5410:127.0.0.1:5410 %BUERO_SERVER%
echo.
echo Die Verbindung wurde beendet. Falls das Büro schon in einem anderen Fenster offen ist, dieses hier schließen.
pause