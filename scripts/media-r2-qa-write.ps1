# Run from PowerShell 7. The signing key is entered only in the local masked prompt.
$ErrorActionPreference = 'Stop'
$origin = 'https://sakupage-media-write-qa.sakupage-admin.workers.dev'
$fixture = Join-Path ([IO.Path]::GetTempPath()) ('sakupage-r2-write-' + [Guid]::NewGuid())
& node (Join-Path $PSScriptRoot 'media-r2-qa-fixtures.cjs') $fixture | Out-Null
if ($LASTEXITCODE) { throw 'Fixture generation failed.' }
$bytes = [IO.File]::ReadAllBytes((Join-Path $fixture 'images/sites/synthetic-r2-qa/fixture.webp'))
$hash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant()
$path = "/internal/sites/synthetic-r2-write-qa/$hash.webp"
$secret = Read-Host 'MEDIA_QA_FIXTURE_CONTROL_SECRET' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
$key = $null
$hmac = $null
try {
    $key = [Text.Encoding]::UTF8.GetBytes([Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr))
    if ($key.Length -lt 32) { throw 'Signing key is too short.' }
    $hmac = [Security.Cryptography.HMACSHA256]::new($key)
    function Invoke-FixtureRequest($method, [byte[]]$body) {
        $stamp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds().ToString()
        $digest = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($body)).ToLowerInvariant()
        $message = [Text.Encoding]::UTF8.GetBytes("$method`n$path`n$stamp`n$digest")
        $sig = [Convert]::ToHexString($hmac.ComputeHash($message)).ToLowerInvariant()
        $options = @{
            Uri = $origin + $path; Method = $method; MaximumRedirection = 0
            SkipHttpErrorCheck = $true; TimeoutSec = 15
            Headers = @{'x-media-time' = $stamp; 'x-media-signature' = $sig}
        }
        if ($method -eq 'PUT') { $options.Body = $body; $options.ContentType = 'image/webp' }
        Invoke-WebRequest @options
    }
    $created = Invoke-FixtureRequest 'PUT' $bytes
    "Create HTTP $($created.StatusCode)"
    if ($created.StatusCode -notin 201,503) { throw 'Unexpected create status.' }
    $differentBytes = [byte[]]($bytes + [byte]0)
    $retry = Invoke-FixtureRequest 'PUT' $differentBytes
    "Replay HTTP $($retry.StatusCode)"
    if ($retry.StatusCode -ne 503) { throw 'Unexpected replay status.' }
    $read = Invoke-FixtureRequest 'GET' ([byte[]]::new(0))
    "Read HTTP $($read.StatusCode)"
    if ($read.StatusCode -ne 200) { throw 'Readback failed.' }
    $actual = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([byte[]]$read.Content)).ToLowerInvariant()
    if ($actual -ne $hash) { throw 'Readback hash mismatch.' }
    'SHA-256 match'
} finally {
    if ($hmac) { $hmac.Dispose() }
    if ($key) { [Array]::Clear($key, 0, $key.Length) }
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    $secret.Dispose()
}
