[CmdletBinding()]
param(
    [ValidateSet('Preview', 'Phone', 'Install', 'Check', 'Export')]
    [string]$Task = 'Preview',
    [ValidateRange(1, 65535)]
    [int]$Port = 8081
)

$ErrorActionPreference = 'Stop'
$driveRoot = [IO.Path]::GetPathRoot($PSScriptRoot)
$toolingRoot = Join-Path $driveRoot 'lyzana-tooling'
$directories = @{
    TEMP                     = 'temp'
    TMP                      = 'temp'
    EXPO_HOME                = 'expo'
    npm_config_cache         = 'npm-cache'
    npm_config_prefix        = 'npm-prefix'
    XDG_CACHE_HOME           = 'xdg-cache'
    XDG_CONFIG_HOME          = 'xdg-config'
    XDG_DATA_HOME            = 'xdg-data'
    PLAYWRIGHT_BROWSERS_PATH = 'browsers'
    GRADLE_USER_HOME         = 'gradle'
    ANDROID_USER_HOME        = 'android'
}

foreach ($entry in $directories.GetEnumerator()) {
    $directory = Join-Path $toolingRoot $entry.Value
    New-Item -ItemType Directory -Force -Path $directory | Out-Null
    [Environment]::SetEnvironmentVariable($entry.Key, $directory, 'Process')
}

$env:EXPO_NO_TELEMETRY = '1'
$env:npm_config_update_notifier = 'false'

Push-Location -LiteralPath $PSScriptRoot
try {
    switch ($Task) {
        'Preview' {
            Write-Host "Open http://localhost:$Port in your browser when Expo is ready."
            $env:EXPO_OFFLINE = '1'
            & node node_modules/expo/bin/cli start --localhost --port $Port
        }
        'Phone' { & node node_modules/expo/bin/cli start --go --lan --port $Port }
        'Install' { & npm.cmd ci --prefer-offline --no-audit --no-fund }
        'Check' { & npm.cmd run typecheck }
        'Export' { & npm.cmd run export:web }
    }
    $result = $LASTEXITCODE
}
finally {
    Pop-Location
}

exit $result
