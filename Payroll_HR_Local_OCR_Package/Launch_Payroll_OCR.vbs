' ==============================================================================
' Partition Plus Payroll - Silent Launcher
' Executes the local OCR background worker and native GUI without any CMD window.
' ==============================================================================
Option Explicit

Dim fso, scriptDir, psScript, wshShell, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
psScript = scriptDir & "\app_gui.ps1"

Set wshShell = CreateObject("WScript.Shell")
cmd = "powershell.exe -WindowStyle Hidden -ExecutionPolicy Bypass -NoProfile -File """ & psScript & """"
wshShell.Run cmd, 0, False
