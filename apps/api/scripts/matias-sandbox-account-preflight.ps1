[CmdletBinding()]
param([switch]$LibraryOnly)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$apiRoot = [Uri]'https://sandbox-api.matias-api.com/api/ubl2.1/'
$tokenPath = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) `
  'Dusema\Secrets\matias-sandbox-token.dpapi'
$token = $null

function New-MatiasSafeRequest {
  param(
    [Parameter(Mandatory = $true)][Uri]$Uri,
    [Parameter(Mandatory = $true)][string]$Token
  )

  if ($Uri.Scheme -ne 'https' -or $Uri.Host -ne 'sandbox-api.matias-api.com' -or
      $Uri.AbsolutePath -notlike '/api/ubl2.1/*') {
    throw 'Blocked request outside the authorized MATIAS Sandbox host.'
  }

  $request = [System.Net.HttpWebRequest]::Create($Uri)
  $request.Method = 'GET'
  $request.AllowAutoRedirect = $false
  $request.Accept = 'application/json'
  $request.Timeout = 20000
  $request.ReadWriteTimeout = 20000
  $request.Headers['Authorization'] = 'Bearer ' + $Token

  return $request
}

function Invoke-MatiasSafeRequest {
  param([Parameter(Mandatory = $true)][System.Net.HttpWebRequest]$Request)

  $response = $null
  $reader = $null
  try {
    try {
      $response = $Request.GetResponse()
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
    $body = $null
    if ($status -ge 200 -and $status -lt 300) {
      $reader = New-Object -TypeName System.IO.StreamReader `
        -ArgumentList $response.GetResponseStream()
      $body = $reader.ReadToEnd()
    }
    return [pscustomobject]@{ Status = $status; Body = $body }
  }
  finally {
    if ($null -ne $reader) { $reader.Dispose() }
    if ($null -ne $response) { $response.Dispose() }
  }
}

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
  $request = New-MatiasSafeRequest -Uri $uri -Token $Token
  try {
    $response = Invoke-MatiasSafeRequest -Request $request
    if ([int]$response.Status -lt 200 -or [int]$response.Status -ge 300) {
      return [pscustomobject]@{ Status = [int]$response.Status; Json = $null }
    }

    try {
      $json = ConvertFrom-Json -InputObject $response.Body -ErrorAction Stop
    }
    catch {
      throw 'MATIAS Sandbox returned a successful response that was not valid JSON.'
    }
    return [pscustomobject]@{ Status = [int]$response.Status; Json = $json }
  }
  finally {
    if ($null -ne $request) {
      try { $request.Headers.Remove('Authorization') } catch { }
    }
  }
}

function ConvertFrom-MatiasPreflightResponses {
  param(
    [Parameter(Mandatory = $true)][object]$Profile,
    [Parameter(Mandatory = $true)][object]$Tokens,
    [Parameter(Mandatory = $true)][object]$Membership,
    [Parameter(Mandatory = $true)][object]$ActiveCustomers,
    [Parameter(Mandatory = $true)][object]$InactiveCustomers
  )

  $responses = @($Profile, $Tokens, $Membership, $ActiveCustomers, $InactiveCustomers)
  if (@($responses | Where-Object { $_.Status -ne 200 }).Count -gt 0) {
    $statuses = @($responses | ForEach-Object { [int]$_.Status }) -join ','
    throw ('A documented read-only endpoint returned a non-success HTTP status. Statuses=' + $statuses)
  }

  if ($Profile.Json.success -ne $true) {
    throw 'MATIAS Sandbox profile response did not report success.'
  }
  $tokenDataProperty = $null
  if ($null -ne $Tokens.Json.dataRecords) {
    $tokenDataProperty = $Tokens.Json.dataRecords.PSObject.Properties['data']
  }
  if ($Tokens.Json.success -ne $true -or
      $null -eq $Tokens.Json.dataRecords -or
      $null -eq $tokenDataProperty -or
      $null -eq $Tokens.Json.dataRecords.total) {
    throw 'MATIAS Sandbox token-list response did not match the documented contract.'
  }
  if ($ActiveCustomers.Json.success -ne $true -or
      $InactiveCustomers.Json.success -ne $true) {
    throw 'MATIAS Sandbox customer-list response did not report success.'
  }

  $profileData = $Profile.Json.dataRecords.data | Select-Object -First 1
  $membershipData = $Membership.Json.data
  $tokenData = @($tokenDataProperty.Value)
  $validTokenCount = [long]$Tokens.Json.dataRecords.total
  $activeData = $ActiveCustomers.Json.dataRecords
  $inactiveData = $InactiveCustomers.Json.dataRecords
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

  return [ordered]@{
    environment = 'sandbox'
    host = $apiRoot.Host
    http = [ordered]@{
      profile = $Profile.Status
      tokenList = $Tokens.Status
      membership = $Membership.Status
      activeCustomers = $ActiveCustomers.Status
      inactiveCustomers = $InactiveCustomers.Status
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
}

function Get-SafeErrorMessage {
  param([AllowNull()][string]$Message)

  $safeMessages = @(
    'Blocked request outside the authorized MATIAS Sandbox host.',
    'MATIAS Sandbox request failed before receiving an HTTP response.',
    'Blocked request outside the documented read-only preflight endpoints.',
    'MATIAS Sandbox returned a successful response that was not valid JSON.',
    'MATIAS Sandbox profile response did not report success.',
    'MATIAS Sandbox token-list response did not match the documented contract.',
    'MATIAS Sandbox customer-list response did not report success.',
    'A MATIAS Sandbox response did not match the documented response contract.',
    'MATIAS Sandbox profile omitted or invalidated the active status.',
    'MATIAS Sandbox profile omitted its user type.',
    'MATIAS Sandbox profile omitted its user type name.',
    'MATIAS Sandbox token listing omitted an expiry date.',
    'MATIAS Sandbox returned an unknown membership type.',
    'MATIAS Sandbox returned invalid membership values.',
    'MATIAS Sandbox developer membership omitted its assigned-quota summary.',
    'MATIAS Sandbox membership omitted the consumed-document count.',
    'The encrypted MATIAS Sandbox token file is unavailable or unreadable.',
    'The encrypted MATIAS Sandbox token file has an invalid format.',
    'The encrypted MATIAS Sandbox token cannot be decrypted for the current Windows user.',
    'The decrypted MATIAS Sandbox token is empty.',
    'The encrypted MATIAS Sandbox token file is unavailable.',
    'The encrypted MATIAS Sandbox token file must not be a reparse point.',
    'The encrypted MATIAS Sandbox token file has an invalid size.',
    'The encrypted MATIAS Sandbox token file is not owned by the current user.',
    'The encrypted MATIAS Sandbox token file ACL grants access to an unexpected principal.'
  )

  if ($null -ne $Message -and $safeMessages -contains $Message) {
    return $Message
  }

  if ($null -ne $Message -and
      $Message -match '\AA documented read-only endpoint returned a non-success HTTP status\. Statuses=(?:[1-5][0-9]{2})(?:,[1-5][0-9]{2}){4}\z') {
    return $Message
  }

  return 'MATIAS Sandbox preflight failed; details withheld to protect credentials.'
}

function Read-MatiasCredentialFile {
  param([Parameter(Mandatory = $true)][string]$LiteralPath)

  $encryptedText = $null
  $cipherText = $null
  $secureToken = $null
  $tokenPointer = [IntPtr]::Zero
  $plainToken = $null

  try {
    try {
      # ConvertFrom-SecureString | Set-Content writes text, not a raw DPAPI blob.
      # File.ReadAllText recognizes the UTF-8 and UTF-16 encodings used by the
      # supported PowerShell versions without emitting the encrypted content.
      $encryptedText = [IO.File]::ReadAllText($LiteralPath)
    }
    catch {
      throw 'The encrypted MATIAS Sandbox token file is unavailable or unreadable.'
    }

    $cipherText = $encryptedText.TrimEnd([char[]]@([char]13, [char]10))
    $lineEndingLength = $encryptedText.Length - $cipherText.Length
    if ($lineEndingLength -gt 2 -or
        [String]::IsNullOrWhiteSpace($cipherText) -or
        $cipherText.Length -gt 65536 -or
        ($cipherText.Length % 2) -ne 0 -or
        $cipherText -notmatch '\A[0-9a-fA-F]+\z') {
      throw 'The encrypted MATIAS Sandbox token file has an invalid format.'
    }

    try {
      $secureToken = ConvertTo-SecureString -String $cipherText -ErrorAction Stop
    }
    catch {
      throw 'The encrypted MATIAS Sandbox token cannot be decrypted for the current Windows user.'
    }

    if ($null -eq $secureToken -or $secureToken.Length -eq 0) {
      throw 'The decrypted MATIAS Sandbox token is empty.'
    }

    $tokenPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureToken)
    $plainToken = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($tokenPointer)
    if ([String]::IsNullOrWhiteSpace($plainToken)) {
      throw 'The decrypted MATIAS Sandbox token is empty.'
    }

    return $plainToken.Trim()
  }
  finally {
    if ($tokenPointer -ne [IntPtr]::Zero) {
      [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($tokenPointer)
    }
    if ($null -ne $secureToken) {
      $secureToken.Dispose()
    }
    $plainToken = $null
    $cipherText = $null
    $encryptedText = $null
  }
}

if ($LibraryOnly) {
  return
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

  $token = Read-MatiasCredentialFile -LiteralPath $tokenPath

  $profile = Get-SafeJson -RelativePath 'profile' -Token $token
  $tokens = Get-SafeJson -RelativePath 'tokens' -Token $token
  $membership = Get-SafeJson -RelativePath 'memberships/summary' -Token $token
  $activeCustomers = Get-SafeJson -RelativePath 'company/customers?is_active=1&page=1' -Token $token
  $inactiveCustomers = Get-SafeJson -RelativePath 'company/customers?is_active=0&page=1' -Token $token

  $result = ConvertFrom-MatiasPreflightResponses `
    -Profile $profile `
    -Tokens $tokens `
    -Membership $membership `
    -ActiveCustomers $activeCustomers `
    -InactiveCustomers $inactiveCustomers
  $result | ConvertTo-Json -Depth 5
}
catch {
  $safeMessage = Get-SafeErrorMessage -Message $_.Exception.Message
  [Console]::Error.WriteLine($safeMessage)
  exit 1
}
finally {
  $token = $null
}
