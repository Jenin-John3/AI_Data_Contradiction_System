@echo off
cd /d "%~dp0"
call npm --prefix backend start
if errorlevel 1 pause
