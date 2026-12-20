@echo off
REM Runs one ZenTrades sourcing batch and appends the output to logs\YYYY-MM-DD.log (used by the scheduled task).
call "%~dp0bot.cmd" daily
