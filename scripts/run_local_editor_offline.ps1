param(
    [int]$Port = 8000,
    [switch]$SkipMigrate
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$python = Join-Path $root '.venv\Scripts\python.exe'
$manage = Join-Path $root 'manage.py'

if (-not (Test-Path -LiteralPath $python)) {
    throw "Python virtualenv not found at $python"
}

Push-Location -LiteralPath $root
try {
    # Force pure local offline mode: skip .env and clear all remote DB / B2 / publish variables.
    $env:MODU_LOCAL_OFFLINE = '1'
    $env:DJANGO_DEBUG = 'true'
    $env:STORAGE_BACKEND = 'local'
    foreach ($varName in @(
        'DATABASE_URL',
        'PROBLEM_BANK_DATABASE_URL',
        'REVIEW_DATABASE_URL',
        'MODU_STUDIO_POSTGRES_URL',
        'PROBLEM_BANK_PUBLISH_TOKEN'
    )) {
        Remove-Item -Path "Env:$varName" -ErrorAction SilentlyContinue
    }
    $masterDb = Join-Path $root 'data\problem-bank\master.sqlite'
    if (Test-Path -LiteralPath $masterDb) {
        $env:MODU_PROBLEM_BANK_DB = $masterDb
    } else {
        Remove-Item -Path 'Env:MODU_PROBLEM_BANK_DB' -ErrorAction SilentlyContinue
    }

    Write-Host "==========================================================" -ForegroundColor Cyan
    Write-Host "  ModuMath Local Offline Web Editor (Supabase / B2 OFF)" -ForegroundColor Cyan
    Write-Host "  - Problem Bank DB: $masterDb" -ForegroundColor Gray
    Write-Host "  - Django Local DB: db.sqlite3" -ForegroundColor Gray
    Write-Host "  - URL: http://127.0.0.1:$Port/editor-konva/" -ForegroundColor Green
    Write-Host "==========================================================" -ForegroundColor Cyan

    if (-not $SkipMigrate) {
        & $python $manage migrate --noinput
        if ($LASTEXITCODE -ne 0) {
            exit $LASTEXITCODE
        }
    }

    & $python $manage runserver "127.0.0.1:$Port"
    exit $LASTEXITCODE
} finally {
    Pop-Location
}
