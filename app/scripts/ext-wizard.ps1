param([string]$ExtDir, [string]$AppDir, [string]$VbsPath, [switch]$LaunchControl)
$ErrorActionPreference = "Continue"
. (Join-Path $PSScriptRoot "common.ps1")
$script:bInfo = Open-BrowserExtensionSetup -NoLaunch
$script:extUrl = if ($script:bInfo.Url) { $script:bInfo.Url } else { "chrome://extensions" }
$script:browserName = if ($script:bInfo.Browser) { $script:bInfo.Browser } else { (T "wiz_browser_unknown") }
$script:assetDir = if ($AppDir -and (Test-Path -LiteralPath (Join-Path $AppDir "public"))) { Join-Path $AppDir "public" } else { Join-Path (Split-Path -Parent $PSScriptRoot) "public" }
function C([int]$r, [int]$g, [int]$b) { [System.Drawing.Color]::FromArgb($r, $g, $b) }
$cBg = C 5 8 18; $cCard = C 11 18 38; $cBorder = C 38 78 122; $cText = C 238 246 255; $cMuted = C 142 167 199
$cGreen = C 8 145 178; $cGreenSoft = C 34 211 238; $cDoneBg = C 10 38 48; $cCyan = C 34 211 238; $cBlue = C 99 102 241
$cAmber = C 245 158 11; $cRed = C 248 113 113; $cDiagBg = C 43 27 24; $cDiagFg = C 252 165 165; $cDisFg = C 100 116 139
$fReg = [System.Drawing.FontStyle]::Regular; $fBold = [System.Drawing.FontStyle]::Bold
function Add-BorderPaint($ctrl, $color) {
  $ctrl.Tag = $color
  $ctrl.Add_Paint({
    param($s, $e)
    $pen = New-Object System.Drawing.Pen($s.Tag, 1)
    try { $e.Graphics.DrawRectangle($pen, 0, 0, $s.Width - 1, $s.Height - 1) } finally { $pen.Dispose() }
  })
}
function New-Lbl($text, $x, $y, $w, $h, $sz, $st, $fg) {
  $l = New-Object System.Windows.Forms.Label
  $l.UseMnemonic = $false; $l.Text = $text; $l.SetBounds($x, $y, $w, $h)
  $l.Font = New-Object System.Drawing.Font("Segoe UI", $sz, $st)
  $l.ForeColor = $fg; $l.BackColor = [System.Drawing.Color]::Transparent
  return $l
}
function New-Btn($text, $x, $y, $w, $h, $bg, $fg, $bold) {
  $b = New-Object System.Windows.Forms.Button
  $b.UseMnemonic = $false; $b.Text = $text; $b.SetBounds($x, $y, $w, $h)
  $b.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat; $b.FlatAppearance.BorderSize = 0
  $b.BackColor = $bg; $b.ForeColor = $fg; $b.Cursor = [System.Windows.Forms.Cursors]::Hand
  $b.Font = New-Object System.Drawing.Font("Segoe UI", 9.5, $(if ($bold) { $fBold } else { $fReg }))
  return $b
}
function New-RoBox($text, $x, $y, $w, $h, $sz, $bold, $fg, $multi) {
  $tb = New-Object System.Windows.Forms.TextBox
  $tb.SetBounds($x, $y, $w, $h); $tb.Text = $text; $tb.ReadOnly = $true
  $tb.Multiline = $multi; $tb.WordWrap = $multi
  $tb.Font = New-Object System.Drawing.Font("Consolas", $sz, $(if ($bold) { $fBold } else { $fReg }))
  $tb.BackColor = $cBg; $tb.ForeColor = $fg; $tb.BorderStyle = [System.Windows.Forms.BorderStyle]::FixedSingle
  return $tb
}
$script:form = New-Object System.Windows.Forms.Form
$script:form.ClientSize = New-Object System.Drawing.Size(640, 512)
$script:form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::FixedDialog
$script:form.MaximizeBox = $false; $script:form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
$script:form.BackColor = $cBg; $script:form.ForeColor = $cText
$script:form.Font = New-Object System.Drawing.Font("Segoe UI", 9.5)
$script:form.Text = (T "wiz_form_title" -Vars @{ app = "Antigravity CLI Control Cyberpunk" })
$icoPath = Join-Path $script:assetDir "app-icon.ico"
if (Test-Path -LiteralPath $icoPath) { try { $script:form.Icon = New-Object System.Drawing.Icon($icoPath) } catch {} }
$script:form.Add_HandleCreated({ try { [DwmDarkFrame]::Apply($this.Handle) } catch {} })
$script:form.Add_Shown({ try { [DwmDarkFrame]::Apply($this.Handle) } catch {} })
$hdrX = 20
$logoPath = Join-Path $script:assetDir "logo.png"
if (Test-Path -LiteralPath $logoPath) {
  try {
    $pic = New-Object System.Windows.Forms.PictureBox
    $pic.SetBounds(18, 14, 42, 42); $pic.SizeMode = [System.Windows.Forms.PictureBoxSizeMode]::Zoom
    $pic.Image = [System.Drawing.Image]::FromFile($logoPath)
    $script:form.Controls.Add($pic); $hdrX = 70
  } catch {}
}
$script:form.Controls.Add((New-Lbl (T "wiz_hdr_title" -Vars @{ ext = "Auto Click Confirm Cyberpunk" }) $hdrX 12 (622 - $hdrX) 26 13.5 $fBold $cText))
$script:form.Controls.Add((New-Lbl (T "wiz_hdr_sub") $hdrX 38 (622 - $hdrX) 20 9 $fReg $cMuted))
$pillTitles = @((T "wiz_pill_1"), (T "wiz_pill_2"), (T "wiz_pill_3"), (T "wiz_pill_4"))
$script:pills = @()
for ($i = 0; $i -lt 4; $i++) {
  $pp = New-Object System.Windows.Forms.Panel
  $pp.SetBounds((20 + $i * 152), 66, 144, 36); $pp.BackColor = $cCard; Add-BorderPaint $pp $cBorder
  $pl = New-Lbl $pillTitles[$i] 4 0 136 36 9 $fReg $cMuted
  $pl.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
  $pp.Controls.Add($pl); $script:form.Controls.Add($pp)
  $script:pills += @{ Panel = $pp; Label = $pl; Base = $pillTitles[$i] }
}
$script:panels = @()
for ($i = 0; $i -lt 4; $i++) {
  $pn = New-Object System.Windows.Forms.Panel
  $pn.SetBounds(20, 114, 600, 336); $pn.BackColor = $cCard; $pn.Visible = ($i -eq 0)
  Add-BorderPaint $pn $cBorder; $script:form.Controls.Add($pn)
  $script:panels += $pn
}
# Panel 1: Open Extensions
$p1 = $script:panels[0]
$scPart = if ($script:bInfo.Shortcut) { (T "wiz_shortcut_part" -Vars @{ shortcut = $script:bInfo.Shortcut }) } else { "" }
$btn1 = New-Btn (T "wiz_s1_btn") 22 246 270 40 $cGreen ([System.Drawing.Color]::White) $true
$lbl1St = New-Lbl "" 22 294 556 30 9.5 $fReg $cGreenSoft
$btn1.Add_Click({
  try { [System.Windows.Forms.Clipboard]::SetText($script:extUrl) } catch {}
  if ($script:bInfo.Exe -and (Test-Path -LiteralPath $script:bInfo.Exe)) {
    try { Start-Process -FilePath $script:bInfo.Exe | Out-Null } catch {}
    $lbl1St.ForeColor = $cGreenSoft
    $lbl1St.Text = (T "wiz_s1_ok_opened")
  } else {
    $lbl1St.ForeColor = $cAmber
    $lbl1St.Text = (T "wiz_s1_ok_copied")
  }
})
$p1.Controls.AddRange(@(
  (New-Lbl (T "wiz_s1_title") 22 16 556 28 12.5 $fBold $cText),
  (New-Lbl (T "wiz_s1_browser" -Vars @{ browser = $script:browserName }) 22 48 556 24 10.5 $fBold $cCyan),
  (New-RoBox $script:extUrl 22 78 556 30 12 $true $cCyan $false),
  (New-Lbl (T "wiz_s1_l1") 22 118 556 26 10 $fReg $cText),
  (New-Lbl (T "wiz_s1_l2" -Vars @{ shortcut = $scPart }) 22 148 556 42 10 $fReg $cText),
  (New-Lbl (T "wiz_s1_l3") 22 194 556 42 10 $fReg $cText),
  $btn1, $lbl1St
))
# Panel 2: Load unpacked
$p2 = $script:panels[1]
$btn2 = New-Btn (T "wiz_s2_btn") 22 248 290 40 $cGreen ([System.Drawing.Color]::White) $true
$lbl2St = New-Lbl "" 22 296 556 28 9.5 $fReg $cGreenSoft
$btn2.Add_Click({
  if ($ExtDir) {
    try { [System.Windows.Forms.Clipboard]::SetText($ExtDir) } catch {}
    $lbl2St.ForeColor = $cGreenSoft; $lbl2St.Text = (T "wiz_s2_ok")
  } else {
    $lbl2St.ForeColor = $cRed; $lbl2St.Text = (T "wiz_s2_err")
  }
})
$p2.Controls.AddRange(@(
  (New-Lbl (T "wiz_s2_title") 22 16 556 28 12.5 $fBold $cText),
  (New-Lbl (T "wiz_s2_sub") 22 48 556 22 9.5 $fReg $cMuted),
  (New-RoBox $ExtDir 22 74 556 44 9.5 $false $cText $true),
  (New-Lbl (T "wiz_s2_l1") 22 126 556 26 10 $fReg $cText),
  (New-Lbl (T "wiz_s2_l2") 22 156 556 42 10 $fReg $cText),
  (New-Lbl (T "wiz_s2_l3") 22 200 556 42 10 $fReg $cText),
  $btn2, $lbl2St
))
# Panel 3: Open Gemini Web
$p3 = $script:panels[2]
$btn3 = New-Btn (T "wiz_s3_btn") 22 244 290 40 $cGreen ([System.Drawing.Color]::White) $true
$lbl3St = New-Lbl "" 22 294 556 30 9.5 $fReg $cGreenSoft
$btn3.Add_Click({
  if ($script:bInfo.Exe -and (Test-Path -LiteralPath $script:bInfo.Exe)) {
    try { Start-Process -FilePath $script:bInfo.Exe -ArgumentList "https://gemini.google.com" | Out-Null } catch {}
  } else {
    try { Start-Process "https://gemini.google.com" | Out-Null } catch {}
  }
  $lbl3St.ForeColor = $cGreenSoft
  $lbl3St.Text = (T "wiz_s3_ok")
})
$p3.Controls.AddRange(@(
  (New-Lbl (T "wiz_s3_title") 22 16 556 28 12.5 $fBold $cText),
  (New-RoBox "https://gemini.google.com" 22 54 556 30 11 $true $cCyan $false),
  (New-Lbl (T "wiz_s3_l1") 22 96 556 38 10 $fReg $cText),
  (New-Lbl (T "wiz_s3_l2") 22 140 556 42 10 $fReg $cText),
  (New-Lbl (T "wiz_s3_l3") 22 186 556 44 10 $fReg $cText),
  $btn3, $lbl3St
))
# Panel 4: Verify & Finish
$p4 = $script:panels[3]
$p4.Controls.Add((New-Lbl (T "wiz_s4_title") 22 14 556 28 12.5 $fBold $cText))
function New-CheckCard($y, $title) {
  $cp = New-Object System.Windows.Forms.Panel
  $cp.SetBounds(22, $y, 556, 50); $cp.BackColor = $cBg; Add-BorderPaint $cp $cBorder
  $ic = New-Lbl "●" 12 10 28 30 14 $fBold $cMuted; $ic.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
  $tl = New-Lbl $title 46 6 498 20 10 $fBold $cText
  $ds = New-Lbl (T "wiz_wait_check") 46 26 498 18 9 $fReg $cMuted
  $cp.Controls.AddRange(@($ic, $tl, $ds)); $p4.Controls.Add($cp)
  return @{ Panel = $cp; Icon = $ic; Desc = $ds }
}
$script:c1 = New-CheckCard 48 (T "wiz_c1_title")
$script:c2 = New-CheckCard 106 (T "wiz_c2_title")
$script:c3 = New-CheckCard 164 (T "wiz_c3_title")
function Set-CardState($card, $state, $desc) {
  if ($state -eq "pass") { $card.Panel.Tag = $cGreen; $card.Icon.Text = "✓"; $card.Icon.ForeColor = $cGreenSoft; $card.Desc.ForeColor = $cGreenSoft }
  elseif ($state -eq "fail") { $card.Panel.Tag = $cRed; $card.Icon.Text = "✕"; $card.Icon.ForeColor = $cRed; $card.Desc.ForeColor = $cRed }
  else { $card.Panel.Tag = $cBorder; $card.Icon.Text = "●"; $card.Icon.ForeColor = $cMuted; $card.Desc.ForeColor = $cMuted }
  $card.Desc.Text = $desc; $card.Panel.Invalidate()
}
$script:btnProbe = New-Btn (T "wiz_btn_probe") 22 222 148 36 $cBlue ([System.Drawing.Color]::White) $true
$script:btnFix = New-Btn "" 180 222 200 36 $cCard $cAmber $true
$script:btnFix.FlatAppearance.BorderSize = 1; $script:btnFix.FlatAppearance.BorderColor = $cAmber; $script:btnFix.Visible = $false
$script:lblProbe = New-Lbl "" 392 225 186 30 9 $fReg $cMuted
$script:lblProbe.TextAlign = [System.Drawing.ContentAlignment]::MiddleRight
$script:diagBox = New-Object System.Windows.Forms.Panel
$script:diagBox.SetBounds(22, 266, 556, 58); $script:diagBox.BackColor = $cDiagBg; $script:diagBox.Visible = $false
Add-BorderPaint $script:diagBox $cRed
$script:lblDiag = New-Lbl "" 10 6 536 46 9 $fReg $cDiagFg
$script:diagBox.Controls.Add($script:lblDiag)
$p4.Controls.AddRange(@($script:btnProbe, $script:btnFix, $script:lblProbe, $script:diagBox))
# Bottom navigation bar
$script:btnPrev = New-Btn "" 20 462 168 38 $cCard $cText $false
$script:btnPrev.FlatAppearance.BorderSize = 1; $script:btnPrev.FlatAppearance.BorderColor = $cBorder
$script:btnClose = New-Btn (T "common_close") 196 462 86 38 $cCard $cMuted $false
$script:btnClose.FlatAppearance.BorderSize = 1; $script:btnClose.FlatAppearance.BorderColor = $cBorder
$script:btnNext = New-Btn "" 300 462 320 38 $cGreen ([System.Drawing.Color]::White) $true
$script:btnFinish = New-Btn (T "wiz_btn_finish") 388 462 232 38 $cCard $cDisFg $true
$script:btnFinish.Enabled = $false
$script:form.Controls.AddRange(@($script:btnPrev, $script:btnClose, $script:btnNext, $script:btnFinish))
$script:step = 0; $script:checking = $false; $script:allPassed = $false
function Update-FinishBtn {
  $script:btnFinish.Enabled = $script:allPassed
  if ($script:allPassed) { $script:btnFinish.BackColor = $cGreen; $script:btnFinish.ForeColor = [System.Drawing.Color]::White }
  else { $script:btnFinish.BackColor = $cCard; $script:btnFinish.ForeColor = $cDisFg }
}
function Invoke-VerifyConnection {
  if ($script:checking) { return }
  $script:checking = $true; $script:btnProbe.Enabled = $false; $script:btnFix.Visible = $false; $script:diagBox.Visible = $false
  $script:lblProbe.ForeColor = $cMuted; $script:lblProbe.Text = (T "wiz_probing")
  Set-CardState $script:c1 "wait" (T "wiz_c1_wait")
  Set-CardState $script:c2 "wait" (T "wiz_c2_wait")
  Set-CardState $script:c3 "wait" (T "wiz_c3_wait")
  try {
    $ok1 = $false; $ok2 = $false; $ok3 = $false
    for ($try = 1; $try -le 3; $try++) {
      if ($script:form.IsDisposed -or -not $script:form.Visible) { return }
      $r = $null
      try { $r = Invoke-RestMethod -Uri "http://127.0.0.1:50101/api/ping?detail=1" -TimeoutSec 2 } catch {}
      $ok1 = ($null -ne $r -and $r.ok -eq $true -and $r.app -eq "antigravity-cli-control" -and $r.sig -eq "A5G8K2M7X4")
      $ok2 = ($ok1 -and $null -ne $r.ext -and $r.ext.connected -eq $true)
      $ok3 = ($ok1 -and $null -ne $r.ext -and $r.ext.geminiActive -eq $true)
      $script:allPassed = ($ok1 -and $ok2 -and $ok3)
      Set-CardState $script:c1 $(if ($ok1) { "pass" } else { "fail" }) $(if ($ok1) { (T "wiz_c1_ok") } else { (T "wiz_c1_fail") })
      Set-CardState $script:c2 $(if ($ok2) { "pass" } else { "fail" }) $(if ($ok2) { (T "wiz_c2_ok") } else { (T "wiz_c2_fail") })
      Set-CardState $script:c3 $(if ($ok3) { "pass" } else { "fail" }) $(if ($ok3) { (T "wiz_c3_ok") } else { (T "wiz_c3_fail") })
      Update-FinishBtn
      if ($script:allPassed) { break }
      if ($try -lt 3) {
        $script:lblProbe.Text = (T "wiz_retry" -Vars @{ try = $try })
        Invoke-UiSleep 800
        if ($script:form.IsDisposed -or -not $script:form.Visible) { return }
      }
    }
    if ($script:allPassed) {
      $script:lblProbe.ForeColor = $cGreenSoft; $script:lblProbe.Text = (T "wiz_ready_finish")
    } else {
      $script:lblProbe.ForeColor = $cRed; $script:lblProbe.Text = (T "wiz_not_ready"); $script:diagBox.Visible = $true
      if (-not $ok1) {
        if ($AppDir) {
          $srvJs = Join-Path $AppDir "server.js"
          if (Test-Path -LiteralPath $srvJs) { try { Start-Process -FilePath "node" -ArgumentList "`"$srvJs`"" -WorkingDirectory $AppDir -WindowStyle Hidden | Out-Null } catch {} }
        }
        $script:lblDiag.Text = (T "wiz_diag_server")
      } elseif (-not $ok2) {
        $script:lblDiag.Text = (T "wiz_diag_ext")
        $script:btnFix.Text = (T "wiz_fix_s2"); $script:btnFix.Tag = 1; $script:btnFix.Visible = $true
      } else {
        $script:lblDiag.Text = (T "wiz_diag_gemini")
        $script:btnFix.Text = (T "wiz_fix_s3"); $script:btnFix.Tag = 2; $script:btnFix.Visible = $true
      }
    }
  } finally {
    $script:checking = $false
    if (-not $script:form.IsDisposed) { $script:btnProbe.Enabled = $true }
  }
}
$script:autoTimer = New-Object System.Windows.Forms.Timer
$script:autoTimer.Interval = 120
$script:autoTimer.Add_Tick({ $script:autoTimer.Stop(); Invoke-VerifyConnection })
function Set-WizardStep([int]$idx) {
  $prev = $script:step; $script:step = $idx
  for ($i = 0; $i -lt 4; $i++) {
    $script:panels[$i].Visible = ($i -eq $idx); $pi = $script:pills[$i]
    if ($i -eq $idx) {
      $pi.Panel.BackColor = $cGreen; $pi.Panel.Tag = $cGreen; $pi.Label.Text = $pi.Base
      $pi.Label.ForeColor = C 6 32 22; $pi.Label.Font = New-Object System.Drawing.Font("Segoe UI", 9, $fBold)
    } elseif ($i -lt $idx) {
      $pi.Panel.BackColor = $cDoneBg; $pi.Panel.Tag = $cBorder; $pi.Label.Text = "✓ " + $pi.Base
      $pi.Label.ForeColor = $cGreenSoft; $pi.Label.Font = New-Object System.Drawing.Font("Segoe UI", 9, $fBold)
    } else {
      $pi.Panel.BackColor = $cCard; $pi.Panel.Tag = $cBorder; $pi.Label.Text = $pi.Base
      $pi.Label.ForeColor = $cMuted; $pi.Label.Font = New-Object System.Drawing.Font("Segoe UI", 9, $fReg)
    }
    $pi.Panel.Invalidate()
  }
  $script:btnPrev.Visible = ($idx -gt 0)
  if ($idx -eq 1) { $script:btnPrev.Text = (T "wiz_prev_1") }
  elseif ($idx -eq 2) { $script:btnPrev.Text = (T "wiz_prev_2") }
  elseif ($idx -eq 3) { $script:btnPrev.Text = (T "wiz_prev_3") }
  $script:btnNext.Visible = ($idx -lt 3)
  if ($idx -eq 0) { $script:btnNext.Text = (T "wiz_next_2") }
  elseif ($idx -eq 1) { $script:btnNext.Text = (T "wiz_next_3") }
  elseif ($idx -eq 2) { $script:btnNext.Text = (T "wiz_next_4") }
  $script:btnClose.Visible = ($idx -eq 3); $script:btnFinish.Visible = ($idx -eq 3); Update-FinishBtn
  if ($idx -eq 3 -and $prev -lt 3) { $script:autoTimer.Start() }
}
$script:btnProbe.Add_Click({ Invoke-VerifyConnection })
$script:btnFix.Add_Click({ if ($null -ne $script:btnFix.Tag) { Set-WizardStep ([int]$script:btnFix.Tag) } })
$script:btnPrev.Add_Click({ if ($script:step -gt 0) { Set-WizardStep ($script:step - 1) } })
$script:btnNext.Add_Click({ if ($script:step -lt 3) { Set-WizardStep ($script:step + 1) } })
$script:btnClose.Add_Click({ $script:form.Close() })
$script:btnFinish.Add_Click({
  if (-not $script:allPassed) { return }
  $script:form.Close()
  if ($LaunchControl -and $VbsPath -and (Test-Path -LiteralPath $VbsPath)) {
    if ($VbsPath -match '\.exe$') {
      Start-Process -FilePath $VbsPath -ArgumentList "--launch"
    } else {
      Start-Process "wscript.exe" -ArgumentList "`"$VbsPath`""
    }
  }
})
Set-WizardStep 0
[void]$script:form.ShowDialog()
$script:autoTimer.Dispose()
