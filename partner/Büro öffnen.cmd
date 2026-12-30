@echo off
chcp 65001 >nul
setlocal
title Unser Büro - Fenster offen lassen
set "KEY=%USERPROFILE%\.ssh\id_ed25519_buero_partner"
if not exist "%~dp0server.cmd" (
  echo Bitte erst die ZIP-Datei entpacken: Rechtsklick, "Alle extrahieren". Dann hier noch einmal starten.
  pause
  exit /b 1
)
call "%~dp0server.cmd"
where ssh >nul 2>nul || (
  echo Auf diesem PC fehlt der OpenSSH-Client. Er steht in den Windows-Einstellungen unter "Optionale Features".
  pause
  exit /b 1
)
if not exist "%USERPROFILE%\.ssh" mkdir "%USERPROFILE%\.ssh"
if not exist "%KEY%" ssh-keygen -q -t ed25519 -N "" -C partner -f "%KEY%"
copy /y "%~dp0bekannt.txt" "%USERPROFILE%\.ssh\buero_bekannt" >nul
set "WEG=-i "%KEY%" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=~/.ssh/buero_bekannt -o ConnectTimeout=10"
echo Verbindung wird geprüft ...
ssh %WEG% %BUERO_PARTNER% exit >nul 2>nul
if errorlevel 255 goto fehlt
echo Verbindung steht. Dieses Fenster offen lassen, solange du im Büro bist.
start "" cmd /c "timeout /t 3 >nul & start http://localhost:5410"
ssh %WEG% -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -N -L 127.0.0.1:5410:127.0.0.1:5410 %BUERO_PARTNER%
echo.
echo Die Verbindung wurde beendet. Falls das Büro schon in einem anderen Fenster offen ist, dieses hier schließen.
pause
exit /b

:fehlt
clip < "%KEY%.pub"
echo.
echo Du bist noch nicht freigeschaltet, oder das Internet ist gerade weg.
echo.
echo Schick diese Zeile an den Inhaber. Sie ist schon kopiert und nicht geheim:
echo.
type "%KEY%.pub"
echo.
echo Danach startest du diese Datei noch einmal.
pause
