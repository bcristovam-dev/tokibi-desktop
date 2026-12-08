using System.Drawing;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Text.Json.Serialization;
using Accessibility;

namespace TokibiWallpaperHost;

/// <summary>
/// Lê posição, seleção e identidade dos ícones pelo Explorer. Só a chave derivada do nome acessível sai desta classe.
/// </summary>
internal static class DesktopIconLayout
{
    private const uint ClientObjectId = 0xFFFFFFFC;
    private const int MaximumIcons = 512;
    private static readonly Guid AccessibleInterface = new("618736E0-3C3D-11CF-810C-00AA00389B71");
    private static readonly string IdentityScope = GetIdentityScope();

    /// <summary>Deriva um escopo estável da conta local e fecha o token consultado.</summary>
    private static string GetIdentityScope()
    {
        using var identity = WindowsIdentity.GetCurrent();
        return "tokibi.desktop.icon.v1:" + identity.User?.Value + "\0";
    }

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

    /// <summary>Captura os itens visíveis, omitindo chaves ambíguas e devolvendo nulo quando a leitura do Explorer falhar.</summary>
    /// <param name="iconView">Janela de ícones da sessão atual do Explorer.</param>
    /// <param name="monitor">Limites físicos usados para projetar o layout no monitor.</param>
    /// <returns>Lista ordenada de ícones visíveis ou <c>null</c> quando o Explorer não puder ser lido com segurança.</returns>
    public static IReadOnlyList<DesktopIconBounds>? Capture(IntPtr iconView, Rectangle monitor)
    {
        if (iconView == IntPtr.Zero || monitor.Width <= 0 || monitor.Height <= 0)
            return null;

        var listView = FindWindowEx(iconView, IntPtr.Zero, "SysListView32", null);
        if (listView == IntPtr.Zero)
            return null;

        var interfaceId = AccessibleInterface;
        if (AccessibleObjectFromWindow(listView, ClientObjectId, ref interfaceId, out var accessible) < 0)
            return null;

        try
        {
            var count = Math.Clamp(accessible.accChildCount, 0, MaximumIcons);
            if (count == 0)
                return Array.Empty<DesktopIconBounds>();

            var children = new object[count];
            var enumeration = AccessibleChildren(accessible, 0, count, children, out var obtained);
            if (enumeration < 0 || obtained <= 0)
                return null;

            var icons = new List<DesktopIconBounds>(count);
            var seen = new Dictionary<string, int>(StringComparer.Ordinal);
            var limit = Math.Clamp(obtained, 0, count);
            var resolved = 0;
            // Enumera até 512 ícones, conta duplicatas fora do monitor e confirma ao menos uma leitura válida.
            for (var index = 0; index < limit; index++)
            {
                var child = children[index];
                if (TryAddChildLocation(accessible, child, monitor, icons, seen))
                    resolved++;
            }

            if (resolved == 0)
                return null;

            return icons.Select(icon => icon.Id is { } id && seen[id] > 1 ? icon with { Id = null } : icon)
                .OrderBy(icon => icon.Y).ThenBy(icon => icon.X).ThenBy(icon => icon.Id, StringComparer.Ordinal).ToArray();
        }
        catch (Exception exception) when (exception is COMException or ArgumentException or InvalidCastException)
        {
            return null;
        }
        finally
        {
            if (Marshal.IsComObject(accessible))
                Marshal.ReleaseComObject(accessible);
        }
    }

    /// <summary>Adiciona a porção visível do ícone em coordenadas normalizadas do monitor.</summary>
    /// <param name="icons">Lista de saída da captura atual.</param>
    /// <param name="bounds">Retângulo físico reportado pelo Explorer.</param>
    /// <param name="monitor">Limites físicos do monitor capturado.</param>
    /// <param name="id">Chave derivada do nome acessível, ou nulo se indisponível.</param>
    /// <param name="selected">Seleção fornecida pelo Explorer para projetar arrastes múltiplos.</param>
    private static void AddVisibleIcon(List<DesktopIconBounds> icons, Rectangle bounds, Rectangle monitor, string? id, bool selected)
    {
        if (bounds.Width <= 0 || bounds.Height <= 0)
            return;

        var visible = Rectangle.Intersect(monitor, bounds);
        if (visible.Width <= 0 || visible.Height <= 0)
            return;

        icons.Add(new DesktopIconBounds(
            (double)(visible.Left - monitor.Left) / monitor.Width,
            (double)(visible.Top - monitor.Top) / monitor.Height,
            (double)visible.Width / monitor.Width,
            (double)visible.Height / monitor.Height, id, selected));
    }

    /// <summary>Resolve o filho do Explorer e converte sua identidade antes de entregar a geometria ao renderizador.</summary>
    /// <param name="parent">Contêiner de acessibilidade emprestado para IDs de filhos simples.</param>
    /// <param name="child">Objeto COM ou identificador do filho, fornecido pela enumeração.</param>
    /// <param name="monitor">Área física de recorte da captura.</param>
    /// <param name="icons">Ícones visíveis produzidos pela enumeração.</param>
    /// <param name="seen">Contagem das chaves na enumeração, inclusive fora do recorte.</param>
    /// <returns><c>true</c> quando a geometria do item foi lida com sucesso (mesmo fora deste monitor).</returns>
    private static bool TryAddChildLocation(IAccessible parent, object? child, Rectangle monitor, List<DesktopIconBounds> icons, Dictionary<string, int> seen)
    {
        try
        {
            var source = child as IAccessible ?? parent;
            var item = child is IAccessible ? 0 : child is int childId && childId > 0 ? childId : -1;
            if (item < 0) return false;
            string? id = null;
            var selected = false;
            try
            {
                var name = source.get_accName(item);
                if (name is { Length: > 0 and <= 1024 })
                {
                    id = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(IdentityScope + name)).AsSpan(0, 16));
                    seen[id] = seen.GetValueOrDefault(id) + 1;
                }
                selected = source.get_accState(item) is int state && (state & 0x2) != 0;
            }
            catch (COMException) { /* A geometria ainda pode estar disponível. */ }
            source.accLocation(out var left, out var top, out var width, out var height, item);
            AddVisibleIcon(icons, new Rectangle(left, top, width, height), monitor, id, selected);
            return true;
        }
        catch (Exception exception) when (exception is COMException or ArgumentException or InvalidCastException)
        {
            // Alguns filhos do Explorer são transitórios ou não expõem geometria durante atualizações da vista.
            return false;
        }
        finally
        {
            if (child is IAccessible childObject && Marshal.IsComObject(childObject))
                Marshal.ReleaseComObject(childObject);
        }
    }
}

/// <summary>Geometria normalizada, chave local sem nome bruto e seleção da captura do Explorer.</summary>
internal sealed record DesktopIconBounds(
    [property: JsonPropertyName("x")] double X,
    [property: JsonPropertyName("y")] double Y,
    [property: JsonPropertyName("width")] double Width,
    [property: JsonPropertyName("height")] double Height,
    [property: JsonPropertyName("id")] string? Id,
    [property: JsonPropertyName("selected")] bool Selected);
