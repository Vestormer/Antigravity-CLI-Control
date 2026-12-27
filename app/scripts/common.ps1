. (Join-Path $PSScriptRoot "i18n.ps1"); Initialize-AgyI18n (Split-Path -Parent $PSScriptRoot)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class DwmDarkFrame {
  [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int val, int size);
  public static void Apply(IntPtr hwnd) {
    if (hwnd == IntPtr.Zero) return;
    int dark = 1, cap = 0x000F0E0E, txt = 0x00FFFFFF, brd = 0x00303036;
    DwmSetWindowAttribute(hwnd, 20, ref dark, 4);
    DwmSetWindowAttribute(hwnd, 35, ref cap, 4);
    DwmSetWindowAttribute(hwnd, 36, ref txt, 4);
    DwmSetWindowAttribute(hwnd, 34, ref brd, 4);
  }
}
"@ -ErrorAction SilentlyContinue

[System.Windows.Forms.Application]::EnableVisualStyles()

function Resolve-InstallRoot {
  try {
    $reg = (Get-ItemProperty -Path "HKCU:\Software\AntigravityCLIControl" -Name "InstallPath" -ErrorAction SilentlyContinue).InstallPath
    if ($reg) { return [string]$reg }
  } catch {}
  try {
    foreach ($lnkName in @("Antigravity CLI Control Cyberpunk.lnk", "Antigravity CLI Control.lnk")) {
      $lnk = Join-Path ([Environment]::GetFolderPath("Desktop")) $lnkName
      if (Test-Path -LiteralPath $lnk) {
        $wd = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk).WorkingDirectory
        if ($wd -and (Split-Path -Leaf $wd) -ieq "app") { return (Split-Path -Parent $wd) }
      }
    }
  } catch {}
  return (Join-Path $env:LOCALAPPDATA "AntigravityCLIControl")
}

function Invoke-UiSleep([int]$Ms) {
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  while ($sw.ElapsedMilliseconds -lt $Ms) {
    [System.Windows.Forms.Application]::DoEvents()
    $rem = $Ms - [int]$sw.ElapsedMilliseconds
    if ($rem -gt 0) { Start-Sleep -Milliseconds ([Math]::Min(35, $rem)) }
  }
}

function Invoke-ProcessUiWait([string]$FilePath, [string]$Arguments, [string]$WorkingDir = "") {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $FilePath
  $psi.Arguments = $Arguments
  if ($WorkingDir) { $psi.WorkingDirectory = $WorkingDir }
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $p = [System.Diagnostics.Process]::Start($psi)
  if (-not $p) { return 1 }
  try {
    while (-not $p.HasExited) {
      [System.Windows.Forms.Application]::DoEvents()
      Start-Sleep -Milliseconds 35
    }
    return $p.ExitCode
  } finally { $p.Dispose() }
}

function Stop-CliControlProcesses([string]$InstallRoot = "", [switch]$StopCliDaemon) {
  foreach ($entry in @(@{ Port = 50101; Sig = "A5G8K2M7X4" }, @{ Port = 4411; Sig = "4411092837" })) {
    try {
      $ping = Invoke-RestMethod -Uri "http://127.0.0.1:$($entry.Port)/api/ping" -TimeoutSec 1 -ErrorAction Stop
      if ($ping.sig -eq $entry.Sig) {
        Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:$($entry.Port)/api/shutdown" -TimeoutSec 2 | Out-Null
      }
    } catch {}
  }
  Invoke-UiSleep 900

  $p50101 = Get-NetTCPConnection -LocalPort 50101 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique
  foreach ($procId in $p50101) {
    $pr = Get-CimInstance Win32_Process -Filter "ProcessId=$procId" -ErrorAction SilentlyContinue
    if ($pr -and $pr.Name -eq "node.exe" -and ([string]$pr.CommandLine -match 'AntigravityCLIControl|server\.js')) {
      Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
    }
  }

  $appSub = if ($InstallRoot) { [regex]::Escape((Join-Path $InstallRoot "app")) } else { "AntigravityCLIControl\\app" }
  $procs = Get-CimInstance Win32_Process -Filter "Name='node.exe' OR Name='cmd.exe' OR Name='wscript.exe' OR Name='powershell.exe' OR Name='pwsh.exe' OR Name='cloudflared.exe' OR Name='agy.exe'" -ErrorAction SilentlyContinue
  foreach ($p in $procs) {
    if ([int]$p.ProcessId -eq $PID) { continue }
    $cmd = [string]$p.CommandLine
    if ($cmd -match 'vestormer|Token Live|4415|scripts\\(install|uninstall)\.ps1') { continue }
    $hit = ($cmd -match $appSub) -or
           ($cmd -match 'AntigravityCLIControl\\app') -or
           ($p.Name -match '^p(ower)?w?sh' -and $cmd -match 'tray\.ps1') -or
           ($p.Name -eq 'cloudflared.exe' -and $cmd -match 'AntigravityCLIControl|tunnel-config') -or
           ($p.Name -eq 'agy.exe' -and $cmd -match '--hub-port\s+(4430|4416)\b')
    if ($hit) {
      if ($p.Name -eq 'agy.exe') { try { & taskkill.exe /PID $p.ProcessId /T /F 2>&1 | Out-Null } catch {} }
      Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
    }
  }

  if ($StopCliDaemon) {
    $agyExe = Join-Path $env:LOCALAPPDATA "agy\bin\agy.exe"
    if (Test-Path -LiteralPath $agyExe) { try { [void](Invoke-ProcessUiWait $agyExe "server stop") } catch {} }
    Get-CimInstance Win32_Process -Filter "Name='agy.exe'" -ErrorAction SilentlyContinue | Where-Object {
      $_.CommandLine -match 'antigravity-cli' -and ($_.CommandLine -match '\bserve(r)?\b|--hub')
    } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  }
  Invoke-UiSleep 450
}

function Remove-DirRetry([string]$Path, [switch]$AllowEmptyLock) {
  if (-not (Test-Path -LiteralPath $Path)) { return $true }
  Get-ChildItem -LiteralPath $Path -Force -ErrorAction SilentlyContinue | ForEach-Object {
    [System.Windows.Forms.Application]::DoEvents()
    for ($i = 0; $i -lt 5; $i++) {
      try { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction Stop; break }
      catch { if ($i -eq 4) { throw }; Invoke-UiSleep 250 }
    }
  }
  for ($i = 0; $i -lt 5; $i++) {
    try { Remove-Item -LiteralPath $Path -Recurse -Force -ErrorAction Stop; return $true }
    catch {
      if ($i -eq 4) {
        if ($AllowEmptyLock -and (@(Get-ChildItem -LiteralPath $Path -Force -ErrorAction SilentlyContinue).Count -eq 0)) {
          return $false
        }
        throw
      }
      Invoke-UiSleep 300
    }
  }
  return $true
}

function Add-PathPicker($ui, [string]$DefaultPath, [string]$BrowseDesc) {
  $txtPath = New-Object System.Windows.Forms.TextBox
  $txtPath.SetBounds(14, 32, 406, 26)
  $txtPath.Text = $DefaultPath
  $txtPath.BackColor = [System.Drawing.Color]::FromArgb(14, 14, 16)
  $txtPath.ForeColor = [System.Drawing.Color]::White
  $txtPath.BorderStyle = [System.Windows.Forms.BorderStyle]::FixedSingle
  $txtPath.Font = New-Object System.Drawing.Font("Segoe UI", 9.5)

  $btnBrowse = New-Object System.Windows.Forms.Button
  $btnBrowse.SetBounds(426, 31, 88, 26)
  $btnBrowse.Text = (T "common_browse")
  $btnBrowse.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
  $btnBrowse.FlatAppearance.BorderColor = [System.Drawing.Color]::FromArgb(95, 95, 108)
  $btnBrowse.BackColor = [System.Drawing.Color]::FromArgb(44, 44, 50)
  $btnBrowse.ForeColor = [System.Drawing.Color]::White
  $btnBrowse.Cursor = [System.Windows.Forms.Cursors]::Hand
  $btnBrowse.Add_Click({
    $dlg = New-Object System.Windows.Forms.FolderBrowserDialog
    $dlg.Description = $BrowseDesc
    $dlg.SelectedPath = $txtPath.Text
    if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK -and $dlg.SelectedPath) {
      $leaf = Split-Path -Leaf $dlg.SelectedPath
      $txtPath.Text = if ($leaf -ieq "AntigravityCLIControl") { $dlg.SelectedPath } else { Join-Path $dlg.SelectedPath "AntigravityCLIControl" }
    }
    $dlg.Dispose()
  }.GetNewClosure())

  $ui.Card.Controls.AddRange(@($txtPath, $btnBrowse))
  return @{ TextBox = $txtPath; BrowseBtn = $btnBrowse }
}

function New-DarkCheckBox([string]$Text, [bool]$Checked, [System.Drawing.Color]$CheckColor) {
  $chk = New-Object System.Windows.Forms.CheckBox
  $chk.AutoSize = $false
  $chk.Checked = $Checked
  $chk.Text = $Text
  $chk.BackColor = [System.Drawing.Color]::FromArgb(34, 34, 40)
  $chk.ForeColor = [System.Drawing.Color]::White
  $chk.Font = New-Object System.Drawing.Font("Segoe UI", 9.5, [System.Drawing.FontStyle]::Bold)
  $chk.Cursor = [System.Windows.Forms.Cursors]::Hand
  $chk.Tag = $CheckColor
  $chk.Add_Paint({
    param($s, $e)
    $g = $e.Graphics
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.Clear($s.BackColor)
    $rect = New-Object System.Drawing.Rectangle(8, 5, 16, 16)
    $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(170, 176, 190), 1.5)
    $fillCol = if ($s.Checked) { $s.Tag } else { [System.Drawing.Color]::FromArgb(20, 20, 24) }
    $fill = New-Object System.Drawing.SolidBrush($fillCol)
    $g.FillRectangle($fill, $rect)
    if ($s.Checked) {
      $cp = New-Object System.Drawing.Pen([System.Drawing.Color]::White, 2.2)
      $g.DrawLines($cp, [System.Drawing.Point[]]@(
        (New-Object System.Drawing.Point(11, 13)),
        (New-Object System.Drawing.Point(15, 17)),
        (New-Object System.Drawing.Point(21, 9))
      ))
      $cp.Dispose()
    } else { $g.DrawRectangle($pen, $rect) }
    $tb = New-Object System.Drawing.SolidBrush($(if ($s.Enabled) { [System.Drawing.Color]::White } else { [System.Drawing.Color]::FromArgb(150, 155, 165) }))
    $sf = New-Object System.Drawing.StringFormat; $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
    $g.DrawString($s.Text, $s.Font, $tb, (New-Object System.Drawing.RectangleF(32, 0, ($s.Width - 36), $s.Height)), $sf)
    $pen.Dispose(); $fill.Dispose(); $tb.Dispose(); $sf.Dispose()
  })
  return $chk
}

function New-DarkDialog([string]$Title, [string]$Subtitle, [string]$IconPath, [string]$LogoPath, [string]$ActionText, [System.Drawing.Color]$ActionColor, [int]$ExtraTop = 0) {
  $bg = [System.Drawing.Color]::FromArgb(19, 19, 19)
  $cardBg = [System.Drawing.Color]::FromArgb(26, 26, 30)
  $boxBg = [System.Drawing.Color]::FromArgb(14, 14, 16)
  $fg = [System.Drawing.Color]::White
  $subFg = [System.Drawing.Color]::FromArgb(212, 216, 224)

  $form = New-Object System.Windows.Forms.Form
  $form.Text = $Title
  $form.Size = New-Object System.Drawing.Size(580, (520 + $ExtraTop))
  $form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::FixedDialog
  $form.MaximizeBox = $false
  $form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
  $form.BackColor = $bg
  $form.ForeColor = $fg
  $form.Font = New-Object System.Drawing.Font("Segoe UI", 9.5)
  if ($IconPath -and (Test-Path -LiteralPath $IconPath)) {
    $form.Icon = New-Object System.Drawing.Icon($IconPath)
  }
  $form.Add_HandleCreated({ try { [DwmDarkFrame]::Apply($this.Handle) } catch {} })
  $form.Add_Shown({ try { [DwmDarkFrame]::Apply($this.Handle) } catch {} })

  $header = New-Object System.Windows.Forms.Panel
  $header.SetBounds(18, 12, 528, 50)
  $header.BackColor = $bg

  if ($LogoPath -and (Test-Path -LiteralPath $LogoPath)) {
    $pic = New-Object System.Windows.Forms.PictureBox
    $pic.SetBounds(0, 4, 42, 42)
    $pic.SizeMode = [System.Windows.Forms.PictureBoxSizeMode]::Zoom
    $pic.Image = [System.Drawing.Image]::FromFile($LogoPath)
    $header.Controls.Add($pic)
  }

  $lblTitle = New-Object System.Windows.Forms.Label
  $lblTitle.SetBounds(54, 2, 470, 25); $lblTitle.UseMnemonic = $false
  $lblTitle.Text = $Title
  $lblTitle.Font = New-Object System.Drawing.Font("Segoe UI", 12, [System.Drawing.FontStyle]::Bold)
  $lblTitle.ForeColor = $fg

  $lblSub = New-Object System.Windows.Forms.Label
  $lblSub.SetBounds(54, 28, 470, 20); $lblSub.UseMnemonic = $false
  $lblSub.Text = $Subtitle
  $lblSub.ForeColor = $subFg
  $header.Controls.AddRange(@($lblTitle, $lblSub))

  $card = New-Object System.Windows.Forms.Panel
  $card.SetBounds(18, 68, 528, (354 + $ExtraTop))
  $card.BackColor = $cardBg

  $lblInfo = New-Object System.Windows.Forms.Label
  $lblInfo.SetBounds(14, 10, 500, 18); $lblInfo.UseMnemonic = $false
  $lblInfo.ForeColor = [System.Drawing.Color]::FromArgb(242, 244, 247)

  $lblNote = New-Object System.Windows.Forms.Label
  $lblNote.SetBounds(14, 62, 500, 34); $lblNote.UseMnemonic = $false
  $lblNote.ForeColor = [System.Drawing.Color]::FromArgb(212, 216, 224)

  $stepsPanel = New-Object System.Windows.Forms.Panel
  $stepsPanel.SetBounds(14, (130 + $ExtraTop), 500, 26)
  $stepsPanel.BackColor = $cardBg

  $barTrack = New-Object System.Windows.Forms.Panel
  $barTrack.SetBounds(14, (160 + $ExtraTop), 500, 22)
  $barTrack.BackColor = [System.Drawing.Color]::FromArgb(14, 15, 19)
  $barTrack.Tag = @{ Pct = 0; Err = $false }
  try {
    $dbProp = $barTrack.GetType().GetProperty("DoubleBuffered", [System.Reflection.BindingFlags]"Instance,NonPublic")
    if ($dbProp) { $dbProp.SetValue($barTrack, $true, $null) }
  } catch {}
  $pctFont = New-Object System.Drawing.Font("Segoe UI", 9.5, [System.Drawing.FontStyle]::Bold)
  $barTrack.Add_Paint({
    param($s, $e)
    $st = $s.Tag
    $g = $e.Graphics
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
    $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(52, 54, 64), 1)
    $g.DrawRectangle($pen, 0, 0, $s.Width - 1, $s.Height - 1)
    $pen.Dispose()
    $pct = [Math]::Max(0, [Math]::Min(100, [double]$st.Pct))
    if ($pct -gt 0) {
      $w = [Math]::Max(4, [int][Math]::Round(($s.Width - 2) * $pct / 100.0))
      $col = if ($st.Err) { [System.Drawing.Color]::FromArgb(239, 68, 68) } else { [System.Drawing.Color]::FromArgb(0, 185, 92) }
      $br = New-Object System.Drawing.SolidBrush($col)
      $g.FillRectangle($br, 1, 1, $w, $s.Height - 2)
      $br.Dispose()
    }
    $txt = "{0}%" -f [int][Math]::Round($pct)
    $sf = New-Object System.Drawing.StringFormat
    $sf.Alignment = [System.Drawing.StringAlignment]::Center
    $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
    $shBr = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(150, 0, 0, 0))
    $fgBr = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
    $g.DrawString($txt, $pctFont, $shBr, (New-Object System.Drawing.RectangleF(0, 1, $s.Width, $s.Height)), $sf)
    $g.DrawString($txt, $pctFont, $fgBr, (New-Object System.Drawing.RectangleF(0, 0, $s.Width, $s.Height)), $sf)
    $shBr.Dispose(); $fgBr.Dispose(); $sf.Dispose()
  }.GetNewClosure())

  $lblPct = New-Object System.Windows.Forms.Label
  $lblPct.Visible = $false

  $lblStatus = New-Object System.Windows.Forms.Label
  $lblStatus.SetBounds(14, (186 + $ExtraTop), 500, 20); $lblStatus.UseMnemonic = $false
  $lblStatus.Text = (T "common_ready")
  $lblStatus.Font = New-Object System.Drawing.Font("Segoe UI", 9.5, [System.Drawing.FontStyle]::Bold)
  $lblStatus.ForeColor = $fg

  $logBox = New-Object System.Windows.Forms.TextBox
  $logBox.SetBounds(14, (210 + $ExtraTop), 500, 132)
  $logBox.Multiline = $true; $logBox.ReadOnly = $true
  $logBox.ScrollBars = [System.Windows.Forms.ScrollBars]::Vertical
  $logBox.BackColor = $boxBg
  $logBox.ForeColor = [System.Drawing.Color]::FromArgb(232, 236, 244)
  $logBox.BorderStyle = [System.Windows.Forms.BorderStyle]::FixedSingle
  $logBox.Font = New-Object System.Drawing.Font("Consolas", 9)

  $card.Controls.AddRange(@($lblInfo, $lblNote, $stepsPanel, $barTrack, $lblStatus, $logBox))

  $btnAction = New-Object System.Windows.Forms.Button
  $btnAction.SetBounds(318, (432 + $ExtraTop), 136, 36)
  $btnAction.Text = $ActionText
  $btnAction.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
  $btnAction.FlatAppearance.BorderSize = 0
  $btnAction.BackColor = $ActionColor
  $btnAction.ForeColor = if ($ActionColor.G -gt 150) { [System.Drawing.Color]::FromArgb(14, 14, 15) } else { $fg }
  $btnAction.Font = New-Object System.Drawing.Font("Segoe UI", 9.5, [System.Drawing.FontStyle]::Bold)
  $btnAction.Cursor = [System.Windows.Forms.Cursors]::Hand

  $btnClose = New-Object System.Windows.Forms.Button
  $btnClose.SetBounds(460, (432 + $ExtraTop), 86, 36)
  $btnClose.Text = (T "common_close")
  $btnClose.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
  $btnClose.FlatAppearance.BorderColor = [System.Drawing.Color]::FromArgb(95, 95, 108)
  $btnClose.BackColor = [System.Drawing.Color]::FromArgb(44, 44, 50)
  $btnClose.ForeColor = $fg
  $btnClose.Font = New-Object System.Drawing.Font("Segoe UI", 9.5)
  $btnClose.Cursor = [System.Windows.Forms.Cursors]::Hand
  $btnClose.Add_Click({ $this.FindForm().Close() })

  $form.Controls.AddRange(@($header, $card, $btnAction, $btnClose))

  $pillList = New-Object System.Collections.Generic.List[object]
  $setStepsFn = {
    param([string[]]$Names)
    $stepsPanel.Controls.Clear(); $pillList.Clear()
    $count = [Math]::Max(1, $Names.Count)
    $gap = 4; $pw = [int][Math]::Floor(($stepsPanel.Width - ($gap * ($count - 1))) / $count)
    $totalW = ($pw * $count) + ($gap * ($count - 1))
    $startX = [int][Math]::Floor(($stepsPanel.Width - $totalW) / 2)
    for ($i = 0; $i -lt $Names.Count; $i++) {
      $p = New-Object System.Windows.Forms.Label
      $p.SetBounds(($startX + ($i * ($pw + $gap))), 0, $pw, 24); $p.UseMnemonic = $false
      $p.Tag = $Names[$i]; $p.Text = "○ $($Names[$i])"
      $p.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
      $p.Font = New-Object System.Drawing.Font("Segoe UI", 8.2, [System.Drawing.FontStyle]::Bold)
      $p.BackColor = [System.Drawing.Color]::FromArgb(34, 35, 42)
      $p.ForeColor = [System.Drawing.Color]::FromArgb(148, 154, 168)
      $p.BorderStyle = [System.Windows.Forms.BorderStyle]::FixedSingle
      $stepsPanel.Controls.Add($p); $pillList.Add($p)
    }
  }.GetNewClosure()

  $prog = @{ Active = $false; Err = $false; Display = 0.0; Target = 0.0; Ceil = 0.0 }
  $animTimer = New-Object System.Windows.Forms.Timer
  $animTimer.Interval = 50
  $animTimer.Add_Tick({
    $changed = $false
    if ($prog.Display -lt $prog.Target) {
      $stepD = [Math]::Max(0.7, ($prog.Target - $prog.Display) * 0.28)
      $prog.Display = [Math]::Min($prog.Target, $prog.Display + $stepD)
      $changed = $true
    } elseif ($prog.Active -and (-not $prog.Err) -and ($prog.Display -lt $prog.Ceil)) {
      $creep = [Math]::Max(0.08, ($prog.Ceil - $prog.Display) * 0.03)
      $prog.Display = [Math]::Min($prog.Ceil, $prog.Display + $creep)
      $changed = $true
    }
    if ($changed -or [bool]$barTrack.Tag.Err -ne [bool]$prog.Err) {
      $barTrack.Tag = @{ Pct = [int][Math]::Round($prog.Display); Err = [bool]$prog.Err }
      $barTrack.Invalidate()
    }
  }.GetNewClosure())
  $form.Add_FormClosed({ try { $animTimer.Stop(); $animTimer.Dispose(); $pctFont.Dispose() } catch {} }.GetNewClosure())

  $stepFn = {
    param([int]$Pct, [string]$Status, [string]$Line, [int]$ActiveStep = -1, [switch]$IsError)
    $v = [Math]::Max(0, [Math]::Min(100, $Pct))
    if ($IsError) {
      $prog.Active = $false; $prog.Err = $true
      $prog.Target = $prog.Display; $prog.Ceil = $prog.Display
      $barTrack.Tag = @{ Pct = [int][Math]::Round($prog.Display); Err = $true }
      $barTrack.Invalidate()
    } else {
      $prog.Err = $false
      if ($v -eq 0) { $prog.Display = 0.0; $prog.Target = 0.0 }
      $prog.Target = [Math]::Max($prog.Display, [double]$v)
      $prog.Ceil = if ($v -ge 100) { 100.0 } elseif ($v -lt 15) { 18.0 } elseif ($v -lt 22) { 33.0 } elseif ($v -lt 40) { 44.0 } elseif ($v -lt 60) { 68.0 } elseif ($v -lt 76) { 79.0 } elseif ($v -lt 88) { 90.0 } else { 98.0 }
      $prog.Active = ($v -lt 100)
      if (-not $animTimer.Enabled) { $animTimer.Start() }
    }
    if ($Status) { $lblStatus.Text = $Status }
    if ($Line) { $logBox.AppendText("$Line`r`n") }
    if ($ActiveStep -ge 0 -and $pillList.Count -gt 0) {
      for ($i = 0; $i -lt $pillList.Count; $i++) {
        $pl = $pillList[$i]; $nm = [string]$pl.Tag
        if ($i -lt $ActiveStep -or ($v -ge 100 -and -not $IsError)) {
          $pl.Text = "✓ $nm"; $pl.BackColor = [System.Drawing.Color]::FromArgb(18, 52, 36); $pl.ForeColor = [System.Drawing.Color]::FromArgb(74, 222, 128)
        } elseif ($i -eq $ActiveStep) {
          if ($IsError) { $pl.Text = "✕ $nm"; $pl.BackColor = [System.Drawing.Color]::FromArgb(62, 24, 28); $pl.ForeColor = [System.Drawing.Color]::FromArgb(248, 113, 113) }
          else { $pl.Text = "◉ $nm"; $pl.BackColor = [System.Drawing.Color]::FromArgb(20, 48, 72); $pl.ForeColor = [System.Drawing.Color]::FromArgb(56, 189, 248) }
        } else {
          $pl.Text = "○ $nm"; $pl.BackColor = [System.Drawing.Color]::FromArgb(34, 35, 42); $pl.ForeColor = [System.Drawing.Color]::FromArgb(148, 154, 168)
        }
      }
    }
    if ($v -ge 100 -and -not $IsError) {
      $swEnd = [System.Diagnostics.Stopwatch]::StartNew()
      while ($prog.Display -lt 99.6 -and $swEnd.ElapsedMilliseconds -lt 700) {
        [System.Windows.Forms.Application]::DoEvents()
        Start-Sleep -Milliseconds 25
      }
      $prog.Display = 100.0
      $barTrack.Tag = @{ Pct = 100; Err = $false }
      $barTrack.Invalidate()
      $animTimer.Stop()
    }
    [System.Windows.Forms.Application]::DoEvents()
  }.GetNewClosure()

  return @{
    Form = $form; TitleLabel = $lblTitle; SubLabel = $lblSub
    Info = $lblInfo; Note = $lblNote; Bar = $barTrack; PctLabel = $lblPct; Status = $lblStatus; Log = $logBox
    ActionBtn = $btnAction; CloseBtn = $btnClose; Step = $stepFn; SetSteps = $setStepsFn; Card = $card
  }
}

function Refresh-ProcessPath {
  $m = [Environment]::GetEnvironmentVariable("Path", "Machine")
  $u = [Environment]::GetEnvironmentVariable("Path", "User")
  $extra = @(
    (Join-Path $env:LOCALAPPDATA "agy\bin"),
    (Join-Path $env:ProgramFiles "nodejs"),
    (Join-Path $env:LOCALAPPDATA "nodejs"),
    (Join-Path $env:LOCALAPPDATA "cloudflared")
  )
  $parts = @()
  $seen = New-Object System.Collections.Generic.HashSet[string]([System.StringComparer]::OrdinalIgnoreCase)
  foreach ($raw in (@($m, $u) -join ";").Split(";") + $extra) {
    $d = ([string]$raw).Trim().TrimEnd('\')
    if (-not $d) { continue }
    if ($seen.Add($d)) { $parts += $d }
  }
  $env:Path = $parts -join ";"
}

function Add-UserPathDir([string]$Dir) {
  if (-not $Dir) { return }
  $norm = $Dir.Trim().TrimEnd('\')
  if (-not $norm) { return }
  $current = [string][Environment]::GetEnvironmentVariable("Path", "User")
  $parts = @()
  $found = $false
  if ($current) {
    foreach ($raw in $current.Split(";")) {
      $p = ([string]$raw).Trim()
      if (-not $p) { continue }
      if ($p.TrimEnd('\') -ieq $norm) { $found = $true }
      $parts += $p
    }
  }
  if (-not $found) {
    $parts += $norm
    [Environment]::SetEnvironmentVariable("Path", ($parts -join ";"), "User")
  }
}

function Format-Bytes([double]$Bytes) {
  if ($Bytes -lt 0) { $Bytes = 0 }
  if ($Bytes -ge 1MB) {
    return ("{0:0.0} MB" -f ($Bytes / 1MB))
  }
  return ("{0:0.0} KB" -f ($Bytes / 1KB))
}

function Format-Speed([double]$Bps) {
  if ($Bps -lt 0) { $Bps = 0 }
  if ($Bps -ge 1MB) {
    return ("{0:0.00} MB/s" -f ($Bps / 1MB))
  } elseif ($Bps -ge 1KB) {
    return ("{0:0} KB/s" -f ($Bps / 1KB))
  }
  return ("{0:0} B/s" -f $Bps)
}

function Set-LogProgressLine($ui, [ref]$LineStartRef, [string]$Text) {
  if (-not $ui -or -not $ui.Log) { return }
  $log = $ui.Log
  if ($LineStartRef.Value -lt 0) {
    $LineStartRef.Value = $log.TextLength
    $log.AppendText("$Text`r`n")
  } else {
    $wasReadOnly = $log.ReadOnly
    try {
      $log.ReadOnly = $false
      $start = [Math]::Min($LineStartRef.Value, $log.TextLength)
      $log.SelectionStart = $start
      $log.SelectionLength = $log.TextLength - $start
      $log.SelectedText = "$Text`r`n"
    } finally {
      $log.ReadOnly = $wasReadOnly
    }
  }
  $log.SelectionStart = $log.TextLength
  $log.ScrollToCaret()
}

function Invoke-DownloadWithProgress($ui, [string]$Url, [string]$OutFile, [string]$StatusPrefix, [double]$BasePct, [double]$SpanPct) {
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $req = [System.Net.HttpWebRequest]::Create($Url)
  $req.AllowAutoRedirect = $true
  $req.Timeout = 30000
  $req.ReadWriteTimeout = 30000
  $req.UserAgent = "AntigravityCLIControl-Setup/1.0"

  $resp = $null
  $respStream = $null
  $fileStream = $null
  $completed = $false
  $lineStart = -1
  $barFillChar = [string][char]0x2588
  $barEmptyChar = [string][char]0x2591
  $arrowChar = [char]0x2193
  $dotChar = [char]0x00B7

  try {
    $resp = [System.Net.HttpWebResponse]$req.GetResponse()
    $totalLen = [int64]$resp.ContentLength
    $respStream = $resp.GetResponseStream()
    $parentDir = Split-Path -Parent $OutFile
    if ($parentDir -and -not (Test-Path -LiteralPath $parentDir)) {
      New-Item -ItemType Directory -Force -Path $parentDir | Out-Null
    }
    $fileStream = [System.IO.File]::Open($OutFile, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)

    $buffer = New-Object byte[] 65536
    $downloaded = [int64]0
    $swTotal = [System.Diagnostics.Stopwatch]::StartNew()
    $lastUpdateMs = -1000L
    $samples = New-Object System.Collections.Generic.Queue[object]
    $samples.Enqueue([pscustomobject]@{ Ms = 0L; Bytes = 0L })

    while ($true) {
      $read = $respStream.Read($buffer, 0, $buffer.Length)
      if ($read -le 0) { break }
      $fileStream.Write($buffer, 0, $read)
      $downloaded += $read

      $nowMs = $swTotal.ElapsedMilliseconds
      $samples.Enqueue([pscustomobject]@{ Ms = $nowMs; Bytes = $downloaded })
      while ($samples.Count -gt 2 -and ($nowMs - $samples.Peek().Ms) -gt 1000) {
        [void]$samples.Dequeue()
      }

      if (($nowMs - $lastUpdateMs) -ge 200) {
        $lastUpdateMs = $nowMs
        $oldest = $samples.Peek()
        $dtSec = ($nowMs - $oldest.Ms) / 1000.0
        $speed = if ($dtSec -ge 0.05) { ($downloaded - $oldest.Bytes) / $dtSec } elseif ($nowMs -gt 0) { $downloaded / ($nowMs / 1000.0) } else { 0.0 }
        $doneStr = Format-Bytes $downloaded
        $spdStr = Format-Speed $speed

        if ($totalLen -gt 0) {
          $frac = [Math]::Max(0.0, [Math]::Min(1.0, ([double]$downloaded / [double]$totalLen)))
          $pct = $frac * 100.0
          $filled = [int][Math]::Round($frac * 20)
          $bar = ($barFillChar * $filled) + ($barEmptyChar * (20 - $filled))
          $totStr = Format-Bytes $totalLen
          $line = ("  {0} [{1}] {2,5:0.0}% | {3} / {4} | {5}" -f $arrowChar, $bar, $pct, $doneStr, $totStr, $spdStr)
          Set-LogProgressLine $ui ([ref]$lineStart) $line
          if ($ui -and $ui.Status) { $ui.Status.Text = ("{0} ({1:0}% {2} {3})" -f $StatusPrefix, $pct, $dotChar, $spdStr) }
          if ($ui -and $ui.Step) { & $ui.Step ([int]($BasePct + $SpanPct * $frac)) $null "" }
        } else {
          $line = ("  {0} {1} | {2}" -f $arrowChar, $doneStr, $spdStr)
          Set-LogProgressLine $ui ([ref]$lineStart) $line
          if ($ui -and $ui.Status) { $ui.Status.Text = ("{0} ({1} {2} {3})" -f $StatusPrefix, $doneStr, $dotChar, $spdStr) }
        }
      }

      [System.Windows.Forms.Application]::DoEvents()
    }

    $fileStream.Flush()
    $elapsedSec = [Math]::Max(0.001, $swTotal.ElapsedMilliseconds / 1000.0)
    $avgSpeed = $downloaded / $elapsedSec
    $doneStr = Format-Bytes $downloaded
    $spdStr = Format-Speed $avgSpeed

    if ($totalLen -gt 0) {
      $bar = $barFillChar * 20
      $totStr = Format-Bytes ([Math]::Max($totalLen, $downloaded))
      $line = ("  {0} [{1}] {2,5:0.0}% | {3} / {4} | {5}" -f $arrowChar, $bar, 100.0, $doneStr, $totStr, $spdStr)
      Set-LogProgressLine $ui ([ref]$lineStart) $line
      if ($ui -and $ui.Status) { $ui.Status.Text = ("{0} (100% {1} {2})" -f $StatusPrefix, $dotChar, $spdStr) }
      if ($ui -and $ui.Step) { & $ui.Step ([int]($BasePct + $SpanPct)) $null "" }
    } else {
      $line = ("  {0} {1} | {2}" -f $arrowChar, $doneStr, $spdStr)
      Set-LogProgressLine $ui ([ref]$lineStart) $line
      if ($ui -and $ui.Status) { $ui.Status.Text = ("{0} ({1} {2} {3})" -f $StatusPrefix, $doneStr, $dotChar, $spdStr) }
      if ($ui -and $ui.Step) { & $ui.Step ([int]($BasePct + $SpanPct)) $null "" }
    }

    [System.Windows.Forms.Application]::DoEvents()
    $completed = $true
  } finally {
    if ($fileStream) { try { $fileStream.Dispose() } catch {} }
    if ($respStream) { try { $respStream.Dispose() } catch {} }
    if ($resp) { try { $resp.Close(); $resp.Dispose() } catch {} }
    if (-not $completed -and $OutFile -and (Test-Path -LiteralPath $OutFile)) {
      try { Remove-Item -LiteralPath $OutFile -Force -ErrorAction SilentlyContinue } catch {}
    }
  }
}

function Invoke-WingetWithLog($ui, [string]$WingetArgs) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = "winget"
  $psi.Arguments = $WingetArgs
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
  $psi.StandardErrorEncoding = [System.Text.Encoding]::UTF8

  $p = [System.Diagnostics.Process]::Start($psi)
  if (-not $p) { return 1 }

  $ansiRe = '\x1b\[[0-9;?]*[A-Za-z]'
  $progLineStart = -1
  $outBuf = New-Object byte[] 4096
  $errBuf = New-Object byte[] 4096
  $outAcc = ""
  $errAcc = ""
  $enc = [System.Text.Encoding]::UTF8

  $emitLine = {
    param([string]$rawLine)
    $clean = ([regex]::Replace($rawLine, $ansiRe, "")).Trim()
    if (-not $clean) { return }
    if ($clean -match '^[\\|/\-]+$') { return }
    if ($clean -match '(%|\b\d+(\.\d+)?\s*(MB|KB|GB)\b)') {
      Set-LogProgressLine $ui ([ref]$progLineStart) ("  " + $clean)
    } elseif ($ui -and $ui.Log) {
      $progLineStart = -1
      $ui.Log.AppendText("  $clean`r`n")
      $ui.Log.SelectionStart = $ui.Log.TextLength
      $ui.Log.ScrollToCaret()
    }
  }

  try {
    $outTask = $p.StandardOutput.BaseStream.ReadAsync($outBuf, 0, $outBuf.Length)
    $errTask = $p.StandardError.BaseStream.ReadAsync($errBuf, 0, $errBuf.Length)
    $outDone = $false
    $errDone = $false

    while ((-not $p.HasExited) -or (-not $outDone) -or (-not $errDone)) {
      if (-not $outDone -and $outTask.IsCompleted) {
        $n = 0
        try { $n = $outTask.GetAwaiter().GetResult() } catch { $n = 0 }
        if ($n -le 0) {
          $outDone = $true
          if ($outAcc) { & $emitLine $outAcc; $outAcc = "" }
        } else {
          $outAcc += $enc.GetString($outBuf, 0, $n)
          $parts = $outAcc -split "[\r\n]+"
          $endsWithBreak = ($outAcc -match "[\r\n]$")
          $limit = if ($endsWithBreak) { $parts.Count } else { $parts.Count - 1 }
          for ($i = 0; $i -lt $limit; $i++) { & $emitLine $parts[$i] }
          $outAcc = if ($endsWithBreak) { "" } else { $parts[$parts.Count - 1] }
          $outTask = $p.StandardOutput.BaseStream.ReadAsync($outBuf, 0, $outBuf.Length)
        }
      }

      if (-not $errDone -and $errTask.IsCompleted) {
        $n = 0
        try { $n = $errTask.GetAwaiter().GetResult() } catch { $n = 0 }
        if ($n -le 0) {
          $errDone = $true
          if ($errAcc) { & $emitLine $errAcc; $errAcc = "" }
        } else {
          $errAcc += $enc.GetString($errBuf, 0, $n)
          $parts = $errAcc -split "[\r\n]+"
          $endsWithBreak = ($errAcc -match "[\r\n]$")
          $limit = if ($endsWithBreak) { $parts.Count } else { $parts.Count - 1 }
          for ($i = 0; $i -lt $limit; $i++) { & $emitLine $parts[$i] }
          $errAcc = if ($endsWithBreak) { "" } else { $parts[$parts.Count - 1] }
          $errTask = $p.StandardError.BaseStream.ReadAsync($errBuf, 0, $errBuf.Length)
        }
      }

      [System.Windows.Forms.Application]::DoEvents()
      Start-Sleep -Milliseconds 35
    }
    return $p.ExitCode
  } finally {
    $p.Dispose()
  }
}

function Get-MissingPrereqs {
  $specs = @(
    @{ Key = "node"; Name = "Node.js (LTS)"; WingetId = "OpenJS.NodeJS.LTS"; Desc = (T "common_dep_node_desc"); Exe = (Join-Path $env:ProgramFiles "nodejs\node.exe"); Url = "https://nodejs.org" },
    @{ Key = "agy"; Name = "Antigravity CLI (agy)"; WingetId = "Google.AntigravityCLI"; Desc = (T "common_dep_agy_desc"); Exe = (Join-Path $env:LOCALAPPDATA "agy\bin\agy.exe"); Url = "https://antigravity.google/cli" },
    @{ Key = "cloudflared"; Name = "Cloudflare Tunnel (cloudflared)"; WingetId = "Cloudflare.cloudflared"; Desc = (T "common_dep_cf_desc"); Exe = (Join-Path ${env:ProgramFiles(x86)} "cloudflared\cloudflared.exe"); Url = "https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/" }
  )
  $missing = @()
  foreach ($s in $specs) {
    $found = [bool](Get-Command $s.Key -ErrorAction SilentlyContinue) -or ($s.Exe -and (Test-Path -LiteralPath $s.Exe))
    if ($s.Key -eq "node" -and -not $found) {
      $found = Test-Path -LiteralPath (Join-Path $env:LOCALAPPDATA "nodejs\node.exe")
    }
    if ($s.Key -eq "cloudflared" -and -not $found) {
      $found = (Test-Path -LiteralPath (Join-Path $env:ProgramFiles "cloudflared\cloudflared.exe")) -or
               (Test-Path -LiteralPath (Join-Path $env:LOCALAPPDATA "cloudflared\cloudflared.exe"))
    }
    if (-not $found) { $missing += $s }
  }
  return $missing
}

function New-PrereqDialog([array]$Missing, [string]$IconPath) {
  $dlg = New-Object System.Windows.Forms.Form
  $dlg.Text = (T "common_missing_title")
  $dlg.Size = New-Object System.Drawing.Size(500, 310)
  $dlg.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::FixedDialog
  $dlg.MaximizeBox = $false; $dlg.MinimizeBox = $false
  $dlg.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterParent
  $dlg.BackColor = [System.Drawing.Color]::FromArgb(19, 19, 19)
  $dlg.ForeColor = [System.Drawing.Color]::White
  $dlg.Font = New-Object System.Drawing.Font("Segoe UI", 9.5)
  if ($IconPath -and (Test-Path -LiteralPath $IconPath)) { $dlg.Icon = New-Object System.Drawing.Icon($IconPath) }
  $dlg.Add_HandleCreated({ try { [DwmDarkFrame]::Apply($this.Handle) } catch {} })

  $lbl = New-Object System.Windows.Forms.Label
  $lbl.SetBounds(18, 14, 448, 40)
  $lbl.Text = (T "common_missing_body")
  $lbl.ForeColor = [System.Drawing.Color]::FromArgb(242, 244, 247)

  $box = New-Object System.Windows.Forms.TextBox
  $box.SetBounds(18, 60, 448, 148)
  $box.Multiline = $true; $box.ReadOnly = $true
  $box.BackColor = [System.Drawing.Color]::FromArgb(26, 26, 30)
  $box.ForeColor = [System.Drawing.Color]::White
  $box.BorderStyle = [System.Windows.Forms.BorderStyle]::FixedSingle
  $box.Text = (($Missing | ForEach-Object { "• $($_.Name)`r`n  $($_.Desc)" }) -join "`r`n`r`n")

  $btnOk = New-Object System.Windows.Forms.Button
  $btnOk.SetBounds(198, 222, 176, 34)
  $btnOk.Text = (T "common_agree_install")
  $btnOk.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
  $btnOk.FlatAppearance.BorderSize = 0
  $btnOk.BackColor = [System.Drawing.Color]::FromArgb(0, 185, 92)
  $btnOk.ForeColor = [System.Drawing.Color]::FromArgb(14, 14, 15)
  $btnOk.Font = New-Object System.Drawing.Font("Segoe UI", 9.5, [System.Drawing.FontStyle]::Bold)
  $btnOk.DialogResult = [System.Windows.Forms.DialogResult]::OK

  $btnCancel = New-Object System.Windows.Forms.Button
  $btnCancel.SetBounds(382, 222, 84, 34)
  $btnCancel.Text = (T "common_cancel")
  $btnCancel.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
  $btnCancel.FlatAppearance.BorderColor = [System.Drawing.Color]::FromArgb(95, 95, 108)
  $btnCancel.BackColor = [System.Drawing.Color]::FromArgb(44, 44, 50)
  $btnCancel.ForeColor = [System.Drawing.Color]::White
  $btnCancel.DialogResult = [System.Windows.Forms.DialogResult]::Cancel

  $dlg.Controls.AddRange(@($lbl, $box, $btnOk, $btnCancel))
  $dlg.AcceptButton = $btnOk; $dlg.CancelButton = $btnCancel
  return $dlg
}

function Install-Prereqs($ui, [array]$Missing) {
  if (-not $Missing -or $Missing.Count -eq 0) { return }
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $hasWinget = [bool](Get-Command winget -ErrorAction SilentlyContinue)
  $archRaw = [string]$env:PROCESSOR_ARCHITEW6432
  if (-not $archRaw) { $archRaw = [string]$env:PROCESSOR_ARCHITECTURE }
  $isArm64 = ($archRaw -match 'ARM64')
  $arch = if ($isArm64) { "ARM64" } else { "AMD64" }

  $tmpDir = Join-Path $env:TEMP ("agy-prereq-" + [guid]::NewGuid().ToString("N").Substring(0, 8))
  New-Item -ItemType Directory -Force -Path $tmpDir | Out-Null

  try {
    $total = [Math]::Max(1, $Missing.Count)
    $spanPct = 13.0 / $total
    $idx = 0

    foreach ($item in $Missing) {
      $idx++
      $basePct = ($idx - 1) * $spanPct
      $statusPrefix = T "common_installing_status" -Vars @{ idx = $idx; total = $Missing.Count; name = $item.Name }
      & $ui.Step ([int]$basePct) $statusPrefix (T "common_installing_log" -Vars @{ name = $item.Name })

      $installedDirect = $false
      $directErr = $null

      try {
        if ($item.Key -eq "agy") {
          $platform = if ($isArm64) { "windows_arm64" } else { "windows_amd64" }
          $manifestUrl = "https://antigravity-cli-auto-updater-974169037036.us-central1.run.app/manifests/$platform.json"
          $manifest = Invoke-RestMethod -Uri $manifestUrl -TimeoutSec 20 -ErrorAction Stop
          $dlUrl = [string]$manifest.url
          $expectedSha512 = ([string]$manifest.sha512).Trim().ToLowerInvariant()
          if (-not $dlUrl) { throw "Invalid agy manifest URL ($platform)" }

          $tmpExe = Join-Path $tmpDir "agy.exe"
          Invoke-DownloadWithProgress $ui $dlUrl $tmpExe $statusPrefix $basePct $spanPct

          if ($expectedSha512) {
            $actualSha512 = (Get-FileHash -LiteralPath $tmpExe -Algorithm SHA512).Hash.ToLowerInvariant()
            if ($actualSha512 -ne $expectedSha512) {
              throw "SHA-512 mismatch for Antigravity CLI"
            }
          }

          $binDir = Join-Path $env:LOCALAPPDATA "agy\bin"
          New-Item -ItemType Directory -Force -Path $binDir | Out-Null
          $bin = Join-Path $binDir "agy.exe"
          Copy-Item -LiteralPath $tmpExe -Destination $bin -Force
          Unblock-File -LiteralPath $bin -ErrorAction SilentlyContinue
          Add-UserPathDir $binDir
          try { [void](Invoke-ProcessUiWait $bin "install" $binDir) } catch {}
          $installedDirect = $true
        }
        elseif ($item.Key -eq "cloudflared") {
          $dlUrl = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe"
          $tmpExe = Join-Path $tmpDir "cloudflared.exe"
          Invoke-DownloadWithProgress $ui $dlUrl $tmpExe $statusPrefix $basePct $spanPct

          $fi = Get-Item -LiteralPath $tmpExe -ErrorAction Stop
          if ($fi.Length -le 1MB) {
            throw "Downloaded cloudflared binary is too small ($($fi.Length) bytes)"
          }

          $cfDir = Join-Path $env:LOCALAPPDATA "cloudflared"
          New-Item -ItemType Directory -Force -Path $cfDir | Out-Null
          $cfExe = Join-Path $cfDir "cloudflared.exe"
          Copy-Item -LiteralPath $tmpExe -Destination $cfExe -Force
          Unblock-File -LiteralPath $cfExe -ErrorAction SilentlyContinue
          Add-UserPathDir $cfDir
          $installedDirect = $true
        }
        elseif ($item.Key -eq "node") {
          $index = Invoke-RestMethod -Uri "https://nodejs.org/dist/index.json" -TimeoutSec 20 -ErrorAction Stop
          $ltsEntry = $index | Where-Object { $_.lts -and $_.lts -ne $false } | Select-Object -First 1
          if (-not $ltsEntry -or -not $ltsEntry.version) {
            throw "Could not resolve latest Node.js LTS version"
          }
          $ver = [string]$ltsEntry.version
          $zipName = if ($isArm64) { "node-$ver-win-arm64.zip" } else { "node-$ver-win-x64.zip" }
          $distBase = "https://nodejs.org/dist/$ver"
          $dlUrl = "$distBase/$zipName"
          $tmpZip = Join-Path $tmpDir $zipName
          Invoke-DownloadWithProgress $ui $dlUrl $tmpZip $statusPrefix $basePct $spanPct

          $shaText = $null
          try { $shaText = Invoke-RestMethod -Uri "$distBase/SHASUMS256.txt" -TimeoutSec 15 -ErrorAction Stop } catch {}
          if ($shaText) {
            $expectedSha256 = $null
            foreach ($line in ($shaText -split "`r?`n")) {
              if ($line -match '^([0-9a-fA-F]{64})\s+\*?(.+)$') {
                if ($Matches[2].Trim() -ieq $zipName) {
                  $expectedSha256 = $Matches[1].ToLowerInvariant()
                  break
                }
              }
            }
            if ($expectedSha256) {
              $actualSha256 = (Get-FileHash -LiteralPath $tmpZip -Algorithm SHA256).Hash.ToLowerInvariant()
              if ($actualSha256 -ne $expectedSha256) {
                throw "SHA-256 mismatch for $zipName"
              }
            }
          }

          Add-Type -AssemblyName System.IO.Compression.FileSystem
          $extractRoot = Join-Path $tmpDir "node-extract"
          if (Test-Path -LiteralPath $extractRoot) { Remove-Item -LiteralPath $extractRoot -Recurse -Force -ErrorAction SilentlyContinue }
          [System.IO.Compression.ZipFile]::ExtractToDirectory($tmpZip, $extractRoot)
          $subDir = Get-ChildItem -LiteralPath $extractRoot -Directory | Select-Object -First 1
          if (-not $subDir) { throw "Extracted Node.js archive is empty" }

          $nodeDest = Join-Path $env:LOCALAPPDATA "nodejs"
          if (Test-Path -LiteralPath $nodeDest) {
            Remove-Item -LiteralPath $nodeDest -Recurse -Force -ErrorAction SilentlyContinue
          }
          try {
            Move-Item -LiteralPath $subDir.FullName -Destination $nodeDest -Force -ErrorAction Stop
          } catch {
            Copy-Item -LiteralPath $subDir.FullName -Destination $nodeDest -Recurse -Force
          }
          if (-not (Test-Path -LiteralPath (Join-Path $nodeDest "node.exe")) -or -not (Test-Path -LiteralPath (Join-Path $nodeDest "npm.cmd"))) {
            throw "Extracted Node.js missing node.exe or npm.cmd"
          }
          Add-UserPathDir $nodeDest
          $installedDirect = $true
        }
      } catch {
        $directErr = $_.Exception.Message
        if ($ui -and $ui.Log -and $directErr) {
          $ui.Log.AppendText("  ! Direct download fallback ($arch): $directErr`r`n")
          $ui.Log.SelectionStart = $ui.Log.TextLength
          $ui.Log.ScrollToCaret()
        }
      }

      if (-not $installedDirect) {
        if ($hasWinget) {
          $wArgs = "install -e --id $($item.WingetId) --accept-source-agreements --accept-package-agreements --silent"
          $wCode = Invoke-WingetWithLog $ui $wArgs
          if ($wCode -ne 0) {
            if ($item.Key -eq "agy") {
              Invoke-RestMethod "https://antigravity.google/cli/install.ps1" | Invoke-Expression
            } else {
              throw (T "common_install_manual_err" -Vars @{ name = $item.Name; url = $item.Url })
            }
          }
        } elseif ($item.Key -eq "agy") {
          Invoke-RestMethod "https://antigravity.google/cli/install.ps1" | Invoke-Expression
        } else {
          throw (T "common_no_winget_err" -Vars @{ name = $item.Name; url = $item.Url })
        }
      }

      Refresh-ProcessPath
      $verified = [bool](Get-Command $item.Key -ErrorAction SilentlyContinue)
      if (-not $verified) {
        if ($item.Key -eq "node") {
          $verified = (Test-Path -LiteralPath (Join-Path $env:ProgramFiles "nodejs\node.exe")) -or (Test-Path -LiteralPath (Join-Path $env:LOCALAPPDATA "nodejs\node.exe"))
        } elseif ($item.Key -eq "agy") {
          $verified = Test-Path -LiteralPath (Join-Path $env:LOCALAPPDATA "agy\bin\agy.exe")
        } elseif ($item.Key -eq "cloudflared") {
          $verified = (Test-Path -LiteralPath (Join-Path ${env:ProgramFiles(x86)} "cloudflared\cloudflared.exe")) -or
                      (Test-Path -LiteralPath (Join-Path $env:ProgramFiles "cloudflared\cloudflared.exe")) -or
                      (Test-Path -LiteralPath (Join-Path $env:LOCALAPPDATA "cloudflared\cloudflared.exe"))
        }
      }
      if (-not $verified) {
        throw (T "common_install_manual_err" -Vars @{ name = $item.Name; url = $item.Url })
      }

      & $ui.Step ([int]($basePct + $spanPct)) $null (T "common_installed_log" -Vars @{ name = $item.Name })
    }
  } finally {
    if ($tmpDir -and (Test-Path -LiteralPath $tmpDir)) {
      try { Remove-Item -LiteralPath $tmpDir -Recurse -Force -ErrorAction SilentlyContinue } catch {}
    }
  }
}

function Get-DefaultBrowserExe {
  if (-not ("ShlwapiAssoc" -as [type])) {
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class ShlwapiAssoc {
  [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)]
  public static extern uint AssocQueryStringW(uint flags, uint str, string pszAssoc, string pszExtra, StringBuilder pszOut, ref uint pcchOut);
  public static string GetExecutable(string assoc) {
    uint pcch = 0;
    AssocQueryStringW(0, 2, assoc, null, null, ref pcch);
    if (pcch == 0) return null;
    var sb = new StringBuilder((int)pcch + 4);
    uint hr = AssocQueryStringW(0, 2, assoc, null, sb, ref pcch);
    return hr == 0 ? sb.ToString() : null;
  }
}
"@ -ErrorAction SilentlyContinue
  }
  $isUsable = {
    param([string]$Path)
    $Path -and ($Path -notmatch '\\OpenWith\.exe$') -and (Test-Path -LiteralPath $Path)
  }
  try {
    if ("ShlwapiAssoc" -as [type]) {
      $exe = [ShlwapiAssoc]::GetExecutable("https")
      if (& $isUsable $exe) { return $exe }
    }
  } catch {}
  try {
    $progId = [string](Get-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice" -Name "ProgId" -ErrorAction SilentlyContinue).ProgId
    if ($progId) {
      foreach ($hive in @("HKCU:\Software\Classes", "HKLM:\Software\Classes")) {
        $cmd = [string](Get-ItemProperty -Path "$hive\$progId\shell\open\command" -ErrorAction SilentlyContinue).'(default)'
        if (-not $cmd) { continue }
        $cand = if ($cmd -match '^\s*"([^"]+\.exe)"') { $Matches[1] } elseif ($cmd -match '^\s*(\S+\.exe)\b') { $Matches[1] } else { "" }
        if ($cand) {
          $cand = [Environment]::ExpandEnvironmentVariables($cand)
          if (& $isUsable $cand) { return $cand }
        }
      }
    }
  } catch {}
  # Windows 11 UCPD may block https\UserChoice and make AssocQueryStringW("https") return OpenWith.exe
  try {
    if ("ShlwapiAssoc" -as [type]) {
      foreach ($ext in @(".html", ".htm")) {
        $exe = [ShlwapiAssoc]::GetExecutable($ext)
        if (& $isUsable $exe) { return $exe }
      }
    }
  } catch {}
  return $null
}

function Open-BrowserExtensionSetup([string]$ExtDir = "", [switch]$NoLaunch) {
  $exe = Get-DefaultBrowserExe
  if (-not $exe) {
    return @{ Opened = $false; Browser = ""; Url = $null; Shortcut = $null; IsOpera = $false; Exe = $null }
  }
  $leaf = [IO.Path]::GetFileName($exe).ToLowerInvariant()
  $browser = $leaf; $url = $null; $shortcut = $null; $isOpera = $false
  if ($exe -match '\\Opera([^\\]*)\\' -or ($leaf -eq "opera.exe" -and $exe -match 'Opera')) {
    $browser = if ($exe -match 'Opera GX') { "Opera GX" } else { "Opera" }
    $url = "opera://extensions"; $shortcut = "Ctrl + Shift + E"; $isOpera = $true
  } elseif ($leaf -eq "chrome.exe") {
    $browser = "Google Chrome"; $url = "chrome://extensions"
  } elseif ($leaf -eq "msedge.exe") {
    $browser = "Microsoft Edge"; $url = "edge://extensions"
  } elseif ($leaf -eq "brave.exe") {
    $browser = "Brave"; $url = "brave://extensions"
  } elseif ($leaf -eq "browser.exe" -and $exe -match 'CocCoc') {
    $browser = "Cốc Cốc"; $url = "coccoc://extensions"
  }
  $opened = $false
  if (-not $NoLaunch) {
    try { Start-Process -FilePath $exe | Out-Null; $opened = $true } catch {}
  }
  return @{ Opened = $opened; Browser = $browser; Url = $url; Shortcut = $shortcut; IsOpera = $isOpera; Exe = $exe }
}
