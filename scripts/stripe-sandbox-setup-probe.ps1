#Requires -Version 7.0
param(
    [Parameter(Mandatory)][ValidatePattern('^acct_[A-Za-z0-9]+$')][string]$SandboxAccountId,
    [Parameter(Mandatory)][guid]$RequestId,
    [ValidatePattern('^seti_[A-Za-z0-9]+$')][string]$ExistingSetupIntentId,
    [switch]$CreateConfirmedSetup
)

$ErrorActionPreference = 'Stop'
if ($CreateConfirmedSetup -and $RequestId.ToString() -in @(
    '0705d7c6-199f-4c69-a705-076c2af37525',
    '56b8cd31-2f45-4cb1-90aa-27a518f8ef63'
)) {
    throw 'The original request used a different payload. Use the new verification request ID.'
}
$secret = Read-Host 'Stripe Sandbox restricted API key' -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
try {
    $key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    if ($key -cnotmatch '^rk_test_[A-Za-z0-9]+$') { throw 'A restricted test key is required.' }
    $headers = @{Authorization = 'Bearer ' + $key; 'Stripe-Version' = '2026-11-18.endive'}
    function Get-SafeErrorField($value, $pattern) {
        if ($value -is [string] -and $value -cmatch $pattern -and
            $value -cnotmatch '^(rk_|sk_|pk_|whsec_|seti_|pi_|pm_|acct_)') { return $value }
        return '-'
    }
    function Invoke-TestStripe($stage, $method, $path, $body = $null) {
        $options = @{
            Uri = 'https://api.stripe.com' + $path; Method = $method; Headers = $headers
            MaximumRedirection = 0; TimeoutSec = 15; SkipHttpErrorCheck = $true
        }
        if ($null -ne $body) { $options.Body = $body; $options.ContentType = 'application/x-www-form-urlencoded' }
        try { $response = Invoke-WebRequest @options }
        catch { throw "stage=$stage transport=unconfirmed. Keep the same request ID." }
        $stripeRequestId = Get-SafeErrorField ([string]($response.Headers['Request-Id'] | Select-Object -First 1)) '^req_[A-Za-z0-9]{1,80}$'
        $payload = $null
        try { $payload = $response.Content | ConvertFrom-Json } catch { }
        if ($response.StatusCode -ne 200) {
            $type = Get-SafeErrorField $payload.error.type '^[a-z][a-z_]{0,63}$'
            $code = Get-SafeErrorField $payload.error.code '^[a-z][a-z0-9_]{0,79}$'
            $param = Get-SafeErrorField $payload.error.param '^[a-z_][a-z_0-9]*(\[[a-z_0-9]+\]){0,3}$'
            throw "stage=$stage HTTP=$($response.StatusCode) type=$type code=$code param=$param stripe_request=$stripeRequestId"
        }
        if ($null -eq $payload) { throw "stage=$stage response=invalid stripe_request=$stripeRequestId" }
        $payload
    }
    $account = Invoke-TestStripe account GET '/v1/account'
    if ($account.object -cne 'account' -or $account.id -cne $SandboxAccountId) { throw 'stage=account scope=mismatch' }
    $balance = Invoke-TestStripe balance GET '/v1/balance'
    if ($balance.object -cne 'balance' -or $balance.livemode -isnot [bool] -or $balance.livemode) { throw 'stage=balance test_mode=unverified' }
    'stage=preflight account=matched test_mode=verified'
    if ($ExistingSetupIntentId) {
        $existing = Invoke-TestStripe retrieve_setup GET ('/v1/setup_intents/' + $ExistingSetupIntentId)
        if ($existing.id -cne $ExistingSetupIntentId -or $existing.object -cne 'setup_intent' -or
            $existing.livemode -isnot [bool] -or $existing.livemode) { throw 'stage=retrieve_setup scope=unverified' }
        $status = Get-SafeErrorField $existing.status '^[a-z][a-z_]{0,63}$'
        "stage=retrieve_setup status=$status"
        return
    }
    if (!$CreateConfirmedSetup) { return }
    $headers['Idempotency-Key'] = 'sakupage-setup-only-' + $RequestId.ToString()
    $setup = Invoke-TestStripe create_confirm_setup POST '/v1/setup_intents' @{
        confirm = 'true'; payment_method = 'pm_card_visa'; 'allowed_payment_method_types[0]' = 'card'
        usage = 'off_session'; description = 'SAKUPAGE synthetic webhook verification'
    }
    if ($setup.object -cne 'setup_intent' -or $setup.livemode -isnot [bool] -or $setup.livemode -or
        $setup.status -cne 'succeeded' -or $setup.id -cnotmatch '^seti_[A-Za-z0-9]+$') {
        throw 'Test setup success was not verified. Keep the same request ID.'
    }
    "Sandbox SetupIntent succeeded: $($setup.id)"
} finally {
    if ($headers) { $headers.Clear() }
    $key = $null
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    $secret.Dispose()
}
