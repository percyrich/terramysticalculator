using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Core;
using static Core.Tests.TestHelpers;

namespace Core.Tests;

// Saving and loading (SaveGame), and the game line (History.MarkGameLine).
public class SaveGameTests
{
    private static History Played(params Move[] moves)
    {
        var history = new History(GameState.Initial);
        foreach (var move in moves)
            Assert.True(history.Apply(move).Accepted, move.ToString());
        return history;
    }

    private static History RoundTrip(History history)
    {
        var loaded = SaveGame.FromJson(SaveGame.ToJson(history));
        Assert.Null(loaded.Error);
        Assert.Null(loaded.Problem);
        return loaded.History!;
    }

    [Fact]
    public void A_saved_game_loads_back_to_the_same_positions_bookmarks_and_place()
    {
        var history = Played(TwoPlayerStart);
        history.Apply(new ConvertWorkerToCoin(W));
        history.AddBookmark();
        history.Apply(new ConvertWorkerToCoin(W));
        history.Undo();
        history.Apply(new BurnPower(W));      // a second line from the bookmark
        history.Undo();

        var loaded = RoundTrip(history);
        Assert.Equal(history.Current, loaded.Current);
        Assert.Equal(history.Map(), loaded.Map());
        Assert.Equal(history.Log().Select(e => e.Position), loaded.Log().Select(e => e.Position));
        Assert.Equal(history.CanRedo, loaded.CanRedo);
        Assert.True(loaded.Redo());
        Assert.True(history.Redo());
        Assert.Equal(history.Current, loaded.Current);
    }

    [Fact]
    public void A_custom_map_is_saved_with_the_game()
    {
        var history = Played(ChooseTM, new ChooseCustomMap(MapTests.CustomRows(twelveTop: true)));
        var loaded = RoundTrip(history);
        Assert.Equal(MapId.Custom, loaded.Current.ChosenMap);
        Assert.Equal(history.Current.HexTerrain, loaded.Current.HexTerrain);
    }

    [Fact]
    public void Merged_setup_edits_replay_every_move()
    {
        var history = Played(Concat(
            TilesChosen(new ChooseGame(GameKind.TerraMystica, GameOptions.All with { SetUpInProgress = true, Calculator = true })),
            new Move[] { new AddPlayer(G), new ConfirmFactions() }));
        for (var i = 0; i < 7; i++)
            history.Apply(new EditResource(G, Resource.Coins, 1));
        Assert.Equal(22, history.Current[G].Coins);

        Assert.Equal(22, RoundTrip(history).Current[G].Coins);
    }

    [Fact]
    public void A_move_the_rules_now_refuse_stops_the_load_there_and_is_reported()
    {
        var data = Played(TwoPlayerStart).Export();
        data.Positions[^1] = data.Positions[^1] with { Moves = new Move[] { new PickPassTile(W, 8) } }; // not in the bank
        var loaded = History.Import(data, GameState.Initial, out LoadProblem? problem);
        Assert.NotNull(problem);
        Assert.Equal("That pass tile is not in the bank.", problem!.Reason);
        Assert.Equal(Phase.PickingPassTiles, loaded.Current.Phase); // as far as it could go
    }

    [Fact]
    public void Other_files_are_refused()
    {
        Assert.NotNull(SaveGame.FromJson("{ \"Format\": \"something else\" }").Error);
        Assert.NotNull(SaveGame.FromJson("not json").Error);
    }

    [Fact]
    public void Playing_the_game_line_by_hand_stays_on_it_and_leaving_it_shows()
    {
        var history = Played(TwoPlayerStart);
        history.Apply(new ConvertWorkerToCoin(W));
        history.Apply(Build(W, 2, 10));
        Assert.False(history.ActiveLineIsGameLine);
        history.MarkGameLine();
        Assert.True(history.ActiveLineIsGameLine);
        for (var i = 0; i < 2; i++)
            history.Undo();
        Assert.True(history.ActiveLineIsGameLine); // back along it, its end still ahead
        Assert.Equal(new GameLineStatus(true, 0, history.Log()[history.LogIndex].Position), history.GameLineStatus);

        history.Apply(new ConvertWorkerToCoin(W)); // the game's own move: still on the line, nothing new
        Assert.True(history.GameLineStatus!.OnLine);
        Assert.True(history.CanRedo);

        history.Apply(new BurnPower(W));             // off the line
        Assert.Equal(1, history.GameLineStatus!.Moves);
        Assert.False(history.ActiveLineIsGameLine);
        Assert.True(history.ReturnToGameLine());
        Assert.True(history.GameLineStatus!.OnLine);
        Assert.True(history.Redo());                 // along the game line, not the side line just made
        Assert.Equal(PieceKind.Dwelling, history.Current.Map[10]!.Value.Kind);

        var loaded = RoundTrip(history);
        Assert.True(loaded.HasGameLine);
        Assert.True(loaded.GameLineStatus!.OnLine);
    }

    [Fact]
    public void Leaving_the_game_line_bookmarks_where_it_was_left()
    {
        var history = Played(TwoPlayerStart);
        history.Apply(new ConvertWorkerToCoin(W));
        history.Apply(Build(W, 2, 10));
        history.MarkGameLine();
        history.Undo();
        int left = history.Log()[history.LogIndex].Position;
        Assert.Null(history.Log()[history.LogIndex].Bookmark);

        history.Apply(new BurnPower(W)); // off the line
        Assert.Equal(left, history.GameLineStatus!.LeftFrom);
        Assert.NotNull(history.Log().Single(entry => entry.Position == left).Bookmark);

        // Back on the line and off it the same way again: the bookmark stays as it is (one per position).
        Assert.True(history.ReturnToGameLine());
        Bookmark first = history.Log()[history.LogIndex].Bookmark!;
        history.Apply(new BurnPower(W));
        Assert.Equal(first, history.Log().Single(entry => entry.Position == left).Bookmark);
    }

    // ---------- Saves of format version 1 (the old setup order) ----------

    private static JsonObject Old(string type, params (string Field, JsonNode? Value)[] fields)
    {
        var move = new JsonObject { ["$type"] = type };
        foreach (var (field, value) in fields)
            move[field] = value;
        return move;
    }

    private static JsonObject OldStartAt(Faction f, int number, int hex) => Old("PlaceStartingDwelling",
        ("Dwelling", new JsonObject { ["Owner"] = f.ToString(), ["Kind"] = "Dwelling", ["Number"] = number }), ("Hex", hex));

    // A version 1 save: one position a group of moves, each the child of the main line's position before it, or of
    // Parent (a side line, left at once); the main line's last current.
    private static string Version1(params (JsonObject[] Moves, string? Bookmark, int? Parent)[] positions)
    {
        var saved = new JsonArray { new JsonObject { ["Id"] = 0, ["Parent"] = null, ["Moves"] = new JsonArray(), ["Bookmark"] = History.SessionStart } };
        var mainLine = new List<JsonObject> { saved[0]!.AsObject() };
        for (var i = 0; i < positions.Length; i++)
        {
            var (moves, bookmark, parent) = positions[i];
            var position = new JsonObject
            {
                ["Id"] = i + 1,
                ["Parent"] = parent ?? (int)mainLine[^1]["Id"]!,
                ["Moves"] = new JsonArray(moves.Select(move => (JsonNode)move.DeepClone()).ToArray()),
                ["Bookmark"] = bookmark,
            };
            saved.Add(position);
            if (parent is not null)
                continue;
            mainLine[^1]["Next"] = i + 1;
            mainLine.Add(position);
        }
        foreach (var position in saved)
            position!.AsObject().TryAdd("Next", null);
        return new JsonObject
        {
            ["Format"] = SaveGame.Format,
            ["Version"] = 1,
            ["History"] = new JsonObject
            {
                ["Positions"] = saved,
                ["Current"] = (int)mainLine[^1]["Id"]!,
                ["GameEnd"] = null,
                ["Used"] = new JsonObject { ["Setup"] = 1, [History.GameStart] = 1, ["R1_start"] = 1 },
            },
        }.ToJsonString();
    }

    private static (JsonObject[], string?, int?) At(params JsonObject[] moves) => (moves, null, null);

    private static string[] BookmarkNames(History history) =>
        history.Map().Vertices.Select(v => v.Bookmark?.Name).OfType<string>().ToArray();

    [Fact]
    public void A_version_1_save_has_its_setup_set_out_again_in_today_s_order()
    {
        var json = Version1(
            At(Old("ChooseGame", ("Game", "TerraMystica"), ("Options", null))),
            At(Old("AddPlayer", ("Faction", "Mermaids"))),
            At(Old("RemovePlayer", ("Faction", "Mermaids"))),
            At(Old("AddPlayer", ("Faction", "Witches"))),
            (new[] { Old("AddPlayer", ("Faction", "Darklings")) }, "Setup_1", 4), // a side line: dropped
            At(Old("AddPlayer", ("Faction", "Giants"))),
            At(Old("ConfirmFactions")),
            At(Old("ChooseTurnOrder", ("Faction", "Witches"))), // the Giants last at once
            At(Old("ConfirmTurnOrder")),
            At(Old("AdjustStartingVictoryPoints", ("Player", "Giants"), ("Delta", 5)), Old("AdjustStartingVictoryPoints", ("Player", "Giants"), ("Delta", -2))),
            At(Old("ChooseMap", ("Map", "Original"))),
            At(Old("ChooseRoundTile", ("Tile", 0))), At(Old("ChooseRoundTile", ("Tile", 1))), At(Old("ChooseRoundTile", ("Tile", 3))),
            At(Old("UnchooseRoundTile", ("Tile", 3))),
            At(Old("ChooseRoundTile", ("Tile", 2))), At(Old("ChooseRoundTile", ("Tile", 4))), At(Old("ChooseRoundTile", ("Tile", 6))),
            At(Old("ChooseRoundTile", ("Tile", 8))),
            At(Old("ConfirmRoundTiles")),
            At(Old("AddPassTile", ("Tile", 3))), At(Old("AddPassTile", ("Tile", 9))), At(Old("AddPassTile", ("Tile", 7))),
            At(Old("RemovePassTile", ("Tile", 7))),
            At(Old("AddPassTile", ("Tile", 0))), At(Old("AddPassTile", ("Tile", 1))), At(Old("AddPassTile", ("Tile", 5))),
            (new[] { Old("StartGame") }, History.GameStart, null),
            At(OldStartAt(W, 0, WitchesStartA)), At(OldStartAt(G, 0, GiantsStartA)), At(OldStartAt(G, 1, GiantsStartB)),
            At(OldStartAt(W, 1, WitchesStartB)),
            At(Old("PickPassTile", ("Player", "Giants"), ("Tile", 9))),
            (new[] { Old("PickPassTile", ("Player", "Witches"), ("Tile", 3)) }, "R1_start", null));

        var loaded = SaveGame.FromJson(json);
        Assert.Null(loaded.Error);
        Assert.Null(loaded.Problem);
        var history = loaded.History!;

        var expected = Play(Concat(Confirmed(W, G),
            new[] { new AdjustStartingVictoryPoints(G, 5), new AdjustStartingVictoryPoints(G, -2), new StartGame(),
                StartAt(W, 0, WitchesStartA), StartAt(G, 0, GiantsStartA), StartAt(G, 1, GiantsStartB), StartAt(W, 1, WitchesStartB) },
            Picks(W, G)));
        Assert.Equal(expected, history.Current);
        Assert.Equal(23, history.Current[G].VictoryPoints);
        Assert.Equal(new[] { History.SessionStart, History.StartingVictoryPoints, History.GameStart, "R1_start" }, BookmarkNames(history));
        Assert.Contains("Giants: Starting VP 20 → 23", history.Log().Select(entry => GameLog.Describe(entry))); // one record
        Assert.Contains("\"Version\": 2", SaveGame.ToJson(history));
        Assert.Equal(history.Current, RoundTrip(history).Current); // saved again as version 2
    }

    [Fact]
    public void A_version_1_Calculator_save_starts_its_dwellings_straight_after_the_faction()
    {
        var options = JsonNode.Parse(JsonSerializer.Serialize(GameOptions.All with { Calculator = true },
            new JsonSerializerOptions { Converters = { new JsonStringEnumConverter() } }));
        var json = Version1(
            At(Old("ChooseGame", ("Game", "TerraMystica"), ("Options", options))),
            At(Old("AddPlayer", ("Faction", "Giants"))),
            At(Old("ConfirmFactions")),
            At(Old("ChooseMap", ("Map", "Original"))),
            At(TestRoundTiles.Select(tile => Old("ChooseRoundTile", ("Tile", tile))).ToArray()),
            At(Old("ConfirmRoundTiles")),
            (new[] { Old("StartGame") }, History.GameStart, null),
            At(OldStartAt(G, 0, GiantsStartA)), At(OldStartAt(G, 1, GiantsStartB)),
            (new[] { Old("PickPassTile", ("Player", "Giants"), ("Tile", 9)) }, "R1_start", null));

        var loaded = SaveGame.FromJson(json);
        Assert.Null(loaded.Error);
        Assert.Null(loaded.Problem);
        Assert.Equal(Play(SoloStart), loaded.History!.Current);
        Assert.Equal(new[] { History.SessionStart, History.GameStart, "R1_start" }, BookmarkNames(loaded.History));
    }
}
