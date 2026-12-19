[CmdletBinding()]
param(
    [ValidateSet('Preview', 'Phone', 'Backend', 'Install', 'Check', 'Export')]
    [string]$Task = 'Preview',
    [ValidateRange(1, 65535)]
    [int]$Port = 8081,
    [string]$ApiUrl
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
        'Backend' { & (Join-Path $PSScriptRoot 'server.ps1') -Task Start }
        'Preview' {
            Write-Host "Open http://localhost:$Port in your browser when Expo is ready."
            $env:EXPO_OFFLINE = '1'
            & node node_modules/expo/bin/cli start --localhost --port $Port
        }
        'Phone' {
            if (-not $ApiUrl) {
                $network = Get-NetIPConfiguration | Where-Object {
                    $_.IPv4Address -and $_.NetAdapter.Status -eq 'Up' -and $_.IPv4DefaultGateway
                } | Sort-Object @{ Expression = { if ($_.InterfaceAlias -match 'Wi-Fi|Wireless|WLAN') { 0 } else { 1 } } }
                $address = $network | Select-Object -First 1 -ExpandProperty IPv4Address | Select-Object -First 1 -ExpandProperty IPAddress
                if (-not $address) { throw 'A local network address is required. Pass -ApiUrl http://YOUR_PC_IP:4000.' }
                $ApiUrl = 'http://' + $address + ':4000'
            }
            $env:EXPO_PUBLIC_API_URL = $ApiUrl
            Write-Host ('Lyzana API for this phone session: ' + $ApiUrl)
            & node node_modules/expo/bin/cli start --go --lan --port $Port
        }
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
