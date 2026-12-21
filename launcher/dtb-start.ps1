# SPDX-License-Identifier: Apache-2.0
# Disc to Brain launcher logic. Started by "Start Here (Windows).cmd".
# For education and display only. Not a medical device. Not for diagnosis or treatment.
# Test-only switches (never needed by a person): DTB_DISC, DTB_DOCKER, DTB_OUT_ROOT, DTB_HOME,
# DTB_WEIGHTS_DIR, DTB_NO_OPEN, DTB_PICK_CANCEL, DTB_FAKE_FREE_BYTES, DTB_IMAGE, DTB_WALKTHROUGH_URL.
$ErrorActionPreference = 'Continue'
$NOTICE = 'For education and display only. Not a medical device. Not for diagnosis or treatment.'
$root = Split-Path -Parent $PSScriptRoot
$MIN_DOCKER_MEMORY = 6500000000   # bytes Docker must be allowed to use (the run itself is capped at 6 GB)

function Say($t) { Write-Host $t }

# Native programs write progress to stderr, which PowerShell wraps as error records; show only their text.
function Plain($r) {
    if ($r -is [System.Management.Automation.ErrorRecord]) { return $r.Exception.Message }
    return "$r"
}

function Open-Target($target) {
    if ($env:DTB_NO_OPEN) { Say "OPEN: $target"; return }
    Start-Process $target
}

function Open-Walkthrough($step) {
    $base = $env:DTB_WALKTHROUGH_URL
    if (-not $base) { $base = ([System.Uri](Join-Path $root 'walkthrough\index.html')).AbsoluteUri }
    Open-Target "$base#$step"
}

function Stop-With($id, $text, $step) {
    Say ''
    Say "[$id] $text"
    if ($step) { Say 'A step-by-step page is opening to help.'; Open-Walkthrough $step }
    Say ''
    Say $NOTICE
    exit 1
}

function Test-SyncedPath($p) {
    return [bool]($p -match '(?i)[\\/](OneDrive[^\\/]*|iCloudDrive|iCloud Drive)([\\/]|$)')
}

function Free-Bytes($path) {
    if ($env:DTB_FAKE_FREE_BYTES) { return [int64]$env:DTB_FAKE_FREE_BYTES }
    $d = New-Object System.IO.DriveInfo ((Split-Path -Qualifier $path))
    return $d.AvailableFreeSpace
}

Say 'Checking that everything is ready...'

# 1. Docker installed?
$docker = if ($env:DTB_DOCKER) { $env:DTB_DOCKER } else { 'docker' }
if (-not (Get-Command $docker -ErrorAction SilentlyContinue)) {
    Stop-With 'E01' 'Docker Desktop isn''t installed on this computer yet. It''s a free program, and this tool runs inside it. The walkthrough shows how to install it. Then double-click this file again.' 'install-docker'
}

# 2. Docker running, and enough memory?
$memText = & $docker info --format '{{.MemTotal}}' 2>$null
if ($LASTEXITCODE -ne 0) {
    Stop-With 'E02' 'Docker Desktop is installed but not running. Open it from the Start menu, wait until the bottom-left corner says Engine running, then double-click this file again.' 'start-docker'
}
$mem = 0
[void][int64]::TryParse(("$memText").Trim(), [ref]$mem)
if ($mem -gt 0 -and $mem -lt $MIN_DOCKER_MEMORY) {
    Stop-With 'E05' ("Docker is only allowed {0:N1} GB of memory, and this tool needs about 6 GB. The walkthrough shows how to give Docker more. Close other programs and try again." -f ($mem / 1GB)) 'more-memory'
}

# 3. Which folder holds the disc?
$disc = $env:DTB_DISC
if (-not $disc) {
    if ($env:DTB_PICK_CANCEL) { $disc = $null }
    else {
        Add-Type -AssemblyName System.Windows.Forms
        $dlg = New-Object System.Windows.Forms.FolderBrowserDialog
        $dlg.Description = 'Choose the folder or drive that holds your MRI disc.'
        if ($dlg.ShowDialog() -eq 'OK') { $disc = $dlg.SelectedPath }
    }
}
if (-not $disc) {
    Say ''
    Say '[I01] No folder was picked, so nothing happened. Double-click this file to try again.'
    Say ''
    Say $NOTICE
    exit 1
}
if (-not (Test-Path -LiteralPath $disc)) {
    Stop-With 'E03' 'That folder couldn''t be found. Double-click this file and pick the disc folder again.' 'no-dicom'
}

# 4. Where do the results go? A normal local folder, never a cloud-synced one.
$stamp = Get-Date -Format 'yyyy-MM-dd-HHmm'
$home_ = if ($env:DTB_HOME) { $env:DTB_HOME } else { $env:USERPROFILE }
if ($env:DTB_OUT_ROOT) {
    $outRoot = $env:DTB_OUT_ROOT
    if (Test-SyncedPath $outRoot) {
        Say "[W01] The results folder ($outRoot) looks like it backs up to the cloud (OneDrive or iCloud), which would upload your scan. Pick a different folder to keep it on this computer only."
    }
} else {
    $outRoot = Join-Path $home_ 'Disc to Brain'
    if (Test-SyncedPath $outRoot) {
        $outRoot = Join-Path $env:LOCALAPPDATA 'Disc to Brain'
        Say "[W01] Your personal folder backs up to the cloud (OneDrive or iCloud), so the results are going to $outRoot instead. That keeps your scan on this computer."
    }
}
$out = Join-Path $outRoot $stamp
$n = 1
while (Test-Path -LiteralPath $out) { $n++; $out = Join-Path $outRoot "$stamp-$n" }

# 5. Enough room for a copy of the disc?
$bytes = (Get-ChildItem -LiteralPath $disc -Recurse -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
if (-not $bytes) { $bytes = 0 }
New-Item -ItemType Directory -Force -Path $outRoot -ErrorAction SilentlyContinue | Out-Null
$free = Free-Bytes $outRoot
if ($free -lt ($bytes + 300MB)) {
    Stop-With 'E06' ("There isn't enough free space on this computer. It needs about {0:N1} GB and {1:N1} GB is free. Free up some space and try again." -f (($bytes + 300MB) / 1GB), ($free / 1GB)) 'disk-space'
}
Say "Copying your disc to $out ..."
try {
    New-Item -ItemType Directory -Force -Path $out | Out-Null
    Copy-Item -LiteralPath $disc -Destination (Join-Path $out 'disc') -Recurse -Force -ErrorAction Stop
} catch {
    Stop-With 'E06' 'The disc couldn''t be copied. Either the computer is out of space or the disc can''t be read. Free up some space, check the disc and try again.' 'disk-space'
}

# 6. The program image: already here, or downloaded, or loaded from a file, or built.
$image = 'dtb-p3-pipeline:latest'; $pull = ''
$cfg = Join-Path $PSScriptRoot 'image.cfg'
if (Test-Path $cfg) {
    foreach ($line in Get-Content $cfg) {
        if ($line -match '^image=(.+)$') { $image = $Matches[1].Trim() }
        if ($line -match '^pull=(.*)$') { $pull = $Matches[1].Trim() }
    }
}
if ($env:DTB_IMAGE) { $image = $env:DTB_IMAGE }
& $docker image inspect $image *> $null
if ($LASTEXITCODE -ne 0) {
    Say 'Getting the program ready. This only happens the first time and can take several minutes...'
    $tar = Join-Path $root 'image\disc-to-brain-image.tar'
    if ($pull) { & $docker pull -q $pull 2>&1 | Out-Null; if ($LASTEXITCODE -eq 0 -and $pull -ne $image) { & $docker tag $pull $image 2>&1 | Out-Null } }
    & $docker image inspect $image *> $null
    if ($LASTEXITCODE -ne 0) {  # download failed or no registry: use a saved copy, or build it here
        if (Test-Path $tar) { & $docker load -q -i $tar 2>&1 | Out-Null }
        elseif (Test-Path (Join-Path $root 'Dockerfile')) { & $docker build -q -t $image $root 2>&1 | Out-Null }
    }
    & $docker image inspect $image *> $null
    if ($LASTEXITCODE -ne 0) {
        Stop-With 'E09' 'The program couldn''t be set up. Check your internet connection and that Docker is running, then try again.' $null
    }
}

# 7. The brain model: downloaded once, by a step that never sees your scan.
$weights = if ($env:DTB_WEIGHTS_DIR) { $env:DTB_WEIGHTS_DIR } else { Join-Path $env:LOCALAPPDATA 'DiscToBrain\weights' }
New-Item -ItemType Directory -Force -Path $weights | Out-Null
if (-not (Test-Path (Join-Path $weights 'synthseg_model_weights.pth'))) {
    Say 'Downloading the brain model (about 53 MB, first time only). Your scan is not involved in this step.'
    & $docker run --rm -v "${weights}:/weights" $image fetch 2>&1 | ForEach-Object { $l = Plain $_; if ($l.Trim()) { Say "  $l" } }
    if ($LASTEXITCODE -ne 0) {
        Stop-With 'E07' 'The brain model couldn''t be downloaded. Check that you''re online, then double-click this file again.' $null
    }
}

# 8. Label the brain, with no network and a 6 GB memory limit.
Say ''
Say 'Labelling your brain. This usually takes 2 to 15 minutes, so leave this window open and go do something else.'
$logDir = Join-Path $env:LOCALAPPDATA 'DiscToBrain'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$rawLog = Join-Path $logDir 'last-run-log.txt'
$swallow = $false
$args_ = @('run', '--rm', '--network', 'none', '--memory=6g', '--memory-swap=6g',
           '-v', "$(Join-Path $out 'disc'):/in:ro", '-v', "${weights}:/weights:ro", '-v', "${out}:/out",
           $image, 'process', '--threads', '4')
& $docker @args_ 2>&1 | ForEach-Object {
    $l = Plain $_
    if (-not $l.Trim()) { return }
    Add-Content -LiteralPath $rawLog -Value $l
    if ($l -match '^Traceback') { $swallow = $true }
    if (-not $swallow -and $l -notmatch '^(TIMING|MEASURE|Done: /out)' -and $l -notmatch '^\s*File ".*", line') { Say "  $l" }
}
$code = $LASTEXITCODE
switch ($code) {
    0 { }
    4 { Stop-With 'E03' 'No scan images were found in that folder. Pick the folder that holds what was on the disc (it usually has a file called DICOMDIR), then try again.' 'no-dicom' }
    5 { Stop-With 'E04' 'The disc has no 3D T1 brain scan, and this tool needs one. Plenty of hospital discs hold only flat (2D) scans. The list above shows what''s on yours, and the walkthrough explains what to ask the hospital for.' 'no-3d-t1' }
    6 { Stop-With 'E06' 'The computer ran out of space while saving the results. Free up some space and try again.' 'disk-space' }
    { $_ -in 7, 137 } { Stop-With 'E05' 'The computer ran out of memory while labelling the brain. Close other programs, give Docker more memory (the walkthrough shows how) and try again.' 'more-memory' }
    3 { Stop-With 'E08' 'This scan couldn''t be labelled. The reason is just above.' $null }
    default { Stop-With 'E09' 'Something unexpected stopped the run. Try again, and if it keeps happening, restart the computer and Docker Desktop first.' $null }
}
if (-not (Test-Path (Join-Path $out 'labels.nii.gz'))) {
    Stop-With 'E09' 'Something unexpected stopped the run before the results file was made. Try again.' $null
}

Say ''
Say "Done. Your results are in: $out"
Say 'Next, open the Brain Explorer at https://brain.tools.ezrashively.com and drag labels.nii.gz onto it. Nothing is uploaded.'
Say 'Odd shapes usually mean the software struggled with your scan, not that something is wrong. If you are worried about your health, talk to your doctor.'
Say $NOTICE
Open-Target $out
exit 0
