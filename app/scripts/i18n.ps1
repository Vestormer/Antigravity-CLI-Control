# Safe UTF-8 no-BOM i18n loader for Windows PowerShell 5.1+
$script:AgyI18nCache = $null

function Initialize-AgyI18n {
  param([string]$AppDir)
  if (-not $AppDir) {
    $AppDir = Split-Path -Parent $PSScriptRoot
  }
  $langPath = Join-Path $AppDir "i18n\lang.json"
  if (-not (Test-Path -LiteralPath $langPath)) {
    $script:AgyI18nCache = @{}
    return
  }
  try {
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    $raw = [System.IO.File]::ReadAllText($langPath, $utf8)
    $parsed = $raw | ConvertFrom-Json
    $map = @{}
    if ($parsed -and $parsed.ps) {
      foreach ($p in $parsed.ps.PSObject.Properties) {
        $map[$p.Name.ToLowerInvariant()] = [string]$p.Value
      }
    }
    $script:AgyI18nCache = $map
  } catch {
    $script:AgyI18nCache = @{}
  }
}

function T {
  param(
    [Parameter(Mandatory = $true)][string]$Key,
    [string]$Fallback = "",
    [hashtable]$Vars = $null
  )
  if ($null -eq $script:AgyI18nCache) { Initialize-AgyI18n }
  $k = $Key.ToLowerInvariant()
  $val = if ($script:AgyI18nCache.ContainsKey($k)) { $script:AgyI18nCache[$k] } elseif ($Fallback) { $Fallback } else { $Key }
  if ($Vars) {
    foreach ($entry in $Vars.GetEnumerator()) {
      $val = $val.Replace("{$($entry.Key)}", [string]$entry.Value)
    }
  }
  return $val
}
