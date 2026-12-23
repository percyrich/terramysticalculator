using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Core;

namespace GameConvert;

// SnellmanConverter, continued: the setup, in Core's order: the game, map, round tiles, pass tiles, factions (in turn
// order), special terrains, starting VP, Start. All from the rows before "Round 1 income".
public sealed partial class SnellmanConverter
{
    private JsonObject? OnSite(Faction f) =>
        (_g.State["factions"] as JsonObject)?.FirstOrDefault(kv => kv.Key.Equals(f.ToString(), StringComparison.OrdinalIgnoreCase)).Value as JsonObject;

    private string PlayerName(Faction f)
    {
        var username = J.Str(OnSite(f)?["username"]) ?? J.Str(OnSite(f)?["player"]);
        return (_g.State["players"] as JsonArray)?.OfType<JsonObject>().FirstOrDefault(p => J.Str(p["username"]) == username) is { } player
            ? J.Str(player["displayname"]) ?? username ?? "?" : username ?? "?";
    }

    protected override void Setup()
    {
        var setup = _g.Rows.TakeWhile(row => row.Comment is null || !Regex.IsMatch(row.Comment, "^Round 1 income")).ToList();
        IEnumerable<Match> Comments(string pattern) =>
            setup.Where(row => row.Comment is not null).Select(row => Regex.Match(row.Comment!, pattern)).Where(match => match.Success);

        var chosen = setup.SelectMany(row => row.Commands).Where(command => command.Is("setup")).ToList();
        foreach (var command in chosen)
        {
            _used.Add(command);
            _factions.Add(command.Row.Faction!.Value);
        }
        if (_factions.Count == 0)
        {
            Stop(null, "The log has no factions.");
            return;
        }

        // The map: the board compared hex by hex with each of Core's premade maps; none: a custom map.
        _g.ReadBoard();
        MapDefinition? map = null;
        MapId? mapId = null;
        string? customRows = null;
        if (_g.Board is not { } board)
            (mapId, map) = (MapId.Original, Maps.Base);
        else
        {
            var terrain = board.SelectMany(row => row).ToList();
            bool Fits(MapLayout layout) => layout.RowLengths.SequenceEqual(board.Select(row => row.Count));
            foreach (var id in Maps.Premade)
                if (map is null && Maps.ById(id) is var premade && Fits(premade.Layout) && premade.HexTerrain.SequenceEqual(terrain))
                    (mapId, map) = (id, premade);
            foreach (var shape in Enum.GetValues<CustomShape>())
                if (map is null && Maps.CustomLayout(shape) is var layout && Fits(layout))
                {
                    customRows = Maps.Rows(layout, terrain);
                    (mapId, map) = (MapId.Custom, Maps.FromRows(customRows));
                }
        }

        var tileName = Comments("^Added final scoring tile: (.+)$").Select(match => match.Groups[1].Value).FirstOrDefault();
        FinalScoringTile? tile = tileName is null ? null : SnellmanTables.ToFinalScoring(tileName);
        var roundTiles = Comments(@"^Round (\d+) scoring: SCORE(\d+)").OrderBy(match => int.Parse(match.Groups[1].Value))
            .Select(match => SnellmanTables.RoundTile(int.Parse(match.Groups[2].Value))).ToList();
        // The pass tiles in play: all but those removed; the tenth (VP per shipping level) only with its option.
        var removed = Comments(@"^Removing tile BON(\d+)").Select(match => int.Parse(match.Groups[1].Value)).ToHashSet();
        var passTiles = Enumerable.Range(1, _g.Has("shipping-bonus") ? 10 : 9).Where(n => !removed.Contains(n)).Select(SnellmanTables.PassTile).ToList();
        var mini = _g.Has("mini-expansion-1") || _g.Has("temple-scoring-tile") || _g.Has("shipping-bonus");
        var fireAndIce = tile is not null || _factions.Any(f => Factions.Kind(f) != FactionKind.Base);
        var variableOrder = _g.Has("variable-turn-order");

        var header = new StringBuilder();
        header.AppendLine($"Map: {(mapId?.ToString() ?? "NONE (no Core map matches this board, and it isn't one of the custom maps' shapes)")}");
        if (customRows is not null)
            header.AppendLine($"Custom map rows: {customRows}");
        header.AppendLine($"Options: variable turn order {(variableOrder ? "on" : "off")}, mini-expansions {(mini ? "on" : "off")}, "
            + $"Fire & Ice {(fireAndIce ? "on" : "off")}; final scoring tile {(tile?.ToString() ?? "off")}");
        foreach (var f in _factions)
            header.AppendLine($"  {_factions.IndexOf(f) + 1}. {PlayerName(f)}: {Factions.Name(f)}");
        header.AppendLine($"Round tiles (Core ids, round 1 first): {string.Join(", ", roundTiles)}");
        header.AppendLine($"Pass tiles (Core ids, bank order): {string.Join(", ", passTiles)}");
        header.AppendLine("Mode: Strict (a move leaving anyone in debt is refused).");
        _header = header.ToString();

        if (_factions.Count > Config.MaxPlayers)
        {
            Stop(null, $"The game has {_factions.Count} players; no more than {Config.MaxPlayers} can play here.");
            return;
        }
        if (map is null || mapId is null)
        {
            Stop(null, "The game's map is none of the maps here, nor one of the custom maps' shapes.");
            return;
        }

        var options = new GameOptions(VariableTurnOrder: variableOrder, MiniExpansion: mini, FireAndIce: fireAndIce,
            FinalScoring: tile, StartingMode: PlayMode.Strict, Landscapes: false);
        if (!Do(new ChooseGame(GameKind.TerraMystica, options), null)
            || !Do(customRows is not null ? new ChooseCustomMap(customRows) : new ChooseMap(mapId.Value), null))
            return;
        // Snellman's hex names: as Core's, except that a map beginning with an empty row is named from B.
        for (var hex = 0; hex < S.Layout.HexCount; hex++)
        {
            var name = GameLog.HexName(S, hex);
            _hexes[S.HexTerrain[hex] == Terrain.River ? name : $"{(char)(name[0] - 'A' + 'a' + _g.FirstRow)}{name[1..]}"] = hex;
        }
        foreach (var move in roundTiles.Select(t => (Move)new ChooseRoundTile(t)).Append(new ConfirmRoundTiles())
            .Concat(passTiles.Select(t => (Move)new AddPassTile(t))).Append(new ConfirmPassTiles()))
            if (!Do(move, null))
                return;

        // What a faction chose in the setup, marked used.
        Match? Choice(Faction f, string pattern)
        {
            var found = setup.Where(row => row.Faction == f).SelectMany(row => row.Commands).FirstOrDefault(c => !_used.Contains(c) && c.Is(pattern));
            if (found is not null)
                _used.Add(found);
            return found?.As(pattern);
        }
        var starts = _factions.ToDictionary(f => f, f => Choice(f, "pick-color (.+)") is { } match ? SnellmanTables.ToTerrain(match.Groups[1].Value) : (Terrain?)null);
        foreach (var f in _factions)
        {
            if (!Do(new AddPlayer(f), null))
                return;
            if (Factions.Kind(f) is FactionKind.Ice or FactionKind.Variable && starts[f] is Terrain start && !Do(new ChooseStartingTerrain(f, start), null))
                return;
            if (f == Faction.IceMaidens && Choice(f, @"\+fav(\d+)") is { } favour
                && !Do(new TakeFavour(f, SnellmanTables.Favour(int.Parse(favour.Groups[1].Value))), null))
                return;
        }
        if (!Do(new ConfirmFactions(), null))
            return;
        foreach (var f in _factions.Where(f => Factions.Kind(f) == FactionKind.Volcano))
            if (starts[f] is Terrain start && !Do(new ChooseStartingTerrain(f, start), null))
                return;
        foreach (var command in chosen)
            if (command.Row.Count("VP") is int vp && vp != Config.StartingVictoryPoints
                && !Do(new AdjustStartingVictoryPoints(command.Row.Faction!.Value, vp - Config.StartingVictoryPoints), null))
                return;
        Do(new StartGame(), null);
    }
}
