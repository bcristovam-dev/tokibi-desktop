using System.Runtime.InteropServices;
using System.Text;

namespace TokibiWallpaperHost;

/// <summary>Detecta se alguma janela ativa visível e não oculta pelo DWM cobre o monitor do wallpaper.</summary>
internal static class DesktopCoverage
{
    private const uint ExtendedFrameBounds = 9;
    private const uint DwmCloaked = 14;
    private const int EdgeTolerance = 2;

    /// <summary>Verifica se a janela em primeiro plano visível cobre toda a tela ou área útil maximizada do monitor.</summary>
    /// <param name="screen">Monitor monitorado pelo host de wallpaper cuja cobertura será testada.</param>
    /// <returns><c>true</c> quando há uma janela visível em primeiro plano cobrindo o monitor.</returns>
    public static bool IsCovered(Screen screen)
    {
        var window = GetForegroundWindow();
        if (window == IntPtr.Zero || window == GetShellWindow() || !IsWindowVisible(window) || IsIconic(window))
            return false;

        if (DwmGetWindowAttribute(window, DwmCloaked, out int cloaked, sizeof(int)) == 0 && cloaked != 0)
            return false;

        var windowClass = new StringBuilder(64);
        _ = GetClassName(window, windowClass, windowClass.Capacity);
        if (windowClass.ToString() is "Progman" or "WorkerW" or "Shell_TrayWnd" or "Shell_SecondaryTrayWnd")
            return false;

        if (DwmGetWindowAttribute(window, ExtendedFrameBounds, out NativeRect frame, Marshal.SizeOf<NativeRect>()) != 0 &&
            !GetWindowRect(window, out frame))
            return false;

        return Covers(frame, screen.Bounds) || (IsZoomed(window) && Covers(frame, screen.WorkingArea));
    }

    private static bool Covers(NativeRect frame, Rectangle area) =>
        frame.Left <= area.Left + EdgeTolerance && frame.Top <= area.Top + EdgeTolerance &&
        frame.Right >= area.Right - EdgeTolerance && frame.Bottom >= area.Bottom - EdgeTolerance;

    [StructLayout(LayoutKind.Sequential)]
    private struct NativeRect
    {
        public int Left, Top, Right, Bottom;
    }

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern IntPtr GetShellWindow();

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr window, StringBuilder className, int maxCount);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool IsWindowVisible(IntPtr window);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool IsIconic(IntPtr window);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool IsZoomed(IntPtr window);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetWindowRect(IntPtr window, out NativeRect bounds);

    [DllImport("dwmapi.dll")]
    private static extern int DwmGetWindowAttribute(IntPtr window, uint attribute, out NativeRect bounds, int size);

    [DllImport("dwmapi.dll")]
    private static extern int DwmGetWindowAttribute(IntPtr window, uint attribute, out int value, int size);
}
