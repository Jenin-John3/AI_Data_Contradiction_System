@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1 || (echo Install Node.js 24 LTS before running the demo. & pause & exit /b 1)
if not exist "backend\node_modules\express\package.json" call npm --prefix backend ci || goto failed
if not exist "frontend\node_modules\.bin\vite.cmd" call npm --prefix frontend ci || goto failed
set "DDAS_DEMO=1"
call npm --prefix frontend run build || goto failed
call npm --prefix backend run seed || goto failed
echo Open http://127.0.0.1:5000 after the server starts.
call npm --prefix backend start || goto failed
exit /b 0

:failed
echo Demo setup failed. Check the output above.
pause
exit /b 1
