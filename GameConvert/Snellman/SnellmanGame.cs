using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Core;

namespace GameConvert;

// One command of a log row ("burn 3", "build E4", "Leech 2 from witches"), in lower case.
public sealed record Command(LogRow Row, int Index, string Text)
{
    // The command matched against a pattern written in lower case; null if it is something else.
    public Match? As(string pattern) => Regex.Match(Text, $"^(?:{pattern})$") is { Success: true } match ? match : null;
    public bool Is(string pattern) => As(pattern) is not null;
}

// One row of the game's log (state.ledger): a comment ("Round 2, turn 3"), or what a faction did in one go, with that
// faction's resources afterwards. Number counts from 1.
public sealed class LogRow : ILogEntry
{
    public required int Number { get; init; }
    public string? Comment { get; init; }
    public Faction? Faction { get; init; }
    public string Text { get; init; } = "";
    public IReadOnlyList<Command> Commands { get; private set; } = Array.Empty<Command>();
    private JsonObject? _counts;

    // A count after the row: "VP", "C", "W", "P" (priests in hand), "P1" to "P3" (the power bowls), "FIRE", "WATER", ...
    public int? Count(string key) => J.Int(_counts?[key]?["value"]);
    public int Change(string key) => J.Int(_counts?[key]?["delta"]) ?? 0;

    public string Place => $"row {Number}";
    public string? MoveId => Number.ToString();
    public string? Line => Comment ?? $"{(Faction is Faction f ? Factions.Name(f) : "?")}: {Text}";
    public override string ToString() => $"{Place} {Line}";

    public static LogRow Read(JsonObject row, int number)
    {
        if (J.Str(row["comment"]) is string comment)
            return new LogRow { Number = number, Comment = comment.Trim() };
        var text = (J.Str(row["commands"]) ?? "").Trim();
        var read = new LogRow { Number = number, Faction = SnellmanTables.ToFaction(J.Str(row["faction"]) ?? ""), Text = text };
        read._counts = row;
        read.Commands = Regex.Replace(text.ToLowerInvariant(), @"\s+", " ").Split('.').Select(part => part.Trim())
            .Where(part => part.Length > 0).Select((part, i) => new Command(read, i, part)).ToList();
        return read;
    }
}

// A game exported from terra.snellman.net by its bookmarklet: { format: "snellman-tm", game, saved, state }, state being
// what the site's own page is drawn from.
public sealed class SnellmanGame
{
    public required string Id { get; init; }
    public required JsonObject State { get; init; }
    public required IReadOnlyList<LogRow> Rows { get; init; }

    public static bool IsExport(JsonObject root) => J.Str(root["format"]) == "snellman-tm";

    public static SnellmanGame Parse(JsonObject root)
    {
        if (root["state"] is not JsonObject state || state["ledger"] is not JsonArray ledger || ledger.Count == 0)
            throw new InvalidDataException("The file holds no game log (state.ledger).");
        return new SnellmanGame
        {
            Id = J.Str(root["game"]) ?? "unknown",
            State = state,
            Rows = ledger.OfType<JsonObject>().Select((row, i) => LogRow.Read(row, i + 1)).ToList(),
        };
    }

    public bool Finished => J.Str(State["finished"]) is "1" or "true";
    public bool Has(string option) => (State["options"] as JsonObject)?.Any(o => o.Key == option || o.Key.StartsWith(option + "/")) ?? false;

    // The board as it began, row by row; null: the site's default map, the original one. The first rows may be empty
    // (the maps beginning with a short row: their hexes are named from B on), which FirstRow counts.
    public IReadOnlyList<IReadOnlyList<Terrain>>? Board { get; private set; }
    public int FirstRow { get; private set; }

    public void ReadBoard()
    {
        if (State["metadata"]?["base_map"] is not JsonArray { Count: > 0 } list)
            return;
        var rows = new List<List<Terrain>> { new() };
        foreach (var node in list)
            if (J.Str(node) is "E") // the end of a row
                rows.Add(new List<Terrain>());
            else
                rows[^1].Add(SnellmanTables.ToTerrain(J.Str(node) ?? ""));
        FirstRow = rows.TakeWhile(row => row.Count == 0).Count();
        Board = rows.Where(row => row.Count > 0).ToList();
    }
}
