@echo off
chcp 65001 >nul
title Partner freischalten
if not exist "%~dp0server.cmd" (
  echo Bitte zuerst server.beispiel.cmd als server.cmd kopieren und anpassen.
  pause
  exit /b 1
)
call "%~dp0server.cmd"
echo Dein Partner startet "Büro öffnen" auf seinem PC und schickt dir die Zeile, die dort steht.
echo Sie beginnt mit ssh-ed25519. Damit kommt er nur ins Büro, nicht auf den Server.
echo.
powershell -NoProfile -Command "$z=(Read-Host 'Zeile einfügen und Enter drücken').Trim(); if ($z -cnotmatch '^ssh-ed25519 (AAAAC3NzaC1lZDI1NTE5[A-Za-z0-9+/]{48})( \S+)?$') { Write-Host 'Das ist nicht die richtige Zeile.'; exit 1 }; ssh -i $env:BUERO_SCHLUESSEL -o IdentitiesOnly=yes $env:BUERO_SERVER ('/opt/buero/betrieb/partner-zugang.sh ' + $Matches[1])"
echo.
echo Fertig? Dann im Büro unter Konto einen Einladungscode erstellen und deinem Partner geben.
pause
