Set shellApp = CreateObject("Shell.Application")
Set fso = CreateObject("Scripting.FileSystemObject")
scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
psScript = scriptDir & "\control\JigProjectControl.ps1"
args = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & psScript & """"
' Run elevated so Windows cloudflared service can be started/restarted/stopped cleanly
shellApp.ShellExecute "powershell.exe", args, scriptDir, "runas", 0
