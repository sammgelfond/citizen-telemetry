@echo off
rem Ask the running game which actions apps may trigger (Star Citizen 5.0, read only: nothing is triggered).
rem Writes logs\game-actions\actions-DATE.json and .txt, then opens the list.
setlocal
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
    echo The project's Python environment was not found. Run installer.bat first.
    pause
    exit /b 1
)

set "OUT=%~dp0logs\game-actions"
if not exist "%OUT%" mkdir "%OUT%"
for /f %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmmss"') do set "STAMP=%%i"
set "REPORT=%OUT%\actions-%STAMP%.txt"

echo Asking Star Citizen for its list of actions (the game must be running, in the universe)...
".venv\Scripts\python.exe" "tools\list_game_actions.py" --out "%OUT%\actions-%STAMP%.json" > "%REPORT%" 2>&1

type "%REPORT%"
echo.
echo List: %REPORT%
start "" notepad "%REPORT%"
pause
exit /b 0
