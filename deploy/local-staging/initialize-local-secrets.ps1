[CmdletBinding()]
param(
  [string]$BaseDirectory = (Join-Path $env:LOCALAPPDATA 'Dusema\Goal02ReleaseControl\secrets'),
  [switch]$IncludeE2eFixture
)

$ErrorActionPreference = 'Stop'
$secretDirectory = Join-Path $BaseDirectory ([Guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $secretDirectory -Force

function New-HexSecret([int]$ByteCount) {
  $bytes = New-Object byte[] $ByteCount
  $generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    $generator.GetBytes($bytes)
  }
  finally {
    $generator.Dispose()
  }
  return (($bytes | ForEach-Object { $_.ToString('x2') }) -join '')
}

function Write-SecretFile([string]$Name, [string]$Value) {
  $path = Join-Path $secretDirectory $Name
  [System.IO.File]::WriteAllText($path, $Value, [System.Text.UTF8Encoding]::new($false))
}

try {
  $identity = [System.Security.Principal.WindowsIdentity]::GetCurrent()
  $acl = New-Object System.Security.AccessControl.DirectorySecurity
  $acl.SetAccessRuleProtection($true, $false)
  $acl.SetOwner($identity.User)
  $currentUserRule = [System.Security.AccessControl.FileSystemAccessRule]::new(
    $identity.User,
    [System.Security.AccessControl.FileSystemRights]::FullControl,
    ([System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit),
    [System.Security.AccessControl.PropagationFlags]::None,
    [System.Security.AccessControl.AccessControlType]::Allow
  )
  $systemSid = New-Object System.Security.Principal.SecurityIdentifier('S-1-5-18')
  $systemRule = [System.Security.AccessControl.FileSystemAccessRule]::new(
    $systemSid,
    [System.Security.AccessControl.FileSystemRights]::FullControl,
    ([System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit),
    [System.Security.AccessControl.PropagationFlags]::None,
    [System.Security.AccessControl.AccessControlType]::Allow
  )
  $acl.AddAccessRule($currentUserRule)
  $acl.AddAccessRule($systemRule)
  Set-Acl -LiteralPath $secretDirectory -AclObject $acl

  Write-SecretFile 'db-bootstrap-password' (New-HexSecret 32)
  Write-SecretFile 'db-migrator-password' (New-HexSecret 32)
  Write-SecretFile 'db-runtime-password' (New-HexSecret 32)
  Write-SecretFile 'db-maintenance-password' (New-HexSecret 32)
  if ($IncludeE2eFixture) {
    Write-SecretFile 'db-e2e-fixture-password' (New-HexSecret 32)
  }
  Write-SecretFile 'jwt-secret' (New-HexSecret 64)
  $auditBytes = New-Object byte[] 32
  $auditGenerator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try { $auditGenerator.GetBytes($auditBytes) } finally { $auditGenerator.Dispose() }
  Write-SecretFile 'audit-signing-key' ([Convert]::ToBase64String($auditBytes))
  Write-SecretFile 'smtp-user' ("staging-" + (New-HexSecret 8))
  Write-SecretFile 'smtp-password' (New-HexSecret 32)

  return $secretDirectory
}
catch {
  [Console]::Error.WriteLine('Could not prepare local synthetic secret files. No values were written to output.')
  throw
}
