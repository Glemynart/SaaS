[CmdletBinding()]
param()

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$apiRoot = [Uri]'https://sandbox-api.matias-api.com/api/ubl2.1/'
$tokenPath = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) `
  'Dusema\Secrets\matias-sandbox-token.dpapi'
$token = $null
$encryptedBytes = $null
$clearBytes = $null

function Get-SafeJson {
  param(
    [Parameter(Mandatory = $true)][string]$RelativePath,
    [Parameter(Mandatory = $true)][string]$Token
  )

  $allowedPaths = @(
    'profile',
    'tokens',
    'memberships/summary',
    'company/customers?is_active=1&page=1',
    'company/customers?is_active=0&page=1'
  )
  if ($allowedPaths -notcontains $RelativePath) {
    throw 'Blocked request outside the documented read-only preflight endpoints.'
  }

  $uri = [Uri]::new($apiRoot, $RelativePath)
  if ($uri.Scheme -ne 'https' -or $uri.Host -ne 'sandbox-api.matias-api.com' -or
      $uri.AbsolutePath -notlike '/api/ubl2.1/*') {
    throw 'Blocked request outside the authorized MATIAS Sandbox host.'
  }

  $request = [System.Net.HttpWebRequest]::Create($uri)
  $request.Method = 'GET'
  $request.AllowAutoRedirect = $false
  $request.Accept = 'application/json'
  $request.Timeout = 20000
  $request.ReadWriteTimeout = 20000
  $request.Headers['Authorization'] = 'Bearer ' + $Token

  $response = $null
  $reader = $null
  try {
    try {
      $response = $request.GetResponse()
    }
    catch [System.Net.WebException] {
      if ($null -ne $_.Exception.Response) {
        $response = $_.Exception.Response
      }
      else {
        throw 'MATIAS Sandbox request failed before receiving an HTTP response.'
      }
    }

    $status = [int]$response.StatusCode
    if ($status -lt 200 -or $status -ge 300) {
      return [pscustomobject]@{ Status = $status; Json = $null }
    }

    $reader = New-Object -TypeName System.IO.StreamReader `
      -ArgumentList $response.GetResponseStream()
    $body = $reader.ReadToEnd()
    try {
      $json = ConvertFrom-Json -InputObject $body -ErrorAction Stop
    }
    catch {
      throw 'MATIAS Sandbox returned a successful response that was not valid JSON.'
    }
    return [pscustomobject]@{ Status = $status; Json = $json }
  }
  finally {
    if ($null -ne $reader) { $reader.Dispose() }
    if ($null -ne $response) { $response.Dispose() }
    if ($null -ne $request) {
      try { $request.Headers.Remove('Authorization') } catch { }
    }
  }
}

try {
  if (-not (Test-Path -LiteralPath $tokenPath -PathType Leaf)) {
    throw 'The encrypted MATIAS Sandbox token file is unavailable.'
  }

  $file = Get-Item -LiteralPath $tokenPath -Force
  if (($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
    throw 'The encrypted MATIAS Sandbox token file must not be a reparse point.'
  }
  if ($file.Length -lt 1 -or $file.Length -gt 65536) {
    throw 'The encrypted MATIAS Sandbox token file has an invalid size.'
  }

  $currentSid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $acl = Get-Acl -LiteralPath $tokenPath
  $ownerAccount = New-Object -TypeName System.Security.Principal.NTAccount `
    -ArgumentList $acl.Owner
  $ownerSid = $ownerAccount.Translate(
    [Security.Principal.SecurityIdentifier]
  ).Value
  if ($ownerSid -ne $currentSid) {
    throw 'The encrypted MATIAS Sandbox token file is not owned by the current user.'
  }

  $allowedSids = @($currentSid, 'S-1-5-18', 'S-1-5-32-544')
  foreach ($rule in $acl.Access) {
    if ($rule.AccessControlType -ne [Security.AccessControl.AccessControlType]::Allow) {
      continue
    }
    $ruleSid = $rule.IdentityReference.Translate(
      [Security.Principal.SecurityIdentifier]
    ).Value
    if ($allowedSids -notcontains $ruleSid) {
      throw 'The encrypted MATIAS Sandbox token file ACL grants access to an unexpected principal.'
    }
  }

  $encryptedBytes = [IO.File]::ReadAllBytes($tokenPath)
  $clearBytes = [Security.Cryptography.ProtectedData]::Unprotect(
    $encryptedBytes,
    $null,
    [Security.Cryptography.DataProtectionScope]::CurrentUser
  )
  $encoding = New-Object -TypeName System.Text.UTF8Encoding `
    -ArgumentList $false, $true
  $decodedToken = $encoding.GetString($clearBytes)
  $token = $decodedToken.Trim()
  if ([String]::IsNullOrWhiteSpace($token)) {
    throw 'The decrypted MATIAS Sandbox token is empty.'
  }

  $profile = Get-SafeJson -RelativePath 'profile' -Token $token
  $tokens = Get-SafeJson -RelativePath 'tokens' -Token $token
  $membership = Get-SafeJson -RelativePath 'memberships/summary' -Token $token
  $activeCustomers = Get-SafeJson -RelativePath 'company/customers?is_active=1&page=1' -Token $token
  $inactiveCustomers = Get-SafeJson -RelativePath 'company/customers?is_active=0&page=1' -Token $token

  $responses = @($profile, $tokens, $membership, $activeCustomers, $inactiveCustomers)
  if (@($responses | Where-Object { $_.Status -ne 200 }).Count -gt 0) {
    $statuses = @($responses | ForEach-Object { [int]$_.Status }) -join ','
    throw ('A documented read-only endpoint returned a non-success HTTP status. Statuses=' + $statuses)
  }

  if ($profile.Json.success -ne $true) {
    throw 'MATIAS Sandbox profile response did not report success.'
  }
  $tokenDataProperty = $null
  if ($null -ne $tokens.Json.dataRecords) {
    $tokenDataProperty = $tokens.Json.dataRecords.PSObject.Properties['data']
  }
  if ($tokens.Json.success -ne $true -or
      $null -eq $tokens.Json.dataRecords -or
      $null -eq $tokenDataProperty -or
      $null -eq $tokens.Json.dataRecords.total) {
    throw 'MATIAS Sandbox token-list response did not match the documented contract.'
  }
  if ($activeCustomers.Json.success -ne $true -or
      $inactiveCustomers.Json.success -ne $true) {
    throw 'MATIAS Sandbox customer-list response did not report success.'
  }

  $profileData = $profile.Json.dataRecords.data | Select-Object -First 1
  $membershipData = $membership.Json.data
  $tokenData = @($tokenDataProperty.Value)
  $validTokenCount = [long]$tokens.Json.dataRecords.total
  $activeData = $activeCustomers.Json.dataRecords
  $inactiveData = $inactiveCustomers.Json.dataRecords
  if ($null -eq $profileData -or $null -eq $membershipData -or
      $null -eq $activeData -or $null -eq $inactiveData -or
      $null -eq $activeData.total -or $null -eq $inactiveData.total -or
      $null -eq $membershipData.type -or
      $null -eq $membershipData.plan_name -or
      $null -eq $membershipData.is_unlimited -or
      $validTokenCount -lt $tokenData.Count) {
    throw 'A MATIAS Sandbox response did not match the documented response contract.'
  }

  $profileActiveProperty = $profileData.PSObject.Properties['active']
  if ($null -eq $profileActiveProperty -or
      [string]$profileActiveProperty.Value -notin @('0', '1')) {
    throw 'MATIAS Sandbox profile omitted or invalidated the active status.'
  }
  $profileUserTypeProperty = $profileData.PSObject.Properties['user_type']
  if ($null -eq $profileUserTypeProperty -or $null -eq $profileUserTypeProperty.Value) {
    throw 'MATIAS Sandbox profile omitted its user type.'
  }
  $profileUserTypeName = $profileUserTypeProperty.Value.PSObject.Properties['user_type_name']
  if ($null -eq $profileUserTypeName -or
      [String]::IsNullOrWhiteSpace([string]$profileUserTypeName.Value)) {
    throw 'MATIAS Sandbox profile omitted its user type name.'
  }

  foreach ($listedToken in $tokenData) {
    $expiryProperty = $listedToken.PSObject.Properties['expires_at']
    if ($null -eq $expiryProperty -or
        [String]::IsNullOrWhiteSpace([string]$expiryProperty.Value)) {
      throw 'MATIAS Sandbox token listing omitted an expiry date.'
    }
  }

  if ($membershipData.type -notin @('developer', 'client_quota', 'client_shared')) {
    throw 'MATIAS Sandbox returned an unknown membership type.'
  }
  if ($membershipData.is_unlimited -isnot [bool] -or
      [String]::IsNullOrWhiteSpace([string]$membershipData.plan_name)) {
    throw 'MATIAS Sandbox returned invalid membership values.'
  }
  $assignedQuotaCount = $null
  if ($membershipData.type -eq 'developer') {
    if ($null -eq $membershipData.assigned_quotas -or
        $null -eq $membershipData.assigned_quotas.total) {
      throw 'MATIAS Sandbox developer membership omitted its assigned-quota summary.'
    }
    $assignedQuotaCount = [int]$membershipData.assigned_quotas.total
  }

  $validTokenExpirations = @($tokenData | ForEach-Object {
    [string]$_.expires_at
  } | Sort-Object -Unique)
  $limit = $null
  $consumed = $null
  $remaining = $null
  if ($null -ne $membershipData.limit) {
    if ($null -eq $membershipData.consumed) {
      throw 'MATIAS Sandbox membership omitted the consumed-document count.'
    }
    $limit = [long]$membershipData.limit
    $consumed = [long]$membershipData.consumed
    $remaining = [Math]::Max(0, $limit - $consumed)
  }

  $result = [ordered]@{
    environment = 'sandbox'
    host = $apiRoot.Host
    http = [ordered]@{
      profile = $profile.Status
      tokenList = $tokens.Status
      membership = $membership.Status
      activeCustomers = $activeCustomers.Status
      inactiveCustomers = $inactiveCustomers.Status
    }
    profile = [ordered]@{
      active = ([int]$profileData.active -eq 1)
      userType = [string]$profileUserTypeName.Value
    }
    authenticatedToken = [ordered]@{
      acceptedByProfileEndpoint = $true
      validTokenCount = $validTokenCount
      returnedTokenCount = $tokenData.Count
      listedExpiryDates = $validTokenExpirations
      specificEncryptedPatExpiry = 'not individually identifiable from sanitized listing'
    }
    membership = [ordered]@{
      type = [string]$membershipData.type
      planName = [string]$membershipData.plan_name
      isUnlimited = [bool]$membershipData.is_unlimited
      validUntil = if ($null -ne $membershipData.valid_until) {
        [string]$membershipData.valid_until
      } else { $null }
      limit = if ($null -ne $membershipData.limit) { [long]$membershipData.limit } else { $null }
      consumed = if ($null -ne $membershipData.consumed) { [long]$membershipData.consumed } else { $null }
      remaining = $remaining
      assignedQuotaCount = $assignedQuotaCount
    }
    customers = [ordered]@{
      activeCount = [int]$activeData.total
      inactiveCount = [int]$inactiveData.total
    }
  }
  $result | ConvertTo-Json -Depth 5
}
catch {
  $safeMessage = $_.Exception.Message
  if ([String]::IsNullOrWhiteSpace($safeMessage) -or
      $safeMessage -match '(?i)bearer|token=|access_token|authorization') {
    $safeMessage = 'MATIAS Sandbox preflight failed; details withheld to protect credentials.'
  }
  [Console]::Error.WriteLine($safeMessage)
  exit 1
}
finally {
  if ($null -ne $encryptedBytes) { [Array]::Clear($encryptedBytes, 0, $encryptedBytes.Length) }
  if ($null -ne $clearBytes) { [Array]::Clear($clearBytes, 0, $clearBytes.Length) }
  $decodedToken = $null
  $token = $null
}
