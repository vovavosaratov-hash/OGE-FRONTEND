@echo off
cd /d "%~dp0"
where py >nul 2>nul
if not errorlevel 1 (
  py -3 run_stand.py
) else (
  python run_stand.py
)
if errorlevel 1 pause
