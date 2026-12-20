@echo off
REM ZenTrades lead bot launcher (Windows). Uses the installer's own Node (node\node.exe) when present, else Node on PATH.
REM   bot.cmd now       run a batch in this window          bot.cmd headed   same, with the browser visible
REM   bot.cmd daily     scheduled run, output to logs\       bot.cmd check    HubSpot dedupe check
REM   bot.cmd doctor    is this computer ready?               bot.cmd upload [date]   retry a team upload
REM   bot.cmd agent     background agent: daily run + Run now from the Lead Bot page
setlocal
cd /d "%~dp0.."
set "NODE=%CD%\node\node.exe"
if not exist "%NODE%" set "NODE=node"
if not exist logs mkdir logs
set "MODE=%~1"
if "%MODE%"=="" set "MODE=now"
if /i "%MODE%"=="daily" goto daily
if /i "%MODE%"=="now" goto now
if /i "%MODE%"=="headed" goto headed
if /i "%MODE%"=="check" goto check
if /i "%MODE%"=="doctor" goto doctor
if /i "%MODE%"=="upload" goto upload
if /i "%MODE%"=="agent" goto agent
echo Unknown mode "%MODE%". Use: now, headed, daily, check, doctor, upload, agent
exit /b 2

:daily
for /f %%d in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd"') do set "TODAY=%%d"
"%NODE%" --experimental-strip-types --no-warnings src\cli.ts >> "logs\%TODAY%.log" 2>&1
exit /b %ERRORLEVEL%

:agent
"%NODE%" --experimental-strip-types --no-warnings src\agent.ts %2
exit /b %ERRORLEVEL%

:now
"%NODE%" --experimental-strip-types --no-warnings src\cli.ts
goto done
:headed
"%NODE%" --experimental-strip-types --no-warnings src\cli.ts --headed
goto done
:check
"%NODE%" --experimental-strip-types --no-warnings src\check-hubspot.ts
goto done
:doctor
"%NODE%" --experimental-strip-types --no-warnings src\doctor.ts %2
goto done
:upload
if "%~2"=="" ("%NODE%" --experimental-strip-types --no-warnings src\upload.ts) else ("%NODE%" --experimental-strip-types --no-warnings src\upload.ts --date %2)
goto done

:done
set "CODE=%ERRORLEVEL%"
if not defined ZT_NO_PAUSE (
  echo.
  echo Leads are in "%CD%\out".
  pause
)
exit /b %CODE%
