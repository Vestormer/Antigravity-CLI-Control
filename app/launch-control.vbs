Option Explicit
Dim fso, shell, appDir, url, ready, i, browser, candidates, c, silentMode, arg, nodeBin, nodeCands, nc
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
appDir = fso.GetParentFolderName(WScript.ScriptFullName)
url = "http://127.0.0.1:50101"

silentMode = False
For Each arg In WScript.Arguments
  If LCase(arg) = "--silent" Or LCase(arg) = "/silent" Then
    silentMode = True
    Exit For
  End If
Next

Function IsServerReady(u)
  On Error Resume Next
  Dim http
  Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  http.setTimeouts 400, 400, 400, 1000
  http.Open "GET", u & "/api/ping", False
  http.Send
  IsServerReady = (Err.Number = 0 And http.Status = 200 And InStr(http.ResponseText, "A5G8K2M7X4") > 0)
  Err.Clear
End Function

ready = IsServerReady(url)
If Not ready Then
  shell.CurrentDirectory = appDir
  nodeCands = Array( _
    shell.ExpandEnvironmentStrings("%ProgramFiles%\nodejs\node.exe"), _
    shell.ExpandEnvironmentStrings("%ProgramFiles(x86)%\nodejs\node.exe"), _
    shell.ExpandEnvironmentStrings("%LOCALAPPDATA%\nodejs\node.exe"))
  nodeBin = ""
  For Each nc In nodeCands
    If fso.FileExists(nc) Then
      nodeBin = nc
      Exit For
    End If
  Next
  If nodeBin <> "" Then
    shell.Run """" & nodeBin & """ """ & appDir & "\server.js""", 0, False
  Else
    shell.Run "cmd /c node """ & appDir & "\server.js""", 0, False
  End If
  For i = 1 To 60
    WScript.Sleep 300
    If IsServerReady(url) Then
      ready = True
      Exit For
    End If
  Next
End If

shell.Run "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & appDir & "\tray.ps1""", 0, False
If silentMode Then WScript.Quit 0

candidates = Array( _
  shell.ExpandEnvironmentStrings("%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"), _
  shell.ExpandEnvironmentStrings("%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"), _
  shell.ExpandEnvironmentStrings("%ProgramFiles%\Google\Chrome\Application\chrome.exe"), _
  shell.ExpandEnvironmentStrings("%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"))

browser = ""
For Each c In candidates
  If fso.FileExists(c) Then
    browser = c
    Exit For
  End If
Next

Dim focusCmd
focusCmd = "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & appDir & "\tray.ps1"" -FocusOnly"
If shell.Run(focusCmd, 0, True) <> 0 Then
  If browser <> "" Then
    shell.Run """" & browser & """ --app=" & url & " --window-size=1180,820", 1, False
  Else
    shell.Run url, 1, False
  End If
End If
