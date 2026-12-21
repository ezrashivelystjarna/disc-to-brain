@echo off
rem SPDX-License-Identifier: Apache-2.0
rem Opens the private page where you set the look of the Disc to Brain step-by-step page.
setlocal
cd /d "%~dp0.."
set "PORT=47631"
set "PIDFILE=%LOCALAPPDATA%\dtb-admin\server.pid"
set "PYW=pythonw.exe"
if exist ".venv\Scripts\pythonw.exe" set "PYW=.venv\Scripts\pythonw.exe"

echo.
echo  Disc to Brain: set the look
echo  ---------------------------
echo  Starting a small helper on this computer only (127.0.0.1, port %PORT%).
echo  It has no window. It can only write two files: walkthrough\look.css and walkthrough\look.json.
echo.
start "" "%PYW%" "%~dp0..\scripts\admin_server.py" --port %PORT% --pidfile "%PIDFILE%"
timeout /t 2 /nobreak >nul
start chrome "http://127.0.0.1:%PORT%/walkthrough-admin/"
echo  Chrome is opening the page. Click the bread icon at the top right, pick colours and type,
echo  then open step 4 (Expo) and press Publish. Publish saves the look into the walkthrough folder.
echo  Closing the panel without Publish puts the saved look back.
echo.
echo  When you are done:
echo    1. Double-click  _for-ezra\stop-set-look.cmd  to switch the helper off.
echo    2. The new look is in walkthrough\look.css (nothing is published online until you deploy).
echo.
pause
