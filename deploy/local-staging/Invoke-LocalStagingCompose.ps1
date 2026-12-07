[CmdletBinding()]
param(
  [Parameter(Mandatory = $true, Position = 0)]
  [ValidateSet('verify', 'verify-runtime-role', 'config', 'ps', 'initialize', 'resume', 'start', 'restart', 'stop', 'run-e2e')]
  [string]$Operation,

  [Parameter(Position = 1, ValueFromRemainingArguments = $true)]
  [string[]]$Arguments = @()
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'network-membership-guard.ps1')

$project = 'dusema-release-control-staging-v3'
$composeFile = Join-Path $PSScriptRoot 'compose.yaml'
$syntheticSecretsRoot = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Dusema\Goal02ReleaseControl\secrets'
$expectedSecretFiles = @(
  'db-bootstrap-password', 'db-migrator-password', 'db-runtime-password',
  'jwt-secret', 'audit-signing-key', 'smtp-user', 'smtp-password'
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
  audit_provisioner_secrets = 'audit-provisioner-secrets'
  postgres_integration_secrets = 'postgres-integration-secrets'
  uploads = 'uploads'
}
$serviceNetworks = @{
  postgres = @('database')
  'mail-sink' = @('mail')
  api = @('database', 'frontend', 'mail')
  web = @('frontend')
  'web-tls' = @('frontend')
}
$knownServices = @(
  'secret-materializer', 'postgres', 'database-role-bootstrap', 'migrator',
  'catalog-seed', 'mail-sink', 'api', 'web', 'e2e', 'web-tls',
  'audit-key-provisioner', 'finalize-database-bootstrap',
  'postgres-rls-integration', 'revoke-migrator-function-owner'
)
$runtimeServices = @('postgres', 'mail-sink', 'api', 'web')
$expectedNetworkMode = @{
  postgres = "$project-database"
  'mail-sink' = "$project-mail"
  api = "$project-database"
  web = "$project-frontend"
}
$expectedImages = @{
  postgres = 'postgres:17.11-bookworm'
  'mail-sink' = 'node:22.16.0-bookworm-slim'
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

function Get-OptionalDockerJson {
  param([Parameter(Mandatory = $true)][string[]]$DockerArguments)

  $lines = & docker @DockerArguments 2>$null
  if ($LASTEXITCODE -ne 0) {
    return $null
  }
  return (($lines -join "`n") | ConvertFrom-Json)
}

function Assert-ComposeConfig {
  $configLines = & docker compose --project-name $project -f $composeFile config --format json 2>$null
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
        $configured.internal -ne $true -or $configuredSubnet -ne $networks[$logicalName]) {
      throw "Compose network identity or isolation does not match the approved v3 $logicalName network."
    }
  }

  foreach ($volume in $volumeNames.Keys) {
    $configured = $config.volumes.PSObject.Properties[$volume].Value
    if ($null -eq $configured -or $configured.name -ne "$project-$($volumeNames[$volume])") {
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
    throw 'The staging secret directory does not contain exactly the seven expected secret files.'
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
  if ($secretMounts.Count -ne 7 -or $sourceDirectories.Count -ne 1 -or
      @($secretMounts | Where-Object { -not (Test-Path -LiteralPath $_.Source -PathType Leaf) }).Count -gt 0) {
    throw 'The existing v3 synthetic secret source paths could not be verified without reading their contents.'
  }

  return Assert-SyntheticSecretsDirectory -Path $sourceDirectories[0]
}

function Assert-ExistingResourceIdentity {
  param(
    [switch]$AllowDetachedRuntime,
    [switch]$AllowMissingPublishedPorts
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
    if ($container.Config.Image -ne $expectedImages[$service] -or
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
$env:DUSEMA_STAGING_FRONTEND_SUBNET = $networks.frontend
$env:DUSEMA_STAGING_DATABASE_SUBNET = $networks.database
$env:DUSEMA_STAGING_MAIL_SUBNET = $networks.mail

Assert-ComposeConfig
$hasResources = if ($Operation -in @('run-e2e', 'config', 'ps')) {
  Assert-ExistingResourceIdentity -AllowMissingPublishedPorts
} else {
  Assert-ExistingResourceIdentity
}

if ($Operation -eq 'initialize') {
  if ($hasResources -or $Arguments.Count -ne 0) {
    throw 'Initialization is allowed only when no v3 project resources exist; this guard never tears down or reinitializes a lab.'
  }
  $composeOperation = @('up', '--build', '--detach')
}
elseif ($Operation -eq 'run-e2e') {
  if (-not $hasResources -or $Arguments.Count -ne 0) {
    throw 'E2E requires the verified existing v3 lab and uses the fixed --no-deps --rm invocation.'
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

$composeArguments = @('--project-name', $project, '-f', $composeFile) + $composeOperation
& docker compose @composeArguments
if ($LASTEXITCODE -ne 0) {
  throw "Guarded Compose operation failed with exit code $LASTEXITCODE."
}

if ($Operation -notin @('config', 'ps', 'stop')) {
  if ($Operation -eq 'run-e2e') {
    [void](Assert-ExistingResourceIdentity -AllowMissingPublishedPorts)
    Write-Output 'PASS: the complete E2E command completed inside the verified internal v3 lab; no artifact upload is configured.'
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
