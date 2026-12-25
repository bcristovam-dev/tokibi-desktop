# Mostra quanta memória o Tokibi usa, separada por parte. Só lê os processos; não altera nada.
# Uso, na pasta do projeto: powershell -ExecutionPolicy Bypass -File tools\medir-memoria.ps1
# O valor é a memória privada em uso, o mesmo número da coluna "Memória" do Gerenciador de Tarefas.

$privada = @{}
Get-CimInstance Win32_PerfRawData_PerfProc_Process |
    ForEach-Object { $privada[[int]$_.IDProcess] = [double]$_.WorkingSetPrivate }

# Diz a qual parte do Tokibi um processo pertence, ou nada se não for dele.
function Get-Parte($processo) {
    $linha = [string]$processo.CommandLine
    switch ($processo.Name) {
        'tokibi-desktop.exe' { return 'Aplicativo (Rust)' }
        'Tokibi Desktop.exe' { return 'Aplicativo (Rust)' }
        'TokibiWallpaperHost.exe' { return 'Papel de parede: programa' }
        'msedgewebview2.exe' {
            if ($linha -match 'webview-exe-name=TokibiWallpaperHost') { $dono = 'Papel de parede' }
            elseif ($linha -match 'webview-exe-name=tokibi' -or $linha -match 'com\.tokibi\.desktop') { $dono = 'Janelas' }
            else { return }
            if ($linha -notmatch '--type=([\w-]+)') { return "${dono}: gerenciador" }
            switch ($Matches[1]) {
                'renderer' { return "${dono}: páginas" }
                'gpu-process' { return "${dono}: vídeo" }
                default { return "${dono}: serviços" }
            }
        }
    }
}

$partes = Get-CimInstance Win32_Process -Property ProcessId, Name, CommandLine | ForEach-Object {
    $parte = Get-Parte $_
    if ($parte) { [pscustomobject]@{ Parte = $parte; MB = $privada[[int]$_.ProcessId] / 1MB } }
}
if (-not $partes) { Write-Output 'O Tokibi não está aberto.'; return }

$partes | Group-Object Parte | ForEach-Object {
    [pscustomobject]@{
        Parte     = $_.Name
        Processos = $_.Count
        MB        = [math]::Round(($_.Group | Measure-Object MB -Sum).Sum, 1)
        Detalhe   = ($_.Group | Sort-Object MB -Descending | ForEach-Object { [math]::Round($_.MB) }) -join ' + '
    }
} | Sort-Object MB -Descending | Format-Table -AutoSize
'Total: {0} MB' -f [math]::Round(($partes | Measure-Object MB -Sum).Sum)
