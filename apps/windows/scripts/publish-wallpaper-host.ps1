$ErrorActionPreference = 'Stop'
$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'

$projectDir = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../platform/windows/TokibiWallpaperHost')).Path
$publishDir = Join-Path $projectDir 'publish'
$output = Join-Path $publishDir 'win-x64'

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
