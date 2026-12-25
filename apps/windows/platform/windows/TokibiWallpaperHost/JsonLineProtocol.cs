using System.Text;
using System.Text.Json;

namespace TokibiWallpaperHost;

/// <summary>Título indexado pela composição; coordenadas antigas servem à compatibilidade de leitura.</summary>
internal sealed record GroupTitleSnapshot(double X, double Y, string Title, string? Id);

internal sealed record HostCommand(
    long Id,
    string Name,
    string? ThemeId = null,
    int? Intensity = null,
    bool? ReducedMotion = null,
    int? Clearance = null,
    GroupTitleSnapshot[]? GroupTitles = null,
    string? MonitorId = null);

/// <summary>Protocolo local JSON Lines v1; stdout contém somente eventos serializados.</summary>
internal sealed class JsonLineProtocol
{
    private const int MaximumLineLength = 16384;
    // O protocolo aceita somente cenas cujos recursos o host conhece.
    private static readonly HashSet<string> ThemeIds =
        ["lagoon", "polar-village", "natal-em-sao-paulo"];
    private static readonly UTF8Encoding StrictUtf8 = new(encoderShouldEmitUTF8Identifier: false, throwOnInvalidBytes: true);
    private readonly object outputLock = new();
    private readonly JsonSerializerOptions outputOptions = new() { DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull };
    private volatile bool inputClosed;

    public bool InputClosed => inputClosed;

    public void Start(Action<HostCommand> dispatch)
    {
        WriteEvent(new { v = 1, type = "hostReady" });
        _ = Task.Run(() => ReadLoop(dispatch));
    }

    public void Acknowledge(HostCommand command) =>
        WriteEvent(new { v = 1, type = "ack", id = command.Id, command = command.Name });

    public void Fail(long id, string code) =>
        WriteEvent(new { v = 1, type = "error", id, code });

    public void WriteWallpaperState(string state, string? layer = null, WallpaperDiagnostics? diagnostics = null) =>
        WriteEvent(new { v = 1, type = "wallpaperState", state, layer, diagnostics });

    public void WriteDesktopLayout(IReadOnlyList<DesktopGroupSnapshot> groups) =>
        WriteEvent(new
        {
            v = 1,
            type = "desktopLayout",
            groups = groups.Select(group => new { id = group.Id, x = group.X, y = group.Y, count = group.Count }),
        });

    /// <summary>Entrega ao Core o nome dado a um grupo na área de trabalho; o aplicativo é quem o guarda.</summary>
    /// <param name="id">Chave da composição que recebe o nome.</param>
    /// <param name="x">Centro horizontal do grupo, normalizado.</param>
    /// <param name="y">Centro vertical do grupo, normalizado.</param>
    /// <param name="title">Nome digitado; vazio remove o nome atual.</param>
    /// <param name="previousId">Composição anterior do mesmo grupo, quando o nome apenas acompanha a mudança dos ícones.</param>
    public void WriteGroupTitle(string id, double x, double y, string title, string? previousId = null) =>
        WriteEvent(new { v = 1, type = "groupTitle", id, x, y, title, @from = previousId });

    private void ReadLoop(Action<HostCommand> dispatch)
    {
        try
        {
            using var input = Console.OpenStandardInput();
            var line = new List<byte>(256);
            var nextByte = new byte[1];
            var discarding = false;

            while (true)
            {
                var read = input.Read(nextByte, 0, 1);
                if (read == 0)
                {
                    inputClosed = true;
                    dispatch(new HostCommand(0, "shutdown"));
                    return;
                }

                var value = nextByte[0];
                if (value == (byte)'\n')
                {
                    if (discarding)
                    {
                        WriteEvent(new { v = 1, type = "error", id = (long?)null, code = "line_too_long" });
                    }
                    else if (line.Count > 0)
                    {
                        HandleLine(line.ToArray(), dispatch);
                    }

                    line.Clear();
                    discarding = false;
                    continue;
                }

                if (value == (byte)'\r' || discarding) continue;
                if (line.Count >= MaximumLineLength)
                {
                    line.Clear();
                    discarding = true;
                    continue;
                }

                line.Add(value);
            }
        }
        catch (Exception exception) when (exception is IOException or DecoderFallbackException or ObjectDisposedException)
        {
            inputClosed = true;
            WriteEvent(new { v = 1, type = "error", id = (long?)null, code = "input_closed" });
            dispatch(new HostCommand(0, "shutdown"));
        }
    }

    private void HandleLine(byte[] bytes, Action<HostCommand> dispatch)
    {
        long id = 0;
        try
        {
            var line = StrictUtf8.GetString(bytes);
            using var document = JsonDocument.Parse(line, new JsonDocumentOptions { MaxDepth = 4 });
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object) throw new ProtocolException("invalid_envelope");

            var fields = root.EnumerateObject().ToDictionary(property => property.Name, property => property.Value);
            if (!fields.TryGetValue("v", out var version) || version.ValueKind != JsonValueKind.Number || !version.TryGetInt32(out var parsedVersion) || parsedVersion != 1)
                throw new ProtocolException("unsupported_version");
            if (!fields.TryGetValue("id", out var requestId) || requestId.ValueKind != JsonValueKind.Number || !requestId.TryGetInt64(out id) || id <= 0)
                throw new ProtocolException("invalid_id");
            if (!fields.TryGetValue("command", out var nameElement) || nameElement.ValueKind != JsonValueKind.String)
                throw new ProtocolException("invalid_command");

            var name = nameElement.GetString()!;
            var allowedFields = name switch
            {
                "start" => new HashSet<string>(["v", "id", "command", "themeId", "intensity", "clearance", "reducedMotion", "groupTitles", "monitorId"], StringComparer.Ordinal),
                "setTheme" => new HashSet<string>(["v", "id", "command", "themeId"], StringComparer.Ordinal),
                "setIntensity" => new HashSet<string>(["v", "id", "command", "intensity"], StringComparer.Ordinal),
                "setReducedMotion" => new HashSet<string>(["v", "id", "command", "reducedMotion"], StringComparer.Ordinal),
                "setClearance" => new HashSet<string>(["v", "id", "command", "clearance"], StringComparer.Ordinal),
                "setGroupTitles" => new HashSet<string>(["v", "id", "command", "groupTitles"], StringComparer.Ordinal),
                "pause" or "resume" or "shutdown" => new HashSet<string>(["v", "id", "command"], StringComparer.Ordinal),
                _ => throw new ProtocolException("unknown_command"),
            };

            if (fields.Keys.Any(key => !allowedFields.Contains(key))) throw new ProtocolException("unknown_field");

            string? themeId = null;
            int? intensity = null;
            int? clearance = null;
            if (name is "start" or "setTheme")
            {
                if (!fields.TryGetValue("themeId", out var theme) || theme.ValueKind != JsonValueKind.String || !ThemeIds.Contains(theme.GetString()!))
                    throw new ProtocolException("invalid_theme");
                themeId = theme.GetString();
            }
            if (name is "start" or "setIntensity")
            {
                if (!fields.TryGetValue("intensity", out var level) || level.ValueKind != JsonValueKind.Number || !level.TryGetInt32(out var parsedLevel) || parsedLevel is < 30 or > 100)
                    throw new ProtocolException("invalid_intensity");
                intensity = parsedLevel;
            }
            if (name is "start" or "setClearance")
            {
                if (!fields.TryGetValue("clearance", out var margin) || margin.ValueKind != JsonValueKind.Number || !margin.TryGetInt32(out var parsedMargin) || parsedMargin is < 8 or > 40)
                    throw new ProtocolException("invalid_clearance");
                clearance = parsedMargin;
            }

            bool? reducedMotion = null;
            if (fields.TryGetValue("reducedMotion", out var motion))
            {
                if (motion.ValueKind is not (JsonValueKind.True or JsonValueKind.False))
                    throw new ProtocolException("invalid_motion");
                reducedMotion = motion.GetBoolean();
            }
            if (name == "setReducedMotion" && reducedMotion is null)
                throw new ProtocolException("invalid_motion");

            GroupTitleSnapshot[]? groupTitles = null;
            if (fields.TryGetValue("groupTitles", out var titlesElement))
                groupTitles = ParseGroupTitles(titlesElement);
            else if (name == "setGroupTitles")
                throw new ProtocolException("invalid_group_titles");

            string? monitorId = null;
            if (fields.TryGetValue("monitorId", out var monitor))
            {
                if (monitor.ValueKind != JsonValueKind.String || monitor.GetString() is not { Length: > 0 and <= 32 } deviceName)
                    throw new ProtocolException("invalid_monitor");
                monitorId = deviceName;
            }

            dispatch(new HostCommand(id, name, themeId, intensity, reducedMotion, clearance, groupTitles, monitorId));
        }
        catch (ProtocolException exception)
        {
            Fail(id, exception.Code);
        }
        catch (JsonException)
        {
            Fail(id, "invalid_json");
        }
        catch (DecoderFallbackException)
        {
            Fail(id, "invalid_utf8");
        }
        catch (Exception)
        {
            Fail(id, "command_rejected");
        }
    }

    /// <summary>Valida tamanho, conteúdo e chaves locais dos títulos recebidos pelo canal do host.</summary>
    /// <param name="value">Array JSON de títulos e, opcionalmente, suas chaves de composição.</param>
    private static GroupTitleSnapshot[] ParseGroupTitles(JsonElement value)
    {
        if (value.ValueKind != JsonValueKind.Array || value.GetArrayLength() > 32)
            throw new ProtocolException("invalid_group_titles");

        var titles = new List<GroupTitleSnapshot>(value.GetArrayLength());
        var ids = new HashSet<string>(StringComparer.Ordinal);
        // Percorre o array limitado a 32 títulos e rejeita chaves repetidas ou de formato desconhecido.
        foreach (var entry in value.EnumerateArray())
        {
            if (entry.ValueKind != JsonValueKind.Object || entry.EnumerateObject().Any(field => field.Name is not ("id" or "x" or "y" or "title")) ||
                !entry.TryGetProperty("x", out var xValue) || !xValue.TryGetDouble(out var x) || !double.IsFinite(x) || x is < 0 or > 1 ||
                !entry.TryGetProperty("y", out var yValue) || !yValue.TryGetDouble(out var y) || !double.IsFinite(y) || y is < 0 or > 1 ||
                !entry.TryGetProperty("title", out var titleValue) || titleValue.ValueKind != JsonValueKind.String)
                throw new ProtocolException("invalid_group_titles");

            var title = titleValue.GetString()!.Trim();
            if (title.Length is 0 or > 32) throw new ProtocolException("invalid_group_titles");
            string? id = null;
            if (entry.TryGetProperty("id", out var idValue))
            {
                if (idValue.ValueKind != JsonValueKind.String || !IsGroupIdentity(idValue.GetString()) || !ids.Add(idValue.GetString()!))
                    throw new ProtocolException("invalid_group_titles");
                id = idValue.GetString();
            }
            titles.Add(new GroupTitleSnapshot(x, y, title, id));
        }

        return titles.ToArray();
    }

    /// <summary>Confere a chave hexadecimal derivada da composição do grupo.</summary>
    /// <param name="id">Chave opaca enviada pelo renderizador ou lida das preferências locais.</param>
    internal static bool IsGroupIdentity(string? id) => id is { Length: 34 } && id.StartsWith("m-", StringComparison.Ordinal)
        && id.AsSpan(2).IndexOfAnyExcept("0123456789abcdef") < 0;

    private void WriteEvent<T>(T value)
    {
        lock (outputLock)
        {
            try
            {
                Console.Out.WriteLine(JsonSerializer.Serialize(value, outputOptions));
                Console.Out.Flush();
            }
            catch (IOException)
            {
                // O Core já encerrou o pipe; o host será finalizado pelo fluxo de shutdown local.
            }
        }
    }

    private sealed class ProtocolException(string code) : Exception
    {
        public string Code { get; } = code;
    }
}

internal sealed record DesktopGroupSnapshot(string Id, double X, double Y, int Count);
