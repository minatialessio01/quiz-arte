<#
  Prepara sw.js per una nuova pubblicazione: nuova VERSION e elenco completo dei file dell'app (SHELL).
  Va lanciato prima di ogni commit da pubblicare:
    powershell -ExecutionPolicy Bypass -File tools\bump-sw.ps1
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$swPath = Join-Path $root 'sw.js'

$files = @('./', 'index.html', 'manifest.webmanifest', 'data/catalog.json')
foreach ($sub in @('css', 'js', 'fonts', 'icons')) {
  Get-ChildItem -Path (Join-Path $root $sub) -File | Sort-Object Name | ForEach-Object { $files += "$sub/$($_.Name)" }
}

$version = Get-Date -Format 'yyyyMMdd-HHmmss'
$shell = "const SHELL = [`n" + (($files | ForEach-Object { "  '$_'," }) -join "`n") + "`n];"

$sw = [IO.File]::ReadAllText($swPath, [Text.Encoding]::UTF8)
$sw = [regex]::Replace($sw, "(// @@VERSION\r?\n)const VERSION = '[^']*';", "`${1}const VERSION = '$version';")
$sw = [regex]::Replace($sw, "(// @@SHELL-START\r?\n)[\s\S]*?(\r?\n// @@SHELL-END)", "`${1}$shell`${2}")
[IO.File]::WriteAllText($swPath, $sw, (New-Object System.Text.UTF8Encoding $false))

Write-Host "sw.js: VERSION $version, $($files.Count) file nell'app"
