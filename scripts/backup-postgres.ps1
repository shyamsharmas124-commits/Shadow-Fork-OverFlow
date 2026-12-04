[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidateNotNullOrEmpty()]
  [string]$BackupDirectory
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw "Docker CLI was not found. Install Docker Desktop and start the Compose stack first."
}

if (-not (Test-Path -LiteralPath $BackupDirectory -PathType Container)) {
  throw "Backup directory must already exist: $BackupDirectory"
}

$resolvedBackupDirectory = (Resolve-Path -LiteralPath $BackupDirectory).Path
$backupName = "durable-{0}-{1}.dump" -f (Get-Date).ToUniversalTime().ToString("yyyyMMdd-HHmmss"), ([guid]::NewGuid().ToString("N"))
$containerBackupPath = "/tmp/$backupName"
$destinationPath = Join-Path $resolvedBackupDirectory $backupName
$backupCopied = $false

try {
  & docker compose exec -T postgres pg_dump -Fc -U postgres -d durable -f $containerBackupPath
  if ($LASTEXITCODE -ne 0) {
    throw "pg_dump failed with exit code $LASTEXITCODE."
  }

  & docker compose exec -T postgres pg_restore --list $containerBackupPath *> $null
  if ($LASTEXITCODE -ne 0) {
    throw "The generated PostgreSQL archive could not be verified."
  }

  & docker compose cp "postgres:$containerBackupPath" $destinationPath
  if ($LASTEXITCODE -ne 0) {
    throw "Copying the PostgreSQL archive from the container failed with exit code $LASTEXITCODE."
  }
  $backupFile = Get-Item -LiteralPath $destinationPath
  if ($backupFile.Length -le 0) {
    throw "The copied backup is empty: $destinationPath"
  }
  $backupCopied = $true

  [pscustomobject]@{
    BackupPath = $backupFile.FullName
    SizeBytes  = $backupFile.Length
  }
}
finally {
  & docker compose exec -T postgres rm -f -- $containerBackupPath *> $null
  if (-not $backupCopied -and (Test-Path -LiteralPath $destinationPath -PathType Leaf)) {
    Remove-Item -LiteralPath $destinationPath -Force
  }
}
