@echo off
setlocal
cd /d "%~dp0"
start "" wscript.exe "%~dp0Install_Payroll_App.vbs"
exit /b 0
