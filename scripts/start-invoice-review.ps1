[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidateNotNullOrEmpty()]
  [string]$InvoicePath,

  [ValidateSet("invoice", "per_product")]
  [string]$ApprovalMode = "invoice",

  [ValidateNotNullOrEmpty()]
  [string]$ApiBaseUrl = "http://127.0.0.1:3000"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..")).Path
$envFile = Join-Path $repoRoot ".env"
if (-not (Test-Path -LiteralPath $envFile -PathType Leaf)) {
  throw "Missing .env file. Copy .env.example to .env and configure API_TOKEN first."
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
  throw "API_TOKEN is empty in .env. Configure it before starting a run."
}
$uiPortLine = [System.IO.File]::ReadAllLines($envFile) |
  Where-Object { $_ -match '^UI_PORT=(\d+)$' } |
  Select-Object -Last 1
$uiPort = 8081
if ($uiPortLine -match '^UI_PORT=(\d+)$') {
  $uiPort = [int]$Matches[1]
}
if ($uiPort -lt 1 -or $uiPort -gt 65535) {
  throw "UI_PORT in .env must be between 1 and 65535."
}

$invoiceFile = (Resolve-Path -LiteralPath $InvoicePath).Path
$invoiceText = [System.IO.File]::ReadAllText($invoiceFile)
if ([string]::IsNullOrWhiteSpace($invoiceText)) {
  throw "The invoice file is empty: $invoiceFile"
}

$apiUri = [uri]::new("$($ApiBaseUrl.TrimEnd('/'))/runs")
if ($apiUri.Scheme -notin @("http", "https")) {
  throw "ApiBaseUrl must use HTTP or HTTPS."
}

$body = @{
  workflowType = "invoice_review"
  input        = @{ invoiceRawText = $invoiceText; approvalMode = $ApprovalMode }
} | ConvertTo-Json -Depth 5 -Compress

try {
  $response = Invoke-RestMethod -Method Post -Uri $apiUri -Headers @{
    Authorization = "Bearer $apiToken"
  } -ContentType "application/json" -Body $body
}
catch {
  $statusCode = $null
  if ($_.Exception.Response) {
    $statusCode = $_.Exception.Response.StatusCode
  }
  if ($statusCode) {
    throw "Starting the invoice review failed with HTTP $([int]$statusCode). Check API_TOKEN and the API logs."
  }
  throw "Could not reach the API at $apiUri. Check that the Compose stack is running."
}

if (-not $response.runId) {
  throw "The API response did not contain a run ID. Check the API logs."
}

[pscustomobject]@{
  RunId = $response.runId
  InspectorUrl = "http://127.0.0.1:$uiPort"
}
