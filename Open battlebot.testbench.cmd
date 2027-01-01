@echo off
title battlebot.testbench
cd /d "%~dp0"
rem 4471 is its own place. The first game, Kerf, has 4470, and both can be open at the same time
set PORT=4471
if defined BATTLEBOT_PORT set PORT=%BATTLEBOT_PORT%
where node >nul 2>nul
if errorlevel 1 goto nonode
node -e "process.exit(+process.versions.node.split('.')[0] >= 22 ? 0 : 1)"
if errorlevel 1 goto oldnode
if not exist server\open.js goto nogame
rem Only a copy somebody works on has these two: what is played comes ready made
if exist tools\build.js if not exist node_modules\three call npm install --no-audit --no-fund
if exist tools\build.js node tools\build.js
node server\open.js %*
if errorlevel 1 goto wait
exit /b 0

:nonode
echo.
echo   battlebot.testbench needs a program called Node.js, and it is not on this computer.
echo   Get it from https://nodejs.org  - the version marked LTS - and then open the game again.
goto wait
:oldnode
echo.
echo   The Node.js on this computer is too old for battlebot.testbench. It needs version 22 or newer.
echo   Get it from https://nodejs.org  - the version marked LTS - and then open the game again.
goto wait
:nogame
echo.
echo   This file has to lie in the folder of the game, and the game is not here.
echo   Put it back there, or make a shortcut to it instead of moving it.
:wait
echo.
pause
exit /b 1
