[CmdletBinding()]
param(
  [Parameter(Mandatory = $true, Position = 0)]
  [ValidateSet('initialize', 'verify', 'run-e2e')]
  [string]$Operation
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'network-membership-guard.ps1')

$project = 'dusema-goal02-disb-73860bce-v1'
$apiImage = 'dusema-goal02-disb-73860bce-api:local-v1'
$webImage = 'dusema-goal02-disb-73860bce-web:local-v1'
$e2eImage = 'dusema-goal02-disb-73860bce-e2e:local-v1'
$composeFile = Join-Path $PSScriptRoot 'compose.yaml'
$validationComposeFile = Join-Path $PSScriptRoot 'compose.disbursement-validation.yaml'
$composeFiles = @($composeFile, $validationComposeFile)
$expectedOwnerPath = [IO.Path]::GetFullPath($PSScriptRoot)
$resourceOwnerLabel = 'com.dusema.staging.owner-path'
$secretRoot = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Dusema\Goal02DisbursementValidation\secrets'
$secretFileNames = @(
  'db-bootstrap-password', 'db-migrator-password', 'db-runtime-password',
  'jwt-secret', 'audit-signing-key', 'smtp-user', 'smtp-password'
)
$networks = [ordered]@{
  frontend = '10.252.240.0/24'
  database = '10.252.241.0/24'
  mail = '10.252.242.0/24'
}
$volumeNames = [ordered]@{
  postgres_data = 'postgres-data'
  api_secrets = 'api-secrets'
  migrator_secrets = 'migrator-secrets'
  postgres_secrets = 'postgres-secrets'
  database_bootstrap_secrets = 'db-bootstrap-secrets'
  audit_provisioner_secrets = 'audit-provisioner-secrets'
  postgres_integration_secrets = 'postgres-integration-secrets'
  uploads = 'uploads'
}
$expectedServiceNetworks = @{
  'secret-materializer' = @()
  postgres = @("$project-database")
  'database-role-bootstrap' = @("$project-database")
  migrator = @("$project-database")
  'catalog-seed' = @("$project-database")
  'mail-sink' = @("$project-mail")
  api = @("$project-database", "$project-frontend", "$project-mail")
  web = @("$project-frontend")
  'web-tls' = @("$project-frontend")
  'audit-key-provisioner' = @("$project-database")
  'finalize-database-bootstrap' = @("$project-database")
  'revoke-migrator-function-owner' = @("$project-database")
  'postgres-rls-integration' = @("$project-database")
  'postgres-disbursement-integration' = @("$project-database")
}
$expectedServices = @(
  'secret-materializer', 'postgres', 'database-role-bootstrap', 'migrator',
  'catalog-seed', 'mail-sink', 'api', 'web', 'audit-key-provisioner',
  'finalize-database-bootstrap', 'revoke-migrator-function-owner',
  'postgres-rls-integration', 'postgres-disbursement-integration'
)
$apiServices = @(
  'secret-materializer', 'database-role-bootstrap', 'migrator', 'catalog-seed',
  'api', 'audit-key-provisioner', 'finalize-database-bootstrap',
  'revoke-migrator-function-owner'
)
$e2eServices = @('e2e', 'web-tls', 'postgres-rls-integration', 'postgres-disbursement-integration')

function Invoke-DockerText {
  param([Parameter(Mandatory = $true)][string[]]$DockerArguments)

  $lines = & docker @DockerArguments 2>$null
  if ($LASTEXITCODE -ne 0) {
    throw 'Docker inspection failed; no lifecycle operation was started.'
  }
  return ($lines -join "`n")
}

function Invoke-DockerLines {
  param([Parameter(Mandatory = $true)][string[]]$DockerArguments)

  $lines = & docker @DockerArguments 2>$null
  if ($LASTEXITCODE -ne 0) {
    throw 'Docker inventory lookup failed; no lifecycle operation was started.'
  }
  return @($lines | Where-Object { -not [string]::IsNullOrWhiteSpace([string]$_) } | ForEach-Object { [string]$_ })
}

function Invoke-DockerJson {
  param([Parameter(Mandatory = $true)][string[]]$DockerArguments)

  $json = Invoke-DockerText -DockerArguments $DockerArguments
  if ([string]::IsNullOrWhiteSpace($json)) { return @() }
  return ,($json | ConvertFrom-Json)
}

function Invoke-Compose {
  param([Parameter(Mandatory = $true)][string[]]$ComposeArguments)

  Push-Location $PSScriptRoot
  try {
    & docker compose --project-name $project -f $composeFile -f $validationComposeFile @ComposeArguments
    if ($LASTEXITCODE -ne 0) {
      throw 'The isolated disbursement validation Compose operation failed.'
    }
  }
  finally {
    Pop-Location
  }
}

function Set-ComposeEnvironment {
  param([Parameter(Mandatory = $true)][string]$SecretsDirectory)

  # Compose must not load ambient .env files or opt into profiles/orphan cleanup.
  $env:COMPOSE_DISABLE_ENV_FILE = '1'
  $env:COMPOSE_REMOVE_ORPHANS = '0'
  $env:COMPOSE_IGNORE_ORPHANS = '0'
  $env:DOCKER_DEFAULT_PLATFORM = 'linux/amd64'
  Remove-Item Env:COMPOSE_ENV_FILES -ErrorAction SilentlyContinue
  Remove-Item Env:COMPOSE_PROFILES -ErrorAction SilentlyContinue
  Remove-Item Env:COMPOSE_FILE -ErrorAction SilentlyContinue
  Remove-Item Env:COMPOSE_PROJECT_NAME -ErrorAction SilentlyContinue

  $env:DUSEMA_STAGING_RESOURCE_PREFIX = $project
  $env:DUSEMA_STAGING_OWNER_PATH = $expectedOwnerPath
  $env:DUSEMA_STAGING_FRONTEND_SUBNET = $networks.frontend
  $env:DUSEMA_STAGING_DATABASE_SUBNET = $networks.database
  $env:DUSEMA_STAGING_MAIL_SUBNET = $networks.mail
  $env:DUSEMA_STAGING_SECRETS_DIR = $SecretsDirectory
  $env:DUSEMA_DISBURSEMENT_API_IMAGE = $apiImage
  $env:DUSEMA_DISBURSEMENT_WEB_IMAGE = $webImage
  $env:DUSEMA_DISBURSEMENT_E2E_IMAGE = $e2eImage
}

function Assert-SyntheticSecretsDirectory {
  param([Parameter(Mandatory = $true)][string]$Path)

  $separator = [IO.Path]::DirectorySeparatorChar
  $rootPrefix = [IO.Path]::GetFullPath($secretRoot).TrimEnd($separator) + $separator
  $fullPath = [IO.Path]::GetFullPath($Path)
  $root = Get-Item -LiteralPath $secretRoot -Force -ErrorAction Stop
  $directory = Get-Item -LiteralPath $fullPath -Force -ErrorAction Stop
  if (($root.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
      -not $fullPath.StartsWith($rootPrefix, [StringComparison]::OrdinalIgnoreCase) -or
      (Split-Path -Leaf $fullPath) -notmatch '^[a-f0-9]{32}$' -or
      -not $directory.PSIsContainer -or
      ($directory.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'The validation secret source is not an initializer-created regular directory.'
  }

  $entries = @(Get-ChildItem -LiteralPath $fullPath -Force -ErrorAction Stop)
  $actualNames = @($entries | ForEach-Object { $_.Name } | Sort-Object)
  $expectedNames = @($secretFileNames | Sort-Object)
  if ($entries.Count -ne $secretFileNames.Count -or
      (Compare-Object -ReferenceObject $expectedNames -DifferenceObject $actualNames)) {
    throw 'The validation secret source does not contain exactly the expected file names.'
  }

  $currentSid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $systemSid = 'S-1-5-18'
  foreach ($name in $secretFileNames) {
    $file = Get-Item -LiteralPath (Join-Path $fullPath $name) -Force -ErrorAction Stop
    if ($file.PSIsContainer -or
        ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        $file.Length -le 0) {
      throw 'A synthetic validation secret is not a non-empty regular file.'
    }
    $acl = Get-Acl -LiteralPath $file.FullName -ErrorAction Stop
    $owner = $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value
    $rules = @($acl.Access | ForEach-Object {
        [pscustomobject]@{
          Sid = $_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value
          Rights = [int]$_.FileSystemRights
          Type = $_.AccessControlType
          Inherited = $_.IsInherited
        }
      })
    if ($acl.AreAccessRulesProtected -or $owner -ne $currentSid -or
        $rules.Count -ne 2 -or
        @($rules | Where-Object {
            $_.Sid -notin @($currentSid, $systemSid) -or
            $_.Rights -ne [int][Security.AccessControl.FileSystemRights]::FullControl -or
            $_.Type -ne [Security.AccessControl.AccessControlType]::Allow -or
            -not $_.Inherited
          }).Count -gt 0 -or
        @($rules.Sid | Sort-Object -Unique).Count -ne 2) {
      throw 'Synthetic validation secret ACLs are not restricted to the owner and SYSTEM.'
    }
  }

  $directoryAcl = Get-Acl -LiteralPath $fullPath -ErrorAction Stop
  $directoryOwner = $directoryAcl.GetOwner([Security.Principal.SecurityIdentifier]).Value
  $directoryRules = @($directoryAcl.Access | ForEach-Object {
      [pscustomobject]@{
        Sid = $_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value
        Rights = [int]$_.FileSystemRights
        Type = $_.AccessControlType
        Inherited = $_.IsInherited
      }
    })
  if (-not $directoryAcl.AreAccessRulesProtected -or $directoryOwner -ne $currentSid -or
      $directoryRules.Count -ne 2 -or
      @($directoryRules | Where-Object {
          $_.Sid -notin @($currentSid, $systemSid) -or
          $_.Rights -ne [int][Security.AccessControl.FileSystemRights]::FullControl -or
          $_.Type -ne [Security.AccessControl.AccessControlType]::Allow -or
          $_.Inherited
        }).Count -gt 0 -or
      @($directoryRules.Sid | Sort-Object -Unique).Count -ne 2) {
    throw 'Synthetic validation secret directory ACLs are not restricted to the owner and SYSTEM.'
  }
  return $fullPath
}

function Resolve-ExistingSecretsDirectory {
  $materializer = Get-ContainerSnapshot -Name "$project-secret-materializer-1"
  if ($materializer.Labels.'com.docker.compose.project' -ne $project -or
      $materializer.Labels.'com.docker.compose.service' -ne 'secret-materializer') {
    throw 'The exact isolated validation materializer does not exist.'
  }
  Assert-LocalStagingComposeOwner `
    -Service 'secret-materializer' `
    -ExpectedWorkingDirectory $expectedOwnerPath `
    -ActualWorkingDirectory $materializer.Labels.'com.docker.compose.project.working_dir' `
    -ExpectedConfigFiles $composeFiles `
    -ActualConfigFiles $materializer.Labels.'com.docker.compose.project.config_files'
  $secretMounts = @($materializer.Mounts | Where-Object { $_.Destination -like '/run/secrets/*' })
  $sourceDirectories = @($secretMounts | ForEach-Object { [IO.Path]::GetDirectoryName($_.Source) } | Sort-Object -Unique)
  $sourceNames = @($secretMounts | ForEach-Object { [IO.Path]::GetFileName($_.Source) } | Sort-Object)
  $expectedNames = @($secretFileNames | Sort-Object)
  if ($secretMounts.Count -ne $secretFileNames.Count -or
      $sourceDirectories.Count -ne 1 -or
      (Compare-Object -ReferenceObject $expectedNames -DifferenceObject $sourceNames)) {
    throw 'Secret source metadata does not identify exactly the seven isolated input files.'
  }
  return Assert-SyntheticSecretsDirectory -Path $sourceDirectories[0]
}

function Get-ContainerSnapshot {
  param([Parameter(Mandatory = $true)][string]$Name)

  $format = '{{json .Config.Labels}}@@{{json .NetworkSettings.Networks}}@@{{json .Mounts}}@@{{.State.Status}}@@{{.State.ExitCode}}@@{{if .State.Health}}{{.State.Health.Status}}{{end}}@@{{.Config.Image}}@@{{.Image}}@@{{.Name}}'
  $line = Invoke-DockerText -DockerArguments @('container', 'inspect', '--format', $format, $Name)
  $parts = $line -split '@@', 9
  if ($parts.Count -ne 9) { throw 'Docker returned incomplete identity metadata.' }
  $networksJson = if ([string]::IsNullOrWhiteSpace($parts[1])) { '{}' } else { $parts[1] }
  $mountsJson = if ([string]::IsNullOrWhiteSpace($parts[2])) { '[]' } else { $parts[2] }
  return [pscustomobject]@{
    Labels = $parts[0] | ConvertFrom-Json
    Networks = $networksJson | ConvertFrom-Json
    Mounts = @($mountsJson | ConvertFrom-Json)
    Status = $parts[3]
    ExitCode = [int]$parts[4]
    Health = $parts[5]
    ConfigImage = $parts[6]
    ImageId = $parts[7]
    Name = $parts[8].TrimStart('/')
  }
}

function Get-CidrRange {
  param([Parameter(Mandatory = $true)][string]$Cidr)

  $parts = $Cidr.Split('/')
  if ($parts.Count -ne 2) { throw "Docker returned an invalid IPv4 subnet." }
  $address = [Net.IPAddress]::Parse($parts[0]).GetAddressBytes()
  $prefix = [int]$parts[1]
  if ($address.Length -ne 4 -or $prefix -lt 1 -or $prefix -gt 32) {
    throw 'Docker returned an unsupported network subnet.'
  }
  $number = [UInt64]$address[0] * 16777216 + [UInt64]$address[1] * 65536 + [UInt64]$address[2] * 256 + [UInt64]$address[3]
  $blockSize = [UInt64][Math]::Pow(2, 32 - $prefix)
  $start = [UInt64]([Math]::Floor($number / [double]$blockSize) * [double]$blockSize)
  return [pscustomobject]@{ Start = $start; End = ($start + $blockSize - 1) }
}

function Assert-SubnetsAvailable {
  $existingNetworks = @(Invoke-DockerLines -DockerArguments @('network', 'ls', '-q'))
  foreach ($existingId in $existingNetworks) {
    if ([string]::IsNullOrWhiteSpace([string]$existingId)) { continue }
    $network = @(Invoke-DockerJson -DockerArguments @('network', 'inspect', [string]$existingId))[0]
    foreach ($pool in @($network.IPAM.Config)) {
      if (-not $pool.Subnet) { continue }
      $existingRange = Get-CidrRange -Cidr $pool.Subnet
      foreach ($candidateSubnet in $networks.Values) {
        $candidateRange = Get-CidrRange -Cidr $candidateSubnet
        if ($candidateRange.Start -le $existingRange.End -and
            $existingRange.Start -le $candidateRange.End) {
          throw 'An isolated validation subnet overlaps an existing Docker network; no resources were created.'
        }
      }
    }
  }
}

function Assert-NoExistingResources {
  $ownedContainers = @(& docker container ls -aq --filter "label=com.docker.compose.project=$project" 2>$null)
  if ($LASTEXITCODE -ne 0) { throw 'Docker Engine is unavailable.' }
  $ownedNetworks = @(& docker network ls -q --filter "label=com.docker.compose.project=$project" 2>$null)
  $ownedVolumes = @(& docker volume ls -q --filter "label=com.docker.compose.project=$project" 2>$null)
  if ($ownedContainers.Count -gt 0 -or $ownedNetworks.Count -gt 0 -or $ownedVolumes.Count -gt 0) {
    throw 'The new validation project identity already has resources; initialization is refused.'
  }
  foreach ($networkName in @("$project-frontend", "$project-database", "$project-mail")) {
    $exists = & docker network inspect $networkName --format '{{.Name}}' 2>$null
    if ($LASTEXITCODE -eq 0 -and $exists) { throw 'A validation network name is already occupied.' }
  }
  foreach ($volumeSuffix in $volumeNames.Values) {
    $volumeName = "$project-$volumeSuffix"
    $exists = & docker volume inspect $volumeName --format '{{.Name}}' 2>$null
    if ($LASTEXITCODE -eq 0 -and $exists) { throw 'A validation volume name is already occupied.' }
  }
  foreach ($image in @($apiImage, $webImage, $e2eImage)) {
    $exists = & docker image inspect $image --format '{{.Id}}' 2>$null
    if ($LASTEXITCODE -eq 0 -and $exists) { throw 'A validation image tag already exists; initialization will not overwrite it.' }
  }
  Assert-SubnetsAvailable
}

function Get-ComposeConfig {
  Push-Location $PSScriptRoot
  try {
    $lines = & docker compose --project-name $project -f $composeFile -f $validationComposeFile --profile e2e config --format json 2>$null
    if ($LASTEXITCODE -ne 0) { throw 'The isolated validation Compose configuration did not validate.' }
    return (($lines -join "`n") | ConvertFrom-Json)
  }
  finally {
    Pop-Location
  }
}

function Assert-ComposeConfig {
  $config = Get-ComposeConfig
  if ($config.name -ne $project) { throw 'Compose project identity does not match the fixed validation project.' }

  $configuredNetworks = @($config.networks.PSObject.Properties.Name | Sort-Object)
  if (Compare-Object -ReferenceObject @('database', 'frontend', 'mail') -DifferenceObject $configuredNetworks) {
    throw 'Validation Compose declares an unexpected network set.'
  }
  foreach ($logicalName in $networks.Keys) {
    $network = $config.networks.PSObject.Properties[$logicalName].Value
    $labelOwner = Get-LocalStagingLabelValue -Labels $network.labels -Name $resourceOwnerLabel
    if ($network.name -ne "$project-$logicalName" -or
        $network.driver -ne 'bridge' -or $network.internal -ne $true -or
        $network.ipam.config[0].subnet -ne $networks[$logicalName] -or
        $labelOwner -ne $expectedOwnerPath -or $network.external -eq $true) {
      throw "Validation network $logicalName does not have its dedicated internal identity and subnet."
    }
  }

  if (Compare-Object -ReferenceObject @($volumeNames.Keys | Sort-Object) -DifferenceObject @($config.volumes.PSObject.Properties.Name | Sort-Object)) {
    throw 'Validation Compose declares an unexpected volume set.'
  }
  foreach ($volume in $volumeNames.Keys) {
    $configured = $config.volumes.PSObject.Properties[$volume].Value
    $labelOwner = Get-LocalStagingLabelValue -Labels $configured.labels -Name $resourceOwnerLabel
    if ($configured.name -ne "$project-$($volumeNames[$volume])" -or
        $labelOwner -ne $expectedOwnerPath -or $configured.external -eq $true) {
      throw "Validation volume $volume does not have a unique owned identity."
    }
  }

  foreach ($serviceProperty in $config.services.PSObject.Properties) {
    $serviceName = $serviceProperty.Name
    $service = $serviceProperty.Value
    $capabilityCount = if ($null -eq $service.cap_add) { 0 } else { [int]$service.cap_add.Count }
    $publishedPortCount = if ($null -eq $service.ports) { 0 } else { [int]$service.ports.Count }
    if ($service.privileged -eq $true -or $capabilityCount -gt 0 -or
        [string]$service.network_mode -eq 'host' -or $publishedPortCount -gt 0) {
      throw "Validation service $serviceName requests elevated access, host networking, or a host-published port."
    }
    if (@($service.volumes | Where-Object { $_.source -match 'docker\.sock' -or $_.target -match 'docker\.sock' }).Count -gt 0) {
      throw "Validation service $serviceName mounts the Docker socket."
    }
    foreach ($envProperty in $service.environment.PSObject.Properties) {
      if ($envProperty.Name -match '^(DATABASE_URL|JWT_SECRET|AUDIT_LOG_SIGNING_KEY|POSTGRES_PASSWORD|EMAIL_SMTP_PASSWORD)$') {
        throw "Validation service $serviceName exposes a secret through a plaintext environment variable."
      }
    }
  }

  $postgresNetworks = @($config.services.postgres.networks.PSObject.Properties.Name | Sort-Object)
  $webNetworks = @($config.services.web.networks.PSObject.Properties.Name | Sort-Object)
  $mailNetworks = @($config.services.'mail-sink'.networks.PSObject.Properties.Name | Sort-Object)
  $apiNetworks = @($config.services.api.networks.PSObject.Properties.Name | Sort-Object)
  if ((Compare-Object -ReferenceObject @('database') -DifferenceObject $postgresNetworks) -or
      (Compare-Object -ReferenceObject @('frontend') -DifferenceObject $webNetworks) -or
      (Compare-Object -ReferenceObject @('mail') -DifferenceObject $mailNetworks) -or
      $apiNetworks.Count -ne 3 -or
      $config.services.e2e.network_mode -ne 'service:api' -or
      $config.services.'secret-materializer'.network_mode -ne 'none') {
    throw "Validation service network attachments do not match the reviewed isolated topology (postgres=$($postgresNetworks -join ','), web=$($webNetworks -join ','), mail=$($mailNetworks -join ','), api=$($apiNetworks -join ','), e2eMode=$($config.services.e2e.network_mode), materializerMode=$($config.services.'secret-materializer'.network_mode))."
  }

  foreach ($serviceName in $apiServices) {
    if ($config.services.$serviceName.image -ne $apiImage) {
      throw "Validation API service $serviceName does not use its unique local image tag."
    }
  }
  foreach ($serviceName in $e2eServices) {
    if ($config.services.$serviceName.image -ne $e2eImage) {
      throw "Validation test service $serviceName does not use its unique local image tag."
    }
  }
  if ($config.services.web.image -ne $webImage -or
      $config.services.postgres.image -ne 'postgres:17.11-bookworm' -or
      $config.services.'mail-sink'.image -ne 'node:22.16.0-bookworm-slim') {
    throw 'Validation runtime images do not match the reviewed local image set.'
  }

  $configuredSecrets = @($config.secrets.PSObject.Properties.Name | Sort-Object)
  if (Compare-Object -ReferenceObject @('audit_signing_key', 'db_bootstrap_password', 'db_migrator_password', 'db_runtime_password', 'jwt_secret', 'smtp_password', 'smtp_user') -DifferenceObject $configuredSecrets) {
    throw 'Validation Compose declares an unexpected secret source set.'
  }
  foreach ($secret in $config.secrets.PSObject.Properties) {
    $secretPath = [IO.Path]::GetFullPath($secret.Value.file)
    $secretRootPrefix = [IO.Path]::GetFullPath($env:DUSEMA_STAGING_SECRETS_DIR).TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
    if (-not $secretPath.StartsWith($secretRootPrefix, [StringComparison]::OrdinalIgnoreCase)) {
      throw 'Validation secret source is outside the newly initialized local secret directory.'
    }
  }
}

function Assert-ContainerIdentity {
  param([Parameter(Mandatory = $true)][object]$Container)

  $service = [string]$Container.Labels.'com.docker.compose.service'
  if ($Container.Labels.'com.docker.compose.project' -ne $project -or
      $service -notin $expectedServiceNetworks.Keys -and $service -ne 'web-tls' -or
      $Container.Name -ne "$project-$service-1") {
    throw 'A validation project container has an unexpected project, service, or container identity.'
  }
  Assert-LocalStagingComposeOwner `
    -Service $service `
    -ExpectedWorkingDirectory $expectedOwnerPath `
    -ActualWorkingDirectory $Container.Labels.'com.docker.compose.project.working_dir' `
    -ExpectedConfigFiles $composeFiles `
    -ActualConfigFiles $Container.Labels.'com.docker.compose.project.config_files'

  $actualNetworks = @($Container.Networks.PSObject.Properties.Name | Sort-Object -Unique)
  $expectedNetworks = if ($service -eq 'secret-materializer') {
    @('none')
  }
  else {
    @($expectedServiceNetworks[$service] | Sort-Object -Unique)
  }
  if ($service -ne 'secret-materializer' -and $expectedNetworks.Count -gt 0) {
    Assert-LocalStagingNetworkMembership `
      -Service $service `
      -ActualNetworkNames $actualNetworks `
      -ExpectedNetworkNames $expectedNetworks
  }
  if (Compare-Object -ReferenceObject $expectedNetworks -DifferenceObject $actualNetworks) {
    throw "Validation service $service is not attached exclusively to its expected networks."
  }

  if ($service -in $apiServices -and $Container.ConfigImage -ne $apiImage) {
    throw "Validation API service $service is using an unexpected image."
  }
  if ($service -in @('postgres-rls-integration', 'postgres-disbursement-integration', 'web-tls') -and
      $Container.ConfigImage -ne $e2eImage) {
    throw "Validation test service $service is using an unexpected image."
  }
  if ($service -eq 'web' -and $Container.ConfigImage -ne $webImage) {
    throw 'Validation Web is using an unexpected image.'
  }
  if ($service -eq 'postgres' -and $Container.ConfigImage -ne 'postgres:17.11-bookworm') {
    throw 'Validation PostgreSQL is using an unexpected image.'
  }
  if ($service -eq 'mail-sink' -and $Container.ConfigImage -ne 'node:22.16.0-bookworm-slim') {
    throw 'Validation Mail Sink is using an unexpected image.'
  }
}

function Assert-ExistingLab {
  param(
    [switch]$AllowFailedBootstrapRerunAfterFinalization,
    [switch]$AllowCreatedWebTlsBeforeStart
  )

  $networkItems = @(Invoke-DockerLines -DockerArguments @('network', 'ls', '-q', '--filter', "label=com.docker.compose.project=$project"))
  $networkObjects = @(
    foreach ($networkId in $networkItems) {
      @(Invoke-DockerJson -DockerArguments @('network', 'inspect', [string]$networkId))[0]
    }
  )
  foreach ($logicalName in $networks.Keys) {
    $name = "$project-$logicalName"
    $matches = @($networkObjects | Where-Object { $_.Name -eq $name })
    if ($matches.Count -ne 1) { throw "The isolated validation network $name is missing or ambiguous." }
    $network = $matches[0]
    if ($network.Labels.'com.docker.compose.project' -ne $project -or
        $network.Labels.'com.docker.compose.network' -ne $logicalName -or
        $network.Driver -ne 'bridge' -or $network.Internal -ne $true -or
        $network.IPAM.Config[0].Subnet -ne $networks[$logicalName]) {
      throw "The isolated validation network $name has unexpected identity or IPAM metadata."
    }
    Assert-LocalStagingResourceOwner `
      -ResourceName $name `
      -ExpectedOwnerPath $expectedOwnerPath `
      -ActualOwnerPath (Get-LocalStagingLabelValue -Labels $network.Labels -Name $resourceOwnerLabel)
  }

  $volumeItems = @(Invoke-DockerLines -DockerArguments @('volume', 'ls', '-q', '--filter', "label=com.docker.compose.project=$project"))
  if ($volumeItems.Count -ne $volumeNames.Count) { throw 'The isolated validation volume set is incomplete or contains extra volumes.' }
  foreach ($logicalName in $volumeNames.Keys) {
    $name = "$project-$($volumeNames[$logicalName])"
    $volume = @(Invoke-DockerJson -DockerArguments @('volume', 'inspect', $name))[0]
    if ($volume.Name -ne $name -or
        $volume.Labels.'com.docker.compose.project' -ne $project -or
        $volume.Labels.'com.docker.compose.volume' -ne $logicalName) {
      throw "The isolated validation volume $name has unexpected project identity."
    }
    Assert-LocalStagingResourceOwner `
      -ResourceName $name `
      -ExpectedOwnerPath $expectedOwnerPath `
      -ActualOwnerPath (Get-LocalStagingLabelValue -Labels $volume.Labels -Name $resourceOwnerLabel)
  }

  $containerIds = @(& docker container ls -aq --filter "label=com.docker.compose.project=$project" 2>$null)
  if ($LASTEXITCODE -ne 0 -or $containerIds.Count -lt $expectedServices.Count) {
    throw 'The isolated validation container set is incomplete.'
  }
  $containers = @($containerIds | ForEach-Object { Get-ContainerSnapshot -Name ([string]$_) })
  $servicesFound = @()
  $bootstrapRerunFailed = $false
  foreach ($container in $containers) {
    Assert-ContainerIdentity -Container $container
    $service = [string]$container.Labels.'com.docker.compose.service'
    $servicesFound += $service
    if ($service -in @('postgres', 'api', 'mail-sink')) {
      if ($container.Status -ne 'running' -or $container.Health -ne 'healthy') {
        throw "Validation service $service is not healthy."
      }
    }
    elseif ($service -eq 'web-tls' -and $AllowCreatedWebTlsBeforeStart -and
        $container.Status -eq 'created') {
      continue
    }
    elseif ($service -in @('web', 'web-tls')) {
      if ($container.Status -ne 'running') { throw "Validation service $service is not running." }
      if ($service -eq 'web-tls' -and $container.Health -ne 'healthy') {
        throw 'The isolated E2E TLS proxy is not healthy.'
      }
    }
    elseif ($service -eq 'database-role-bootstrap' -and
        $AllowFailedBootstrapRerunAfterFinalization -and
        $container.Status -eq 'exited' -and $container.ExitCode -eq 1) {
      $bootstrapRerunFailed = $true
    }
    elseif ($service -ne 'secret-materializer' -and
        ($container.Status -ne 'exited' -or $container.ExitCode -ne 0)) {
      throw "Validation prerequisite $service did not exit successfully."
    }
  }
  foreach ($service in $expectedServices) {
    if ($service -notin $servicesFound) { throw "Validation prerequisite $service is missing." }
  }
  if (@($servicesFound | Where-Object { $_ -notin $expectedServiceNetworks.Keys }).Count -gt 0) {
    throw 'The validation project contains an unrecognized service container.'
  }
  if ($bootstrapRerunFailed) {
    foreach ($service in @('finalize-database-bootstrap', 'postgres-rls-integration', 'postgres-disbursement-integration')) {
      $completed = $containers | Where-Object { $_.Labels.'com.docker.compose.service' -eq $service } | Select-Object -First 1
      if ($null -eq $completed -or $completed.Status -ne 'exited' -or $completed.ExitCode -ne 0) {
        throw 'The post-finalization bootstrap retry failed without successful migration finalization and integration suites.'
      }
    }
    Write-Warning 'Known harness incident: an earlier redundant Compose startup retried the one-shot database bootstrap after finalization and exited 1. The finalizer and both PostgreSQL suites are independently recorded as successful; this retry is not counted as a pass.'
  }

  foreach ($network in $networkObjects) {
    $name = [string]$network.Name
    $logicalName = $name.Substring($project.Length + 1)
    $expectedMembers = @(
      foreach ($service in $expectedServiceNetworks.Keys) {
        if ($expectedServiceNetworks[$service] -contains $name) { $service }
      }
    )
    $members = @(
      if ($null -ne $network.Containers) {
        foreach ($member in $network.Containers.PSObject.Properties) {
          $snapshot = Get-ContainerSnapshot -Name $member.Name
          [pscustomobject]@{
            Name = $member.Value.Name
            Project = $snapshot.Labels.'com.docker.compose.project'
            Service = $snapshot.Labels.'com.docker.compose.service'
          }
        }
      }
    )
    Assert-LocalStagingNetworkOwners `
      -NetworkName $name `
      -ExpectedProject $project `
      -ExpectedServiceNames $expectedMembers `
      -Members $members
  }

  $api = $containers | Where-Object { $_.Labels.'com.docker.compose.service' -eq 'api' } | Select-Object -First 1
  if ($null -eq $api) { throw 'The isolated API container was not found.' }
  & docker exec "$project-api-1" node /opt/verify-runtime-role.cjs
  if ($LASTEXITCODE -ne 0) { throw 'The authenticated API runtime-role check failed.' }
}

function Set-NewSecrets {
  if (Test-Path -LiteralPath $secretRoot) {
    $root = Get-Item -LiteralPath $secretRoot -Force -ErrorAction Stop
    if ($root.Attributes -band [IO.FileAttributes]::ReparsePoint) {
      throw 'The dedicated local validation secret root is a reparse point.'
    }
    $existingEntries = @(Get-ChildItem -LiteralPath $secretRoot -Force -ErrorAction Stop)
    if ($existingEntries.Count -gt 0) {
      if ($existingEntries.Count -ne 1 -or
          -not $existingEntries[0].PSIsContainer -or
          $existingEntries[0].Name -notmatch '^[a-f0-9]{32}$') {
        throw 'The dedicated local validation secret root is ambiguous; no credentials were overwritten or added.'
      }
      return Assert-SyntheticSecretsDirectory -Path $existingEntries[0].FullName
    }
  }
  $initializer = Join-Path $PSScriptRoot 'initialize-local-secrets.ps1'
  $createdPath = & $initializer -BaseDirectory $secretRoot
  if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace(($createdPath -join ''))) {
    throw 'Synthetic validation credentials could not be initialized.'
  }
  return Assert-SyntheticSecretsDirectory -Path ([string]($createdPath -join ''))
}

function Assert-DockerEngine {
  if (-not [string]::IsNullOrWhiteSpace($env:DOCKER_HOST) -or
      -not [string]::IsNullOrWhiteSpace($env:DOCKER_CONTEXT)) {
    throw 'Docker host/context overrides are not allowed for the local validation lab.'
  }
  $contextName = & docker context show 2>$null
  if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace(($contextName -join ''))) {
    throw 'The active local Docker context could not be verified.'
  }
  $endpoint = & docker context inspect --format '{{.Endpoints.docker.Host}}' ([string]($contextName -join '')) 2>$null
  if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace(($endpoint -join '')) -or
      ([string]($endpoint -join '') -notmatch '^npipe://')) {
    throw 'The validation lab requires a verified local Windows Docker named-pipe context.'
  }

  $server = & docker info --format '{{.OSType}}/{{.Architecture}}' 2>$null
  if ($LASTEXITCODE -ne 0 -or ($server -join '').Trim() -ne 'linux/x86_64') {
    throw 'The isolated PostgreSQL and E2E lab requires the verified local Linux AMD64 Docker engine.'
  }
  $composeVersion = & docker compose version --short 2>$null
  if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace(($composeVersion -join ''))) {
    throw 'Docker Engine is unavailable; no local staging resource was changed.'
  }
}

function Wait-ForContainerHealthy {
  param(
    [Parameter(Mandatory = $true)][string]$Name,
    [ValidateRange(1, 120)][int]$TimeoutSeconds = 60
  )

  $deadline = [DateTime]::UtcNow.AddSeconds($TimeoutSeconds)
  do {
    $container = Get-ContainerSnapshot -Name $Name
    if ($container.Status -eq 'running' -and $container.Health -eq 'healthy') { return }
    if ($container.Status -eq 'exited' -or $container.Status -eq 'dead') {
      throw 'The isolated E2E TLS proxy exited before becoming healthy.'
    }
    Start-Sleep -Seconds 2
  } while ([DateTime]::UtcNow -lt $deadline)
  throw 'The isolated E2E TLS proxy did not become healthy within the bounded startup window.'
}

Assert-DockerEngine

if ($Operation -eq 'initialize') {
  Assert-NoExistingResources
  $secretsDirectory = Set-NewSecrets
  Set-ComposeEnvironment -SecretsDirectory $secretsDirectory
  Assert-ComposeConfig
  Invoke-Compose -ComposeArguments @('up', '--build', '--detach')
  Assert-ExistingLab
  Write-Output 'PASS: new isolated disposable PostgreSQL lab initialized; RLS and disbursement PostgreSQL suites passed; runtime identity verified.'
  return
}

$secretsDirectory = Resolve-ExistingSecretsDirectory
Set-ComposeEnvironment -SecretsDirectory $secretsDirectory
Assert-ComposeConfig
Assert-ExistingLab `
  -AllowFailedBootstrapRerunAfterFinalization:($Operation -in @('verify', 'run-e2e')) `
  -AllowCreatedWebTlsBeforeStart:($Operation -eq 'run-e2e')

if ($Operation -eq 'verify') {
  Write-Output 'PASS: project, networks, volumes, migrations, PostgreSQL suites, service attachments, and authenticated runtime identity verified.'
  return
}

if ($Operation -eq 'run-e2e') {
  Invoke-Compose -ComposeArguments @('--profile', 'e2e', 'up', '--no-deps', '--no-build', '--detach', 'web-tls')
  Wait-ForContainerHealthy -Name "$project-web-tls-1" -TimeoutSeconds 60
  Assert-ExistingLab -AllowFailedBootstrapRerunAfterFinalization
  Invoke-Compose -ComposeArguments @(
    '--profile', 'e2e', 'run', '--no-deps', '--rm', 'e2e',
    'node', 'deploy/local-staging/run-e2e.cjs', 'e2e/employee-disbursements-smoke.spec.ts'
  )
  Assert-ExistingLab -AllowFailedBootstrapRerunAfterFinalization
  Write-Output 'PASS: browser flow verified lost-response recovery, one-key retry, support access, and cross-tenant denial inside the isolated lab.'
}
