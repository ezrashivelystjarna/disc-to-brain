# SPDX-License-Identifier: Apache-2.0
# Limit this process (and the Chrome it starts) to 4 logical processors, then run the test.
$p = Get-Process -Id $PID
$p.ProcessorAffinity = [IntPtr]15
$env:D2B_FOUR_CORE = "1"
Set-Location (Join-Path $PSScriptRoot "..")
node build.mjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node tests/e2e.mjs
exit $LASTEXITCODE
