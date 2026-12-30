@echo off
cd /d "%~dp0"
start "" http://localhost:5400
node server\start.ts
pause
