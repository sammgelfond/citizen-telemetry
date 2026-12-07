@echo off
rem Compare the telemetry the game can send (read from StarCitizen.exe, read only) with what the app expects.
rem Writes logs\telemetry-schema\report-DATE.txt and game-DATE.proto, then opens the report.
setlocal
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
    echo The project's Python environment was not found. Run installer.bat first.
    pause
    exit /b 1
)

set "OUT=%~dp0logs\telemetry-schema"
if not exist "%OUT%" mkdir "%OUT%"
for /f %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmmss"') do set "STAMP=%%i"
set "REPORT=%OUT%\report-%STAMP%.txt"

echo Reading the telemetry schema from Star Citizen (this takes a few seconds)...
".venv\Scripts\python.exe" "tools\telemetry_schema.py" --proto "%OUT%\game-%STAMP%.proto" > "%REPORT%" 2>&1
set "STATUS=%errorlevel%"

type "%REPORT%"
echo.
if "%STATUS%"=="0" echo Same schema as the app: nothing changed.
if "%STATUS%"=="1" echo Differences found: + only in the game (new), - only in the app (not sent), ~ changed.
if "%STATUS%"=="2" echo Nothing could be read: is Star Citizen installed?
echo Report: %REPORT%

start "" notepad "%REPORT%"
pause
exit /b 0
