# Organiza os assets baixados do itch.io (move e renomeia; nao apaga arquivos).
# Uso, na raiz do repositorio:
#   powershell -ExecutionPolicy Bypass -File tools\organizar_assets.ps1 -WhatIf   (so simula)
#   powershell -ExecutionPolicy Bypass -File tools\organizar_assets.ps1
[CmdletBinding(SupportsShouldProcess = $true)]
param()
$ErrorActionPreference = 'Stop'

$assets = Join-Path (Split-Path -Parent $PSScriptRoot) 'assets'
$pet    = Join-Path $assets 'pets\creature-pet-collection'
$evo    = Join-Path $assets 'pets\evolving-creatures'
$fruit  = Join-Path $assets 'food\fantasy-fruits'

# Move um item; ignora se a origem nao existe e nunca sobrescreve o destino.
function Mover($de, $para) {
    if (-not (Test-Path -LiteralPath $de)) { return }
    if (Test-Path -LiteralPath $para) { Write-Warning "Ja existe, mantido: $para"; return }
    $pai = Split-Path -Parent $para
    if (-not (Test-Path -LiteralPath $pai)) { New-Item -ItemType Directory -Path $pai | Out-Null }
    Move-Item -LiteralPath $de -Destination $para
}

# Creature & Pet Collection (amostra gratis)
$demo = Join-Path $pet 'Creature-Pet-Collection-Free-Demo-40-Sprites\Creature_Pet_Collection_v1.3_Demo'
foreach ($t in '16px', '32px', '48px') {
    $destino = Join-Path $pet "sprites-$t\demo"
    Mover (Join-Path $demo "Sizes\$t") $destino
}
Mover (Join-Path $demo 'LICENSE.txt') (Join-Path $pet 'licenca\LICENSE.txt')
Mover (Join-Path $demo 'README.txt')  (Join-Path $pet 'licenca\README-demo.txt')

# Evolving Creatures (amostra gratis): nomes internos preservados, o .json depende deles
$free = Join-Path $pet 'EvolvingCreatures_FREE_15Characters_v6\EvolvingCreatures_FREE'
foreach ($tipo in 'Fire', 'Frost', 'Grass', 'Shadow', 'Water') {
    Mover (Join-Path $free $tipo) (Join-Path $evo "sprites\$tipo")
}
Mover (Join-Path $free 'palette')     (Join-Path $evo 'palette')
Mover (Join-Path $free 'LICENSE.txt') (Join-Path $evo 'licenca\LICENSE.txt')
Mover (Join-Path $free 'README.txt')  (Join-Path $evo 'licenca\README-pacote.txt')

# Frutas: tile000..tile035 seguem a mesma ordem alfabetica dos nomes em 16x16
$nomes = ('acai,apple,apricot,avocado,bananas,blackberry,blueberry,cactus pear,cantaloupe,cherry,cinderberry,coconut,' +
          'cranberry,destinyfruit,dragonfruit,fig,grapes,green_apple,honeydew,lemon,lime,lychee,mango,metalberry,orange,' +
          'oreberry,passionfruit,peach,pear,pineapple,pomegranate,raspberry,soulfruit,strawberry,tomato,watermelon') -split ','
$origem = Join-Path $assets 'food\Fruits\Fruits'
for ($i = 0; $i -lt $nomes.Count; $i++) {
    $final = $nomes[$i].Replace(' ', '_') + '.png'
    Mover (Join-Path $origem ('16x16\' + $nomes[$i] + '.png')) (Join-Path $fruit "16px\$final")
    foreach ($t in '32', '48') {
        Mover (Join-Path $origem ('{0}x{0}\tile{1:D3}.png' -f $t, $i)) (Join-Path $fruit "${t}px\$final")
    }
}
foreach ($t in '16', '32', '48') {
    Mover (Join-Path $origem "spritesheet-$t.png") (Join-Path $fruit "spritesheet-${t}px.png")
}

# Remove somente pastas que ficaram vazias
if (-not $WhatIfPreference) {
    foreach ($raiz in (Join-Path $pet 'Creature-Pet-Collection-Free-Demo-40-Sprites'),
                      (Join-Path $pet 'EvolvingCreatures_FREE_15Characters_v6'),
                      (Join-Path $assets 'food\Fruits')) {
        if (-not (Test-Path -LiteralPath $raiz)) { continue }
        $pastas = @(Get-ChildItem -LiteralPath $raiz -Directory -Recurse | Sort-Object { $_.FullName.Length } -Descending) + (Get-Item -LiteralPath $raiz)
        foreach ($p in $pastas) {
            if (-not (Get-ChildItem -LiteralPath $p.FullName -Force)) { Remove-Item -LiteralPath $p.FullName }
        }
    }
}
Write-Host 'Pronto.'
