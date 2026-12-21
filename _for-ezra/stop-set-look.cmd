@echo off
rem SPDX-License-Identifier: Apache-2.0
rem Switches off the helper that set-look.cmd started.
setlocal
set "PIDFILE=%LOCALAPPDATA%\dtb-admin\server.pid"
if not exist "%PIDFILE%" (
  echo  The look helper is not running.
  pause
  exit /b 0
)
set /p PID=<"%PIDFILE%"
taskkill /PID %PID% /F >nul 2>&1
del "%PIDFILE%" >nul 2>&1
echo  The look helper is switched off. You can close the Chrome tab.
pause
