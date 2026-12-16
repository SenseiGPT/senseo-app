param(
    [Parameter(Mandatory=$true)][string]$SourceEnv,
    [Parameter(Mandatory=$true)][string]$Schema,
    [Parameter(Mandatory=$true)][Guid]$OwnerId,
    [Parameter(Mandatory=$true)][Guid]$CoachId,
    [Parameter(Mandatory=$true)][string]$Destination,
    [Parameter(Mandatory=$true)][string]$RecoveryKeyPath,
    [Parameter(Mandatory=$true)][string]$Username
)
$ErrorActionPreference = 'Stop'
$secret = Read-Host 'New password for the local owner (at least 12 characters)' -AsSecureString
$address = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
try {
    $settings = [ordered]@{
        sourceEnv = [IO.Path]::GetFullPath($SourceEnv)
        schema = $Schema; ownerId = $OwnerId.ToString(); coachId = $CoachId.ToString()
        destination = [IO.Path]::GetFullPath($Destination)
        recoveryKeyPath = [IO.Path]::GetFullPath($RecoveryKeyPath)
        username = $Username
        password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($address)
    }
    # Credentials travel through inherited stdin, never command-line arguments/files.
    $settings | ConvertTo-Json -Compress | & node (Join-Path $PSScriptRoot 'export-legacy.cjs')
    if ($LASTEXITCODE -ne 0) { throw 'Legacy conversion failed. The source database was not changed.' }
} finally {
    if ($settings) { $settings.password = $null }
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($address)
}
