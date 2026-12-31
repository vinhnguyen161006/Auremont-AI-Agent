<#
Starts the local environment: MySQL, Qdrant, Redis and MinIO in Docker, then the backend
and the frontend in their own windows. Run it through start-dev.bat.
#>

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
Set-Location $root

function Test-Docker {
    try { docker ps *> $null } catch { return $false }
    return $LASTEXITCODE -eq 0
}

Write-Host "== 1. Docker ==" -ForegroundColor Cyan
if (-not (Test-Docker)) {
    Write-Host "Starting Docker Desktop..." -ForegroundColor Yellow
    $dockerExe = "C:\Program Files\Docker\Docker\Docker Desktop.exe"
    if (Test-Path $dockerExe) { Start-Process $dockerExe }
    for ($i = 0; $i -lt 40 -and -not (Test-Docker); $i++) { Start-Sleep -Seconds 3 }
    if (-not (Test-Docker)) {
        Write-Host "Docker is not ready after 2 minutes. Open Docker Desktop, then run this script again." -ForegroundColor Red
        exit 1
    }
}

Write-Host "== 2. MySQL, Qdrant, Redis, MinIO ==" -ForegroundColor Cyan
docker compose up -d --wait mysql qdrant redis minio
if ($LASTEXITCODE -ne 0) {
    Write-Host "A data service did not become healthy. Check: docker compose logs" -ForegroundColor Red
    exit 1
}

if (Test-Path "$root\project-images-source") {
    Write-Host "== 3. Project images ==" -ForegroundColor Cyan
    & "$root\.venv\Scripts\python.exe" "$root\scripts\upload_project_images.py"
}

Write-Host "== 4. Backend and frontend ==" -ForegroundColor Cyan
$env:DATABASE_URL = "mysql+pymysql://salesmate:salesmate@localhost:3307/salesmate_db"
& "$root\.venv\Scripts\python.exe" -m alembic upgrade head
if ($LASTEXITCODE -ne 0) { exit 1 }
Start-Process powershell -WorkingDirectory $root -ArgumentList "-NoExit", "-Command", ".\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 0.0.0.0 --port 8000"
Start-Process powershell -WorkingDirectory "$root\frontend" -ArgumentList "-NoExit", "-Command", "npm run dev -- --host"

Start-Sleep -Seconds 6
Start-Process "http://localhost:5173"
Write-Host "Ready. Close the two new windows to stop the backend and the frontend." -ForegroundColor Green
