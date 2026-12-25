using System.Text.Json;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

namespace TokibiWallpaperHost;

internal sealed record WallpaperDiagnostics(int width, int height, string artwork, bool automaticPaused);

internal sealed class WallpaperWindow : Form
{
    private const string SceneHost = "tokibi-wallpaper.local";
    private const string SceneUri = "https://" + SceneHost + "/wallpaper.html";
    private static readonly Color SurfaceBackdrop = Color.FromArgb(8, 11, 14);
    private readonly JsonLineProtocol protocol;
    private readonly WebView2 browser = new() { Dock = DockStyle.Fill, Visible = false, DefaultBackgroundColor = SurfaceBackdrop };
    private readonly SemaphoreSlim commandGate = new(1, 1);
    private readonly System.Windows.Forms.Timer shellWatch = new() { Interval = 1200 };
    private readonly System.Windows.Forms.Timer dragWatch = new() { Interval = 42 };
    private readonly DesktopDragPreview dragTracker = new();
    private readonly GroupTitleOverlay titleOverlay;
    private System.Threading.Timer? desktopLayoutTimer;
    private string? lastDesktopLayout;
    private int layoutReadActive;
    private bool isStarted;
    private bool? qhdArtwork;
    private DesktopLayer? attachedLayer;
    private (Rectangle Monitor, IReadOnlyList<DesktopIconBounds> Icons)? latestIcons;
    private DragProjection? lastDrag;
    private string? activeTheme;
    private int activeIntensity = 76;
    private int activeClearance = 20;
    private GroupTitleSnapshot[] activeGroupTitles = [];
    private bool manuallyPaused;
    private bool animationPaused;
    private bool waitingForLayer;
    /// <summary>Tempo com o monitor coberto antes de devolver memória, para uma troca rápida de janela não contar.</summary>
    private static readonly TimeSpan MemoryRestDelay = TimeSpan.FromSeconds(10);
    private DateTime? coveredSince;
    private bool memoryReduced;
    private int missingMonitorTicks;
    private DateTime gpuFailureWindowStart;
    private int gpuFailureCount;
    private bool gpuRecovering;
    private DateTime unresponsiveWindowStart;
    private int unresponsiveCount;
    private (string Phase, WallpaperDiagnostics? Diagnostics)? lastPlaybackReport;
    private bool reducedMotionEnabled;
    private string? monitorId;
    private Mutex? monitorLock;

    private Screen? TargetScreen => Screen.AllScreens.FirstOrDefault(screen => screen.DeviceName == monitorId);

    /// <summary>Inicializa a janela oculta do WebView2 e assina eventos do shell e do sistema.</summary>
    /// <param name="protocol">Canal JSON Lines usado para responder comandos e reportar estados ao Core.</param>
    public WallpaperWindow(JsonLineProtocol protocol)
    {
        this.protocol = protocol;
        titleOverlay = new GroupTitleOverlay(
            () => isStarted && !animationPaused && attachedLayer is { } layer && latestIcons is { } layout
                ? (layout.Monitor, layer.IconViewHandle) : null,
            (area, title) => protocol.WriteGroupTitle(area.Id, area.X, area.Y, title));
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        BackColor = SurfaceBackdrop;
        Bounds = new Rectangle(-32000, -32000, 1, 1);
        Controls.Add(browser);
        shellWatch.Tick += async (_, _) => await RefreshDesktopAsync();
        dragWatch.Tick += (_, _) => PublishDragPreview();
        SystemEvents.DisplaySettingsChanged += OnDisplaySettingsChanged;
        SystemEvents.PowerModeChanged += OnPowerModeChanged;
        SystemEvents.SessionSwitch += OnSessionSwitch;
        FormClosed += (_, _) =>
        {
            SystemEvents.DisplaySettingsChanged -= OnDisplaySettingsChanged;
            SystemEvents.PowerModeChanged -= OnPowerModeChanged;
            SystemEvents.SessionSwitch -= OnSessionSwitch;
            shellWatch.Dispose();
            dragWatch.Dispose();
            titleOverlay.Dispose();
            desktopLayoutTimer?.Dispose();
            monitorLock?.Dispose();
            if (browser.CoreWebView2 is { } core)
            {
                core.WebMessageReceived -= OnDesktopGroupsReport;
                core.ProcessFailed -= OnRendererProcessFailed;
            }
        };
    }

    protected override bool ShowWithoutActivation => true;

    protected override CreateParams CreateParams
    {
        get
        {
            var parameters = base.CreateParams;
            parameters.ExStyle |= 0x08000000 | 0x00000080; // WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW
            parameters.ExStyle &= ~0x00040000; // WS_EX_APPWINDOW
            return parameters;
        }
    }

    public async Task HandleCommandAsync(HostCommand command)
    {
        await commandGate.WaitAsync();
        try
        {
            try
            {
                switch (command.Name)
                {
                    case "start":
                        SelectMonitor(command.MonitorId);
                        await StartWallpaperAsync(command.ThemeId!, command.Intensity!.Value, command.Clearance!.Value, command.ReducedMotion ?? false, command.GroupTitles ?? []);
                        break;
                    case "setTheme":
                        EnsureStarted();
                        await PostStateAsync(themeId: command.ThemeId);
                        activeTheme = command.ThemeId;
                        RefreshDragWatch();
                        ReportPlayback();
                        break;
                    case "setIntensity":
                        EnsureStarted();
                        await PostStateAsync(intensity: command.Intensity);
                        activeIntensity = command.Intensity!.Value;
                        break;
                    case "setReducedMotion":
                        EnsureStarted();
                        await PostStateAsync(reducedMotion: command.ReducedMotion);
                        reducedMotionEnabled = command.ReducedMotion ?? false;
                        RefreshDragWatch();
                        break;
                    case "setClearance":
                        EnsureStarted();
                        await PostStateAsync(clearance: command.Clearance);
                        activeClearance = command.Clearance!.Value;
                        break;
                    case "setGroupTitles":
                        EnsureStarted();
                        activeGroupTitles = command.GroupTitles ?? [];
                        await PostStateAsync(groupTitles: activeGroupTitles);
                        break;
                    case "pause":
                        EnsureStarted();
                        RefreshPlayback(true);
                        manuallyPaused = true;
                        ReportPlayback();
                        break;
                    case "resume":
                        EnsureStarted();
                        RefreshPlayback(false);
                        manuallyPaused = false;
                        ReportPlayback();
                        break;
                    case "shutdown":
                        await StopWallpaperAsync();
                        if (command.Id > 0)
                        {
                            protocol.WriteWallpaperState("stopped");
                            protocol.Acknowledge(command);
                        }
                        Application.ExitThread();
                        return;
                    default:
                        protocol.Fail(command.Id, "unknown_command");
                        return;
                }

                protocol.Acknowledge(command);
            }
            catch (Exception exception)
            {
                protocol.Fail(command.Id, ErrorCode(exception));
                if (command.Name == "start") Close();
            }
        }
        finally
        {
            commandGate.Release();
        }
    }

    private void SelectMonitor(string? requestedId)
    {
        if (isStarted) throw new InvalidOperationException("already_started");
        monitorId = requestedId ?? Screen.PrimaryScreen?.DeviceName;
        var target = TargetScreen ?? throw new InvalidOperationException("monitor_unavailable");
        var key = Convert.ToHexString(System.Text.Encoding.UTF8.GetBytes(target.DeviceName));
        var sessionLock = new Mutex(false, @"Local\TokibiDesktop.WallpaperHost." + key, out var created);
        if (!created)
        {
            sessionLock.Dispose();
            throw new InvalidOperationException("host_already_running");
        }
        monitorLock = sessionLock;
    }

    private async Task StartWallpaperAsync(string themeId, int intensity, int clearance, bool reducedMotion, GroupTitleSnapshot[] groupTitles)
    {
        if (isStarted) throw new InvalidOperationException("already_started");

        browser.Visible = true;

        var userData = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Tokibi", "Desktop", "WebView2");
        Directory.CreateDirectory(userData);
        var environment = await CoreWebView2Environment.CreateAsync(userDataFolder: userData)
            .WaitAsync(TimeSpan.FromSeconds(8));
        await browser.EnsureCoreWebView2Async(environment).WaitAsync(TimeSpan.FromSeconds(8));
        browser.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
        browser.CoreWebView2.Settings.AreDevToolsEnabled = false;
        browser.CoreWebView2.Settings.IsZoomControlEnabled = false;
        browser.CoreWebView2.ProcessFailed += OnRendererProcessFailed;
        browser.CoreWebView2.SetVirtualHostNameToFolderMapping(
            SceneHost, Path.Combine(AppContext.BaseDirectory, "WallpaperSite"), CoreWebView2HostResourceAccessKind.Deny);
        browser.CoreWebView2.NavigationStarting += (_, args) => args.Cancel = args.Uri != SceneUri;
        browser.CoreWebView2.NewWindowRequested += (_, args) => args.Handled = true;

        var navigation = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        void OnNavigationCompleted(object? sender, CoreWebView2NavigationCompletedEventArgs args)
        {
            browser.CoreWebView2.NavigationCompleted -= OnNavigationCompleted;
            navigation.TrySetResult(args.IsSuccess);
        }
        browser.CoreWebView2.NavigationCompleted += OnNavigationCompleted;
        browser.CoreWebView2.Navigate(SceneUri);
        if (!await navigation.Task.WaitAsync(TimeSpan.FromSeconds(8))) throw new InvalidOperationException("renderer_navigation_failed");

        var rendered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var web = browser.CoreWebView2;
        web.WebMessageReceived += OnDesktopGroupsReport;
        void OnStateApplied(object? sender, CoreWebView2WebMessageReceivedEventArgs args)
        {
            if (args.WebMessageAsJson == "\"tokibi-state-applied-v1\"") rendered.TrySetResult();
        }
        web.WebMessageReceived += OnStateApplied;
        try
        {
            PublishArtworkQuality();
            await PostStateAsync(themeId: themeId, intensity: intensity, clearance: clearance, paused: false, reducedMotion: reducedMotion, groupTitles: groupTitles);
            await rendered.Task.WaitAsync(TimeSpan.FromSeconds(5));
        }
        finally
        {
            web.WebMessageReceived -= OnStateApplied;
        }

        if (protocol.InputClosed)
        {
            Close();
            return;
        }
        var target = TargetScreen ?? throw new InvalidOperationException("monitor_unavailable");
        attachedLayer = await DesktopLayer.AttachAsync(Handle, target.Bounds);
        isStarted = true;
        activeTheme = themeId;
        activeIntensity = intensity;
        activeClearance = clearance;
        activeGroupTitles = groupTitles;
        reducedMotionEnabled = reducedMotion;
        waitingForLayer = false;
        missingMonitorTicks = 0;
        EnsureBrowserSurface(forceRepaint: true);
        RefreshPlayback(manuallyPaused);
        shellWatch.Start();
        ReportPlayback();
        StartDesktopLayoutFeed();
    }

    /// <summary>Recupera o WebView2 no próprio host sempre que possível, para não reiniciar o processo e piscar a tela.</summary>
    /// <param name="sender">WebView2 que emitiu a notificação.</param>
    /// <param name="args">Classificação de falha fornecida pelo WebView2.</param>
    private void OnRendererProcessFailed(object? sender, CoreWebView2ProcessFailedEventArgs args)
    {
        if (!IsHandleCreated || IsDisposed) return;
        switch (args.ProcessFailedKind)
        {
            case CoreWebView2ProcessFailedKind.BrowserProcessExited:
                // Sem o processo do navegador não há o que recuperar aqui: o Core reinicia o host.
                BeginInvoke(new Action(() => EndWithError("renderer_unavailable")));
                break;
            case CoreWebView2ProcessFailedKind.RenderProcessExited:
            case CoreWebView2ProcessFailedKind.FrameRenderProcessExited:
                // A página caiu de verdade: recarrega só a cena, sem derrubar o host e a camada do desktop.
                BeginInvoke(new Action(() => _ = RecoverRendererAsync(reload: true)));
                break;
            case CoreWebView2ProcessFailedKind.RenderProcessUnresponsive:
                // Lentidão por carga alta (jogo, compilação) não é queda: o WebView2 volta sozinho.
                // Só desiste se a página continuar travada em eventos seguidos.
                BeginInvoke(new Action(OnRendererUnresponsive));
                break;
            case CoreWebView2ProcessFailedKind.GpuProcessExited:
                // O Chromium recria o processo de GPU sozinho; recarregar a página só entra se ela não responder.
                BeginInvoke(new Action(() => _ = RecoverRendererAsync(reload: false)));
                break;
        }
    }

    /// <summary>Tolera travadas curtas do renderizador e encerra só quando elas se repetem sem trégua.</summary>
    private void OnRendererUnresponsive()
    {
        if (!isStarted || IsDisposed) return;
        var now = DateTime.UtcNow;
        if ((now - unresponsiveWindowStart).TotalSeconds > 90)
        {
            unresponsiveWindowStart = now;
            unresponsiveCount = 0;
        }
        if (++unresponsiveCount >= 4)
            EndWithError("renderer_unavailable");
    }

    /// <summary>Restaura a superfície do wallpaper após queda de subprocesso do WebView2, recarregando a cena só se preciso.</summary>
    /// <param name="reload">Quando verdadeiro, recarrega a página de imediato; quando falso, tenta antes só recompor e reenviar o estado.</param>
    private async Task RecoverRendererAsync(bool reload)
    {
        if (!isStarted || IsDisposed || !IsHandleCreated || gpuRecovering) return;
        var now = DateTime.UtcNow;
        if ((now - gpuFailureWindowStart).TotalSeconds > 30)
        {
            gpuFailureWindowStart = now;
            gpuFailureCount = 0;
        }
        gpuFailureCount++;
        if (gpuFailureCount > 2)
        {
            EndWithError("renderer_unavailable");
            return;
        }

        await commandGate.WaitAsync();
        gpuRecovering = true;
        try
        {
            if (!isStarted || IsDisposed || !IsHandleCreated || browser.CoreWebView2 is not { } web) return;
            EnsureBrowserSurface(forceRepaint: true);

            // Recuperação suave: a página continua viva, então basta reenviar o estado e conferir que ela responde.
            if (!reload && await TryApplyStateAsync(web, TimeSpan.FromSeconds(3)))
            {
                EnsureBrowserSurface(forceRepaint: true);
                return;
            }

            var navigation = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            void OnNavigationCompleted(object? sender, CoreWebView2NavigationCompletedEventArgs args)
            {
                web.NavigationCompleted -= OnNavigationCompleted;
                navigation.TrySetResult(args.IsSuccess);
            }
            web.NavigationCompleted += OnNavigationCompleted;
            try
            {
                web.Reload();
                if (!await navigation.Task.WaitAsync(TimeSpan.FromSeconds(8)))
                {
                    EndWithError("renderer_unavailable");
                    return;
                }
            }
            finally
            {
                web.NavigationCompleted -= OnNavigationCompleted;
            }

            if (!await TryApplyStateAsync(web, TimeSpan.FromSeconds(5)))
            {
                EndWithError("renderer_unavailable");
                return;
            }
            EnsureBrowserSurface(forceRepaint: true);
            StartDesktopLayoutFeed();
        }
        catch (Exception exception) when (exception is not OutOfMemoryException and not StackOverflowException and not AccessViolationException)
        {
            EndWithError("renderer_unavailable");
        }
        finally
        {
            gpuRecovering = false;
            commandGate.Release();
        }
    }

    /// <summary>Reenvia o estado atual à página e espera a confirmação de que ela o aplicou.</summary>
    /// <param name="web">WebView2 que hospeda a cena.</param>
    /// <param name="timeout">Tempo máximo de espera pela confirmação.</param>
    /// <returns><c>true</c> se a página confirmou o estado; <c>false</c> se não respondeu a tempo.</returns>
    private async Task<bool> TryApplyStateAsync(CoreWebView2 web, TimeSpan timeout)
    {
        var rendered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        void OnStateApplied(object? sender, CoreWebView2WebMessageReceivedEventArgs args)
        {
            if (args.WebMessageAsJson == "\"tokibi-state-applied-v1\"") rendered.TrySetResult();
        }
        web.WebMessageReceived += OnStateApplied;
        try
        {
            qhdArtwork = null;
            PublishArtworkQuality();
            await PostStateAsync(
                themeId: activeTheme,
                intensity: activeIntensity,
                clearance: activeClearance,
                paused: animationPaused,
                reducedMotion: reducedMotionEnabled,
                groupTitles: activeGroupTitles);
            await rendered.Task.WaitAsync(timeout);
            return true;
        }
        catch (TimeoutException)
        {
            return false;
        }
        finally
        {
            web.WebMessageReceived -= OnStateApplied;
        }
    }

    /// <summary>Revalida posição, estilos e superfície do wallpaper, aguardando transições temporárias do Explorer.</summary>
    /// <param name="forceSurfaceRefresh">Quando verdadeiro, força recomposição do WebView2 após eventos do sistema.</param>
    private async Task RefreshDesktopAsync(bool forceSurfaceRefresh = false)
    {
        if (forceSurfaceRefresh)
            await commandGate.WaitAsync();
        else if (!commandGate.Wait(0))
            return;

        try
        {
            if (!isStarted || IsDisposed) return;
            if (!IsHandleCreated)
            {
                EndWithError("desktop_layer_lost");
                return;
            }

            var target = TargetScreen;
            if (target is null)
            {
                missingMonitorTicks++;
                waitingForLayer = true;
                RefreshPlayback(true);
                if (missingMonitorTicks >= 3)
                    EndWithError("monitor_unavailable");
                return;
            }
            missingMonitorTicks = 0;

            var repaired = false;
            if (attachedLayer is not null && !attachedLayer.Maintain(Handle, target.Bounds, out repaired))
                attachedLayer = null;

            if (attachedLayer is null)
            {
                try
                {
                    var hadIcons = latestIcons is not null;
                    attachedLayer = await DesktopLayer.AttachAsync(Handle, target.Bounds);
                    waitingForLayer = false;
                    dragTracker.Reset();
                    lastDrag = null;
                    StartDesktopLayoutFeed(resetCache: !hadIcons);
                }
                catch (Exception exception) when (exception is COMException or InvalidOperationException)
                {
                    // Em bloqueio de tela ou reinício do Explorer, aguarda a camada voltar antes de desistir.
                    waitingForLayer = true;
                    RefreshPlayback(true);
                    return;
                }
            }

            waitingForLayer = false;
            EnsureBrowserSurface(forceRepaint: forceSurfaceRefresh && !repaired);
            PublishArtworkQuality();
            RefreshPlayback(manuallyPaused);
            ReportPlayback();
        }
        catch (Exception exception) when (exception is not OutOfMemoryException and not StackOverflowException and not AccessViolationException)
        {
            // Transições do shell ou energia não devem encerrar o processo por exceção não tratada em evento.
        }
        finally
        {
            commandGate.Release();
        }
    }

    /// <summary>Garante que o controle WebView2 ocupe a janela visível e força recomposição DWM quando necessário.</summary>
    /// <param name="forceRepaint">Indica se a camada layered deve ser invalidada imediatamente após evento externo.</param>
    private void EnsureBrowserSurface(bool forceRepaint)
    {
        if (IsDisposed) return;
        if (!browser.Visible) browser.Visible = true;
        if (browser.Bounds != ClientRectangle) browser.Bounds = ClientRectangle;
        if (!forceRepaint || !IsHandleCreated) return;
        DesktopLayer.ForceLayeredRefresh(Handle);
    }

    /// <summary>Agenda na thread da UI a verificação imediata da camada do desktop.</summary>
    /// <param name="forceSurfaceRefresh">Indica se a superfície visual deve ser redesenhada após o evento.</param>
    private void ScheduleRefresh(bool forceSurfaceRefresh)
    {
        if (!IsHandleCreated || IsDisposed) return;
        try
        {
            BeginInvoke(new Action(() => _ = RefreshDesktopAsync(forceSurfaceRefresh)));
        }
        catch (InvalidOperationException)
        {
            // A janela está em encerramento.
        }
    }

    /// <summary>Reage a mudanças de resolução, escala ou reconexão de monitores.</summary>
    /// <param name="sender">Origem do evento do sistema.</param>
    /// <param name="args">Argumentos do evento de configuração de vídeo.</param>
    private void OnDisplaySettingsChanged(object? sender, EventArgs args) => ScheduleRefresh(forceSurfaceRefresh: true);

    /// <summary>Pausa na suspensão e revalida camada e superfície ao retomar energia.</summary>
    /// <param name="sender">Origem do evento do sistema.</param>
    /// <param name="args">Modo de transição de energia reportado pelo Windows.</param>
    private void OnPowerModeChanged(object? sender, PowerModeChangedEventArgs args)
    {
        if (!IsHandleCreated || IsDisposed) return;
        if (args.Mode == PowerModes.Suspend)
        {
            try
            {
                BeginInvoke(new Action(() =>
                {
                    if (isStarted && browser.CoreWebView2 is not null) RefreshPlayback(true);
                }));
            }
            catch (InvalidOperationException) { }
            return;
        }
        if (args.Mode == PowerModes.Resume)
            ScheduleRefresh(forceSurfaceRefresh: true);
    }

    /// <summary>Pausa no bloqueio da sessão e revalida a camada ao desbloquear a área de trabalho.</summary>
    /// <param name="sender">Origem do evento do sistema.</param>
    /// <param name="args">Motivo da mudança de sessão reportado pelo Windows.</param>
    private void OnSessionSwitch(object? sender, SessionSwitchEventArgs args)
    {
        if (!IsHandleCreated || IsDisposed) return;
        if (args.Reason is SessionSwitchReason.SessionLock or SessionSwitchReason.ConsoleDisconnect or SessionSwitchReason.RemoteDisconnect)
        {
            try
            {
                BeginInvoke(new Action(() =>
                {
                    if (isStarted && browser.CoreWebView2 is not null) RefreshPlayback(true);
                }));
            }
            catch (InvalidOperationException) { }
            return;
        }
        if (args.Reason is SessionSwitchReason.SessionUnlock or SessionSwitchReason.SessionLogon
            or SessionSwitchReason.ConsoleConnect or SessionSwitchReason.RemoteConnect)
            ScheduleRefresh(forceSurfaceRefresh: true);
    }

    /// <summary>Publica o estado e a qualidade da arte quando mudam, com base no monitor que hospeda a cena.</summary>
    private void ReportPlayback()
    {
        if (attachedLayer is not { } layer) return;

        var phase = manuallyPaused ? "paused" : "active";
        WallpaperDiagnostics? diagnostics = null;
        if (TargetScreen is { } screen)
        {
            var artwork = activeTheme is "lagoon" or "polar-village" or "natal-em-sao-paulo"
                ? (qhdArtwork == true ? "qhd" : "standard")
                : "procedural";
            diagnostics = new(screen.Bounds.Width, screen.Bounds.Height, artwork, animationPaused && !manuallyPaused);
        }

        var report = (phase, diagnostics);
        if (lastPlaybackReport == report) return;
        protocol.WriteWallpaperState(phase, layer.Mode, diagnostics);
        lastPlaybackReport = report;
    }

    /// <summary>Sincroniza o estado de pausa da cena com o bloqueio manual, espera da camada e cobertura do monitor.</summary>
    /// <param name="manualPause">Indica se a pausa manual ou temporária do host deve manter a cena parada.</param>
    private void RefreshPlayback(bool manualPause)
    {
        var covered = TargetScreen is { } screen && DesktopCoverage.IsCovered(screen);
        var shouldPause = manualPause || waitingForLayer || covered;
        if (animationPaused != shouldPause)
        {
            var core = browser.CoreWebView2 ?? throw new InvalidOperationException("renderer_unavailable");
            core.PostWebMessageAsJson(JsonSerializer.Serialize(new { type = "state", paused = shouldPause }));
            animationPaused = shouldPause;
            desktopLayoutTimer?.Change(shouldPause ? Timeout.Infinite : 250, shouldPause ? Timeout.Infinite : 900);
        }
        RefreshMemoryTarget(covered);
        RefreshDragWatch();
    }

    /// <summary>Pede ao WebView2 que devolva memória enquanto um jogo ou programa em tela cheia cobre o wallpaper.</summary>
    /// <param name="covered">Indica se o monitor do wallpaper está coberto agora.</param>
    private void RefreshMemoryTarget(bool covered)
    {
        coveredSince = covered ? coveredSince ?? DateTime.UtcNow : null;
        var reduce = coveredSince is { } since && DateTime.UtcNow - since >= MemoryRestDelay;
        if (reduce == memoryReduced || browser.CoreWebView2 is not { } core) return;
        memoryReduced = reduce;
        try
        {
            core.MemoryUsageTargetLevel = reduce ? CoreWebView2MemoryUsageTargetLevel.Low : CoreWebView2MemoryUsageTargetLevel.Normal;
        }
        catch (Exception exception) when (exception is COMException or InvalidOperationException or NotImplementedException)
        {
            // Um WebView2 antigo pode não ter esse controle; a cena continua só pausada.
        }
    }

    private void PublishArtworkQuality()
    {
        if (browser.CoreWebView2 is not { } core || TargetScreen is not { } monitor)
            return;

        // PerMonitorV2 gives us physical monitor pixels, independent of the Windows scale setting.
        var bounds = monitor.Bounds;
        var useQhd = bounds.Width > 1920 || bounds.Height > 1080;
        if (qhdArtwork == useQhd) return;

        core.PostWebMessageAsJson(JsonSerializer.Serialize(new { type = "artworkQuality", qhd = useQhd }));
        qhdArtwork = useQhd;
    }

    private async Task PostStateAsync(string? themeId = null, int? intensity = null, int? clearance = null, bool? paused = null, bool? reducedMotion = null, GroupTitleSnapshot[]? groupTitles = null)
    {
        if (browser.CoreWebView2 is null) throw new InvalidOperationException("renderer_unavailable");
        var titles = groupTitles?.Select(title => new { id = title.Id, x = title.X, y = title.Y, title = title.Title });
        var message = JsonSerializer.Serialize(new { type = "state", themeId, intensity, clearance, paused, reducedMotion, groupTitles = titles });
        browser.CoreWebView2.PostWebMessageAsJson(message);
        await Task.CompletedTask;
    }

    private void OnDesktopGroupsReport(object? sender, CoreWebView2WebMessageReceivedEventArgs args)
    {
        try
        {
            using var document = JsonDocument.Parse(args.WebMessageAsJson, new JsonDocumentOptions { MaxDepth = 4 });
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object ||
                !root.TryGetProperty("type", out var type) || type.ValueKind != JsonValueKind.String)
                return;
            if (type.GetString() == "desktopGroupsArea")
            {
                if (GroupArea.TryParseReport(root, out var areas, out var scale, out var full))
                    titleOverlay.Update(areas, scale, full);
                return;
            }
            if (type.GetString() == "groupTitleMove")
            {
                ForwardTitleMove(root);
                return;
            }
            if (type.GetString() != "desktopLayoutReport" ||
                !root.TryGetProperty("groups", out var groupsValue) || groupsValue.ValueKind != JsonValueKind.Array || groupsValue.GetArrayLength() > 32)
                return;

            var groups = new List<DesktopGroupSnapshot>(groupsValue.GetArrayLength());
            foreach (var entry in groupsValue.EnumerateArray())
            {
                if (entry.ValueKind != JsonValueKind.Object || entry.EnumerateObject().Count() != 4 ||
                    !entry.TryGetProperty("id", out var idValue) || idValue.ValueKind != JsonValueKind.String ||
                    !entry.TryGetProperty("x", out var xValue) || !xValue.TryGetDouble(out var x) || !double.IsFinite(x) || x is < 0 or > 1 ||
                    !entry.TryGetProperty("y", out var yValue) || !yValue.TryGetDouble(out var y) || !double.IsFinite(y) || y is < 0 or > 1 ||
                    !entry.TryGetProperty("count", out var countValue) || !countValue.TryGetInt32(out var iconCount) || iconCount is < 2 or > 512)
                    return;

                var id = idValue.GetString()!;
                if (id.Length is 0 or > 64) return;
                groups.Add(new DesktopGroupSnapshot(id, x, y, iconCount));
            }

            protocol.WriteDesktopLayout(groups);
        }
        catch (JsonException)
        {
            // Ignore malformed renderer reports; the desktop wallpaper remains active.
        }
        catch (InvalidOperationException)
        {
            // WebView2 may reject a property read when its message is not an object.
        }
    }

    /// <summary>Valida e repassa ao Core o nome que acompanhou um grupo cujos ícones mudaram.</summary>
    /// <param name="root">Mensagem do renderizador com a composição anterior e a atual.</param>
    private void ForwardTitleMove(JsonElement root)
    {
        if (!GroupArea.TryReadIdentity(root, "from", out var previousId) || !GroupArea.TryReadIdentity(root, "id", out var id) ||
            !GroupArea.TryReadUnit(root, "x", out var x) || !GroupArea.TryReadUnit(root, "y", out var y) ||
            !GroupArea.TryReadTitle(root, "title", out var title) || title.Length == 0)
            return;
        protocol.WriteGroupTitle(id, x, y, title, previousId);
    }

    /// <summary>Inicia ou reinicia a leitura periódica da posição dos ícones na área de trabalho.</summary>
    /// <param name="resetCache">Quando verdadeiro, limpa o último layout serializado para forçar o próximo envio.</param>
    private void StartDesktopLayoutFeed(bool resetCache = true)
    {
        desktopLayoutTimer?.Dispose();
        if (resetCache)
            lastDesktopLayout = null;
        desktopLayoutTimer = new System.Threading.Timer(
            _ => PublishDesktopLayout(), null,
            animationPaused ? Timeout.Infinite : 0, animationPaused ? Timeout.Infinite : 900);
    }

    /// <summary>Limita a projeção do arraste às cenas com terreno reativo e descarta o arraste ao desativá-la.</summary>
    private void RefreshDragWatch()
    {
        dragWatch.Enabled = isStarted && activeTheme is ("lagoon" or "polar-village" or "natal-em-sao-paulo")
            && !animationPaused && !reducedMotionEnabled;
        if (dragWatch.Enabled) return;
        dragTracker.Reset();
        lastDrag = null;
    }

    private void PublishDragPreview()
    {
        if (latestIcons is not { } layout || attachedLayer is not { } layer || browser.CoreWebView2 is not { } core)
            return;

        var next = dragTracker.Sample(layout.Icons, layout.Monitor, layer.IconViewHandle);
        if (next == lastDrag) return;
        var finished = lastDrag is not null && next is null;
        var preview = next is null ? null : new { x = next.X, y = next.Y, dx = next.DX, dy = next.DY, ids = next.SelectedIds };
        try
        {
            core.PostWebMessageAsJson(JsonSerializer.Serialize(new { type = "desktopDrag", preview }));
            lastDrag = next;
            if (finished) desktopLayoutTimer?.Change(65, 900);
        }
        catch (Exception exception) when (exception is COMException or InvalidOperationException)
        {
            // The desktop or renderer can disappear during a drag.
        }
    }

    private void PublishDesktopLayout()
    {
        if (!isStarted || Interlocked.Exchange(ref layoutReadActive, 1) != 0)
            return;

        try
        {
            if (attachedLayer is null || TargetScreen is not { } screen)
                return;

            var monitor = screen.Bounds;
            var icons = DesktopIconLayout.Capture(attachedLayer.IconViewHandle, monitor);
            if (icons is null)
                return;
            var message = JsonSerializer.Serialize(new { type = "desktopLayout", width = monitor.Width, height = monitor.Height, icons });
            if (message == lastDesktopLayout)
                return;

            if (!IsHandleCreated || IsDisposed)
                return;

            BeginInvoke(new Action(() =>
            {
                try
                {
                    if (isStarted && !animationPaused && browser.CoreWebView2 is { } core)
                    {
                        latestIcons = (monitor, icons);
                        core.PostWebMessageAsJson(message);
                        lastDesktopLayout = message;
                    }
                }
                catch (Exception exception) when (exception is COMException or InvalidOperationException)
                {
                    // The renderer can close between the accessibility snapshot and UI dispatch.
                }
            }));
        }
        catch (InvalidOperationException)
        {
            // The host may be closing while a background snapshot completes.
        }
        catch (COMException)
        {
            // Accessibility can briefly disconnect while Explorer rebuilds its view.
        }
        catch (Exception exception) when (exception is not OutOfMemoryException and not StackOverflowException and not AccessViolationException)
        {
            // Layout is optional; an unexpected provider failure must not terminate the wallpaper host.
            desktopLayoutTimer?.Change(Timeout.Infinite, Timeout.Infinite);
        }
        finally
        {
            Interlocked.Exchange(ref layoutReadActive, 0);
        }
    }

    private async Task StopWallpaperAsync()
    {
        shellWatch.Stop();
        dragWatch.Stop();
        titleOverlay.Clear();
        desktopLayoutTimer?.Dispose();
        desktopLayoutTimer = null;
        if (!isStarted) return;
        try
        {
            await PostStateAsync(paused: true);
        }
        catch (InvalidOperationException)
        {
            // O WebView pode já estar indisponível durante o encerramento do processo.
        }

        browser.CoreWebView2?.Stop();
        browser.Dispose();
        isStarted = false;
        attachedLayer = null;
        lastDesktopLayout = null;
        Hide();
    }

    /// <summary>Informa uma falha terminal do auxiliar para que o Core possa decidir se deve recuperá-lo.</summary>
    /// <param name="code">Código fixo de falha da camada, do monitor ou do WebView2.</param>
    private void EndWithError(string code)
    {
        if (IsDisposed || Disposing) return;
        protocol.Fail(0, code);
        Close();
    }

    private void EnsureStarted()
    {
        if (!isStarted) throw new InvalidOperationException("wallpaper_not_started");
    }

    private static string ErrorCode(Exception exception)
    {
        if (exception is TimeoutException) return "renderer_timeout";
        if (exception is InvalidOperationException invalid && new[]
            {
                "already_started", "desktop_shell_unavailable", "desktop_layer_unavailable",
                "desktop_attach_failed", "desktop_position_failed", "monitor_unavailable", "host_already_running",
                "renderer_navigation_failed", "renderer_unavailable", "wallpaper_not_started",
            }.Contains(invalid.Message, StringComparer.Ordinal))
            return invalid.Message;
        return "host_operation_failed";
    }
}
