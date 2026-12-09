param(
    [string]$SourceSqlite = 'data/problem-bank/master.sqlite',
    [string]$TargetDatabaseUrl = ''
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
Push-Location -LiteralPath $root
try {
    if (-not $TargetDatabaseUrl) {
        if ($env:PROBLEM_BANK_DATABASE_URL) {
            $TargetDatabaseUrl = $env:PROBLEM_BANK_DATABASE_URL
        } elseif (Test-Path -LiteralPath '.env') {
            $match = Select-String -Path '.env' -Pattern '^PROBLEM_BANK_DATABASE_URL=(.+)$' | Select-Object -First 1
            if ($match) {
                $TargetDatabaseUrl = $match.Matches[0].Groups[1].Value.Trim().Trim('"').Trim("'")
            }
        }
    }
    if (-not $TargetDatabaseUrl) {
        throw "PROBLEM_BANK_DATABASE_URL is not set. Add it to .env or pass -TargetDatabaseUrl."
    }
    $sqlitePath = (Resolve-Path -LiteralPath $SourceSqlite).Path
    $python = Join-Path $root '.venv/Scripts/python.exe'
    $env:PROBLEM_BANK_DATABASE_URL = $TargetDatabaseUrl
    & $python -X utf8 -c "
import os
from pathlib import Path
from modu_math_web.problem_bank.pg_repository import PostgresRepository

repo = PostgresRepository(os.environ['PROBLEM_BANK_DATABASE_URL'], initialize=True)
result = repo.import_from_sqlite(Path(r'$sqlitePath'))
print('Supabase migration verified:', result)
"
    exit $LASTEXITCODE
} finally {
    Pop-Location
}
