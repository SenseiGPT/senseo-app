$ErrorActionPreference = 'Stop'
$desktopRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$backendRoot = [IO.Path]::GetFullPath((Join-Path $desktopRoot '../backend'))
$runtimeRoot = [IO.Path]::GetFullPath((Join-Path $desktopRoot '.native-runtime'))
if ([string]::IsNullOrWhiteSpace($env:JAVA_HOME)) { throw 'JAVA_HOME must point to a Windows JDK 17.' }
$jdkRoot = [IO.Path]::GetFullPath($env:JAVA_HOME)
$release = Get-Content -LiteralPath (Join-Path $jdkRoot 'release') -Raw
if ($release -notmatch 'JAVA_VERSION="17\.' -or $release -notmatch 'OS_ARCH="x86_64"') { throw 'Use a Windows x64 JDK 17 to build this runtime.' }
Push-Location $backendRoot
try {
    & mvn -q -DskipTests clean package
    if ($LASTEXITCODE -ne 0) { throw 'Standalone backend build failed.' }
} finally { Pop-Location }
# Delete only this generated build directory; never an installation or user data.
if ($runtimeRoot -ne (Join-Path $desktopRoot '.native-runtime')) { throw 'Invalid runtime build directory.' }
if (Test-Path -LiteralPath $runtimeRoot) {
    if ((Get-Item -LiteralPath $runtimeRoot).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Runtime build directory cannot be a link.' }
    Remove-Item -LiteralPath $runtimeRoot -Recurse -Force
}
$localRoot = Join-Path $runtimeRoot 'local'
New-Item -ItemType Directory -Path $localRoot -Force | Out-Null
$javaRoot = Join-Path $localRoot 'java'
& (Join-Path $jdkRoot 'bin/jlink.exe') --module-path (Join-Path $jdkRoot 'jmods') --add-modules 'java.base,java.desktop,java.sql,java.naming,java.management,java.instrument,java.net.http,java.security.jgss,jdk.crypto.ec,jdk.crypto.mscapi,jdk.unsupported,jdk.zipfs,jdk.localedata' --strip-debug --compress=2 --no-header-files --no-man-pages --output $javaRoot
if ($LASTEXITCODE -ne 0) { throw 'Bundled Java runtime creation failed.' }
$jar = Join-Path $localRoot 'manager.jar'
Copy-Item -LiteralPath (Join-Path $backendRoot 'target/manager-1.0.0-SNAPSHOT.jar') -Destination $jar
$hashAlgorithm = [Security.Cryptography.SHA256]::Create()
$jarStream = [IO.File]::OpenRead($jar)
try { $jarHash = [BitConverter]::ToString($hashAlgorithm.ComputeHash($jarStream)).Replace('-', '') }
finally { $jarStream.Dispose(); $hashAlgorithm.Dispose() }
$manifest = [ordered]@{ format = 1; backendSha256 = $jarHash; javaRelease = $release.Trim(); builtAt = [DateTime]::UtcNow.ToString('o') }
[IO.File]::WriteAllText((Join-Path $localRoot 'runtime-manifest.json'), ($manifest | ConvertTo-Json), (New-Object Text.UTF8Encoding($false)))
Write-Output "Prepared standalone backend and Java in $localRoot"
