$ErrorActionPreference = "Continue"
$pgCtl = "C:\Users\omarm\.gemini\antigravity\brain\0c638420-58e7-4f04-a1a2-e85394836adb\scratch\pg16\node_modules\@embedded-postgres\windows-x64\native\bin\pg_ctl.exe"
$pgData = "C:\Users\omarm\.gemini\antigravity\brain\0c638420-58e7-4f04-a1a2-e85394836adb\scratch\pg16_data"
$pgLog = "C:\Users\omarm\.gemini\antigravity\brain\0c638420-58e7-4f04-a1a2-e85394836adb\scratch\pg16_logfile.log"

$pgStarted = $false
if (Test-Path $pgCtl) {
    Write-Host "Starting embedded PostgreSQL 16 daemon..."
    & $pgCtl -D $pgData -l $pgLog -w start
    if ($LASTEXITCODE -eq 0) {
        $pgStarted = $true
    }
}

$testExit = 0
try {
    Write-Host "Running Edclipse 7.0 Phase 2 test suite..."
    npx.cmd tsx scripts/test_edclipse_7_0_phase_2.ts
    $testExit = $LASTEXITCODE
} finally {
    if ($pgStarted) {
        Write-Host "Stopping embedded PostgreSQL 16 daemon..."
        & $pgCtl -D $pgData -w stop
    }
}

exit $testExit
