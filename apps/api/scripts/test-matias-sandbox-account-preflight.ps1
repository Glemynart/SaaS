[CmdletBinding()]
param()

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$preflightPath = Join-Path $PSScriptRoot 'matias-sandbox-account-preflight.ps1'
. $preflightPath -LibraryOnly

$script:TestToken = 'SYNTHETIC_BEARER_CANARY_DO_NOT_USE'
$script:RequestLog = New-Object System.Collections.ArrayList
$script:FakeResponses = @{}
$script:FakeError = $null
$script:PassedCases = 0

function Invoke-MatiasSafeRequest {
  param([Parameter(Mandatory = $true)][System.Net.HttpWebRequest]$Request)

  $relativePath = $Request.RequestUri.AbsoluteUri.Substring($script:apiRoot.AbsoluteUri.Length)
  $authorization = $Request.Headers['Authorization']
  [void]$script:RequestLog.Add([pscustomobject]@{
      Path = $relativePath
      Host = $Request.RequestUri.Host
      Scheme = $Request.RequestUri.Scheme
      Method = $Request.Method
      AllowAutoRedirect = $Request.AllowAutoRedirect
      Timeout = $Request.Timeout
      ReadWriteTimeout = $Request.ReadWriteTimeout
      Accept = $Request.Accept
      HasSyntheticAuthorization = ($authorization -eq ('Bearer ' + $script:TestToken))
    })

  if ($null -ne $script:FakeError) {
    throw $script:FakeError
  }
  return $script:FakeResponses[$relativePath]
}

function New-SyntheticPayloads {
  return [pscustomobject]@{
    Profile = [pscustomobject]@{
      success = $true
      dataRecords = [pscustomobject]@{
        data = @([pscustomobject]@{
            active = 1
            user_type = [pscustomobject]@{ user_type_name = 'DEVELOPER' }
          })
      }
    }
    Tokens = [pscustomobject]@{
      success = $true
      dataRecords = [pscustomobject]@{
        total = 2
        data = @([pscustomobject]@{ expires_at = '2027-12-04' })
      }
    }
    Membership = [pscustomobject]@{
      data = [pscustomobject]@{
        type = 'developer'
        plan_name = 'Synthetic plan'
        is_unlimited = $false
        valid_until = '2027-12-04'
        limit = 5000
        consumed = 0
        assigned_quotas = [pscustomobject]@{ total = 5 }
      }
    }
    ActiveCustomers = [pscustomobject]@{
      success = $true
      dataRecords = [pscustomobject]@{ total = 0 }
    }
    InactiveCustomers = [pscustomobject]@{
      success = $true
      dataRecords = [pscustomobject]@{ total = 2 }
    }
  }
}

function New-SyntheticResponses {
  $payloads = New-SyntheticPayloads
  return @{
    Profile = [pscustomobject]@{ Status = 200; Json = $payloads.Profile }
    Tokens = [pscustomobject]@{ Status = 200; Json = $payloads.Tokens }
    Membership = [pscustomobject]@{ Status = 200; Json = $payloads.Membership }
    ActiveCustomers = [pscustomobject]@{ Status = 200; Json = $payloads.ActiveCustomers }
    InactiveCustomers = [pscustomobject]@{ Status = 200; Json = $payloads.InactiveCustomers }
  }
}

function Reset-SyntheticTransport {
  param([Parameter(Mandatory = $true)][object]$Responses)

  $script:RequestLog.Clear()
  $script:FakeError = $null
  $script:FakeResponses = @{}
  $paths = @(
    'profile',
    'tokens',
    'memberships/summary',
    'company/customers?is_active=1&page=1',
    'company/customers?is_active=0&page=1'
  )
  $names = @('Profile', 'Tokens', 'Membership', 'ActiveCustomers', 'InactiveCustomers')
  for ($index = 0; $index -lt $paths.Count; $index++) {
    $response = $Responses.($names[$index])
    $script:FakeResponses[$paths[$index]] = [pscustomobject]@{
      Status = $response.Status
      Body = ConvertTo-Json -InputObject $response.Json -Depth 10 -Compress
    }
  }
}

function Invoke-SyntheticPreflight {
  param([Parameter(Mandatory = $true)][object]$Responses)

  Reset-SyntheticTransport -Responses $Responses
  $profile = Get-SafeJson -RelativePath 'profile' -Token $script:TestToken
  $tokens = Get-SafeJson -RelativePath 'tokens' -Token $script:TestToken
  $membership = Get-SafeJson -RelativePath 'memberships/summary' -Token $script:TestToken
  $activeCustomers = Get-SafeJson -RelativePath 'company/customers?is_active=1&page=1' -Token $script:TestToken
  $inactiveCustomers = Get-SafeJson -RelativePath 'company/customers?is_active=0&page=1' -Token $script:TestToken
  return ConvertFrom-MatiasPreflightResponses `
    -Profile $profile `
    -Tokens $tokens `
    -Membership $membership `
    -ActiveCustomers $activeCustomers `
    -InactiveCustomers $inactiveCustomers
}

function Assert-True {
  param([bool]$Condition, [Parameter(Mandatory = $true)][string]$FailureMessage)
  if (-not $Condition) { throw $FailureMessage }
}

function Assert-Throws {
  param(
    [Parameter(Mandatory = $true)][scriptblock]$Action,
    [Parameter(Mandatory = $true)][string]$CaseName
  )

  $caught = $false
  $message = ''
  try {
    & $Action | Out-Null
  }
  catch {
    $caught = $true
    $message = [string]$_.Exception.Message
  }
  Assert-True -Condition $caught -FailureMessage "Expected rejection: $CaseName."
  Assert-True -Condition (-not $message.Contains($script:TestToken)) `
    -FailureMessage 'Synthetic credential canary appeared in an error.'
}

function Assert-Case {
  param(
    [Parameter(Mandatory = $true)][string]$Name,
    [Parameter(Mandatory = $true)][scriptblock]$Action
  )

  & $Action
  $script:PassedCases++
}

function Invoke-WithSyntheticCredentialFile {
  param([Parameter(Mandatory = $true)][scriptblock]$Action)

  $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd(
    [char[]]@([IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar)
  )
  $directoryName = 'codex-matias-dpapi-test-' + [Guid]::NewGuid().ToString('N')
  $directoryPath = [IO.Path]::GetFullPath((Join-Path $tempRoot $directoryName))
  $parentPath = [IO.Path]::GetDirectoryName($directoryPath).TrimEnd(
    [char[]]@([IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar)
  )
  if (-not [String]::Equals($parentPath, $tempRoot, [StringComparison]::OrdinalIgnoreCase) -or
      -not [IO.Path]::GetFileName($directoryPath).StartsWith('codex-matias-dpapi-test-')) {
    throw 'Synthetic credential test path validation failed.'
  }

  [void][IO.Directory]::CreateDirectory($directoryPath)
  try {
    & $Action (Join-Path $directoryPath 'credential.txt')
  }
  finally {
    if ([IO.Directory]::Exists($directoryPath)) {
      $cleanupParent = [IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($directoryPath)).TrimEnd(
        [char[]]@([IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar)
      )
      if ([String]::Equals($cleanupParent, $tempRoot, [StringComparison]::OrdinalIgnoreCase) -and
          [IO.Path]::GetFileName($directoryPath).StartsWith('codex-matias-dpapi-test-')) {
        Remove-Item -LiteralPath $directoryPath -Recurse -Force
      }
    }
  }
}

if ([Environment]::OSVersion.Platform -eq [PlatformID]::Win32NT) {
  Assert-Case 'PowerShell ConvertFrom-SecureString file round-trips under the current user' {
    Invoke-WithSyntheticCredentialFile {
      param($credentialPath)
      $secureToken = ConvertTo-SecureString -String $script:TestToken -AsPlainText -Force
      try {
        $secureToken | ConvertFrom-SecureString | Set-Content -LiteralPath $credentialPath
        $decodedToken = Read-MatiasCredentialFile -LiteralPath $credentialPath
        try {
          Assert-True ($decodedToken -ceq $script:TestToken) `
            'PowerShell DPAPI textual credential did not round-trip.'
        }
        finally {
          $decodedToken = $null
        }
      }
      finally {
        $secureToken.Dispose()
      }
    }
  }
}
else {
  Write-Output 'SKIP: Current-user DPAPI roundtrip requires Windows.'
}

Assert-Case 'empty encrypted credential file is rejected without disclosure' {
  Invoke-WithSyntheticCredentialFile {
    param($credentialPath)
    [IO.File]::WriteAllText($credentialPath, '')
    Assert-Throws -CaseName 'empty encrypted credential file' -Action {
      Read-MatiasCredentialFile -LiteralPath $credentialPath
    }
  }
}

Assert-Case 'malformed encrypted credential file is rejected without disclosure' {
  Invoke-WithSyntheticCredentialFile {
    param($credentialPath)
    [IO.File]::WriteAllText($credentialPath, $script:TestToken)
    Assert-Throws -CaseName 'malformed encrypted credential file' -Action {
      Read-MatiasCredentialFile -LiteralPath $credentialPath
    }
  }
}

if ([Environment]::OSVersion.Platform -eq [PlatformID]::Win32NT) {
  Assert-Case 'incompatible protected payload fails closed without disclosure' {
    Invoke-WithSyntheticCredentialFile {
      param($credentialPath)
      [IO.File]::WriteAllText($credentialPath, ('00' * 512))
      Assert-Throws -CaseName 'incompatible protected payload' -Action {
        Read-MatiasCredentialFile -LiteralPath $credentialPath
      }
    }
  }
}
else {
  Write-Output 'SKIP: Current-user DPAPI failure-path test requires Windows.'
}

Assert-Case 'valid response summary' {
  $summary = Invoke-SyntheticPreflight -Responses (New-SyntheticResponses)
  Assert-True ($summary.environment -eq 'sandbox') 'Unexpected environment summary.'
  Assert-True ($summary.profile.active -eq $true) 'Expected active profile summary.'
  Assert-True ($summary.membership.remaining -eq 5000) 'Unexpected remaining quota.'
  Assert-True ($summary.customers.inactiveCount -eq 2) 'Unexpected customer count.'
}

Assert-Case 'pagination total exceeds current page' {
  $summary = Invoke-SyntheticPreflight -Responses (New-SyntheticResponses)
  Assert-True ($summary.authenticatedToken.validTokenCount -eq 2) 'Total count was not preserved.'
  Assert-True ($summary.authenticatedToken.returnedTokenCount -eq 1) 'Page count was not preserved.'
}

$httpFailures = @(
  @{ Name = 'profile authentication failure'; Property = 'Profile'; Status = 401 },
  @{ Name = 'token list forbidden'; Property = 'Tokens'; Status = 403 },
  @{ Name = 'membership not found'; Property = 'Membership'; Status = 404 },
  @{ Name = 'active customer rate limit'; Property = 'ActiveCustomers'; Status = 429 },
  @{ Name = 'inactive customer server error'; Property = 'InactiveCustomers'; Status = 500 }
)
foreach ($failure in $httpFailures) {
  Assert-Case $failure.Name {
    $responses = New-SyntheticResponses
    $responses.($failure.Property).Status = $failure.Status
    Assert-Throws -CaseName $failure.Name -Action {
      Invoke-SyntheticPreflight -Responses $responses
    }
  }
}

Assert-Case 'profile unsuccessful envelope' {
  $responses = New-SyntheticResponses
  $responses.Profile.Json.success = $false
  Assert-Throws -CaseName 'profile unsuccessful envelope' -Action {
    ConvertFrom-MatiasPreflightResponses @responses
  }
}

Assert-Case 'profile record absent' {
  $responses = New-SyntheticResponses
  $responses.Profile.Json.dataRecords.data = @()
  Assert-Throws -CaseName 'profile record absent' -Action {
    ConvertFrom-MatiasPreflightResponses @responses
  }
}

Assert-Case 'profile active field absent' {
  $responses = New-SyntheticResponses
  [void]$responses.Profile.Json.dataRecords.data[0].PSObject.Properties.Remove('active')
  Assert-Throws -CaseName 'profile active field absent' -Action {
    ConvertFrom-MatiasPreflightResponses @responses
  }
}

Assert-Case 'profile active value invalid' {
  $responses = New-SyntheticResponses
  $responses.Profile.Json.dataRecords.data[0].active = 2
  Assert-Throws -CaseName 'profile active value invalid' -Action {
    ConvertFrom-MatiasPreflightResponses @responses
  }
}

Assert-Case 'profile user type absent' {
  $responses = New-SyntheticResponses
  $responses.Profile.Json.dataRecords.data[0].user_type = $null
  Assert-Throws -CaseName 'profile user type absent' -Action {
    ConvertFrom-MatiasPreflightResponses @responses
  }
}

Assert-Case 'profile user type name absent' {
  $responses = New-SyntheticResponses
  $responses.Profile.Json.dataRecords.data[0].user_type.user_type_name = ''
  Assert-Throws -CaseName 'profile user type name absent' -Action {
    ConvertFrom-MatiasPreflightResponses @responses
  }
}

Assert-Case 'token list unsuccessful envelope' {
  $responses = New-SyntheticResponses
  $responses.Tokens.Json.success = $false
  Assert-Throws -CaseName 'token list unsuccessful envelope' -Action {
    ConvertFrom-MatiasPreflightResponses @responses
  }
}

Assert-Case 'token data envelope absent' {
  $responses = New-SyntheticResponses
  $responses.Tokens.Json.dataRecords = $null
  Assert-Throws -CaseName 'token data envelope absent' -Action {
    ConvertFrom-MatiasPreflightResponses @responses
  }
}

Assert-Case 'token total absent' {
  $responses = New-SyntheticResponses
  [void]$responses.Tokens.Json.dataRecords.PSObject.Properties.Remove('total')
  Assert-Throws -CaseName 'token total absent' -Action {
    ConvertFrom-MatiasPreflightResponses @responses
  }
}

Assert-Case 'token expiry absent' {
  $responses = New-SyntheticResponses
  [void]$responses.Tokens.Json.dataRecords.data[0].PSObject.Properties.Remove('expires_at')
  Assert-Throws -CaseName 'token expiry absent' -Action {
    ConvertFrom-MatiasPreflightResponses @responses
  }
}

Assert-Case 'unknown membership type' {
  $responses = New-SyntheticResponses
  $responses.Membership.Json.data.type = 'unknown'
  Assert-Throws -CaseName 'unknown membership type' -Action {
    ConvertFrom-MatiasPreflightResponses @responses
  }
}

Assert-Case 'membership unlimited flag invalid' {
  $responses = New-SyntheticResponses
  $responses.Membership.Json.data.is_unlimited = 'false'
  Assert-Throws -CaseName 'membership unlimited flag invalid' -Action {
    ConvertFrom-MatiasPreflightResponses @responses
  }
}

Assert-Case 'membership plan absent' {
  $responses = New-SyntheticResponses
  $responses.Membership.Json.data.plan_name = ''
  Assert-Throws -CaseName 'membership plan absent' -Action {
    ConvertFrom-MatiasPreflightResponses @responses
  }
}

Assert-Case 'developer quota summary absent' {
  $responses = New-SyntheticResponses
  $responses.Membership.Json.data.assigned_quotas = $null
  Assert-Throws -CaseName 'developer quota summary absent' -Action {
    ConvertFrom-MatiasPreflightResponses @responses
  }
}

Assert-Case 'membership consumption absent' {
  $responses = New-SyntheticResponses
  [void]$responses.Membership.Json.data.PSObject.Properties.Remove('consumed')
  Assert-Throws -CaseName 'membership consumption absent' -Action {
    ConvertFrom-MatiasPreflightResponses @responses
  }
}

Assert-Case 'active customer unsuccessful envelope' {
  $responses = New-SyntheticResponses
  $responses.ActiveCustomers.Json.success = $false
  Assert-Throws -CaseName 'active customer unsuccessful envelope' -Action {
    ConvertFrom-MatiasPreflightResponses @responses
  }
}

Assert-Case 'inactive customer unsuccessful envelope' {
  $responses = New-SyntheticResponses
  $responses.InactiveCustomers.Json.success = $false
  Assert-Throws -CaseName 'inactive customer unsuccessful envelope' -Action {
    ConvertFrom-MatiasPreflightResponses @responses
  }
}

Assert-Case 'customer total absent' {
  $responses = New-SyntheticResponses
  [void]$responses.ActiveCustomers.Json.dataRecords.PSObject.Properties.Remove('total')
  Assert-Throws -CaseName 'customer total absent' -Action {
    ConvertFrom-MatiasPreflightResponses @responses
  }
}

Assert-Case 'token total lower than page count' {
  $responses = New-SyntheticResponses
  $responses.Tokens.Json.dataRecords.data = @(
    [pscustomobject]@{ expires_at = '2027-12-04' },
    [pscustomobject]@{ expires_at = '2027-12-05' }
  )
  $responses.Tokens.Json.dataRecords.total = 1
  Assert-Throws -CaseName 'token total lower than page count' -Action {
    ConvertFrom-MatiasPreflightResponses @responses
  }
}

Assert-Case 'unknown relative path blocked before transport' {
  Reset-SyntheticTransport -Responses (New-SyntheticResponses)
  Assert-Throws -CaseName 'unknown relative path' -Action {
    Get-SafeJson -RelativePath 'company/customers?page=all' -Token $script:TestToken
  }
  Assert-True ($script:RequestLog.Count -eq 0) 'Unexpected request for a blocked path.'
}

Assert-Case 'request host method redirect and timeout policy' {
  $null = Invoke-SyntheticPreflight -Responses (New-SyntheticResponses)
  Assert-True ($script:RequestLog.Count -eq 5) 'Expected exactly five requests.'
  foreach ($request in $script:RequestLog) {
    Assert-True ($request.Host -eq 'sandbox-api.matias-api.com') 'Unexpected request host.'
    Assert-True ($request.Scheme -eq 'https') 'Unexpected request scheme.'
    Assert-True ($request.Method -eq 'GET') 'Unexpected request method.'
    Assert-True (-not $request.AllowAutoRedirect) 'Automatic redirects must remain disabled.'
    Assert-True ($request.Timeout -eq 20000) 'Unexpected request timeout.'
    Assert-True ($request.ReadWriteTimeout -eq 20000) 'Unexpected read/write timeout.'
    Assert-True ($request.Accept -eq 'application/json') 'Unexpected request Accept header.'
    Assert-True ($request.HasSyntheticAuthorization) 'Synthetic authorization was not attached.'
  }
}

Assert-Case 'redirect response is returned without following' {
  $responses = New-SyntheticResponses
  Reset-SyntheticTransport -Responses $responses
  $script:FakeResponses['profile'].Status = 302
  $result = Get-SafeJson -RelativePath 'profile' -Token $script:TestToken
  Assert-True ($result.Status -eq 302) 'Redirect status was not preserved.'
  Assert-True ($script:RequestLog.Count -eq 1) 'Redirect caused another request.'
  Assert-True (-not $script:RequestLog[0].AllowAutoRedirect) 'Redirect following was enabled.'
}

Assert-Case 'malformed JSON fails without canary output' {
  Reset-SyntheticTransport -Responses (New-SyntheticResponses)
  $script:FakeResponses['profile'].Body = '{invalid-json'
  Assert-Throws -CaseName 'malformed JSON' -Action {
    Get-SafeJson -RelativePath 'profile' -Token $script:TestToken
  }
}

Assert-Case 'timeout transport failure does not include credential' {
  Reset-SyntheticTransport -Responses (New-SyntheticResponses)
  $script:FakeError = 'synthetic timeout'
  Assert-Throws -CaseName 'timeout transport error' -Action {
    Get-SafeJson -RelativePath 'profile' -Token $script:TestToken
  }
}

Assert-Case 'authorization-bearing error is sanitized' {
  $message = Get-SafeErrorMessage -Message ('Authorization: Bearer ' + $script:TestToken)
  Assert-True (-not $message.Contains($script:TestToken)) 'Credential canary leaked from error sanitization.'
  Assert-True ($message -like 'MATIAS Sandbox preflight failed*') 'Sensitive error was not replaced.'
}

Assert-Case 'unrecognized errors are sanitized even without credential keywords' {
  $message = Get-SafeErrorMessage -Message ('Unexpected failure: ' + $script:TestToken)
  Assert-True (-not $message.Contains($script:TestToken)) 'Credential canary leaked from an unrecognized error.'
  Assert-True ($message -like 'MATIAS Sandbox preflight failed*') 'Unrecognized error was not replaced.'
}

Assert-Case 'safe endpoint status summary remains diagnosable' {
  $message = Get-SafeErrorMessage -Message 'A documented read-only endpoint returned a non-success HTTP status. Statuses=401,200,200,200,200'
  Assert-True ($message -like '*Statuses=401,200,200,200,200') 'Safe HTTP status summary was not preserved.'
}

Assert-Case 'safe summary output excludes credential canary' {
  $summary = Invoke-SyntheticPreflight -Responses (New-SyntheticResponses)
  $serialized = ConvertTo-Json -InputObject $summary -Depth 10 -Compress
  Assert-True (-not $serialized.Contains($script:TestToken)) 'Credential canary leaked into summary output.'
}

Write-Output "MATIAS Sandbox preflight synthetic tests: $script:PassedCases PASS"
