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
  call npm run build:phone || exit /b 1
)
start "" /b cmd /c "timeout /t 2 >nul & start http://127.0.0.1:4731"
node --env-file-if-exists=.env server.mjs
pause
