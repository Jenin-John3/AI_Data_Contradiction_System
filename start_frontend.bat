@echo off
cd /d "%~dp0"
call npm --prefix frontend run dev
if errorlevel 1 pause
