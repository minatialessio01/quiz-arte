<#
  Scarica i font da Google Fonts (sottoinsieme latino, woff2) in fonts/ e scrive css/fonts.css.
  Uso: powershell -ExecutionPolicy Bypass -File tools\get-fonts.ps1
#>
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$root = Split-Path -Parent $PSScriptRoot
$fontDir = Join-Path $root 'fonts'
$cssDir = Join-Path $root 'css'
foreach ($d in @($fontDir, $cssDir)) { if (-not (Test-Path $d)) { New-Item -ItemType Directory -Path $d | Out-Null } }

# Un browser moderno riceve i woff2.
$ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
$api = 'https://fonts.googleapis.com/css2?family=Cinzel:wght@400;500&family=DM+Mono:wght@400;500&family=Doto:wght@700&family=Inter:ital,wght@0,400;0,500;1,400&display=swap'
$css = (Invoke-WebRequest -Uri $api -UserAgent $ua -UseBasicParsing).Content

$out = New-Object System.Text.StringBuilder
[void]$out.AppendLine('/* Generato da tools/get-fonts.ps1 - font Google (licenza SIL Open Font License) */')
$blocks = [regex]::Matches($css, '/\*\s*([\w-]+)\s*\*/\s*(@font-face\s*\{[^}]*\})')
$seen = @{}
foreach ($b in $blocks) {
  if ($b.Groups[1].Value -ne 'latin') { continue }
  $face = $b.Groups[2].Value
  $family = [regex]::Match($face, "font-family:\s*'([^']+)'").Groups[1].Value
  $style  = [regex]::Match($face, 'font-style:\s*(\w+)').Groups[1].Value
  $weight = [regex]::Match($face, 'font-weight:\s*([\d ]+);').Groups[1].Value.Trim()
  $url    = [regex]::Match($face, 'url\((https://[^)]+\.woff2)\)').Groups[1].Value
  $name = ($family -replace '\s', '') + "-$style-" + ($weight -replace '\s', '_') + '.woff2'
  if (-not $seen.ContainsKey($url)) {
    Invoke-WebRequest -Uri $url -UserAgent $ua -UseBasicParsing -OutFile (Join-Path $fontDir $name)
    $seen[$url] = $name
  }
  $local = $seen[$url]
  $face = $face -replace 'url\(https://[^)]+\)', "url('../fonts/$local')"
  [void]$out.AppendLine($face)
  Write-Host "$family $style $weight -> $local"
}
$utf8 = New-Object System.Text.UTF8Encoding $false
[IO.File]::WriteAllText((Join-Path $cssDir 'fonts.css'), $out.ToString(), $utf8)
