using System.Runtime.InteropServices;

namespace TokibiWallpaperHost;

internal sealed class DesktopLayer
{
    private const uint DesktopWorkerMessage = 0x052C;
    private const uint NoActivate = 0x0010;
    private const uint FrameChanged = 0x0020;
    private const uint ShowWindow = 0x0040;
    private const uint PreviousWindow = 3;
    private const int WindowStyle = -16;
    private const int ExtendedStyle = -20;
    private const long Child = 0x40000000;
    private const long Popup = 0x80000000;
    private const long NoActivateStyle = 0x08000000;
    private const long ToolWindow = 0x00000080;
    private const long Layered = 0x00080000;
    private const long Transparent = 0x00000020;

    private readonly IntPtr parent;
    private readonly IntPtr iconLayer;
    public IntPtr IconViewHandle { get; }
    private Rectangle? positionedBounds;

    private DesktopLayer(IntPtr parent, IntPtr iconLayer, IntPtr iconView)
    {
        this.parent = parent;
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

    private static async Task<DesktopLayer> AttachToExplorerAsync(IntPtr wallpaperWindow, Rectangle bounds)
    {
        var progman = FindWindow("Progman", null);
        if (progman == IntPtr.Zero) throw new InvalidOperationException("desktop_shell_unavailable");

        var icons = FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
        var (worker, iconView) = FindWorker(progman, icons);
        if (worker == IntPtr.Zero)
        {
            _ = SendMessageTimeout(progman, DesktopWorkerMessage, new IntPtr(0xD), new IntPtr(1), 0x0002, 1000, out _);
            for (var attempt = 0; attempt < 10 && worker == IntPtr.Zero; attempt++)
            {
                await Task.Delay(100);
                icons = FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
                (worker, iconView) = FindWorker(progman, icons);
            }
        }

        if (worker == IntPtr.Zero) throw new InvalidOperationException("desktop_layer_unavailable");
        var layer = new DesktopLayer(icons == IntPtr.Zero ? worker : progman, icons, iconView);

        // A layered transparent child lets input reach the Explorer outside and over icons.
        ChangeStyle(wallpaperWindow, WindowStyle, Child, Popup);
        ChangeStyle(wallpaperWindow, ExtendedStyle, NoActivateStyle | ToolWindow | Layered | Transparent, 0);
        if (!SetLayeredWindowAttributes(wallpaperWindow, 0, 255, 2))
            throw new InvalidOperationException("desktop_attach_failed");
        _ = SetParent(wallpaperWindow, layer.parent);
        if (GetParent(wallpaperWindow) != layer.parent)
            throw new InvalidOperationException("desktop_attach_failed");
        if (!layer.Maintain(wallpaperWindow, bounds))
            throw new InvalidOperationException("desktop_position_failed");
        return layer;
    }

    public bool Maintain(IntPtr wallpaperWindow, Rectangle bounds)
    {
        if (!IsWindow(parent) || GetParent(wallpaperWindow) != parent) return false;
        if (iconLayer != IntPtr.Zero && GetParent(iconLayer) != parent) return false;
        if (positionedBounds == bounds && IsBelowIcons(wallpaperWindow)) return true;

        var origin = new NativePoint { X = bounds.X, Y = bounds.Y };
        if (!ScreenToClient(parent, ref origin)) return false;
        if (!SetWindowPos(wallpaperWindow, iconLayer, origin.X, origin.Y, bounds.Width, bounds.Height,
                NoActivate | ShowWindow | FrameChanged)) return false;
        if (!IsBelowIcons(wallpaperWindow)) return false;
        positionedBounds = bounds;
        return true;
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
    private static extern bool ScreenToClient(IntPtr window, ref NativePoint point);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetLayeredWindowAttributes(IntPtr window, uint colorKey, byte alpha, uint flags);

    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW", SetLastError = true)]
    private static extern IntPtr GetWindowLongPtr(IntPtr window, int index);

    [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW", SetLastError = true)]
    private static extern IntPtr SetWindowLongPtr(IntPtr window, int index, IntPtr value);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetWindowPos(IntPtr window, IntPtr insertAfter, int x, int y, int width, int height, uint flags);
}
