using Core;
using static Core.Tests.TestHelpers;

namespace Core.Tests;

// Terra Nova from the game being chosen to the start of round 1: its map, tiles, power actions, key tokens and boards.
public class TerraNovaSetupTests
{
    private const Faction Fa = Faction.Faeries;
    private const Faction Le = Faction.Leprechauns;

    private static readonly int[] Rounds = RoundTiles.For(GameKind.TerraNova).Take(5).ToArray();
    private static readonly int[] Passes = PassTiles.For(GameKind.TerraNova).ToArray(); // in the rules' order: 6 coins first
    private static readonly int[] Actions = PowerActions.For(GameKind.TerraNova).ToArray();

    private static Move Choose(TwoPlayerVariant variant = TwoPlayerVariant.None, bool expansion = false) =>
        new ChooseGame(GameKind.TerraNova, new GameOptions(TerraNova: new TerraNovaOptions(variant, CommunityExpansion: expansion)));

    // The game chosen, the standard map, five round tiles, confirmed.
    private static Move[] ToRoundTilesConfirmed(Move game) => Concat(
        new[] { game, new ChooseMap(MapId.TerraNova) },
        Rounds.Select(tile => (Move)new ChooseRoundTile(tile)).ToArray(),
        new Move[] { new ConfirmRoundTiles() });

    // Then this many pass tiles, confirmed: the factions are chosen next.
    private static Move[] ToFactions(Move game, int passTiles) => Concat(
        ToRoundTilesConfirmed(game),
        Passes.Take(passTiles).Select(tile => (Move)new AddPassTile(tile)).ToArray(),
        new Move[] { new ConfirmPassTiles() });

    private static string Refusal(GameState state, Move move) => Assert.Single(Rules.Apply(state, move).Issues).Message;

    // ---------- What is printed ----------

    [Fact]
    public void The_map_has_twelve_hexes_of_each_terrain_and_no_two_alike_touching()
    {
        var map = Maps.TerraNova;
        Assert.Equal(90, map.Layout.HexCount);
        foreach (var terrain in Rulesets.TerraNova.Wheel)
            Assert.Equal(12, map.HexTerrain.Count(t => t == terrain));
        Assert.Equal(30, map.HexTerrain.Count(t => t == Terrain.River));
        for (var hex = 0; hex < map.Layout.HexCount; hex++)
            if (map.HexTerrain[hex] != Terrain.River)
                Assert.DoesNotContain(map.HexTerrain[hex], map.Layout.Neighbours(hex).Select(n => map.HexTerrain[n]));
    }

    [Fact]
    public void The_map_has_the_25_bridge_places_printed_on_it()
    {
        Assert.Equal(25, Rules.BridgeEdges(GameState.StartingOn(Maps.TerraNova)).Count());
    }

    [Fact]
    public void Two_factions_share_each_of_the_five_terrains_with_the_usual_board()
    {
        // (The snow factions: TerraNovaSnowTests.)
        var factions = Factions.For(GameKind.TerraNova).Where(faction => Factions.Kind(faction) == FactionKind.Base).ToArray();
        Assert.Equal(10, factions.Length);
        foreach (var terrain in Rulesets.TerraNova.Wheel)
            Assert.Equal(2, factions.Count(faction => Factions.HomeTerrain(faction) == terrain));
        foreach (var faction in factions)
        {
            var player = PlayerState.New(faction);
            Assert.False(Factions.IsFanFaction(faction));
            Assert.Equal(new[] { 8, 4, 0, 2, 0 }, Buildings.All.Select(kind => player.Bank(kind).Count));
            Assert.Equal(new Power(2, 2, 4), player.Power);
            Assert.Empty(player.PriestSupply);
            Assert.Equal(new Income(2, 0, 0, faction == Faction.Faeries ? 2 : 0), player.Income); // the Faeries' ability
            // An income is printed for every slot; the last house and the right palace bring nothing.
            foreach (var kind in Buildings.All.Where(kind => player.Bank(kind).Count > 0))
                Assert.Equal(player.Bank(kind).Count, Factions.SlotIncome(faction, kind).Length);
            Assert.Equal(default, Factions.SlotIncome(faction, PieceKind.Dwelling)[7]);
            Assert.Equal(default, Factions.SlotIncome(faction, PieceKind.Stronghold)[1]);
        }
    }

    // Everything built: 2 coins, the houses, the trading posts, the left palace.
    [Theory]
    [InlineData(Faction.WaterSprites, 21, 9)]
    [InlineData(Faction.SeaDogs, 22, 11)]
    [InlineData(Faction.Leprechauns, 31, 13)]
    [InlineData(Faction.Inventors, 18, 9)]
    [InlineData(Faction.Faeries, 28, 14)]
    [InlineData(Faction.Druids, 24, 11)]
    [InlineData(Faction.Golems, 20, 11)]
    [InlineData(Faction.FireSprites, 22, 13)]
    [InlineData(Faction.SunWorshippers, 22, 11)]
    [InlineData(Faction.SandCats, 20, 11)]
    public void A_board_with_everything_built_brings(Faction faction, int coins, int power)
    {
        var player = PlayerState.New(faction);
        foreach (var kind in Buildings.All)
            player = player.WithBank(kind, ValueList<Piece?>.Repeat(null, player.Bank(kind).Count));
        Assert.Equal(new Income(coins, 0, 0, power), player.Income);
    }

    [Fact]
    public void Everyone_has_four_key_tokens_of_their_own_and_the_bank_is_empty()
    {
        var s = Play(Concat(ToFactions(Choose(), 5), new Move[] { new AddPlayer(Fa), new AddPlayer(Le) }));
        Assert.All(s.KeyBank, stack => Assert.Empty(stack));
        foreach (var player in s.Players)
            Assert.Equal(new[] { 4, 5, 6, 9 }, player.PersonalKeys!.Value.Select(key => KeyTiles.All[key.Id].VictoryPoints));
        Assert.Null(PlayerState.New(Faction.Giants).PersonalKeys);
    }

    [Fact]
    public void Tiles_are_described_in_Terra_Nova_s_words()
    {
        Assert.Equal("house: +2 VP", RoundTiles.Describe(Rounds[0]));
        Assert.Equal("4 power: shipping upgrade", PowerActions.Describe(Actions[2]));
        Assert.Equal("7 power: free palace", PowerActions.Describe(Actions[8]));
        Assert.Equal("9 VP", KeyTiles.Describe(KeyTiles.Personal(Fa)[3].Id));
    }

    // ---------- The setup ----------

    [Fact]
    public void Without_the_expansion_the_printed_scoring_and_power_actions_are_set()
    {
        var s = Play(ToRoundTilesConfirmed(Choose()));
        Assert.Equal(Phase.ChoosingPassTiles, s.Phase);
        Assert.Equal(EndgameScoring.LargestNetwork, s.EndgameScoring);
        Assert.Equal(Actions.Take(6), s.PowerActionsOnBoard);
    }

    [Theory]
    [InlineData(TwoPlayerVariant.Planner)]
    [InlineData(TwoPlayerVariant.LuckyDigger)]
    public void A_two_player_variant_has_five_power_actions_and_two_factions(TwoPlayerVariant variant)
    {
        var s = Play(ToRoundTilesConfirmed(Choose(variant)));
        Assert.Equal(new[] { 3, 4, 4, 4, 6 }, s.PowerActionsOnBoard.Select(id => PowerActions.All[id].Cost));
        Assert.Equal(1, s.PowerActionsOnBoard.Count(id => PowerActions.All[id].Bridges > 0));
        var five = PlayFrom(s, Passes.Take(5).Select(tile => (Move)new AddPassTile(tile)).ToArray());
        Assert.Equal("At most 5 pass tiles: at most 2 factions play, with 3 more pass tiles than factions.", Refusal(five, new AddPassTile(Passes[5])));
        Assert.Equal(2, PlayFrom(five, new ConfirmPassTiles()).FactionCount);
    }

    [Theory]
    [InlineData(TwoPlayerVariant.None, 6)]
    [InlineData(TwoPlayerVariant.Planner, 5)]
    public void With_the_expansion_the_scoring_then_the_power_actions_are_chosen(TwoPlayerVariant variant, int places)
    {
        var s = Play(ToRoundTilesConfirmed(Choose(variant, expansion: true)));
        Assert.Equal(Phase.ChoosingEndgameScoring, s.Phase);
        s = PlayFrom(s, new ChooseEndgameScoring(EndgameScoring.BestTown));
        Assert.Equal(EndgameScoring.BestTown, s.EndgameScoring);
        Assert.Equal(Phase.ChoosingPowerActions, s.Phase);
        Assert.Equal(places, Rules.PowerActionPlaces(s));

        // The last ones first: the board keeps the order they are chosen in, old and new together.
        var chosen = Actions.Reverse().Take(places).ToArray();
        foreach (var action in chosen)
        {
            Assert.Equal($"Choose {places} power actions first.", Refusal(s, new ConfirmPowerActions()));
            s = PlayFrom(s, new ChoosePowerAction(action));
        }
        Assert.Equal(chosen, s.PowerActionsOnBoard);
        Assert.Equal("That power action has already been chosen.", Refusal(s, new ChoosePowerAction(chosen[0])));
        Assert.Equal($"All {places} power actions have been chosen.", Refusal(s, new ChoosePowerAction(Actions[0])));
        Assert.Equal(Phase.ChoosingPassTiles, PlayFrom(s, new ConfirmPowerActions()).Phase);
    }

    [Fact]
    public void The_expansion_s_tiles_need_the_expansion()
    {
        var newRound = RoundTiles.For(GameKind.TerraNova).Last();
        var s = Play(Choose(), new ChooseMap(MapId.TerraNova));
        Assert.Equal("That round tile is from the community expansion, which is not in this game.", Refusal(s, new ChooseRoundTile(newRound)));
        Assert.True(Rules.Apply(Play(Choose(expansion: true), new ChooseMap(MapId.TerraNova)), new ChooseRoundTile(newRound)).Accepted);

        s = Play(ToRoundTilesConfirmed(Choose()));
        Assert.Equal("That pass tile is from the community expansion, which is not in this game.", Refusal(s, new AddPassTile(Passes[^1])));
        Assert.Equal(Passes.Take(8), Rules.UnchosenPassTiles(s));
    }

    [Fact]
    public void Seven_pass_tiles_make_the_biggest_game_four_factions()
    {
        var s = Play(Concat(ToRoundTilesConfirmed(Choose()), Passes.Take(7).Select(tile => (Move)new AddPassTile(tile)).ToArray()));
        Assert.Equal("At most 7 pass tiles: at most 4 factions play, with 3 more pass tiles than factions.", Refusal(s, new AddPassTile(Passes[7])));
        Assert.Equal(4, PlayFrom(s, new ConfirmPassTiles()).FactionCount);
    }

    [Fact]
    public void The_two_games_don_t_mix()
    {
        // Terra Mystica's pieces in Terra Nova.
        var nova = Play(Choose());
        Assert.Equal("That map is from another game.", Refusal(nova, new ChooseMap(MapId.Original)));
        nova = PlayFrom(nova, new ChooseMap(MapId.TerraNova));
        Assert.Equal("There is no such round tile.", Refusal(nova, new ChooseRoundTile(0)));
        Assert.Equal("There is no such pass tile.", Refusal(Play(ToRoundTilesConfirmed(Choose())), new AddPassTile(0)));
        Assert.Equal("The Giants are from another game.", Refusal(Play(ToFactions(Choose(), 5)), new AddPlayer(Faction.Giants)));

        // Terra Nova's in Terra Mystica.
        var mystica = Play(ChooseTM);
        Assert.Equal("That map is from another game.", Refusal(mystica, new ChooseMap(MapId.TerraNova)));
        Assert.Equal("There is no such round tile.", Refusal(PlayFrom(mystica, new ChooseMap(MapId.Original)), new ChooseRoundTile(Rounds[0])));
        Assert.Equal("The Golems are from another game.", Refusal(Choosing(2), new AddPlayer(Faction.Golems)));
        Assert.Equal(PowerActions.For(GameKind.TerraMystica), mystica.PowerActionsOnBoard);
        Assert.False(Rules.Apply(GameState.Initial,
            new ChooseGame(GameKind.TerraMystica, new GameOptions(TerraNova: new TerraNovaOptions(CommunityPatch: true)))).Accepted);
    }

    [Fact]
    public void Only_one_faction_of_each_colour_can_play()
    {
        var s = Play(Concat(ToFactions(Choose(), 5), new Move[] { new AddPlayer(Faction.WaterSprites) }));
        Assert.Contains("only one faction of each colour", Refusal(s, new AddPlayer(Faction.SeaDogs)));
    }

    // ---------- Custom maps ----------

    [Fact]
    public void A_custom_map_has_nine_rows_of_ten_and_only_the_five_terrains()
    {
        var s = Play(Choose());
        var rows = Maps.Rows(Maps.TerraNova.Layout, Maps.TerraNova.HexTerrain);
        var custom = PlayFrom(s, new ChooseCustomMap(rows));
        Assert.Equal(MapId.Custom, custom.ChosenMap);
        Assert.Equal(Maps.TerraNova.Layout, custom.Layout);

        Assert.Equal("A custom map has river and the five terrains of the wheel only.", Refusal(s, new ChooseCustomMap("P" + rows[1..])));
        Assert.Equal(Maps.TerraNovaCustomShapeRule,
            Refusal(s, new ChooseCustomMap(Maps.Rows(Maps.Base.Layout, Maps.Base.HexTerrain))));
        Assert.Equal(Maps.CustomShapeRule, Refusal(Play(ChooseTM), new ChooseCustomMap(rows)));
    }

    // ---------- To round 1 ----------

    // Faeries, then Leprechauns: two houses each, in turn order and back, then the pass tiles in reverse.
    private static Move[] TwoPlayerStart()
    {
        int[] Home(Terrain terrain) => Enumerable.Range(0, Maps.TerraNova.Layout.HexCount)
            .Where(hex => Maps.TerraNova.HexTerrain[hex] == terrain).Take(2).ToArray();
        int[] forest = Home(Terrain.Forest), swamp = Home(Terrain.Swamp);
        return Concat(ToFactions(Choose(), 5), new Move[]
        {
            new AddPlayer(Fa), new AddPlayer(Le), new ConfirmFactions(),
            StartAt(Fa, 0, forest[0]), StartAt(Le, 0, swamp[0]), StartAt(Le, 1, swamp[1]), StartAt(Fa, 1, forest[1]),
            new PickPassTile(Le, Passes[0]), new PickPassTile(Fa, Passes[2]),
        });
    }

    [Fact]
    public void There_is_no_starting_VP_step_and_VP_start_at_0()
    {
        var s = Play(Concat(ToFactions(Choose(), 5), new Move[] { new AddPlayer(Fa), new AddPlayer(Le), new ConfirmFactions() }));
        Assert.Equal(Phase.PlacingDwellings, s.Phase);
        Assert.Equal(Fa, s.ActivePlayer);
        Assert.All(s.Players, player => Assert.Equal((0, 7, 0), (player.VictoryPoints, player.Coins, player.Workers)));
    }

    [Fact]
    public void The_Sun_Worshippers_start_with_5_coins_and_place_a_third_house_last()
    {
        var s = Play(Concat(ToFactions(Choose(), 5),
            new Move[] { new AddPlayer(Faction.SunWorshippers), new AddPlayer(Le), new ConfirmFactions() }));
        Assert.Equal(5, s[Faction.SunWorshippers].Coins);
        Assert.Equal(ValueList.Of(Faction.SunWorshippers, Le, Le, Faction.SunWorshippers, Faction.SunWorshippers), s.PlacementQueue);
    }

    [Fact]
    public void Round_1_begins_with_the_boards_and_pass_tiles_income()
    {
        var s = Play(TwoPlayerStart());
        Assert.Equal((Phase.Playing, 1, Fa), (s.Phase, s.Round, s.ActivePlayer!.Value));
        // Leprechauns: 7, + 2 + 3 + 3, + 6 from the pass tile. Faeries: 7 + 8, and 3 + 2 power on 2/2/4.
        Assert.Equal((21, new Power(2, 2, 4)), (s[Le].Coins, s[Le].Power));
        Assert.Equal((15, new Power(0, 1, 7)), (s[Fa].Coins, s[Fa].Power));
        Assert.Equal(1, s.PassTileCoins[Passes[1]]); // a coin on those left
    }

    [Fact]
    public void A_Terra_Nova_game_saves_and_loads()
    {
        var history = new History(GameState.Initial);
        foreach (var move in TwoPlayerStart())
            Assert.True(history.Apply(move).Accepted);
        var loaded = SaveGame.FromJson(SaveGame.ToJson(history));
        Assert.Null(loaded.Error);
        Assert.Null(loaded.Problem);
        Assert.Equal(history.Current, loaded.History!.Current);
    }

    [Fact]
    public void Terra_Mystica_s_saves_don_t_mention_Terra_Nova()
    {
        var history = new History(GameState.Initial);
        history.Apply(ChooseTM);
        Assert.DoesNotContain("TerraNova", SaveGame.ToJson(history));
    }
}
