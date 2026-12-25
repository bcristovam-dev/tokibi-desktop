//! Adaptador explícito para o Cofre de Credenciais do Windows (`Credential Manager` + `BCryptGenRandom`).
//!
//! Armazena exclusivamente segredos operacionais do Hub (ex.: chave de webhook LAN TLS) fora
//! de JSON, logs, repositório e WebView. Somente referências mascaradas são retornadas para a UI.

use aws_lc_rs::digest::{digest, SHA256};
use std::ffi::c_void;
use subtle::ConstantTimeEq;
use tokibi_core::gadgets_hub::mask_webhook_token;
use zeroize::Zeroizing;

use crate::plex_link::PlexLogin;

#[cfg(windows)]
use windows::core::{PCWSTR, PWSTR};
#[cfg(windows)]
use windows::Win32::Foundation::HANDLE;
#[cfg(windows)]
use windows::Win32::Security::Credentials::{
    CredFree, CredReadW, CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC,
};
#[cfg(windows)]
use windows::Win32::Security::Cryptography::{BCryptGenRandom, BCRYPT_USE_SYSTEM_PREFERRED_RNG};
#[cfg(windows)]
use windows::Win32::System::DataExchange::{
    CloseClipboard, EmptyClipboard, OpenClipboard, RegisterClipboardFormatW, SetClipboardData,
};
#[cfg(windows)]
use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};
#[cfg(windows)]
use windows::Win32::System::Ole::CF_UNICODETEXT;

/// Identificador canônico da credencial genérica de webhook do Tokibi Gadgets Hub no Cofre do Windows.
const GADGETS_WEBHOOK_VAULT_TARGET: &str = "TokibiDockAI/gadgets_hub_webhook_token";
/// Chave privada ECDSA P-256 (PKCS#8 em Base64) do certificado autoassinado TLS para LAN mantida no Cofre.
const GADGETS_LAN_TLS_KEY_VAULT_TARGET: &str = "TokibiDockAI/gadgets_hub_lan_tls_pkcs8";
/// Porta e senha do servidor WebSocket do OBS deste PC.
const GADGETS_OBS_VAULT_TARGET: &str = "TokibiDockAI/gadgets_hub_obs_websocket";
/// Aplicativo do Discord criado pela pessoa e a chave de renovação.
const GADGETS_DISCORD_VAULT_TARGET: &str = "TokibiDockAI/gadgets_hub_discord";
/// Endereço e token de longa duração do Home Assistant.
const GADGETS_HA_VAULT_TARGET: &str = "TokibiDockAI/gadgets_hub_home_assistant";
/// Aplicativo do Spotify criado pela pessoa e a chave de renovação.
const GADGETS_SPOTIFY_VAULT_TARGET: &str = "TokibiDockAI/gadgets_hub_spotify";
/// Servidor Plex e a chave dele.
const GADGETS_PLEX_VAULT_TARGET: &str = "TokibiDockAI/gadgets_hub_plex";
/// Chave da Web API da Steam e a conta acompanhada.
const GADGETS_STEAM_VAULT_TARGET: &str = "TokibiDockAI/gadgets_hub_steam";
/// Usuário simbólico registrado apenas para rotulagem interna no Gerenciador de Credenciais.
const GADGETS_VAULT_USERNAME: &str = "tokibi-gadgets-hub";
/// Limite seguro em bytes aceito por segredo no Gerenciador de Credenciais (`<= 2048 B`, abaixo de `CRED_MAX_CREDENTIAL_BLOB_SIZE`).
const MAX_VAULT_SECRET_BYTES: usize = 2048;

/// Resultado seguro obtido após consultar ou inicializar um segredo no Cofre Windows.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct VaultTokenSummary {
    /// Referência segura mascarada (`tkb_wh_••••XXXX`) apropriada para a interface e diagnóstico.
    pub masked_reference: String,
    /// Indica se o backend do Gerenciador de Credenciais respondeu com êxito.
    pub vault_ready: bool,
}

#[cfg(windows)]
struct CredHandleGuard(*mut CREDENTIALW);

#[cfg(windows)]
impl Drop for CredHandleGuard {
    /// Libera o ponteiro alocado por `CredReadW` assim que sai de escopo, evitando vazamento nativo.
    fn drop(&mut self) {
        if !self.0.is_null() {
            // SAFETY: o ponteiro veio exclusivamente de uma chamada bem-sucedida de `CredReadW`.
            unsafe { CredFree(self.0 as *const c_void) };
        }
    }
}

/// Converte uma string Rust em vetor UTF-16 terminado por `\0` para APIs Win32 `*W`.
///
/// # Parâmetros
/// - `value`: texto de entrada (não deve conter nulos embutidos; entrada emprestada).
///
/// # Retorno
/// `Vec<u16>` encerrado por zero pertencente ao chamador.
#[cfg(windows)]
fn to_wide_null(value: &str) -> Vec<u16> {
    value.encode_utf16().chain(std::iter::once(0)).collect()
}

/// Gera uma chave aleatória forte (`tkb_wh_<32 hex>`) usando o CSPRNG do kernel Windows (`BCryptGenRandom`).
///
/// # Retorno
/// Nova chave aleatória pronta para gravação exclusiva no Cofre, ou código de erro estável caso RNG falhe.
#[cfg(windows)]
pub(crate) fn generate_webhook_secret_hex() -> Result<String, &'static str> {
    let mut bytes = [0u8; 16];
    // SAFETY: `bytes` é buffer válido gravável de 16 bytes; usa provedor preferencial do sistema.
    let status = unsafe {
        BCryptGenRandom(
            None,
            &mut bytes,
            BCRYPT_USE_SYSTEM_PREFERRED_RNG,
        )
    };
    if status.is_err() {
        return Err("win32_csprng_failed");
    }
    let mut out = String::with_capacity(7 + 32);
    out.push_str("tkb_wh_");
    // Codifica cada byte criptográfico em 2 dígitos hexadecimais minúsculos sem alocar vetores auxiliares.
    for b in bytes {
        use std::fmt::Write as _;
        let _ = write!(&mut out, "{b:02x}");
    }
    Ok(out)
}

#[cfg(not(windows))]
pub(crate) fn generate_webhook_secret_hex() -> Result<String, &'static str> {
    Err("vault_windows_only")
}

/// Lê apenas para comparação interna o texto do segredo gravado sob um `target_name` no Cofre do Windows.
///
/// # Parâmetros
/// - `target_name`: nome de destino da credencial genérica no Credential Manager (entrada).
///
/// # Retorno
/// `Ok(Some(segredo))` quando existir e for UTF-8 válido, `Ok(None)` se não encontrado, ou erro Win32.
#[cfg(windows)]
fn read_generic_secret(target_name: &str) -> Result<Option<String>, &'static str> {
    let wide_target = to_wide_null(target_name);
    let mut cred_ptr: *mut CREDENTIALW = std::ptr::null_mut();
    // SAFETY: `wide_target` é nulo-terminado válido durante a chamada; `cred_ptr` será liberado pelo `CredHandleGuard`.
    let read_res = unsafe { CredReadW(PCWSTR(wide_target.as_ptr()), CRED_TYPE_GENERIC, None, &mut cred_ptr) };
    if read_res.is_err() {
        let last_err = unsafe { windows::Win32::Foundation::GetLastError() };
        if last_err == windows::Win32::Foundation::ERROR_NOT_FOUND {
            return Ok(None);
        }
        return Err("win32_cred_read_failed");
    }
    let _guard = CredHandleGuard(cred_ptr);
    // SAFETY: `CredReadW` retornou `Ok(())`, garantindo `cred_ptr` não nulo enquanto `_guard` viver.
    let cred = unsafe { &*cred_ptr };
    if cred.CredentialBlob.is_null() || cred.CredentialBlobSize == 0 {
        return Ok(None);
    }
    // SAFETY: `CredentialBlobSize` representa bytes válidos pertencentes à estrutura gerenciada pelo guarda.
    let raw_slice = unsafe {
        std::slice::from_raw_parts(cred.CredentialBlob, cred.CredentialBlobSize as usize)
    };
    let secret = String::from_utf8(raw_slice.to_vec()).map_err(|_| "win32_cred_invalid_utf8")?;
    Ok(Some(secret))
}

/// Grava ou sobrescreve uma credencial genérica no Gerenciador de Credenciais da sessão Windows local.
///
/// # Parâmetros
/// - `target_name`: chave única do item no Cofre do usuário Windows (entrada).
/// - `secret`: bytes UTF-8 do token que permanecerá exclusivamente sob proteção do Cofre (entrada).
#[cfg(windows)]
fn write_generic_secret(target_name: &str, secret: &str) -> Result<(), &'static str> {
    let mut wide_target = to_wide_null(target_name);
    let mut wide_user = to_wide_null(GADGETS_VAULT_USERNAME);
    let blob_bytes = secret.as_bytes();
    if blob_bytes.len() > MAX_VAULT_SECRET_BYTES {
        return Err("vault_secret_too_large");
    }

    let cred = CREDENTIALW {
        Flags: windows::Win32::Security::Credentials::CRED_FLAGS(0),
        Type: CRED_TYPE_GENERIC,
        TargetName: PWSTR(wide_target.as_mut_ptr()),
        Comment: PWSTR::null(),
        LastWritten: Default::default(),
        CredentialBlobSize: blob_bytes.len() as u32,
        CredentialBlob: blob_bytes.as_ptr() as *mut u8,
        Persist: CRED_PERSIST_LOCAL_MACHINE,
        AttributeCount: 0,
        Attributes: std::ptr::null_mut(),
        TargetAlias: PWSTR::null(),
        UserName: PWSTR(wide_user.as_mut_ptr()),
    };

    // SAFETY: todos os ponteiros (`wide_target`, `wide_user`, `blob_bytes`) permanecem válidos durante `CredWriteW`.
    unsafe { CredWriteW(&cred, 0) }.map_err(|_| "win32_cred_write_failed")
}

#[cfg(windows)]
use windows::Win32::Security::Credentials::CredDeleteW;

/// Remove uma credencial específica pelo nome de destino.
///
/// # Parâmetros
/// - `target_name`: chave exata do item genérico no Credential Manager (entrada).
#[cfg(windows)]
fn delete_generic_secret(target_name: &str) -> Result<(), &'static str> {
    let wide_target = to_wide_null(target_name);
    // SAFETY: `wide_target` é UTF-16 nulo-terminado válido pela duração da chamada.
    let res = unsafe { CredDeleteW(PCWSTR(wide_target.as_ptr()), CRED_TYPE_GENERIC, None) };
    if res.is_err() {
        let last_err = unsafe { windows::Win32::Foundation::GetLastError() };
        if last_err == windows::Win32::Foundation::ERROR_NOT_FOUND {
            return Ok(());
        }
        return Err("win32_cred_delete_failed");
    }
    Ok(())
}

/// Garante a existência da chave de webhook no Cofre do Windows e retorna apenas sua referência mascarada.
///
/// # Retorno
/// `VaultTokenSummary` com máscara segura e indicador se o Cofre Windows pôde persistir.
pub(crate) fn ensure_webhook_token_summary() -> VaultTokenSummary {
    #[cfg(windows)]
    {
        match read_generic_secret(GADGETS_WEBHOOK_VAULT_TARGET) {
            Ok(Some(existing)) => VaultTokenSummary {
                masked_reference: mask_webhook_token(&existing),
                vault_ready: true,
            },
            Ok(None) => match generate_webhook_secret_hex() {
                Ok(new_secret) => match write_generic_secret(GADGETS_WEBHOOK_VAULT_TARGET, &new_secret) {
                    Ok(()) => VaultTokenSummary {
                        masked_reference: mask_webhook_token(&new_secret),
                        vault_ready: true,
                    },
                    Err(_) => VaultTokenSummary {
                        masked_reference: "(falha ao gravar no Cofre)".to_owned(),
                        vault_ready: false,
                    },
                },
                Err(_) => VaultTokenSummary {
                    masked_reference: "(RNG indisponível)".to_owned(),
                    vault_ready: false,
                },
            },
            Err(_) => VaultTokenSummary {
                masked_reference: "(Cofre indisponível)".to_owned(),
                vault_ready: false,
            },
        }
    }
    #[cfg(not(windows))]
    {
        VaultTokenSummary {
            masked_reference: "(somente Windows)".to_owned(),
            vault_ready: false,
        }
    }
}

/// Rotaciona o segredo de webhook diretamente no Cofre Windows sem retornar o novo valor completo ao renderer.
///
/// # Retorno
/// Nova referência mascarada `tkb_wh_••••XXXX` após confirmação de gravação no Cofre.
pub(crate) fn rotate_webhook_token_in_vault() -> Result<VaultTokenSummary, &'static str> {
    #[cfg(windows)]
    {
        let fresh_secret = generate_webhook_secret_hex()?;
        write_generic_secret(GADGETS_WEBHOOK_VAULT_TARGET, &fresh_secret)?;
        Ok(VaultTokenSummary {
            masked_reference: mask_webhook_token(&fresh_secret),
            vault_ready: true,
        })
    }
    #[cfg(not(windows))]
    {
        Err("vault_windows_only")
    }
}

/// Compara dois tokens em tempo constante usando digests SHA-256 fixos (`32` bytes), ocultando até diferenças de tamanho.
///
/// # Parâmetros
/// - `candidate`: token recebido do cabeçalho `Authorization: Bearer` ou query parametrizada (entrada).
/// - `expected`: segredo esperado lido temporariamente do Cofre (entrada).
///
/// # Retorno
/// `true` somente se os digests coincidirem byte a byte; `false` quando vazio ou divergente.
pub(crate) fn constant_time_token_eq(candidate: &str, expected: &str) -> bool {
    let trimmed = candidate.trim();
    if trimmed.is_empty() || expected.is_empty() {
        return false;
    }
    let d_cand = digest(&SHA256, trimmed.as_bytes());
    let d_exp = digest(&SHA256, expected.as_bytes());
    bool::from(d_cand.as_ref().ct_eq(d_exp.as_ref()))
}

/// Verifica token Bearer contra o segredo do Cofre Windows em tempo constante sem retorná-lo ou registrá-lo.
///
/// # Parâmetros
/// - `candidate`: token fornecido por cliente LAN HTTPS (entrada).
///
/// # Retorno
/// `Ok(true)` se válido, `Ok(false)` se incorreto ou erro estável caso o Cofre falhe.
pub(crate) fn verify_webhook_bearer_constant_time(candidate: &str) -> Result<bool, &'static str> {
    #[cfg(windows)]
    {
        let maybe_secret = read_generic_secret(GADGETS_WEBHOOK_VAULT_TARGET)?;
        let Some(raw) = maybe_secret else {
            return Ok(false);
        };
        let guarded = Zeroizing::new(raw);
        Ok(constant_time_token_eq(candidate, &guarded))
    }
    #[cfg(not(windows))]
    {
        let _ = candidate;
        Err("vault_windows_only")
    }
}

/// Lê a chave privada PKCS#8 Base64 do certificado LAN TLS guardada no Cofre Windows (`None` se ainda não gerada).
pub(crate) fn load_lan_tls_pkcs8_b64() -> Result<Option<Zeroizing<String>>, &'static str> {
    #[cfg(windows)]
    {
        Ok(read_generic_secret(GADGETS_LAN_TLS_KEY_VAULT_TARGET)?.map(Zeroizing::new))
    }
    #[cfg(not(windows))]
    {
        Err("vault_windows_only")
    }
}

/// Grava a chave privada PKCS#8 Base64 do certificado LAN TLS exclusivamente no Cofre de Credenciais Windows.
///
/// # Parâmetros
/// - `pkcs8_b64`: chave ECDSA P-256 codificada em Base64 com tamanho máximo de 1024 bytes (entrada).
pub(crate) fn save_lan_tls_pkcs8_b64(pkcs8_b64: &str) -> Result<(), &'static str> {
    #[cfg(windows)]
    {
        write_generic_secret(GADGETS_LAN_TLS_KEY_VAULT_TARGET, pkcs8_b64)
    }
    #[cfg(not(windows))]
    {
        let _ = pkcs8_b64;
        Err("vault_windows_only")
    }
}

/// Lê a porta e a senha do OBS (`None` se a conexão não foi configurada).
pub(crate) fn load_obs_connection() -> Result<Option<(u16, Zeroizing<String>)>, &'static str> {
    #[cfg(windows)]
    {
        let Some(raw) = read_generic_secret(GADGETS_OBS_VAULT_TARGET)?.map(Zeroizing::new) else {
            return Ok(None);
        };
        // A primeira linha guarda a porta, e o restante é a senha.
        let (port, password) = raw.split_once('\n').ok_or("obs_connection_invalid")?;
        let port = port.parse().map_err(|_| "obs_connection_invalid")?;
        Ok(Some((port, Zeroizing::new(password.to_owned()))))
    }
    #[cfg(not(windows))]
    {
        Err("vault_windows_only")
    }
}

/// Grava a porta e a senha do OBS no Cofre. `None` apaga a conexão.
///
/// # Parâmetros
/// - `connection`: porta local e senha, que pode ser vazia se o OBS não exigir uma (entrada).
pub(crate) fn save_obs_connection(connection: Option<(u16, &str)>) -> Result<(), &'static str> {
    #[cfg(windows)]
    {
        match connection {
            Some((port, password)) => {
                write_generic_secret(GADGETS_OBS_VAULT_TARGET, &Zeroizing::new(format!("{port}\n{password}")))
            }
            None => delete_generic_secret(GADGETS_OBS_VAULT_TARGET),
        }
    }
    #[cfg(not(windows))]
    {
        let _ = connection;
        Err("vault_windows_only")
    }
}

/// Aplicativo do Discord criado pela pessoa no portal de desenvolvedores.
pub(crate) struct DiscordLogin {
    pub client_id: String,
    pub secret: Zeroizing<String>,
    /// Chave de renovação, vazia até a primeira autorização.
    pub refresh: Zeroizing<String>,
}

/// Lê a conexão do Discord (`None` se não foi configurada).
pub(crate) fn load_discord_login() -> Result<Option<DiscordLogin>, &'static str> {
    #[cfg(windows)]
    {
        let Some(raw) = read_generic_secret(GADGETS_DISCORD_VAULT_TARGET)?.map(Zeroizing::new) else {
            return Ok(None);
        };
        let mut lines = raw.split('\n');
        let mut part = || lines.next().unwrap_or("").to_owned();
        Ok(Some(DiscordLogin { client_id: part(), secret: Zeroizing::new(part()), refresh: Zeroizing::new(part()) }))
    }
    #[cfg(not(windows))]
    {
        Err("vault_windows_only")
    }
}

/// Grava a conexão do Discord no Cofre. `None` apaga tudo, inclusive a autorização guardada.
pub(crate) fn save_discord_login(login: Option<&DiscordLogin>) -> Result<(), &'static str> {
    #[cfg(windows)]
    {
        match login {
            Some(login) => write_generic_secret(
                GADGETS_DISCORD_VAULT_TARGET,
                &Zeroizing::new(format!("{}\n{}\n{}", login.client_id, login.secret.as_str(), login.refresh.as_str())),
            ),
            None => delete_generic_secret(GADGETS_DISCORD_VAULT_TARGET),
        }
    }
    #[cfg(not(windows))]
    {
        let _ = login;
        Err("vault_windows_only")
    }
}

/// Lê o endereço e o token do Home Assistant (`None` se não foi configurado).
pub(crate) fn load_ha_login() -> Result<Option<(String, Zeroizing<String>)>, &'static str> {
    #[cfg(windows)]
    {
        let raw = read_generic_secret(GADGETS_HA_VAULT_TARGET)?.map(Zeroizing::new);
        Ok(raw.and_then(|raw| raw.split_once('\n').map(|(url, token)| (url.to_owned(), Zeroizing::new(token.to_owned())))))
    }
    #[cfg(not(windows))]
    {
        Err("vault_windows_only")
    }
}

/// Grava o endereço e o token do Home Assistant no Cofre. `None` esquece a conexão.
pub(crate) fn save_ha_login(login: Option<(&str, &str)>) -> Result<(), &'static str> {
    #[cfg(windows)]
    {
        match login {
            Some((url, token)) => write_generic_secret(GADGETS_HA_VAULT_TARGET, &Zeroizing::new(format!("{url}\n{token}"))),
            None => delete_generic_secret(GADGETS_HA_VAULT_TARGET),
        }
    }
    #[cfg(not(windows))]
    {
        let _ = login;
        Err("vault_windows_only")
    }
}

/// Lê o Client ID e a chave de renovação do Spotify (`None` se não foi conectado).
pub(crate) fn load_spotify_login() -> Result<Option<(String, Zeroizing<String>)>, &'static str> {
    #[cfg(windows)]
    {
        let raw = read_generic_secret(GADGETS_SPOTIFY_VAULT_TARGET)?.map(Zeroizing::new);
        Ok(raw.and_then(|raw| raw.split_once('\n').map(|(client, refresh)| (client.to_owned(), Zeroizing::new(refresh.to_owned())))))
    }
    #[cfg(not(windows))]
    {
        Err("vault_windows_only")
    }
}

/// Grava o Client ID e a chave de renovação do Spotify. `None` esquece a conta.
pub(crate) fn save_spotify_login(login: Option<(&str, &str)>) -> Result<(), &'static str> {
    #[cfg(windows)]
    {
        match login {
            Some((client, refresh)) => write_generic_secret(GADGETS_SPOTIFY_VAULT_TARGET, &Zeroizing::new(format!("{client}\n{refresh}"))),
            None => delete_generic_secret(GADGETS_SPOTIFY_VAULT_TARGET),
        }
    }
    #[cfg(not(windows))]
    {
        let _ = login;
        Err("vault_windows_only")
    }
}

/// Lê o servidor Plex conectado (`None` se não há um).
pub(crate) fn load_plex_login() -> Result<Option<PlexLogin>, &'static str> {
    #[cfg(windows)]
    {
        let Some(raw) = read_generic_secret(GADGETS_PLEX_VAULT_TARGET)?.map(Zeroizing::new) else {
            return Ok(None);
        };
        let mut lines = raw.split('\n');
        let mut part = || lines.next().unwrap_or("").to_owned();
        Ok(Some(PlexLogin { url: part(), machine: part(), name: part(), client: part(), token: Zeroizing::new(part()) }))
    }
    #[cfg(not(windows))]
    {
        Err("vault_windows_only")
    }
}

/// Grava o servidor Plex no Cofre. `None` esquece a conexão.
pub(crate) fn save_plex_login(login: Option<&PlexLogin>) -> Result<(), &'static str> {
    #[cfg(windows)]
    {
        match login {
            Some(login) => write_generic_secret(
                GADGETS_PLEX_VAULT_TARGET,
                &Zeroizing::new(format!("{}\n{}\n{}\n{}\n{}", login.url, login.machine, login.name.replace('\n', " "), login.client, login.token.as_str())),
            ),
            None => delete_generic_secret(GADGETS_PLEX_VAULT_TARGET),
        }
    }
    #[cfg(not(windows))]
    {
        let _ = login;
        Err("vault_windows_only")
    }
}

/// Lê a chave da Steam e o SteamID da conta (`None` se não foi conectada).
pub(crate) fn load_steam_login() -> Result<Option<(Zeroizing<String>, String)>, &'static str> {
    #[cfg(windows)]
    {
        let raw = read_generic_secret(GADGETS_STEAM_VAULT_TARGET)?.map(Zeroizing::new);
        Ok(raw.and_then(|raw| raw.split_once('\n').map(|(key, account)| (Zeroizing::new(key.to_owned()), account.to_owned()))))
    }
    #[cfg(not(windows))]
    {
        Err("vault_windows_only")
    }
}

/// Grava a chave da Steam e o SteamID. `None` esquece a conexão.
pub(crate) fn save_steam_login(login: Option<(&str, &str)>) -> Result<(), &'static str> {
    #[cfg(windows)]
    {
        match login {
            Some((key, account)) => write_generic_secret(GADGETS_STEAM_VAULT_TARGET, &Zeroizing::new(format!("{key}\n{account}"))),
            None => delete_generic_secret(GADGETS_STEAM_VAULT_TARGET),
        }
    }
    #[cfg(not(windows))]
    {
        let _ = login;
        Err("vault_windows_only")
    }
}

#[cfg(windows)]
pub(crate) struct ClipboardGuard(pub(crate) bool);

#[cfg(windows)]
impl Drop for ClipboardGuard {
    /// Garante fechamento do clipboard Win32 ao final do escopo para não travar outros aplicativos.
    fn drop(&mut self) {
        if self.0 {
            // SAFETY: o handle de clipboard foi aberto com êxito pelo processo atual antes de construir a guarda.
            unsafe {
                let _ = CloseClipboard();
            }
        }
    }
}

/// Copia bytes brutos em memória global móvel para um formato específico do Clipboard Win32.
#[cfg(windows)]
pub(crate) fn set_clipboard_raw_bytes(format_id: u32, payload: &[u8]) -> Result<(), &'static str> {
    use windows::Win32::Foundation::{GlobalFree, HGLOBAL};
    // SAFETY: aloca bloco `GMEM_MOVEABLE` exatamente do tamanho de `payload` e transfere posse ao sistema em `SetClipboardData`.
    unsafe {
        let hmem: HGLOBAL =
            GlobalAlloc(GMEM_MOVEABLE, payload.len()).map_err(|_| "clipboard_alloc_failed")?;
        let locked = GlobalLock(hmem);
        if locked.is_null() {
            let _ = GlobalFree(Some(hmem));
            return Err("clipboard_lock_failed");
        }
        std::ptr::copy_nonoverlapping(payload.as_ptr(), locked as *mut u8, payload.len());
        let _ = GlobalUnlock(hmem);
        if SetClipboardData(format_id, Some(HANDLE(hmem.0))).is_err() {
            let _ = GlobalFree(Some(hmem));
            return Err("clipboard_set_failed");
        }
    }
    Ok(())
}

/// Copia o segredo de webhook do Cofre diretamente para o Clipboard Windows marcando exclusão de histórico/nuvem.
///
/// # Segurança
/// O token nunca transita por eventos IPC ou WebView; buffer temporário UTF-16 e `Zeroizing<String>`
/// são zerados antes do retorno.
pub(crate) fn copy_webhook_token_to_windows_clipboard() -> Result<(), &'static str> {
    #[cfg(windows)]
    {
        let secret = match read_generic_secret(GADGETS_WEBHOOK_VAULT_TARGET)? {
            Some(existing) => Zeroizing::new(existing),
            None => {
                let fresh = Zeroizing::new(generate_webhook_secret_hex()?);
                write_generic_secret(GADGETS_WEBHOOK_VAULT_TARGET, &fresh)?;
                fresh
            }
        };
        let mut wide = Zeroizing::new(to_wide_null(&secret));
        let wide_bytes: &[u8] =
            unsafe { std::slice::from_raw_parts(wide.as_ptr() as *const u8, wide.len() * 2) };

        let mut opened = false;
        // Tenta abrir o clipboard até 5 vezes caso outra janela esteja lendo simultaneamente.
        for _ in 0..5 {
            // SAFETY: `OpenClipboard(None)` associa temporariamente o clipboard à tarefa atual.
            if unsafe { OpenClipboard(None) }.is_ok() {
                opened = true;
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(15));
        }
        if !opened {
            return Err("clipboard_open_busy");
        }
        let _clip_guard = ClipboardGuard(true);

        // SAFETY: `EmptyClipboard` limpa conteúdo prévio antes de inserir o texto UTF-16 e marcadores de privacidade.
        unsafe { EmptyClipboard() }.map_err(|_| "clipboard_empty_failed")?;
        set_clipboard_raw_bytes(u32::from(CF_UNICODETEXT.0), wide_bytes)?;

        // Marca exclusão do Histórico do Windows (Win+V) e sincronização de nuvem quando suportado pelo sistema.
        let history_name = to_wide_null("CanIncludeInClipboardHistory");
        let monitor_name = to_wide_null("ExcludeClipboardContentFromMonitorProcessing");
        // SAFETY: strings UTF-16 nulas válidas durante registro de formato padrão do Windows 10/11.
        let fmt_history = unsafe { RegisterClipboardFormatW(PCWSTR(history_name.as_ptr())) };
        if fmt_history != 0 {
            let _ = set_clipboard_raw_bytes(fmt_history, &0u32.to_le_bytes());
        }
        // SAFETY: mesmo contrato de leitura válida de string UTF-16 nula.
        let fmt_exclude = unsafe { RegisterClipboardFormatW(PCWSTR(monitor_name.as_ptr())) };
        if fmt_exclude != 0 {
            let _ = set_clipboard_raw_bytes(fmt_exclude, &1u32.to_le_bytes());
        }

        // Zera explicitamente a cópia UTF-16 na heap antes de deixar o escopo.
        for unit in wide.iter_mut() {
            *unit = 0;
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        Err("vault_windows_only")
    }
}

#[cfg(all(windows, test))]
mod tests {
    use super::*;

    #[test]
    fn csprng_gera_tokens_distintos_com_prefixo_valido() {
        let t1 = generate_webhook_secret_hex().expect("RNG Win32 disponível");
        let t2 = generate_webhook_secret_hex().expect("RNG Win32 disponível");
        assert!(t1.starts_with("tkb_wh_"));
        assert_eq!(t1.len(), 39);
        assert_ne!(t1, t2);
    }

    #[test]
    fn cofre_windows_grava_le_e_remove_credencial_efemera_isolada() {
        let ephemeral_target = format!("TokibiDockAI/test_ephemeral_{}", std::process::id());
        let secret = generate_webhook_secret_hex().expect("token gerado");
        write_generic_secret(&ephemeral_target, &secret).expect("gravação no Cofre");
        let loaded = read_generic_secret(&ephemeral_target)
            .expect("leitura no Cofre")
            .expect("credencial deve existir");
        assert_eq!(loaded, secret);
        assert_eq!(mask_webhook_token(&loaded).starts_with("tkb_wh_••••"), true);
        delete_generic_secret(&ephemeral_target).expect("limpeza do alvo de teste");
        assert_eq!(read_generic_secret(&ephemeral_target).unwrap(), None);
    }

    #[test]
    fn verificacao_bearer_tempo_constante_rejeita_divergencias_e_tamanho_diferente() {
        let expected = "tkb_wh_9f3c2a7d1e8b405a1122334455667788";
        assert!(constant_time_token_eq(expected, expected));
        assert!(constant_time_token_eq(
            "  tkb_wh_9f3c2a7d1e8b405a1122334455667788 \n",
            expected
        ));
        assert!(!constant_time_token_eq("tkb_wh_9f3c2a7d1e8b405a1122334455667789", expected));
        assert!(!constant_time_token_eq("tkb_wh_9f3c", expected));
        assert!(!constant_time_token_eq("", expected));
    }
}
