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

$expectedDatabaseServices = @('api', 'postgres')
$approvedDatabaseMembers = @(
  [pscustomobject]@{ Name = '/dusema-staging-v3-api-1'; Project = 'dusema-staging-v3'; Service = 'api' },
  [pscustomobject]@{ Name = '/dusema-staging-v3-postgres-1'; Project = 'dusema-staging-v3'; Service = 'postgres' }
)
Assert-LocalStagingNetworkOwners `
  -NetworkName 'dusema-staging-v3-database' `
  -ExpectedProject 'dusema-staging-v3' `
  -ExpectedServiceNames $expectedDatabaseServices `
  -Members $approvedDatabaseMembers

$rejectedForeignNetworkMember = $false
try {
  Assert-LocalStagingNetworkOwners `
    -NetworkName 'dusema-staging-v3-database' `
    -ExpectedProject 'dusema-staging-v3' `
    -ExpectedServiceNames $expectedDatabaseServices `
    -Members @([pscustomobject]@{ Name = '/production-postgres-1'; Project = 'production'; Service = 'postgres' })
}
catch {
  if ($_.Exception.Message -notlike '*outside the approved staging project and service set*') {
    throw
  }
  $rejectedForeignNetworkMember = $true
}

if (-not $rejectedForeignNetworkMember) {
  throw 'A container from another Compose project attached to the staging database network was accepted.'
}

$rejectedUnapprovedService = $false
try {
  Assert-LocalStagingNetworkOwners `
    -NetworkName 'dusema-staging-v3-database' `
    -ExpectedProject 'dusema-staging-v3' `
    -ExpectedServiceNames $expectedDatabaseServices `
    -Members @([pscustomobject]@{ Name = '/dusema-staging-v3-web-1'; Project = 'dusema-staging-v3'; Service = 'web' })
}
catch {
  if ($_.Exception.Message -notlike '*outside the approved staging project and service set*') {
    throw
  }
  $rejectedUnapprovedService = $true
}

if (-not $rejectedUnapprovedService) {
  throw 'A staging service not approved for the database network was accepted.'
}

Assert-LocalStagingNetworkOwners `
  -NetworkName 'dusema-staging-v3-database' `
  -ExpectedProject 'dusema-staging-v3' `
  -ExpectedServiceNames $expectedDatabaseServices `
  -Members @()

Write-Output 'PASS: staging network membership and ownership accept only approved project services and reject foreign attachments.'
