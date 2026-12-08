[CmdletBinding()]
param(
  [switch]$ExecuteReadOnlyGet,
  [switch]$LibraryOnly
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
$requestedLibraryOnly = $LibraryOnly

$preflightLibrary = Join-Path $PSScriptRoot 'matias-sandbox-account-preflight.ps1'
. $preflightLibrary -LibraryOnly

$script:MatiasConfigReadOnlyPaths = @(
  'company',
  'resolutions?limit=15&page=1',
  'software?page=1',
  'memberships/summary',
  'certificate',
  'document-type'
)

function Get-MatiasConfigProperty {
  param(
    [AllowNull()][object]$InputObject,
    [Parameter(Mandatory = $true)][string]$Name
  )

  if ($null -eq $InputObject) { return $null }
  if ($InputObject -is [System.Collections.IDictionary]) {
    if ($InputObject.Contains($Name)) { return $InputObject[$Name] }
    return $null
  }
  $property = $InputObject.PSObject.Properties[$Name]
  if ($null -eq $property) { return $null }
  return $property.Value
}

function Get-MatiasConfigRows {
  param([AllowNull()][object]$Json)

  $records = Get-MatiasConfigProperty -InputObject $Json -Name 'dataRecords'
  $data = Get-MatiasConfigProperty -InputObject $records -Name 'data'
  if ($null -eq $data) { return @() }
  $nested = Get-MatiasConfigProperty -InputObject $data -Name 'data'
  if ($null -ne $nested) { $data = $nested }
  return @($data)
}

function Test-MatiasConfigSuccess {
  param([AllowNull()][object]$Response)
  return ($null -ne $Response -and
    [int]$Response.Status -ge 200 -and [int]$Response.Status -lt 300 -and
    (Get-MatiasConfigProperty -InputObject $Response.Json -Name 'success') -eq $true)
}

function Get-MatiasDocumentTypeId {
  param([AllowNull()][object]$Row)
  $value = Get-MatiasConfigProperty -InputObject $Row -Name 'type_document_id'
  if ($null -eq $value) { $value = Get-MatiasConfigProperty -InputObject $Row -Name 'id' }
  $parsed = 0
  if ([int]::TryParse([string]$value, [ref]$parsed)) { return $parsed }
  return 0
}

function Test-MatiasDateRange {
  param(
    [AllowNull()][object]$From,
    [AllowNull()][object]$To,
    [datetime]$Today = [datetime]::Today
  )

  $start = [datetime]::MinValue
  $end = [datetime]::MinValue
  $format = [Globalization.CultureInfo]::InvariantCulture
  $styles = [Globalization.DateTimeStyles]::None
  if (-not [datetime]::TryParseExact([string]$From, 'yyyy-MM-dd', $format, $styles, [ref]$start) -or
      -not [datetime]::TryParseExact([string]$To, 'yyyy-MM-dd', $format, $styles, [ref]$end)) {
    return $false
  }
  return ($start.Date -le $Today.Date -and $end.Date -ge $Today.Date -and $start.Date -le $end.Date)
}

function ConvertFrom-MatiasReadOnlyConfig {
  [CmdletBinding()]
  param(
    [Parameter(Mandatory = $true)][System.Collections.IDictionary]$Responses,
    [datetime]$Today = [datetime]::Today
  )

  $summary = [ordered]@{
    environment = 'sandbox'
    host = 'sandbox-api.matias-api.com'
    routes = [ordered]@{}
    company = $null
    resolutions = $null
    software = $null
    membership = $null
    certificate = $null
    documentTypes = $null
  }

  foreach ($path in $script:MatiasConfigReadOnlyPaths) {
    $response = $Responses[$path]
    $environmentHeader = ''
    $providerSuccess = (Test-MatiasConfigSuccess -Response $response)
    if ($null -ne $response) {
      $environmentHeader = [string](Get-MatiasConfigProperty -InputObject $response -Name 'Environment')
    }
    if ($path -eq 'memberships/summary') {
      $providerSuccess = ($null -ne $response -and [int]$response.Status -ge 200 -and
        [int]$response.Status -lt 300 -and
        $null -ne (Get-MatiasConfigProperty -InputObject $response.Json -Name 'data'))
    }
    $summary.routes[$path.Split('?')[0]] = [ordered]@{
      httpStatus = if ($null -ne $response) { [int]$response.Status } else { 0 }
      sandboxHeader = ($environmentHeader.Trim().ToLowerInvariant() -eq 'sandbox')
      providerSuccess = $providerSuccess
    }
  }

  $companyResponse = $Responses['company']
  if (Test-MatiasConfigSuccess -Response $companyResponse) {
    $records = Get-MatiasConfigProperty -InputObject $companyResponse.Json -Name 'dataRecords'
    $company = Get-MatiasConfigProperty -InputObject $records -Name 'data'
    $summary.company = [ordered]@{
      ownCompanyRecordPresent = ($null -ne $company)
      legalIdentityFieldsPresent = (
        -not [string]::IsNullOrWhiteSpace([string](Get-MatiasConfigProperty -InputObject $company -Name 'company_name')) -and
        -not [string]::IsNullOrWhiteSpace([string](Get-MatiasConfigProperty -InputObject $company -Name 'dni')) -and
        $null -ne (Get-MatiasConfigProperty -InputObject $company -Name 'identity_document_id')
      )
      locationFieldsPresent = (
        $null -ne (Get-MatiasConfigProperty -InputObject $company -Name 'country_id') -and
        $null -ne (Get-MatiasConfigProperty -InputObject $company -Name 'city_id') -and
        -not [string]::IsNullOrWhiteSpace([string](Get-MatiasConfigProperty -InputObject $company -Name 'address'))
      )
    }
  }

  $resolutionResponse = $Responses['resolutions?limit=15&page=1']
  if (Test-MatiasConfigSuccess -Response $resolutionResponse) {
    $allRows = @(Get-MatiasConfigRows -Json $resolutionResponse.Json)
    $targetRows = @($allRows | Where-Object { (Get-MatiasDocumentTypeId -Row $_) -in @(1, 7) })
    $resolutionResults = @($targetRows | ForEach-Object {
      $row = $_
      $start = 0L
      $end = 0L
      $initial = 0L
      $rangeFrom = Get-MatiasConfigProperty -InputObject $row -Name 'range_from'
      $rangeTo = Get-MatiasConfigProperty -InputObject $row -Name 'range_up'
      $initialNumber = Get-MatiasConfigProperty -InputObject $row -Name 'initial_number'
      $validRange = ([long]::TryParse([string]$rangeFrom, [ref]$start) -and
        [long]::TryParse([string]$rangeTo, [ref]$end) -and $start -gt 0 -and $end -ge $start)
      $initialInRange = ($validRange -and [long]::TryParse([string]$initialNumber, [ref]$initial) -and
        $initial -ge $start -and $initial -le $end)
      [pscustomobject]@{
        documentTypeId = Get-MatiasDocumentTypeId -Row $row
        active = ([string](Get-MatiasConfigProperty -InputObject $row -Name 'active') -eq '1')
        validToday = (Test-MatiasDateRange -From (Get-MatiasConfigProperty -InputObject $row -Name 'date_from') -To (Get-MatiasConfigProperty -InputObject $row -Name 'date_up') -Today $Today)
        authorizationNumberPresent = (-not [string]::IsNullOrWhiteSpace([string](Get-MatiasConfigProperty -InputObject $row -Name 'resolution_number')))
        prefixPresent = (-not [string]::IsNullOrWhiteSpace([string](Get-MatiasConfigProperty -InputObject $row -Name 'prefix')))
        rangeConfigured = $validRange
        initialNumberWithinRange = $initialInRange
      }
    })
    $summary.resolutions = [ordered]@{
      returnedCount = $allRows.Count
      reportedTotal = Get-MatiasConfigProperty -InputObject (Get-MatiasConfigProperty -InputObject $resolutionResponse.Json -Name 'dataRecords') -Name 'total'
      firstPageComplete = ($allRows.Count -ge [int](Get-MatiasConfigProperty -InputObject (Get-MatiasConfigProperty -InputObject $resolutionResponse.Json -Name 'dataRecords') -Name 'total'))
      documentTypes = $resolutionResults
    }
  }

  $softwareResponse = $Responses['software?page=1']
  if (Test-MatiasConfigSuccess -Response $softwareResponse) {
    $softwareRows = @(Get-MatiasConfigRows -Json $softwareResponse.Json)
    $summary.software = [ordered]@{
      returnedCount = $softwareRows.Count
      entries = @($softwareRows | ForEach-Object {
        $rawState = [string](Get-MatiasConfigProperty -InputObject $_ -Name 'test_process_status')
        $state = if ($rawState -in @('INITIAL', 'IN_PROCESS', 'SUCCESS', 'ERROR')) { $rawState } else { 'UNKNOWN' }
        [pscustomobject]@{
          typeId = Get-MatiasConfigProperty -InputObject $_ -Name 'type_id'
          environmentId = Get-MatiasConfigProperty -InputObject $_ -Name 'environment_id'
          testProcessState = $state
        }
      })
    }
  }

  $membershipResponse = $Responses['memberships/summary']
  if ($null -ne $membershipResponse -and [int]$membershipResponse.Status -ge 200 -and
      [int]$membershipResponse.Status -lt 300) {
    $membership = Get-MatiasConfigProperty -InputObject $membershipResponse.Json -Name 'data'
    $limitValue = Get-MatiasConfigProperty -InputObject $membership -Name 'limit'
    $consumedValue = Get-MatiasConfigProperty -InputObject $membership -Name 'consumed'
    $limit = 0L
    $consumed = 0L
    $quotaKnown = ([long]::TryParse([string]$limitValue, [ref]$limit) -and
      [long]::TryParse([string]$consumedValue, [ref]$consumed) -and $limit -ge 0 -and $consumed -ge 0)
    $summary.membership = [ordered]@{
      type = [string](Get-MatiasConfigProperty -InputObject $membership -Name 'type')
      quotaKnown = $quotaKnown
      unlimited = ((Get-MatiasConfigProperty -InputObject $membership -Name 'is_unlimited') -eq $true)
      limit = if ($quotaKnown) { $limit } else { $null }
      consumed = if ($quotaKnown) { $consumed } else { $null }
      remaining = if ($quotaKnown -and $limit -ge $consumed) { $limit - $consumed } else { $null }
      validUntil = [string](Get-MatiasConfigProperty -InputObject $membership -Name 'valid_until')
    }
  }

  $certificateResponse = $Responses['certificate']
  if (Test-MatiasConfigSuccess -Response $certificateResponse) {
    $records = Get-MatiasConfigProperty -InputObject $certificateResponse.Json -Name 'dataRecords'
    $certificate = Get-MatiasConfigProperty -InputObject $records -Name 'data'
    $extension = [string](Get-MatiasConfigProperty -InputObject $certificate -Name 'extension')
    $normalizedExtension = $extension.Trim().TrimStart('.').ToLowerInvariant()
    $extensionCategory = if ($normalizedExtension -eq 'p12') { 'P12' } elseif ($normalizedExtension -eq 'pfx') { 'PFX' } elseif ([string]::IsNullOrWhiteSpace($normalizedExtension)) { 'UNKNOWN' } else { 'OTHER' }
    $expiration = [string](Get-MatiasConfigProperty -InputObject $certificate -Name 'expiration_date')
    $expirationDate = [datetime]::MinValue
    $expires = 'UNKNOWN'
    foreach ($candidateFormat in @('dd-MM-yyyy hh:mm:ss tt', 'yyyy-MM-dd HH:mm:ss')) {
      if ([datetime]::TryParseExact($expiration, $candidateFormat, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::None, [ref]$expirationDate)) {
        $expires = if ($expirationDate.Date -ge $Today.Date) { 'NOT_EXPIRED' } else { 'EXPIRED' }
        break
      }
    }
    $summary.certificate = [ordered]@{
      activeRecordPresent = ($null -ne $certificate)
      extensionCategory = $extensionCategory
      supportedExtension = ($extensionCategory -in @('P12', 'PFX'))
      expirationStatus = $expires
    }
  }

  $documentTypeResponse = $Responses['document-type']
  if (Test-MatiasConfigSuccess -Response $documentTypeResponse) {
    $documentTypeRows = @(Get-MatiasConfigRows -Json $documentTypeResponse.Json)
    $ids = @($documentTypeRows | ForEach-Object { Get-MatiasDocumentTypeId -Row $_ })
    $summary.documentTypes = [ordered]@{
      returnedCount = $documentTypeRows.Count
      type1Present = ($ids -contains 1)
      type7Present = ($ids -contains 7)
    }
  }

  return $summary
}

function Assert-MatiasCredentialFileProtected {
  param([Parameter(Mandatory = $true)][string]$LiteralPath)

  if (-not (Test-Path -LiteralPath $LiteralPath -PathType Leaf)) {
    throw 'The encrypted MATIAS Sandbox token file is unavailable.'
  }
  $file = Get-Item -LiteralPath $LiteralPath -Force
  if (($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $file.Length -lt 1 -or $file.Length -gt 65536) {
    throw 'The encrypted MATIAS Sandbox token file failed metadata checks.'
  }
  $currentSid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $acl = Get-Acl -LiteralPath $LiteralPath
  $ownerAccount = New-Object -TypeName System.Security.Principal.NTAccount -ArgumentList $acl.Owner
  $ownerSid = $ownerAccount.Translate([Security.Principal.SecurityIdentifier]).Value
  if ($ownerSid -ne $currentSid) { throw 'The encrypted MATIAS Sandbox token file is not owned by the current user.' }
  $allowedSids = @($currentSid, 'S-1-5-18', 'S-1-5-32-544')
  foreach ($rule in $acl.Access) {
    if ($rule.AccessControlType -ne [Security.AccessControl.AccessControlType]::Allow) { continue }
    $ruleSid = $rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value
    if ($allowedSids -notcontains $ruleSid) { throw 'The encrypted MATIAS Sandbox token file ACL grants access to an unexpected principal.' }
  }
}

function Invoke-MatiasReadOnlyConfigGet {
  [CmdletBinding()]
  param(
    [Parameter(Mandatory = $true)][string]$RelativePath,
    [Parameter(Mandatory = $true)][string]$Token
  )

  if ($script:MatiasConfigReadOnlyPaths -notcontains $RelativePath) {
    throw 'Blocked request outside the documented read-only MATIAS configuration endpoints.'
  }
  $uri = [Uri]::new($apiRoot, $RelativePath)
  $request = New-MatiasSafeRequest -Uri $uri -Token $Token
  $response = $null
  $stream = $null
  $memory = $null
  try {
    if ($request.Method -ne 'GET' -or $request.AllowAutoRedirect -or
        $request.RequestUri.Host -ne 'sandbox-api.matias-api.com') {
      throw 'Blocked request outside the authorized MATIAS Sandbox GET contract.'
    }
    try { $response = $request.GetResponse() }
    catch [System.Net.WebException] {
      if ($null -eq $_.Exception.Response) { throw 'MATIAS Sandbox GET failed without an HTTP response.' }
      $response = $_.Exception.Response
    }
    $status = [int]$response.StatusCode
    $environment = [string]$response.Headers['X-MATIAS-Environment']
    $json = $null
    if ($status -ge 200 -and $status -lt 300) {
      $stream = $response.GetResponseStream()
      $memory = New-Object System.IO.MemoryStream
      $buffer = New-Object byte[] 16384
      $total = 0
      while (($read = $stream.Read($buffer, 0, $buffer.Length)) -gt 0) {
        $total += $read
        if ($total -gt 1048576) { throw 'MATIAS Sandbox configuration response exceeded the safe size limit.' }
        $memory.Write($buffer, 0, $read)
      }
      $body = [Text.Encoding]::UTF8.GetString($memory.ToArray())
      try { $json = ConvertFrom-Json -InputObject $body -ErrorAction Stop }
      catch { throw 'MATIAS Sandbox configuration response was not valid JSON.' }
      finally { $body = $null }
    }
    return [pscustomobject]@{ Status = $status; Environment = $environment; Json = $json }
  }
  finally {
    if ($null -ne $memory) { $memory.Dispose() }
    if ($null -ne $stream) { $stream.Dispose() }
    if ($null -ne $response) { $response.Dispose() }
    if ($null -ne $request) { try { $request.Headers.Remove('Authorization') } catch { } }
  }
}

if ($requestedLibraryOnly) { return }

if (-not $ExecuteReadOnlyGet) {
  [pscustomobject]@{
    mode = 'DRY_RUN'
    host = 'sandbox-api.matias-api.com'
    plannedGetPaths = @($script:MatiasConfigReadOnlyPaths | ForEach-Object { '/' + $_.Split('?')[0] })
    requestsSent = 0
  } | ConvertTo-Json -Depth 4
  return
}

$token = $null
$rawResponses = @{}
try {
  Assert-MatiasCredentialFileProtected -LiteralPath $tokenPath
  $token = Read-MatiasCredentialFile -LiteralPath $tokenPath
  foreach ($path in $script:MatiasConfigReadOnlyPaths) {
    $rawResponses[$path] = Invoke-MatiasReadOnlyConfigGet -RelativePath $path -Token $token
  }
  $summary = ConvertFrom-MatiasReadOnlyConfig -Responses $rawResponses
  $summary | ConvertTo-Json -Depth 8
  $failed = @($summary.routes.Values | Where-Object { $_.httpStatus -lt 200 -or $_.httpStatus -ge 300 -or -not $_.sandboxHeader -or -not $_.providerSuccess })
  if ($failed.Count -gt 0) { exit 1 }
}
catch {
  [Console]::Error.WriteLine('MATIAS Sandbox read-only preflight failed; response details withheld.')
  exit 1
}
finally {
  $token = $null
  foreach ($path in @($rawResponses.Keys)) {
    if ($null -ne $rawResponses[$path]) { $rawResponses[$path].Json = $null }
  }
  $rawResponses.Clear()
}
