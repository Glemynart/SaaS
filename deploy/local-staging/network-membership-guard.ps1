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
