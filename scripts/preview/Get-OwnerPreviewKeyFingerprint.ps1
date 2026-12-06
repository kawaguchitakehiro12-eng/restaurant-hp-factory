[CmdletBinding()]
param([switch]$SelfTest)
$ErrorActionPreference = 'Stop'
$first = $null
$second = $null
$ptr1 = [IntPtr]::Zero
$ptr2 = [IntPtr]::Zero
$plain1 = $null
$plain2 = $null
$bytes = $null
$digest = $null
$algorithm = $null
try {
    $algorithm = [System.Security.Cryptography.SHA256]::Create()
    if ($SelfTest) {
        $bytes = [System.Text.Encoding]::UTF8.GetBytes('synthetic-preview-key-fingerprint-selftest')
        $digest = $algorithm.ComputeHash($bytes)
        $actual = ([System.BitConverter]::ToString($digest)).Replace('-', '').ToLowerInvariant()
        if ($actual -ne '654a7ecb4f5f36a487f1e068a62ca4b7301c51395ecaa44e2d4015d4a815f3d1') { throw 'SELFTEST_FAILED' }
        Write-Output 'PASS: FINGERPRINT_SELFTEST_NO_CREDENTIAL_INPUT_NO_NETWORK'
        return
    }
    Write-Host 'Preview only. Enter the newly issued key twice. Input is masked.'
    Write-Host 'No key is saved or transmitted. Share only the resulting SHA256, never the key.'
    $first = Read-Host 'New Preview secret key' -AsSecureString
    $second = Read-Host 'Repeat new Preview secret key' -AsSecureString
    if ($first.Length -lt 20 -or $second.Length -lt 20) { throw 'INPUT_REJECTED' }
    $ptr1 = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($first)
    $ptr2 = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($second)
    $plain1 = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr1)
    $plain2 = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr2)
    if ($plain1 -cne $plain2 -or $plain1 -cnotmatch '^sb_secret_[A-Za-z0-9_-]{20,128}$') { throw 'INPUT_REJECTED' }
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($plain1)
    $digest = $algorithm.ComputeHash($bytes)
    $fingerprint = ([System.BitConverter]::ToString($digest)).Replace('-', '').ToLowerInvariant()
    Write-Output ('PREVIEW_KEY_SHA256=' + $fingerprint)
    Write-Output 'INFO: NO_KEY_SAVED_NO_NETWORK_NO_SETTINGS_CHANGED'
} catch {
    Write-Output 'STOP: FINGERPRINT_NOT_CREATED_NO_SECRET_DETAILS'
    exit 1
} finally {
    if ($bytes) { [System.Array]::Clear($bytes, 0, $bytes.Length) }
    if ($digest) { [System.Array]::Clear($digest, 0, $digest.Length) }
    if ($ptr1 -ne [IntPtr]::Zero) { [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr1) }
    if ($ptr2 -ne [IntPtr]::Zero) { [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr2) }
    if ($first) { $first.Dispose() }
    if ($second) { $second.Dispose() }
    if ($algorithm) { $algorithm.Dispose() }
    $plain1 = $null
    $plain2 = $null
}
