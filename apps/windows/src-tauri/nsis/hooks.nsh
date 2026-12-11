; Evita falha de sobrescrita quando o explorer.exe ainda mantem a DLL do TAP XAML carregada em memoria.
; Sem rotulos (o ${__LINE__} dentro do macro gerava nomes diferentes no salto e no rotulo): usa LogicLib.
!macro NSIS_HOOK_PREINSTALL
  Delete "$INSTDIR\TokibiTaskbarTap\*.old"
  ${If} ${FileExists} "$INSTDIR\TokibiTaskbarTap\Tokibi.TaskbarTap.V8.dll"
    System::Call "kernel32::GetTickCount()i.r0"
    Rename "$INSTDIR\TokibiTaskbarTap\Tokibi.TaskbarTap.V8.dll" "$INSTDIR\TokibiTaskbarTap\Tokibi.TaskbarTap.V8.dll.$0.old"
    Delete /REBOOTOK "$INSTDIR\TokibiTaskbarTap\Tokibi.TaskbarTap.V8.dll.$0.old"
  ${EndIf}
!macroend
