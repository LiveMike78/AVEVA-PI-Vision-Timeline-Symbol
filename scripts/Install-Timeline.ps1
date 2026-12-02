<#
.SYNOPSIS
    Copies the Timeline symbol into a PI Vision installation (or removes it).
.PARAMETER PIVisionPath
    PI Vision installation folder. Defaults to C:\Program Files\PIPC\PIVision.
.PARAMETER Uninstall
    Remove the symbol files instead of installing them.
.EXAMPLE
    .\Install-Timeline.ps1 -PIVisionPath 'D:\PIVision' -WhatIf
#>
[CmdletBinding(SupportsShouldProcess)]
param(
    [string]$PIVisionPath = 'C:\Program Files\PIPC\PIVision',
    [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'

$symbols = Join-Path $PIVisionPath 'Scripts\app\editor\symbols'
if (-not (Test-Path $symbols)) {
    throw "Could not find '$symbols'. Check -PIVisionPath."
}

$ext   = Join-Path $symbols 'ext'
$icons = Join-Path $ext 'icons'
$src   = Join-Path $PSScriptRoot '..\src\ext'

$files = 'sym-timeline.js', 'sym-timeline-template.html', 'sym-timeline-config.html', 'sym-timeline.css'

if ($Uninstall) {
    foreach ($f in $files) {
        $p = Join-Path $ext $f
        if (Test-Path $p) { if ($PSCmdlet.ShouldProcess($p, 'Remove')) { Remove-Item $p } }
    }
    $icon = Join-Path $icons 'sym-timeline.png'
    if (Test-Path $icon) { if ($PSCmdlet.ShouldProcess($icon, 'Remove')) { Remove-Item $icon } }
    Write-Host 'Timeline symbol removed.'
    return
}

foreach ($d in $ext, $icons) {
    if (-not (Test-Path $d)) {
        if ($PSCmdlet.ShouldProcess($d, 'Create folder')) { New-Item -ItemType Directory -Path $d | Out-Null }
    }
}
foreach ($f in $files) {
    if ($PSCmdlet.ShouldProcess((Join-Path $ext $f), 'Copy')) { Copy-Item (Join-Path $src $f) $ext -Force }
}
if ($PSCmdlet.ShouldProcess((Join-Path $icons 'sym-timeline.png'), 'Copy')) {
    Copy-Item (Join-Path $src 'icons\sym-timeline.png') $icons -Force
}
Write-Host 'Timeline symbol installed. Reload PI Vision in the browser (Ctrl+F5).'
