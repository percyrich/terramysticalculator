using Core;
using static Core.Tests.TestHelpers;

namespace Core.Tests;

// Setup, in order: game, map, round tiles, pass tiles, factions (the turn order), starting VP (ModeTests), Start;
// then starting dwellings and the pass tile picks.
public class SetupTests
{
    // ---------- Game and factions ----------

    [Fact]
    public void Initial_state_waits_for_the_game_to_be_chosen()
    {
        var s = GameState.Initial;
        Assert.Equal(Phase.ChoosingGame, s.Phase);
        Assert.Null(s.Game);
        Assert.Equal(0, s.Round);
        Assert.Empty(s.Players);
        Assert.Null(s.ActivePlayer);
        Assert.Equal(s.Layout.HexCount, s.Map.Count);
        Assert.Equal(s.Layout.HexCount, s.HexTerrain.Count);
        Assert.All(s.Map, hex => Assert.Null(hex));
        Assert.Equal(Config.TrackCount, s.PriestZones.Count);
        Assert.All(s.PriestZones, zone => Assert.All(zone, slot => Assert.Null(slot)));
        Assert.Empty(s.ChosenRoundTiles);
        Assert.Empty(s.PassTileBank);
        Assert.All(s.PassTileCoins, coins => Assert.Equal(0, coins));
    }

    [Fact]
    public void The_game_is_chosen_first_then_the_map()
    {
        Assert.False(Rules.Apply(GameState.Initial, new ChooseMap(MapId.Original)).Accepted);

        var s = Play(ChooseTM);
        Assert.Equal(Phase.ChoosingMap, s.Phase);
        Assert.Equal(GameKind.TerraMystica, s.Game);
        Assert.False(Rules.Apply(s, ChooseTM).Accepted); // only once
        Assert.Equal("Factions are chosen once the pass tiles are confirmed.", Assert.Single(Rules.Apply(s, new AddPlayer(G)).Issues).Message);
    }

    // ---------- Map ----------

    [Fact]
    public void Choosing_the_map_leads_to_the_round_tiles()
    {
        var s = Play(ChooseTM, new ChooseMap(MapId.Original));
        Assert.Equal(Phase.ChoosingRoundTiles, s.Phase);
        Assert.Equal(MapId.Original, s.ChosenMap);
        Assert.Equal(Maps.Base.HexTerrain, s.HexTerrain);
        Assert.False(Rules.Apply(s, new ChooseMap(MapId.FireAndIce)).Accepted); // chosen: Undo to change it
    }

    [Fact]
    public void Choosing_another_map_replaces_the_layout_and_terrain()
    {
        var s = Play(ChooseTM, new ChooseMap(MapId.FireAndIce));
        Assert.Equal(MapId.FireAndIce, s.ChosenMap);
        Assert.Equal(Maps.FireAndIce.Layout, s.Layout);
        Assert.Equal(Maps.FireAndIce.HexTerrain, s.HexTerrain);
        Assert.Equal(112, s.Map.Count);
    }

    // ---------- Round tiles ----------

    private static GameState ChoosingRoundTiles() => Play(ChooseTM, new ChooseMap(MapId.Original));

    [Fact]
    public void Round_tiles_are_numbered_in_the_order_chosen()
    {
        var result = Rules.Apply(PlayFrom(ChoosingRoundTiles(), new ChooseRoundTile(3)), new ChooseRoundTile(0));

        Assert.Equal(ValueList.Of(3, 0), result.State.ChosenRoundTiles);
        Assert.Contains<GameEvent>(new RoundTileChosen(0, 2), result.Events);
        Assert.False(Rules.Apply(result.State, new ChooseRoundTile(3)).Accepted); // already chosen
    }

    [Fact]
    public void Exactly_six_round_tiles_are_needed_to_proceed()
    {
        var five = PlayFrom(ChoosingRoundTiles(), Enumerable.Range(0, 5).Select(t => (Move)new ChooseRoundTile(t)).ToArray());
        Assert.False(Rules.Apply(five, new ConfirmRoundTiles()).Accepted);

        var six = PlayFrom(five, new ChooseRoundTile(8));
        Assert.Equal("All 6 round tiles have been chosen.", Assert.Single(Rules.Apply(six, new ChooseRoundTile(7)).Issues).Message);

        var proceeded = PlayFrom(six, new ConfirmRoundTiles());
        Assert.Equal(Phase.ChoosingPassTiles, proceeded.Phase);
        Assert.Equal(ValueList.Of(0, 1, 2, 3, 4, 8), proceeded.ChosenRoundTiles);
    }

    // ---------- Pass tiles ----------

    private static GameState ChoosingPassTiles() =>
        PlayFrom(ChoosingRoundTiles(), Concat(TestRoundTiles.Select(t => (Move)new ChooseRoundTile(t)).ToArray(),
            new Move[] { new ConfirmRoundTiles() }));

    [Fact]
    public void Pass_tiles_go_into_the_bank_in_the_order_chosen()
    {
        var s = PlayFrom(ChoosingPassTiles(), new AddPassTile(7), new AddPassTile(2));
        Assert.Equal(ValueList.Of<int?>(7, 2), s.PassTileBank);
        Assert.Equal("That pass tile is already in the game.", Assert.Single(Rules.Apply(s, new AddPassTile(2)).Issues).Message);
    }

    [Fact]
    public void Five_to_eight_pass_tiles_fix_the_number_of_factions()
    {
        var four = PlayFrom(ChoosingPassTiles(), new[] { 0, 1, 2, 3 }.Select(t => (Move)new AddPassTile(t)).ToArray());
        Assert.Equal("Choose at least 5 pass tiles (3 more than the number of factions, at least 2).",
            Assert.Single(Rules.Apply(four, new ConfirmPassTiles()).Issues).Message);

        var five = PlayFrom(four, new AddPassTile(4), new ConfirmPassTiles());
        Assert.Equal(Phase.ChoosingFactions, five.Phase);
        Assert.Equal(2, five.FactionCount);

        var eight = PlayFrom(four, new AddPassTile(4), new AddPassTile(5), new AddPassTile(6), new AddPassTile(7));
        Assert.Equal("At most 8 pass tiles: at most 5 factions play, with 3 more pass tiles than factions.",
            Assert.Single(Rules.Apply(eight, new AddPassTile(8)).Issues).Message);
        Assert.Equal(5, PlayFrom(eight, new ConfirmPassTiles()).FactionCount);
    }

    [Fact]
    public void Calculator_takes_any_round_tiles_and_all_pass_tiles_or_at_least_a_two_player_game_s()
    {
        var s = Play(ChooseCalculator, new ChooseMap(MapId.Original), new ChooseRoundTile(0), new ConfirmRoundTiles());
        Assert.Equal(ValueList.Of(0), s.ChosenRoundTiles); // rounds 2-6 blank

        var all = PlayFrom(s, new ConfirmPassTiles());
        Assert.Equal(PassTiles.For(GameKind.TerraMystica).Length, all.PassTileBank.Count);

        var three = PlayFrom(s, new AddPassTile(0), new AddPassTile(1), new AddPassTile(2));
        Assert.Equal("Choose at least 5 pass tiles, or none for all of them.", Assert.Single(Rules.Apply(three, new ConfirmPassTiles()).Issues).Message);
        Assert.True(Rules.Apply(PlayFrom(three, new AddPassTile(3), new AddPassTile(4)), new ConfirmPassTiles()).Accepted);
    }

    // ---------- Factions ----------

    [Fact]
    public void Adding_a_faction_creates_its_player_with_a_full_dwelling_bank()
    {
        var p = PlayFrom(Choosing(2), new AddPlayer(M))[M];

        Assert.Equal(PlayerColour.Blue, p.Colour);
        Assert.Equal(0, p.Coins);
        Assert.Equal(0, p.Workers);
        Assert.Equal(1, p.Shipping); // the Mermaids start with shipping 1
        Assert.Null(p.PassTile);
        Assert.Equal(Config.PriestsPerPlayer, p.PriestSupply.Count);
        Assert.Equal((Piece?)new Piece(M, PieceKind.Priest, 0), p.PriestSupply[0]); // gained first
        Assert.Empty(p.Priests);
        Assert.Equal(ValueList.Of(0, 2, 0, 0), p.TrackSteps); // the Mermaids start with 2 Water (no power for it)
        Assert.Equal(Config.DwellingsPerPlayer, p.DwellingBank.Count);
        for (var i = 0; i < Config.DwellingsPerPlayer; i++)
            Assert.Equal((Piece?)new Piece(M, PieceKind.Dwelling, i), p.DwellingBank[i]);
    }

    [Fact]
    public void A_faction_cannot_be_added_twice()
    {
        var before = PlayFrom(Choosing(2), new AddPlayer(G));
        var result = Rules.Apply(before, new AddPlayer(G));
        Assert.False(result.Accepted);
        Assert.Same(before, result.State);
    }

    [Fact]
    public void The_pass_tiles_set_how_many_factions_are_chosen()
    {
        var two = PlayFrom(Choosing(2), new AddPlayer(G));
        Assert.Equal("The pass tiles make this a 2-faction game: choose 1 more.", Assert.Single(Rules.Apply(two, new ConfirmFactions()).Issues).Message);
        two = PlayFrom(two, new AddPlayer(W));
        Assert.Equal("The pass tiles make this a 2-faction game, and all 2 are chosen.",
            Assert.Single(Rules.Apply(two, new AddPlayer(M)).Issues).Message);
        Assert.True(Rules.Apply(two, new ConfirmFactions()).Accepted);

        Assert.Equal("Choose at least one faction first.", Assert.Single(Rules.Apply(Choosing(2), new ConfirmFactions()).Issues).Message);
        Assert.Equal("Calculator plays one faction.",
            Assert.Single(Rules.Apply(PlayFrom(Choosing(GameOptions.All with { Calculator = true }), new AddPlayer(G)), new AddPlayer(W)).Issues).Message);
    }

    [Fact]
    public void The_factions_are_the_turn_order_in_the_order_chosen()
    {
        var s = PlayFrom(Choosing(3), new AddPlayer(M), new AddPlayer(G), new AddPlayer(W));
        Assert.Empty(s.TurnOrder);
        s = PlayFrom(s, new ConfirmFactions());
        Assert.Equal(ValueList.Of(M, G, W), s.TurnOrder);
        Assert.Equal(Phase.SettingStartingVictoryPoints, s.Phase);
        Assert.Null(s.ActivePlayer);
        Assert.False(Rules.Apply(s, new AddPlayer(Faction.Darklings)).Accepted); // factions final
        Assert.Equal("Turn order is not being chosen now.", Assert.Single(Rules.Apply(s, new ChooseTurnOrder(M)).Issues).Message);
    }

    [Fact]
    public void Starting_resources_come_with_the_confirmed_factions()
    {
        var choosing = PlayFrom(Choosing(2), new AddPlayer(W), new AddPlayer(G));
        Assert.Equal(0, choosing[G].Coins);
        var s = PlayFrom(choosing, new ConfirmFactions());
        Assert.Equal(Config.StartingCoins, s[W].Coins);
        Assert.Equal(3, s[G].Workers);
        Assert.Equal(Config.StartingVictoryPoints, s[W].VictoryPoints);
        Assert.Equal(0, s.Round);
    }

    [Fact]
    public void One_faction_alone_plays_in_Calculator_with_its_starting_dwellings_next()
    {
        var s = Play(Confirmed(G));
        Assert.Equal(Phase.PlacingDwellings, s.Phase); // no starting VP step
        Assert.Equal(ValueList.Of(G), s.TurnOrder);
        Assert.Equal(PlayMode.Free, s.Mode);
        Assert.Equal(Config.StartingVictoryPoints, s[G].VictoryPoints);
        Assert.False(Rules.Apply(s, new SetMode(PlayMode.Lenient)).Accepted);
    }

    [Fact]
    public void The_Archivists_add_one_more_pass_tile_before_anything_else()
    {
        var fan = GameOptions.All with { Landscapes = false, FanFactions = true };
        var s = PlayFrom(Choosing(fan, 2), new AddPlayer(Faction.Archivists));
        Assert.True(s[Faction.Archivists].ExtraBankTileOwed);
        Assert.Equal("The Archivists add a pass tile to the bank first.", Assert.Single(Rules.Apply(s, new AddPlayer(W)).Issues).Message);
        Assert.Equal("The Archivists add a pass tile to the bank first.", Assert.Single(Rules.Apply(s, new ConfirmFactions()).Issues).Message);
        Assert.Equal("That pass tile is already in the game.", Assert.Single(Rules.Apply(s, new AddPassTile(9)).Issues).Message);

        var history = new History(GameState.Initial);
        foreach (var move in Concat(ToFactions(fan, 2), new Move[] { new AddPlayer(Faction.Archivists), new AddPassTile(8) }))
            Assert.True(history.Apply(move).Accepted);
        s = history.Current;
        Assert.False(s[Faction.Archivists].ExtraBankTileOwed);
        Assert.Equal(ValueList.Of<int?>(0, 1, 3, 5, 9, 8), s.PassTileBank); // at the end of the bank
        Assert.Equal(2, s.FactionCount); // still a two-faction game
        Assert.StartsWith("Archivists add a pass tile to the bank (", GameLog.Describe(history.Log()[^1]));
        Assert.False(Rules.Apply(s, new AddPassTile(7)).Accepted); // only one
        Assert.Equal(Phase.SettingStartingVictoryPoints, PlayFrom(s, new AddPlayer(W), new ConfirmFactions()).Phase);
    }

    [Fact]
    public void The_Archivists_owe_nothing_when_every_pass_tile_is_in()
    {
        var calculator = GameOptions.All with { Calculator = true, Landscapes = false, FanFactions = true };
        var s = PlayFrom(Choosing(calculator), new AddPlayer(Faction.Archivists)); // none chosen: every pass tile
        Assert.False(s[Faction.Archivists].ExtraBankTileOwed);
        Assert.Equal(Phase.PlacingDwellings, PlayFrom(s, new ConfirmFactions()).Phase);
    }

    // ---------- Start ----------

    [Fact]
    public void Start_is_refused_before_the_starting_VP_step()
    {
        Assert.Equal("Finish the setup first.",
            Assert.Single(Rules.Apply(PlayFrom(Choosing(2), new AddPlayer(G)), new StartGame()).Issues).Message);
        Assert.Equal("The game has already started.", Assert.Single(Rules.Apply(Play(Placing(W, G)), new StartGame()).Issues).Message);
    }

    // ---------- Starting dwellings ----------

    [Fact]
    public void Start_pays_starting_coins_and_begins_snake_order_placement()
    {
        var s = Play(Placing(W, G));

        Assert.Equal(Phase.PlacingDwellings, s.Phase);
        Assert.Equal(ValueList.Of(W, G, G, W), s.PlacementQueue);
        Assert.Equal(W, s.ActivePlayer);
        Assert.Equal(Config.StartingCoins, s[W].Coins);
        Assert.Equal(Config.StartingCoins, s[G].Coins);
        Assert.Equal(3, s[W].Workers);
        Assert.Equal(3, s[G].Workers);
        Assert.Equal(0, s.Round);
    }

    [Fact]
    public void A_starting_dwelling_is_free_and_the_next_placement_follows_at_once()
    {
        var s = Play(Concat(Placing(W, G), new[] { StartAt(W, 0, WitchesStartA) }));

        Assert.Equal((Piece?)new Piece(W, PieceKind.Dwelling, 0), s.Map[WitchesStartA]);
        Assert.Null(s[W].DwellingBank[0]);
        Assert.Equal(Config.StartingCoins, s[W].Coins);
        Assert.Equal(G, s.ActivePlayer);
        Assert.Equal(ValueList.Of(G, G, W), s.PlacementQueue);
    }

    [Fact]
    public void Starting_dwellings_must_go_on_starting_terrain()
    {
        var result = Rules.Apply(Play(Placing(W)), StartAt(W, 0, 8)); // hex 8 is Wasteland

        Assert.False(result.Accepted);
        Assert.Equal("The Witches' starting dwellings must be placed on Forest.", Assert.Single(result.Issues).Message);
    }

    [Fact]
    public void Starting_dwellings_are_placed_in_turn_and_not_on_occupied_hexes()
    {
        var s = Play(Placing(W, G));
        Assert.False(Rules.Apply(s, StartAt(G, 0, GiantsStartA)).Accepted); // Witches place first

        s = PlayFrom(s, StartAt(W, 0, WitchesStartA));
        Assert.False(Rules.Apply(s, StartAt(G, 0, WitchesStartA)).Accepted); // occupied (and not Wasteland)
    }

    [Fact]
    public void Round_moves_are_refused_while_starting_dwellings_are_placed()
    {
        var s = Play(Placing(G));
        Assert.False(Rules.Apply(s, Build(G, 0, 4)).Accepted);
        Assert.False(Rules.Apply(s, new ConvertPowerToCoin(G)).Accepted);
        Assert.False(Rules.Apply(s, new Pass(G)).Accepted);
    }

    // ---------- Pass tile picks ----------

    private static readonly Move[] TwoPlayersPlaced = Concat(Placing(W, G), new[]
    {
        StartAt(W, 0, WitchesStartA), StartAt(G, 0, GiantsStartA), StartAt(G, 1, GiantsStartB), StartAt(W, 1, WitchesStartB),
    });

    [Fact]
    public void After_the_starting_dwellings_pass_tiles_are_picked_in_reverse_turn_order()
    {
        var s = Play(TwoPlayersPlaced);

        Assert.Equal(Phase.PickingPassTiles, s.Phase);
        Assert.Equal(G, s.ActivePlayer);
        Assert.Equal(ValueList.Of(G, W), s.PlacementQueue);
        Assert.False(Rules.Apply(s, new PickPassTile(W, 0)).Accepted);
        Assert.False(Rules.Apply(s, Build(G, 2, 4)).Accepted);
    }

    [Fact]
    public void Picking_takes_the_tile_out_of_the_bank()
    {
        var s = PlayFrom(Play(TwoPlayersPlaced), new PickPassTile(G, 5));

        Assert.Equal(5, s[G].PassTile);
        Assert.DoesNotContain((int?)5, s.PassTileBank);
        Assert.Equal(9, s.PassTileBank[3]); // the tiles after it close up to the left (bank 0, 1, 3, 5, 9)
        Assert.Null(s.PassTileBank[^1]);
        Assert.Equal(W, s.ActivePlayer);
        Assert.False(Rules.Apply(s, new PickPassTile(W, 5)).Accepted); // already taken
    }

    [Fact]
    public void After_the_last_pick_coins_go_on_the_bank_and_round_one_begins_with_income()
    {
        var s = Play(TwoPlayerStart);

        Assert.Equal(Phase.Playing, s.Phase);
        Assert.Equal(1, s.Round);
        Assert.Equal(W, s.ActivePlayer);
        Assert.False(s.ActionTaken);
        Assert.Empty(s.PlacementQueue);
        Assert.Equal(1, s.PassTileCoins[0]);   // left in the bank
        Assert.Equal(0, s.PassTileCoins[9]);   // picked by the Giants
        Assert.Equal(15, s[W].Coins);          // 15 starting; no coin income yet
        Assert.Equal(15, s[G].Coins);
        Assert.Equal(7, s[W].Workers);         // 3 starting + 1 base + 1 under each of two emptied slots + 1 (pass tile 3)
        Assert.Equal(6, s[G].Workers);         // 3 starting + 1 base + 2
        Assert.Equal(new Power(2, 10, 0), s[G].Power); // 5/7/0, and pass tile 9: 3 power
    }

    [Fact]
    public void A_solo_player_places_both_starting_dwellings()
    {
        var s = Play(SoloStart);
        Assert.Equal(1, s.Round);
        Assert.Equal(G, s.Map[GiantsStartA]?.Owner);
        Assert.Equal(G, s.Map[GiantsStartB]?.Owner);
        Assert.Equal(15, s[G].Coins);
        Assert.Equal(6, s[G].Workers);
    }

    [Fact]
    public void Picking_is_only_for_after_the_starting_dwellings()
    {
        Assert.False(Rules.Apply(Play(SoloStart), new PickPassTile(G, 0)).Accepted);
    }

    [Fact]
    public void Game_moves_are_refused_before_round_one()
    {
        var choosing = Play(Confirmed(G, W));
        Assert.False(Rules.Apply(choosing, Build(G, 0, 0)).Accepted);
        Assert.False(Rules.Apply(choosing, StartAt(G, 0, GiantsStartA)).Accepted);
        Assert.False(Rules.Apply(choosing, new ConvertPowerToCoin(G)).Accepted);
        Assert.False(Rules.Apply(choosing, new Pass(G)).Accepted);
        Assert.False(Rules.Apply(choosing, End(G)).Accepted);
    }
}
