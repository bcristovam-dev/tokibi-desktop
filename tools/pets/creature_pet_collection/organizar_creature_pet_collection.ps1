<#
  Organiza o pack "Creature & Pet Collection v1.3" extraído em várias pastas (uma por parte do zip).

  Origem: assets\pets\creature-pet-collection\Creature-Pet-Collection-v1.3-<N>px-Part<k>\Creature_Pet_Collection_v1.3\Sizes\<N>px\...
  Resultado (com -Executar):
    assets\pets\creature-pet-collection\16px\{Static,Sheets,Atlases,Animations}   (todas as partes de 16px mescladas)
    H:\.Projetos\_arquivo\creature-pet-collection\{32px,48px,16px-sobras}          (fora do projeto, nada é apagado)

  Modo padrão = SIMULAÇÃO: só lista o que seria feito e confere contagens; nada é alterado.
  Para valer: .\organizar_creature_pet_collection.ps1 -Executar

  Como não sobrescreve: arquivos que já existem no destino ficam na parte de origem e vão para "16px-sobras".
  Idempotente: rodar de novo depois de concluído não faz nada.
#>
[CmdletBinding()]
param(
    # Pasta onde o zip foi extraído. Pode ser a mesma do destino: as partes ficam ao lado de "16px".
    [string]$Raiz = 'H:\.Projetos\tokibi-desktop\assets\pets\creature-pet-collection',
    # Pasta final organizada, dentro do projeto.
    [string]$Destino = 'H:\.Projetos\tokibi-desktop\assets\pets\creature-pet-collection',
    # Pasta de arquivo FORA do projeto; precisa estar no mesmo disco (H:) para mover sem copiar.
    [string]$Arquivo = 'H:\.Projetos\_arquivo\creature-pet-collection',
    # Sem este parâmetro o script apenas simula.
    [switch]$Executar
)

$ErrorActionPreference = 'Stop'
$modo = if ($Executar) { 'EXECUÇÃO' } else { 'SIMULAÇÃO (nada será alterado)' }

# Contagens esperadas pelo README do pack (v1.3): validam se nenhuma parte ficou de fora.
$esperadoEstatico = [ordered]@{
    creature_eggs = 216; creatures_young = 432; creatures_adult = 216; habitats = 72; accessories = 192
    food = 46; toys = 120; care_ui = 78; emotes = 28; battle_ui = 46; shiny_creatures = 216; shiny_ui = 6
    elemental_forms = 492; portraits = 432; silhouettes = 81; pet_home_tiles = 29; pet_home_props = 28
    pet_shop_props = 15; vet_clinic_props = 10; pet_garden_props = 18; pet_park_props = 9
}
$esperadoClipes = [ordered]@{
    baby_behaviors = 1288; adult_behaviors = 1288; teen_behaviors = 1288; hatching = 216; emote_anims = 28
    toy_anims = 18; pet_fx = 11; battle_anims = 648; battle_fx = 37; shiny_behaviors = 1020; shiny_battle = 162
    evolution_anims = 540; shiny_fx = 3; elemental_anims = 648; mood_behaviors = 2160; care_ui_anims = 17
    food_anims = 37; pet_world_anims = 10
}

<#
  Escreve uma linha de progresso com horário, para o relatório final.
  @param Texto Mensagem a mostrar e guardar; não pode ser nulo.
  Efeito colateral: acrescenta a linha à lista $script:relatorio.
#>
function Escrever([string]$Texto) {
    $linha = '{0:HH:mm:ss}  {1}' -f (Get-Date), $Texto
    Write-Host $linha
    $script:relatorio.Add($linha) | Out-Null
}

<#
  Conta arquivos de uma pasta, sem montar a lista inteira na memória.
  @param Pasta Caminho a varrer; se não existir, devolve 0.
  @return Quantidade de arquivos em todos os níveis.
#>
function ContarArquivos([string]$Pasta) {
    if (-not (Test-Path -LiteralPath $Pasta)) { return 0 }
    $n = 0
    # Percorre todos os arquivos da árvore uma única vez; termina quando a enumeração acaba.
    foreach ($f in [System.IO.Directory]::EnumerateFiles($Pasta, '*', [System.IO.SearchOption]::AllDirectories)) { $n++ }
    return $n
}

<#
  Move uma pasta inteira para o arquivo (mesmo disco = renomeação instantânea).
  @param De Pasta de origem existente.
  @param Para Pasta de destino que ainda não existe; o pai é criado se faltar.
  Efeito colateral: só age com -Executar.
#>
function MoverPasta([string]$De, [string]$Para) {
    Escrever ("  mover  {0}  ->  {1}" -f $De, $Para)
    if (-not $Executar) { return }
    $pai = Split-Path -Parent $Para
    if (-not (Test-Path -LiteralPath $pai)) { New-Item -ItemType Directory -Path $pai | Out-Null }
    Move-Item -LiteralPath $De -Destination $Para
}

$script:relatorio = New-Object System.Collections.ArrayList
Escrever "Modo: $modo"
Escrever "Raiz: $Raiz"

if (-not (Test-Path -LiteralPath $Raiz)) {
    Escrever 'A pasta de origem não existe: nada a fazer (já organizada?).'
    return
}
if ((Split-Path -Qualifier $Raiz) -ne (Split-Path -Qualifier $Arquivo)) {
    throw 'A pasta de arquivo precisa estar no mesmo disco da origem, senão o movimento vira uma cópia lenta.'
}

# 1) Agrupa as partes por tamanho (16px, 32px, 48px), em ordem numérica de parte.
$padraoParte = '^Creature-Pet-Collection-v1\.3-(\d+)px-Part(\d+)$'
$partes = @()
# Percorre as pastas da raiz; guarda só as que seguem o nome de parte do zip, com tamanho e número da parte.
foreach ($d in (Get-ChildItem -LiteralPath $Raiz -Directory)) {
    $m = [regex]::Match($d.Name, $padraoParte)
    if ($m.Success) { $partes += [pscustomobject]@{ Dir = $d; Tam = [int]$m.Groups[1].Value; N = [int]$m.Groups[2].Value } }
}
$partes = $partes | Sort-Object Tam, N
$outros = Get-ChildItem -LiteralPath $Raiz | Where-Object { $_.Name -notmatch '^Creature-Pet-Collection-v1\.3-\d+px-Part\d+$' }
if ($outros) { Escrever ('Aviso: itens fora do padrão na raiz (serão mantidos): ' + ($outros.Name -join ', ')) }
Escrever ("Partes encontradas: " + (($partes | Group-Object Tam | ForEach-Object { "{0}px x{1}" -f $_.Name, $_.Count }) -join ', '))

# 2) 16px: mescla todas as partes em Destino\16px sem sobrescrever (/XC /XN /XO) e mantendo o que sobrar na origem.
$destino16 = Join-Path $Destino '16px'
$total16 = 0
# Percorre cada parte de 16px, da 1 à última; mescla o conteúdo e termina quando acabam as partes.
foreach ($p in ($partes | Where-Object { $_.Tam -eq 16 })) {
    $src = Join-Path $p.Dir.FullName 'Creature_Pet_Collection_v1.3\Sizes\16px'
    $qtd = ContarArquivos $src
    $total16 += $qtd
    Escrever ("16px parte {0}: {1} arquivos em {2}" -f $p.N, $qtd, $src)
    if ($qtd -eq 0) { continue }
    $opcoes = @($src, $destino16, '/E', '/MOVE', '/XC', '/XN', '/XO', '/R:1', '/W:1', '/NFL', '/NDL', '/NP', '/NJH', '/NJS', '/MT:16')
    if (-not $Executar) { $opcoes += '/L' }
    & robocopy @opcoes | Out-Null
    # robocopy usa códigos 0 a 7 para sucesso (com ou sem cópias); 8 ou mais indica falha.
    if ($LASTEXITCODE -ge 8) { throw "robocopy falhou na parte $($p.N) (código $LASTEXITCODE)." }
}
Escrever "Total de 16px a mover: $total16 arquivos"

# 3) 32px e 48px: são ampliações exatas do 16px (README do pack); vão inteiros para o arquivo, fora do projeto.
# Percorre as partes restantes (não 16px) e as move uma a uma; termina ao acabar a lista.
foreach ($p in ($partes | Where-Object { $_.Tam -ne 16 })) {
    MoverPasta $p.Dir.FullName (Join-Path $Arquivo ("{0}px\{1}" -f $p.Tam, $p.Dir.Name))
}

# 4) Sobras das partes de 16px: README/LICENSE repetidos e arquivos que já existiam no destino.
# Percorre as partes de 16px já esvaziadas e as arquiva; nada é apagado.
foreach ($p in ($partes | Where-Object { $_.Tam -eq 16 })) {
    if ($Executar) {
        $resto = ContarArquivos $p.Dir.FullName
        Escrever ("sobra em {0}: {1} arquivos (documentos repetidos e/ou duplicatas)" -f $p.Dir.Name, $resto)
    }
    MoverPasta $p.Dir.FullName (Join-Path $Arquivo ("16px-sobras\{0}" -f $p.Dir.Name))
}

# 5) Remove a pasta raiz antiga só se estiver vazia.
if ($Executar -and (Test-Path -LiteralPath $Raiz) -and -not (Get-ChildItem -LiteralPath $Raiz -Force)) {
    Remove-Item -LiteralPath $Raiz
    Escrever "Pasta antiga vazia removida: $Raiz"
}

# 6) Conferência com os números do README (só faz sentido depois de executar).
$falhas = 0
if ($Executar) {
    Escrever 'Conferência contra o README do pack:'
    # Percorre cada categoria estática esperada e compara com os PNGs encontrados.
    foreach ($c in $esperadoEstatico.Keys) {
        $achou = (Get-ChildItem -LiteralPath (Join-Path $destino16 "Static\$c") -Filter *.png -File -ErrorAction SilentlyContinue | Measure-Object).Count
        if ($achou -ne $esperadoEstatico[$c]) { $falhas++ }
        Escrever ("  Static\{0}: {1} (esperado {2}) {3}" -f $c, $achou, $esperadoEstatico[$c], $(if ($achou -eq $esperadoEstatico[$c]) { 'ok' } else { 'DIVERGE' }))
    }
    # Percorre cada categoria de animação e compara o número de pastas de clipe.
    foreach ($c in $esperadoClipes.Keys) {
        $achou = (Get-ChildItem -LiteralPath (Join-Path $destino16 "Animations\$c") -Directory -ErrorAction SilentlyContinue | Measure-Object).Count
        if ($achou -ne $esperadoClipes[$c]) { $falhas++ }
        Escrever ("  Animations\{0}: {1} clipes (esperado {2}) {3}" -f $c, $achou, $esperadoClipes[$c], $(if ($achou -eq $esperadoClipes[$c]) { 'ok' } else { 'DIVERGE' }))
    }
    Escrever $(if ($falhas -eq 0) { 'Tudo conferido: nenhuma divergência.' } else { "ATENÇÃO: $falhas categorias divergem; confira as partes em $Arquivo\16px-sobras." })
    if (-not (Test-Path -LiteralPath $Destino)) { New-Item -ItemType Directory -Path $Destino | Out-Null }
    $script:relatorio | Set-Content -LiteralPath (Join-Path $Destino 'RELATORIO-organizacao.txt') -Encoding UTF8
    Escrever "Relatório salvo em $Destino\RELATORIO-organizacao.txt"
} else {
    Escrever 'Simulação concluída. Se estiver tudo certo, rode de novo com -Executar.'
}
