<#
  Disegna le icone della PWA in icons/: parete navy, passe-partout avorio con filo, pallino ambra.
  Uso: powershell -ExecutionPolicy Bypass -File tools\make-icons.ps1
#>
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$dir = Join-Path $root 'icons'
if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }

function Hex([string]$h) { [System.Drawing.ColorTranslator]::FromHtml($h) }
$navy = Hex '#060E1F'; $ivory = Hex '#E9E6DD'; $steel = Hex '#9AA3AE'; $window = Hex '#16233F'; $amber = Hex '#F2A93B'

# $frameH: altezza della cornice rispetto al lato dell'icona (più piccola per le icone "maskable").
function Draw-Icon([int]$size, [double]$frameH, [string]$name) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear($navy)

  $h = $size * $frameH
  $w = $h * 0.78                      # cornice verticale, come un ritratto
  $x = ($size - $w) / 2
  $y = ($size - $h) / 2
  $pad = $h * 0.085                   # passe-partout
  $g.FillRectangle((New-Object System.Drawing.SolidBrush $ivory), [single]$x, [single]$y, [single]$w, [single]$h)

  $lineInset = $pad * 0.55
  $pen = New-Object System.Drawing.Pen $steel, ([single][Math]::Max(1, $size / 256))
  $g.DrawRectangle($pen, [single]($x + $lineInset), [single]($y + $lineInset), [single]($w - 2 * $lineInset), [single]($h - 2 * $lineInset))

  $g.FillRectangle((New-Object System.Drawing.SolidBrush $window), [single]($x + $pad), [single]($y + $pad), [single]($w - 2 * $pad), [single]($h - 2 * $pad))

  $dot = $size * 0.07
  $g.FillEllipse((New-Object System.Drawing.SolidBrush $amber), [single](($size - $dot) / 2), [single](($size - $dot) / 2), [single]$dot, [single]$dot)

  $g.Dispose()
  $bmp.Save((Join-Path $dir $name), [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  Write-Host "icons/$name"
}

Draw-Icon 192 0.62 'icon-192.png'
Draw-Icon 512 0.62 'icon-512.png'
Draw-Icon 512 0.48 'maskable-512.png'     # la zona sicura delle icone maskable è il cerchio centrale (80 %)
Draw-Icon 180 0.60 'apple-touch-icon.png'
Draw-Icon 32 0.70 'favicon-32.png'
