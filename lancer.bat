@echo off
setlocal
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
    echo L'environnement Python du projet est introuvable.
    echo Installe-le avec les commandes suivantes depuis ce dossier :
    echo   py -3.15 -m venv .venv
    echo   .venv\Scripts\python.exe -m pip install -r requirements.txt
    pause
    exit /b 1
)

".venv\Scripts\python.exe" "telemetry_app.py" %*
if errorlevel 1 (
    echo.
    echo L'application s'est terminee avec une erreur.
    pause
    exit /b 1
)

exit /b 0
