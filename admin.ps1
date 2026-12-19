[CmdletBinding()]
param(
    [ValidateSet('Start', 'Install', 'Build', 'Check')]
    [string]$Task = 'Start',
    [ValidateRange(1, 65535)]
    [int]$Port = 5173
)

$ErrorActionPreference = 'Stop'
$toolingRoot = Join-Path ([IO.Path]::GetPathRoot($PSScriptRoot)) 'lyzana-tooling'
$adminRoot = Join-Path $PSScriptRoot 'admin'
$directories = @{
    TEMP = 'temp'
    TMP = 'temp'
    npm_config_cache = 'npm-cache'
    npm_config_prefix = 'npm-prefix'
    XDG_CACHE_HOME = 'xdg-cache'
    XDG_CONFIG_HOME = 'xdg-config'
    XDG_DATA_HOME = 'xdg-data'
}

foreach ($entry in $directories.GetEnumerator()) {
    $directory = Join-Path $toolingRoot $entry.Value
    New-Item -ItemType Directory -Force -Path $directory | Out-Null
    [Environment]::SetEnvironmentVariable($entry.Key, $directory, 'Process')
}
$env:npm_config_update_notifier = 'false'

if (!(Test-Path -LiteralPath (Join-Path $adminRoot 'package.json'))) {
    throw "The Lyzana admin app is missing from $adminRoot."
}

Push-Location -LiteralPath $adminRoot
try {
    if ($Task -ne 'Install' -and !(Test-Path -LiteralPath 'node_modules/vite')) {
        Write-Host 'Installing admin dependencies on F: before starting.'
        if (Test-Path -LiteralPath 'package-lock.json') {
            & npm.cmd ci --prefer-offline --no-audit --no-fund
        }
        else {
            & npm.cmd install --prefer-offline --no-audit --no-fund
        }
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }

    switch ($Task) {
        'Start' {
            Write-Host "Lyzana admin: http://localhost:$Port. Keep the Express API running on port 4000."
            & npm.cmd run dev -- --host localhost --port $Port --strictPort
        }
        'Install' {
            if (Test-Path -LiteralPath 'package-lock.json') {
                & npm.cmd ci --prefer-offline --no-audit --no-fund
            }
            else {
                & npm.cmd install --prefer-offline --no-audit --no-fund
            }
        }
        'Build' { & npm.cmd run build }
        'Check' { & npm.cmd run typecheck }
    }
    $result = $LASTEXITCODE
}
finally {
    Pop-Location
}

exit $result
