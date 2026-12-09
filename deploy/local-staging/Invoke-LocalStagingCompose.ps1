[CmdletBinding()]
param(
  [Parameter(Mandatory = $true, Position = 0)]
  [ValidateSet(
    'verify', 'verify-runtime-role', 'config', 'ps', 'initialize', 'resume',
    'rebuild-current-runtime', 'refresh-current-api', 'recreate-published-runtime',
    'refresh-e2e-proxy', 'migrate-current-schema', 'start', 'restart', 'stop', 'run-e2e'
  )]
  [string]$Operation,

  [Parameter(Position = 1, ValueFromRemainingArguments = $true)]
  [string[]]$Arguments = @()
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'network-membership-guard.ps1')

$project = 'dusema-release-control-staging-v3'
$composeFile = Join-Path $PSScriptRoot 'compose.yaml'
$currentRuntimeComposeFile = Join-Path $PSScriptRoot 'compose.runtime-current.yaml'
$composeFileArguments = @('-f', $composeFile, '-f', $currentRuntimeComposeFile)
$expectedOwnerPath = [IO.Path]::GetFullPath($PSScriptRoot)
$expectedComposeFiles = @($composeFile, $currentRuntimeComposeFile)
$resourceOwnerLabel = 'com.dusema.staging.owner-path'
$syntheticSecretsRoot = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Dusema\Goal02ReleaseControl\secrets'
$expectedSecretFiles = @(
  'db-bootstrap-password', 'db-migrator-password', 'db-runtime-password',
  'db-maintenance-password', 'jwt-secret', 'audit-signing-key', 'smtp-user', 'smtp-password'
)
$networks = [ordered]@{
  frontend = '10.253.246.0/24'
  database = '10.253.247.0/24'
  mail = '10.253.248.0/24'
}
$volumeNames = [ordered]@{
  postgres_data = 'postgres-data'
  api_secrets = 'api-secrets'
  migrator_secrets = 'migrator-secrets'
  postgres_secrets = 'postgres-secrets'
  database_bootstrap_secrets = 'db-bootstrap-secrets'
  database_maintenance_secrets = 'db-maintenance-secrets'
  audit_provisioner_secrets = 'audit-provisioner-secrets'
  postgres_integration_secrets = 'postgres-integration-secrets'
  uploads = 'uploads'
}
$serviceNetworks = @{
  postgres = @('database')
  'initial-migrator' = @('database')
  'initial-migration-membership-probe' = @('database')
  'migration-maintenance-provisioner' = @('database')
  'migration-membership-grant' = @('database')
  'migration-maintenance' = @('database')
  'migration-membership-probe' = @('database')
  'mail-sink' = @('mail')
  api = @('database', 'frontend', 'mail')
  web = @('frontend')
  'web-tls' = @('frontend')
}
$knownServices = @(
  'secret-materializer', 'postgres', 'database-role-bootstrap', 'migrator',
  'initial-migrator', 'initial-migration-membership-probe',
  'migration-maintenance-provisioner', 'migration-membership-grant', 'migration-maintenance',
  'migration-membership-probe',
  'catalog-seed', 'mail-sink', 'api', 'web', 'e2e', 'web-tls',
  'audit-key-provisioner', 'finalize-database-bootstrap',
  'postgres-rls-integration', 'revoke-migrator-function-owner'
)
$runtimeServices = @('postgres', 'mail-sink', 'api', 'web')
$expectedNetworkMode = @{
  postgres = "$project-database"
  'initial-migrator' = "$project-database"
  'initial-migration-membership-probe' = "$project-database"
  'migration-maintenance-provisioner' = "$project-database"
  'migration-membership-grant' = "$project-database"
  'migration-maintenance' = "$project-database"
  'migration-membership-probe' = "$project-database"
  'mail-sink' = "$project-mail"
  api = "$project-database"
  web = "$project-frontend"
  'web-tls' = "$project-frontend"
}
$expectedImages = @{
  postgres = 'postgres:17.11-bookworm'
  'mail-sink' = 'node:22.16.0-bookworm-slim'
  api = 'dusema-release-control-staging-v3-api:52c53bd-local-e2e'
  web = 'dusema-release-control-staging-v3-web:52c53bd-local-e2e'
  migrator = 'dusema-release-control-staging-v3-api:52c53bd-local-e2e'
  'initial-migrator' = 'dusema-release-control-staging-v3-api:52c53bd-local-e2e'
  'initial-migration-membership-probe' = 'dusema-release-control-staging-v3-api:52c53bd-local-e2e'
  'migration-membership-grant' = 'dusema-release-control-staging-v3-api:52c53bd-local-e2e'
  'web-tls' = 'dusema-goal02-release-control-e2e:local'
}
$previousRuntimeImages = @{
  api = 'dusema-goal02-release-control-api:local'
  web = 'dusema-goal02-release-control-web:local'
}
$expectedHostBindings = @{
  'mail-sink' = @{ containerPort = '8025/tcp'; hostPort = '8025' }
  api = @{ containerPort = '4000/tcp'; hostPort = '4000' }
  web = @{ containerPort = '3000/tcp'; hostPort = '3310' }
}

function Invoke-DockerJson {
  param([Parameter(Mandatory = $true)][string[]]$DockerArguments)

  $lines = & docker @DockerArguments 2>$null
  if ($LASTEXITCODE -ne 0) {
    throw 'Docker inspection failed; no Compose operation was started.'
  }
  return (($lines -join "`n") | ConvertFrom-Json)
}

function Invoke-MigrationMaintenanceAction {
  param([Parameter(Mandatory = $true)][ValidateSet('status', 'grant', 'revoke')][string]$Action)

  $arguments = @('--project-name', $project) + $composeFileArguments + @(
    '--profile', 'operations', 'run', '--rm', '--no-deps', '--pull', 'never',
    'migration-maintenance', $Action
  )
  $output = & docker compose @arguments
  $exitCode = $LASTEXITCODE
  if ($exitCode -ne 0) {
    throw "Migration-maintenance action '$Action' failed with exit code $exitCode."
  }
  return (($output | ForEach-Object { [string]$_ }) -join "`n").Trim()
}

function Get-OptionalDockerJson {
  param([Parameter(Mandatory = $true)][string[]]$DockerArguments)

  $lines = & docker @DockerArguments 2>$null
  if ($LASTEXITCODE -ne 0) {
    return $null
  }
  return (($lines -join "`n") | ConvertFrom-Json)
}

function Assert-ComposeConfig {
  $configLines = & docker compose --project-name $project @composeFileArguments config --format json 2>$null
  if ($LASTEXITCODE -ne 0) {
    throw 'Compose configuration is incomplete. Set the staging secret directory; subnet and resource-prefix values are fixed by this script.'
  }

  $config = ($configLines -join "`n") | ConvertFrom-Json
  if ($config.name -ne $project) {
    throw 'Compose project name does not match the protected v3 project identity.'
  }

  foreach ($logicalName in $networks.Keys) {
    $configured = $config.networks.PSObject.Properties[$logicalName].Value
    $expectedName = "$project-$logicalName"
    $configuredSubnet = $configured.ipam.config[0].subnet
    if ($configured.name -ne $expectedName -or $configured.driver -ne 'bridge' -or
        $configured.internal -ne $true -or $configuredSubnet -ne $networks[$logicalName] -or
        (Get-LocalStagingLabelValue -Labels $configured.labels -Name $resourceOwnerLabel) -ne $expectedOwnerPath) {
      throw "Compose network identity or isolation does not match the approved v3 $logicalName network."
    }
  }

  foreach ($volume in $volumeNames.Keys) {
    $configured = $config.volumes.PSObject.Properties[$volume].Value
    if ($null -eq $configured -or
        $configured.name -ne "$project-$($volumeNames[$volume])" -or
        (Get-LocalStagingLabelValue -Labels $configured.labels -Name $resourceOwnerLabel) -ne $expectedOwnerPath) {
      throw "Compose volume identity does not match the approved v3 $volume volume."
    }
  }

  if ($null -ne $config.services.postgres.ports -and
      @($config.services.postgres.ports).Count -gt 0) {
    throw 'PostgreSQL must not publish a host port.'
  }
  foreach ($service in @('api', 'web', 'mail-sink')) {
    $expectedPort = $expectedHostBindings[$service]
    $ports = @($config.services.PSObject.Properties[$service].Value.ports)
    if ($ports.Count -ne 1 -or
        [string]$ports[0].target -ne ($expectedPort.containerPort -replace '/tcp$', '') -or
        [string]$ports[0].published -ne $expectedPort.hostPort -or
        $ports[0].host_ip -ne '127.0.0.1' -or $ports[0].protocol -ne 'tcp') {
      throw "The $service host binding must match the single approved loopback TCP port."
    }
  }
  foreach ($service in @('api', 'web', 'migrator')) {
    if ($config.services.PSObject.Properties[$service].Value.image -ne $expectedImages[$service]) {
      throw "The v3 $service image tag must be the SHA-scoped current-release image."
    }
  }
}

function Get-DockerContainerByName {
  param([Parameter(Mandatory = $true)][string]$Name)
  $containers = Invoke-DockerJson -DockerArguments @('container', 'inspect', $Name)
  return @($containers)[0]
}

function Assert-SyntheticSecretsDirectory {
  param([Parameter(Mandatory = $true)][string]$Path)

  $rootPrefix = [System.IO.Path]::GetFullPath($syntheticSecretsRoot).TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
  $fullPath = [System.IO.Path]::GetFullPath($Path)
  $root = Get-Item -LiteralPath $syntheticSecretsRoot -Force -ErrorAction Stop
  $directory = Get-Item -LiteralPath $fullPath -Force -ErrorAction Stop
  if (($root.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -or
      -not $fullPath.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase) -or
      (Split-Path -Leaf $fullPath) -notmatch '^[a-f0-9]{32}$' -or
      -not $directory.PSIsContainer -or
      ($directory.Attributes -band [System.IO.FileAttributes]::ReparsePoint)) {
    throw 'The staging secret directory is not a regular initializer-created directory under the protected local root.'
  }

  $entries = @(Get-ChildItem -LiteralPath $fullPath -Force -ErrorAction Stop)
  $entryNames = @($entries | ForEach-Object { $_.Name } | Sort-Object)
  $expectedNames = @($expectedSecretFiles | Sort-Object)
  if ($entries.Count -ne $expectedSecretFiles.Count -or
      (Compare-Object -ReferenceObject $expectedNames -DifferenceObject $entryNames)) {
    throw 'The staging secret directory does not contain exactly the eight expected secret files.'
  }

  $identity = [System.Security.Principal.WindowsIdentity]::GetCurrent()
  $currentSid = $identity.User.Value
  $systemSid = 'S-1-5-18'
  foreach ($name in $expectedSecretFiles) {
    $file = Get-Item -LiteralPath (Join-Path $fullPath $name) -Force -ErrorAction Stop
    if ($file.PSIsContainer -or
        ($file.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -or
        $file.Length -le 0) {
      throw 'A staging secret source is not a non-empty regular file.'
    }

    $fileAcl = Get-Acl -LiteralPath $file.FullName -ErrorAction Stop
    $fileOwnerSid = $fileAcl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value
    $fileRules = @($fileAcl.Access | ForEach-Object {
        [pscustomobject]@{
          Sid = $_.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value
          Rights = [int]$_.FileSystemRights
          Type = $_.AccessControlType
          Inherited = $_.IsInherited
        }
      })
    if ($fileAcl.AreAccessRulesProtected -or $fileOwnerSid -ne $currentSid -or
        $fileRules.Count -ne 2 -or
        @($fileRules | Where-Object {
            $_.Sid -notin @($currentSid, $systemSid) -or
            $_.Rights -ne [int][System.Security.AccessControl.FileSystemRights]::FullControl -or
            $_.Type -ne [System.Security.AccessControl.AccessControlType]::Allow -or
            -not $_.Inherited
          }).Count -gt 0 -or
        @($fileRules.Sid | Sort-Object -Unique).Count -ne 2) {
      throw 'A staging secret file ACL is not inherited exclusively from the protected owner/SYSTEM directory ACL.'
    }
  }

  $acl = Get-Acl -LiteralPath $fullPath -ErrorAction Stop
  $ownerSid = $acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value
  $rules = @($acl.Access | ForEach-Object {
      [pscustomobject]@{
        Sid = $_.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value
        Rights = [int]$_.FileSystemRights
        Type = $_.AccessControlType
        Inherited = $_.IsInherited
      }
    })
  if (-not $acl.AreAccessRulesProtected -or $ownerSid -ne $currentSid -or
      $rules.Count -ne 2 -or
      @($rules | Where-Object {
          $_.Sid -notin @($currentSid, $systemSid) -or
          $_.Rights -ne [int][System.Security.AccessControl.FileSystemRights]::FullControl -or
          $_.Type -ne [System.Security.AccessControl.AccessControlType]::Allow -or
          $_.Inherited
        }).Count -gt 0 -or
      @($rules.Sid | Sort-Object -Unique).Count -ne 2) {
    throw 'The staging secret directory ACL is not restricted to its owner and SYSTEM.'
  }

  return $fullPath
}

function Resolve-ExistingSecretsDirectory {
  if (-not [string]::IsNullOrWhiteSpace($env:DUSEMA_STAGING_SECRETS_DIR) -and
      (Test-Path -LiteralPath $env:DUSEMA_STAGING_SECRETS_DIR -PathType Container)) {
    return Assert-SyntheticSecretsDirectory -Path $env:DUSEMA_STAGING_SECRETS_DIR
  }

  if ($Operation -eq 'initialize') {
    throw 'Initialize the local synthetic secrets directory before creating a new v3 lab.'
  }

  $materializer = Get-DockerContainerByName -Name "$project-secret-materializer-1"
  if ($materializer.Config.Labels.'com.docker.compose.project' -ne $project -or
      $materializer.Config.Labels.'com.docker.compose.service' -ne 'secret-materializer') {
    throw 'The existing secret-materializer identity is not the approved v3 service.'
  }

  $secretMounts = @($materializer.Mounts | Where-Object { $_.Destination -like '/run/secrets/*' })
  $sourceDirectories = @($secretMounts | ForEach-Object { [System.IO.Path]::GetDirectoryName($_.Source) } | Sort-Object -Unique)
  if ($secretMounts.Count -ne 8 -or $sourceDirectories.Count -ne 1 -or
      @($secretMounts | Where-Object { -not (Test-Path -LiteralPath $_.Source -PathType Leaf) }).Count -gt 0) {
    throw 'The existing v3 synthetic secret source paths could not be verified without reading their contents.'
  }

  return Assert-SyntheticSecretsDirectory -Path $sourceDirectories[0]
}

function Assert-ExistingResourceIdentity {
  param(
    [switch]$AllowDetachedRuntime,
    [switch]$AllowMissingPublishedPorts,
    [switch]$AllowPreviousRuntimeImages
  )

  $foundNetworks = @{}
  foreach ($logicalName in $networks.Keys) {
    $name = "$project-$logicalName"
    $inspected = Get-OptionalDockerJson -DockerArguments @('network', 'inspect', $name)
    if ($null -eq $inspected) {
      continue
    }
    $network = @($inspected)[0]
    $subnet = $network.IPAM.Config[0].Subnet
    if ($network.Name -ne $name -or
        $network.Labels.'com.docker.compose.project' -ne $project -or
        $network.Labels.'com.docker.compose.network' -ne $logicalName -or
        $network.Driver -ne 'bridge' -or $network.Internal -ne $true -or
        $subnet -ne $networks[$logicalName]) {
      throw "Existing Docker network $name does not have the approved project labels, identity, isolation, and subnet."
    }
    Assert-LocalStagingResourceOwner `
      -ResourceName $name `
      -ExpectedOwnerPath $expectedOwnerPath `
      -ActualOwnerPath (Get-LocalStagingLabelValue -Labels $network.Labels -Name $resourceOwnerLabel)

    $expectedServices = @(
      foreach ($service in $serviceNetworks.Keys) {
        if ($serviceNetworks[$service] -contains $logicalName) { $service }
      }
    )
    $attachedMembers = @(
      if ($null -ne $network.Containers) {
        foreach ($memberProperty in $network.Containers.PSObject.Properties) {
          $container = @(Invoke-DockerJson -DockerArguments @('container', 'inspect', $memberProperty.Name))[0]
          if ($container.Id -ne $memberProperty.Name) {
            throw "Docker network $name returned a container identity mismatch."
          }
          [pscustomobject]@{
            Name = $memberProperty.Value.Name
            Project = $container.Config.Labels.'com.docker.compose.project'
            Service = $container.Config.Labels.'com.docker.compose.service'
          }
        }
      }
    )
    Assert-LocalStagingNetworkOwners `
      -NetworkName $name `
      -ExpectedProject $project `
      -ExpectedServiceNames $expectedServices `
      -Members $attachedMembers

    $foundNetworks[$logicalName] = $true
  }

  $foundVolumes = @{}
  foreach ($logicalName in $volumeNames.Keys) {
    $name = "$project-$($volumeNames[$logicalName])"
    $inspected = Get-OptionalDockerJson -DockerArguments @('volume', 'inspect', $name)
    if ($null -eq $inspected) {
      continue
    }
    $volume = @($inspected)[0]
    if ($volume.Name -ne $name -or
        $volume.Labels.'com.docker.compose.project' -ne $project -or
        $volume.Labels.'com.docker.compose.volume' -ne $logicalName) {
      throw "Existing Docker volume $name does not have the approved project labels and identity."
    }
    Assert-LocalStagingResourceOwner `
      -ResourceName $name `
      -ExpectedOwnerPath $expectedOwnerPath `
      -ActualOwnerPath (Get-LocalStagingLabelValue -Labels $volume.Labels -Name $resourceOwnerLabel)
    $foundVolumes[$logicalName] = $true
  }

  $namedContainers = @(& docker ps --all --format '{{.Names}}' | Where-Object { $_.StartsWith("$project-") })
  $foundContainers = @{}
  foreach ($name in $namedContainers) {
    $container = Get-DockerContainerByName -Name $name
    $service = $container.Config.Labels.'com.docker.compose.service'
    if ($container.Config.Labels.'com.docker.compose.project' -ne $project -or
        $service -notin $knownServices) {
      throw "Container $name does not belong to the approved v3 Compose project."
    }
    Assert-LocalStagingComposeOwner `
      -Service $service `
      -ExpectedWorkingDirectory $expectedOwnerPath `
      -ActualWorkingDirectory $container.Config.Labels.'com.docker.compose.project.working_dir' `
      -ExpectedConfigFiles $expectedComposeFiles `
      -ActualConfigFiles $container.Config.Labels.'com.docker.compose.project.config_files'
    $foundContainers[$service] = $true
  }

  $totalFound = $foundNetworks.Count + $foundVolumes.Count + $namedContainers.Count
  if ($totalFound -eq 0) {
    return $false
  }

  if ($foundNetworks.Count -ne $networks.Count -or
      $foundVolumes.Count -ne $volumeNames.Count -or
      $namedContainers.Count -eq 0) {
    throw 'The v3 lab has a partial resource set. Compose is blocked to avoid reconciling or recreating existing resources.'
  }

  foreach ($service in $runtimeServices) {
    if (-not $foundContainers.ContainsKey($service)) {
      throw "Expected v3 runtime container for $service is missing; Compose is blocked."
    }
    $container = Get-DockerContainerByName -Name "$project-$service-1"
    $imageMatches = $container.Config.Image -eq $expectedImages[$service]
    if (-not $imageMatches -and $AllowPreviousRuntimeImages -and
        $previousRuntimeImages.ContainsKey($service)) {
      $imageMatches = $container.Config.Image -eq $previousRuntimeImages[$service]
    }
    if (-not $imageMatches -or
        $container.HostConfig.NetworkMode -ne $expectedNetworkMode[$service]) {
      throw "The image or primary network of v3 service $service differs from the approved configuration."
    }

    $requiredVolumes = switch ($service) {
      'postgres' { @("$project-postgres-data", "$project-postgres-secrets") }
      'api' { @("$project-api-secrets", "$project-uploads") }
      default { @() }
    }
    $mountedNamedVolumes = @($container.Mounts | Where-Object { $_.Type -eq 'volume' } | ForEach-Object { $_.Name } | Sort-Object)
    $expectedMountedVolumes = @($requiredVolumes | Sort-Object)
    if (Compare-Object -ReferenceObject $expectedMountedVolumes -DifferenceObject $mountedNamedVolumes) {
      throw "Named-volume mounts for v3 service $service differ from the approved configuration."
    }

    $portBindingProperties = @()
    if ($null -ne $container.HostConfig.PortBindings) {
      $portBindingProperties = @($container.HostConfig.PortBindings.PSObject.Properties)
    }
    if ($service -eq 'postgres' -and $portBindingProperties.Count -gt 0) {
      throw 'The v3 PostgreSQL container unexpectedly publishes a host port.'
    }

    if ($service -in @('api', 'web', 'mail-sink')) {
      $expectedPort = $expectedHostBindings[$service]
      $configuredBinding = $container.HostConfig.PortBindings.PSObject.Properties[$expectedPort.containerPort]
      $configuredBindingValues = @()
      if ($null -ne $configuredBinding) {
        $configuredBindingValues = @($configuredBinding.Value | Where-Object { $null -ne $_ })
      }
      if ($portBindingProperties.Count -ne 1 -or
          $portBindingProperties[0].Name -ne $expectedPort.containerPort -or
          $configuredBindingValues.Count -ne 1 -or
          $configuredBindingValues[0].HostIp -ne '127.0.0.1' -or
          $configuredBindingValues[0].HostPort -ne $expectedPort.hostPort) {
        throw "Configured host binding for v3 service $service is not the approved loopback port."
      }

      $effectiveBinding = $container.NetworkSettings.Ports.PSObject.Properties[$expectedPort.containerPort]
      $effectiveBindingValues = @()
      if ($null -ne $effectiveBinding) {
        $effectiveBindingValues = @($effectiveBinding.Value | Where-Object { $null -ne $_ })
      }
      $activeEffectiveBindings = @(
        foreach ($property in $container.NetworkSettings.Ports.PSObject.Properties) {
          foreach ($binding in @($property.Value | Where-Object { $null -ne $_ })) {
            [pscustomobject]@{ Port = $property.Name; Binding = $binding }
          }
        }
      )
      if ($activeEffectiveBindings.Count -gt 0 -and
          ($activeEffectiveBindings.Count -ne 1 -or
           $activeEffectiveBindings[0].Port -ne $expectedPort.containerPort -or
           $activeEffectiveBindings[0].Binding.HostIp -ne '127.0.0.1' -or
           $activeEffectiveBindings[0].Binding.HostPort -ne $expectedPort.hostPort)) {
        throw "Effective host bindings for v3 service $service include an unexpected port or host address."
      }
      if (-not $AllowMissingPublishedPorts -and
          $activeEffectiveBindings.Count -ne 1) {
        throw "Effective host binding for v3 service $service is missing or not loopback-only."
      }
    }

    $status = $container.State.Status
    $actualNetworks = @($container.NetworkSettings.Networks.PSObject.Properties.Name | Sort-Object)
    $expectedNetworks = @($serviceNetworks[$service] | ForEach-Object { "$project-$_" } | Sort-Object)
    $requireCompleteNetworks = $status -eq 'running' -and -not $AllowDetachedRuntime
    Assert-LocalStagingNetworkMembership `
      -Service $service `
      -ActualNetworkNames $actualNetworks `
      -ExpectedNetworkNames $expectedNetworks `
      -RequireAllExpected:$requireCompleteNetworks
  }

  return $true
}

function Ensure-ServiceNetworks {
  param([Parameter(Mandatory = $true)][string]$Service)

  $name = "$project-$Service-1"
  $container = Get-DockerContainerByName -Name $name
  if ($container.State.Status -ne 'running') {
    throw "Cannot connect networks while v3 service $Service is not running."
  }

  foreach ($logicalName in $serviceNetworks[$Service]) {
    $networkName = "$project-$logicalName"
    $container = Get-DockerContainerByName -Name $name
    $attached = @($container.NetworkSettings.Networks.PSObject.Properties.Name)
    if ($networkName -notin $attached) {
      & docker network connect --alias $Service $networkName $name 2>$null
      if ($LASTEXITCODE -ne 0) {
        throw "Could not attach v3 service $Service to its verified $logicalName network."
      }
    }
  }

  $container = Get-DockerContainerByName -Name $name
  $actual = @($container.NetworkSettings.Networks.PSObject.Properties.Name | Sort-Object)
  $expected = @($serviceNetworks[$Service] | ForEach-Object { "$project-$_" } | Sort-Object)
  if (Compare-Object -ReferenceObject $expected -DifferenceObject $actual) {
    throw "Network membership for v3 service $Service is not exact after recovery."
  }
}

function Test-EffectiveHostPortBindings {
  foreach ($service in @('api', 'web', 'mail-sink')) {
    $container = Get-DockerContainerByName -Name "$project-$service-1"
    $expectedPort = $expectedHostBindings[$service]
    $effectiveBinding = $container.NetworkSettings.Ports.PSObject.Properties[$expectedPort.containerPort]
    $effectiveBindingValues = @()
    if ($null -ne $effectiveBinding) {
      $effectiveBindingValues = @($effectiveBinding.Value | Where-Object { $null -ne $_ })
    }
    if ($effectiveBindingValues.Count -ne 1 -or
        $effectiveBindingValues[0].HostIp -ne '127.0.0.1' -or
        $effectiveBindingValues[0].HostPort -ne $expectedPort.hostPort) {
      return $false
    }
  }
  return $true
}

function Wait-ForHealthyContainer {
  param([Parameter(Mandatory = $true)][string]$Service)

  $name = "$project-$Service-1"
  $deadline = (Get-Date).AddSeconds(120)
  do {
    $container = Get-DockerContainerByName -Name $name
    if ($container.State.Status -eq 'exited' -or $container.State.Status -eq 'dead') {
      throw "Verified v3 service $Service stopped during startup (exit $($container.State.ExitCode))."
    }
    if ($container.State.Status -eq 'running' -and
        $container.State.Health -and $container.State.Health.Status -eq 'healthy') {
      return
    }
    Start-Sleep -Seconds 2
  } while ((Get-Date) -lt $deadline)

  throw "Verified v3 service $Service did not become healthy within 120 seconds."
}

function Get-PostgresPersistenceSnapshot {
  $postgres = Get-DockerContainerByName -Name "$project-postgres-1"
  $dataMounts = @($postgres.Mounts | Where-Object {
      $_.Type -eq 'volume' -and $_.Destination -eq '/var/lib/postgresql/data'
    })
  if ($postgres.Config.Labels.'com.docker.compose.project' -ne $project -or
      $postgres.Config.Labels.'com.docker.compose.service' -ne 'postgres' -or
      $postgres.Config.Image -ne $expectedImages.postgres -or
      $postgres.State.Status -ne 'running' -or
      -not $postgres.State.Health -or $postgres.State.Health.Status -ne 'healthy' -or
      $dataMounts.Count -ne 1 -or
      $dataMounts[0].Name -ne "$project-postgres-data" -or
      -not $dataMounts[0].RW) {
    throw 'The verified v3 PostgreSQL identity, health, or persistent data mount is not ready; no container was recreated.'
  }
  return [pscustomobject]@{
    Id = $postgres.Id
    DataVolume = $dataMounts[0].Name
  }
}

function Assert-PostgresPersistenceUnchanged {
  param([Parameter(Mandatory = $true)][pscustomobject]$Before)

  $after = Get-PostgresPersistenceSnapshot
  if ($after.Id -ne $Before.Id -or $after.DataVolume -ne $Before.DataVolume) {
    throw 'PostgreSQL container or persistent data volume changed unexpectedly; inspect the lab before further operations.'
  }
}

function Restore-PreviousRuntimeImages {
  param([Parameter(Mandatory = $true)][pscustomobject]$PostgresBefore)

  $rollbackArguments = @(
    '--project-name', $project, '-f', $composeFile,
    'up', '--detach', '--no-deps', '--force-recreate', '--no-build',
    '--pull', 'never', 'api', 'web'
  )
  & docker compose @rollbackArguments
  if ($LASTEXITCODE -ne 0) {
    throw 'The current-release v3 runtime failed and rollback to the pre-existing images also failed.'
  }

  foreach ($service in @('api', 'web')) {
    Wait-ForHealthyContainer -Service $service
    $container = Get-DockerContainerByName -Name "$project-$service-1"
    $image = @(Invoke-DockerJson -DockerArguments @('image', 'inspect', $previousRuntimeImages[$service]))[0]
    if ($container.Config.Image -ne $previousRuntimeImages[$service] -or
        $container.Image -ne $image.Id) {
      throw "Automatic rollback did not restore the previous v3 $service image."
    }
  }
  [void](Assert-ExistingResourceIdentity -AllowMissingPublishedPorts -AllowPreviousRuntimeImages)
  Assert-PostgresPersistenceUnchanged -Before $PostgresBefore
}

function Restore-ApiImageSnapshot {
  param(
    [Parameter(Mandatory = $true)][string]$ImageId,
    [Parameter(Mandatory = $true)][pscustomobject]$PostgresBefore
  )

  & docker image tag $ImageId $expectedImages.api
  if ($LASTEXITCODE -ne 0) {
    throw 'The prior current-release API image could not be restored to its local validation tag.'
  }
  $rollbackArguments = @('--project-name', $project) + $composeFileArguments + @(
    'up', '--detach', '--no-deps', '--force-recreate', '--no-build', '--pull', 'never', 'api'
  )
  & docker compose @rollbackArguments
  if ($LASTEXITCODE -ne 0) {
    throw 'The current-release API refresh failed and its prior local image could not be restarted.'
  }
  Wait-ForHealthyContainer -Service 'api'
  $api = Get-DockerContainerByName -Name "$project-api-1"
  if ($api.Image -ne $ImageId -or $api.Config.Image -ne $expectedImages.api) {
    throw 'The API rollback did not restore the exact pre-refresh image ID.'
  }
  [void](Assert-ExistingResourceIdentity -AllowMissingPublishedPorts)
  Assert-PostgresPersistenceUnchanged -Before $PostgresBefore
}

function Start-ExactContainer {
  param([Parameter(Mandatory = $true)][string]$Service)

  $name = "$project-$Service-1"
  $container = Get-DockerContainerByName -Name $name
  if ($container.State.Status -eq 'restarting') {
    & docker stop --time 10 $name 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) {
      throw "Could not stop the restarting v3 service $Service safely."
    }
  }

  $container = Get-DockerContainerByName -Name $name
  if ($container.State.Status -ne 'running') {
    & docker start $name 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) {
      throw "Could not start the existing v3 service $Service."
    }
  }
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw 'Docker CLI is unavailable.'
}

if ($Operation -eq 'verify') {
  if ($Arguments.Count -ne 0) { throw 'verify does not accept additional arguments.' }
  $dockerVersion = & docker info --format '{{.ServerVersion}}' 2>$null
  if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace(($dockerVersion -join ''))) {
    throw 'Docker Engine is unavailable.'
  }
  $exists = Assert-ExistingResourceIdentity
  if (-not $exists) {
    throw 'The approved v3 Docker resources were not found.'
  }
  foreach ($service in $runtimeServices) {
    $container = Get-DockerContainerByName -Name "$project-$service-1"
    Write-Output ("{0}: {1}" -f $service, $container.State.Status)
  }
  Write-Output 'PASS: v3 Compose project, internal networks, named volumes, and container ownership match.'
  return
}

if ($Operation -eq 'verify-runtime-role') {
  if ($Arguments.Count -ne 0) { throw 'verify-runtime-role does not accept additional arguments.' }
  if (-not (Assert-ExistingResourceIdentity -AllowMissingPublishedPorts)) {
    throw 'The approved v3 Docker resources were not found.'
  }
  $api = Get-DockerContainerByName -Name "$project-api-1"
  if ($api.State.Status -ne 'running' -or
      -not $api.State.Health -or $api.State.Health.Status -ne 'healthy') {
    throw 'The v3 API is not healthy; runtime identity was not checked.'
  }
  & docker exec "$project-api-1" node /opt/verify-runtime-role.cjs
  if ($LASTEXITCODE -ne 0) {
    throw 'Runtime role verification failed.'
  }
  return
}

if ($Operation -eq 'resume') {
  if ($Arguments.Count -ne 0) { throw 'resume does not accept additional arguments.' }
  $dockerVersion = & docker info --format '{{.ServerVersion}}' 2>$null
  if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace(($dockerVersion -join ''))) {
    throw 'Docker Engine is unavailable.'
  }
  if (-not (Assert-ExistingResourceIdentity -AllowDetachedRuntime -AllowMissingPublishedPorts)) {
    throw 'The approved v3 Docker resources were not found; recovery will not create or initialize resources.'
  }

  foreach ($service in @('postgres', 'mail-sink')) {
    Start-ExactContainer -Service $service
    Ensure-ServiceNetworks -Service $service
    Wait-ForHealthyContainer -Service $service
  }

  Start-ExactContainer -Service 'api'
  Ensure-ServiceNetworks -Service 'api'
  Wait-ForHealthyContainer -Service 'api'

  Start-ExactContainer -Service 'web'
  Ensure-ServiceNetworks -Service 'web'
  Wait-ForHealthyContainer -Service 'web'

  [void](Assert-ExistingResourceIdentity -AllowMissingPublishedPorts)
  if (Test-EffectiveHostPortBindings) {
    Write-Output 'PASS: existing v3 containers resumed, attached only to their verified internal networks, and loopback host ports are active.'
  } else {
    Write-Warning 'Internal v3 runtime recovery passed, but Docker is not reporting effective loopback host port mappings; host HTTP checks remain blocked.'
  }
  return
}

if ([string]::IsNullOrWhiteSpace($env:DUSEMA_STAGING_SECRETS_DIR) -or
    -not (Test-Path -LiteralPath $env:DUSEMA_STAGING_SECRETS_DIR -PathType Container)) {
  $env:DUSEMA_STAGING_SECRETS_DIR = Resolve-ExistingSecretsDirectory
}

$overrideArguments = @('--project-name', '-p', '--file', '-f', '--env-file')
foreach ($argument in $Arguments) {
  if ($argument -in $overrideArguments -or $argument -match '^(--project-name|--file|--env-file)=') {
    throw 'Project and Compose-file overrides are not permitted by the v3 guard.'
  }
}

$env:DUSEMA_STAGING_RESOURCE_PREFIX = $project
$env:DUSEMA_STAGING_OWNER_PATH = $expectedOwnerPath
$env:DUSEMA_STAGING_FRONTEND_SUBNET = $networks.frontend
$env:DUSEMA_STAGING_DATABASE_SUBNET = $networks.database
$env:DUSEMA_STAGING_MAIL_SUBNET = $networks.mail

Assert-ComposeConfig
$hasResources = if ($Operation -in @('run-e2e', 'config', 'ps', 'migrate-current-schema', 'rebuild-current-runtime', 'refresh-current-api', 'recreate-published-runtime', 'refresh-e2e-proxy')) {
  if ($Operation -eq 'rebuild-current-runtime') {
    Assert-ExistingResourceIdentity -AllowMissingPublishedPorts -AllowPreviousRuntimeImages
  } else {
    Assert-ExistingResourceIdentity -AllowMissingPublishedPorts
  }
} else {
  Assert-ExistingResourceIdentity
}

if ($Operation -eq 'initialize') {
  if ($hasResources -or $Arguments.Count -ne 0) {
    throw 'Initialization is allowed only when no v3 project resources exist; this guard never tears down or reinitializes a lab.'
  }
  $composeBaseArguments = @('--project-name', $project) + $composeFileArguments
  $buildArguments = $composeBaseArguments + @(
    'build', '--pull=false', 'api', 'web', 'postgres-rls-integration'
  )
  & docker compose @buildArguments
  if ($LASTEXITCODE -ne 0) {
    throw 'The isolated v3 image build failed before any PostgreSQL resources were initialized.'
  }

  $materializerArguments = $composeBaseArguments + @(
    '--profile', 'initialize', 'run', '--rm', '--no-deps', '--pull', 'never', 'secret-materializer'
  )
  & docker compose @materializerArguments
  if ($LASTEXITCODE -ne 0) {
    throw 'Synthetic secrets could not be materialized; no PostgreSQL container was started.'
  }

  $databaseArguments = $composeBaseArguments + @(
    'up', '--detach', '--no-deps', '--no-build', '--pull', 'never', 'postgres', 'mail-sink'
  )
  & docker compose @databaseArguments
  if ($LASTEXITCODE -ne 0) {
    throw 'The isolated PostgreSQL/mail-sink services could not be started; created resources were preserved.'
  }
  Wait-ForHealthyContainer -Service 'postgres'
  Wait-ForHealthyContainer -Service 'mail-sink'

  $initializeArguments = $composeBaseArguments + @(
    '--profile', 'initialize', 'up', '--detach', '--no-build', '--pull', 'never',
    'finalize-database-bootstrap'
  )
  & docker compose @initializeArguments
  if ($LASTEXITCODE -ne 0) {
    throw 'The clean database initialization graph failed; synthetic resources were preserved for diagnosis.'
  }
  foreach ($service in @(
      'database-role-bootstrap', 'initial-migrator', 'initial-migration-membership-probe',
      'audit-key-provisioner', 'migration-maintenance-provisioner',
      'revoke-migrator-function-owner', 'postgres-rls-integration',
      'catalog-seed', 'finalize-database-bootstrap'
    )) {
    $container = Get-DockerContainerByName -Name "$project-$service-1"
    if ($container.State.Status -ne 'exited' -or $container.State.ExitCode -ne 0) {
      throw "Initial v3 service $service did not complete successfully; no resources were removed."
    }
  }

  foreach ($service in @('api', 'web')) {
    $runtimeArguments = $composeBaseArguments + @(
      'up', '--detach', '--no-deps', '--no-build', '--pull', 'never', $service
    )
    & docker compose @runtimeArguments
    if ($LASTEXITCODE -ne 0) {
      throw "The initialized v3 $service service did not start; initialization services were not rerun."
    }
    if ($service -eq 'api') {
      Wait-ForHealthyContainer -Service 'api'
    }
  }
  $api = Get-DockerContainerByName -Name "$project-api-1"
  & docker exec $api.Id node /opt/verify-runtime-role.cjs
  if ($LASTEXITCODE -ne 0) {
    throw 'The initialized runtime role failed its PostgreSQL privilege check; existing resources were preserved.'
  }
  $composeOperation = @('ps')
}
elseif ($Operation -eq 'rebuild-current-runtime') {
  if (-not $hasResources -or $Arguments.Count -ne 0) {
    throw 'rebuild-current-runtime requires the complete verified v3 project and accepts no extra arguments.'
  }
  $postgresBefore = Get-PostgresPersistenceSnapshot
  foreach ($service in @('api', 'web')) {
    $container = Get-DockerContainerByName -Name "$project-$service-1"
    $oldImage = @(Invoke-DockerJson -DockerArguments @('image', 'inspect', $previousRuntimeImages[$service]))[0]
    if ($container.Config.Image -ne $previousRuntimeImages[$service] -or
        $container.Image -ne $oldImage.Id -or
        $container.State.Status -ne 'running' -or
        -not $container.State.Health -or $container.State.Health.Status -ne 'healthy') {
      throw "The current v3 $service container is not healthy on its pre-existing image; rebuild is blocked."
    }
  }

  $buildArguments = @('--project-name', $project) + $composeFileArguments + @('build', '--pull=false', 'api', 'web')
  & docker compose @buildArguments
  if ($LASTEXITCODE -ne 0) {
    throw 'The isolated v3 API/web build failed before any runtime container was replaced.'
  }
  $approvedImageIds = @{}
  foreach ($service in @('api', 'web')) {
    $image = @(Invoke-DockerJson -DockerArguments @('image', 'inspect', $expectedImages[$service]))[0]
    $approvedImageIds[$service] = $image.Id
  }
  $composeOperation = @(
    'up', '--detach', '--no-deps', '--force-recreate', '--no-build',
    '--pull', 'never', 'api', 'web'
  )
}
elseif ($Operation -eq 'run-e2e') {
  $allowedFocusedSpecs = @(
    'e2e/employee-disbursements-smoke.spec.ts',
    'e2e/product-tax-declaration-proposals-smoke.spec.ts'
  )
  if (-not $hasResources -or $Arguments.Count -gt 1 -or
      ($Arguments.Count -eq 1 -and $Arguments[0] -notin $allowedFocusedSpecs)) {
    throw 'E2E requires the verified existing v3 lab; it accepts no arguments or one approved focused spec.'
  }
  foreach ($service in $runtimeServices) {
    $container = Get-DockerContainerByName -Name "$project-$service-1"
    if ($container.State.Status -ne 'running' -or
        ($container.State.Health -and $container.State.Health.Status -ne 'healthy')) {
      throw "E2E is blocked because the v3 $service service is not healthy."
    }
  }
  $webTls = Get-DockerContainerByName -Name "$project-web-tls-1"
  if ($webTls.Config.Labels.'com.docker.compose.project' -ne $project -or
      $webTls.Config.Labels.'com.docker.compose.service' -ne 'web-tls' -or
      $webTls.Config.Image -ne 'dusema-goal02-release-control-e2e:local' -or
      $webTls.HostConfig.NetworkMode -ne "$project-frontend") {
    throw 'E2E requires the exact v3 web-tls service identity and internal network mode.'
  }
  $expectedProxyPath = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'web-tls-proxy.cjs'))
  $proxyMounts = @($webTls.Mounts | Where-Object {
      $_.Type -eq 'bind' -and $_.Destination -eq '/opt/web-tls-proxy.cjs' -and -not $_.RW
    })
  if ($proxyMounts.Count -ne 1 -or
      [System.IO.Path]::GetFullPath($proxyMounts[0].Source) -ne $expectedProxyPath) {
    throw 'The v3 web-tls service does not use the expected read-only local proxy script.'
  }
  $webTlsPorts = @()
  if ($null -ne $webTls.HostConfig.PortBindings) {
    $webTlsPorts = @($webTls.HostConfig.PortBindings.PSObject.Properties)
  }
  if ($webTlsPorts.Count -gt 0) {
    throw 'The v3 web-tls service must not publish a host port.'
  }
  if ($webTls.State.Status -in @('dead', 'restarting')) {
    throw "The exact v3 web-tls service cannot be resumed from state $($webTls.State.Status)."
  }
  Start-ExactContainer -Service 'web-tls'
  Ensure-ServiceNetworks -Service 'web-tls'
  Wait-ForHealthyContainer -Service 'web-tls'
  $webTls = Get-DockerContainerByName -Name "$project-web-tls-1"
  $webTlsNetworks = @($webTls.NetworkSettings.Networks.PSObject.Properties.Name | Sort-Object)
  if (Compare-Object -ReferenceObject @("$project-frontend") -DifferenceObject $webTlsNetworks) {
    throw 'The resumed v3 web-tls service is not attached exclusively to the approved internal frontend network.'
  }
  $composeOperation = @('--profile', 'e2e', 'run', '--no-deps', '--rm', 'e2e')
  if ($Arguments.Count -eq 1) {
    $composeOperation += @('node', 'deploy/local-staging/run-e2e.cjs', $Arguments[0])
  }
}
elseif ($Operation -eq 'refresh-current-api') {
  if (-not $hasResources -or $Arguments.Count -ne 0) {
    throw 'refresh-current-api requires the complete verified v3 lab and accepts no extra arguments.'
  }
  $postgresBefore = Get-PostgresPersistenceSnapshot
  $api = Get-DockerContainerByName -Name "$project-api-1"
  $apiImage = @(Invoke-DockerJson -DockerArguments @('image', 'inspect', $expectedImages.api))[0]
  if ($api.State.Status -ne 'running' -or
      -not $api.State.Health -or $api.State.Health.Status -ne 'healthy' -or
      $api.Config.Image -ne $expectedImages.api -or $api.Image -ne $apiImage.Id) {
    throw 'The current-release API must be healthy on its verified local image before refresh.'
  }
  $previousApiImageId = $api.Image
  $buildArguments = @('--project-name', $project) + $composeFileArguments + @('build', '--pull=false', 'api')
  & docker compose @buildArguments
  if ($LASTEXITCODE -ne 0) {
    & docker image tag $previousApiImageId $expectedImages.api
    if ($LASTEXITCODE -ne 0) {
      throw 'The API build failed and the prior local image tag could not be restored.'
    }
    Assert-PostgresPersistenceUnchanged -Before $postgresBefore
    throw 'The isolated current-release API build failed before any runtime container was replaced.'
  }
  $approvedApiImageId = @(Invoke-DockerJson -DockerArguments @('image', 'inspect', $expectedImages.api))[0].Id
  $composeOperation = @('up', '--detach', '--no-deps', '--force-recreate', '--no-build', '--pull', 'never', 'api')
}
elseif ($Operation -eq 'migrate-current-schema') {
  if (-not $hasResources -or $Arguments.Count -ne 0) {
    throw 'migrate-current-schema requires the complete verified v3 lab and accepts no extra arguments.'
  }
  $postgresBefore = Get-PostgresPersistenceSnapshot
  $api = Get-DockerContainerByName -Name "$project-api-1"
  $apiImage = @(Invoke-DockerJson -DockerArguments @('image', 'inspect', $expectedImages.api))[0]
  if ($api.State.Status -ne 'running' -or
      -not $api.State.Health -or $api.State.Health.Status -ne 'healthy' -or
      $api.Config.Image -ne $expectedImages.api -or $api.Image -ne $apiImage.Id) {
    throw 'The current-release API must be healthy on the verified local image before staging migrations can run.'
  }
  $composeOperation = @('run', '--no-deps', '--rm', '--pull', 'never', 'migrator')
}
elseif ($Operation -eq 'recreate-published-runtime') {
  if ($Arguments.Count -ne 0) {
    throw 'recreate-published-runtime does not accept additional arguments.'
  }
  if (-not $hasResources) {
    throw 'The complete verified v3 project is required; published runtime recreation is blocked.'
  }

  $postgresBefore = Get-PostgresPersistenceSnapshot

  $approvedImageIds = @{}
  foreach ($service in @('api', 'web', 'mail-sink')) {
    $container = Get-DockerContainerByName -Name "$project-$service-1"
    if ($container.State.Status -ne 'running' -or
        -not $container.State.Health -or $container.State.Health.Status -ne 'healthy') {
      throw "The v3 $service service must be running and healthy before its published runtime container is recreated."
    }
    $image = @(Invoke-DockerJson -DockerArguments @('image', 'inspect', $expectedImages[$service]))[0]
    if ($container.Config.Image -ne $expectedImages[$service] -or
        $container.Image -ne $image.Id) {
      throw "The local v3 $service image tag no longer identifies the image used by its healthy container; no runtime container was recreated."
    }
    $approvedImageIds[$service] = $image.Id
  }
  if (-not (Get-Command Get-NetTCPConnection -ErrorAction SilentlyContinue)) {
    throw 'Cannot verify Windows listener conflicts for the approved staging host ports; no runtime container was recreated.'
  }
  foreach ($binding in $expectedHostBindings.Values) {
    $port = [int]$binding.hostPort
    $listeners = @(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue)
    if ($listeners.Count -gt 0) {
      throw "Host port $port is already listening; no runtime container was recreated."
    }
  }

  $composeOperation = @(
    'up', '--detach', '--no-deps', '--force-recreate', '--no-build',
    '--pull', 'never', 'api', 'web', 'mail-sink'
  )
}
elseif ($Operation -eq 'refresh-e2e-proxy') {
  if ($Arguments.Count -ne 0) {
    throw 'refresh-e2e-proxy does not accept additional arguments.'
  }
  if (-not $hasResources) {
    throw 'The complete verified v3 project is required; E2E proxy refresh is blocked.'
  }

  $webTls = Get-DockerContainerByName -Name "$project-web-tls-1"
  $proxyMounts = @($webTls.Mounts | Where-Object {
      $_.Type -eq 'bind' -and $_.Destination -eq '/opt/web-tls-proxy.cjs' -and -not $_.RW
    })
  $hostPortProperties = @()
  if ($null -ne $webTls.HostConfig.PortBindings) {
    $hostPortProperties = @($webTls.HostConfig.PortBindings.PSObject.Properties)
  }
  $networkNames = @($webTls.NetworkSettings.Networks.PSObject.Properties.Name | Sort-Object)
  if ($webTls.Config.Labels.'com.docker.compose.project' -ne $project -or
      $webTls.Config.Labels.'com.docker.compose.service' -ne 'web-tls' -or
      $webTls.Config.Image -ne $expectedImages.'web-tls' -or
      $webTls.HostConfig.NetworkMode -ne $expectedNetworkMode.'web-tls' -or
      $webTls.State.Status -ne 'running' -or
      -not $webTls.State.Health -or $webTls.State.Health.Status -ne 'healthy' -or
      $proxyMounts.Count -ne 1 -or $webTls.Mounts.Count -ne 1 -or
      $hostPortProperties.Count -gt 0 -or
      (Compare-Object -ReferenceObject @("$project-frontend") -DifferenceObject $networkNames)) {
    throw 'The existing web-tls container is not the exact healthy, unprivileged v3 E2E proxy; it was not recreated.'
  }
  $proxyImage = @(Invoke-DockerJson -DockerArguments @('image', 'inspect', $expectedImages.'web-tls'))[0]
  if ($webTls.Image -ne $proxyImage.Id) {
    throw 'The local E2E proxy image tag differs from the image used by the existing v3 container; it was not recreated.'
  }
  $postgresBefore = Get-PostgresPersistenceSnapshot
  $composeOperation = @(
    '--profile', 'e2e', 'up', '--detach', '--no-deps', '--force-recreate',
    '--no-build', '--pull', 'never', 'web-tls'
  )
}
else {
  if (-not $hasResources) {
    throw 'The verified v3 project resources do not exist.'
  }

  switch ($Operation) {
    'config' {
      if ($Arguments.Count -ne 0) { throw 'config does not accept additional arguments.' }
      $composeOperation = @('config', '--format', 'json')
    }
    'ps' { $composeOperation = @('ps') + $Arguments }
    'start' { $composeOperation = @('start') + $Arguments }
    'restart' { $composeOperation = @('restart') + $Arguments }
    'stop' { $composeOperation = @('stop') + $Arguments }
    default { throw 'Unsupported guarded Compose operation.' }
  }
}

if ($Operation -in @('start', 'restart', 'stop')) {
  if ($Arguments.Count -lt 1 -or @($Arguments | Where-Object { $_ -notin $runtimeServices }).Count -gt 0) {
    throw "$Operation accepts only explicit v3 runtime service names."
  }
}

$composeArguments = @('--project-name', $project) + $composeFileArguments + $composeOperation
if ($Operation -eq 'migrate-current-schema') {
  $membershipMayExist = $false
  $migrationExitCode = 1
  $membershipState = Invoke-MigrationMaintenanceAction -Action 'status'
  if ($membershipState -notin @(
      'migration_memberships=none',
      'migration_memberships=expected-set-only',
      'migration_memberships=unexpected'
    )) {
    throw 'Maintenance status returned an unrecognized result; no migration was started.'
  }
  if ($membershipState -ne 'migration_memberships=none') {
    [void](Invoke-MigrationMaintenanceAction -Action 'revoke')
    if ((Invoke-MigrationMaintenanceAction -Action 'status') -ne 'migration_memberships=none') {
      throw 'Residual migrator memberships remain after recovery; no migration was started.'
    }
  }

  try {
    $membershipMayExist = $true
    [void](Invoke-MigrationMaintenanceAction -Action 'grant')
    if ((Invoke-MigrationMaintenanceAction -Action 'status') -ne 'migration_memberships=expected-set-only') {
      throw 'Temporary migrator membership postcondition failed; migration was not started.'
    }
    $probeArguments = @('--project-name', $project) + $composeFileArguments + @(
      '--profile', 'operations', 'run', '--rm', '--no-deps', '--pull', 'never',
      'migration-membership-probe'
    )
    & docker compose @probeArguments
    if ($LASTEXITCODE -ne 0) {
      throw 'The migrator SET-only privilege probe failed; schema migration was not started.'
    }
    & docker compose @composeArguments
    $migrationExitCode = $LASTEXITCODE
  }
  finally {
    if ($membershipMayExist) {
      [void](Invoke-MigrationMaintenanceAction -Action 'revoke')
      if ((Invoke-MigrationMaintenanceAction -Action 'status') -ne 'migration_memberships=none') {
        throw 'Temporary migrator memberships remain after revocation; recover before retrying.'
      }
    }
  }

  Assert-PostgresPersistenceUnchanged -Before $postgresBefore
  if ($migrationExitCode -ne 0) {
    throw 'The isolated v3 migration failed; temporary memberships were revoked. Inspect migration state before retrying.'
  }
  & docker exec "$project-api-1" node /opt/verify-runtime-role.cjs
  if ($LASTEXITCODE -ne 0) {
    throw 'Current schema migration succeeded and PostgreSQL identity/data volume are unchanged, but runtime privilege verification failed.'
  }
  Write-Output 'PASS: migrator memberships were temporarily granted, revoked, and verified absent; PostgreSQL identity/data volume are unchanged and runtime privilege checks passed.'
  return
}

& docker compose @composeArguments
if ($LASTEXITCODE -ne 0) {
  if ($Operation -eq 'rebuild-current-runtime') {
    Restore-PreviousRuntimeImages -PostgresBefore $postgresBefore
    throw 'The current-release API/web recreation failed; the pre-existing healthy images were restored and PostgreSQL was unchanged.'
  }
  if ($Operation -eq 'migrate-current-schema') {
    Assert-PostgresPersistenceUnchanged -Before $postgresBefore
    throw 'The isolated v3 migration command failed; PostgreSQL identity and data volume are unchanged, but migration state must be inspected before retrying.'
  }
  if ($Operation -eq 'refresh-current-api') {
    Restore-ApiImageSnapshot -ImageId $previousApiImageId -PostgresBefore $postgresBefore
    throw 'The isolated current-release API recreation failed; its exact prior image was restored and PostgreSQL was unchanged.'
  }
  throw "Guarded Compose operation failed with exit code $LASTEXITCODE."
}

if ($Operation -eq 'migrate-current-schema') {
  Assert-PostgresPersistenceUnchanged -Before $postgresBefore
  & docker exec "$project-api-1" node /opt/verify-runtime-role.cjs
  if ($LASTEXITCODE -ne 0) {
    throw 'Current schema migration succeeded and PostgreSQL identity/data volume are unchanged, but runtime privilege verification failed.'
  }
  Write-Output 'PASS: only a disposable v3 one-off migrator ran the current schema migrations; PostgreSQL container and data volume are unchanged and runtime privilege checks passed.'
  return
}

if ($Operation -eq 'refresh-current-api') {
  try {
    Wait-ForHealthyContainer -Service 'api'
    $api = Get-DockerContainerByName -Name "$project-api-1"
    if ($api.Image -ne $approvedApiImageId -or $api.Config.Image -ne $expectedImages.api) {
      throw 'The current-release API is not running the newly verified local image ID.'
    }
    [void](Assert-ExistingResourceIdentity -AllowMissingPublishedPorts)
    Assert-PostgresPersistenceUnchanged -Before $postgresBefore
  } catch {
    Restore-ApiImageSnapshot -ImageId $previousApiImageId -PostgresBefore $postgresBefore
    throw 'The refreshed API failed health or identity verification; its prior image was restored and PostgreSQL was unchanged.'
  }
  Write-Output 'PASS: only the isolated v3 API was rebuilt and recreated from the current worktree; its health and image ID are verified and PostgreSQL identity/data volume are unchanged.'
  return
}

if ($Operation -eq 'rebuild-current-runtime') {
  try {
    foreach ($service in @('api', 'web')) {
      Wait-ForHealthyContainer -Service $service
      $container = Get-DockerContainerByName -Name "$project-$service-1"
      if ($container.Image -ne $approvedImageIds[$service]) {
        throw "The current-release v3 $service container does not use its preverified local image ID."
      }
    }
    if (-not (Assert-ExistingResourceIdentity -AllowMissingPublishedPorts)) {
      throw 'The v3 project identity failed after current-release API/web recreation.'
    }
    Assert-PostgresPersistenceUnchanged -Before $postgresBefore
  } catch {
    Restore-PreviousRuntimeImages -PostgresBefore $postgresBefore
    throw 'The current-release API/web health or identity check failed; the pre-existing healthy images were restored and PostgreSQL was unchanged.'
  }
  if (Test-EffectiveHostPortBindings) {
    Write-Output 'PASS: v3 API/web were built with SHA-scoped local tags, are healthy, and use no shared v1/v2 image tags; PostgreSQL identity/data volume are unchanged; loopback ports are active.'
  } else {
    Write-Warning 'v3 API/web were built with SHA-scoped local tags and are healthy; PostgreSQL identity/data volume are unchanged; Docker still does not provide effective host loopback mappings on the internal networks.'
  }
  return
}

if ($Operation -in @('recreate-published-runtime', 'refresh-e2e-proxy')) {
  $servicesToWait = if ($Operation -eq 'recreate-published-runtime') {
    @('api', 'web', 'mail-sink')
  } else {
    @('web-tls')
  }
  foreach ($service in $servicesToWait) {
    Wait-ForHealthyContainer -Service $service
    if ($Operation -eq 'recreate-published-runtime') {
      $container = Get-DockerContainerByName -Name "$project-$service-1"
      if ($container.Image -ne $approvedImageIds[$service]) {
        throw "The recreated v3 $service container does not use the preverified local image ID."
      }
    }
  }
  if (-not (Assert-ExistingResourceIdentity -AllowMissingPublishedPorts)) {
    throw 'The v3 project identity failed after the guarded container recreation.'
  }

  Assert-PostgresPersistenceUnchanged -Before $postgresBefore

  if ($Operation -eq 'refresh-e2e-proxy') {
    $webTls = Get-DockerContainerByName -Name "$project-web-tls-1"
    $proxyPath = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'web-tls-proxy.cjs'))
    $proxyMounts = @($webTls.Mounts | Where-Object {
        $_.Type -eq 'bind' -and $_.Destination -eq '/opt/web-tls-proxy.cjs' -and
        [System.IO.Path]::GetFullPath($_.Source) -eq $proxyPath -and -not $_.RW
      })
    $networkNames = @($webTls.NetworkSettings.Networks.PSObject.Properties.Name | Sort-Object)
    $webTlsPortProperties = @()
    if ($null -ne $webTls.HostConfig.PortBindings) {
      $webTlsPortProperties = @($webTls.HostConfig.PortBindings.PSObject.Properties)
    }
    if ($webTls.Config.Labels.'com.docker.compose.project' -ne $project -or
        $webTls.Config.Labels.'com.docker.compose.service' -ne 'web-tls' -or
        $webTls.Image -ne $proxyImage.Id -or
        $webTls.HostConfig.NetworkMode -ne $expectedNetworkMode.'web-tls' -or
        $webTls.Mounts.Count -ne 1 -or $proxyMounts.Count -ne 1 -or
        $webTlsPortProperties.Count -gt 0 -or
        (Compare-Object -ReferenceObject @("$project-frontend") -DifferenceObject $networkNames)) {
      throw 'The recreated E2E proxy does not have the expected image, read-only worktree mount, and isolated frontend network.'
    }
    Write-Output 'PASS: only the verified v3 E2E proxy was recreated from this worktree; it has no host port or named volume, and PostgreSQL identity/data volume are unchanged.'
    return
  }

  if (Test-EffectiveHostPortBindings) {
    Write-Output 'PASS: only the verified v3 API, web, and mail-sink containers were recreated; PostgreSQL identity and data volume are unchanged; all loopback host ports are active.'
  } else {
    Write-Warning 'The verified v3 API, web, and mail-sink containers are healthy and PostgreSQL identity/data volume are unchanged, but Docker still reports missing effective loopback host mappings. No Docker daemon or Desktop restart was attempted.'
  }
  return
}

if ($Operation -notin @('config', 'ps', 'stop')) {
  if ($Operation -eq 'run-e2e') {
    [void](Assert-ExistingResourceIdentity -AllowMissingPublishedPorts)
    $e2eScope = if ($Arguments.Count -eq 0) { 'complete E2E suite' } else { "focused E2E spec $($Arguments[0])" }
    Write-Output "PASS: the $e2eScope completed inside the verified internal v3 lab; no artifact upload is configured."
  } elseif ($Operation -eq 'initialize') {
    [void](Assert-ExistingResourceIdentity -AllowMissingPublishedPorts)
    if (Test-EffectiveHostPortBindings) {
      Write-Output 'PASS: v3 lab initialized; runtime identity and loopback host port mappings are verified.'
    } else {
      Write-Warning 'v3 lab initialized with verified identity and internal networks, but effective loopback host port mappings are unavailable; host HTTP checks remain blocked.'
    }
  } else {
    [void](Assert-ExistingResourceIdentity)
  }
}
