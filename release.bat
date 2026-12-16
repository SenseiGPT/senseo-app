@echo off
setlocal
set "DOJO_BUMP=%~1"
if "%DOJO_BUMP%"=="" set "DOJO_BUMP=patch"

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0desktop\scripts\build-release.ps1" -Bump "%DOJO_BUMP%"
set "DOJO_EXIT=%ERRORLEVEL%"

if /I not "%~2"=="--no-pause" pause
exit /b %DOJO_EXIT%
