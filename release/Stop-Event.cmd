@echo off
cd /d "%~dp0"
if not exist server.pid (echo Server is not running. & timeout /t 3 >nul & exit /b 0)
powershell -NoProfile -Command "$p = Get-Content -LiteralPath %~dp0server.pid; Stop-Process -Id $p -ErrorAction SilentlyContinue"
del server.pid >nul 2>&1
echo Local server stopped.
timeout /t 3 >nul
