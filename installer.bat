@echo off
setlocal
cd /d "%~dp0"

where py >nul 2>nul
if errorlevel 1 (
    echo Python Launcher was not found. Install Python 3.15 first.
    pause
    exit /b 1
)

py -3.15 -m venv .venv
if errorlevel 1 (
    echo Could not create the Python 3.15 virtual environment.
    pause
    exit /b 1
)

".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 (
    echo Could not install the application requirements.
    pause
    exit /b 1
)

echo.
echo Installation complete. Start the application with lancer.bat.
pause
exit /b 0
