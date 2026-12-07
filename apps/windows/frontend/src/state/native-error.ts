/** Extrai somente códigos técnicos estáveis de rejeições IPC sem expor texto livre ou caminhos.
 * @param error Rejeição local do comando; pode ser texto, `Error` ou objeto com `code`/`message`.
 * @returns Código reconhecido com prefixo conhecido, ou texto vazio quando não há código seguro.
 */
export function stableNativeErrorCode(error: unknown): string {
  const candidates: string[] = [];
  if (typeof error === "string") {
    candidates.push(error);
  } else if (error instanceof Error) {
    candidates.push(error.message);
  } else if (typeof error === "object" && error !== null) {
    const record = error as Record<string, unknown>;
    for (const key of ["code", "message"]) {
      if (typeof record[key] === "string") candidates.push(record[key]);
    }
  }

  // Procura primeiro o diagnóstico fechado de 28 campos; termina no primeiro código estável reconhecido.
  for (const candidate of candidates) {
    const accessDiagnostic = /(?:^|[^a-zA-Z0-9_:-])(taskbar_event_pipe_access_diagnostic:\d+(?::\d+){27})(?=$|[^0-9:])/.exec(candidate.trim());
    if (accessDiagnostic) return accessDiagnostic[1];
    const match = /(?:^|[^a-zA-Z0-9_:-])((?:main_window|dock_[a-z0-9_:-]+|window|taskbar|helper|restore|event|music_webview|gadgets|adb|android|esp32|webhook|vault|win32|weather|bridge|media|volume|unknown|no|invalid)_[a-z0-9_:-]{1,95})(?=$|[^a-zA-Z0-9_:-])/.exec(candidate.trim());
    if (match) return match[1];
  }
  return "";
}
