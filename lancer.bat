@echo off
setlocal
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
    echo The project's Python environment was not found.
    echo Run installer.bat, or run these commands from this folder:
    echo   py -3.15 -m venv .venv
    echo   .venv\Scripts\python.exe -m pip install -r requirements.txt
    pause
    exit /b 1
)

".venv\Scripts\python.exe" "app\telemetry_app.py" %*
if errorlevel 1 (
    echo.
    echo The application stopped with an error.
    pause
    exit /b 1
)

exit /b 0
