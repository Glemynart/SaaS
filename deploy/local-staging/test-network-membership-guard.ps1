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

$expectedWorkingDirectory = 'C:\synthetic\staging'
$expectedConfigFiles = @(
  'C:\synthetic\staging\compose.yaml',
  'C:\synthetic\staging\compose.runtime-current.yaml'
)
$configLabel = $expectedConfigFiles -join ','
Assert-LocalStagingComposeOwner `
  -Service 'api' `
  -ExpectedWorkingDirectory $expectedWorkingDirectory `
  -ActualWorkingDirectory $expectedWorkingDirectory `
  -ExpectedConfigFiles $expectedConfigFiles `
  -ActualConfigFiles $configLabel

$rejectedForeignCheckout = $false
try {
  Assert-LocalStagingComposeOwner `
    -Service 'api' `
    -ExpectedWorkingDirectory $expectedWorkingDirectory `
    -ActualWorkingDirectory 'C:\synthetic\other-worktree' `
    -ExpectedConfigFiles $expectedConfigFiles `
    -ActualConfigFiles $configLabel
}
catch {
  if ($_.Exception.Message -notlike '*different local staging checkout*') { throw }
  $rejectedForeignCheckout = $true
}
if (-not $rejectedForeignCheckout) {
  throw 'A container from a different checkout was accepted.'
}

$rejectedForeignComposeFiles = $false
try {
  Assert-LocalStagingComposeOwner `
    -Service 'api' `
    -ExpectedWorkingDirectory $expectedWorkingDirectory `
    -ActualWorkingDirectory $expectedWorkingDirectory `
    -ExpectedConfigFiles $expectedConfigFiles `
    -ActualConfigFiles 'C:\synthetic\other-worktree\compose.yaml,C:\synthetic\other-worktree\compose.runtime-current.yaml'
}
catch {
  if ($_.Exception.Message -notlike '*different local staging checkout*') { throw }
  $rejectedForeignComposeFiles = $true
}
if (-not $rejectedForeignComposeFiles) {
  throw 'A container configured by Compose files from another checkout was accepted.'
}

Assert-LocalStagingResourceOwner `
  -ResourceName 'synthetic-network' `
  -ExpectedOwnerPath $expectedWorkingDirectory `
  -ActualOwnerPath $expectedWorkingDirectory

$rejectedUnownedResource = $false
try {
  Assert-LocalStagingResourceOwner `
    -ResourceName 'legacy-network' `
    -ExpectedOwnerPath $expectedWorkingDirectory `
    -ActualOwnerPath $null
}
catch {
  if ($_.Exception.Message -notlike '*not owned by this local staging checkout*') { throw }
  $rejectedUnownedResource = $true
}
if (-not $rejectedUnownedResource) {
  throw 'A resource without worktree ownership metadata was accepted.'
}

$ownerLabel = 'com.dusema.staging.owner-path'
if ((Get-LocalStagingLabelValue `
      -Labels ([pscustomobject]@{ $ownerLabel = $expectedWorkingDirectory }) `
      -Name $ownerLabel) -ne $expectedWorkingDirectory) {
  throw 'The worktree owner label was not read from resource metadata.'
}
if ($null -ne (Get-LocalStagingLabelValue -Labels ([pscustomobject]@{}) -Name $ownerLabel)) {
  throw 'A missing worktree owner label was not represented as missing.'
}

Write-Output 'PASS: staging network membership, Compose checkout, and resource ownership accept only the current checkout and reject shared resources.'
