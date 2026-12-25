@echo off
rem Christmas 2026: start local server and open Chrome with a dedicated profile. No admin rights needed.
cd /d "%~dp0"
set PORT=8426
rem -ExecutionPolicy Bypass applies to this one PowerShell process only; machine policy is not changed.
start "Xmas2026 Server" /min powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1" -Port %PORT%
timeout /t 2 /nobreak >nul
set "BROWSER="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "BROWSER=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER (
  echo Chrome or Edge not found. Open http://127.0.0.1:%PORT%/ in a browser manually.
  pause
  exit /b 1
)
start "" "%BROWSER%" --user-data-dir="%~dp0browser-profile" --no-first-run --no-default-browser-check --autoplay-policy=no-user-gesture-required --new-window "http://127.0.0.1:%PORT%/#/"
