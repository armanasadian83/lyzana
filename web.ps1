[CmdletBinding()]
param(
    [ValidateSet('Start', 'Build', 'Serve')]
    [string]$Task = 'Start',
    [ValidateRange(1, 65535)]
    [int]$Port = 3000,
    [string]$Hostname = 'localhost'
)

$ErrorActionPreference = 'Stop'
$tooling = Join-Path ([IO.Path]::GetPathRoot($PSScriptRoot)) 'lyzana-tooling'
$directories = @{ TEMP = 'temp'; TMP = 'temp'; npm_config_cache = 'npm-cache'; XDG_CACHE_HOME = 'xdg-cache' }
foreach ($entry in $directories.GetEnumerator()) {
    $directory = Join-Path $tooling $entry.Value
    New-Item -ItemType Directory -Force -Path $directory | Out-Null
    [Environment]::SetEnvironmentVariable($entry.Key, $directory, 'Process')
}
$env:NEXT_TELEMETRY_DISABLED = '1'

Push-Location -LiteralPath $PSScriptRoot
try {
    switch ($Task) {
        'Start' { & node node_modules/next/dist/bin/next dev web --webpack --hostname $Hostname --port $Port }
        'Build' { & node node_modules/next/dist/bin/next build web --webpack }
        'Serve' { & node node_modules/next/dist/bin/next start web --hostname $Hostname --port $Port }
    }
    $result = $LASTEXITCODE
}
finally { Pop-Location }

exit $result
