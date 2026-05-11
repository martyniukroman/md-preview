Option Explicit
Dim shell, scriptDir, arg, cmd
Set shell = CreateObject("WScript.Shell")
scriptDir = Left(WScript.ScriptFullName, InStrRev(WScript.ScriptFullName, "\"))
arg = ""
If WScript.Arguments.Count > 0 Then arg = " """ & WScript.Arguments(0) & """"
cmd = "node """ & scriptDir & "preview.js""" & arg
' Second arg = 0 → hidden window. Third arg = False → don't wait.
shell.Run cmd, 0, False
