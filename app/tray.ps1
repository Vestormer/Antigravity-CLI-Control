param([switch]$FocusOnly)
. (Join-Path $PSScriptRoot "scripts\i18n.ps1"); Initialize-AgyI18n $PSScriptRoot

Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
public static class DwmTitlebar {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int val, int size);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
  public static void ApplyDark(IntPtr hwnd) {
    if (hwnd == IntPtr.Zero) return;
    int dark = 1, cap = 0x000F0E0E, txt = 0x00F5F5F5, brd = 0x00242424;
    DwmSetWindowAttribute(hwnd, 20, ref dark, 4);
    DwmSetWindowAttribute(hwnd, 35, ref cap, 4);
    DwmSetWindowAttribute(hwnd, 36, ref txt, 4);
    DwmSetWindowAttribute(hwnd, 34, ref brd, 4);
  }
  public static void Focus(IntPtr hwnd) {
    if (hwnd == IntPtr.Zero) return;
    ApplyDark(hwnd);
    if (IsIconic(hwnd)) ShowWindow(hwnd, 9);
    IntPtr fg = GetForegroundWindow();
    uint pidTmp, fgTid = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out pidTmp) : 0, curTid = GetCurrentThreadId();
    if (fgTid != 0 && fgTid != curTid) AttachThreadInput(curTid, fgTid, true);
    BringWindowToTop(hwnd);
    SetForegroundWindow(hwnd);
    if (fgTid != 0 && fgTid != curTid) AttachThreadInput(curTid, fgTid, false);
  }
  public static void Close(IntPtr hwnd) {
    if (hwnd != IntPtr.Zero) PostMessage(hwnd, 0x0010, IntPtr.Zero, IntPtr.Zero);
  }
  public static IntPtr[] FindAppWindows() {
    var list = new List<IntPtr>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var cls = new StringBuilder(64);
      GetClassName(h, cls, 64);
      if (cls.ToString() != "Chrome_WidgetWin_1") return true;
      var txt = new StringBuilder(256);
      GetWindowText(h, txt, 256);
      if (!txt.ToString().StartsWith("Antigravity CLI Control")) return true;
      uint pid;
      GetWindowThreadProcessId(h, out pid);
      try {
        string pn = Process.GetProcessById((int)pid).ProcessName.ToLowerInvariant();
        if (pn == "msedge" || pn == "chrome") list.Add(h);
      } catch {}
      return true;
    }, IntPtr.Zero);
    return list.ToArray();
  }
}
"@ -ErrorAction SilentlyContinue

function Get-AppWindowHandles {
  try { return @([DwmTitlebar]::FindAppWindows()) } catch { return @() }
}

if ($FocusOnly) {
  $hs = @(Get-AppWindowHandles)
  if ($hs.Count -gt 0) {
    [DwmTitlebar]::Focus($hs[0])
    exit 0
  }
  exit 1
}

$created = $false
$mutex = New-Object System.Threading.Mutex($true, "AntigravityCLIControlTrayMutex", [ref]$created)
if (-not $created) { exit 0 }

$appDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$installRoot = Split-Path -Parent $appDir
$exePath = Join-Path $installRoot "Antigravity CLI Control Cyberpunk.exe"
$vbsPath = Join-Path $appDir "launch-control.vbs"
$icoPath = Join-Path $appDir "public\app-icon.ico"
$baseUrl = "http://127.0.0.1:50101"

function Test-PortOpen {
  $c = New-Object System.Net.Sockets.TcpClient
  try {
    $ar = $c.BeginConnect("127.0.0.1", 50101, $null, $null)
    if ($ar.AsyncWaitHandle.WaitOne(300, $false)) { $c.EndConnect($ar); return $true }
    return $false
  } catch { return $false } finally { $c.Dispose() }
}

function Test-OurServer {
  try {
    $p = Invoke-RestMethod -Uri "$baseUrl/api/ping" -TimeoutSec 1 -ErrorAction Stop
    return ($p.sig -eq "A5G8K2M7X4")
  } catch { return $false }
}

function Set-AppDarkTitlebar {
  foreach ($h in (Get-AppWindowHandles)) { [DwmTitlebar]::ApplyDark($h) }
}

[System.Windows.Forms.Application]::EnableVisualStyles()
$tray = New-Object System.Windows.Forms.NotifyIcon
$tray.Icon = New-Object System.Drawing.Icon($icoPath)
$tray.Text = "Antigravity CLI Control Cyberpunk"
$tray.Visible = $true

$openDashboard = {
  if (Test-Path -LiteralPath $exePath) {
    Start-Process -FilePath $exePath -ArgumentList "--launch"
  } else {
    Start-Process "wscript.exe" -ArgumentList "`"$vbsPath`""
  }
  $script:titleBurst = 12
  $fastTimer.Start()
}
$tray.Add_DoubleClick($openDashboard)

$menu = New-Object System.Windows.Forms.ContextMenuStrip
$openItem = $menu.Items.Add((T "tray_open"))
$openItem.Font = New-Object System.Drawing.Font($openItem.Font, [System.Drawing.FontStyle]::Bold)
$openItem.Add_Click($openDashboard)

$copyItem = $menu.Items.Add((T "tray_copy_link"))
$copyItem.Add_Click({
  try {
    $s = Invoke-RestMethod -Uri "$baseUrl/api/state" -TimeoutSec 2
    if ($s.tunnelUrl -and $s.config.autoToken) {
      [System.Windows.Forms.Clipboard]::SetText("$($s.tunnelUrl.TrimEnd('/'))/mcp/$($s.config.autoToken)")
      $tray.ShowBalloonTip(2500, "Antigravity CLI Control", (T "tray_copied_link"), [System.Windows.Forms.ToolTipIcon]::Info)
    } else {
      $tray.ShowBalloonTip(2500, "Antigravity CLI Control", (T "tray_tunnel_not_ready"), [System.Windows.Forms.ToolTipIcon]::Warning)
    }
  } catch {
    $tray.ShowBalloonTip(2500, "Antigravity CLI Control", (T "tray_server_unreachable"), [System.Windows.Forms.ToolTipIcon]::Error)
  }
})

$startupDir = [Environment]::GetFolderPath("Startup")
$startupLnk = Join-Path $startupDir "Antigravity CLI Control Cyberpunk.lnk"
$startupItem = $menu.Items.Add((T "tray_startup"))
$startupItem.CheckOnClick = $false
$startupItem.Checked = (Test-Path -LiteralPath $startupLnk)
$menu.Add_Opening({
  $startupItem.Checked = (Test-Path -LiteralPath $startupLnk)
})
$startupItem.Add_Click({
  $regPath = "HKCU:\Software\AntigravityCLIControl"
  if (-not (Test-Path -Path $regPath)) { New-Item -Path $regPath -Force | Out-Null }
  if (Test-Path -LiteralPath $startupLnk) {
    Remove-Item -LiteralPath $startupLnk -Force -ErrorAction SilentlyContinue
    Set-ItemProperty -Path $regPath -Name "AutoStart" -Value 0 -ErrorAction SilentlyContinue
    $startupItem.Checked = $false
  } else {
    $oldStartupLnk = Join-Path $startupDir "Antigravity CLI Control.lnk"
    if (Test-Path -LiteralPath $oldStartupLnk) { Remove-Item -LiteralPath $oldStartupLnk -Force -ErrorAction SilentlyContinue }
    Remove-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run" -Name "AntigravityCLIControl" -ErrorAction SilentlyContinue
    if (-not (Test-Path -LiteralPath $startupDir)) { New-Item -ItemType Directory -Force -Path $startupDir | Out-Null }
    $ws = New-Object -ComObject WScript.Shell
    $sc = $ws.CreateShortcut($startupLnk)
    if (Test-Path -LiteralPath $exePath) {
      $sc.TargetPath = $exePath
      $sc.Arguments = "--silent"
    } else {
      $sc.TargetPath = "wscript.exe"
      $sc.Arguments = "`"$vbsPath`" --silent"
    }
    $sc.WorkingDirectory = $appDir
    $sc.IconLocation = $icoPath
    $sc.Save()
    Remove-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\StartupFolder" -Name "Antigravity CLI Control Cyberpunk.lnk" -ErrorAction SilentlyContinue
    Set-ItemProperty -Path $regPath -Name "AutoStart" -Value 1 -ErrorAction SilentlyContinue
    $startupItem.Checked = $true
  }
})

$null = $menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
$exitItem = $menu.Items.Add((T "tray_exit"))
$exitItem.Add_Click({
  if (Test-OurServer) {
    try { Invoke-RestMethod -Method Post -Uri "$baseUrl/api/shutdown" -TimeoutSec 2 | Out-Null } catch {}
  }
  foreach ($h in Get-AppWindowHandles) { [DwmTitlebar]::Close($h) }
  for ($w = 0; $w -lt 30 -and (Test-PortOpen); $w++) { Start-Sleep -Milliseconds 200 }
  if (Test-PortOpen) {
    try {
      $pids = Get-NetTCPConnection -LocalPort 50101 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique
      foreach ($p in $pids) {
        $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$p" -ErrorAction SilentlyContinue
        if ($proc -and $proc.Name -eq "node.exe" -and ([string]$proc.CommandLine -match 'AntigravityCLIControl|server\.js')) {
          Stop-Process -Id $p -Force -ErrorAction SilentlyContinue
        }
      }
    } catch {}
  }
  $agyExe = Join-Path $env:LOCALAPPDATA "agy\bin\agy.exe"
  if (Test-Path -LiteralPath $agyExe) { try { & $agyExe server stop 2>&1 | Out-Null } catch {} }
  $fastTimer.Stop()
  $timer.Stop()
  $tray.Visible = $false
  $tray.Dispose()
  [System.Windows.Forms.Application]::Exit()
})

$tray.ContextMenuStrip = $menu
$startAt = (Get-Date).AddSeconds(10)
$script:miss = 0
$script:titleBurst = 24

$fastTimer = New-Object System.Windows.Forms.Timer
$fastTimer.Interval = 350
$fastTimer.Add_Tick({
  Set-AppDarkTitlebar
  $script:titleBurst--
  if ($script:titleBurst -le 0) { $fastTimer.Stop() }
})
$fastTimer.Start()

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 5000
$timer.Add_Tick({
  Set-AppDarkTitlebar
  if ((Get-Date) -lt $startAt) { return }
  if (Test-PortOpen) { $script:miss = 0; return }
  $script:miss++
  if ($script:miss -ge 2) {
    $fastTimer.Stop()
    $timer.Stop()
    $tray.Visible = $false
    $tray.Dispose()
    [System.Windows.Forms.Application]::Exit()
  }
})
$timer.Start()

try { [System.Windows.Forms.Application]::Run() }
finally {
  $fastTimer.Dispose()
  $timer.Dispose()
  $tray.Visible = $false
  $tray.Dispose()
  $mutex.ReleaseMutex()
  $mutex.Dispose()
}
