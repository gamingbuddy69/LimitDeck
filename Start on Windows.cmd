@echo off
cd /d "%~dp0"
set "PATH=%PATH%;%USERPROFILE%\.local\bin;%USERPROFILE%\.opencode\bin;%APPDATA%\npm"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 22.13 or newer from nodejs.org and try again.
  pause
  exit /b 1
)
if not exist generated\qr.cjs (
  call npm ci || exit /b 1
)
rem Build at each start, so the phone gets the files of this version after an update.
if exist node_modules\esbuild call npm run --silent build:phone
if not exist generated\qr.cjs exit /b 1
echo Starting the LimitDeck widget. The first start downloads Electron (about 100 MB).
call npx --yes electron@45.8.2 .
if not errorlevel 1 exit /b 0
echo The widget could not start. Opening the browser dashboard instead.
start "" /b cmd /c "timeout /t 2 >nul & start http://127.0.0.1:4731"
node --env-file-if-exists=.env server.mjs
pause
