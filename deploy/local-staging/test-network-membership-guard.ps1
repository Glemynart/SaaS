$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'network-membership-guard.ps1')

$expected = @('dusema-staging-database', 'dusema-staging-frontend')

Assert-LocalStagingNetworkMembership `
  -Service 'api' `
  -ActualNetworkNames $expected `
  -ExpectedNetworkNames $expected `
  -RequireAllExpected

# A detached stopped container may be resumed, but it must never carry an
# attachment to a network outside the approved staging set.
$rejectedUnexpectedNetwork = $false
try {
  Assert-LocalStagingNetworkMembership `
    -Service 'stopped-api' `
    -ActualNetworkNames @('dusema-staging-database', 'shared-production-network') `
    -ExpectedNetworkNames $expected
}
catch {
  if ($_.Exception.Message -notlike '*outside the approved staging set*') {
    throw
  }
  $rejectedUnexpectedNetwork = $true
}

if (-not $rejectedUnexpectedNetwork) {
  throw 'A detached container with an unapproved network was accepted for resume.'
}

$rejectedMissingRunningNetwork = $false
try {
  Assert-LocalStagingNetworkMembership `
    -Service 'running-api' `
    -ActualNetworkNames @('dusema-staging-database') `
    -ExpectedNetworkNames $expected `
    -RequireAllExpected
}
catch {
  if ($_.Exception.Message -notlike '*missing an approved network attachment*') {
    throw
  }
  $rejectedMissingRunningNetwork = $true
}

if (-not $rejectedMissingRunningNetwork) {
  throw 'A running container missing an approved network was accepted.'
}

Write-Output 'PASS: staging network membership accepts the approved set and rejects unexpected or incomplete attachments.'
