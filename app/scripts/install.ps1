param([switch]$Uninstall)
$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "common.ps1")

$srcApp = Split-Path -Parent $PSScriptRoot
$srcRoot = Split-Path -Parent $srcApp
$srcExt = Join-Path $srcRoot "extension"
$srcExe = Join-Path $srcRoot "Antigravity CLI Control Cyberpunk.exe"

$mtx = New-Object System.Threading.Mutex($false, "Local\AntigravityCLIControlInstaller")
if (-not $mtx.WaitOne(0, $false)) {
  Add-Type -AssemblyName System.Windows.Forms
  [void][System.Windows.Forms.MessageBox]::Show((T "install_already_open" -Vars @{ app = "Antigravity CLI Control Cyberpunk" }), "Antigravity CLI Control Cyberpunk", "OK", "Information")
  exit 0
}
trap { try { $mtx.ReleaseMutex() | Out-Null; $mtx.Dispose() } catch {} }

$ui = New-DarkDialog `
  -Title (T "install_title" -Vars @{ app = "Antigravity CLI Control Cyberpunk" }) `
  -Subtitle (T "install_subtitle_cyb") `
  -IconPath (Join-Path $srcApp "public\app-icon.ico") `
  -LogoPath (Join-Path $srcApp "public\logo.png") `
  -ActionText (T "install_action_cyb") `
  -ActionColor ([System.Drawing.Color]::FromArgb(0, 185, 92)) `
  -ExtraTop 56

$ui.Card.Top += 38
$ui.ActionBtn.Top += 38
$ui.CloseBtn.Top += 38
$ui.Form.Height += 38

$tabBar = New-Object System.Windows.Forms.Panel
$tabBar.SetBounds(18, 66, 528, 34)
$tabBar.BackColor = [System.Drawing.Color]::FromArgb(19, 19, 19)

$tabInstall = New-Object System.Windows.Forms.Button
$tabInstall.SetBounds(0, 0, 262, 34)
$tabInstall.Text = (T "install_action_cyb")
$tabInstall.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$tabInstall.FlatAppearance.BorderSize = 0
$tabInstall.Cursor = [System.Windows.Forms.Cursors]::Hand

$tabUninstall = New-Object System.Windows.Forms.Button
$tabUninstall.SetBounds(266, 0, 262, 34)
$tabUninstall.Text = (T "uninstall_action")
$tabUninstall.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$tabUninstall.FlatAppearance.BorderSize = 0
$tabUninstall.Cursor = [System.Windows.Forms.Cursors]::Hand

$tabBar.Controls.AddRange(@($tabInstall, $tabUninstall))
$ui.Form.Controls.Add($tabBar)

$picker = Add-PathPicker $ui (Resolve-InstallRoot) (T "install_pick_title" -Vars @{ app = "Antigravity CLI Control Cyberpunk" })

$chkLaunch = New-DarkCheckBox (T "install_chk_launch" -Vars @{ app = "Antigravity CLI Control Cyberpunk" }) $true ([System.Drawing.Color]::FromArgb(0, 185, 92))
$chkLaunch.SetBounds(14, 98, 500, 26)
$ui.Card.Controls.Add($chkLaunch)

$chkExt = New-DarkCheckBox (T "install_chk_ext" -Vars @{ ext = "Auto Click Confirm Cyberpunk" }) $true ([System.Drawing.Color]::FromArgb(34, 211, 238))
$chkExt.SetBounds(14, 126, 500, 26)
$ui.Card.Controls.Add($chkExt)

$defStartup = $true
try {
  $regKey = Get-ItemProperty -Path "HKCU:\Software\AntigravityCLIControl" -Name "AutoStart" -ErrorAction SilentlyContinue
  if ($null -ne $regKey -and ($regKey.AutoStart -eq 0 -or $regKey.AutoStart -eq $false)) { $defStartup = $false }
} catch {}
$chkStartup = New-DarkCheckBox (T "install_chk_startup") $defStartup ([System.Drawing.Color]::FromArgb(168, 85, 247))
$chkStartup.SetBounds(14, 154, 500, 26)
$ui.Card.Controls.Add($chkStartup)

$chkData = New-DarkCheckBox (T "uninstall_chk_data") $false ([System.Drawing.Color]::FromArgb(239, 68, 68))
$chkData.SetBounds(14, 66, 500, 26)
$ui.Card.Controls.Add($chkData)

$script:mode = "install"
$script:pendingLaunch = $null
$script:pendingExt = $null
$script:pendingApp = $null
$script:curStep = 0

function Set-Mode([string]$Mode) {
  $script:mode = $Mode
  $ui.ActionBtn.Tag = $null
  $ui.Log.Clear()
  & $ui.Step 0 (T "common_ready") "" -1
  $ui.Status.ForeColor = [System.Drawing.Color]::White
  $tabBgIdle = [System.Drawing.Color]::FromArgb(32, 32, 38)
  $tabFgIdle = [System.Drawing.Color]::FromArgb(196, 200, 210)
  $fontIdle = New-Object System.Drawing.Font("Segoe UI", 9.5)
  $fontActive = New-Object System.Drawing.Font("Segoe UI", 9.5, [System.Drawing.FontStyle]::Bold)

  if ($Mode -eq "uninstall") {
    $tabUninstall.BackColor = [System.Drawing.Color]::FromArgb(220, 38, 38)
    $tabUninstall.ForeColor = [System.Drawing.Color]::White
    $tabUninstall.Font = $fontActive
    $tabInstall.BackColor = $tabBgIdle
    $tabInstall.ForeColor = $tabFgIdle
    $tabInstall.Font = $fontIdle

    $ui.Form.Text = $ui.TitleLabel.Text = (T "uninstall_title" -Vars @{ app = "Antigravity CLI Control Cyberpunk" })
    $ui.SubLabel.Text = (T "uninstall_subtitle")
    $ui.Info.Text = (T "uninstall_dir_label")
    $ui.Note.SetBounds(14, 98, 500, 52)
    $ui.Note.Text = (T "uninstall_note")

    $chkLaunch.Visible = $false
    $chkExt.Visible = $false
    $chkStartup.Visible = $false
    $chkData.Visible = $true

    & $ui.SetSteps @((T "uninstall_step_1"), (T "uninstall_step_2"), (T "uninstall_step_3"), (T "uninstall_step_4"))
    $ui.ActionBtn.SetBounds((454 - 148), $ui.ActionBtn.Top, 148, $ui.ActionBtn.Height)
    $ui.ActionBtn.Text = (T "uninstall_action")
    $ui.ActionBtn.BackColor = [System.Drawing.Color]::FromArgb(220, 38, 38)
    $ui.ActionBtn.ForeColor = [System.Drawing.Color]::White
  } else {
    $tabInstall.BackColor = [System.Drawing.Color]::FromArgb(0, 185, 92)
    $tabInstall.ForeColor = [System.Drawing.Color]::FromArgb(14, 14, 15)
    $tabInstall.Font = $fontActive
    $tabUninstall.BackColor = $tabBgIdle
    $tabUninstall.ForeColor = $tabFgIdle
    $tabUninstall.Font = $fontIdle

    $ui.Form.Text = $ui.TitleLabel.Text = (T "install_title" -Vars @{ app = "Antigravity CLI Control Cyberpunk" })
    $ui.SubLabel.Text = (T "install_subtitle_cyb")
    $ui.Info.Text = (T "install_choose_dir")
    $ui.Note.SetBounds(14, 62, 500, 34)
    $ui.Note.Text = (T "install_note_cyb")

    $chkLaunch.Visible = $true
    $chkExt.Visible = $true
    $chkStartup.Visible = $true
    $chkData.Visible = $false

    & $ui.SetSteps @((T "install_step_1"), (T "install_step_2"), (T "install_step_3"), (T "install_step_4"), (T "install_step_5"))
    $ui.ActionBtn.SetBounds((454 - 148), $ui.ActionBtn.Top, 148, $ui.ActionBtn.Height)
    $ui.ActionBtn.Text = (T "install_action_cyb")
    $ui.ActionBtn.BackColor = [System.Drawing.Color]::FromArgb(0, 185, 92)
    $ui.ActionBtn.ForeColor = [System.Drawing.Color]::FromArgb(14, 14, 15)
  }
}

$tabInstall.Add_Click({ Set-Mode "install" })
$tabUninstall.Add_Click({ Set-Mode "uninstall" })

Set-Mode $(if ($Uninstall) { "uninstall" } else { "install" })

$ui.ActionBtn.Add_Click({
  if ($script:mode -eq "uninstall") {
    if ($ui.ActionBtn.Tag -eq "done") { $ui.Form.Close(); return }
    $installRoot = $picker.TextBox.Text.Trim()
    if (-not $installRoot) {
      $ui.Status.ForeColor = [System.Drawing.Color]::FromArgb(239, 68, 68)
      $ui.Status.Text = (T "uninstall_invalid_dir")
      return
    }
    $destApp = Join-Path $installRoot "app"
    $destExt = Join-Path $installRoot "extension"
    $ui.ActionBtn.Enabled = $false
    $ui.CloseBtn.Enabled = $false
    $tabInstall.Enabled = $false
    $tabUninstall.Enabled = $false
    $chkData.Enabled = $false
    $picker.TextBox.Enabled = $false
    $picker.BrowseBtn.Enabled = $false
    $script:curStep = 0
    try {
      & $ui.Step 25 (T "uninstall_p1_status") (T "uninstall_p1_log") 0
      Stop-CliControlProcesses $installRoot

      $script:curStep = 1
      & $ui.Step 45 (T "uninstall_p2_status") (T "uninstall_p2_log") 1
      Stop-CliControlProcesses $installRoot -StopCliDaemon

      $script:curStep = 2
      & $ui.Step 70 (T "uninstall_p3_status") (T "uninstall_p3_log") 2
      $startupDir = [Environment]::GetFolderPath("Startup")
      foreach ($lnk in @(
        (Join-Path ([Environment]::GetFolderPath("Desktop")) "Antigravity CLI Control.lnk"),
        (Join-Path ([Environment]::GetFolderPath("Programs")) "Antigravity CLI Control.lnk"),
        (Join-Path ([Environment]::GetFolderPath("Desktop")) "Antigravity CLI Control Cyberpunk.lnk"),
        (Join-Path ([Environment]::GetFolderPath("Programs")) "Antigravity CLI Control Cyberpunk.lnk"),
        (Join-Path $startupDir "Antigravity CLI Control.lnk"),
        (Join-Path $startupDir "Antigravity CLI Control Cyberpunk.lnk")
      )) {
        if (Test-Path -LiteralPath $lnk) { Remove-Item -LiteralPath $lnk -Force -ErrorAction SilentlyContinue }
      }
      Remove-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run" -Name "AntigravityCLIControl" -ErrorAction SilentlyContinue
      Remove-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\StartupFolder" -Name "Antigravity CLI Control Cyberpunk.lnk" -ErrorAction SilentlyContinue
      $destExe = Join-Path $installRoot "Antigravity CLI Control Cyberpunk.exe"
      if (Test-Path -LiteralPath $destExe) {
        try {
          if ([IO.Path]::GetFullPath($destExe).TrimEnd('\') -ine [IO.Path]::GetFullPath($srcExe).TrimEnd('\')) {
            Remove-Item -LiteralPath $destExe -Force -ErrorAction SilentlyContinue
          }
        } catch {}
      }
      $rtLog = Join-Path $destApp "data\realtime.log"
      if (Test-Path -LiteralPath $rtLog) { Remove-Item -LiteralPath $rtLog -Force -ErrorAction SilentlyContinue }
      if (Test-Path -LiteralPath $destApp) {
        & $ui.Step 80 $null (T "uninstall_p3_app_log" -Vars @{ dir = $destApp }) 2
        if ($chkData.Checked) {
          [void](Remove-DirRetry $destApp -AllowEmptyLock)
        } else {
          Get-ChildItem -LiteralPath $destApp -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne "data" } | ForEach-Object {
            [void](Remove-DirRetry $_.FullName -AllowEmptyLock)
          }
        }
        & $ui.Step 82 $null (T "uninstall_p3_app_done") 2
      }
      if (Test-Path -LiteralPath $destExt) {
        [void](Remove-DirRetry $destExt -AllowEmptyLock)
        & $ui.Step 84 $null (T "uninstall_p3_ext_done") 2
      }

      $script:curStep = 3
      if ($chkData.Checked) {
        & $ui.Step 92 (T "uninstall_p4_status") (T "uninstall_p4_log") 3
        foreach ($item in @("config.json", "tunnel-config.yml", "tunnel-config.yml.bak", "Backup")) {
          $p = Join-Path $installRoot $item
          if (Test-Path -LiteralPath $p) { [void](Remove-DirRetry $p -AllowEmptyLock) }
        }
        if (Test-Path -Path "HKCU:\Software\AntigravityCLIControl") {
          Remove-Item -Path "HKCU:\Software\AntigravityCLIControl" -Recurse -Force -ErrorAction SilentlyContinue
        }
        if ((Test-Path -LiteralPath $installRoot) -and -not (Get-ChildItem -LiteralPath $installRoot -Force)) {
          Remove-Item -LiteralPath $installRoot -Force -ErrorAction SilentlyContinue
        }
        & $ui.Step 100 (T "uninstall_done_all_status") (T "uninstall_done_all_log") 4
      } else {
        & $ui.Step 100 (T "uninstall_done_keep_status") (T "uninstall_done_keep_log" -Vars @{ dir = $destApp }) 4
      }

      $ui.Status.ForeColor = [System.Drawing.Color]::FromArgb(74, 222, 128)
      $ui.ActionBtn.Text = (T "install_btn_finish")
      $ui.ActionBtn.BackColor = [System.Drawing.Color]::FromArgb(0, 185, 92)
      $ui.ActionBtn.ForeColor = [System.Drawing.Color]::FromArgb(14, 14, 15)
      $ui.ActionBtn.Tag = "done"
    } catch {
      $ui.Status.ForeColor = [System.Drawing.Color]::FromArgb(248, 113, 113)
      & $ui.Step $ui.Bar.Tag.Pct (T "uninstall_err_status") (T "install_err_log" -Vars @{ err = $_.Exception.Message }) $script:curStep -IsError
    } finally {
      $ui.ActionBtn.Enabled = $true
      $ui.CloseBtn.Enabled = $true
      if ($ui.ActionBtn.Tag -ne "done") {
        $tabInstall.Enabled = $true
        $tabUninstall.Enabled = $true
        $chkData.Enabled = $true
        $picker.TextBox.Enabled = $true
        $picker.BrowseBtn.Enabled = $true
      }
    }
    return
  }

  if ($ui.ActionBtn.Tag -eq "done") {
    $runTarget = $script:pendingLaunch
    $doLaunch = $chkLaunch.Checked -and $runTarget -and (Test-Path -LiteralPath $runTarget)
    $doExt = $chkExt.Checked -and $script:pendingExt -and (Test-Path -LiteralPath $script:pendingExt)
    if ($doExt) {
      $srvUp = $false
      try {
        $pr = Invoke-RestMethod -Uri "http://127.0.0.1:50101/api/ping?detail=1" -TimeoutSec 2
        if ($null -ne $pr -and $pr.ok -eq $true -and $pr.app -eq "antigravity-cli-control" -and $pr.sig -eq "A5G8K2M7X4") { $srvUp = $true }
      } catch {}
      if (-not $srvUp -and $script:pendingApp) {
        $srvJs = Join-Path $script:pendingApp "server.js"
        if (Test-Path -LiteralPath $srvJs) {
          try { Start-Process -FilePath "node" -ArgumentList "`"$srvJs`"" -WorkingDirectory $script:pendingApp -WindowStyle Hidden | Out-Null } catch {}
        }
      }
      $wizPath = if ($script:pendingApp) { Join-Path $script:pendingApp "scripts\ext-wizard.ps1" } else { "" }
      if (-not $wizPath -or -not (Test-Path -LiteralPath $wizPath)) {
        $wizPath = Join-Path $PSScriptRoot "ext-wizard.ps1"
      }
      $ui.Form.Close()
      if (Test-Path -LiteralPath $wizPath) {
        $eArg = $script:pendingExt.TrimEnd('\')
        $aArg = if ($script:pendingApp) { $script:pendingApp.TrimEnd('\') } else { "" }
        $wizArgs = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -STA -File `"$wizPath`" -ExtDir `"$eArg`" -AppDir `"$aArg`""
        if ($runTarget) {
          $vArg = $runTarget.TrimEnd('\')
          $wizArgs += " -VbsPath `"$vArg`""
        }
        if ($doLaunch) { $wizArgs += " -LaunchControl" }
        Start-Process -FilePath "powershell.exe" -ArgumentList $wizArgs | Out-Null
      } elseif ($doLaunch) {
        if ($runTarget -match '\.exe$') {
          Start-Process -FilePath $runTarget -ArgumentList "--launch"
        } else {
          Start-Process "wscript.exe" -ArgumentList "`"$runTarget`""
        }
      }
    } else {
      $ui.Form.Close()
      if ($doLaunch) {
        if ($runTarget -match '\.exe$') {
          Start-Process -FilePath $runTarget -ArgumentList "--launch"
        } else {
          Start-Process "wscript.exe" -ArgumentList "`"$runTarget`""
        }
      }
    }
    return
  }

  $installRoot = $picker.TextBox.Text.Trim()
  if (-not $installRoot) {
    $ui.Status.ForeColor = [System.Drawing.Color]::FromArgb(239, 68, 68)
    $ui.Status.Text = (T "install_invalid_dir")
    return
  }
  $destApp = Join-Path $installRoot "app"
  $ui.ActionBtn.Enabled = $false
  $ui.CloseBtn.Enabled = $false
  $tabInstall.Enabled = $false
  $tabUninstall.Enabled = $false
  $chkLaunch.Enabled = $false
  $chkExt.Enabled = $false
  $chkStartup.Enabled = $false
  $picker.TextBox.Enabled = $false
  $picker.BrowseBtn.Enabled = $false
  $script:curStep = 0
  try {
    $missing = @(Get-MissingPrereqs)
    if ($missing.Count -gt 0) {
      $pDlg = New-PrereqDialog $missing (Join-Path $srcApp "public\app-icon.ico")
      $res = $pDlg.ShowDialog($ui.Form)
      $pDlg.Dispose()
      if ($res -ne [System.Windows.Forms.DialogResult]::OK) {
        $ui.Status.Text = (T "install_cancelled_deps")
        return
      }
      Install-Prereqs $ui $missing
    }
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
      throw (T "install_no_node")
    }

    & $ui.Step 15 (T "install_p1_status") (T "install_p1_log" -Vars @{ root = $installRoot }) 0
    New-Item -ItemType Directory -Force -Path $installRoot | Out-Null

    $script:curStep = 1
    & $ui.Step 35 (T "install_p2_status") (T "install_p2_log") 1
    Stop-CliControlProcesses $installRoot

    $script:curStep = 2
    & $ui.Step 55 (T "install_p3_status") (T "install_p3_log") 2
    $destData = Join-Path $destApp "data"
    foreach ($df in @("config.json", "tunnel-config.yml", "tunnel-config.yml.bak")) {
      $oldF = Join-Path $installRoot $df
      $newF = Join-Path $destData $df
      if ((Test-Path -LiteralPath $oldF) -and -not (Test-Path -LiteralPath $newF)) {
        New-Item -ItemType Directory -Force -Path $destData | Out-Null
        Move-Item -LiteralPath $oldF -Destination $newF -Force -ErrorAction SilentlyContinue
      }
    }
    $sameApp = ([IO.Path]::GetFullPath($srcApp).TrimEnd('\') -ieq [IO.Path]::GetFullPath($destApp).TrimEnd('\'))
    if (-not $sameApp) {
      if (Test-Path -LiteralPath $destApp) {
        $oldItems = @(Get-ChildItem -LiteralPath $destApp -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -notin @("node_modules", "data") })
        if ($oldItems.Count -gt 0) {
          $bakDir = Join-Path $installRoot ("Backup\pre-upgrade-" + (Get-Date -Format "yyyyMMdd-HHmmss"))
          New-Item -ItemType Directory -Force -Path $bakDir | Out-Null
          foreach ($it in $oldItems) {
            if (Test-Path -LiteralPath $it.FullName) {
              Copy-Item -LiteralPath $it.FullName -Destination (Join-Path $bakDir $it.Name) -Recurse -Force -ErrorAction SilentlyContinue
              [void](Remove-DirRetry $it.FullName -AllowEmptyLock)
            }
          }
        }
      } else {
        New-Item -ItemType Directory -Force -Path $destApp | Out-Null
      }
      Get-ChildItem -LiteralPath $srcApp -Force | Where-Object { $_.Name -notin @("node_modules", "data") } | ForEach-Object {
        [System.Windows.Forms.Application]::DoEvents()
        Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $destApp $_.Name) -Recurse -Force
      }
    }

    $destExe = Join-Path $installRoot "Antigravity CLI Control Cyberpunk.exe"
    if (Test-Path -LiteralPath $srcExe) {
      if ([IO.Path]::GetFullPath($srcExe).TrimEnd('\') -ine [IO.Path]::GetFullPath($destExe).TrimEnd('\')) {
        Copy-Item -LiteralPath $srcExe -Destination $destExe -Force
      }
    }
    if (-not (Test-Path -LiteralPath $destExe)) {
      try {
        $buildScript = Join-Path $destApp "scripts\build-launcher.ps1"
        if (Test-Path -LiteralPath $buildScript) {
          & $buildScript -OutPath $destExe | Out-Null
        }
      } catch {}
    }
    if (-not $sameApp) {
      $u8NoBom = New-Object System.Text.UTF8Encoding($false)
      [System.IO.File]::WriteAllText((Join-Path $destApp ".installed"), "1", $u8NoBom)
    }

    $destExtRoot = Join-Path $installRoot "extension"
    $destExtInner = Join-Path $destExtRoot "extension"
    if (Test-Path -LiteralPath (Join-Path $srcExt "manifest.json")) {
      $srcFull = [IO.Path]::GetFullPath($srcExt).TrimEnd('\')
      $sameRoot = ($srcFull -ieq [IO.Path]::GetFullPath($destExtRoot).TrimEnd('\'))
      $sameInner = ($srcFull -ieq [IO.Path]::GetFullPath($destExtInner).TrimEnd('\'))
      if (-not $sameRoot -and -not $sameInner) {
        if (Test-Path -LiteralPath $destExtRoot) { [void](Remove-DirRetry $destExtRoot -AllowEmptyLock) }
        New-Item -ItemType Directory -Force -Path $destExtRoot | Out-Null
        Copy-Item -LiteralPath $srcExt -Destination $destExtInner -Recurse -Force
      }
      if (-not (Test-Path -LiteralPath (Join-Path $destExtInner "manifest.json"))) { throw (T "install_missing_manifest") }
      try {
        $i18nOv = Join-Path $destData "i18n-override"
        if (Test-Path -LiteralPath $i18nOv) {
          $ovApp = Join-Path $i18nOv "app-lang.json"
          $ovExt = Join-Path $i18nOv "ext-lang.json"
          $ovMd  = Join-Path $i18nOv "default-slot-1.md"
          $ovMan = Join-Path $i18nOv "manifest-meta.json"
          if (Test-Path -LiteralPath $ovApp) { New-Item -ItemType Directory -Force -Path (Join-Path $destApp "i18n") | Out-Null; Copy-Item -LiteralPath $ovApp -Destination (Join-Path $destApp "i18n\lang.json") -Force }
          if (Test-Path -LiteralPath $ovExt) { New-Item -ItemType Directory -Force -Path (Join-Path $destExtInner "i18n") | Out-Null; Copy-Item -LiteralPath $ovExt -Destination (Join-Path $destExtInner "i18n\lang.json") -Force }
          if (Test-Path -LiteralPath $ovMd)  { Copy-Item -LiteralPath $ovMd -Destination (Join-Path $destExtInner "default-slot-1.md") -Force }
          if (Test-Path -LiteralPath $ovMan) {
            $u8 = New-Object System.Text.UTF8Encoding($false)
            $meta = [System.IO.File]::ReadAllText($ovMan, $u8) | ConvertFrom-Json
            if ($meta -and $meta.description) {
              $manPath = Join-Path $destExtInner "manifest.json"
              $man = [System.IO.File]::ReadAllText($manPath, $u8) | ConvertFrom-Json
              $man.description = [string]$meta.description
              [System.IO.File]::WriteAllText($manPath, ($man | ConvertTo-Json -Depth 16), $u8)
            }
          }
        }
      } catch {}
      $script:pendingExt = $destExtRoot
    }

    $script:curStep = 3
    if (-not (Test-Path -LiteralPath (Join-Path $destApp "node_modules\@modelcontextprotocol\sdk\package.json"))) {
      & $ui.Step 72 (T "install_p4_status") (T "install_p4_log") 3
      $npmCode = Invoke-ProcessUiWait "cmd.exe" "/d /c npm install --omit=dev" $destApp
      if ($npmCode -ne 0) { throw (T "install_npm_failed" -Vars @{ code = $npmCode }) }
    } else {
      & $ui.Step 78 (T "install_p4_ready_status") (T "install_p4_ready_log") 3
    }

    $script:curStep = 4
    & $ui.Step 92 (T "install_p5_status") (T "install_p5_log") 4
    New-Item -Path "HKCU:\Software\AntigravityCLIControl" -Force | Out-Null
    Set-ItemProperty -Path "HKCU:\Software\AntigravityCLIControl" -Name "InstallPath" -Value $installRoot
    Set-ItemProperty -Path "HKCU:\Software\AntigravityCLIControl" -Name "Edition" -Value "Cyberpunk"
    $ws = New-Object -ComObject WScript.Shell
    $vbs = Join-Path $destApp "launch-control.vbs"
    $ico = Join-Path $destApp "public\app-icon.ico"
    $useExe = Test-Path -LiteralPath $destExe
    foreach ($oldLnk in @(
      (Join-Path ([Environment]::GetFolderPath("Desktop")) "Antigravity CLI Control.lnk"),
      (Join-Path ([Environment]::GetFolderPath("Programs")) "Antigravity CLI Control.lnk")
    )) {
      if (Test-Path -LiteralPath $oldLnk) { Remove-Item -LiteralPath $oldLnk -Force -ErrorAction SilentlyContinue }
    }
    foreach ($lnkPath in @(
      (Join-Path ([Environment]::GetFolderPath("Desktop")) "Antigravity CLI Control Cyberpunk.lnk"),
      (Join-Path ([Environment]::GetFolderPath("Programs")) "Antigravity CLI Control Cyberpunk.lnk")
    )) {
      $sc = $ws.CreateShortcut($lnkPath)
      if ($useExe) {
        $sc.TargetPath = $destExe
        $sc.Arguments = "--launch"
      } else {
        $sc.TargetPath = "wscript.exe"
        $sc.Arguments = "`"$vbs`""
      }
      $sc.WorkingDirectory = $destApp
      $sc.IconLocation = $ico
      $sc.Save()
    }
    $startupDir = [Environment]::GetFolderPath("Startup")
    $oldStartupLnk = Join-Path $startupDir "Antigravity CLI Control.lnk"
    $startupLnk = Join-Path $startupDir "Antigravity CLI Control Cyberpunk.lnk"
    if (Test-Path -LiteralPath $oldStartupLnk) { Remove-Item -LiteralPath $oldStartupLnk -Force -ErrorAction SilentlyContinue }
    Remove-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run" -Name "AntigravityCLIControl" -ErrorAction SilentlyContinue
    if ($chkStartup.Checked) {
      if (-not (Test-Path -LiteralPath $startupDir)) { New-Item -ItemType Directory -Force -Path $startupDir | Out-Null }
      $scS = $ws.CreateShortcut($startupLnk)
      if ($useExe) {
        $scS.TargetPath = $destExe
        $scS.Arguments = "--silent"
      } else {
        $scS.TargetPath = "wscript.exe"
        $scS.Arguments = "`"$vbs`" --silent"
      }
      $scS.WorkingDirectory = $destApp
      $scS.IconLocation = $ico
      $scS.Save()
      Remove-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\StartupFolder" -Name "Antigravity CLI Control Cyberpunk.lnk" -ErrorAction SilentlyContinue
      Set-ItemProperty -Path "HKCU:\Software\AntigravityCLIControl" -Name "AutoStart" -Value 1
    } else {
      if (Test-Path -LiteralPath $startupLnk) { Remove-Item -LiteralPath $startupLnk -Force -ErrorAction SilentlyContinue }
      Set-ItemProperty -Path "HKCU:\Software\AntigravityCLIControl" -Name "AutoStart" -Value 0
    }
    if (-not (Test-Path -LiteralPath (Join-Path $destApp "server.js"))) { throw (T "install_missing_server") }

    $script:pendingLaunch = if ($useExe) { $destExe } else { $vbs }
    $script:pendingApp = $destApp
    if ($chkExt.Checked -and $script:pendingExt) {
      & $ui.Step 100 (T "install_done_ext_status") (T "install_done_log" -Vars @{ root = $installRoot }) 5
      if ($ui.ActionBtn.Width -lt 190) {
        $ui.ActionBtn.SetBounds(($ui.ActionBtn.Right - 190), $ui.ActionBtn.Top, 190, $ui.ActionBtn.Height)
      }
      $ui.ActionBtn.Text = (T "install_btn_next_ext")
    } else {
      & $ui.Step 100 (T "install_done_status") (T "install_done_log" -Vars @{ root = $installRoot }) 5
      $ui.ActionBtn.Text = (T "install_btn_finish")
    }
    $ui.Status.ForeColor = [System.Drawing.Color]::FromArgb(74, 222, 128)
    $ui.ActionBtn.Tag = "done"
  } catch {
    $ui.Status.ForeColor = [System.Drawing.Color]::FromArgb(248, 113, 113)
    & $ui.Step $ui.Bar.Tag.Pct (T "install_err_status") (T "install_err_log" -Vars @{ err = $_.Exception.Message }) $script:curStep -IsError
  } finally {
    $ui.ActionBtn.Enabled = $true
    $ui.CloseBtn.Enabled = $true
    if ($ui.ActionBtn.Tag -ne "done") {
      $tabInstall.Enabled = $true
      $tabUninstall.Enabled = $true
      $chkLaunch.Enabled = $true
      $chkExt.Enabled = $true
      $chkStartup.Enabled = $true
      $picker.TextBox.Enabled = $true
      $picker.BrowseBtn.Enabled = $true
    }
  }
})

[void]$ui.Form.ShowDialog()
try { $mtx.ReleaseMutex() | Out-Null; $mtx.Dispose() } catch {}
