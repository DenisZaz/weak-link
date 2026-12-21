@echo off
chcp 65001 >nul
cd /d %~dp0
echo Обновляюсь с GitHub...
git pull --ff-only
if errorlevel 1 echo Не удалось обновиться, запускаю текущую версию.
node server.js
pause
