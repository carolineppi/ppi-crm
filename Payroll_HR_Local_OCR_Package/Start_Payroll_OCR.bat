@echo off
setlocal
cd /d "%~dp0"
start "" wscript.exe "%~dp0Launch_Payroll_OCR.vbs"
exit /b 0
