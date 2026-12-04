param(
    [switch]$Force
)

$ErrorActionPreference = "Stop"
$tapDir = $PSScriptRoot
$srcFile = Join-Path $tapDir "taskbar_tap.cpp"
$defFile = Join-Path $tapDir "TokibiTaskbarTap.def"
$binDir = Join-Path $tapDir "bin"
$objDir = Join-Path $tapDir "obj"
$dllOut = Join-Path $binDir "Tokibi.TaskbarTap.V3.dll"

if (-not $Force -and (Test-Path $dllOut)) {
    $dllTime = (Get-Item $dllOut).LastWriteTimeUtc
    $srcTime = (Get-Item $srcFile).LastWriteTimeUtc
    $defTime = (Get-Item $defFile).LastWriteTimeUtc
    if ($dllTime -ge $srcTime -and $dllTime -ge $defTime) {
        Write-Host "Tokibi.TaskbarTap.V3.dll já está atualizado."
        exit 0
    }
}

New-Item -ItemType Directory -Force -Path $binDir | Out-Null
New-Item -ItemType Directory -Force -Path $objDir | Out-Null

$vswhere = Join-Path ${env:ProgramFiles(x86)} "Microsoft Visual Studio\Installer\vswhere.exe"
if (-not (Test-Path $vswhere)) {
    throw "vswhere.exe não encontrado para localizar o compilador MSVC."
}

$vsPath = (& $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath | Select-Object -First 1)
if (-not $vsPath) {
    $vsPath = (& $vswhere -latest -products * -property installationPath | Select-Object -First 1)
}
if ($vsPath) { $vsPath = $vsPath.Trim() }
if (-not $vsPath) {
    throw "Instalação do Visual Studio C++ x64 não encontrada."
}

$vcvars = Join-Path $vsPath "VC\Auxiliary\Build\vcvars64.bat"
if (-not (Test-Path $vcvars)) {
    throw "vcvars64.bat não encontrado em $vcvars."
}

$objOut = Join-Path $objDir "taskbar_tap.obj"
$impLib = Join-Path $objDir "Tokibi.TaskbarTap.V3.lib"
$expOut = Join-Path $objDir "Tokibi.TaskbarTap.V3.exp"

$cmdLine = "`"$vcvars`" >nul && cl.exe /nologo /std:c++20 /EHsc /O2 /MD /DUNICODE /D_UNICODE /DNOMINMAX /DWINVER=0x0A00 /D_WIN32_WINNT=0x0A00 /LD `"$srcFile`" /Fo:`"$objOut`" /Fe:`"$dllOut`" /link /DEF:`"$defFile`" /IMPLIB:`"$impLib`" advapi32.lib ole32.lib oleaut32.lib runtimeobject.lib user32.lib windowsapp.lib"

cmd.exe /d /c $cmdLine
if ($LASTEXITCODE -ne 0) {
    throw "Falha ao compilar Tokibi.TaskbarTap.V3.dll (código $LASTEXITCODE)."
}

if (Test-Path $expOut) { Remove-Item $expOut -Force -ErrorAction SilentlyContinue }
Write-Host "Compilado com sucesso: $dllOut"
