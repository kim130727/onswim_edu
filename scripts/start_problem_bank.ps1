param(
    [string]$Database = '.tmp/problem-bank/pilot.sqlite',
    [ValidateRange(1,65535)][int]$Port = 8765
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
Push-Location -LiteralPath $root
try {
    $env:MODU_PROBLEM_BANK_DB = (Resolve-Path -LiteralPath $Database).Path
    $tokenFile = Join-Path $root '.tmp/problem-bank/mcp-token.txt'
    if (-not (Test-Path -LiteralPath $tokenFile)) {
        ([guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')) |
            Set-Content -LiteralPath $tokenFile -Encoding ascii -NoNewline
    }
    $env:MODU_PROBLEM_BANK_TOKEN = (Get-Content -LiteralPath $tokenFile -Raw).Trim()
    $env:DJANGO_DEBUG = 'true'
    $env:DJANGO_ALLOWED_HOSTS = 'localhost,127.0.0.1'
    $env:DATABASE_URL = 'sqlite:///.tmp/problem-bank/django-local.sqlite3'
    $python = Join-Path $root '.venv/Scripts/python.exe'
    & $python -X utf8 manage.py runserver "127.0.0.1:$Port"
    exit $LASTEXITCODE
} finally {
    Pop-Location
}
