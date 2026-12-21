<#
  Genera data/catalog.json e img/works/*.jpg a partire da tools/curated.json.
  Fonti: Wikidata (metadati), Wikimedia Commons (immagini e licenze), Met Open Access
  (opere con "met": <objectID>, solo se il Met le dichiara di pubblico dominio), WikiArt
  (opere con "wikiart": {url, w, h, page}: pittori ancora protetti; l'immagine NON viene
  scaricata nel progetto, il catalogo ne tiene solo l'indirizzo e la scarica il telefono),
  copie libere da WikiArt (opere con "pd": {url, page}) e immagini scaricate a mano da Commons
  (opere con "manual": <nome del file su Commons>; il file va in tools/manuali/<id>.jpg,
  l'elenco con i link è in tools/scarica-a-mano.html).
  Uso (dalla cartella del progetto):
    powershell -ExecutionPolicy Bypass -File tools\build-catalog.ps1          # scarica solo le immagini mancanti
    powershell -ExecutionPolicy Bypass -File tools\build-catalog.ps1 -Force   # riscarica tutte le immagini
  I campi scritti in curated.json (title, year, technique, museum, movement, commons, met) vincono su quelli delle API.
#>
param(
  [switch]$Force,
  [switch]$NoDownload,      # usa solo le immagini già salvate (le opere senza immagine restano fuori)
  [int]$MaxSide = 1280,
  [int]$Quality = 82
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName System.Drawing

$root    = Split-Path -Parent $PSScriptRoot
$ua      = 'QuizArtePersonale/0.2 (progetto personale, uso non commerciale)'
$imgDir  = Join-Path $root 'img\works'
# Immagini scaricate a mano da Alessio (opere con "manual": nome del file su Commons), vedi tools/scarica-a-mano.html.
$manualDir = Join-Path $PSScriptRoot 'manuali'
$dataDir = Join-Path $root 'data'
$tmpDir  = Join-Path ([IO.Path]::GetTempPath()) 'quiz-arte-build'
foreach ($d in @($imgDir, $dataDir, $tmpDir)) { if (-not (Test-Path $d)) { New-Item -ItemType Directory -Path $d | Out-Null } }

$warnings = New-Object System.Collections.Generic.List[string]
function Warn([string]$msg) { $warnings.Add($msg); Write-Host "  ! $msg" -ForegroundColor Yellow }

function Get-Json([string]$url) {
  for ($i = 0; $i -lt 8; $i++) {
    try { return Invoke-RestMethod -Uri $url -UserAgent $ua -TimeoutSec 60 }
    catch {
      # Con 429 il server dice quanto aspettare (Retry-After): si aspetta almeno quello.
      $retry = 0; $resp = $_.Exception.Response
      if ($resp) { $ra = $resp.Headers['Retry-After']; if (-not ($ra -and [int]::TryParse($ra, [ref]$retry))) { $retry = 0 } }
      # 404 e 410: la risorsa non esiste, riprovare non serve.
      if ($resp -and ([int]$resp.StatusCode -eq 404 -or [int]$resp.StatusCode -eq 410)) { throw "Risorsa non trovata ($([int]$resp.StatusCode)): $url" }
      $wait = [Math]::Max($retry + 2, [int](5 * [Math]::Pow(2, [Math]::Min($i, 5))))
      Write-Host "  (tentativo $($i + 1) fallito: $($_.Exception.Message) - attendo $wait s)" -ForegroundColor DarkGray
      Start-Sleep -Seconds $wait
    }
  }
  throw "Richiesta fallita: $url"
}

# Pausa fra un download e l'altro: parte bassa e raddoppia ogni volta che Wikimedia
# risponde «troppe richieste» (429), così il ritmo si adatta da solo al limite del server.
$script:pause = 1.0
# Scarica un file; con 429 o 503 aspetta quanto chiede il server (Retry-After) e riprova.
# $fallback: indirizzo alternativo da usare dopo il primo 429 (l'originale di Commons: le miniature
# non ancora in cache vanno generate e per i client anonimi quella generazione è molto limitata).
# $maxTries: nel primo giro pochi tentativi (l'opera bloccata si salta e si riprova alla fine).
function Save-Download([string]$url, [string]$out, [string]$fallback = $null, [int]$maxTries = 8) {
  for ($i = 0; $i -lt $maxTries; $i++) {
    try {
      Invoke-WebRequest -Uri $url -UserAgent $ua -OutFile $out -UseBasicParsing -TimeoutSec 300
      Start-Sleep -Milliseconds ([int]($script:pause * 1000))
      return
    } catch {
      $resp = $_.Exception.Response
      $code = 0; $retry = 0
      if ($resp) {
        $code = [int]$resp.StatusCode
        $ra = $resp.Headers['Retry-After']
        if ($ra -and [int]::TryParse($ra, [ref]$retry)) { } else { $retry = 0 }
      }
      if ($code -eq 404) { throw "File non trovato (404): $url" }
      # 401 e 403: il server rifiuta questo client; riprovare subito non cambia nulla.
      if ($code -eq 401 -or $code -eq 403) { throw "Accesso rifiutato ($code): $url" }
      if (($code -eq 429 -or $code -eq 503) -and $fallback) {
        Write-Host "  (miniatura non disponibile, scarico l'originale)" -ForegroundColor DarkGray
        $url = $fallback; $fallback = $null
        Start-Sleep -Seconds 2
        continue
      }
      if ($code -eq 429 -or $code -eq 503) { $script:pause = [Math]::Min(30, $script:pause * 2) }
      $wait = [Math]::Max($retry, [int](10 * [Math]::Pow(2, [Math]::Min($i, 4))))
      Write-Host "  (download fallito: codice $code - attendo $wait s, poi una pausa di $($script:pause) s fra i file)" -ForegroundColor DarkGray
      Start-Sleep -Seconds $wait
    }
  }
  throw "Download fallito: $url"
}

# Informazioni sui file di Commons (indirizzo, misure, licenza) a blocchi di 50 file per richiesta.
function Get-CommonsInfo([string[]]$files) {
  $out = @{}
  $files = @($files | Where-Object { $_ } | Select-Object -Unique)
  for ($i = 0; $i -lt $files.Count; $i += 50) {
    $chunk = $files[$i..([Math]::Min($i + 49, $files.Count - 1))]
    $titles = ($chunk | ForEach-Object { 'File:' + $_ }) -join '|'
    $url = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&prop=imageinfo&iiprop=url|size|mime|extmetadata' +
           "&iiextmetadatafilter=LicenseShortName|License&iiurlwidth=$MaxSide&titles=" + [Uri]::EscapeDataString($titles)
    $r = Get-Json $url
    # Commons normalizza i nomi (per esempio "_" diventa spazio): riporto ogni risultato al nome chiesto.
    $back = @{}
    foreach ($n in @($r.query.normalized)) { if ($n) { $back[$n.to] = $n.from } }
    foreach ($p in @($r.query.pages)) {
      $name = $p.title; if ($back.ContainsKey($name)) { $name = $back[$name] }
      if ($p.imageinfo) { $out[$name -replace '^File:', ''] = $p.imageinfo[0] }
    }
    Start-Sleep -Milliseconds 500
  }
  return $out
}

# Scarica entità Wikidata a blocchi di 50.
function Get-Entities([string[]]$ids, [string]$props = 'labels|claims') {
  $out = @{}
  $ids = @($ids | Where-Object { $_ } | Select-Object -Unique)
  for ($i = 0; $i -lt $ids.Count; $i += 50) {
    $chunk = $ids[$i..([Math]::Min($i + 49, $ids.Count - 1))] -join '|'
    $url = "https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&languages=it|en|mul&props=$props&ids=$chunk"
    $r = Get-Json $url
    foreach ($p in $r.entities.PSObject.Properties) { $out[$p.Name] = $p.Value }
    Start-Sleep -Milliseconds 300
  }
  return $out
}

function Get-Label($entity) {
  if (-not $entity) { return $null }
  if ($entity.labels.it) { return $entity.labels.it.value }
  if ($entity.labels.en) { return $entity.labels.en.value }
  if ($entity.labels.mul) { return $entity.labels.mul.value }
  return $null
}

# Restituisce le dichiarazioni valide di una proprietà: prima quelle "preferred", senza quelle deprecate.
function Get-Claims($entity, [string]$prop) {
  if (-not $entity -or -not $entity.claims -or -not $entity.claims.$prop) { return @() }
  $all = @($entity.claims.$prop | Where-Object { $_.rank -ne 'deprecated' -and $_.mainsnak.snaktype -eq 'value' })
  $pref = @($all | Where-Object { $_.rank -eq 'preferred' })
  if ($pref.Count -gt 0) { return $pref }
  return $all
}

function Get-Year($timeValue) {
  if (-not $timeValue) { return $null }
  if ($timeValue.time -match '^[+-]0*(\d+)-') { return [int]$Matches[1] }
  return $null
}

function Format-Date($entity) {
  $c = @(Get-Claims $entity 'P571')
  if ($c.Count -eq 0) { return $null }
  $claim = $c[0]
  $v = $claim.mainsnak.datavalue.value
  $year = Get-Year $v
  $q = $claim.qualifiers
  $circa = $false
  if ($q -and $q.P1480) { foreach ($s in $q.P1480) { if ($s.datavalue.value.id -eq 'Q5727902') { $circa = $true } } }
  if ($q -and $q.P1319 -and $q.P1326) {
    $a = Get-Year $q.P1319[0].datavalue.value
    $b = Get-Year $q.P1326[0].datavalue.value
    if ($a -and $b -and $a -ne $b) { return "$a–$b" }
  }
  switch ([int]$v.precision) {
    9 { $s = "$year" }
    8 { $s = "c. $year" ; $circa = $false }
    7 { $s = "sec. $([Math]::Ceiling($year / 100))" ; $circa = $false }
    default { $s = "$year" }
  }
  if ($circa) { $s = "c. $s" }
  return $s
}

# Tecnica: vernice (pittura) + supporto, in italiano.
$paintMap = @{ 'Q296955' = 'Olio'; 'Q175166' = 'Tempera'; 'Q22915256' = 'Olio'; 'Q107105674' = 'Tempera' }
$supportMap = @{
  'Q12321255' = 'tela'; 'Q4259259' = 'tela'; 'Q287' = 'tavola'; 'Q106857709' = 'tavola';
  'Q146204' = 'tavola di pioppo'; 'Q291034' = 'tavola di pioppo'; 'Q2075708' = 'tavola di quercia';
  'Q1348059' = 'tavola di quercia'; 'Q11472' = 'carta'; 'Q15644935' = 'tavola di noce'
}
function Format-Technique($entity, $materials) {
  $paint = $null; $support = $null; $others = @()
  foreach ($c in (Get-Claims $entity 'P186')) {
    $id = $c.mainsnak.datavalue.value.id
    $isSupport = $false
    if ($c.qualifiers -and $c.qualifiers.P518) {
      foreach ($s in $c.qualifiers.P518) { if ($s.datavalue.value.id -eq 'Q861259') { $isSupport = $true } }
    }
    if ($supportMap.ContainsKey($id)) { if (-not $support) { $support = $supportMap[$id] } }
    elseif ($paintMap.ContainsKey($id)) { if (-not $paint) { $paint = $paintMap[$id] } }
    else {
      $lbl = Get-Label $materials[$id]
      if ($lbl) {
        if ($isSupport -and -not $support) { $support = $lbl.ToLower() } else { $others += $lbl.ToLower() }
      }
    }
  }
  if ($paint -and $support) { return "$paint su $support" }
  if ($paint) { return $paint }
  if ($support) { return "Su $support" }
  if ($others.Count -gt 0) { $t = $others -join ', '; return $t.Substring(0,1).ToUpper() + $t.Substring(1) }
  return $null
}

# Tecnica del Met (in inglese) in italiano, per i casi comuni.
function Convert-MetMedium([string]$m) {
  if (-not $m) { return $null }
  $map = [ordered]@{ '^oil on canvas$' = 'Olio su tela'; '^oil on wood$' = 'Olio su tavola'; '^oil on (oak|panel)' = 'Olio su tavola';
    '^tempera on wood' = 'Tempera su tavola'; '^tempera and gold on wood' = 'Tempera e oro su tavola'; '^oil on paper' = 'Olio su carta' }
  foreach ($k in $map.Keys) { if ($m -match "(?i)$k") { return $map[$k] } }
  return $m
}

function Save-ResizedJpeg([string]$src, [string]$dest) {
  $img = [System.Drawing.Image]::FromFile($src)
  try {
    $w = $img.Width; $h = $img.Height
    $scale = [Math]::Min(1.0, $MaxSide / [double][Math]::Max($w, $h))
    $nw = [int][Math]::Round($w * $scale); $nh = [int][Math]::Round($h * $scale)
    $bmp = New-Object System.Drawing.Bitmap $nw, $nh
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.DrawImage($img, 0, 0, $nw, $nh)
    $g.Dispose()
    $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
    $ep = New-Object System.Drawing.Imaging.EncoderParameters 1
    $ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]$Quality)
    $bmp.Save($dest, $codec, $ep)
    $bmp.Dispose()
    return @{ w = $nw; h = $nh }
  } finally { $img.Dispose() }
}

function Get-JpegSize([string]$path) {
  $img = [System.Drawing.Image]::FromFile($path)
  try { return @{ w = $img.Width; h = $img.Height } } finally { $img.Dispose() }
}

# ---------------------------------------------------------------- lettura
$curatedPath = Join-Path $PSScriptRoot 'curated.json'
$curated = [IO.File]::ReadAllText($curatedPath, [Text.Encoding]::UTF8) | ConvertFrom-Json
$artistById = @{}; foreach ($a in $curated.artists) { $artistById[$a.id] = $a }
$movementIds = @($curated.movements | ForEach-Object { $_.id })

Write-Host "Wikidata: artisti e opere..."
$artistEnt = Get-Entities @($curated.artists | ForEach-Object { $_.wikidata }) 'claims'
$workEnt   = Get-Entities @($curated.works | Where-Object { $_.wikidata } | ForEach-Object { $_.wikidata })

# Entità collegate: collezioni e materiali.
$linked = @()
foreach ($e in $workEnt.Values) {
  foreach ($c in (Get-Claims $e 'P195')) { $linked += $c.mainsnak.datavalue.value.id }
  foreach ($c in (Get-Claims $e 'P186')) { $linked += $c.mainsnak.datavalue.value.id }
}
$linkedEnt = Get-Entities $linked 'labels'

# ---------------------------------------------------------------- artisti
$artistsOut = @()
foreach ($a in $curated.artists) {
  if ($movementIds -notcontains $a.movement) { Warn "Artista $($a.id): movimento '$($a.movement)' non definito" }
  foreach ($c in $a.confusedWith) { if (-not $artistById.ContainsKey($c)) { Warn "Artista $($a.id): confusedWith '$c' non esiste nel catalogo" } }
  $e = $artistEnt[$a.wikidata]
  $born = $a.born; $died = $a.died
  if (-not $born) { $bc = @(Get-Claims $e 'P569'); if ($bc.Count) { $born = Get-Year $bc[0].mainsnak.datavalue.value } }
  if (-not $died) { $dc = @(Get-Claims $e 'P570'); if ($dc.Count) { $died = Get-Year $dc[0].mainsnak.datavalue.value } }
  if (-not $a.recognize) { Warn "Artista $($a.id): manca la frase 'recognize'" }
  $artistsOut += [ordered]@{
    id = $a.id; name = $a.name; surname = $a.surname; aliases = @($a.aliases)
    movement = $a.movement; born = $born; died = $died; wikidata = $a.wikidata
    recognize = $a.recognize; confusedWith = @($a.confusedWith)
  }
}

# ---------------------------------------------------------------- opere
# Catalogo della build precedente: per le immagini già salvate non serve richiedere nulla.
$oldWorks = @{}
$oldPath = Join-Path $dataDir 'catalog.json'
if (Test-Path $oldPath) {
  $old = [IO.File]::ReadAllText($oldPath, [Text.Encoding]::UTF8) | ConvertFrom-Json
  foreach ($ow in $old.works) { $oldWorks[$ow.id] = $ow }
}
# File di Commons da chiedere: solo per le opere che vanno davvero scaricate, tutti insieme a blocchi di 50.
$commonsFile = @{}
foreach ($w in $curated.works) {
  if ($w.wikiart -or $w.met -or $w.aic -or $w.pd -or $w.manual) { continue }
  $dest = Join-Path $imgDir "$($w.id).jpg"
  $prev = $oldWorks[$w.id]
  if (-not $Force -and (Test-Path $dest) -and $prev -and $prev.image -and $prev.image.sourceUrl) { continue }
  if ($NoDownload -and -not (Test-Path $dest)) { continue }
  $file = $w.commons
  if (-not $file -and $w.wikidata) { $ic = @(Get-Claims $workEnt[$w.wikidata] 'P18'); if ($ic.Count) { $file = $ic[0].mainsnak.datavalue.value } }
  if ($file) { $commonsFile[$w.id] = $file }
}
Write-Host "Commons: informazioni su $($commonsFile.Count) immagini..."
$commonsInfo = Get-CommonsInfo @($commonsFile.Values)

$worksOut = @()
# Due giri: nel primo un download che resta bloccato per più di un minuto circa fa saltare l'opera,
# che si riprova alla fine con più pazienza. Molti fallimenti di fila indicano un problema
# sistematico (per esempio un sito che rifiuta tutto): in quel caso la build si ferma.
$todo = @($curated.works); $pass = 1; $failStreak = 0
while ($true) {
$later = New-Object System.Collections.Generic.List[object]
$tries = if ($pass -eq 1) { 3 } else { 8 }
foreach ($w in $todo) {
  Write-Host "Opera $($w.id)"
  $artist = $artistById[$w.artist]
  if (-not $artist) { Warn "Opera $($w.id): artista '$($w.artist)' non esiste"; continue }
  $e = $null; if ($w.wikidata) { $e = $workEnt[$w.wikidata] }
  if ($w.wikidata -and -not $e) { Warn "Opera $($w.id): entità $($w.wikidata) non trovata"; continue }

  # Controllo dell'autore su Wikidata.
  if ($e) {
    $creators = @(Get-Claims $e 'P170' | ForEach-Object { $_.mainsnak.datavalue.value.id })
    if ($creators -notcontains $artist.wikidata) { Warn "Opera $($w.id): su Wikidata l'autore non è $($artist.wikidata) ($($creators -join ', '))" }
    if ($creators.Count -gt 1) { Warn "Opera $($w.id): più autori su Wikidata ($($creators -join ', '))" }
  }

  $title = $w.title; if (-not $title) { $title = Get-Label $e }
  $year = $w.year; if (-not $year) { $year = Format-Date $e }
  $technique = $w.technique; if (-not $technique) { $technique = Format-Technique $e $linkedEnt }
  $museum = $w.museum
  if (-not $museum) {
    $cols = @(Get-Claims $e 'P195' | Where-Object { -not ($_.qualifiers -and $_.qualifiers.P582) })
    if ($cols.Count -gt 0) { $museum = Get-Label $linkedEnt[$cols[0].mainsnak.datavalue.value.id] }
  }
  # Met Open Access: metadati di riserva e immagine CC0.
  $met = $null
  if ($w.met) {
    Start-Sleep -Milliseconds 300
    try { $met = Get-Json "https://collectionapi.metmuseum.org/public/collection/v1/objects/$($w.met)" }
    catch { Warn "Opera $($w.id): scheda del Met non disponibile ($($_.Exception.Message)), esclusa"; continue }
    if (-not $met.isPublicDomain -or -not $met.primaryImage) { Warn "Opera $($w.id): il Met non la dà come pubblico dominio con immagine, esclusa"; continue }
    if (-not $title) { $title = $met.title }
    if (-not $year) { $year = $met.objectDate }
    if (-not $technique) { $technique = Convert-MetMedium $met.medium }
    if (-not $museum) { $museum = 'Metropolitan Museum of Art, New York' }
  }
  if ($museum) { $museum = $museum.Substring(0,1).ToUpper() + $museum.Substring(1) }
  $movement = $w.movement; if (-not $movement) { $movement = $artist.movement }
  foreach ($pair in @(@('titolo', $title), @('anno', $year), @('tecnica', $technique), @('museo', $museum))) {
    if (-not $pair[1]) { Warn "Opera $($w.id): manca $($pair[0])" }
  }

  # Opere ancora protette: l'immagine non entra nel progetto (che è pubblico), la scarica
  # il telefono da WikiArt la prima volta che serve e la tiene in memoria per l'offline.
  if ($w.wikiart) {
    $worksOut += [ordered]@{
      id = $w.id; artist = $w.artist; movement = $movement
      title = $title; year = $year; technique = $technique; museum = $museum
      wikidata = $w.wikidata
      image = [ordered]@{
        src = $w.wikiart.url; w = [int]$w.wikiart.w; h = [int]$w.wikiart.h; remote = $true
        source = 'WikiArt'; sourceUrl = $w.wikiart.page; license = 'Protetta da diritto d''autore, solo uso personale'
      }
    }
    continue
  }

  $dest = Join-Path $imgDir "$($w.id).jpg"
  if ($NoDownload -and -not (Test-Path $dest)) { Warn "Opera $($w.id): immagine non ancora scaricata, esclusa"; continue }
  # Immagine già scaricata in una build precedente: riuso fonte e licenza senza chiedere nulla a Commons.
  $prev = $oldWorks[$w.id]
  if (-not $Force -and (Test-Path $dest) -and $prev -and $prev.image -and $prev.image.sourceUrl) {
    $size = Get-JpegSize $dest
    $worksOut += [ordered]@{
      id = $w.id; artist = $w.artist; movement = $movement
      title = $title; year = $year; technique = $technique; museum = $museum
      wikidata = $w.wikidata
      image = [ordered]@{
        src = "img/works/$($w.id).jpg"; w = $size.w; h = $size.h
        source = $prev.image.source; sourceUrl = $prev.image.sourceUrl; license = $prev.image.license
      }
    }
    continue
  }
  # Immagine: copia di pubblico dominio da WikiArt, Art Institute of Chicago, Met, altrimenti Commons.
  if ($w.pd) {
    $ii = [pscustomobject]@{ url = $w.pd.url; thumburl = $null; descriptionurl = $w.pd.page }
    $source = 'WikiArt'; $licenseOut = 'Pubblico dominio'
  } elseif ($w.manual) {
    # Nessun download: si usa il file messo a mano in tools/manuali/<id>.jpg (o .jpeg/.png).
    $local = Get-ChildItem -Path $manualDir -Filter "$($w.id).*" -ErrorAction SilentlyContinue |
      Where-Object { $_.Extension -match '^\.(jpe?g|png)$' } | Select-Object -First 1
    if (-not $local) { Warn "Opera $($w.id): immagine da scaricare a mano (tools/scarica-a-mano.html), esclusa"; continue }
    $ii = [pscustomobject]@{ url = $null; thumburl = $null; local = $local.FullName
      descriptionurl = 'https://commons.wikimedia.org/wiki/File:' + [Uri]::EscapeDataString(($w.manual -replace ' ', '_')) }
    $source = 'Wikimedia Commons'; $licenseOut = 'Pubblico dominio'
  } elseif ($w.aic) {
    try { $aic = Get-Json "https://api.artic.edu/api/v1/artworks/$($w.aic)?fields=image_id,is_public_domain" }
    catch { Warn "Opera $($w.id): scheda dell'Art Institute non disponibile ($($_.Exception.Message)), esclusa"; continue }
    if (-not $aic.data.is_public_domain -or -not $aic.data.image_id) { Warn "Opera $($w.id): l'Art Institute non la dà come pubblico dominio, esclusa"; continue }
    $ii = [pscustomobject]@{ url = "https://www.artic.edu/iiif/2/$($aic.data.image_id)/full/1686,/0/default.jpg"; thumburl = $null; descriptionurl = "https://www.artic.edu/artworks/$($w.aic)" }
    $source = 'Art Institute of Chicago'; $licenseOut = 'CC0'
  } elseif ($met) {
    $ii = [pscustomobject]@{ url = $met.primaryImage; thumburl = $null; descriptionurl = $met.objectURL }
    $source = 'The Met Open Access'; $licenseOut = 'CC0'
  } else {
    $source = 'Wikimedia Commons'; $licenseOut = 'Pubblico dominio'
    $file = $commonsFile[$w.id]
    if (-not $file) { Warn "Opera $($w.id): nessuna immagine"; continue }
    $ii = $commonsInfo[$file]
    if (-not $ii) { Warn "Opera $($w.id): file Commons '$file' non trovato"; continue }
    $license = $ii.extmetadata.LicenseShortName.value
    if ($license -notmatch '(?i)public domain|^PD|CC0') { Warn "Opera $($w.id): licenza non chiara ('$license'), esclusa"; continue }
    if ([Math]::Max([int]$ii.width, [int]$ii.height) -lt 800) { Warn "Opera $($w.id): immagine piccola ($($ii.width)x$($ii.height))" }
  }

  if ($ii.local) {
    $size = Save-ResizedJpeg $ii.local $dest
  } elseif ($Force -or -not (Test-Path $dest)) {
    $dl = $ii.thumburl; if (-not $dl) { $dl = $ii.url }
    # L'originale come riserva solo se è un JPEG o PNG non enorme (va poi ridotto in memoria).
    $alt = $null
    if ($ii.thumburl -and $ii.mime -match 'jpeg|png' -and [long]$ii.size -le 15MB -and ([long]$ii.width * [long]$ii.height) -le 80000000) { $alt = $ii.url }
    $tmp = Join-Path $tmpDir "$($w.id).src"
    # Un file che non arriva non ferma la build: l'opera resta fuori e la prossima volta si riprova.
    try { Save-Download $dl $tmp $alt $tries; $failStreak = 0 }
    catch {
      $failStreak++
      if ($failStreak -ge 8) { throw "Problema sistematico: 8 download falliti di fila (ultimo: $($_.Exception.Message))" }
      if ($pass -eq 1) { Write-Host "  (saltata, la riprovo alla fine: $($_.Exception.Message))" -ForegroundColor DarkGray; $later.Add($w) }
      else { Warn "Opera $($w.id): $($_.Exception.Message), esclusa" }
      continue
    }
    $size = Save-ResizedJpeg $tmp $dest
    Remove-Item $tmp
  } else { $size = Get-JpegSize $dest }

  $worksOut += [ordered]@{
    id = $w.id; artist = $w.artist; movement = $movement
    title = $title; year = $year; technique = $technique; museum = $museum
    wikidata = $w.wikidata
    image = [ordered]@{
      src = "img/works/$($w.id).jpg"; w = $size.w; h = $size.h
      source = $source; sourceUrl = $ii.descriptionurl; license = $licenseOut
    }
  }
}
if ($later.Count -eq 0 -or $pass -eq 2) { break }
Write-Host "Riprovo $($later.Count) opere saltate: $(@($later | ForEach-Object { $_.id }) -join ', ')"
$todo = @($later); $pass = 2; $failStreak = 0
}

# Restano fuori gli artisti senza opere e i movimenti vuoti (per esempio con -NoDownload).
$withWorks = @($worksOut | ForEach-Object { $_.artist } | Select-Object -Unique)
$artistsOut = @($artistsOut | Where-Object { $withWorks -contains $_.id })
foreach ($a in $artistsOut) { $a.confusedWith = @($a.confusedWith | Where-Object { $withWorks -contains $_ }) }
$movWithWorks = @($worksOut | ForEach-Object { $_.movement } | Select-Object -Unique)
$movementsOut = @($curated.movements | Where-Object { $movWithWorks -contains $_.id })

# Controllo: ogni movimento deve avere almeno 4 artisti con opere (servono 3 distrattori).
foreach ($m in $movementsOut) {
  $n = @($artistsOut | Where-Object { $_.movement -eq $m.id }).Count
  if ($n -lt 4) { Warn "Movimento $($m.id): solo $n artisti (ne servono almeno 4)" }
}

# ---------------------------------------------------------------- scrittura
$catalog = [ordered]@{
  version = 1
  generated = (Get-Date -Format 'yyyy-MM-dd')
  movements = @($movementsOut | ForEach-Object { [ordered]@{ id = $_.id; name = $_.name; period = $_.period; order = $_.order } })
  artists = $artistsOut
  works = $worksOut
}
$json = $catalog | ConvertTo-Json -Depth 8
$utf8 = New-Object System.Text.UTF8Encoding $false
[IO.File]::WriteAllText((Join-Path $dataDir 'catalog.json'), $json, $utf8)

$report = @("Catalogo generato il $(Get-Date -Format 'yyyy-MM-dd HH:mm')", "Opere: $($worksOut.Count)  Artisti: $($artistsOut.Count)", '', 'Avvisi:') + $warnings
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'build-report.txt'), ($report -join "`r`n"), $utf8)

Write-Host ""
Write-Host "Fatto: $($worksOut.Count) opere, $($artistsOut.Count) artisti, $($warnings.Count) avvisi (tools\build-report.txt)."
