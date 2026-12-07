param(
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'

$projectDir = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../platform/windows/TokibiWallpaperHost')).Path
$tapDir = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../platform/windows/TokibiTaskbarTap')).Path
$publishDir = Join-Path $projectDir 'publish'
$output = Join-Path $publishDir 'win-x64'
$wallpaperExe = Join-Path $output 'TokibiWallpaperHost.exe'
$tapDll = Join-Path $tapDir 'bin\Tokibi.TaskbarTap.V8.dll'
$stampFile = Join-Path $publishDir '.wallpaper-host-built.stamp'

# Pula o dotnet publish quando os binários já existem e nenhuma fonte do host ou da barra mudou.
function Test-WallpaperPublishUpToDate {
    if ($Force) { return $false }
    if (-not (Test-Path -LiteralPath $wallpaperExe) -or -not (Test-Path -LiteralPath $tapDll) -or -not (Test-Path -LiteralPath $stampFile)) {
        return $false
    }
    $stampTime = (Get-Item -LiteralPath $stampFile).LastWriteTimeUtc
    if ((Get-Item -LiteralPath $PSCommandPath).LastWriteTimeUtc -gt $stampTime) {
        return $false
    }
    foreach ($root in @($projectDir, $tapDir)) {
        $changed = Get-ChildItem -LiteralPath $root -Recurse -File | Where-Object {
            $_.FullName -notmatch '\\(bin|obj|publish)\\' -and $_.LastWriteTimeUtc -gt $stampTime
        } | Select-Object -First 1
        if ($changed) { return $false }
    }
    return $true
}

if (Test-WallpaperPublishUpToDate) {
    Write-Host "TokibiWallpaperHost e TokibiTaskbarTap já estão atualizados (use -Force para rebuild)."
    exit 0
}

if (Test-Path -LiteralPath $stampFile) {
    Remove-Item -LiteralPath $stampFile -Force
}

# Clear old resources so removed scenes are not carried into subsequent installers.
if (Test-Path -LiteralPath $output) {
    foreach ($directory in @($publishDir, $output)) {
        $item = Get-Item -LiteralPath $directory -Force
        if ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) {
            throw "Wallpaper publish directory must not be a link: $directory"
        }
    }
    $resolvedOutput = (Resolve-Path -LiteralPath $output).Path
    if ($resolvedOutput -ne $output) {
        throw "Unexpected wallpaper publish path: $resolvedOutput"
    }
    Remove-Item -LiteralPath $resolvedOutput -Recurse -Force
}

$project = Join-Path $projectDir 'TokibiWallpaperHost.csproj'
dotnet publish $project --configuration Release --runtime win-x64 --self-contained true --output $output
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}

$tapScript = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../platform/windows/TokibiTaskbarTap/build-taskbar-tap.ps1')).Path
& powershell -NoProfile -ExecutionPolicy Bypass -File $tapScript
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}

Set-Content -LiteralPath $stampFile -Value (Get-Date -Format 'o') -Encoding utf8
