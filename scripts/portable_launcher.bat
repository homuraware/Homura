@echo off
setlocal
set "HOMURA_DIR=%~dp0"
set "PROFILE_DIR=%HOMURA_DIR%data\profile"
set "MOZ_NO_LAUNCHER_PROCESS=1"
if not exist "%PROFILE_DIR%" mkdir "%PROFILE_DIR%"
start "" "%HOMURA_DIR%homura\homura.exe" --no-remote --profile "%PROFILE_DIR%" %*
