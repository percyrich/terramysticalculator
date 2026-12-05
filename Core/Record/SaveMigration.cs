using System.Text.Json.Nodes;

namespace Core;

// Saves of format version 1 were made with the old setup order (the game, the factions, the turn order, the map, the
// round tiles, the pass tiles, Start). Before such a save is loaded, its setup is set out again in today's order (the
// game, the map, the round tiles, the pass tiles, the factions in turn order, the special terrains, the starting VP,
// Start), working on the JSON itself: some of the old moves no longer exist as records.
//   Each line that reached Start keeps every position after Start as it was. Its setup is rebuilt from the choices it
//   had made by Start (Rebuilt): one position a move, the starting VP changes to one faction in a row in one position
//   (as they merge in play). Lines whose setups come out the same share their positions.
//   The positions of the old setup are dropped, with their side lines and bookmarks; Session start keeps its bookmark,
//   Start's position gives its bookmark ("Game start") to the rebuilt setup's last position, and a "Starting VP"
//   bookmark marks where that step begins.
//   A save with no line past Start keeps its current line's setup, as far as today's order can take it.
//   The pass tiles go in in tile order (the old bank's order); with the Archivists, the last one picked is theirs.
//   Every position is numbered again, a parent before its children (as History.Import replays them).
internal static class SaveMigration
{
    public static JsonObject FromVersion1(JsonObject history)
    {
        var saved = history["Positions"]!.AsArray().Select(node => node!.AsObject()).ToList();
        var byId = saved.ToDictionary(p => (int)p["Id"]!);
        int? ParentOf(int id) => (int?)byId[id]["Parent"];
        List<int> PathTo(int id) // Session start excluded
        {
            var path = new List<int>();
            for (int? at = id; at is int known && ParentOf(known) is not null; at = ParentOf(known))
                path.Insert(0, known);
            return path;
        }
        IEnumerable<JsonObject> MovesOf(int id) => byId[id]["Moves"]!.AsArray().Select(move => move!.AsObject());
        bool IsStart(int id) => MovesOf(id).Any(move => TypeOf(move) == "StartGame");

        int rootId = saved.Single(p => p["Parent"] is null)["Id"]!.GetValue<int>();
        int current = (int)history["Current"]!;
        int? gameEnd = (int?)history["GameEnd"];
        var starts = saved.Select(p => (int)p["Id"]!).Where(IsStart).OrderBy(id => id).ToList();
        int? StartAbove(int id) => PathTo(id).Cast<int?>().FirstOrDefault(at => at is int known && IsStart(known));
        // The line followed: the one the player is on, else the game line, else the latest made.
        int? primary = StartAbove(current)
            ?? (gameEnd is int end ? StartAbove(end) : null)
            ?? (starts.Count > 0 ? (int?)starts[^1] : null);

        var root = new Rebuilt(null, new JsonArray(), (string?)byId[rootId]["Bookmark"]);
        var mapped = new Dictionary<int, Rebuilt> { [rootId] = root };
        var startingVp = 0;
        var used = history["Used"]?.AsObject().DeepClone().AsObject() ?? new JsonObject();

        // Each line's setup, in today's order, as positions under Session start (shared where the same).
        Rebuilt Insert(List<Step> steps, out List<Rebuilt> chain)
        {
            chain = new List<Rebuilt>();
            var at = root;
            foreach (var step in steps)
            {
                var key = step.Moves.ToJsonString();
                var next = at.Children.FirstOrDefault(child => child.OldId is null && child.Moves.ToJsonString() == key);
                if (next is null)
                {
                    next = new Rebuilt(at, step.Moves, null);
                    at.Children.Add(next);
                    if (step.StartingVictoryPoints)
                        next.Bookmark = ++startingVp == 1 ? History.StartingVictoryPoints : $"{History.StartingVictoryPoints}_{startingVp}";
                }
                chain.Add(next);
                at = next;
            }
            return at;
        }

        var lines = starts.Count > 0 ? starts : new List<int> { current };
        if (primary is int first) // inserted last, so it is the line redo follows
            lines = lines.Where(id => id != first).Append(first).ToList();
        List<Rebuilt> primaryChain = new();
        foreach (var line in lines)
        {
            var setup = OldSetup.From(PathTo(line).SelectMany(MovesOf));
            var last = Insert(setup.Steps(), out var chain);
            if (line == primary || primary is null)
                primaryChain = chain;
            if (!IsStart(line))
                continue;
            mapped[line] = last;
            last.Bookmark ??= (string?)byId[line]["Bookmark"];
        }

        // Everything after Start as it was, under the rebuilt setup's last position.
        foreach (var id in byId.Keys.OrderBy(id => id))
        {
            if (mapped.ContainsKey(id) || StartAbove(id) is not int start || id == start)
                continue;
            var parent = mapped[ParentOf(id)!.Value];
            var position = new Rebuilt(parent, byId[id]["Moves"]!.DeepClone().AsArray(), (string?)byId[id]["Bookmark"]) { OldId = id };
            parent.Children.Add(position);
            mapped[id] = position;
        }

        // Where redo goes: the old choice after Start; along the followed line's setup; elsewhere the latest made.
        foreach (var (id, position) in mapped)
            if ((int?)byId[id]["Next"] is int next && mapped.TryGetValue(next, out var to) && to.Parent == position)
                position.Next = to;
        for (var i = 0; i < primaryChain.Count; i++)
        {
            var before = i == 0 ? root : primaryChain[i - 1];
            before.Next ??= primaryChain[i];
        }
        foreach (var position in All(root))
            position.Next ??= position.Children.LastOrDefault();

        // Numbered again, each before its children.
        var numbered = All(root).ToList();
        for (var i = 0; i < numbered.Count; i++)
            numbered[i].Id = i;
        var positions = new JsonArray();
        foreach (var position in numbered)
            positions.Add(new JsonObject
            {
                ["Id"] = position.Id,
                ["Parent"] = position.Parent?.Id,
                ["Moves"] = position.Moves.DeepClone(),
                ["Bookmark"] = position.Bookmark,
                ["Next"] = position.Next?.Id,
            });
        if (startingVp > 0)
            used[History.StartingVictoryPoints] = startingVp;
        var currentNow = mapped.GetValueOrDefault(current) ?? primaryChain.LastOrDefault() ?? root;
        return new JsonObject
        {
            ["Positions"] = positions,
            ["Current"] = currentNow.Id,
            ["GameEnd"] = gameEnd is int gameEndId && mapped.TryGetValue(gameEndId, out var endNow) ? (JsonNode?)endNow.Id : null,
            ["Used"] = used,
        };
    }

    private static IEnumerable<Rebuilt> All(Rebuilt from)
    {
        yield return from;
        foreach (var child in from.Children)
            foreach (var below in All(child))
                yield return below;
    }

    private static string TypeOf(JsonObject move) => (string?)move["$type"] ?? "";

    private static JsonObject NewMove(string type, string? field = null, JsonNode? value = null)
    {
        var move = new JsonObject { ["$type"] = type };
        if (field is not null)
            move[field] = value;
        return move;
    }

    // A position of the migrated save: its moves, its bookmark, where redo goes; OldId: the old position it stands for
    // (after Start), null for a rebuilt setup position.
    private sealed class Rebuilt(Rebuilt? parent, JsonArray moves, string? bookmark)
    {
        public Rebuilt? Parent { get; } = parent;
        public JsonArray Moves { get; } = moves;
        public string? Bookmark { get; set; } = bookmark;
        public List<Rebuilt> Children { get; } = new();
        public Rebuilt? Next { get; set; }
        public int? OldId { get; init; }
        public int Id { get; set; }
    }

    // One position of a rebuilt setup: its moves, and whether the starting VP step begins with it.
    private sealed record Step(JsonArray Moves, bool StartingVictoryPoints = false);

    // What a line's old setup moves had chosen, as far as they went.
    private sealed class OldSetup
    {
        private JsonObject? _game, _map;
        private readonly List<JsonObject> _modes = new(), _adjustments = new(), _others = new();
        private readonly List<string> _players = new(), _turnOrder = new();
        private readonly Dictionary<string, JsonObject> _terrains = new(), _favours = new(), _changelings = new();
        private readonly List<int> _roundTiles = new(), _passTiles = new();
        private bool _roundTilesConfirmed, _started;

        public static OldSetup From(IEnumerable<JsonObject> moves)
        {
            var setup = new OldSetup();
            foreach (var move in moves)
                setup.Read(move);
            return setup;
        }

        private void Read(JsonObject move)
        {
            string Text(string field) => (string?)move[field] ?? "";
            int Number(string field) => (int?)move[field] ?? -1;
            switch (TypeOf(move))
            {
                case "ChooseGame": _game = move; break;
                case "SetMode": _modes.Add(move); break;
                case "AddPlayer": _players.Add(Text("Faction")); break;
                case "RemovePlayer":
                    _players.Remove(Text("Faction"));
                    _terrains.Remove(Text("Faction"));
                    _favours.Remove(Text("Faction"));
                    break;
                case "ChooseStartingTerrain": _terrains[Text("Player")] = move; break;
                case "TakeFavour": _favours[Text("Player")] = move; break;
                case "ChooseChangelingTerrains": _changelings[Text("Player")] = move; break;
                case "ConfirmFactions" or "ConfirmTurnOrder": break;
                case "ChooseTurnOrder":
                    _turnOrder.Add(Text("Faction"));
                    if (_players.Count - _turnOrder.Count == 1) // the last place filled at once
                        _turnOrder.Add(_players.First(player => !_turnOrder.Contains(player)));
                    break;
                case "UnchooseTurnOrder":
                    if (_turnOrder.IndexOf(Text("Faction")) is var place and >= 0)
                        _turnOrder.RemoveRange(place, _turnOrder.Count - place);
                    break;
                case "AdjustStartingVictoryPoints": _adjustments.Add(move); break;
                case "ChooseMap" or "ChooseCustomMap": _map = move; break;
                case "ChooseRoundTile": _roundTiles.Add(Number("Tile")); break;
                case "UnchooseRoundTile":
                    if (_roundTiles.IndexOf(Number("Tile")) is var round and >= 0)
                        _roundTiles.RemoveRange(round, _roundTiles.Count - round);
                    break;
                case "ConfirmRoundTiles": _roundTilesConfirmed = true; break;
                case "AddPassTile": _passTiles.Add(Number("Tile")); break;
                case "RemovePassTile": _passTiles.Remove(Number("Tile")); break;
                case "StartGame": _started = true; break;
                default: _others.Add(move); break; // kept, just before Start
            }
        }

        private static FactionKind? KindOf(string faction) =>
            Enum.TryParse<Faction>(faction, out var known) ? Factions.Kind(known) : null;

        // The setup in today's order, one position a step, as far as the old moves went.
        public List<Step> Steps()
        {
            var steps = new List<Step>();
            void Add(params JsonObject[] moves) => steps.Add(new Step(new JsonArray(moves.Select(move => (JsonNode)move.DeepClone()).ToArray())));
            if (_game is null)
                return steps;
            Add(_game);
            foreach (var mode in _modes)
                Add(mode);
            if (_map is null)
                return steps;
            Add(_map);
            foreach (var tile in _roundTiles)
                Add(NewMove("ChooseRoundTile", "Tile", tile));
            if (!_roundTilesConfirmed)
                return steps;
            Add(NewMove("ConfirmRoundTiles"));

            var options = _game["Options"] as JsonObject;
            bool calculator = (bool?)options?["Calculator"] ?? false, inProgress = (bool?)options?["SetUpInProgress"] ?? false;
            int? archivistsTile = _players.Contains(nameof(Faction.Archivists)) && _passTiles.Count > 0 ? _passTiles[^1] : null;
            foreach (var tile in _passTiles.Where(tile => tile != archivistsTile).OrderBy(tile => tile))
                Add(NewMove("AddPassTile", "Tile", tile));
            if (!_started)
                return steps;
            Add(NewMove("ConfirmPassTiles"));

            // The turn order (Calculator and a game in progress: the order the factions were added).
            var order = calculator || inProgress || _turnOrder.Count == 0
                ? _players
                : _turnOrder.Concat(_players.Where(player => !_turnOrder.Contains(player))).ToList();
            foreach (var faction in order)
            {
                Add(NewMove("AddPlayer", "Faction", faction));
                if (KindOf(faction) is FactionKind.Ice or FactionKind.Variable && _terrains.TryGetValue(faction, out var terrain))
                    Add(terrain);
                if (_favours.TryGetValue(faction, out var favour))
                    Add(favour);
                if (faction == nameof(Faction.Archivists) && archivistsTile is int extra)
                    Add(NewMove("AddPassTile", "Tile", extra));
            }
            Add(NewMove("ConfirmFactions"));
            if (!inProgress)
                foreach (var faction in order.Where(faction => KindOf(faction) == FactionKind.Volcano))
                    if (_terrains.TryGetValue(faction, out var terrain))
                        Add(terrain);
            foreach (var faction in order)
                if (_changelings.TryGetValue(faction, out var changelings))
                    Add(changelings);
            var startingVictoryPoints = !calculator && !inProgress;
            if (startingVictoryPoints)
                steps[^1] = steps[^1] with { StartingVictoryPoints = true };
            // The starting VP changes, those to one faction in a row in one position.
            for (var i = 0; i < _adjustments.Count;)
            {
                var player = (string?)_adjustments[i]["Player"];
                var run = _adjustments.Skip(i).TakeWhile(move => (string?)move["Player"] == player).ToArray();
                Add(run);
                i += run.Length;
            }
            foreach (var other in _others)
                Add(other);
            if (startingVictoryPoints)
                Add(NewMove("StartGame"));
            return steps;
        }
    }
}
