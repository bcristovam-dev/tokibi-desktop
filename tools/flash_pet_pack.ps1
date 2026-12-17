<#
Grava o pacote da Succubus (pet_pack/succubus.tkpet) e, se existir, o dos efeitos do Bloodmoon (pet_pack/bloodmoon.tkfx)
na partição "pet" da placa ES3C35P.
Uso: powershell -File tools\flash_pet_pack.ps1 -Port COM3
Rode no ESP-IDF Command Prompt (precisa do esptool do ESP-IDF). Feche o monitor serial antes.
O deslocamento 0x310000 é o da partição "pet" em firmware/tokibi-gadgets-es3c35p/partitions.csv; os efeitos vão 0x500000 depois
(0x810000), onde o firmware os lê (kFxOffset em pet_screen.cpp). Gere com tools\export_succubus_board.py e tools\export_bloodmoon_board.py.
#>
param(
    [Parameter(Mandatory = $true)][string]$Port,
    [string]$Pack = "",
    [string]$Fx = ""
)
if (-not $Pack) {
    $here = Split-Path -Parent $MyInvocation.MyCommand.Path
    $Pack = Join-Path $here "..\firmware\tokibi-gadgets-es3c35p\pet_pack\succubus.tkpet"
}
if (-not (Test-Path $Pack)) { Write-Error "Pacote não encontrado: $Pack. Rode tools\export_succubus_board.py antes."; exit 1 }
if (-not $Fx) {
    $here = Split-Path -Parent $MyInvocation.MyCommand.Path
    $Fx = Join-Path $here "..\firmware\tokibi-gadgets-es3c35p\pet_pack\bloodmoon.tkfx"
}
if (Test-Path $Fx) {
    python -m esptool --chip esp32s3 -p $Port -b 921600 write_flash 0x310000 $Pack 0x810000 $Fx
} else {
    Write-Warning "Sem ${Fx}: a Succubus patrulha sem os efeitos do Bloodmoon. Rode tools\export_bloodmoon_board.py."
    python -m esptool --chip esp32s3 -p $Port -b 921600 write_flash 0x310000 $Pack
}
