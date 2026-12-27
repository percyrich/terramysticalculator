using Core;
using static Core.Tests.TestHelpers;

namespace Core.Tests;

// The community expansion's snow factions: Snow, the Arctic Beavers and the Snow Sprites with their special power token.
public class TerraNovaSnowTests
{
    private const Faction Be = Faction.ArcticBeavers;
    private const Faction Sp = Faction.SnowSprites;
    private const Faction Le = Faction.Leprechauns; // Swamp

    private static GameState AtFactions(bool expansion = true, TwoPlayerVariant variant = TwoPlayerVariant.None)
    {
        var s = Play(new ChooseGame(GameKind.TerraNova, new GameOptions(TerraNova: new TerraNovaOptions(variant, CommunityExpansion: expansion))),
            new ChooseMap(MapId.TerraNova));
        s = PlayFrom(s, new[] { 16, 9, 10, 11, 12 }.Select(tile => (Move)new ChooseRoundTile(tile)).Append(new ConfirmRoundTiles()).ToArray()); // 2 VP a spade
        if (expansion)
            s = PlayFrom(s, new Move[] { new ChooseEndgameScoring(EndgameScoring.LargestNetwork) }
                .Concat(new[] { 6, 7, 8, 9, 10, 11 }.Take(variant == TwoPlayerVariant.None ? 6 : 5).Select(id => (Move)new ChoosePowerAction(id))).Append(new ConfirmPowerActions()).ToArray());
        return PlayFrom(s, new[] { 10, 11, 13, 14, 15 }.Select(tile => (Move)new AddPassTile(tile)).Append(new ConfirmPassTiles()).ToArray());
    }

    // Round 1, the snow faction (starting on Desert, hexes 2 and 7) to act, everyone with 100 coins.
    private static GameState Start(Faction snow, bool rich = true)
    {
        var s = PlayFrom(AtFactions(), new AddPlayer(snow), new ChooseStartingTerrain(snow, Terrain.Desert), new AddPlayer(Le), new ConfirmFactions(),
            StartAt(snow, 0, 2), StartAt(Le, 0, 20), StartAt(Le, 1, 26), StartAt(snow, 1, 7), new PickPassTile(Le, 13), new PickPassTile(snow, 10));
        return !rich ? s : s with { Players = new ValueList<PlayerState>(s.Players.Select(p => p with { Coins = 100, VictoryPoints = 0 })) };
    }

    private static string Refusal(GameState state, Move move)
    {
        var result = Rules.Apply(state, move);
        Assert.False(result.Accepted, $"{move} should have been refused.");
        return result.Issues[0].Message;
    }

    // The other passes, and the snow faction has its turn again.
    private static GameState Again(GameState s, Faction snow)
    {
        s = PlayFrom(s, End(snow));
        return s.ActivePlayer == snow ? s : PlayFrom(s, PassKeeping(Le), End(Le));
    }

    private static GameState WithPower(GameState s, Faction f, Power power) => s.WithPlayer(s[f] with { Power = power });

    // The k-th house's hex upgraded to a trading post, then this palace (0 left, 1 right).
    private static GameState Palace(GameState s, Faction f, int hex, int number, int post = 0)
    {
        s = Again(PlayFrom(s, UpgradeTo(f, PieceKind.TradingPost, post, hex)), f);
        return PlayFrom(s, UpgradeTo(f, PieceKind.Stronghold, number, hex));
    }

    // ---------- Snow ----------

    [Fact]
    public void They_come_with_the_community_expansion_one_to_a_game_on_a_terrain_nobody_has()
    {
        Assert.Contains("community expansion", Refusal(AtFactions(expansion: false), new AddPlayer(Be)));
        var s = PlayFrom(AtFactions(), new AddPlayer(Le), new AddPlayer(Be));
        Assert.Contains("choose another", Refusal(s, new ChooseStartingTerrain(Be, Terrain.Swamp)));
        Assert.Contains("five on the map", Refusal(s, new ChooseStartingTerrain(Be, Terrain.Mountain)));
        var three = PlayFrom(AtFactions(), new AddPlayer(Be), new ChooseStartingTerrain(Be, Terrain.Desert));
        Assert.Contains("only one snow faction", Refusal(three, new AddPlayer(Sp)));
        Assert.Contains("starting terrain", Refusal(three, new AddPlayer(Faction.SandCats)));
    }

    [Fact]
    public void The_planner_s_neutral_colour_can_t_be_their_starting_terrain()
    {
        var s = AtFactions(variant: TwoPlayerVariant.Planner);
        var marks = s.NeutralMarks!.Value.Where(mark => mark.Terrain == Terrain.Desert).Take(2).ToList();
        s = PlayFrom(s, new PlaceNeutralHouse(marks[0].Hex), new PlaceNeutralHouse(marks[1].Hex), new AddPlayer(Be));
        Assert.Contains("neutral", Refusal(s, new ChooseStartingTerrain(Be, Terrain.Desert)));
        PlayFrom(s, new ChooseStartingTerrain(Be, Terrain.Lake));
    }

    [Fact]
    public void Any_hex_becomes_Snow_or_stops_being_it_for_1_spade()
    {
        var s = Start(Be);
        Assert.Equal(Terrain.Ice, s.HexTerrain[2]);
        foreach (var hex in new[] { 1, 3, 12, 6, 5 }) // Forest, Swamp, Lake, Lake, Wasteland
            Assert.Equal(new Cost(Coins: 6, Workers: 0), Rules.TransformCost(s, Be, hex, Terrain.Ice));
        s = PlayFrom(s, new TransformTerrain(Be, 1, Terrain.Ice));
        Assert.Equal((94, 2), (s[Be].Coins, s[Be].VictoryPoints)); // the round tile: 2 VP a spade
        Assert.Contains("Snow", Refusal(Start(Be), new TransformTerrain(Be, 1, Terrain.Desert)));

        // Someone else digs it away again: 1 spade, to their own terrain.
        s = Start(Be) with { ActivePlayer = Le };
        s = s with { HexTerrain = s.HexTerrain.SetItem(27, Terrain.Ice) };
        s = PlayFrom(s, new TransformTerrain(Le, 27, Terrain.Swamp));
        Assert.Equal((94, Terrain.Swamp), (s[Le].Coins, s.HexTerrain[27]));
    }

    [Theory]
    [InlineData(Be, 7, 0, 20, 15)] // the first income's coins, then everything built
    [InlineData(Sp, 8, 0, 25, 9)]
    public void Their_boards(Faction f, int firstCoins, int firstPower, int coins, int power)
    {
        var s = Start(f, rich: false);
        Assert.Equal(7 + firstCoins + 6, s[f].Coins); // (6: the pass tile)
        Assert.Equal(firstPower, s[f].Income.Power);
        var player = PlayerState.New(f);
        Assert.Equal(f == Be ? new Power(1, 4, 3) : new Power(2, 2, 4), player.Power);
        foreach (var kind in Buildings.All)
            player = player.WithBank(kind, ValueList<Piece?>.Repeat(null, player.Bank(kind).Count));
        Assert.Equal(new Income(coins, 0, 0, power), player.Income);
    }

    // ---------- Arctic Beavers ----------

    [Fact]
    public void Beavers_dig_1_hex_beside_a_building_when_passing_and_can_t_build_on_it()
    {
        var s = Start(Be);
        s = PlayFrom(s with { Players = new(s.Players.Select(p => p with { Shipping = 3 })) }, PassKeeping(Be));
        Assert.Equal(1, s[Be].SpadesOwed);
        var targets = Rules.SpadeTargets(s, Be);
        Assert.Contains(1, targets);
        Assert.DoesNotContain(24, targets); // in reach by shipping only
        Assert.Contains("free spades", Refusal(s, End(Be)));
        PlayFrom(s, new ConvertPowerToCoin(Be));
        var dug = PlayFrom(s, new SpendSpades(Be, 1, Terrain.Ice));
        Assert.Equal((Terrain.Ice, 100, 2, false), (dug.HexTerrain[1], dug[Be].Coins, dug[Be].VictoryPoints, dug.SpadesPending));
        Assert.False(Rules.Apply(dug, new BuildOnSpadedHex(dug[Be].NextBuilding(PieceKind.Dwelling)!.Value, 1)).Accepted);
        PlayFrom(dug, End(Be));
        PlayFrom(s, new FinishSpades(Be), End(Be)); // or given up
    }

    [Fact]
    public void Beavers_left_palace_is_a_bridge_a_round()
    {
        var s = Palace(Start(Be), Be, 2, 0);
        Assert.Equal(5, s[Be].Income.Power);
        s = Again(s, Be);
        s = PlayFrom(s, new BonusBridge(Be, BonusSource.Stronghold));
        Assert.Equal((1, 100 - 10 - 14), (s[Be].BridgesOwed, s[Be].Coins));
    }

    [Fact]
    public void Beavers_right_palace_founds_a_town_of_any_size_and_no_other_after()
    {
        var s = Palace(Start(Be), Be, 2, 1);
        Assert.Equal(new[] { 2 }, Assert.Single(Rules.FormableTowns(s, Be)));
        Assert.False(Rules.Apply(s, End(Be)).Accepted);
        s = PlayFrom(s, new FormTown(Be, 11, 2)); // 9 VP
        Assert.Equal((9, false), (s[Be].VictoryPoints, s[Be].PalaceTownOwed));
        // Four buildings worth 7 elsewhere (with the house on 7): no town.
        foreach (var (hex, kind, number) in new[] { (5, PieceKind.TradingPost, 1), (6, PieceKind.TradingPost, 2), (16, PieceKind.TradingPost, 3) })
            s = s with { Map = s.Map.SetItem(hex, new Piece(Be, kind, number)) };
        Assert.Empty(Rules.FormableTowns(s, Be));
        PlayFrom(s, End(Be));
    }

    [Fact]
    public void Beavers_right_palace_already_in_a_town_founds_none()
    {
        var s = Start(Be);
        s = Again(PlayFrom(s, UpgradeTo(Be, PieceKind.TradingPost, 0, 2)), Be);
        s = s.WithPlayer(s[Be] with { TownHexes = ValueList.Of(2) });
        Assert.Empty(Rules.FormableTowns(PlayFrom(s, UpgradeTo(Be, PieceKind.Stronghold, 1, 2)), Be));
    }

    // ---------- Snow Sprites ----------

    [Fact]
    public void Only_the_Snow_Sprites_burn_power()
    {
        var s = Start(Sp);
        Assert.Equal(new Power(2, 0, 5), PlayFrom(WithPower(s, Sp, new Power(2, 2, 4)), new BurnPower(Sp))[Sp].Power);
        Assert.Contains("Snow Sprites", Refusal(Start(Be), new BurnPower(Be)));
        // Burned as needed for a power action.
        s = PlayFrom(WithPower(s, Sp, new Power(0, 4, 2)), new TakePowerAction(Sp, 9)); // 4 power: 7 coins
        Assert.Equal((new Power(4, 0, 0), 107), (s[Sp].Power, s[Sp].Coins));
    }

    [Fact]
    public void The_special_token_is_worth_3_and_moves_first()
    {
        var full = new Power(0, 0, 4).WithSpecial();
        Assert.Equal((5, 7, 3), (full.Bowl3, full.Usable, full.Special));
        Assert.Equal(new Power(2, 0, 3) { Special = 1 }, full.Spend(4));              // it and one other
        Assert.Equal(new Power(2, 0, 3) { Special = 3 }, full.Spend(2));              // less than 3: the others
        Assert.Equal(new Power(1, 0, 1) { Special = 1 }, new Power(0, 0, 1).WithSpecial().Spend(2)); // it alone, 1 wasted
        Assert.Equal(new Power(5, 0, 0) { Special = 1 }, full.Spend(7));
        Assert.False(full.CanSpend(8));
        Assert.Equal(new Power(1, 1, 0) { Special = 2 }, new Power(2, 0, 0) { Special = 1 }.Gain(1));
        Assert.Equal(new Power(0, 1, 1) { Special = 3 }, new Power(2, 0, 0) { Special = 1 }.Gain(3));
        Assert.Equal(new Power(0, 0, 1) { Special = 3 }, new Power(0, 2, 0) { Special = 2 }.BurnOnce(false));
        Assert.Equal(1, new Power(0, 2, 0) { Special = 2 }.BurnsFor(3, false));
    }

    [Fact]
    public void Sprites_left_palace_brings_the_token_which_converts_to_3_coins()
    {
        var s = Palace(Start(Sp), Sp, 2, 0);
        Assert.Equal((9, 3, 2), (s[Sp].Power.Total, s[Sp].Power.Special, s[Sp].Income.Power));
        var coins = s[Sp].Coins;
        Assert.Equal(coins + 3, PlayFrom(s, new ConvertSpecialToken(Sp))[Sp].Coins);
        Assert.Equal(coins + 3, PlayFrom(WithPower(s, Sp, new Power(8, 0, 1) { Special = 3 }), new ConvertPowerToCoin(Sp))[Sp].Coins); // all they have
        Assert.Contains("special token", Refusal(PlayFrom(s, new ConvertSpecialToken(Sp)), new ConvertSpecialToken(Sp)));
        // At the end: burned, then coins.
        s = EndGame.Finish(WithPower(s, Sp, new Power(5, 4, 0) { Special = 2 }), new List<GameEvent>());
        Assert.Equal((coins + 4) / 3, s.FinalScores.First(score => score.Faction == Sp).CoinPoints);
    }

    [Fact]
    public void Sprites_right_palace_scores_2_VP_for_a_kind_not_on_the_map()
    {
        var s = Palace(Start(Sp), Sp, 2, 1);
        Assert.Equal(2, s[Sp].VictoryPoints); // itself, their first palace
        s = Again(s, Sp);
        s = Again(PlayFrom(s, UpgradeTo(Sp, PieceKind.TradingPost, 0, 7)), Sp); // no trading post on the map (nor any house now)
        Assert.Equal(4, s[Sp].VictoryPoints);
        s = PlayFrom(s, new BuildDwelling(s[Sp].NextBuilding(PieceKind.Dwelling)!.Value, 6)); // a house, with 1 spade: 2 for the round tile, 2 for the kind
        Assert.Equal(8, s[Sp].VictoryPoints);
        s = Again(s, Sp);
        foreach (var (hex, _) in Rules.BridgeEdges(s).Where(edge => s.Map[edge.HexA] is null).Take(2).ToList()) // somewhere for bridges
            s = s with { Map = s.Map.SetItem(hex, new Piece(Sp, PieceKind.Dwelling, 7)) };
        s = PlayFrom(s, new BuildBridge(Sp));
        var spots = Rules.BridgeSpots(s, Sp);
        s = Again(PlayFrom(s, new PlaceBridge(Sp, spots[0].HexA, spots[0].HexB)), Sp);
        Assert.Equal(10, s[Sp].VictoryPoints);
        s = PlayFrom(s, new BuildBridge(Sp));
        spots = Rules.BridgeSpots(s, Sp);
        Assert.Equal(10, PlayFrom(s, new PlaceBridge(Sp, spots[0].HexA, spots[0].HexB))[Sp].VictoryPoints); // the second: nothing
        var after = Palace(Start(Sp), Sp, 2, 0);
        after = Palace(Again(after, Sp), Sp, 7, 1);
        Assert.Equal(0, after[Sp].VictoryPoints); // the left one was there already
    }

    // ---------- Setting up a position ----------

    [Fact]
    public void In_a_position_set_up_the_token_comes_and_goes_with_the_left_palace()
    {
        var options = new GameOptions(SetUpInProgress: true, TerraNova: new TerraNovaOptions(CommunityExpansion: true));
        var s = Play(new ChooseGame(GameKind.TerraNova, options), new ChooseMap(MapId.TerraNova));
        s = PlayFrom(s, new[] { 16, 9, 10, 11, 12 }.Select(tile => (Move)new ChooseRoundTile(tile)).Append(new ConfirmRoundTiles())
            .Append(new ChooseEndgameScoring(EndgameScoring.LargestNetwork)).Concat(new[] { 6, 7, 8, 9, 10, 11 }.Select(id => (Move)new ChoosePowerAction(id)))
            .Append(new ConfirmPowerActions()).Concat(new[] { 10, 11, 13, 14, 15 }.Select(tile => (Move)new AddPassTile(tile))).Append(new ConfirmPassTiles())
            .Concat(new Move[] { new AddPlayer(Sp), new ChooseStartingTerrain(Sp, Terrain.Desert), new AddPlayer(Le), new ConfirmFactions() }).ToArray());
        Assert.Equal(Phase.SettingUp, s.Phase);
        var left = new Piece(Sp, PieceKind.Stronghold, 0);
        s = PlayFrom(s, new EditBuilding(left, 2));
        Assert.Equal((9, 3), (s[Sp].Power.Total, s[Sp].Power.Special));
        s = PlayFrom(s, new EditBuilding(left, null));
        Assert.Equal(new Power(2, 2, 4), s[Sp].Power);
    }
}
