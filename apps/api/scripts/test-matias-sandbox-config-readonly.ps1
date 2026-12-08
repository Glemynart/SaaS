[CmdletBinding()]
param()

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$configPath = Join-Path $PSScriptRoot 'matias-sandbox-config-readonly.ps1'
. $configPath -LibraryOnly

$script:PassedCases = 0
function Assert-MatiasConfigTest {
  param(
    [Parameter(Mandatory = $true)][bool]$Condition,
    [Parameter(Mandatory = $true)][string]$Name
  )
  if (-not $Condition) { throw ('Failed synthetic config test: ' + $Name) }
  $script:PassedCases++
}

function New-MatiasConfigResponse {
  param([Parameter(Mandatory = $true)][object]$Json)
  return [pscustomobject]@{ Status = 200; Environment = 'sandbox'; Json = $Json }
}

$sensitiveCanaries = @(
  'SYNTHETIC_COMPANY_NAME_CANARY',
  'SYNTHETIC_DNI_CANARY',
  'SYNTHETIC_RESOLUTION_CANARY',
  'SYNTHETIC_TECHNICAL_KEY_CANARY',
  'SYNTHETIC_SOFTWARE_PIN_CANARY',
  'SYNTHETIC_CERT_PASSWORD_CANARY'
)

$responses = @{
  'company' = New-MatiasConfigResponse -Json ([pscustomobject]@{
    success = $true
    dataRecords = [pscustomobject]@{ data = [pscustomobject]@{
      company_name = $sensitiveCanaries[0]
      dni = $sensitiveCanaries[1]
      identity_document_id = 3
      country_id = 45
      city_id = 100
      address = 'SYNTHETIC_ADDRESS_CANARY'
      email = 'SYNTHETIC_EMAIL_CANARY'
    } }
  })
  'resolutions?limit=15&page=1' = New-MatiasConfigResponse -Json ([pscustomobject]@{
    success = $true
    dataRecords = [pscustomobject]@{
      total = 16
      data = @(
        [pscustomobject]@{
          type_document_id = 7; resolution_number = $sensitiveCanaries[2]; prefix = 'SYNTHETIC_PREFIX_CANARY'
          range_from = 1; range_up = 100; initial_number = 2; active = 1
          date_from = '2026-01-01'; date_up = '2027-12-31'; technical_key = $sensitiveCanaries[3]
        },
        [pscustomobject]@{
          type_document_id = 1; resolution_number = 'SYNTHETIC_INVALID_TYPE_1'; prefix = 'BAD'
          range_from = 1; range_up = 10; initial_number = 11; active = 1
          date_from = '2020-01-01'; date_up = '2021-01-01'
        }
      )
    }
  })
  'software?page=1' = New-MatiasConfigResponse -Json ([pscustomobject]@{
    success = $true
    dataRecords = [pscustomobject]@{ total = 1; data = @([pscustomobject]@{
      type_id = 1; environment_id = 2; test_process_status = 'INITIAL'
      identification = 'SYNTHETIC_SOFTWARE_ID_CANARY'; pin = $sensitiveCanaries[4]
      technical_key = $sensitiveCanaries[3]; testsetid = 'SYNTHETIC_TESTSET_CANARY'; initial_number = 101
    }) }
  })
  'memberships/summary' = New-MatiasConfigResponse -Json ([pscustomobject]@{
    success = $true
    data = [pscustomobject]@{
      type = 'developer'; plan_name = 'SYNTHETIC_PLAN_CANARY'; is_unlimited = $false
      limit = 5000; consumed = 12; valid_until = '2027-12-04'
    }
  })
  'certificate' = New-MatiasConfigResponse -Json ([pscustomobject]@{
    success = $true
    dataRecords = [pscustomobject]@{ data = [pscustomobject]@{
      id = 1; name = 'SYNTHETIC_CERTIFICATE_CANARY.p12'; extension = '.p12'
      expiration_date = '09-07-2028 02:56:30 pm'; password = $sensitiveCanaries[5]
    } }
  })
  'document-type' = New-MatiasConfigResponse -Json ([pscustomobject]@{
    success = $true
    dataRecords = [pscustomobject]@{ data = @(
      [pscustomobject]@{ id = 1; name = 'SYNTHETIC_TYPE_1_CANARY' },
      [pscustomobject]@{ id = 7; name = 'SYNTHETIC_TYPE_7_CANARY' }
    ) }
  })
}

$summary = ConvertFrom-MatiasReadOnlyConfig -Responses $responses -Today ([datetime]::ParseExact('2026-12-08', 'yyyy-MM-dd', [Globalization.CultureInfo]::InvariantCulture))
$safeJson = ConvertTo-Json -InputObject $summary -Depth 8 -Compress

Assert-MatiasConfigTest -Condition ($summary.host -eq 'sandbox-api.matias-api.com') -Name 'fixed sandbox host'
Assert-MatiasConfigTest -Condition ($summary.company.ownCompanyRecordPresent -and $summary.company.legalIdentityFieldsPresent -and $summary.company.locationFieldsPresent) -Name 'company presence summary'
Assert-MatiasConfigTest -Condition ($summary.resolutions.returnedCount -eq 2 -and -not $summary.resolutions.firstPageComplete) -Name 'pagination completeness is explicit'
Assert-MatiasConfigTest -Condition ($summary.resolutions.documentTypes.Count -eq 2) -Name 'only document types 1 and 7 summarized'
Assert-MatiasConfigTest -Condition ($summary.resolutions.documentTypes[0].documentTypeId -eq 7 -and $summary.resolutions.documentTypes[0].active -and $summary.resolutions.documentTypes[0].validToday -and $summary.resolutions.documentTypes[0].initialNumberWithinRange) -Name 'valid type 7 resolution metadata'
Assert-MatiasConfigTest -Condition (-not $summary.resolutions.documentTypes[1].validToday -and -not $summary.resolutions.documentTypes[1].initialNumberWithinRange) -Name 'expired and out-of-range resolution is not ready'
Assert-MatiasConfigTest -Condition ($summary.software.entries.Count -eq 1 -and $summary.software.entries[0].typeId -eq 1 -and $summary.software.entries[0].environmentId -eq 2 -and $summary.software.entries[0].testProcessState -eq 'INITIAL') -Name 'software status is minimized'
Assert-MatiasConfigTest -Condition ($summary.membership.quotaKnown -and $summary.membership.limit -eq 5000 -and $summary.membership.consumed -eq 12 -and $summary.membership.remaining -eq 4988) -Name 'quota summary is numeric and minimized'
Assert-MatiasConfigTest -Condition ($summary.certificate.activeRecordPresent -and $summary.certificate.extensionCategory -eq 'P12' -and $summary.certificate.supportedExtension -and $summary.certificate.expirationStatus -eq 'NOT_EXPIRED') -Name 'certificate metadata is minimized'
Assert-MatiasConfigTest -Condition ($summary.documentTypes.type1Present -and $summary.documentTypes.type7Present) -Name 'document type catalog presence'
foreach ($canary in $sensitiveCanaries + @('SYNTHETIC_ADDRESS_CANARY', 'SYNTHETIC_EMAIL_CANARY', 'SYNTHETIC_PREFIX_CANARY', 'SYNTHETIC_TESTSET_CANARY', 'SYNTHETIC_CERTIFICATE_CANARY', 'SYNTHETIC_PLAN_CANARY')) {
  Assert-MatiasConfigTest -Condition (-not $safeJson.Contains($canary)) -Name ('sanitizes ' + $canary)
}
Assert-MatiasConfigTest -Condition ($script:MatiasConfigReadOnlyPaths.Count -eq 6) -Name 'fixed six-route allowlist'

$blocked = $false
try { Invoke-MatiasReadOnlyConfigGet -RelativePath 'company/settings' -Token 'SYNTHETIC_TOKEN_CANARY' | Out-Null }
catch { $blocked = ($_.Exception.Message -eq 'Blocked request outside the documented read-only MATIAS configuration endpoints.') }
Assert-MatiasConfigTest -Condition $blocked -Name 'mutating company settings route is blocked before transport'

Write-Output ('PASS: ' + $script:PassedCases + ' synthetic PowerShell config tests')
