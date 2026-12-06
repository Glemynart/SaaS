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
