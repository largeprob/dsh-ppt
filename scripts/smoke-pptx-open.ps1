#!/usr/bin/env pwsh
# Opens a .pptx with the installed PowerPoint and reports what it actually contains.
#
# Why: OpenXmlValidator and verify-pptx.mjs both pass files that PowerPoint still refuses to open
# (it reports "有问题 / PowerPoint 可尝试修复"). Opening the file is the only real acceptance test, so
# this script is the last gate before shipping an export change.
#
#   pwsh scripts/smoke-pptx-open.ps1 -Path <file.pptx> [-ExpectCharts 7] [-ExpectSlides 4]
#        [-ExpectAnimations 20] [-ExpectTransitions 20] [-ExpectMedia 1]
#
# Requires Windows + PowerPoint. Exits 0 when the file opens and the expectations match, 1 otherwise.
param(
    [Parameter(Mandatory = $true)][string]$Path,
    [int]$ExpectCharts = -1,
    [int]$ExpectSlides = -1,
    [int]$ExpectAnimations = -1,
    [int]$ExpectTransitions = -1,
    [int]$ExpectMedia = -1
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $Path)) {
    Write-Error "not found: $Path"
    exit 1
}

$app = $null
$presentation = $null
$failed = $false
try {
    $app = New-Object -ComObject PowerPoint.Application
    # ppAlertsNone: a damaged file must fail here instead of blocking on the repair dialog.
    try { $app.DisplayAlerts = 1 } catch {}
    try { $app.Visible = -1 } catch {}

    $presentation = $app.Presentations.Open((Resolve-Path -LiteralPath $Path).Path, $true, $false, $false)

    $charts = 0
    $animations = 0
    $transitions = 0
    $media = 0
    $lines = @()
    for ($i = 1; $i -le $presentation.Slides.Count; $i++) {
        $slide = $presentation.Slides.Item($i)
        $slideCharts = 0
        $slideMedia = 0
        for ($j = 1; $j -le $slide.Shapes.Count; $j++) {
            $shape = $slide.Shapes.Item($j)
            if ($shape.HasChart -eq -1) { $slideCharts++ }
            try { if ($shape.Type -eq 16) { $slideMedia++ } } catch {}
        }
        $slideAnimations = 0
        try { $slideAnimations = $slide.TimeLine.MainSequence.Count } catch {}
        $hasTransition = $false
        try { $hasTransition = ($slide.SlideShowTransition.EntryEffect -ne 0) } catch {}
        if ($hasTransition) { $transitions++ }
        $charts += $slideCharts
        $animations += $slideAnimations
        $media += $slideMedia
        $lines += "slide ${i}: shapes=$($slide.Shapes.Count) charts=$slideCharts media=$slideMedia animations=$slideAnimations transition=$hasTransition"
    }

    Write-Host "OK  $(Split-Path -Leaf $Path)  slides=$($presentation.Slides.Count) charts=$charts animations=$animations transitions=$transitions media=$media"
    $lines | ForEach-Object { Write-Host "    $_" }

    if ($ExpectSlides -ge 0 -and $presentation.Slides.Count -ne $ExpectSlides) {
        Write-Host "FAIL expected $ExpectSlides slide(s)"
        $failed = $true
    }

    if ($ExpectCharts -ge 0 -and $charts -ne $ExpectCharts) {
        Write-Host "FAIL expected $ExpectCharts chart(s)"
        $failed = $true
    }

    if ($ExpectAnimations -ge 0 -and $animations -ne $ExpectAnimations) {
        Write-Host "FAIL expected $ExpectAnimations animation(s)"
        $failed = $true
    }

    if ($ExpectTransitions -ge 0 -and $transitions -ne $ExpectTransitions) {
        Write-Host "FAIL expected $ExpectTransitions transition(s)"
        $failed = $true
    }

    if ($ExpectMedia -ge 0 -and $media -ne $ExpectMedia) {
        Write-Host "FAIL expected $ExpectMedia media shape(s)"
        $failed = $true
    }
} catch {
    Write-Host "FAIL $(Split-Path -Leaf $Path): $($_.Exception.Message)"
    $failed = $true
} finally {
    if ($presentation) { try { $presentation.Close() } catch {} }
    if ($app) { try { $app.Quit() } catch {} }
}

exit ($(if ($failed) { 1 } else { 0 }))
