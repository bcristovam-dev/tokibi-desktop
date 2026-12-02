using System.Drawing;
using System.Runtime.InteropServices;
using System.Text.Json.Serialization;
using Accessibility;

namespace TokibiWallpaperHost;

/// <summary>
/// Reads only the visible desktop icon rectangles through the Windows accessibility
/// interface. File names, paths, values, and selection state are never requested.
/// </summary>
internal static class DesktopIconLayout
{
    private const uint ClientObjectId = 0xFFFFFFFC;
    private const int MaximumIcons = 512;
    private static readonly Guid AccessibleInterface = new("618736E0-3C3D-11CF-810C-00AA00389B71");

    [DllImport("user32.dll", EntryPoint = "FindWindowExW", CharSet = CharSet.Unicode, ExactSpelling = true)]
    private static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string? className, string? windowName);

    [DllImport("oleacc.dll", PreserveSig = true)]
    private static extern int AccessibleObjectFromWindow(
        IntPtr window,
        uint objectId,
        ref Guid interfaceId,
        [MarshalAs(UnmanagedType.Interface)] out IAccessible accessible);

    [DllImport("oleacc.dll", PreserveSig = true)]
    private static extern int AccessibleChildren(
        [MarshalAs(UnmanagedType.Interface)] IAccessible container,
        int childStart,
        int childCount,
        [Out, MarshalAs(UnmanagedType.LPArray, SizeParamIndex = 2, ArraySubType = UnmanagedType.Struct)] object[] children,
        out int obtained);

    public static IReadOnlyList<DesktopIconBounds> Capture(IntPtr iconView, Rectangle monitor)
    {
        if (iconView == IntPtr.Zero || monitor.Width <= 0 || monitor.Height <= 0)
            return Array.Empty<DesktopIconBounds>();

        var listView = FindWindowEx(iconView, IntPtr.Zero, "SysListView32", null);
        if (listView == IntPtr.Zero)
            return Array.Empty<DesktopIconBounds>();

        var interfaceId = AccessibleInterface;
        if (AccessibleObjectFromWindow(listView, ClientObjectId, ref interfaceId, out var accessible) < 0)
            return Array.Empty<DesktopIconBounds>();

        try
        {
            var count = Math.Clamp(accessible.accChildCount, 0, MaximumIcons);
            if (count == 0)
                return Array.Empty<DesktopIconBounds>();

            var children = new object[count];
            var enumeration = AccessibleChildren(accessible, 0, count, children, out var obtained);
            if (enumeration < 0 && obtained == 0)
                return Array.Empty<DesktopIconBounds>();

            var icons = new List<DesktopIconBounds>(count);
            for (var index = 0; index < Math.Clamp(obtained, 0, count); index++)
            {
                var child = children[index];
                TryAddChildLocation(accessible, child, monitor, icons);
            }

            return icons.OrderBy(icon => icon.Y).ThenBy(icon => icon.X).ToArray();
        }
        catch (Exception exception) when (exception is COMException or ArgumentException or InvalidCastException)
        {
            return Array.Empty<DesktopIconBounds>();
        }
        finally
        {
            if (Marshal.IsComObject(accessible))
                Marshal.ReleaseComObject(accessible);
        }
    }

    private static void AddVisibleIcon(List<DesktopIconBounds> icons, int left, int top, int width, int height, Rectangle monitor)
    {
        if (width <= 0 || height <= 0)
            return;

        var visible = Rectangle.Intersect(monitor, new Rectangle(left, top, width, height));
        if (visible.Width <= 0 || visible.Height <= 0)
            return;

        icons.Add(new DesktopIconBounds(
            (double)(visible.Left - monitor.Left) / monitor.Width,
            (double)(visible.Top - monitor.Top) / monitor.Height,
            (double)visible.Width / monitor.Width,
            (double)visible.Height / monitor.Height));
    }
    private static void TryAddChildLocation(IAccessible parent, object? child, Rectangle monitor, List<DesktopIconBounds> icons)
    {
        try
        {
            if (child is IAccessible childObject)
            {
                childObject.accLocation(out var left, out var top, out var width, out var height, 0);
                AddVisibleIcon(icons, left, top, width, height, monitor);
            }
            else if (child is int childId && childId > 0)
            {
                parent.accLocation(out var left, out var top, out var width, out var height, childId);
                AddVisibleIcon(icons, left, top, width, height, monitor);
            }
        }
        catch (Exception exception) when (exception is COMException or ArgumentException or InvalidCastException)
        {
            // Some Explorer children are transient or do not expose a location.
        }
        finally
        {
            if (child is IAccessible childObject && Marshal.IsComObject(childObject))
                Marshal.ReleaseComObject(childObject);
        }
    }
}

internal sealed record DesktopIconBounds(
    [property: JsonPropertyName("x")] double X,
    [property: JsonPropertyName("y")] double Y,
    [property: JsonPropertyName("width")] double Width,
    [property: JsonPropertyName("height")] double Height);
