; Evita falha de sobrescrita quando o explorer.exe ainda mantem a DLL do TAP XAML carregada em memoria.
!macro NSIS_HOOK_PREINSTALL
  Delete "$INSTDIR\TokibiTaskbarTap\*.old"
  IfFileExists "$INSTDIR\TokibiTaskbarTap\Tokibi.TaskbarTap.V8.dll" 0 tokibi_preinstall_tap_done_${__LINE__}
    System::Call "kernel32::GetTickCount()i.r0"
    Rename "$INSTDIR\TokibiTaskbarTap\Tokibi.TaskbarTap.V8.dll" "$INSTDIR\TokibiTaskbarTap\Tokibi.TaskbarTap.V8.dll.$0.old"
    Delete /REBOOTOK "$INSTDIR\TokibiTaskbarTap\Tokibi.TaskbarTap.V8.dll.$0.old"
  tokibi_preinstall_tap_done_${__LINE__}:
!macroend
