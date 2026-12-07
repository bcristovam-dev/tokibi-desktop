param(
    [switch]$Force
)

$ErrorActionPreference = 'Stop'

$agentDir = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../platform/windows/TokibiAgentHost')).Path
$publishDir = Join-Path $agentDir 'publish'
$output = Join-Path $publishDir 'win-x64'
$publishedExe = Join-Path $output 'TokibiAgentHost.exe'
$internalDir = Join-Path $output '_internal'
$stampFile = Join-Path $publishDir '.agent-host-built.stamp'
$scriptPath = Join-Path $agentDir 'agent_host.py'
$venvPython = Join-Path $agentDir '.venv\Scripts\python.exe'

# Pula o empacotamento PyInstaller quando o bundle já está íntegro e nenhuma fonte Python mudou.
function Test-AgentPublishUpToDate {
    if ($Force) { return $false }
    if (-not (Test-Path -LiteralPath $publishedExe) -or -not (Test-Path -LiteralPath $internalDir) -or -not (Test-Path -LiteralPath $stampFile)) {
        return $false
    }
    $stampTime = (Get-Item -LiteralPath $stampFile).LastWriteTimeUtc
    $watchFiles = @(
        $scriptPath,
        (Join-Path $agentDir 'pyproject.toml'),
        (Join-Path $agentDir 'uv.lock'),
        $PSCommandPath
    )
    foreach ($file in $watchFiles) {
        if ((Test-Path -LiteralPath $file) -and (Get-Item -LiteralPath $file).LastWriteTimeUtc -gt $stampTime) {
            return $false
        }
    }
    return $true
}

if (Test-AgentPublishUpToDate) {
    Write-Host "TokibiAgentHost já está atualizado em $output (use -Force para rebuild)."
    exit 0
}

# Localiza o executável uv no PATH ou na pasta padrão do usuário.
function Resolve-UvBinary {
    $cmd = Get-Command uv -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Source
    if ($cmd) { return $cmd }
    $userUv = Join-Path $env:USERPROFILE '.local\bin\uv.exe'
    if (Test-Path -LiteralPath $userUv) { return $userUv }
    $wingetUv = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links\uv.exe'
    if (Test-Path -LiteralPath $wingetUv) { return $wingetUv }
    return $null
}

$uvBin = Resolve-UvBinary

if (-not (Test-Path -LiteralPath $venvPython)) {
    if (-not $uvBin) {
        throw "uv não encontrado e .venv ausente em $agentDir."
    }
    Push-Location $agentDir
    try {
        & $uvBin sync
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    } finally {
        Pop-Location
    }
}

# Garante PyInstaller no ambiente virtual de build sem modificar o pyproject de runtime.
& $venvPython -c "import importlib.util, sys; sys.exit(0 if importlib.util.find_spec('PyInstaller') else 1)"
if ($LASTEXITCODE -ne 0) {
    if (-not $uvBin) {
        throw "PyInstaller ausente no .venv e uv não encontrado para instalá-lo."
    }
    & $uvBin pip install --python $venvPython pyinstaller
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

if (Test-Path -LiteralPath $stampFile) {
    Remove-Item -LiteralPath $stampFile -Force
}

if (Test-Path -LiteralPath $output) {
    Remove-Item -LiteralPath $output -Recurse -Force
}

$tmpDist = Join-Path $publishDir 'tmp-dist'
$tmpBuild = Join-Path $publishDir 'tmp-build'
$tmpSpec = Join-Path $publishDir 'tmp-spec'
foreach ($dir in @($tmpDist, $tmpBuild, $tmpSpec)) {
    if (Test-Path -LiteralPath $dir) {
        Remove-Item -LiteralPath $dir -Recurse -Force
    }
}

New-Item -ItemType Directory -Force -Path $output | Out-Null

# Pré-gera os wrappers COM da UIAutomation no .venv para empacotá-los prontos no modo somente leitura de Program Files.
& $venvPython -c "import comtypes.client; comtypes.client.GetModule('UIAutomationCore.dll')" | Out-Null
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$excludeModules = @(
    'IPython', 'ipykernel', 'jupyter_client', 'jupyter_core', 'debugpy', 'jedi', 'parso',
    'pytest', 'ruff', 'twine', 'docutils',
    'datasets', 'pyarrow', 'pandas', 'huggingface_hub',
    'discord', 'telegram', 'slack_bolt', 'slack_sdk', 'neonize', 'pysignalclirestapi',
    'elevenlabs', 'deepgram',
    'boto3', 'botocore', 's3transfer',
    'tkinter', '_tkinter', 'matplotlib'
)

$pyInstallerArgs = @(
    '-m', 'PyInstaller',
    '--noconfirm',
    '--clean',
    '--noupx',
    '--onedir',
    '--console',
    '--name', 'TokibiAgentHost',
    '--distpath', $tmpDist,
    '--workpath', $tmpBuild,
    '--specpath', $tmpSpec,
    '--collect-data', 'windows_use',
    '--collect-all', 'litellm',
    '--collect-submodules', 'windows_use.agent',
    '--collect-submodules', 'windows_use.providers',
    '--collect-submodules', 'windows_use.messages',
    '--collect-submodules', 'windows_use.uia',
    '--collect-submodules', 'windows_use.vdm',
    '--collect-submodules', 'windows_use.tools',
    '--collect-submodules', 'windows_use.telemetry',
    '--collect-submodules', 'comtypes.gen',
    '--collect-all', 'tiktoken_ext',
    '--collect-all', 'Levenshtein',
    '--hidden-import', 'windows_use',
    '--hidden-import', 'pydantic',
    '--hidden-import', 'comtypes'
)
foreach ($mod in $excludeModules) {
    $pyInstallerArgs += @('--exclude-module', $mod)
}
$pyInstallerArgs += $scriptPath

& $venvPython @pyInstallerArgs

if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$builtDir = Join-Path $tmpDist 'TokibiAgentHost'
Get-ChildItem -LiteralPath $builtDir -Force | Move-Item -Destination $output -Force

foreach ($dir in @($tmpDist, $tmpBuild, $tmpSpec)) {
    if (Test-Path -LiteralPath $dir) {
        Remove-Item -LiteralPath $dir -Recurse -Force
    }
}

Set-Content -LiteralPath $stampFile -Value (Get-Date -Format 'o') -Encoding utf8
Write-Host "TokibiAgentHost publicado em $output"
