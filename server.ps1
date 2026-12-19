[CmdletBinding()]
param(
    [ValidateSet('Setup', 'Start')]
    [string]$Task = 'Start'
)

$ErrorActionPreference = 'Stop'
$tooling = Join-Path ([IO.Path]::GetPathRoot($PSScriptRoot)) 'lyzana-tooling'
$postgres = Join-Path $tooling 'postgresql'
$data = Join-Path $tooling 'postgresql-data'
$logs = Join-Path $tooling 'postgresql-logs'
$credentials = Join-Path $tooling 'postgresql-credentials'
$server = Join-Path $PSScriptRoot 'server'
$port = 5433
$utf8 = [Text.UTF8Encoding]::new($false)
$pgCtl = Join-Path $postgres 'bin\pg_ctl.exe'
$psql = Join-Path $postgres 'bin\psql.exe'
$initdb = Join-Path $postgres 'bin\initdb.exe'

if (!(Test-Path -LiteralPath $pgCtl) -or !(Test-Path -LiteralPath $psql) -or !(Test-Path -LiteralPath $initdb)) {
    throw "The portable EDB PostgreSQL tools are missing from $postgres. See README.md."
}

$cache = @{
    TEMP = 'temp'; TMP = 'temp'; npm_config_cache = 'npm-cache'; npm_config_prefix = 'npm-prefix'
    XDG_CACHE_HOME = 'xdg-cache'; XDG_CONFIG_HOME = 'xdg-config'; XDG_DATA_HOME = 'xdg-data'
}
foreach ($entry in $cache.GetEnumerator()) {
    $path = Join-Path $tooling $entry.Value
    New-Item -ItemType Directory -Force -Path $path | Out-Null
    [Environment]::SetEnvironmentVariable($entry.Key, $path, 'Process')
}
$env:npm_config_update_notifier = 'false'

function New-Secret {
    $random = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $bytes = New-Object byte[] 32
        $random.GetBytes($bytes)
        [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
    }
    finally { $random.Dispose() }
}

function Protect-SecretFile([string]$Path) {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    try {
        $acl = Get-Acl -LiteralPath $Path
        $acl.SetAccessRuleProtection($true, $false)
        $rule = [Security.AccessControl.FileSystemAccessRule]::new($identity.User, 'FullControl', 'Allow')
        $acl.SetAccessRule($rule)
        Set-Acl -LiteralPath $Path -AclObject $acl
    }
    finally { $identity.Dispose() }
}

function Get-OrCreateSecret([string]$Path) {
    if (!(Test-Path -LiteralPath $Path)) {
        [IO.File]::WriteAllText($Path, (New-Secret) + [Environment]::NewLine, $utf8)
    }
    Protect-SecretFile $Path
    $secret = [IO.File]::ReadAllText($Path).Trim()
    if ($secret -notmatch '^[0-9a-f]{64}$') { throw 'A local PostgreSQL credential file is invalid.' }
    return $secret
}

function Test-DatabaseRunning {
    $null = & $pgCtl status -D $data 2>$null
    return $LASTEXITCODE -eq 0
}

function Start-Database {
    if (Test-DatabaseRunning) { return }
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { throw "Port $port is already in use." }

    $launcher = Start-Process -FilePath $pgCtl -ArgumentList @('start', '-D', $data, '-l', (Join-Path $logs 'postgresql.log'), '-w', '-t', '30') -WindowStyle Hidden -PassThru
    try {
        $launcher.WaitForExit()
        if ($launcher.ExitCode -ne 0) { throw "PostgreSQL failed to start. See the PostgreSQL log under $logs." }
    }
    finally { $launcher.Dispose() }
}

function Invoke-DatabaseSql([string]$User, [string]$Password, [string]$Database, [string]$Sql) {
    $previousPassword = $env:PGPASSWORD
    $previousOptions = $env:PGOPTIONS
    try {
        $env:PGPASSWORD = $Password
        if ($User -eq 'postgres') { $env:PGOPTIONS = '-c log_min_error_statement=panic' }
        $result = $Sql | & $psql -X -qAt -w -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $port -U $User -d $Database -f - 2>&1
        if ($LASTEXITCODE -ne 0) { throw "PostgreSQL setup query failed for $User on $Database." }
        return $result
    }
    finally {
        $env:PGPASSWORD = $previousPassword
        $env:PGOPTIONS = $previousOptions
    }
}

New-Item -ItemType Directory -Force -Path $credentials, $logs, $server, (Join-Path $tooling 'postgresql-backups') | Out-Null
$adminFile = Join-Path $credentials 'postgres-admin-password'
$initialized = Test-Path -LiteralPath (Join-Path $data 'PG_VERSION')
if ($initialized -and !(Test-Path -LiteralPath $adminFile)) { throw 'The existing cluster administrator credential is missing.' }
$adminPassword = Get-OrCreateSecret $adminFile
$appPassword = Get-OrCreateSecret (Join-Path $credentials 'lyzana-app-password')
if (!$initialized) {
    & $initdb -D $data --username=postgres --encoding=UTF8 --locale=C --auth=scram-sha-256 --no-instructions "--pwfile=$adminFile"
    if ($LASTEXITCODE -ne 0) { throw 'Could not initialize the PostgreSQL cluster.' }
}

$configuration = Join-Path $data 'postgresql.conf'
$marker = '# Lyzana loopback-only PostgreSQL'
if (![IO.File]::ReadAllText($configuration).Contains($marker)) {
    $settings = @"

$marker
listen_addresses = '127.0.0.1'
port = $port
password_encryption = 'scram-sha-256'
"@
    [IO.File]::AppendAllText($configuration, $settings + [Environment]::NewLine, $utf8)
}
Start-Database

if ((Invoke-DatabaseSql 'postgres' $adminPassword 'postgres' "SELECT 1 FROM pg_roles WHERE rolname = 'lyzana_app';") -ne '1') {
    Invoke-DatabaseSql 'postgres' $adminPassword 'postgres' "CREATE ROLE lyzana_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '$appPassword';" | Out-Null
}
if ((Invoke-DatabaseSql 'postgres' $adminPassword 'postgres' "SELECT 1 FROM pg_database WHERE datname = 'lyzana';") -ne '1') {
    Invoke-DatabaseSql 'postgres' $adminPassword 'postgres' 'CREATE DATABASE lyzana OWNER lyzana_app;' | Out-Null
}
Invoke-DatabaseSql 'postgres' $adminPassword 'postgres' 'REVOKE ALL ON DATABASE lyzana FROM PUBLIC;' | Out-Null
if ((Invoke-DatabaseSql 'lyzana_app' $appPassword 'lyzana' 'SELECT current_user;') -ne 'lyzana_app') {
    throw 'The Lyzana database login could not be verified.'
}

$envFile = Join-Path $server '.env'
if (!(Test-Path -LiteralPath $envFile)) {
    $hmacSecret = New-Secret
    $appEnvironment = @"
DATABASE_URL=postgresql://lyzana_app:$appPassword@127.0.0.1:$port/lyzana
OTP_HMAC_SECRET=$hmacSecret
OTP_MODE=test
NODE_ENV=development
HOST=0.0.0.0
PORT=4000
CORS_ORIGINS=http://localhost:8082,http://127.0.0.1:8082
"@
    [IO.File]::WriteAllText($envFile, $appEnvironment + [Environment]::NewLine, $utf8)
    Protect-SecretFile $envFile
}
Write-Host "PostgreSQL is ready on 127.0.0.1:$port (database lyzana)."

Push-Location -LiteralPath $server
try {
    if (!(Test-Path -LiteralPath 'node_modules\express\package.json')) {
        & npm.cmd ci --prefer-offline --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }
    & npm.cmd run migrate
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    if ($Task -eq 'Start') {
        & npm.cmd run dev
        exit $LASTEXITCODE
    }
}
finally { Pop-Location }
