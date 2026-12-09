param(
    [ValidateRange(1,65535)][int]$Port = 8765,
    [string]$Image = 'onswim_edu-web:latest',
    [switch]$SkipBuild,
    [switch]$WithReviews,
    [switch]$ReadOnlyReviews
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$problemBankDir = Join-Path $root 'data/problem-bank'
$masterDb = Join-Path $problemBankDir 'master.sqlite'
$assets = Join-Path $root 'data/problem-bank/runtime/editor-assets'
$name = "onswim-sqlite-editor-$Port"

Push-Location -LiteralPath $root
try {
    if (docker ps --filter "name=^/$name$" --quiet) {
        throw "The trial editor is already running. Stop $name before restarting it."
    }
    $network = 'bridge'
    $databaseUrl = 'sqlite:////tmp/onswim-editor.sqlite3'
    $reviewArgs = @()
    if ($WithReviews) {
        $environmentFile = (Resolve-Path -LiteralPath .env).Path
        $databaseContainer = docker compose ps --all --quiet db
        if ($LASTEXITCODE -ne 0 -or -not $databaseContainer) {
            throw 'The existing Compose database is required for editor account and review permissions.'
        }
        $network = docker inspect --format '{{.HostConfig.NetworkMode}}' $databaseContainer
        if ($LASTEXITCODE -ne 0 -or -not $network) { throw 'The Compose database network is unavailable.' }
        if ((docker inspect --format '{{.State.Running}}' $databaseContainer) -eq 'false') {
            docker start $databaseContainer | Out-Null
            if ($LASTEXITCODE -ne 0) { throw 'The Compose database did not start.' }
        }
        $databaseUrl = 'postgresql://modu_math:modu_math@db:5432/modu_math'
        $reviewReadOnly = if ($ReadOnlyReviews) { 'true' } else { 'false' }
        $reviewArgs = @(
            '--mount', "type=bind,source=$environmentFile,target=/app/.env,readonly",
            '--env', 'MODU_LOCAL_EDITOR_LOGIN=true', '--env', "MODU_WEB_PORT=$Port",
            '--env', "MODU_PROBLEM_BANK_REVIEW_READ_ONLY=$reviewReadOnly"
        )
    }
    $gateway = docker network inspect $network --format '{{(index .IPAM.Config 0).Gateway}}'
    if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect the Docker bridge. Check that Docker Desktop is running.' }
    if ([string]::IsNullOrWhiteSpace($gateway)) { throw 'Docker bridge gateway is unavailable.' }
    docker image inspect $Image --format '{{.Id}}' | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Build the local web image with docker compose build web before retrying." }
    if (-not $SkipBuild) {
        Push-Location src/modu_math_web/editor_next
        try {
            npm exec -- vite build --outDir $assets
            if ($LASTEXITCODE -ne 0) { throw 'The web editor asset build failed.' }
        } finally {
            Pop-Location
        }
    }
    if (-not (Test-Path -LiteralPath (Join-Path $assets 'editor-konva.js'))) { throw 'The trial editor assets are missing.' }

    if (-not (Test-Path -LiteralPath $masterDb)) {
        throw "Master SQLite database not found: $masterDb"
    }

    $runArgs = @(
        'run', '--detach', '--rm', '--name', $name, '--network', $network,
        '--publish', "127.0.0.1:${Port}:8000",
        '--env', 'DJANGO_DEBUG=true', '--env', 'DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1',
        '--env', "DATABASE_URL=$databaseUrl",
        '--env', 'MODU_PROBLEM_BANK_DB=/problem-bank/master.sqlite',
        '--env', "MODU_PROBLEM_BANK_DOCKER_GATEWAY=$gateway",
        '--mount', "type=bind,source=$root/src,target=/app/src,readonly",
        '--mount', "type=bind,source=$assets,target=/app/src/modu_math_web/editor_next/static/editor_next/konva_assets,readonly",
        '--mount', "type=bind,source=$root/examples/problems,target=/app/examples/problems,readonly",
        '--mount', "type=bind,source=$root/locales,target=/app/locales,readonly",
        '--mount', "type=bind,source=$root/overrides,target=/app/overrides,readonly",
        '--mount', "type=bind,source=$root/schema,target=/app/schema,readonly",
        '--mount', "type=bind,source=$problemBankDir,target=/problem-bank"
    )
    $runArgs += $reviewArgs + @($Image, 'python', 'manage.py', 'runserver', '0.0.0.0:8000', '--noreload')
    docker @runArgs
    if ($LASTEXITCODE -ne 0) { throw 'The editor container did not start.' }
    Write-Output "http://127.0.0.1:$Port/editor-konva/"
} finally {
    Pop-Location
}
