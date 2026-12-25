using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Text.Json;

namespace TokibiWallpaperHost;

/// <summary>Grupo identificado pelo renderizador: limites, lugar do botão de nome e nome atual, em coordenadas de 0 a 1.</summary>
/// <param name="Id">Chave da composição do grupo.</param>
/// <param name="X">Centro horizontal do grupo.</param>
/// <param name="Y">Centro vertical do grupo.</param>
/// <param name="Left">Borda esquerda dos ícones.</param>
/// <param name="Top">Borda superior dos ícones.</param>
/// <param name="Right">Borda direita dos ícones.</param>
/// <param name="Bottom">Borda inferior dos ícones.</param>
/// <param name="AnchorX">Centro horizontal do botão.</param>
/// <param name="AnchorY">Centro vertical do botão.</param>
/// <param name="Title">Nome atual, vazio quando o grupo ainda não tem nome.</param>
/// <param name="Suggestion">Nome salvo por perto que não está em uso, oferecido como ponto de partida.</param>
internal sealed record GroupArea(
    string Id, double X, double Y, double Left, double Top, double Right, double Bottom,
    double AnchorX, double AnchorY, string Title, string Suggestion)
{
    private const int MaximumGroups = 32;
    private const int MaximumTitle = 32;

    /// <summary>Valida a mensagem inteira antes de aceitar qualquer grupo.</summary>
    /// <param name="root">Mensagem do renderizador.</param>
    /// <param name="areas">Grupos aceitos.</param>
    /// <param name="scale">Escala da tela informada pelo renderizador.</param>
    /// <param name="full">Indica que o limite de nomes salvos foi atingido.</param>
    public static bool TryParseReport(JsonElement root, out GroupArea[] areas, out float scale, out bool full)
    {
        areas = [];
        scale = 1;
        full = false;
        if (!root.TryGetProperty("scale", out var scaleValue) || scaleValue.ValueKind != JsonValueKind.Number ||
            !scaleValue.TryGetSingle(out scale) || !float.IsFinite(scale) || scale is < 0.5f or > 5f ||
            !root.TryGetProperty("full", out var fullValue) || fullValue.ValueKind is not (JsonValueKind.True or JsonValueKind.False) ||
            !root.TryGetProperty("groups", out var groups) || groups.ValueKind != JsonValueKind.Array || groups.GetArrayLength() > MaximumGroups)
            return false;

        full = fullValue.GetBoolean();
        var parsed = new List<GroupArea>(groups.GetArrayLength());
        // Percorre no máximo 32 grupos e descarta a mensagem inteira se algum campo vier fora do formato.
        foreach (var entry in groups.EnumerateArray())
        {
            if (entry.ValueKind != JsonValueKind.Object || !TryReadIdentity(entry, "id", out var id) ||
                !TryReadUnit(entry, "x", out var x) || !TryReadUnit(entry, "y", out var y) ||
                !TryReadUnit(entry, "left", out var left) || !TryReadUnit(entry, "top", out var top) ||
                !TryReadUnit(entry, "right", out var right) || !TryReadUnit(entry, "bottom", out var bottom) ||
                !TryReadUnit(entry, "anchorX", out var anchorX) || !TryReadUnit(entry, "anchorY", out var anchorY) ||
                !TryReadTitle(entry, "title", out var title) || !TryReadTitle(entry, "suggestion", out var suggestion) ||
                right <= left || bottom <= top)
                return false;
            parsed.Add(new GroupArea(id, x, y, left, top, right, bottom, anchorX, anchorY, title, suggestion));
        }
        areas = parsed.ToArray();
        return true;
    }

    /// <summary>Lê a chave de composição de um campo.</summary>
    /// <param name="entry">Objeto que contém o campo.</param>
    /// <param name="name">Nome do campo.</param>
    /// <param name="id">Chave validada.</param>
    public static bool TryReadIdentity(JsonElement entry, string name, out string id)
    {
        id = entry.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString()! : "";
        return JsonLineProtocol.IsGroupIdentity(id);
    }

    /// <summary>Lê uma coordenada normalizada entre 0 e 1.</summary>
    /// <param name="entry">Objeto que contém o campo.</param>
    /// <param name="name">Nome do campo.</param>
    /// <param name="unit">Coordenada validada.</param>
    public static bool TryReadUnit(JsonElement entry, string name, out double unit)
    {
        unit = 0;
        return entry.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number &&
            value.TryGetDouble(out unit) && unit is >= 0 and <= 1;
    }

    /// <summary>Lê um nome de até 32 caracteres, que pode estar vazio.</summary>
    /// <param name="entry">Objeto que contém o campo.</param>
    /// <param name="name">Nome do campo.</param>
    /// <param name="title">Nome validado.</param>
    public static bool TryReadTitle(JsonElement entry, string name, out string title)
    {
        title = entry.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString()!.Trim() : "\0";
        return title != "\0" && title.Length <= MaximumTitle;
    }
}

/// <summary>
/// Mostra o botão de nome quando o mouse para sobre um grupo da área de trabalho e abre o campo ali mesmo.
/// Só lê a posição do cursor; os cliques e os arrastes dos ícones continuam com o Explorer.
/// </summary>
internal sealed class GroupTitleOverlay : IDisposable
{
    private const int ShowDelay = 220;
    private const int HideDelay = 450;
    private const uint RootWindow = 2;
    private readonly Func<(Rectangle Monitor, IntPtr IconView)?> context;
    private readonly Action<GroupArea, string> save;
    private readonly System.Windows.Forms.Timer watch = new() { Interval = 90 };
    private readonly GroupTitleButton button = new();
    private GroupTitleEditor? editor;
    private GroupArea[] areas = [];
    private GroupArea? shown;
    private string? candidateId;
    private long candidateSince;
    private long lastInside;
    private float scale = 1;
    private bool full;

    /// <summary>Prepara o botão e só começa a observar o mouse quando houver grupos.</summary>
    /// <param name="context">Monitor e janela de ícones atuais, ou nulo enquanto a cena estiver parada ou coberta.</param>
    /// <param name="save">Recebe o grupo e o nome confirmado; nome vazio remove o atual.</param>
    public GroupTitleOverlay(Func<(Rectangle Monitor, IntPtr IconView)?> context, Action<GroupArea, string> save)
    {
        this.context = context;
        this.save = save;
        watch.Tick += (_, _) => Sample();
        button.Pressed += OpenEditor;
    }

    /// <summary>Troca os grupos conhecidos sem fechar um campo de nome que esteja aberto.</summary>
    /// <param name="next">Grupos da captura atual.</param>
    /// <param name="nextScale">Escala da tela usada para dimensionar botão e campo.</param>
    /// <param name="limitReached">Indica que não cabem mais nomes novos.</param>
    public void Update(GroupArea[] next, float nextScale, bool limitReached)
    {
        areas = next;
        scale = nextScale;
        full = limitReached;
        watch.Enabled = areas.Length > 0;
        // O grupo sob o botão mudou: esconde e deixa a próxima leitura do mouse reposicionar.
        if (shown is not null && !areas.Contains(shown)) HideButton();
    }

    /// <summary>Esconde tudo e esquece os grupos ao desativar o wallpaper.</summary>
    public void Clear()
    {
        areas = [];
        watch.Stop();
        HideButton();
        editor?.Close();
    }

    public void Dispose()
    {
        Clear();
        watch.Dispose();
        button.Dispose();
    }

    /// <summary>Decide se o botão aparece, continua ou some a partir da posição atual do mouse.</summary>
    private void Sample()
    {
        if (editor is not null) return;
        if (context() is not { } desktop)
        {
            HideButton();
            return;
        }

        var now = Environment.TickCount64;
        var cursor = Cursor.Position;
        if (button.Visible && button.Bounds.Contains(cursor))
        {
            lastInside = now;
            return;
        }

        // Com um botão do mouse apertado, a pessoa está arrastando ou selecionando ícones.
        var hovered = Control.MouseButtons == MouseButtons.None ? FindArea(desktop.Monitor, cursor) : null;
        if (hovered is not null && !IsDesktopAt(cursor, desktop.IconView)) hovered = null;
        if (hovered is null)
        {
            candidateId = null;
            if (now - lastInside > HideDelay) HideButton();
            return;
        }

        if (hovered.Id == shown?.Id)
        {
            lastInside = now;
            candidateId = hovered.Id;
            return;
        }
        if (hovered.Id != candidateId)
        {
            candidateId = hovered.Id;
            candidateSince = now;
            return;
        }
        if (now - candidateSince < ShowDelay) return;

        var bounds = ButtonBounds(hovered, desktop.Monitor);
        // Uma janela aberta pode cobrir só o lugar do botão; nesse caso ele não aparece por cima dela.
        if (!IsDesktopAt(new Point(bounds.Left + bounds.Width / 2, bounds.Top + bounds.Height / 2), desktop.IconView) && !button.Visible)
            return;
        shown = hovered;
        lastInside = now;
        button.ShowAt(bounds, hovered.Title.Length > 0, scale);
    }

    /// <summary>Procura o grupo sob o cursor, incluindo uma folga em volta e o caminho até o botão.</summary>
    /// <param name="monitor">Limites físicos do monitor.</param>
    /// <param name="cursor">Posição física do mouse.</param>
    private GroupArea? FindArea(Rectangle monitor, Point cursor)
    {
        if (!monitor.Contains(cursor)) return null;
        GroupArea? near = null;
        // Um grupo que contém o cursor vence os vizinhos cuja folga também o alcança.
        foreach (var area in areas)
        {
            var bounds = GroupBounds(area, monitor);
            if (bounds.Contains(cursor)) return area;
            var place = ButtonBounds(area, monitor);
            var margin = Pixels(10);
            var path = Rectangle.FromLTRB(
                place.Left - margin, Math.Min(place.Top, bounds.Top) - margin,
                place.Right + margin, Math.Max(place.Bottom, bounds.Bottom));
            if (near is null && (Rectangle.Inflate(bounds, Pixels(24), Pixels(24)).Contains(cursor) || path.Contains(cursor)))
                near = area;
        }
        return near;
    }

    private static Rectangle GroupBounds(GroupArea area, Rectangle monitor) => Rectangle.FromLTRB(
        monitor.Left + (int)(area.Left * monitor.Width), monitor.Top + (int)(area.Top * monitor.Height),
        monitor.Left + (int)(area.Right * monitor.Width), monitor.Top + (int)(area.Bottom * monitor.Height));

    private Rectangle ButtonBounds(GroupArea area, Rectangle monitor)
    {
        var size = Pixels(28);
        var left = monitor.Left + (int)(area.AnchorX * monitor.Width) - size / 2;
        var top = monitor.Top + (int)(area.AnchorY * monitor.Height) - size / 2;
        return new Rectangle(
            Math.Clamp(left, monitor.Left, monitor.Right - size),
            Math.Clamp(top, monitor.Top, monitor.Bottom - size), size, size);
    }

    private int Pixels(int value) => (int)MathF.Round(value * scale);

    private void HideButton()
    {
        shown = null;
        candidateId = null;
        if (button.Visible) button.Hide();
    }

    /// <summary>Abre o campo de nome junto do botão clicado.</summary>
    private void OpenEditor()
    {
        if (shown is not { } area || editor is not null || context() is not { } desktop) return;
        var anchor = button.Bounds;
        HideButton();
        var created = new GroupTitleEditor(area.Title, area.Suggestion, full && area.Title.Length == 0, scale);
        created.PlaceNear(anchor, desktop.Monitor);
        created.Confirmed += title => Confirm(area, title);
        created.FormClosed += (_, _) =>
        {
            if (editor == created) editor = null;
            lastInside = 0;
        };
        editor = created;
        created.Show();
        created.Activate();
    }

    /// <summary>Entrega o nome ao grupo atual, mesmo que um ícone tenha entrado ou saído enquanto a pessoa digitava.</summary>
    /// <param name="opened">Grupo sob o botão no momento do clique.</param>
    /// <param name="title">Nome confirmado, ou vazio para remover.</param>
    private void Confirm(GroupArea opened, string title)
    {
        var target = areas.FirstOrDefault(area => area.Id == opened.Id)
            ?? areas.FirstOrDefault(area => opened.X >= area.Left && opened.X <= area.Right && opened.Y >= area.Top && opened.Y <= area.Bottom);
        if (target is not null) save(target, title);
    }

    /// <summary>Confere se o ponto pertence à área de trabalho do Explorer, e não a outra janela.</summary>
    /// <param name="point">Ponto físico na tela.</param>
    /// <param name="iconView">Janela de ícones atual.</param>
    private static bool IsDesktopAt(Point point, IntPtr iconView)
    {
        var target = WindowFromPoint(new NativePoint(point.X, point.Y));
        var desktopRoot = GetAncestor(iconView, RootWindow);
        return target != IntPtr.Zero && desktopRoot != IntPtr.Zero && GetAncestor(target, RootWindow) == desktopRoot;
    }

    [StructLayout(LayoutKind.Sequential)]
    private readonly record struct NativePoint(int X, int Y);

    [DllImport("user32.dll")]
    private static extern IntPtr WindowFromPoint(NativePoint point);

    [DllImport("user32.dll")]
    private static extern IntPtr GetAncestor(IntPtr window, uint flags);
}

/// <summary>Janela mínima sem borda, com cantos arredondados pelo Windows 11, usada pelo botão e pelo campo de nome.</summary>
internal abstract class GroupTitlePopup : Form
{
    protected static readonly Color Surface = Color.FromArgb(20, 20, 23);
    protected static readonly Color Accent = Color.FromArgb(226, 189, 131);
    protected static readonly Color Ink = Color.FromArgb(241, 231, 212);
    private const int CornerPreference = 33;
    private const int BorderColor = 34;
    private const int RoundCorners = 2;

    protected GroupTitlePopup()
    {
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        BackColor = Surface;
        DoubleBuffered = true;
    }

    protected override CreateParams CreateParams
    {
        get
        {
            var parameters = base.CreateParams;
            parameters.ExStyle |= 0x00000080 | 0x00000008; // WS_EX_TOOLWINDOW | WS_EX_TOPMOST
            return parameters;
        }
    }

    /// <summary>Pede cantos e borda ao DWM; no Windows 10 a chamada falha e a janela fica reta.</summary>
    /// <param name="e">Argumentos do evento de criação da janela.</param>
    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        var corners = RoundCorners;
        _ = DwmSetWindowAttribute(Handle, CornerPreference, ref corners, sizeof(int));
        var border = 0x00558CB1; // #b18c55 em BGR, a mesma borda dos títulos.
        _ = DwmSetWindowAttribute(Handle, BorderColor, ref border, sizeof(int));
    }

    /// <summary>Mantém o tamanho calculado pela escala do renderizador ao trocar de monitor.</summary>
    /// <param name="e">Troca de DPI informada pelo Windows.</param>
    protected override void OnDpiChanged(DpiChangedEventArgs e)
    {
        e.Cancel = true;
        base.OnDpiChanged(e);
    }

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
}

/// <summary>Botão "+" (dar nome) ou lápis (editar) que aparece sobre o grupo sem tirar o foco da área de trabalho.</summary>
internal sealed class GroupTitleButton : GroupTitlePopup
{
    private readonly ToolTip hint = new() { InitialDelay = 350, ShowAlways = true };
    private bool titled;
    private bool hot;
    private float scale = 1;

    /// <summary>Clique com o botão principal.</summary>
    public event Action? Pressed;

    protected override bool ShowWithoutActivation => true;

    protected override CreateParams CreateParams
    {
        get
        {
            var parameters = base.CreateParams;
            parameters.ExStyle |= 0x08000000; // WS_EX_NOACTIVATE
            return parameters;
        }
    }

    /// <summary>Posiciona e mostra o botão.</summary>
    /// <param name="bounds">Retângulo físico na tela.</param>
    /// <param name="hasTitle">Mostra o lápis quando o grupo já tem nome.</param>
    /// <param name="nextScale">Escala do desenho.</param>
    public void ShowAt(Rectangle bounds, bool hasTitle, float nextScale)
    {
        titled = hasTitle;
        scale = nextScale;
        hot = false;
        Cursor = Cursors.Hand;
        AccessibleRole = AccessibleRole.PushButton;
        AccessibleName = hasTitle ? "Editar nome do grupo" : "Dar nome ao grupo";
        hint.SetToolTip(this, AccessibleName);
        Bounds = bounds;
        if (!Visible) Show();
        if (Bounds != bounds) Bounds = bounds;
        Invalidate();
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e);
        e.Graphics.Clear(hot ? Color.FromArgb(58, 46, 30) : Surface);
        e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
        using var pen = new Pen(Accent, 2f * scale) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round };
        var x = ClientSize.Width / 2f;
        var y = ClientSize.Height / 2f;
        var arm = 6f * scale;
        if (!titled)
        {
            e.Graphics.DrawLine(pen, x - arm, y, x + arm, y);
            e.Graphics.DrawLine(pen, x, y - arm, x, y + arm);
            return;
        }
        pen.Width = 1.6f * scale;
        // Lápis: corpo inclinado, ponta embaixo à esquerda.
        e.Graphics.DrawPolygon(pen, new PointF[]
        {
            new(x - 6f * scale, y + 6f * scale), new(x - 5f * scale, y + 2f * scale), new(x + 3f * scale, y - 6f * scale),
            new(x + 6f * scale, y - 3f * scale), new(x - 2f * scale, y + 5f * scale),
        });
    }

    protected override void OnMouseEnter(EventArgs e)
    {
        base.OnMouseEnter(e);
        hot = true;
        Invalidate();
    }

    protected override void OnMouseLeave(EventArgs e)
    {
        base.OnMouseLeave(e);
        hot = false;
        Invalidate();
    }

    protected override void OnMouseClick(MouseEventArgs e)
    {
        base.OnMouseClick(e);
        if (e.Button == MouseButtons.Left) Pressed?.Invoke();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) hint.Dispose();
        base.Dispose(disposing);
    }
}

/// <summary>Campo de nome aberto sobre o grupo: Enter salva, Esc ou clicar fora cancela.</summary>
internal sealed class GroupTitleEditor : GroupTitlePopup
{
    private readonly float scale;
    private readonly Label heading;
    private readonly TextBox input;
    private readonly Button accept;
    private readonly Button remove;
    private readonly Font textFont;
    private readonly Font inputFont;
    private readonly bool canRemove;

    /// <summary>Recebe o nome confirmado; vazio significa remover.</summary>
    public event Action<string>? Confirmed;

    /// <summary>Monta o campo com o nome atual ou com a sugestão.</summary>
    /// <param name="title">Nome atual do grupo; vazio quando ele ainda não tem nome.</param>
    /// <param name="suggestion">Nome sugerido para um grupo sem nome.</param>
    /// <param name="limitReached">Impede salvar um nome novo e explica o motivo.</param>
    /// <param name="scale">Escala da tela.</param>
    public GroupTitleEditor(string title, string suggestion, bool limitReached, float scale)
    {
        this.scale = scale;
        canRemove = title.Length > 0;
        textFont = new Font("Segoe UI", 12f * scale, FontStyle.Regular, GraphicsUnit.Pixel);
        inputFont = new Font("Segoe UI", 14f * scale, FontStyle.Regular, GraphicsUnit.Pixel);
        AccessibleName = canRemove ? "Editar nome do grupo" : "Dar nome ao grupo";
        ForeColor = Ink;
        heading = new Label
        {
            AutoSize = false,
            Text = limitReached ? "Limite de 32 nomes. Remova um em Ambientes." : canRemove ? "Editar nome do grupo" : "Nome do grupo",
            ForeColor = limitReached ? Accent : Ink,
        };
        input = new TextBox
        {
            MaxLength = 32,
            Text = canRemove ? title : suggestion,
            PlaceholderText = "Ex.: Trabalho",
            BorderStyle = BorderStyle.FixedSingle,
            BackColor = Color.FromArgb(32, 32, 36),
            ForeColor = Ink,
            AccessibleName = "Nome do grupo",
            Enabled = !limitReached,
        };
        accept = CreateButton("Salvar", Accent, Color.FromArgb(36, 29, 21));
        remove = CreateButton("Remover", Color.FromArgb(44, 44, 49), Ink);
        remove.Visible = canRemove;
        input.TextChanged += (_, _) => accept.Enabled = input.Text.Trim().Length > 0 && !limitReached;
        accept.Enabled = input.Text.Trim().Length > 0 && !limitReached;
        accept.Click += (_, _) => Finish(input.Text.Trim());
        remove.Click += (_, _) => Finish("");
        AcceptButton = accept;
        KeyPreview = true;
        Controls.AddRange(new Control[] { heading, input, accept, remove });
        Arrange();
    }

    /// <summary>Coloca o campo sob o botão, sempre inteiro dentro do monitor.</summary>
    /// <param name="anchor">Retângulo do botão clicado.</param>
    /// <param name="monitor">Limites físicos do monitor.</param>
    public void PlaceNear(Rectangle anchor, Rectangle monitor)
    {
        var margin = Pixels(8);
        Location = new Point(
            Math.Clamp(anchor.Left + anchor.Width / 2 - Width / 2, monitor.Left + margin, monitor.Right - Width - margin),
            Math.Clamp(anchor.Top, monitor.Top + margin, monitor.Bottom - Height - margin));
    }

    /// <summary>Reaplica fontes e posições, porque o Windows pode reescalar os controles ao criar a janela.</summary>
    /// <param name="e">Argumentos do evento de exibição.</param>
    protected override void OnShown(EventArgs e)
    {
        base.OnShown(e);
        Arrange();
        input.Focus();
        input.SelectAll();
    }

    protected override void OnKeyDown(KeyEventArgs e)
    {
        base.OnKeyDown(e);
        if (e.KeyCode != Keys.Escape) return;
        e.Handled = true;
        Close();
    }

    /// <summary>Clicar fora fecha sem salvar.</summary>
    /// <param name="e">Argumentos do evento de perda de foco.</param>
    protected override void OnDeactivate(EventArgs e)
    {
        base.OnDeactivate(e);
        if (IsHandleCreated && !IsDisposed && !Disposing) BeginInvoke(new Action(Close));
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (!disposing) return;
        textFont.Dispose();
        inputFont.Dispose();
    }

    private void Arrange()
    {
        ClientSize = new Size(Pixels(272), Pixels(112));
        heading.Font = accept.Font = remove.Font = textFont;
        input.Font = inputFont;
        heading.SetBounds(Pixels(12), Pixels(9), Pixels(248), Pixels(20));
        input.SetBounds(Pixels(12), Pixels(33), Pixels(248), Pixels(26));
        accept.SetBounds(Pixels(172), Pixels(73), Pixels(88), Pixels(28));
        remove.SetBounds(Pixels(76), Pixels(73), Pixels(88), Pixels(28));
    }

    private static Button CreateButton(string text, Color back, Color fore)
    {
        var control = new Button { Text = text, FlatStyle = FlatStyle.Flat, BackColor = back, ForeColor = fore, UseVisualStyleBackColor = false };
        control.FlatAppearance.BorderSize = 0;
        return control;
    }

    /// <summary>Entrega o resultado uma vez e fecha.</summary>
    /// <param name="title">Nome confirmado ou vazio para remover.</param>
    private void Finish(string title)
    {
        var confirmed = Confirmed;
        Confirmed = null;
        confirmed?.Invoke(title);
        Close();
    }

    private int Pixels(int value) => (int)MathF.Round(value * scale);
}
