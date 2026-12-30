@echo off
chcp 65001 >nul
title Server bei Tailscale anmelden
if not exist "%~dp0server.cmd" (
  echo Bitte zuerst server.beispiel.cmd als server.cmd kopieren und anpassen.
  pause
  exit /b 1
)
call "%~dp0server.cmd"
echo SCHRITT A: Den Link gleich mit gedrückter Strg-Taste anklicken und im Browser anmelden.
echo.
ssh -t -i "%BUERO_SCHLUESSEL%" -o IdentitiesOnly=yes %BUERO_SERVER% /opt/buero/betrieb/tailscale.sh anmelden
if errorlevel 1 (
  echo Das hat nicht geklappt.
  exit /b 1
)
echo.
echo SCHRITT B: Ein eigenes Notfall-Passwort für den Server ausdenken und zweimal eingeben.
echo Beim Tippen erscheint nichts, das ist normal. Es gilt nur an der Konsole des Anbieters.
echo.
ssh -t -i "%BUERO_SCHLUESSEL%" -o IdentitiesOnly=yes %BUERO_SERVER% passwd
