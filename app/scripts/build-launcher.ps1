[CmdletBinding()]
param(
  [string]$OutPath = ""
)

$ErrorActionPreference = "Stop"

$appDir = Split-Path -Parent $PSScriptRoot
$repoRoot = Split-Path -Parent $appDir

if ([string]::IsNullOrWhiteSpace($OutPath)) {
  $OutPath = Join-Path $repoRoot "Antigravity CLI Control Cyberpunk.exe"
}

$cscCandidates = @(
  "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe",
  "C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe"
)

$cscPath = $null
foreach ($candidate in $cscCandidates) {
  if (Test-Path -LiteralPath $candidate) {
    $cscPath = $candidate
    break
  }
}

if (-not $cscPath) {
  throw "Could not find csc.exe (.NET Framework 4.0) at any expected location."
}

$sourcePath = Join-Path $appDir "scripts\launcher.cs"
$iconPath = Join-Path $appDir "public\app-icon.ico"

if (-not (Test-Path -LiteralPath $sourcePath)) {
  throw "Source file not found: $sourcePath"
}
if (-not (Test-Path -LiteralPath $iconPath)) {
  throw "Icon file not found: $iconPath"
}

$outDir = Split-Path -Parent $OutPath
if (-not [string]::IsNullOrWhiteSpace($outDir) -and -not (Test-Path -LiteralPath $outDir)) {
  New-Item -ItemType Directory -Path $outDir -Force | Out-Null
}

$cscArgs = @(
  "/nologo",
  "/target:winexe",
  "/optimize+",
  "/platform:anycpu",
  "/utf8output",
  "/win32icon:`"$iconPath`"",
  "/out:`"$OutPath`"",
  "`"$sourcePath`""
)

& $cscPath @cscArgs
if ($LASTEXITCODE -ne 0) {
  throw "Launcher compilation failed with exit code $LASTEXITCODE."
}

if (-not (Test-Path -LiteralPath $OutPath)) {
  throw "Compiler succeeded but output file was not created: $OutPath"
}

Write-Output "Built launcher: $OutPath"