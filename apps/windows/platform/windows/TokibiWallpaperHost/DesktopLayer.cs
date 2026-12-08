using System.Runtime.InteropServices;

namespace TokibiWallpaperHost;

internal sealed class DesktopLayer
{
    private const uint DesktopWorkerMessage = 0x052C;
    private const uint NoSize = 0x0001;
    private const uint NoMove = 0x0002;
    private const uint NoZOrder = 0x0004;
    private const uint NoRedraw = 0x0008;
    private const uint NoActivate = 0x0010;
    private const uint FrameChanged = 0x0020;
    private const uint ShowWindow = 0x0040;
    private const uint PreviousWindow = 3;
    private const uint NextWindow = 2;
    private const int WindowStyle = -16;
    private const int ExtendedStyle = -20;
    private const long Child = 0x40000000;
    private const long Popup = 0x80000000;
    private const long VisibleStyle = 0x10000000;
    private const long NoActivateStyle = 0x08000000;
    private const long ToolWindow = 0x00000080;
    private const long Layered = 0x00080000;
    private const long Transparent = 0x00000020;
    private const long RequiredExStyles = NoActivateStyle | ToolWindow | Layered | Transparent;
    private const uint LwaAlpha = 2;
    private const uint RdwInvalidate = 0x0001;
    private const uint RdwAllChildren = 0x0080;
    private const uint RdwUpdateNow = 0x0100;

    private readonly IntPtr parent;
    private readonly IntPtr progman;
    private readonly IntPtr iconLayer;
    private readonly IntPtr backgroundWorker;
    public IntPtr IconViewHandle { get; }

    /// <summary>Registra a topologia encontrada para detectar trocas de camada sem depender da destruição dos HWNDs antigos.</summary>
    /// <param name="progman">Janela Program Manager do Explorer atual.</param>
    /// <param name="worker">Worker de fundo escolhido pelo Explorer, também usado como pai no desktop clássico.</param>
    /// <param name="iconLayer">Vista de ícones filha de Progman, ou zero no desktop clássico.</param>
    /// <param name="iconView">Vista efetiva de ícones nos dois modos.</param>
    private DesktopLayer(IntPtr progman, IntPtr worker, IntPtr iconLayer, IntPtr iconView)
    {
        this.progman = progman;
        backgroundWorker = worker;
        parent = iconLayer == IntPtr.Zero ? worker : progman;
        this.iconLayer = iconLayer;
        IconViewHandle = iconView;
    }

    public string Mode => iconLayer == IntPtr.Zero ? "workerw" : "progman";

    public static async Task<DesktopLayer> AttachAsync(IntPtr wallpaperWindow, Rectangle bounds)
    {
        // Os hosts de monitores diferentes compartilham a mesma camada do Explorer.
        using var attachLock = new Mutex(false, @"Local\TokibiDesktop.DesktopLayer.Attach");
        for (var attempt = 0; attempt < 60; attempt++)
        {
            if (TryEnter(attachLock))
            {
                try
                {
                    return await AttachToExplorerAsync(wallpaperWindow, bounds);
                }
                finally
                {
                    attachLock.ReleaseMutex();
                }
            }
            await Task.Delay(50);
        }
        throw new InvalidOperationException("desktop_attach_failed");
    }

    private static bool TryEnter(Mutex attachLock)
    {
        try
        {
            return attachLock.WaitOne(0);
        }
        catch (AbandonedMutexException)
        {
            return true;
        }
    }

    /// <summary>Localiza a camada do Explorer, vincula a janela do wallpaper como filha e aplica estilos de camada.</summary>
    /// <param name="wallpaperWindow">Janela nativa do host a ser posicionada atrás dos ícones do desktop.</param>
    /// <param name="bounds">Retângulo físico do monitor alvo em coordenadas da tela.</param>
    private static async Task<DesktopLayer> AttachToExplorerAsync(IntPtr wallpaperWindow, Rectangle bounds)
    {
        var progman = FindWindow("Progman", null);
        if (progman == IntPtr.Zero) throw new InvalidOperationException("desktop_shell_unavailable");

        var icons = FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
        var (worker, iconView) = FindWorker(progman, icons);
        if (worker == IntPtr.Zero || (icons != IntPtr.Zero && !HasVisibleStyle(worker)))
        {
            _ = SendMessageTimeout(progman, DesktopWorkerMessage, new IntPtr(0xD), new IntPtr(1), 0x0002, 1000, out _);
            // Aguarda até 1 segundo para o Explorer criar ou exibir o WorkerW de fundo após a mensagem 0x052C.
            for (var attempt = 0; attempt < 10 && (worker == IntPtr.Zero || (icons != IntPtr.Zero && !HasVisibleStyle(worker))); attempt++)
            {
                await Task.Delay(100);
                icons = FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
                (worker, iconView) = FindWorker(progman, icons);
            }
        }

        if (worker == IntPtr.Zero) throw new InvalidOperationException("desktop_layer_unavailable");
        var layer = new DesktopLayer(progman, worker, icons, iconView);

        // A layered transparent child lets input reach the Explorer outside and over icons.
        ApplyLayerStyles(wallpaperWindow);
        _ = SetParent(wallpaperWindow, layer.parent);
        if (GetParent(wallpaperWindow) != layer.parent)
            throw new InvalidOperationException("desktop_attach_failed");
        // Reaplica os atributos após SetParent para garantir a composição DWM da janela filha no Progman.
        ApplyLayerStyles(wallpaperWindow);
        if (!layer.Maintain(wallpaperWindow, bounds, out _))
            throw new InvalidOperationException("desktop_position_failed");
        return layer;
    }

    /// <summary>Confere a camada e restaura apenas estilos, opacidade, geometria ou ordem Z que realmente divergiram.</summary>
    /// <param name="wallpaperWindow">Janela nativa do wallpaper já vinculada a esta camada.</param>
    /// <param name="bounds">Limites físicos atuais do monitor em pixels da tela.</param>
    /// <param name="repaired">Saída indicando se visibilidade, camada layered ou geometria precisaram ser recomposicionados.</param>
    /// <returns><c>true</c> se a camada do Explorer continua válida e a janela está íntegra; <c>false</c> se exigir novo vínculo.</returns>
    public bool Maintain(IntPtr wallpaperWindow, Rectangle bounds, out bool repaired)
    {
        repaired = false;
        if (!IsWindow(parent) || GetParent(wallpaperWindow) != parent) return false;
        if (iconLayer != IntPtr.Zero && GetParent(iconLayer) != parent) return false;
        if (!IsCurrentExplorerLayer()) return false;

        var stylesOk = HasRequiredStyles(wallpaperWindow);
        var alphaOk = HasOpaqueLayerAlpha(wallpaperWindow);
        var boundsOk = IsAtMonitorBounds(wallpaperWindow, bounds);
        var orderOk = IsBetweenDesktopLayers(wallpaperWindow);
        if (stylesOk && alphaOk && boundsOk && orderOk)
            return true;

        var wasVisible = HasVisibleStyle(wallpaperWindow);
        var wasLayered = (GetWindowLongPtr(wallpaperWindow, ExtendedStyle).ToInt64() & Layered) != 0;
        if (!stylesOk || !alphaOk)
            ApplyLayerStyles(wallpaperWindow);

        if (!boundsOk || !orderOk || !stylesOk)
        {
            var origin = new NativePoint { X = bounds.X, Y = bounds.Y };
            if (!ScreenToClient(parent, ref origin)) return false;
            var flags = NoActivate | NoRedraw;
            if (boundsOk) flags |= NoMove | NoSize;
            if (orderOk) flags |= NoZOrder;
            if (!wasVisible) flags |= ShowWindow;
            if (!stylesOk) flags |= FrameChanged;
            if (!SetWindowPos(wallpaperWindow, orderOk ? IntPtr.Zero : iconLayer, origin.X, origin.Y, bounds.Width, bounds.Height, flags))
                return false;
        }

        // Só força redesenho layered quando visibilidade, geometria ou composição layered sofreram perda real.
        repaired = !wasVisible || !wasLayered || !alphaOk || !boundsOk;
        if (repaired)
            ForceLayeredRefresh(wallpaperWindow);

        return HasRequiredStyles(wallpaperWindow) && HasOpaqueLayerAlpha(wallpaperWindow) &&
            IsAtMonitorBounds(wallpaperWindow, bounds) && IsBetweenDesktopLayers(wallpaperWindow);
    }

    /// <summary>Reaplica opacidade layered total e solicita invalidação leve quando a composição precisa ser refeita.</summary>
    /// <param name="wallpaperWindow">Janela nativa do wallpaper cujo conteúdo deve ser recomposicionado.</param>
    public static void ForceLayeredRefresh(IntPtr wallpaperWindow)
    {
        if (!IsWindow(wallpaperWindow)) return;
        _ = SetLayeredWindowAttributes(wallpaperWindow, 0, 255, LwaAlpha);
        _ = RedrawWindow(wallpaperWindow, IntPtr.Zero, IntPtr.Zero, RdwInvalidate | RdwAllChildren);
    }

    /// <summary>Aplica os estilos Win32 de janela filha transparente a cliques e opacidade layered.</summary>
    /// <param name="wallpaperWindow">Janela nativa do host a configurar antes ou após o vínculo com o Explorer.</param>
    private static void ApplyLayerStyles(IntPtr wallpaperWindow)
    {
        ChangeStyle(wallpaperWindow, WindowStyle, Child, Popup);
        ChangeStyle(wallpaperWindow, ExtendedStyle, RequiredExStyles, 0);
        if (!SetLayeredWindowAttributes(wallpaperWindow, 0, 255, LwaAlpha))
            throw new InvalidOperationException("desktop_attach_failed");
    }

    /// <summary>Verifica se a janela preserva WS_CHILD, WS_VISIBLE, ausência de WS_POPUP e estilos estendidos exigidos.</summary>
    /// <param name="window">Janela nativa do wallpaper consultada.</param>
    private static bool HasRequiredStyles(IntPtr window)
    {
        var style = GetWindowLongPtr(window, WindowStyle).ToInt64();
        var exStyle = GetWindowLongPtr(window, ExtendedStyle).ToInt64();
        return (style & Child) != 0 && (style & Popup) == 0 && (style & VisibleStyle) != 0 &&
            (exStyle & RequiredExStyles) == RequiredExStyles;
    }

    /// <summary>Confirma que o DWM mantém a configuração layered com alfa 255 na janela filha.</summary>
    /// <param name="window">Janela nativa do wallpaper consultada.</param>
    private static bool HasOpaqueLayerAlpha(IntPtr window) =>
        GetLayeredWindowAttributes(window, out _, out var alpha, out var flags) &&
        (flags & LwaAlpha) != 0 && alpha == 255;

    /// <summary>Confere a topologia atual, inclusive quando o Explorer mantém vivas as janelas da camada anterior.</summary>
    private bool IsCurrentExplorerLayer()
    {
        if (FindWindow("Progman", null) != progman) return false;
        var icons = FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
        if (icons != iconLayer) return false;
        var (worker, iconView) = FindWorker(progman, icons);
        return worker == backgroundWorker && iconView == IconViewHandle;
    }

    /// <summary>Compara o retângulo real, pois o Explorer pode mover a janela sem mudar os limites do monitor.</summary>
    /// <param name="window">Janela nativa do wallpaper para consultar.</param>
    /// <param name="bounds">Retângulo físico esperado em coordenadas da tela.</param>
    private static bool IsAtMonitorBounds(IntPtr window, Rectangle bounds)
    {
        return GetWindowRect(window, out var actual) &&
            actual.Left == bounds.Left && actual.Top == bounds.Top &&
            actual.Right == bounds.Right && actual.Bottom == bounds.Bottom;
    }

    /// <summary>Confere o estado próprio da janela mesmo enquanto o Explorer oculta o pai.</summary>
    /// <param name="window">Janela nativa do wallpaper cujo estilo deve permanecer visível.</param>
    private static bool HasVisibleStyle(IntPtr window) =>
        (GetWindowLongPtr(window, WindowStyle).ToInt64() & VisibleStyle) != 0;

    /// <summary>No desktop elevado, evita que o wallpaper fique abaixo do WorkerW de fundo ou acima dos ícones.</summary>
    /// <param name="wallpaperWindow">Janela nativa do wallpaper entre as duas camadas do Explorer.</param>
    private bool IsBetweenDesktopLayers(IntPtr wallpaperWindow)
    {
        if (iconLayer == IntPtr.Zero) return true;
        if (!IsBelowIcons(wallpaperWindow)) return false;
        // Percorre os irmãos abaixo do wallpaper até encontrar o fundo ou chegar ao fim da pilha.
        for (var window = GetWindow(wallpaperWindow, NextWindow); window != IntPtr.Zero;
             window = GetWindow(window, NextWindow))
        {
            if (window == backgroundWorker) return true;
        }
        return false;
    }

    private bool IsBelowIcons(IntPtr wallpaperWindow)
    {
        if (iconLayer == IntPtr.Zero) return true;
        for (var window = GetWindow(wallpaperWindow, PreviousWindow); window != IntPtr.Zero;
             window = GetWindow(window, PreviousWindow))
        {
            if (window == iconLayer) return true;
        }
        return false;
    }

    private static (IntPtr Worker, IntPtr IconView) FindWorker(IntPtr progman, IntPtr icons)
    {
        _ = GetWindowThreadProcessId(progman, out var shellPid);
        if (shellPid == 0) return (IntPtr.Zero, IntPtr.Zero);
        if (icons != IntPtr.Zero)
        {
            // Raised desktop. The background worker must be below the icon view.
            return (FindExplorerWorker(progman, icons, shellPid), icons);
        }

        IntPtr worker = IntPtr.Zero;
        IntPtr iconView = IntPtr.Zero;
        _ = EnumWindows((candidate, context) =>
        {
            _ = GetWindowThreadProcessId(candidate, out var ownerPid);
            if (ownerPid != shellPid)
                return true;
            var candidateIconView = FindWindowEx(candidate, IntPtr.Zero, "SHELLDLL_DefView", null);
            if (candidateIconView == IntPtr.Zero)
                return true;
            worker = FindExplorerWorker(IntPtr.Zero, candidate, shellPid);
            if (worker != IntPtr.Zero) iconView = candidateIconView;
            return worker == IntPtr.Zero;
        }, IntPtr.Zero);
        return (worker, iconView);
    }

    private static IntPtr FindExplorerWorker(IntPtr parent, IntPtr after, uint shellPid)
    {
        for (var worker = FindWindowEx(parent, after, "WorkerW", null); worker != IntPtr.Zero;
             worker = FindWindowEx(parent, worker, "WorkerW", null))
        {
            _ = GetWindowThreadProcessId(worker, out var ownerPid);
            if (ownerPid == shellPid && FindWindowEx(worker, IntPtr.Zero, "SHELLDLL_DefView", null) == IntPtr.Zero)
                return worker;
        }
        return IntPtr.Zero;
    }

    private static void ChangeStyle(IntPtr window, int index, long add, long remove)
    {
        var style = GetWindowLongPtr(window, index).ToInt64();
        Marshal.SetLastPInvokeError(0);
        if (SetWindowLongPtr(window, index, new IntPtr((style | add) & ~remove)) == IntPtr.Zero
            && Marshal.GetLastPInvokeError() != 0)
            throw new InvalidOperationException("desktop_attach_failed");
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct NativePoint { public int X; public int Y; }

    [StructLayout(LayoutKind.Sequential)]
    private struct NativeRect { public int Left; public int Top; public int Right; public int Bottom; }

    private delegate bool EnumWindowsCallback(IntPtr window, IntPtr context);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindow(string? className, string? windowName);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string? className, string? windowName);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool EnumWindows(EnumWindowsCallback callback, IntPtr context);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);

    [DllImport("user32.dll")]
    private static extern IntPtr SendMessageTimeout(IntPtr window, uint message, IntPtr wParam, IntPtr lParam, uint flags, uint timeout, out IntPtr result);

    [DllImport("user32.dll")]
    private static extern IntPtr SetParent(IntPtr child, IntPtr parent);

    [DllImport("user32.dll")]
    private static extern IntPtr GetParent(IntPtr window);

    [DllImport("user32.dll")]
    private static extern IntPtr GetWindow(IntPtr window, uint command);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool IsWindow(IntPtr window);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetWindowRect(IntPtr window, out NativeRect bounds);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool ScreenToClient(IntPtr window, ref NativePoint point);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetLayeredWindowAttributes(IntPtr window, uint colorKey, byte alpha, uint flags);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetLayeredWindowAttributes(IntPtr window, out uint colorKey, out byte alpha, out uint flags);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool RedrawWindow(IntPtr window, IntPtr rectUpdate, IntPtr regionUpdate, uint flags);

    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW", SetLastError = true)]
    private static extern IntPtr GetWindowLongPtr(IntPtr window, int index);

    [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW", SetLastError = true)]
    private static extern IntPtr SetWindowLongPtr(IntPtr window, int index, IntPtr value);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetWindowPos(IntPtr window, IntPtr insertAfter, int x, int y, int width, int height, uint flags);
}
