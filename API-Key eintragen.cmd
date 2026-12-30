@echo off
chcp 65001 >nul
title API-Key auf dem Server eintragen
if not exist "%~dp0server.cmd" (
  echo Bitte zuerst server.beispiel.cmd als server.cmd kopieren und anpassen.
  pause
  exit /b 1
)
call "%~dp0server.cmd"
ssh -t -i "%BUERO_SCHLUESSEL%" -o IdentitiesOnly=yes %BUERO_SERVER% /opt/buero/betrieb/key-eintragen.sh
echo.
pause