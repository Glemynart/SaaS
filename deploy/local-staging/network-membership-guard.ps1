function Assert-LocalStagingNetworkMembership {
  [CmdletBinding()]
  param(
    [Parameter(Mandatory = $true)]
    [string]$Service,

    [Parameter(Mandatory = $true)]
    [AllowEmptyCollection()]
    [string[]]$ActualNetworkNames,

    [Parameter(Mandatory = $true)]
    [string[]]$ExpectedNetworkNames,

    [switch]$RequireAllExpected
  )

  $actual = @($ActualNetworkNames | Sort-Object -Unique)
  $expected = @($ExpectedNetworkNames | Sort-Object -Unique)
  $unexpected = @($actual | Where-Object { $_ -notin $expected })
  if ($unexpected.Count -gt 0) {
    throw "Container $Service has network attachments outside the approved staging set."
  }

  if ($RequireAllExpected) {
    $missing = @($expected | Where-Object { $_ -notin $actual })
    if ($missing.Count -gt 0) {
      throw "Running staging container $Service is missing an approved network attachment."
    }
  }
}

function Assert-LocalStagingNetworkOwners {
  [CmdletBinding()]
  param(
    [Parameter(Mandatory = $true)]
    [string]$NetworkName,

    [Parameter(Mandatory = $true)]
    [string]$ExpectedProject,

    [Parameter(Mandatory = $true)]
    [string[]]$ExpectedServiceNames,

    [Parameter(Mandatory = $true)]
    [AllowEmptyCollection()]
    [object[]]$Members
  )

  foreach ($member in $Members) {
    $expectedContainerName = "$ExpectedProject-$($member.Service)-1"
    if ($member.Project -ne $ExpectedProject -or
        $member.Service -notin $ExpectedServiceNames -or
        $member.Name.TrimStart('/') -ne $expectedContainerName) {
      throw "Docker network $NetworkName has a member outside the approved staging project and service set."
    }
  }
}

function Assert-LocalStagingComposeOwner {
  [CmdletBinding()]
  param(
    [Parameter(Mandatory = $true)]
    [string]$Service,

    [Parameter(Mandatory = $true)]
    [string]$ExpectedWorkingDirectory,

    [Parameter(Mandatory = $true)]
    [string]$ActualWorkingDirectory,

    [Parameter(Mandatory = $true)]
    [string[]]$ExpectedConfigFiles,

    [Parameter(Mandatory = $true)]
    [string]$ActualConfigFiles
  )

  try {
    $expectedDirectory = [IO.Path]::GetFullPath($ExpectedWorkingDirectory)
    $actualDirectory = [IO.Path]::GetFullPath($ActualWorkingDirectory)
    $expectedFiles = @($ExpectedConfigFiles | ForEach-Object { [IO.Path]::GetFullPath($_) } | Sort-Object -Unique)
    $actualFiles = @($ActualConfigFiles -split ',' | ForEach-Object { [IO.Path]::GetFullPath($_.Trim()) } | Sort-Object -Unique)
  }
  catch {
    throw "Container $Service has invalid or missing Compose ownership metadata."
  }

  if (-not [string]::Equals($expectedDirectory, $actualDirectory, [StringComparison]::OrdinalIgnoreCase) -or
      (Compare-Object -ReferenceObject $expectedFiles -DifferenceObject $actualFiles)) {
    throw "Container $Service belongs to a different local staging checkout."
  }
}

function Assert-LocalStagingResourceOwner {
  [CmdletBinding()]
  param(
    [Parameter(Mandatory = $true)]
    [string]$ResourceName,

    [Parameter(Mandatory = $true)]
    [string]$ExpectedOwnerPath,

    [Parameter(Mandatory = $true)]
    [AllowEmptyString()]
    [string]$ActualOwnerPath
  )

  $matches = -not [string]::IsNullOrWhiteSpace($ActualOwnerPath) -and
    [string]::Equals(
      [IO.Path]::GetFullPath($ExpectedOwnerPath),
      [IO.Path]::GetFullPath($ActualOwnerPath),
      [StringComparison]::OrdinalIgnoreCase
    )
  if (-not $matches) {
    throw "Docker resource $ResourceName is not owned by this local staging checkout."
  }
}

function Get-LocalStagingLabelValue {
  [CmdletBinding()]
  param(
    [Parameter(Mandatory = $true)]
    [AllowNull()]
    [object]$Labels,

    [Parameter(Mandatory = $true)]
    [string]$Name
  )

  if ($null -eq $Labels) { return $null }
  $property = $Labels.PSObject.Properties[$Name]
  if ($null -eq $property) { return $null }
  return [string]$property.Value
}
