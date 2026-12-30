@echo off
chcp 65001 >nul
title Tägliche Sicherung des Büros einrichten
if not exist "%~dp0server.cmd" (
  echo Bitte zuerst server.beispiel.cmd als server.cmd kopieren und anpassen.
  pause
  exit /b 1
)
call "%~dp0server.cmd"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0pc\sichern.ps1" -Einrichten
echo.
if not "%1"=="still" pause
