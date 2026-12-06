// Módulo TAP de XAML Diagnostics para ocultar de forma reversível o fundo XAML da barra no Windows 11.
#define DllGetClassObject TokibiSdkDllGetClassObject
#define DllCanUnloadNow TokibiSdkDllCanUnloadNow
#include <windows.h>
#include <sddl.h>
#include <ocidl.h>
#include <xamlom.h>
#undef DllGetClassObject
#undef DllCanUnloadNow

#ifdef GetCurrentTime
#undef GetCurrentTime
#endif

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cwchar>
#include <functional>
#include <mutex>
#include <string>
#include <vector>

#include <winrt/base.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.System.h>
#include <winrt/Windows.UI.Core.h>
#include <winrt/Windows.UI.Xaml.h>
#include <winrt/Windows.UI.Xaml.Media.h>

namespace wf = winrt::Windows::Foundation;
namespace ws = winrt::Windows::System;
namespace wuc = winrt::Windows::UI::Core;
namespace wux = winrt::Windows::UI::Xaml;
namespace wuxm = winrt::Windows::UI::Xaml::Media;

namespace {

// CLSID da versão V8, que pode ser carregada com a versão anterior ainda residente no Explorer.
constexpr CLSID kTokibiTaskbarTapClsid = {
    0x26dca10e, 0xc9af, 0x4289,
    {0xa2, 0x5b, 0x47, 0xc5, 0x2f, 0x81, 0xe2, 0x6e}};

/// Despachante híbrido compatível tanto com `CoreDispatcher` quanto com `DispatcherQueue` de XAML Islands.
struct UiThreadScheduler {
    /// Despachante clássico quando disponível no elemento XAML.
    wuc::CoreDispatcher coreDispatcher{nullptr};
    /// Fila da thread XAML usada por ilhas `DesktopWindowXamlSource` sem `CoreWindow`.
    ws::DispatcherQueue dispatcherQueue{nullptr};

    /// Verifica se algum mecanismo de despacho na thread XAML foi capturado.
    bool IsValid() const noexcept {
        return static_cast<bool>(coreDispatcher) || static_cast<bool>(dispatcherQueue);
    }

    /// Executa `work` de forma síncrona com timeout na thread XAML proprietária.
    /// @param[in] work Callback executado na thread de interface do Explorer.
    /// @param[in] timeoutMs Limite máximo de espera em milissegundos.
    /// @return `true` se o callback concluiu dentro do prazo; `false` caso contrário.
    bool RunSync(std::function<void()> work, DWORD timeoutMs) const noexcept {
        if (dispatcherQueue && dispatcherQueue.HasThreadAccess()) {
            try {
                work();
                return true;
            } catch (...) {
                return false;
            }
        }
        if (coreDispatcher) {
            try {
                if (coreDispatcher.HasThreadAccess()) {
                    work();
                    return true;
                }
            } catch (...) {
            }
        }

        HANDLE done = CreateEventW(nullptr, TRUE, FALSE, nullptr);
        if (!done) return false;
        bool scheduled = false;
        if (dispatcherQueue) {
            try {
                scheduled = dispatcherQueue.TryEnqueue([work, done]() {
                    try {
                        work();
                    } catch (...) {
                    }
                    SetEvent(done);
                });
            } catch (...) {
                scheduled = false;
            }
        }
        if (!scheduled && coreDispatcher) {
            try {
                coreDispatcher.RunAsync(
                    wuc::CoreDispatcherPriority::Normal,
                    [work, done]() {
                        try {
                            work();
                        } catch (...) {
                        }
                        SetEvent(done);
                    });
                scheduled = true;
            } catch (...) {
                scheduled = false;
            }
        }
        bool completed = false;
        if (scheduled) {
            completed = (WaitForSingleObject(done, timeoutMs) == WAIT_OBJECT_0);
        }
        CloseHandle(done);
        return completed;
    }
};

/// Pedido enviado pelo processo auxiliar ao conectar ao TAP dentro do Explorer.
struct TapActivationRequest {
    /// Largura física esperada da `Shell_TrayWnd` principal.
    int32_t primaryWidth{};
    /// Altura física esperada da `Shell_TrayWnd` principal.
    int32_t primaryHeight{};
    /// Modo inicial de divisão dos ícones (`0` desativado, `-1` meio, `1..4` após N ícones).
    int32_t splitMode{};
    /// Largura do vão em DIPs entre os dois grupos de ícones.
    int32_t gapDip{};
};

/// Comando enviado durante a sessão ativa para atualizar a divisão ou encerrar.
struct TapCommand {
    /// Código da operação (`1` = atualizar divisão, `2` = encerrar e restaurar).
    uint32_t opcode{};
    /// Modo de divisão desejado.
    int32_t splitMode{};
    /// Largura do vão em DIPs.
    int32_t gapDip{};
};

/// Representa um `Taskbar.TaskbarFrame` observado pelo XAML Diagnostics sem reter referência forte.
struct TrackedFrame {
    /// Identificador de instância quando disponível no callback `OnVisualTreeChange`.
    InstanceHandle handle{};
    /// Referência fraca à raiz da barra para não impedir coleta natural pelo Explorer.
    winrt::weak_ref<wux::FrameworkElement> frame;
    /// Agendador da thread XAML proprietária desse frame.
    UiThreadScheduler scheduler;
};

/// Guarda um elemento cujo `Visibility` foi recolhido para garantir limpeza na restauração.
struct CollapsedRecord {
    /// Referência fraca ao retângulo `BackgroundFill` ou `BackgroundStroke`.
    winrt::weak_ref<wux::UIElement> element;
    /// Agendador da thread XAML onde `ClearValue` deve executar.
    UiThreadScheduler scheduler;
};

/// Guarda um botão da barra cuja margem foi ajustada para restaurar no encerramento ou troca.
struct MarginedButtonRecord {
    /// Referência fraca ao `Taskbar.TaskListButton` ajustado.
    winrt::weak_ref<wux::FrameworkElement> element;
    /// Agendador da thread XAML proprietária do botão.
    UiThreadScheduler scheduler;
    /// Margem esquerda aplicada em DIPs.
    double gapDip{};
};

HMODULE g_module = nullptr;
std::mutex g_stateMutex;
std::vector<TrackedFrame> g_frames;
std::vector<CollapsedRecord> g_collapsedElements;
std::vector<MarginedButtonRecord> g_marginedButtons;
std::vector<winrt::com_ptr<IUnknown>> g_watchers;
HANDLE g_readyEvent = nullptr;
HANDLE g_wakeEvent = nullptr;
HANDLE g_frameSeenEvent = nullptr;
HANDLE g_workerThread = nullptr;
std::atomic_bool g_active{false};
std::atomic_bool g_refreshQueued{false};
std::atomic<int32_t> g_primaryWidth{0};
std::atomic<int32_t> g_primaryHeight{0};
std::atomic<int32_t> g_splitMode{0};
std::atomic<int32_t> g_splitGapDip{0};
std::atomic<long> g_comObjects{0};
std::atomic<long> g_serverLocks{0};

/// Mantém a contagem de objetos COM vivos para impedir descarga prematura do módulo.
struct ComObjectCounter {
    ComObjectCounter() noexcept { g_comObjects.fetch_add(1); }
    ~ComObjectCounter() { g_comObjects.fetch_sub(1); }
};

/// Monta o nome de pipe local restrito ao PID do Explorer validado.
/// @param[in] pid Identificador do processo `explorer.exe`.
/// @return Caminho completo do Named Pipe da sessão.
std::wstring PipeNameForPid(DWORD pid) {
    wchar_t buffer[128]{};
    swprintf_s(buffer, L"\\\\.\\pipe\\TokibiDesktop.TaskbarTap.V8.%lu", pid);
    return buffer;
}

/// Monta o nome de evento local no namespace da sessão do usuário.
/// @param[in] kind Sufixo funcional (`Ready`, `Wake` ou `Frame`).
/// @param[in] pid Identificador do processo `explorer.exe`.
/// @return Nome completo do evento Win32.
std::wstring EventNameForPid(PCWSTR kind, DWORD pid) {
    wchar_t buffer[128]{};
    swprintf_s(buffer, L"Local\\TokibiDesktop.TaskbarTap.V8.%s.%lu", kind, pid);
    return buffer;
}

/// Lê o `TOKEN_USER` de um processo aberto para verificar igualdade de SID.
/// @param[in] process Handle do processo consultado; não é fechado por esta função.
/// @param[out] buffer Recebe a estrutura `TOKEN_USER` do token primário.
/// @return `true` se o SID foi lido com sucesso; `false` caso contrário.
bool ReadProcessUserSid(HANDLE process, std::vector<BYTE>& buffer) {
    HANDLE token = nullptr;
    if (!OpenProcessToken(process, TOKEN_QUERY, &token)) {
        return false;
    }
    DWORD required = 0;
    GetTokenInformation(token, TokenUser, nullptr, 0, &required);
    if (required == 0) {
        CloseHandle(token);
        return false;
    }
    buffer.resize(required);
    const bool ok = GetTokenInformation(token, TokenUser, buffer.data(), required, &required) != FALSE;
    CloseHandle(token);
    return ok;
}

/// Cria descritor de segurança SDDL que concede acesso exclusivamente ao SID do usuário atual.
/// @param[out] outSd Ponteiro alocado pelo sistema; liberar com `LocalFree` após o uso.
/// @return `true` se o descritor restrito foi construído; `false` em falha.
bool CreateOwnerSecurityDescriptor(PSECURITY_DESCRIPTOR* outSd) {
    if (!outSd) return false;
    *outSd = nullptr;
    std::vector<BYTE> tokenUserBytes;
    if (!ReadProcessUserSid(GetCurrentProcess(), tokenUserBytes)) {
        return false;
    }
    const auto* tokenUser = reinterpret_cast<const TOKEN_USER*>(tokenUserBytes.data());
    LPWSTR sidString = nullptr;
    if (!ConvertSidToStringSidW(tokenUser->User.Sid, &sidString)) {
        return false;
    }
    std::wstring sddl = L"D:P(A;;GA;;;";
    sddl += sidString;
    sddl += L")";
    LocalFree(sidString);
    return ConvertStringSecurityDescriptorToSecurityDescriptorW(
               sddl.c_str(), SDDL_REVISION_1, outSd, nullptr) != FALSE;
}

/// Confirma que `explorerPid` é o `explorer.exe` da mesma sessão, mesmo SID e dono de `Shell_TrayWnd`.
/// @param[in] explorerPid PID candidato informado pelo auxiliar Rust.
/// @return `true` somente quando todas as garantias de identidade passam.
bool ValidateTargetExplorer(DWORD explorerPid) {
    if (explorerPid == 0) return false;
    HWND tray = FindWindowW(L"Shell_TrayWnd", nullptr);
    if (!tray) return false;
    DWORD trayPid = 0;
    GetWindowThreadProcessId(tray, &trayPid);
    if (trayPid != explorerPid) return false;

    DWORD mySession = 0;
    DWORD targetSession = 0;
    if (!ProcessIdToSessionId(GetCurrentProcessId(), &mySession) ||
        !ProcessIdToSessionId(explorerPid, &targetSession) ||
        mySession != targetSession) {
        return false;
    }

    HANDLE process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, explorerPid);
    if (!process) return false;

    WCHAR imagePath[MAX_PATH]{};
    DWORD imageLen = ARRAYSIZE(imagePath);
    const bool pathOk = QueryFullProcessImageNameW(process, 0, imagePath, &imageLen) != FALSE;
    std::vector<BYTE> myUser;
    std::vector<BYTE> targetUser;
    const bool sidOk = pathOk && ReadProcessUserSid(GetCurrentProcess(), myUser) &&
                       ReadProcessUserSid(process, targetUser);
    CloseHandle(process);
    if (!sidOk) return false;

    WCHAR windowsDir[MAX_PATH]{};
    const UINT winLen = GetWindowsDirectoryW(windowsDir, ARRAYSIZE(windowsDir));
    if (winLen == 0 || winLen >= ARRAYSIZE(windowsDir)) return false;
    std::wstring expectedPath = std::wstring(windowsDir) + L"\\explorer.exe";
    if (_wcsicmp(imagePath, expectedPath.c_str()) != 0) {
        const wchar_t* baseName = wcsrchr(imagePath, L'\\');
        baseName = baseName ? baseName + 1 : imagePath;
        if (_wcsicmp(baseName, L"explorer.exe") != 0) return false;
    }

    const auto* myToken = reinterpret_cast<const TOKEN_USER*>(myUser.data());
    const auto* targetToken = reinterpret_cast<const TOKEN_USER*>(targetUser.data());
    return EqualSid(myToken->User.Sid, targetToken->User.Sid) != FALSE;
}

/// Verifica se o nome da classe WinRT termina com o sufixo esperado.
/// @param[in] fullName Nome completo retornado por `winrt::get_class_name`.
/// @param[in] suffix Sufixo procurado (como `L"Rectangle"`).
/// @return `true` quando há correspondência exata ou precedida por `.`.
bool ClassEndsWith(winrt::hstring const& fullName, std::wstring_view suffix) {
    std::wstring_view view(fullName);
    if (view.size() < suffix.size()) return false;
    if (view.substr(view.size() - suffix.size()) != suffix) return false;
    return view.size() == suffix.size() || view[view.size() - suffix.size() - 1] == L'.';
}

/// Localiza o `Taskbar.TaskbarFrame` ancestral de um nó que pertence à faixa da barra.
/// @param[in] element Elemento XAML inicial na thread da ilha.
/// @return O frame ancestral ou `nullptr` quando o nó faz parte de um painel flutuante ou de outra superfície.
wux::FrameworkElement FindEnclosingTaskbarFrame(wux::DependencyObject element) {
    wux::DependencyObject current = element;
    // Percorre no máximo 24 níveis até encontrar a raiz `Taskbar.TaskbarFrame`.
    for (int depth = 0; depth < 24 && current; ++depth) {
        const winrt::hstring cls = winrt::get_class_name(current);
        if (cls == L"Taskbar.TaskbarFrame") {
            return current.try_as<wux::FrameworkElement>();
        }
        if (cls == L"Taskbar.TaskbarBackground") {
            if (auto background = current.try_as<wux::FrameworkElement>();
                background && background.Name() == L"HoverFlyoutBackgroundControl") {
                return nullptr;
            }
        }
        try {
            current = wuxm::VisualTreeHelper::GetParent(current);
        } catch (...) {
            break;
        }
    }
    return nullptr;
}

/// Registra um `Taskbar.TaskbarFrame` descoberto na thread XAML atual sem duplicar entradas.
/// @param[in] handle Handle opcional reportado pelo callback.
/// @param[in] frame Elemento `Taskbar.TaskbarFrame` vivo.
void RegisterTaskbarFrameOnCurrentThread(InstanceHandle handle, wux::FrameworkElement const& frame) {
    if (!frame) return;
    UiThreadScheduler scheduler{};
    try {
        scheduler.coreDispatcher = frame.Dispatcher();
    } catch (...) {
    }
    try {
        scheduler.dispatcherQueue = ws::DispatcherQueue::GetForCurrentThread();
    } catch (...) {
    }
    if (!scheduler.IsValid()) {
        return;
    }

    {
        std::scoped_lock lock(g_stateMutex);
        // Evita duplicar o mesmo objeto `Taskbar.TaskbarFrame` quando descoberto por filhos distintos.
        for (auto& existing : g_frames) {
            if (auto locked = existing.frame.get()) {
                if (locked == frame) {
                    if (handle != 0) existing.handle = handle;
                    existing.scheduler = scheduler;
                    if (g_frameSeenEvent) SetEvent(g_frameSeenEvent);
                    return;
                }
            }
        }
        g_frames.push_back(TrackedFrame{handle, winrt::make_weak(frame), scheduler});
    }
    if (g_frameSeenEvent) {
        SetEvent(g_frameSeenEvent);
    }
}

/// Percorre a subárvore de um `Taskbar.TaskbarFrame` coletando fundos, botões de apps e sinais da barra principal.
/// @param[in] root Elemento raiz inspecionado na thread XAML.
/// @param[out] rects Recebe `BackgroundFill` e `BackgroundStroke` fora de flyouts de miniatura.
/// @param[out] buttons Recebe botões visíveis `Taskbar.TaskListButton` presentes na barra.
/// @param[out] hasPrimaryControl Indica presença de controles exclusivos da barra principal.
void ScanTaskbarSubtree(
    wux::DependencyObject const& root,
    std::vector<wux::UIElement>& rects,
    std::vector<wux::FrameworkElement>& buttons,
    bool& hasPrimaryControl) {
    int32_t count = 0;
    try {
        count = wuxm::VisualTreeHelper::GetChildrenCount(root);
    } catch (...) {
        return;
    }
    // Visita cada filho visual sem ler rótulos, títulos de janela nem conteúdo textual.
    for (int32_t i = 0; i < count; ++i) {
        wux::DependencyObject child{nullptr};
        try {
            child = wuxm::VisualTreeHelper::GetChild(root, i);
        } catch (...) {
            continue;
        }
        if (!child) continue;

        const winrt::hstring className = winrt::get_class_name(child);
        const std::wstring_view clsView(className);
        if (clsView == L"SystemTray.ChevronIconView" ||
            clsView == L"SystemTray.NotifyIconView" ||
            clsView == L"SystemTray.OmniButtonCenter" ||
            clsView == L"Taskbar.AugmentedEntryPointButton") {
            hasPrimaryControl = true;
        }

        auto fe = child.try_as<wux::FrameworkElement>();
        if (fe) {
            const winrt::hstring name = fe.Name();
            // Preserva intacto o fundo dos cartões flutuantes de pré-visualização da barra.
            if (clsView == L"Taskbar.TaskbarBackground" &&
                name == L"HoverFlyoutBackgroundControl") {
                continue;
            }
            if (clsView == L"Taskbar.TaskListButton") {
                try {
                    if (fe.Visibility() == wux::Visibility::Visible && fe.ActualWidth() > 1.0) {
                        buttons.push_back(fe);
                    }
                } catch (...) {
                }
                continue;
            }
            if (ClassEndsWith(className, L"Rectangle") &&
                (name == L"BackgroundFill" || name == L"BackgroundStroke")) {
                rects.push_back(fe);
            }
        }
        ScanTaskbarSubtree(child, rects, buttons, hasPrimaryControl);
    }
}

/// Remove margens aplicadas anteriormente, preservando `keepTarget` quando a largura ainda coincide.
/// @param[in] keepTarget Botão que deve manter o vão atual caso já esteja aplicado.
/// @param[in] expectedGap Margem esperada em DIPs para reaproveitar sem repintar.
/// @return `true` se `keepTarget` já possuía exatamente `expectedGap`.
bool ClearButtonMarginsOnCurrentThread(wux::FrameworkElement const& keepTarget, double expectedGap) {
    bool targetAlreadyApplied = false;
    std::vector<wux::FrameworkElement> toClear;
    {
        std::scoped_lock lock(g_stateMutex);
        // Percorre os registros salvos e remove os expirados ou diferentes do alvo atual.
        for (auto it = g_marginedButtons.begin(); it != g_marginedButtons.end();) {
            auto locked = it->element.get();
            if (!locked) {
                it = g_marginedButtons.erase(it);
                continue;
            }
            if (keepTarget && locked == keepTarget && std::abs(it->gapDip - expectedGap) < 0.5) {
                targetAlreadyApplied = true;
                ++it;
            } else {
                toClear.push_back(locked);
                it = g_marginedButtons.erase(it);
            }
        }
    }
    // Restaura o valor padrão da propriedade `Margin` fora do mutex.
    for (auto const& button : toClear) {
        try {
            button.ClearValue(wux::FrameworkElement::MarginProperty());
        } catch (...) {
        }
    }
    return targetAlreadyApplied;
}

/// Aplica ou remove a margem central que separa os ícones da barra para o widget do Tokibi.
/// @param[in] frame Raiz `Taskbar.TaskbarFrame` da barra principal.
/// @param[in] buttons Botões visíveis encontrados na barra.
/// @param[in] scheduler Agendador XAML da thread proprietária.
/// @param[in] splitMode Modo configurado (`0` desligado, `-1` metade, `1..4` após N ícones).
/// @param[in] gapDip Largura do vão central em DIPs.
void ApplyButtonSplitOnCurrentThread(
    wux::FrameworkElement const& frame,
    std::vector<wux::FrameworkElement>& buttons,
    UiThreadScheduler const& scheduler,
    int32_t splitMode,
    int32_t gapDip) {
    if (!frame || splitMode == 0 || gapDip <= 0 || buttons.size() < 2) {
        ClearButtonMarginsOnCurrentThread(nullptr, 0.0);
        return;
    }

    struct PlacedButton {
        wux::FrameworkElement element{nullptr};
        double x{};
        double right{};
    };
    std::vector<PlacedButton> placed;
    placed.reserve(buttons.size());

    // Calcula a posição horizontal de cada botão para ordenar mesmo após arraste manual no Windows.
    for (auto const& button : buttons) {
        try {
            auto transform = button.TransformToVisual(frame);
            const wf::Point origin = transform.TransformPoint(wf::Point{0.0f, 0.0f});
            const double width = button.ActualWidth();
            if (width > 1.0 && origin.X >= -16.0) {
                placed.push_back(PlacedButton{
                    button, static_cast<double>(origin.X), static_cast<double>(origin.X) + width});
            }
        } catch (...) {
        }
    }
    if (placed.size() < 2) {
        ClearButtonMarginsOnCurrentThread(nullptr, 0.0);
        return;
    }

    std::sort(placed.begin(), placed.end(), [](PlacedButton const& a, PlacedButton const& b) {
        return a.x < b.x;
    });

    double minX = placed.front().x;
    double maxRight = placed.back().right;
    double existingGap = 0.0;
    {
        std::scoped_lock lock(g_stateMutex);
        // Soma a folga atualmente aplicada a algum botão dessa fila para medir a largura natural.
        for (auto const& entry : g_marginedButtons) {
            if (auto locked = entry.element.get()) {
                for (auto const& item : placed) {
                    if (item.element == locked) {
                        existingGap = entry.gapDip;
                        break;
                    }
                }
            }
        }
    }

    const double frameWidth = frame.ActualWidth();
    const double naturalDockWidth = (maxRight - minX) - existingGap;
    if (frameWidth > 0.0 && naturalDockWidth + static_cast<double>(gapDip) > frameWidth - 380.0) {
        ClearButtonMarginsOnCurrentThread(nullptr, 0.0);
        return;
    }

    size_t splitIndex = splitMode < 0
                            ? placed.size() / 2
                            : std::min<size_t>(static_cast<size_t>(splitMode), placed.size() - 1);
    splitIndex = std::clamp<size_t>(splitIndex, 1, placed.size() - 1);

    auto const target = placed[splitIndex].element;
    const double targetGap = static_cast<double>(gapDip);
    if (ClearButtonMarginsOnCurrentThread(target, targetGap)) {
        return;
    }

    {
        std::scoped_lock lock(g_stateMutex);
        g_marginedButtons.push_back(MarginedButtonRecord{winrt::make_weak(target), scheduler, targetGap});
    }
    try {
        target.Margin(wux::Thickness{targetGap, 0.0, 0.0, 0.0});
    } catch (...) {
    }
}

/// Lista os tamanhos físicos das barras complementares visíveis do processo `pid` do Explorer.
/// @param[in] pid Processo já validado para a sessão XAML.
/// @return Largura e altura de cada janela Win32 que pode conter um frame de barra complementar.
std::vector<SIZE> SecondaryTaskbarSizes(DWORD pid) {
    std::vector<SIZE> sizes;
    HWND previous = nullptr;
    // Limita a leitura às janelas de barra complementar da sessão atual.
    for (size_t index = 0; index < 32; ++index) {
        HWND bar = FindWindowExW(nullptr, previous, L"Shell_SecondaryTrayWnd", nullptr);
        if (!bar) break;
        previous = bar;
        DWORD owner = 0;
        GetWindowThreadProcessId(bar, &owner);
        RECT bounds{};
        if (owner == pid && IsWindowVisible(bar) && GetWindowRect(bar, &bounds)) {
            sizes.push_back(SIZE{bounds.right - bounds.left, bounds.bottom - bounds.top});
        }
    }
    return sizes;
}

/// Executa na thread XAML de cada frame rastreado para ocultar/dividir ou restaurar os elementos modificados.
/// @param[in] collapse `true` aplica ocultação do fundo e divisão opcional; `false` restaura todos os elementos.
/// @return Quantidade de fundos gerenciados ao aplicar ou restaurados ao encerrar.
uint32_t ApplyOrRestoreFrames(bool collapse) {
    std::vector<TrackedFrame> framesSnapshot;
    std::vector<CollapsedRecord> previousCollapsed;
    std::vector<MarginedButtonRecord> previousMargined;
    {
        std::scoped_lock lock(g_stateMutex);
        framesSnapshot = g_frames;
        if (!collapse) {
            previousCollapsed.swap(g_collapsedElements);
            previousMargined.swap(g_marginedButtons);
        }
    }

    const int32_t targetW = g_primaryWidth.load();
    const int32_t targetH = g_primaryHeight.load();
    const int32_t splitMode = g_splitMode.load();
    const int32_t gapDip = g_splitGapDip.load();
    std::atomic<uint32_t> totalAffected{0};

    if (!collapse) {
        // Limpa todas as margens aplicadas aos ícones da barra ao encerrar.
        for (auto const& item : previousMargined) {
            if (!item.scheduler.IsValid()) continue;
            item.scheduler.RunSync(
                [weakEl = item.element]() {
                    if (auto el = weakEl.get()) {
                        try {
                            el.ClearValue(wux::FrameworkElement::MarginProperty());
                        } catch (...) {
                        }
                    }
                },
                1500);
        }
        // Limpa diretamente todos os retângulos guardados na sessão ativa.
        for (auto const& item : previousCollapsed) {
            if (!item.scheduler.IsValid()) continue;
            item.scheduler.RunSync(
                [weakEl = item.element, &totalAffected]() {
                    if (auto el = weakEl.get()) {
                        el.ClearValue(wux::UIElement::VisibilityProperty());
                        totalAffected.fetch_add(1);
                    }
                },
                1500);
        }
        return totalAffected.load();
    }

    struct CandidateFrame {
        TrackedFrame tracked;
        bool hasPrimaryControl{};
        bool matchesSize{};
        bool matchesSecondary{};
    };
    std::vector<CandidateFrame> evaluated;
    const auto secondarySizes = SecondaryTaskbarSizes(GetCurrentProcessId());

    // Inspeciona cada frame em sua respectiva thread XAML para identificar a barra principal com segurança.
    for (auto const& item : framesSnapshot) {
        if (!item.scheduler.IsValid()) continue;
        bool alive = false;
        bool hasPrimary = false;
        bool sizeMatch = false;
        bool secondaryMatch = false;
        item.scheduler.RunSync(
            [weakFrame = item.frame, targetW, targetH, &secondarySizes, &alive, &hasPrimary, &sizeMatch, &secondaryMatch]() {
                if (auto frame = weakFrame.get()) {
                    alive = true;
                    double scale = 1.0;
                    double dipW = frame.ActualWidth();
                    double dipH = frame.ActualHeight();
                    double rootW = dipW;
                    double rootH = dipH;
                    if (auto root = frame.XamlRoot()) {
                        if (root.RasterizationScale() > 0.0) {
                            scale = root.RasterizationScale();
                        }
                        rootW = root.Size().Width;
                        rootH = root.Size().Height;
                        if (dipW <= 0.0) dipW = rootW;
                        if (dipH <= 0.0) dipH = rootH;
                    }
                    const int32_t physW = static_cast<int32_t>(std::lround(dipW * scale));
                    const int32_t physH = static_cast<int32_t>(std::lround(dipH * scale));
                    const int32_t islandW = static_cast<int32_t>(std::lround(rootW * scale));
                    const int32_t islandH = static_cast<int32_t>(std::lround(rootH * scale));
                    // A ilha pode ocupar a barra inteira quando o frame interno é mais estreito.
                    sizeMatch = ((targetW <= 0 || std::abs(physW - targetW) <= 6) &&
                                 (targetH <= 0 || std::abs(physH - targetH) <= 6)) ||
                                ((targetW <= 0 || std::abs(islandW - targetW) <= 6) &&
                                 (targetH <= 0 || std::abs(islandH - targetH) <= 6));
                    secondaryMatch = std::any_of(secondarySizes.begin(), secondarySizes.end(), [&](SIZE size) {
                        return (std::abs(physW - size.cx) <= 6 && std::abs(physH - size.cy) <= 6) ||
                               (std::abs(islandW - size.cx) <= 6 && std::abs(islandH - size.cy) <= 6);
                    });

                    std::vector<wux::UIElement> rects;
                    std::vector<wux::FrameworkElement> buttons;
                    ScanTaskbarSubtree(frame, rects, buttons, hasPrimary);
                }
            },
            1500);
        if (alive) {
            evaluated.push_back(CandidateFrame{item, hasPrimary, sizeMatch, secondaryMatch});
        }
    }

    size_t matchingFrames = 0;
    size_t matchingPrimaryFlags = 0;
    // Usa a geometria como fallback só quando ela distingue um único frame.
    for (auto const& cand : evaluated) {
        if (cand.matchesSize) {
            ++matchingFrames;
            if (cand.hasPrimaryControl) ++matchingPrimaryFlags;
        }
    }

    // Recolhe fundos dos frames de aplicativos. Só o frame principal pode receber divisão.
    for (auto const& cand : evaluated) {
        const bool isPrimary = (evaluated.size() == 1 && cand.hasPrimaryControl) ||
            (cand.matchesSize &&
             (matchingPrimaryFlags > 0 ? matchingPrimaryFlags == 1 && cand.hasPrimaryControl : matchingFrames == 1));
        const bool ambiguousPrimary = cand.matchesSize && matchingFrames > 1;
        if (!isPrimary && !cand.matchesSecondary) continue;

        cand.tracked.scheduler.RunSync(
            [tracked = cand.tracked, isPrimary, ambiguousPrimary, splitMode, gapDip, &totalAffected]() {
                if (auto frame = tracked.frame.get()) {
                    std::vector<wux::UIElement> rects;
                    std::vector<wux::FrameworkElement> buttons;
                    bool dummy = false;
                    ScanTaskbarSubtree(frame, rects, buttons, dummy);
                    if (isPrimary) {
                        ApplyButtonSplitOnCurrentThread(frame, buttons, tracked.scheduler, splitMode, gapDip);
                    } else if (buttons.empty()) {
                        return;
                    }
                    // Altera somente os fundos que precisam ser ocultados e registra o efeito para restauração.
                    for (auto const& rect : rects) {
                        try {
                            const bool collapsed = rect.Visibility() == wux::Visibility::Collapsed;
                            {
                                std::scoped_lock lock(g_stateMutex);
                                if (!g_active.load()) return;
                                bool trackedAlready = false;
                                // Procura um registro vivo do fundo e descarta referências expiradas.
                                for (auto it = g_collapsedElements.begin(); it != g_collapsedElements.end();) {
                                    if (auto existing = it->element.get()) {
                                        trackedAlready |= existing == rect;
                                        ++it;
                                    } else {
                                        it = g_collapsedElements.erase(it);
                                    }
                                }
                                if (collapsed) {
                                    if (trackedAlready && (isPrimary || ambiguousPrimary)) totalAffected.fetch_add(1);
                                    continue;
                                }
                                if (!trackedAlready) {
                                    g_collapsedElements.push_back(
                                        CollapsedRecord{winrt::make_weak(rect), tracked.scheduler});
                                }
                            }
                            // XAML pode disparar o observador durante a alteração, fora do mutex.
                            rect.Visibility(wux::Visibility::Collapsed);
                            if (isPrimary || ambiguousPrimary) totalAffected.fetch_add(1);
                        } catch (...) {
                        }
                    }
                }
            },
            1500);
    }

    return totalAffected.load();
}

/// Reaplica de forma assíncrona quando o Explorer recria elementos de fundo durante sessão ativa.
/// @param[in] unused Parâmetro reservado pelo pool de threads Win32.
/// @return Sempre `0`.
DWORD WINAPI AsyncRefreshThread(LPVOID unused) {
    (void)unused;
    Sleep(60);
    g_refreshQueued.store(false);
    if (g_active.load()) {
        ApplyOrRestoreFrames(true);
    }
    return 0;
}

/// Thread residente dentro do Explorer que atende sessões de substituição e restaura ao fechar o pipe.
/// @param[in] unused Parâmetro reservado pela API `CreateThread`.
/// @return Sempre `0`.
DWORD WINAPI TapSessionWorkerThread(LPVOID unused) {
    (void)unused;
    const HRESULT comHr = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    const bool comInit = SUCCEEDED(comHr);
    const std::wstring pipeName = PipeNameForPid(GetCurrentProcessId());

    // Aguarda sinalizações do auxiliar sem consumir CPU quando a barra do Tokibi está desativada.
    for (;;) {
        if (!g_wakeEvent || WaitForSingleObject(g_wakeEvent, INFINITE) != WAIT_OBJECT_0) {
            break;
        }

        HANDLE pipe = INVALID_HANDLE_VALUE;
        // Tenta abrir o pipe criado pelo processo auxiliar do Tokibi.
        for (int attempt = 0; attempt < 25; ++attempt) {
            pipe = CreateFileW(
                pipeName.c_str(), GENERIC_READ | GENERIC_WRITE, 0, nullptr, OPEN_EXISTING, 0, nullptr);
            if (pipe != INVALID_HANDLE_VALUE) break;
            if (GetLastError() == ERROR_PIPE_BUSY) {
                WaitNamedPipeW(pipeName.c_str(), 100);
            } else {
                Sleep(40);
            }
        }
        if (pipe == INVALID_HANDLE_VALUE) {
            continue;
        }

        TapActivationRequest req{};
        DWORD bytesRead = 0;
        if (!ReadFile(pipe, &req, sizeof(req), &bytesRead, nullptr) || bytesRead != sizeof(req)) {
            CloseHandle(pipe);
            continue;
        }

        g_primaryWidth.store(req.primaryWidth);
        g_primaryHeight.store(req.primaryHeight);
        g_splitMode.store(req.splitMode);
        g_splitGapDip.store(req.gapDip);
        if (g_frameSeenEvent) {
            WaitForSingleObject(g_frameSeenEvent, 2500);
        }

        g_active.store(true);
        uint32_t applied = 0;
        // Aguarda a montagem inicial da árvore XAML caso o Explorer esteja acabando de criar os nós.
        for (int retry = 0; retry < 8; ++retry) {
            applied = ApplyOrRestoreFrames(true);
            if (applied > 0) break;
            Sleep(120);
        }

        DWORD bytesWritten = 0;
        if (!WriteFile(pipe, &applied, sizeof(applied), &bytesWritten, nullptr) || applied == 0) {
            g_active.store(false);
            g_splitMode.store(0);
            g_splitGapDip.store(0);
            ApplyOrRestoreFrames(false);
            CloseHandle(pipe);
            continue;
        }
        FlushFileBuffers(pipe);

        bool gracefulStop = false;
        // Atende atualizações de divisão enquanto o pipe permanecer conectado ao processo auxiliar.
        for (;;) {
            TapCommand cmd{};
            DWORD cmdRead = 0;
            if (!ReadFile(pipe, &cmd, sizeof(cmd), &cmdRead, nullptr) || cmdRead != sizeof(cmd)) {
                break;
            }
            if (cmd.opcode == 1) {
                g_splitMode.store(cmd.splitMode);
                g_splitGapDip.store(cmd.gapDip);
                const uint32_t ack = ApplyOrRestoreFrames(true);
                DWORD ackWritten = 0;
                WriteFile(pipe, &ack, sizeof(ack), &ackWritten, nullptr);
                FlushFileBuffers(pipe);
                continue;
            }
            if (cmd.opcode == 2) {
                gracefulStop = true;
            }
            break;
        }

        g_active.store(false);
        g_splitMode.store(0);
        g_splitGapDip.store(0);
        ApplyOrRestoreFrames(false);

        if (gracefulStop) {
            const BYTE ack = 'D';
            DWORD ackWritten = 0;
            WriteFile(pipe, &ack, 1, &ackWritten, nullptr);
            FlushFileBuffers(pipe);
        }
        CloseHandle(pipe);
    }

    if (comInit) CoUninitialize();
    return 0;
}

/// Observador XAML que acompanha somente a criação da barra e de seus fundos.
class VisualTreeWatcher : public winrt::implements<
                              VisualTreeWatcher,
                              IVisualTreeServiceCallback,
                              IVisualTreeServiceCallback2,
                              winrt::non_agile> {
public:
    explicit VisualTreeWatcher(winrt::com_ptr<IUnknown> const& site)
        : m_diagnostics(site.as<IXamlDiagnostics>()) {}

    /// Inicia a assinatura fora de `SetSite` e sem reter `g_stateMutex` para evitar deadlock reentrante.
    void StartAdviseAsync() noexcept {
        AddRef();
        HANDLE thread = CreateThread(
            nullptr,
            0,
            [](LPVOID param) -> DWORD {
                const HRESULT comHr = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
                auto* self = static_cast<VisualTreeWatcher*>(param);
                try {
                    auto service = self->m_diagnostics.as<IVisualTreeService3>();
                    service->AdviseVisualTreeChange(static_cast<IVisualTreeServiceCallback2*>(self));
                } catch (...) {
                }
                if (g_readyEvent) {
                    SetEvent(g_readyEvent);
                }
                self->Release();
                if (SUCCEEDED(comHr)) CoUninitialize();
                return 0;
            },
            this,
            0,
            nullptr);
        if (thread) {
            CloseHandle(thread);
        } else {
            Release();
        }
    }

    /// Cancela a assinatura XAML fora de qualquer mutex global.
    void StopAdvise() noexcept {
        try {
            if (auto service = m_diagnostics.try_as<IVisualTreeService3>()) {
                service->UnadviseVisualTreeChange(static_cast<IVisualTreeServiceCallback2*>(this));
            }
        } catch (...) {
        }
    }

    /// Reage a adições e remoções do frame e de fundos da barra sem redesenhar por causa de outros painéis.
    /// @param[in] relation Vínculo pai-filho reportado pelo serviço XAML.
    /// @param[in] element Metadados e handle do elemento mutado.
    /// @param[in] mutationType Tipo da mutação (`Add` ou `Remove`).
    /// @return Sempre `S_OK` para isolar o Explorer de falhas internas.
    HRESULT STDMETHODCALLTYPE OnVisualTreeChange(
        ParentChildRelation relation,
        VisualElement element,
        VisualMutationType mutationType) noexcept override {
        (void)relation;
        if (!element.Type) return S_OK;

        try {
            if (mutationType == Add) {
                const bool isFrame = (wcscmp(element.Type, L"Taskbar.TaskbarFrame") == 0);
                const bool isBackground = wcscmp(element.Type, L"Taskbar.TaskbarBackground") == 0;
                const bool isRectangle = g_active.load() &&
                    ClassEndsWith(element.Type, L"Rectangle");
                const bool isTaskButton = g_active.load() && g_splitMode.load() != 0 &&
                    (wcscmp(element.Type, L"Taskbar.TaskListButton") == 0);

                // Retângulos de outros painéis do Explorer não devem reativar a pintura da barra.
                if (isFrame || isBackground || isRectangle || isTaskButton) {
                    wf::IInspectable inspectable;
                    if (SUCCEEDED(m_diagnostics->GetIInspectableFromHandle(
                            element.Handle,
                            reinterpret_cast<::IInspectable**>(winrt::put_abi(inspectable))))) {
                        if (auto dep = inspectable.try_as<wux::DependencyObject>()) {
                            if (isRectangle) {
                                const auto rect = dep.try_as<wux::FrameworkElement>();
                                if (!rect) return S_OK;
                                const auto name = rect.Name();
                                if (name != L"BackgroundFill" && name != L"BackgroundStroke") return S_OK;
                            }
                            wux::FrameworkElement frame =
                                isFrame ? dep.try_as<wux::FrameworkElement>()
                                        : FindEnclosingTaskbarFrame(dep);
                            if (frame) {
                                RegisterTaskbarFrameOnCurrentThread(
                                    isFrame ? element.Handle : 0, frame);
                                if (g_active.load() && !g_refreshQueued.exchange(true)) {
                                    HANDLE thread = CreateThread(
                                        nullptr, 0, AsyncRefreshThread, nullptr, 0, nullptr);
                                    if (thread) CloseHandle(thread);
                                    else g_refreshQueued.store(false);
                                }
                            }
                        }
                    }
                }
            } else if (mutationType == Remove) {
                if (element.Handle != 0) {
                    std::scoped_lock lock(g_stateMutex);
                    // Remove frames destruídos pelo Explorer (como ao desconectar um monitor).
                    for (auto it = g_frames.begin(); it != g_frames.end();) {
                        if (it->handle == element.Handle) {
                            it = g_frames.erase(it);
                        } else {
                            ++it;
                        }
                    }
                }
                if (g_active.load() && g_splitMode.load() != 0 &&
                    wcscmp(element.Type, L"Taskbar.TaskListButton") == 0 &&
                    !g_refreshQueued.exchange(true)) {
                    HANDLE thread = CreateThread(
                        nullptr, 0, AsyncRefreshThread, nullptr, 0, nullptr);
                    if (thread) CloseHandle(thread);
                    else g_refreshQueued.store(false);
                }
            }
        } catch (...) {
        }
        return S_OK;
    }

    /// Ignora notificações de VisualState sem custo adicional.
    HRESULT STDMETHODCALLTYPE OnElementStateChanged(
        InstanceHandle element,
        VisualElementState elementState,
        LPCWSTR context) noexcept override {
        (void)element;
        (void)elementState;
        (void)context;
        return S_OK;
    }

private:
    winrt::com_ptr<IXamlDiagnostics> m_diagnostics;
    ComObjectCounter m_counter;
};

/// Objeto COM `IObjectWithSite` instanciado pelo XAML Diagnostics dentro do Explorer.
class TokibiXamlTap : public winrt::implements<TokibiXamlTap, IObjectWithSite, winrt::non_agile> {
public:
    /// Conecta ou desconecta o observador de árvore visual e inicia o worker de sessão.
    /// @param[in] site Ponteiro `IXamlDiagnostics` fornecido pelo `Windows.UI.Xaml.dll`.
    /// @return `S_OK` quando os recursos locais foram criados e a assinatura assíncrona iniciou.
    HRESULT STDMETHODCALLTYPE SetSite(IUnknown* site) noexcept override {
        try {
            winrt::com_ptr<VisualTreeWatcher> oldWatcher;
            {
                std::scoped_lock lock(g_stateMutex);
                oldWatcher = std::move(m_watcher);
                m_site.copy_from(site);
            }
            if (oldWatcher) {
                oldWatcher->StopAdvise();
            }
            if (!site) {
                return S_OK;
            }

            winrt::com_ptr<VisualTreeWatcher> newWatcher;
            {
                std::scoped_lock lock(g_stateMutex);
                const DWORD pid = GetCurrentProcessId();
                PSECURITY_DESCRIPTOR sd = nullptr;
                SECURITY_ATTRIBUTES sa{sizeof(SECURITY_ATTRIBUTES), nullptr, FALSE};
                if (CreateOwnerSecurityDescriptor(&sd)) {
                    sa.lpSecurityDescriptor = sd;
                }
                if (!g_readyEvent) {
                    const std::wstring readyName = EventNameForPid(L"Ready", pid);
                    g_readyEvent = CreateEventW(sd ? &sa : nullptr, TRUE, FALSE, readyName.c_str());
                }
                if (!g_wakeEvent) {
                    const std::wstring wakeName = EventNameForPid(L"Wake", pid);
                    g_wakeEvent = CreateEventW(sd ? &sa : nullptr, FALSE, FALSE, wakeName.c_str());
                }
                if (!g_frameSeenEvent) {
                    const std::wstring frameName = EventNameForPid(L"Frame", pid);
                    g_frameSeenEvent = CreateEventW(sd ? &sa : nullptr, TRUE, FALSE, frameName.c_str());
                }
                if (sd) LocalFree(sd);

                if (!g_workerThread) {
                    g_workerThread = CreateThread(nullptr, 0, TapSessionWorkerThread, nullptr, 0, nullptr);
                    if (!g_workerThread) {
                        return HRESULT_FROM_WIN32(GetLastError());
                    }
                }
                newWatcher = winrt::make_self<VisualTreeWatcher>(m_site);
                m_watcher = newWatcher;
                g_watchers.push_back(newWatcher.as<IUnknown>());
            }

            // Assina fora de `g_stateMutex` porque `AdviseVisualTreeChange` dispara `OnVisualTreeChange`.
            newWatcher->StartAdviseAsync();
            return S_OK;
        } catch (...) {
            return winrt::to_hresult();
        }
    }

    /// Retorna o site COM atual quando consultado pelo runtime XAML.
    HRESULT STDMETHODCALLTYPE GetSite(REFIID riid, void** site) noexcept override {
        if (!site) return E_POINTER;
        *site = nullptr;
        if (!m_site) return E_FAIL;
        return m_site.as(riid, site);
    }

private:
    winrt::com_ptr<IUnknown> m_site;
    winrt::com_ptr<VisualTreeWatcher> m_watcher;
    ComObjectCounter m_counter;
};

/// Fábrica COM mínima para expor exclusivamente `TokibiXamlTap`.
class TapClassFactory : public winrt::implements<TapClassFactory, IClassFactory> {
public:
    HRESULT STDMETHODCALLTYPE CreateInstance(IUnknown* outer, REFIID riid, void** object) noexcept override {
        if (!object) return E_POINTER;
        *object = nullptr;
        if (outer) return CLASS_E_NOAGGREGATION;
        return winrt::make<TokibiXamlTap>().as(riid, object);
    }

    HRESULT STDMETHODCALLTYPE LockServer(BOOL lock) noexcept override {
        if (lock) g_serverLocks.fetch_add(1);
        else g_serverLocks.fetch_sub(1);
        return S_OK;
    }

private:
    ComObjectCounter m_counter;
};

/// Efetua I/O overlapped em pipe com limite de tempo explícito.
/// @param[in] pipe Handle do pipe aberto com `FILE_FLAG_OVERLAPPED`.
/// @param[in,out] buffer Dados lidos ou escritos.
/// @param[in] size Quantidade exata de bytes esperados.
/// @param[in] isWrite `true` para `WriteFile`; `false` para `ReadFile`.
/// @param[in] timeoutMs Tempo máximo de espera em milissegundos.
/// @return `true` se todos os bytes foram transferidos dentro do prazo.
bool TransferOverlappedExact(HANDLE pipe, void* buffer, DWORD size, bool isWrite, DWORD timeoutMs) {
    OVERLAPPED ov{};
    ov.hEvent = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    if (!ov.hEvent) return false;

    DWORD transferred = 0;
    const BOOL immediate = isWrite
                               ? WriteFile(pipe, buffer, size, &transferred, &ov)
                               : ReadFile(pipe, buffer, size, &transferred, &ov);
    bool ok = false;
    if (immediate) {
        ok = (transferred == size);
    } else if (GetLastError() == ERROR_IO_PENDING) {
        if (WaitForSingleObject(ov.hEvent, timeoutMs) == WAIT_OBJECT_0) {
            ok = GetOverlappedResult(pipe, &ov, &transferred, FALSE) && (transferred == size);
        } else {
            CancelIoEx(pipe, &ov);
            GetOverlappedResult(pipe, &ov, &transferred, TRUE);
        }
    }
    CloseHandle(ov.hEvent);
    return ok;
}

} // namespace

/// Exportação COM consumida pelo `Windows.UI.Xaml.dll` dentro do Explorer.
extern "C" HRESULT __stdcall DllGetClassObject(REFCLSID clsid, REFIID riid, void** object) {
    if (!object) return E_POINTER;
    *object = nullptr;
    if (!IsEqualCLSID(clsid, kTokibiTaskbarTapClsid)) {
        return CLASS_E_CLASSNOTAVAILABLE;
    }
    return winrt::make<TapClassFactory>().as(riid, object);
}

/// Mantém a DLL residente enquanto o worker ou objetos COM estiverem ativos no Explorer.
extern "C" HRESULT __stdcall DllCanUnloadNow() {
    if (g_workerThread != nullptr || g_comObjects.load() != 0 || g_serverLocks.load() != 0) {
        return S_FALSE;
    }
    return S_OK;
}

/// Conecta ao Explorer do usuário atual via `InitializeXamlDiagnosticsEx` e oculta o fundo XAML da barra.
/// @param[in] explorerPid PID da `Shell_TrayWnd` validada pelo auxiliar Rust.
/// @param[in] primaryWidth Largura física da barra principal.
/// @param[in] primaryHeight Altura física da barra principal.
/// @param[out] sessionHandle Recebe o pipe da sessão; fechá-lo restaura o fundo XAML automaticamente.
/// @return `S_OK` quando o fundo XAML foi recolhido; HRESULT específico em falha.
extern "C" HRESULT __stdcall TokibiActivateTaskbarTap(
    DWORD explorerPid,
    INT32 primaryWidth,
    INT32 primaryHeight,
    INT32 splitMode,
    INT32 gapDip,
    HANDLE* sessionHandle) {
    if (!sessionHandle) return E_POINTER;
    *sessionHandle = nullptr;
    if (!ValidateTargetExplorer(explorerPid)) {
        return E_ACCESSDENIED;
    }

    WCHAR dllPath[MAX_PATH]{};
    const DWORD pathLen = GetModuleFileNameW(g_module, dllPath, ARRAYSIZE(dllPath));
    if (pathLen == 0 || pathLen >= ARRAYSIZE(dllPath)) {
        return HRESULT_FROM_WIN32(GetLastError());
    }

    PSECURITY_DESCRIPTOR sd = nullptr;
    if (!CreateOwnerSecurityDescriptor(&sd)) {
        return E_ACCESSDENIED;
    }
    SECURITY_ATTRIBUTES sa{sizeof(SECURITY_ATTRIBUTES), sd, FALSE};

    const std::wstring pipeName = PipeNameForPid(explorerPid);
    HANDLE pipe = CreateNamedPipeW(
        pipeName.c_str(),
        PIPE_ACCESS_DUPLEX | FILE_FLAG_OVERLAPPED | FILE_FLAG_FIRST_PIPE_INSTANCE,
        PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS,
        1, 64, 64, 0, &sa);

    const std::wstring readyName = EventNameForPid(L"Ready", explorerPid);
    const std::wstring wakeName = EventNameForPid(L"Wake", explorerPid);
    const std::wstring frameName = EventNameForPid(L"Frame", explorerPid);
    HANDLE readyEvent = CreateEventW(&sa, TRUE, FALSE, readyName.c_str());
    HANDLE wakeEvent = CreateEventW(&sa, FALSE, FALSE, wakeName.c_str());
    HANDLE frameEvent = CreateEventW(&sa, TRUE, FALSE, frameName.c_str());
    LocalFree(sd);

    if (pipe == INVALID_HANDLE_VALUE || !readyEvent || !wakeEvent || !frameEvent) {
        const DWORD err = GetLastError();
        if (pipe != INVALID_HANDLE_VALUE) CloseHandle(pipe);
        if (readyEvent) CloseHandle(readyEvent);
        if (wakeEvent) CloseHandle(wakeEvent);
        if (frameEvent) CloseHandle(frameEvent);
        return HRESULT_FROM_WIN32(err);
    }

    // Conecta às threads XAML do Explorer até localizar `Taskbar.TaskbarFrame`.
    if (WaitForSingleObject(frameEvent, 0) != WAIT_OBJECT_0) {
        HMODULE xamlDll = LoadLibraryExW(L"Windows.UI.Xaml.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
        if (!xamlDll) {
            const DWORD err = GetLastError();
            CloseHandle(frameEvent);
            CloseHandle(wakeEvent);
            CloseHandle(readyEvent);
            CloseHandle(pipe);
            return HRESULT_FROM_WIN32(err);
        }
        using InitDiagFn = decltype(&InitializeXamlDiagnosticsEx);
        auto initDiag = reinterpret_cast<InitDiagFn>(
            GetProcAddress(xamlDll, "InitializeXamlDiagnosticsEx"));
        if (!initDiag) {
            const DWORD err = GetLastError();
            FreeLibrary(xamlDll);
            CloseHandle(frameEvent);
            CloseHandle(wakeEvent);
            CloseHandle(readyEvent);
            CloseHandle(pipe);
            return HRESULT_FROM_WIN32(err);
        }

        HRESULT lastSuccess = static_cast<HRESULT>(0x80040201L);
        const bool multipleBars = !SecondaryTaskbarSizes(explorerPid).empty();
        int lastEndpoint = 2048;
        // Com mais de uma barra, procura ilhas adicionais logo após a primeira descoberta.
        for (int index = 1; index <= lastEndpoint; ++index) {
            wchar_t connName[64]{};
            swprintf_s(connName, L"VisualDiagConnection%d", index);
            HRESULT hr = initDiag(
                connName, explorerPid, L"Windows.UI.Xaml.dll", dllPath, kTokibiTaskbarTapClsid, nullptr);
            if (hr == E_INVALIDARG || hr == HRESULT_FROM_WIN32(ERROR_MOD_NOT_FOUND)) {
                hr = initDiag(connName, explorerPid, nullptr, dllPath, kTokibiTaskbarTapClsid, nullptr);
            }
            if (SUCCEEDED(hr)) {
                lastSuccess = hr;
                if (lastEndpoint == 2048 && WaitForSingleObject(frameEvent, 1200) == WAIT_OBJECT_0) {
                    if (!multipleBars) break;
                    lastEndpoint = std::min(2048, index + 16);
                }
            }
        }
        FreeLibrary(xamlDll);
        if (FAILED(lastSuccess)) {
            CloseHandle(frameEvent);
            CloseHandle(wakeEvent);
            CloseHandle(readyEvent);
            CloseHandle(pipe);
            return lastSuccess;
        }
        WaitForSingleObject(readyEvent, 3000);
        WaitForSingleObject(frameEvent, 2000);
    }
    CloseHandle(frameEvent);

    OVERLAPPED connectOv{};
    connectOv.hEvent = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    if (!connectOv.hEvent) {
        CloseHandle(wakeEvent);
        CloseHandle(readyEvent);
        CloseHandle(pipe);
        return E_OUTOFMEMORY;
    }

    const BOOL connectedNow = ConnectNamedPipe(pipe, &connectOv);
    const DWORD connectErr = connectedNow ? ERROR_PIPE_CONNECTED : GetLastError();
    SetEvent(wakeEvent);

    bool connected = (connectErr == ERROR_PIPE_CONNECTED);
    if (!connected && connectErr == ERROR_IO_PENDING) {
        if (WaitForSingleObject(connectOv.hEvent, 4000) == WAIT_OBJECT_0) {
            DWORD dummy = 0;
            connected = GetOverlappedResult(pipe, &connectOv, &dummy, FALSE) != FALSE;
        } else {
            CancelIoEx(pipe, &connectOv);
        }
    }
    CloseHandle(connectOv.hEvent);
    CloseHandle(wakeEvent);
    CloseHandle(readyEvent);

    if (!connected) {
        CloseHandle(pipe);
        return static_cast<HRESULT>(0x80040203L);
    }

    TapActivationRequest req{primaryWidth, primaryHeight, splitMode, gapDip};
    uint32_t appliedCount = 0;
    if (!TransferOverlappedExact(pipe, &req, sizeof(req), true, 2000) ||
        !TransferOverlappedExact(pipe, &appliedCount, sizeof(appliedCount), false, 4500)) {
        CloseHandle(pipe);
        return static_cast<HRESULT>(0x80040204L);
    }
    if (appliedCount == 0) {
        CloseHandle(pipe);
        return static_cast<HRESULT>(0x80040205L);
    }

    *sessionHandle = pipe;
    return S_OK;
}

/// Atualiza o modo e o vão da divisão de ícones na sessão TAP ativa sem reiniciar o Explorer.
/// @param[in] sessionHandle Pipe retornado por `TokibiActivateTaskbarTap`.
/// @param[in] splitMode Novo modo de divisão (`0` lateral, `-1` metade, `1..4` após N ícones).
/// @param[in] gapDip Largura desejada do vão em DIPs.
/// @return `S_OK` quando o Explorer confirmou a atualização.
extern "C" HRESULT __stdcall TokibiUpdateTaskbarSplit(
    HANDLE sessionHandle,
    INT32 splitMode,
    INT32 gapDip) {
    if (!sessionHandle || sessionHandle == INVALID_HANDLE_VALUE) {
        return E_HANDLE;
    }
    TapCommand cmd{1, splitMode, gapDip};
    uint32_t ack = 0;
    if (!TransferOverlappedExact(sessionHandle, &cmd, sizeof(cmd), true, 1200) ||
        !TransferOverlappedExact(sessionHandle, &ack, sizeof(ack), false, 2000)) {
        return static_cast<HRESULT>(0x80040206L);
    }
    return S_OK;
}

/// Sinaliza encerramento limpo ao TAP e aguarda a confirmação da restauração XAML antes de fechar o canal.
/// @param[in] sessionHandle Pipe retornado por `TokibiActivateTaskbarTap`.
extern "C" void __stdcall TokibiDeactivateTaskbarTap(HANDLE sessionHandle) {
    if (!sessionHandle || sessionHandle == INVALID_HANDLE_VALUE) {
        return;
    }
    TapCommand stop{2, 0, 0};
    BYTE ack = 0;
    if (TransferOverlappedExact(sessionHandle, &stop, sizeof(stop), true, 400)) {
        TransferOverlappedExact(sessionHandle, &ack, 1, false, 800);
    }
    CloseHandle(sessionHandle);
}

/// Registra apenas o handle do módulo sem criar threads nem adquirir locks sob o loader lock.
BOOL WINAPI DllMain(HINSTANCE instance, DWORD reason, LPVOID reserved) {
    (void)reserved;
    if (reason == DLL_PROCESS_ATTACH) {
        g_module = instance;
        DisableThreadLibraryCalls(instance);
    }
    return TRUE;
}
