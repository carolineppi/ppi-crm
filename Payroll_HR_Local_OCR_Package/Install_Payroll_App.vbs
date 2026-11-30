' ==============================================================================
' Partition Plus Payroll - One-Click Installer
' Double-click this file to install the application and create your Desktop shortcut.
' ==============================================================================
Option Explicit

Dim fso, scriptDir, psScript, wshShell, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
psScript = scriptDir & "\install_app.ps1"

Set wshShell = CreateObject("WScript.Shell")
cmd = "powershell.exe -WindowStyle Hidden -ExecutionPolicy Bypass -NoProfile -File """ & psScript & """"
wshShell.Run cmd, 0, True
