@echo off
chcp 65001 >nul
setlocal
title Spielstand auf den Server bringen
if not exist "%~dp0server.cmd" (
  echo Bitte zuerst server.beispiel.cmd als server.cmd kopieren und anpassen.
  pause
  exit /b 1
)
call "%~dp0server.cmd"
if not exist "%SPIEL%\index.html" (
  echo Der Spielordner wurde nicht gefunden:
  echo %SPIEL%
  echo Falls er umgezogen ist, bitte die Zeile mit SPIEL= in server.cmd anpassen.
  goto ende
)
set "PAKET=%TEMP%\buero-spielstand.tgz"
echo Das Spiel wird gepackt. Am Spiel selbst wird nichts verändert.
"%SystemRoot%\System32\tar.exe" --exclude=./node_modules --exclude=./dist --exclude=.vite --exclude=.git --exclude=.claude --exclude=.env* --exclude=*.pem --exclude=*.key -czf "%PAKET%" -C "%SPIEL%" .
if errorlevel 1 (
  echo Beim Packen ist etwas schiefgegangen. Es wurde nichts übertragen.
  goto ende
)
echo Übertragung zum Server ...
ssh -i "%BUERO_SCHLUESSEL%" -o IdentitiesOnly=yes %BUERO_SERVER% /opt/buero/betrieb/einspielen.sh < "%PAKET%"
del "%PAKET%"
:ende
echo.
if not "%1"=="still" pause