using System.Text.Json;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace TokibiWallpaperHost;

internal sealed class WallpaperWindow : Form
{
    private const string SceneHost = "tokibi-wallpaper.local";
    private const string SceneUri = "https://" + SceneHost + "/wallpaper.html";
    private readonly JsonLineProtocol protocol;
    private readonly WebView2 browser = new() { Dock = DockStyle.Fill, Visible = false };
    private readonly SemaphoreSlim commandGate = new(1, 1);
    private readonly System.Windows.Forms.Timer shellWatch = new() { Interval = 1200 };
    private readonly System.Windows.Forms.Timer dragWatch = new() { Interval = 42 };
    private readonly DesktopDragPreview dragTracker = new();
    private System.Threading.Timer? desktopLayoutTimer;
    private string? lastDesktopLayout;
    private int layoutReadActive;
    private bool isStarted;
    private bool? qhdArtwork;
    private DesktopLayer? attachedLayer;
    private (Rectangle Monitor, IReadOnlyList<DesktopIconBounds> Icons)? latestIcons;
    private DragProjection? lastDrag;
    private string? activeTheme;
    private bool manuallyPaused;
    private bool animationPaused;
    private bool reducedMotionEnabled;

    public WallpaperWindow(JsonLineProtocol protocol)
    {
        this.protocol = protocol;
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        Bounds = new Rectangle(-32000, -32000, 1, 1);
        Controls.Add(browser);
        shellWatch.Tick += (_, _) => RefreshDesktop();
        dragWatch.Tick += (_, _) => PublishDragPreview();
        FormClosed += (_, _) =>
        {
            shellWatch.Dispose();
            dragWatch.Dispose();
            desktopLayoutTimer?.Dispose();
            if (browser.CoreWebView2 is { } core)
                core.WebMessageReceived -= OnDesktopGroupsReport;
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
                        await StartWallpaperAsync(command.ThemeId!, command.Intensity!.Value, command.Clearance!.Value, command.ReducedMotion ?? false, command.GroupTitles ?? []);
                        break;
                    case "setTheme":
                        EnsureStarted();
                        await PostStateAsync(themeId: command.ThemeId);
                        activeTheme = command.ThemeId;
                        RefreshDragWatch();
                        break;
                    case "setIntensity":
                        EnsureStarted();
                        await PostStateAsync(intensity: command.Intensity);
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
                        break;
                    case "setGroupTitles":
                        EnsureStarted();
                        await PostStateAsync(groupTitles: command.GroupTitles ?? []);
                        break;
                    case "pause":
                        EnsureStarted();
                        RefreshPlayback(true);
                        manuallyPaused = true;
                        protocol.WriteWallpaperState("paused", attachedLayer?.Mode);
                        break;
                    case "resume":
                        EnsureStarted();
                        RefreshPlayback(false);
                        manuallyPaused = false;
                        protocol.WriteWallpaperState("active", attachedLayer?.Mode);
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
        browser.CoreWebView2.ProcessFailed += (_, _) => EndWithError("renderer_unavailable");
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
        attachedLayer = await DesktopLayer.AttachAsync(Handle);
        isStarted = true;
        activeTheme = themeId;
        reducedMotionEnabled = reducedMotion;
        RefreshPlayback(manuallyPaused);
        shellWatch.Start();
        protocol.WriteWallpaperState("active", attachedLayer.Mode);
        StartDesktopLayoutFeed();
    }

    private void RefreshDesktop()
    {
        if (attachedLayer is null) return;
        if (!IsHandleCreated || !attachedLayer.Maintain(Handle))
        {
            EndWithError("desktop_layer_lost");
            return;
        }

        try
        {
            PublishArtworkQuality();
            RefreshPlayback(manuallyPaused);
        }
        catch (Exception exception) when (exception is COMException or InvalidOperationException)
        {
            // Retry on the next refresh if the WebView2 controller was temporarily unavailable.
        }
    }

    private void RefreshPlayback(bool manualPause)
    {
        var shouldPause = manualPause || (Screen.PrimaryScreen is { } screen && DesktopCoverage.IsCovered(screen));
        if (animationPaused != shouldPause)
        {
            var core = browser.CoreWebView2 ?? throw new InvalidOperationException("renderer_unavailable");
            core.PostWebMessageAsJson(JsonSerializer.Serialize(new { type = "state", paused = shouldPause }));
            animationPaused = shouldPause;
            desktopLayoutTimer?.Change(shouldPause ? Timeout.Infinite : 0, shouldPause ? Timeout.Infinite : 900);
        }
        RefreshDragWatch();
    }

    private void PublishArtworkQuality()
    {
        if (browser.CoreWebView2 is not { } core || Screen.PrimaryScreen is not { } monitor)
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
        var titles = groupTitles?.Select(title => new { x = title.X, y = title.Y, title = title.Title });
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
                !root.TryGetProperty("type", out var type) || type.ValueKind != JsonValueKind.String || type.GetString() != "desktopLayoutReport" ||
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

    private void StartDesktopLayoutFeed()
    {
        desktopLayoutTimer?.Dispose();
        lastDesktopLayout = null;
        desktopLayoutTimer = new System.Threading.Timer(
            _ => PublishDesktopLayout(), null,
            animationPaused ? Timeout.Infinite : 0, animationPaused ? Timeout.Infinite : 900);
    }

    private void RefreshDragWatch()
    {
        dragWatch.Enabled = isStarted && activeTheme is ("sanctuary" or "cloister" or "lagoon") && !animationPaused && !reducedMotionEnabled;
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
        var preview = next is null ? null : new { x = next.X, y = next.Y, dx = next.DX, dy = next.DY };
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
            if (attachedLayer is null || Screen.PrimaryScreen is not { } screen)
                return;

            var monitor = screen.Bounds;
            var icons = DesktopIconLayout.Capture(attachedLayer.IconViewHandle, monitor);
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

    private void EndWithError(string code)
    {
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
                "desktop_attach_failed", "desktop_position_failed", "primary_monitor_unavailable",
                "renderer_navigation_failed", "renderer_unavailable", "wallpaper_not_started",
            }.Contains(invalid.Message, StringComparer.Ordinal))
            return invalid.Message;
        return "host_operation_failed";
    }
}
