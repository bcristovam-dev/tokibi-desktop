using System.Runtime.InteropServices;

namespace TokibiWallpaperHost;

/// <summary>Projeta a seleção que o Explorer arrasta, sem capturar entrada nem alterar posições reais.</summary>
internal sealed class DesktopDragPreview
{
    private const int LeftButton = 0x01;
    private const int RightButton = 0x02;
    private const uint RootWindow = 2;
    private bool buttonWasDown;
    private Point origin;
    private DesktopIconBounds? pickedIcon;
    private string[] selectedIds = [];
    private Rectangle originMonitor;

    /// <summary>Fixa a seleção no início do gesto e mede seu deslocamento até a soltura.</summary>
    /// <param name="icons">Última captura de ícones e seleção confirmados pelo Explorer.</param>
    /// <param name="monitor">Limites físicos usados para normalizar o deslocamento.</param>
    /// <param name="iconView">Janela do Explorer da qual o gesto deve partir.</param>
    public DragProjection? Sample(IReadOnlyList<DesktopIconBounds> icons, Rectangle monitor, IntPtr iconView)
    {
        var button = SystemInformation.MouseButtonsSwapped ? RightButton : LeftButton;
        if (GetAsyncKeyState(button) >= 0)
        {
            Reset();
            return null;
        }

        var cursor = Cursor.Position;
        if (!buttonWasDown)
        {
            buttonWasDown = true;
            origin = cursor;
            originMonitor = monitor;
            if (!monitor.Contains(cursor)) return null;
            var target = WindowFromPoint(new NativePoint(cursor.X, cursor.Y));
            var desktopRoot = GetAncestor(iconView, RootWindow);
            if (target == IntPtr.Zero || desktopRoot == IntPtr.Zero || GetAncestor(target, RootWindow) != desktopRoot)
                return null;
            pickedIcon = PickIcon(icons, monitor, cursor);
            selectedIds = pickedIcon is { Selected: true, Id: not null }
                ? icons.Where(icon => icon.Selected && icon.Id is not null).Select(icon => icon.Id!).ToArray()
                : [];
        }

        if (pickedIcon is not { } icon || originMonitor != monitor || !monitor.Contains(cursor))
            return null;

        var dx = cursor.X - origin.X;
        var dy = cursor.Y - origin.Y;
        var dragSize = SystemInformation.DragSize;
        if (Math.Abs(dx) < Math.Max(4, dragSize.Width / 2) &&
            Math.Abs(dy) < Math.Max(4, dragSize.Height / 2))
            return null;

        return new DragProjection(icon.X, icon.Y, (double)dx / monitor.Width, (double)dy / monitor.Height, selectedIds);
    }

    /// <summary>Descarta a seleção capturada para que o próximo gesto leia a seleção atual do Explorer.</summary>
    public void Reset()
    {
        buttonWasDown = false;
        pickedIcon = null;
        selectedIds = [];
    }

    private static DesktopIconBounds? PickIcon(IReadOnlyList<DesktopIconBounds> icons, Rectangle monitor, Point cursor)
    {
        var x = (double)(cursor.X - monitor.Left) / monitor.Width;
        var y = (double)(cursor.Y - monitor.Top) / monitor.Height;
        DesktopIconBounds? nearest = null;
        var best = double.PositiveInfinity;
        foreach (var icon in icons)
        {
            if (x < icon.X || y < icon.Y || x > icon.X + icon.Width || y > icon.Y + icon.Height) continue;
            var distanceX = (x - icon.X - icon.Width / 2) * monitor.Width;
            var distanceY = (y - icon.Y - icon.Height / 2) * monitor.Height;
            var distance = distanceX * distanceX + distanceY * distanceY;
            if (distance >= best) continue;
            nearest = icon;
            best = distance;
        }
        return nearest;
    }

    [StructLayout(LayoutKind.Sequential)]
    private readonly record struct NativePoint(int X, int Y);

    [DllImport("user32.dll")]
    private static extern short GetAsyncKeyState(int virtualKey);

    [DllImport("user32.dll")]
    private static extern IntPtr WindowFromPoint(NativePoint point);

    [DllImport("user32.dll")]
    private static extern IntPtr GetAncestor(IntPtr window, uint flags);
}

/// <summary>Posição inicial, deslocamento normalizado e chaves da seleção fixada no começo do gesto.</summary>
internal sealed record DragProjection(double X, double Y, double DX, double DY, string[] SelectedIds);
