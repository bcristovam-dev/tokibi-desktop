# Tokibi Hub Mobile & APK Android (`com.tokibi.companion`)

Aplicativo companheiro móvel `12×6` pareado ao **Tokibi Desktop** (`Gadgets Hub`), compartilhando a mesma interface OLED Bento (`apps/mobile/`) entre:

1. **Android (`.apk` real instalável — `apps/android/`):** wrapper nativo Kotlin (`MainActivity.kt` sem bloat de dependências externas) executando a interface offline de `assets/mobile/` sob origem sintética segura `https://tokibi.local/` e encapsulando chamadas às rotas fechadas `/api/*` no cliente nativo (`TokibiAndroidBridge.nativeRequestAsync` via `HttpURLConnection`/`HttpsURLConnection`) para o servidor loopback USB (`adb reverse`, `http://127.0.0.1:<porta>`, sem senha) ou Wi-Fi LAN (`https://<ip>:<porta+1>`).
   - Tela cheia imersiva fixa em paisagem (`sensorLandscape`) com `FLAG_KEEP_SCREEN_ON`.
   - Pinning criptográfico **SHA-256 TLS** constante (`MessageDigest.isEqual`) tanto na ponte `nativeRequestAsync` quanto em `onReceivedSslError`, solicitando confirmação explícita do SHA-256 ao usuário na primeira conexão LAN antes de persistir em `SharedPreferences`.
   - **Pareamento direto via QR Code & teclado estável:** suporta deep link `tokibi://pair?host=...&pair=...&fp=...` (emitido na aba `Webhooks` com ticket efêmero de `120 s` e uso único trocado por sessão `tkb_mob_*` via `POST /api/pair`), mantendo os slots DOM `#tm-stage-slot` e `#tm-pair-slot` isolados para que o teclado IME não feche durante edição manual.
   - Ponte nativa controlada `TokibiAndroidBridge`: transporte fechado HTTP/HTTPS sem bloqueios de CORS ou Mixed Content (`nativeRequestAsync`), leitura local real de bateria (`getPhoneBatteryJson`), vibração tátil (`vibrateShort`, `vibrateFor`), ditado pelo serviço de voz do aparelho (`startDictation`, com a permissão de microfone pedida no primeiro uso), bloqueio de suspensão (`setKeepScreenOn`) e persistência privada em `SharedPreferences` (`MODE_PRIVATE`).
   - Instalação em um clique pelo card **Ponte USB ADB** no Desktop (`install_gadgets_android_apk` → `adb -s <serial> install -r tokibi-companion.apk` + `adb reverse`). Requer **Android SDK Platform Tools (`adb.exe`)** instalado no Windows (https://developer.android.com/tools/releases/platform-tools?hl=pt-br).
2. **iPhone (iOS), iPad e qualquer outro aparelho (PWA via `GET /`):** o mesmo bundle gerado por [`apps/mobile/build-mobile.mjs`](../mobile/build-mobile.mjs) é embutido em compile-time no servidor [`webhook_server.rs`](../windows/src-tauri/src/platform/windows/webhook_server.rs) (`GET /`, `/manifest.webmanifest`, `/sw.js`, `/mobile.css`, `/mobile.js`, `/tokibi-icon-*.png`, `/sprites/*.png`), permitindo login direto via `QR iPhone / Web (PWA)` (`https://<ip>:<porta+1>/?pair=...`) ou instalação manual na **Tela de Início** pelo Safari/navegador.

## Build reproduzível do bundle e do `.apk`

```powershell
# 1. Recompila apps/mobile -> apps/windows/src-tauri/generated-mobile + apps/android/app/src/main/assets/mobile
node apps\mobile\build-mobile.mjs

# 2. Compila APK assinado (com JDK 17 e Android SDK 34 instalados localmente)
gradle --project-dir apps\android --no-daemon assembleDebug
```

O artefato gerado (`apps/android/app/build/outputs/apk/debug/app-debug.apk`) pode ser copiado para `apps/windows/src-tauri/resources/tokibi-companion.apk` (ignorado no Git em `.gitignore`) para instalação imediata via USB ADB pelo aplicativo Desktop.
