param(
    [string]$Database = 'data/problem-bank/master.sqlite',
    [string]$ReviewBuild = ("master-" + (Get-Date -Format 'yyyyMMdd-HHmm')),
    [switch]$SkipMobileBuild,
    [switch]$DeployCloudflare,
    [switch]$DeployVercel
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
Push-Location -LiteralPath $root
try {
    $masterPath = (Resolve-Path -LiteralPath $Database).Path
    $python = Join-Path $root '.venv/Scripts/python.exe'
    $env:MODU_PROBLEM_BANK_DB = $masterPath

    $runningContainer = docker ps --filter 'name=^onswim-sqlite-editor-8765$' --format '{{.Names}}' 2>$null
    if ($runningContainer) {
        Write-Host "[1/4] Syncing problem bank (Supabase/SQLite) into Django DB (via container)..."
        docker exec onswim-sqlite-editor-8765 python manage.py sync_problems --new-status published --new-visibility public
        if ($LASTEXITCODE -ne 0) { throw 'sync_problems failed in container.' }

        Write-Host "[2/4] Exporting static-data for Vercel & Cloudflare (build: $ReviewBuild)..."
        $tmpExport = '/problem-bank/runtime/static-data-export'
        docker exec onswim-sqlite-editor-8765 sh -c "rm -rf $tmpExport && python manage.py export_static_app_data --review-build $ReviewBuild --output $tmpExport"
        if ($LASTEXITCODE -ne 0) { throw 'export_static_app_data failed in container.' }

        $dest = Join-Path $root 'apps/mobile/public/static-data'
        if (Test-Path -LiteralPath $dest) { Remove-Item -LiteralPath $dest -Recurse -Force }
        Copy-Item -LiteralPath (Join-Path $root 'data/problem-bank/runtime/static-data-export') -Destination $dest -Recurse -Force
    } else {
        Write-Host "[1/4] Syncing master.sqlite into local Django DB..."
        $env:DATABASE_URL = 'sqlite:///data/problem-bank/runtime/django-local.sqlite3'
        & $python -X utf8 manage.py migrate --noinput
        & $python -X utf8 manage.py sync_problems --problem-bank $masterPath --new-status published --new-visibility public
        if ($LASTEXITCODE -ne 0) { throw 'sync_problems failed.' }

        Write-Host "[2/4] Exporting static-data for Vercel & Cloudflare (build: $ReviewBuild)..."
        & $python -X utf8 manage.py export_static_app_data --review-build $ReviewBuild --output apps/mobile/public/static-data
        if ($LASTEXITCODE -ne 0) { throw 'export_static_app_data failed.' }
    }

    if (-not $SkipMobileBuild) {
        Write-Host "[3/4] Building apps/mobile (dist for Vercel & Cloudflare Workers)..."
        npm --prefix apps/mobile run build
        if ($LASTEXITCODE -ne 0) { throw 'apps/mobile build failed.' }
    }

    if ($DeployCloudflare) {
        Write-Host "[4/4] Deploying to Cloudflare Workers (https://onswim-edu.kim130727.workers.dev/)..."
        npx wrangler deploy
        if ($LASTEXITCODE -ne 0) { throw 'Cloudflare Workers deploy failed.' }
        Write-Host "[4/4] Registering review build ($ReviewBuild) in review DB..."
        & $python -X utf8 manage.py register_review_build $ReviewBuild
        if ($LASTEXITCODE -ne 0) { throw 'register_review_build failed.' }
    }

    if ($DeployVercel) {
        Write-Host "[4/4] Deploying to Vercel (https://onswim-edu.vercel.app/)..."
        Push-Location apps/mobile
        try {
            npx vercel --prod
            if ($LASTEXITCODE -ne 0) { throw 'Vercel deploy failed.' }
        } finally {
            Pop-Location
        }
    }

    Write-Host "Done! master.sqlite synced and exported (build: $ReviewBuild)."
} finally {
    Pop-Location
}
