param([ValidateSet('patch', 'minor', 'major', 'current')][string]$Bump = 'patch')
$ErrorActionPreference = 'Stop'
$releaseRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$releaseDesktop = Join-Path $releaseRoot 'desktop'
$releaseLock = $null
$releaseVersionChanged = $false

function Find-ReleaseCommand([string]$Name) {
    $releaseCommand = Get-Command -Name $Name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $releaseCommand) { throw "Cannot find $Name. Install the developer prerequisites and make them available in PATH, then reopen this window." }
    return $releaseCommand.Source
}
function Invoke-ReleaseStep([string]$Label, [string]$Program, [string[]]$CommandArguments) {
    Write-Host ""
    Write-Host $Label -ForegroundColor Cyan
    & $Program @CommandArguments
    if ($LASTEXITCODE -ne 0) { throw "$Label failed (exit code $LASTEXITCODE)." }
}

Push-Location $releaseRoot
try {
    Write-Host 'Dojo developer release builder' -ForegroundColor Cyan
    Write-Host 'Builds an installer for distribution. The trainer does not run this script.'
    try { $releaseLock = [IO.File]::Open((Join-Path $releaseDesktop '.release-build.lock'), [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None) }
    catch { throw 'Another release build is running, or the project folder is not writable. Wait for it to finish before retrying.' }
    $releaseNode = Find-ReleaseCommand 'node.exe'
    $releaseNpm = Find-ReleaseCommand 'npm.cmd'
    $releaseMaven = Find-ReleaseCommand 'mvn.cmd'
    if ([string]::IsNullOrWhiteSpace($env:JAVA_HOME)) { throw 'Set JAVA_HOME to your Windows x64 JDK 17, then reopen this window.' }
    $releaseJdkInfo = Join-Path $env:JAVA_HOME 'release'
    if (-not (Test-Path -LiteralPath $releaseJdkInfo)) { throw 'JAVA_HOME does not point to a JDK. Configure a Windows x64 JDK 17.' }
    $releaseJava = Get-Content -LiteralPath $releaseJdkInfo -Raw
    if ($releaseJava -notmatch 'JAVA_VERSION="17\.' -or $releaseJava -notmatch 'OS_ARCH="x86_64"') { throw 'Use a Windows x64 JDK 17 for this project.' }
    $releaseNodeVersion = & $releaseNode --version
    if ($LASTEXITCODE -ne 0 -or [int]($releaseNodeVersion.TrimStart('v').Split('.')[0]) -lt 22) { throw 'Use Node.js 22 or newer.' }

    # Use the version in the manifests, not a stale terminal override.
    Remove-Item Env:DOJO_APP_VERSION -ErrorAction SilentlyContinue
    Invoke-ReleaseStep '1/7 - Verify backend' $releaseMaven @('--file', 'backend/pom.xml', 'clean', 'verify')
    Set-Location -LiteralPath $releaseDesktop
    Invoke-ReleaseStep '2/7 - Install locked desktop dependencies' $releaseNpm @('ci', '--no-audit', '--no-fund')
    Invoke-ReleaseStep '3/7 - Check frontend types' $releaseNpm @('run', 'typecheck')
    Invoke-ReleaseStep '4/7 - Test desktop code' $releaseNpm @('test')
    if ($Bump -ne 'current') {
        Invoke-ReleaseStep "5/7 - Increment $Bump version" $releaseNpm @('version', $Bump, '--no-git-tag-version')
        $releaseVersionChanged = $true
    } else { Write-Host '5/7 - Keep the current version' -ForegroundColor Cyan }
    $releaseVersion = (Get-Content -LiteralPath (Join-Path $releaseDesktop 'package.json') -Raw | ConvertFrom-Json).version
    Invoke-ReleaseStep "6/7 - Build frontend, backend, Java runtime and installer $releaseVersion" $releaseNpm @('run', 'dist:local')
    Invoke-ReleaseStep '7/7 - Verify the packaged app in a separate test profile' $releaseNpm @('run', 'test:local-package')

    Write-Host ""
    Write-Host "READY: Dojo $releaseVersion" -ForegroundColor Green
    Write-Host ('Output: ' + (Join-Path $releaseDesktop 'release/standalone-preview'))
    Write-Host "Next: commit/push your source changes and create GitHub Release v$releaseVersion."
    Write-Host 'Upload the matching .exe, .exe.blockmap and latest.yml. Mark it Latest and publish.'
    Write-Host 'The installed app checks for updates automatically; the trainer sees the update notification.'
    Write-Host 'This script has not committed, pushed, published or installed anything.'
} catch {
    Write-Host ""
    Write-Host ('RELEASE FAILED: ' + $_.Exception.Message) -ForegroundColor Red
    if ($releaseVersionChanged) { Write-Host 'The version was already increased. Retry with: release.bat current' -ForegroundColor Yellow }
    Write-Host 'Fix the error shown above before publishing any files.'
    exit 1
} finally {
    if ($null -ne $releaseLock) { $releaseLock.Dispose() }
    Pop-Location
}
