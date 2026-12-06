param(
    [Parameter(Mandatory)][uri]$WorkerOrigin,
    [ValidatePattern('^/internal/(r2-readiness|r2-restore-proof/synthetic-[a-zA-Z0-9_-]{1,90}/[a-zA-Z0-9_-]{1,100}/[a-f0-9]{64})$')]
    [string]$ProbePath = '/internal/r2-readiness',
    [switch]$VerifyFixturePair
)

$ErrorActionPreference = 'Stop'
if ($WorkerOrigin.Scheme -ne 'https' -or $WorkerOrigin.UserInfo -or
    $WorkerOrigin.AbsolutePath -ne '/' -or $WorkerOrigin.Query -or $WorkerOrigin.Fragment -or
    $WorkerOrigin.Host -notmatch '^sakupage-media-qa-20261204\.[a-z0-9-]+\.workers\.dev$') {
    throw 'Use the dedicated QA Worker HTTPS origin.'
}

$secret = Read-Host 'MEDIA_CONTROL_SECRET' -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
$key = $null
$hmac = $null
try {
    $key = [Text.Encoding]::UTF8.GetBytes([Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer))
    if ($key.Length -lt 32) { throw 'The signing secret must be at least 32 bytes.' }
    $hmac = [Security.Cryptography.HMACSHA256]::new($key)
    $bodyHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    $paths = if ($VerifyFixturePair) {
        '/internal/r2-readiness'
        '/internal/r2-restore-proof/synthetic-r2-qa/fixture/959f6d92f8078ea53608c42793d94ba8ede6e830a8c36ce3151b58a61537f0a0'
    } else { $ProbePath }
    foreach ($path in $paths) {
        $time = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds().ToString()
        $message = "GET`n$path`n$time`n$bodyHash"
        $signature = [Convert]::ToHexString($hmac.ComputeHash([Text.Encoding]::UTF8.GetBytes($message))).ToLowerInvariant()
        $headers = @{'x-media-time' = $time; 'x-media-signature' = $signature}
        $response = Invoke-WebRequest -Uri ([uri]::new($WorkerOrigin, $path)) -Headers $headers `
            -Method Get -MaximumRedirection 0 -SkipHttpErrorCheck -TimeoutSec 15
        Write-Output ('HTTP ' + [int]$response.StatusCode)
        $expected = if ($path -eq '/internal/r2-readiness') { 204 } else { 200 }
        if ([int]$response.StatusCode -ne $expected) { exit 1 }
    }
} finally {
    if ($hmac) { $hmac.Dispose() }
    if ($key) { [Array]::Clear($key, 0, $key.Length) }
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    $secret.Dispose()
}
