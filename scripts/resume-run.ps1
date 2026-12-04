[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [guid]$RunId,

  [ValidateNotNullOrEmpty()]
  [string]$ApiBaseUrl = "http://127.0.0.1:3000"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..")).Path
$envFile = Join-Path $repoRoot ".env"
if (-not (Test-Path -LiteralPath $envFile -PathType Leaf)) {
  throw "Missing .env file. Configure API_TOKEN before resuming a run."
}

$apiTokenLine = [System.IO.File]::ReadAllLines($envFile) |
  Where-Object { $_ -match '^API_TOKEN=(.*)$' } |
  Select-Object -Last 1
$apiToken = if ($apiTokenLine) {
  $apiTokenLine.Substring('API_TOKEN='.Length).Trim()
} else {
  ""
}
if ([string]::IsNullOrWhiteSpace($apiToken)) {
  throw "API_TOKEN is empty in .env. Configure it before resuming a run."
}

$apiUri = [uri]::new("$($ApiBaseUrl.TrimEnd('/'))/runs/$RunId/resume")
if ($apiUri.Scheme -notin @("http", "https")) {
  throw "ApiBaseUrl must use HTTP or HTTPS."
}

try {
  Invoke-RestMethod -Method Post -Uri $apiUri -Headers @{
    Authorization = "Bearer $apiToken"
  }
} catch {
  $statusCode = $null
  if ($_.Exception.Response) {
    $statusCode = $_.Exception.Response.StatusCode
  }
  if ($statusCode) {
    throw "Resuming the run failed with HTTP $([int]$statusCode). Check API_TOKEN and the API logs."
  }
  throw "Could not reach the API at $apiUri. Check that the Compose stack is running."
}
