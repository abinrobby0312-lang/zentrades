@echo off
REM Runs one ZenTrades sourcing batch and appends the output to logs\YYYY-MM-DD.log
cd /d "%~dp0.."
if not exist logs mkdir logs
for /f %%d in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd"') do set TODAY=%%d
call npm run daily --silent >> "logs\%TODAY%.log" 2>&1
