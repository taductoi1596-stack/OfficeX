Option Explicit
Dim shell, fso, scriptDir, psScript, logFile, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
psScript = fso.BuildPath(scriptDir, "start-backend.ps1")
logFile = fso.BuildPath(fso.GetParentFolderName(scriptDir), "apps\backend\logs\backend-autostart.log")

cmd = "powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & psScript & """ -WaitForMongoSeconds 60 -LogFile """ & logFile & """"
' 0 = hidden window, False = do not wait
shell.Run cmd, 0, False
