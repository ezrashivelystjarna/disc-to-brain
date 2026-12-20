@echo off
rem SPDX-License-Identifier: Apache-2.0
rem Disc to Brain launcher. Double-click this file. It opens one window, does everything,
rem and tells you in plain English what is happening.
rem For education and display only. Not a medical device. Not for diagnosis or treatment.
title Disc to Brain
echo.
echo  Disc to Brain
echo  For education and display only. Not a medical device. Not for diagnosis or treatment.
echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0launcher\dtb-start.ps1"
set DTB_EXIT=%ERRORLEVEL%
echo.
if not defined DTB_NO_PAUSE pause
exit /b %DTB_EXIT%
