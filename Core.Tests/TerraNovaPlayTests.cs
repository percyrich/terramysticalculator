using Core;
using static Core.Tests.TestHelpers;

namespace Core.Tests;

// Terra Nova in play, without the factions' abilities: what things cost, houses and palaces, power from neighbours' builds,
// bridges, sailing, towns, the conversions between rounds, and whole games of five rounds.
public class TerraNovaPlayTests
{
    private const Faction Fa = Faction.Faeries;
    private const Faction Le = Faction.Leprechauns;

    private const int ShippingRoundTile = 15; // 2 VP each time shipping goes up

    // Hexes of the standard map (row, column from 0: hex = 10 × row + column).
    private const int FaeriesA = 4, FaeriesB = 16;         // Forest: 4 touches 3 (Swamp) and 5; 16 touches 6 and 15
    private const int LeprechaunsA = 3, LeprechaunsB = 56; // Swamp
    private const int WastelandByFaeriesA = 5;             // 1 spade from Forest
    private const int LakeByFaeriesB = 6;                  // 1 spade
    private const int DesertByFaeriesB = 15;               // 2 spades

    // The Faeries and the Leprechauns at the start of round 1, Faeries first: 3 coins and 3 power, and 6 coins, from their pass tiles.
    private static GameState Start(int firstRoundTile = 9, Faction second = Le, int[]? homes = null)
    {
        var rounds = new[] { firstRoundTile }.Concat(RoundTiles.For(GameKind.TerraNova).Where(tile => tile != firstRoundTile)).Take(5);
        var passes = PassTiles.For(GameKind.TerraNova).Take(5).ToArray();
        homes ??= new[] { LeprechaunsA, LeprechaunsB };
        return Play(new Move[] { new ChooseGame(GameKind.TerraNova), new ChooseMap(MapId.TerraNova) }
            .Concat(rounds.Select(tile => (Move)new ChooseRoundTile(tile)))
            .Append(new ConfirmRoundTiles())
            .Concat(passes.Select(tile => (Move)new AddPassTile(tile)))
            .Concat(new Move[]
            {
                new ConfirmPassTiles(), new AddPlayer(Fa), new AddPlayer(second), new ConfirmFactions(),
                StartAt(Fa, 0, FaeriesA), StartAt(second, 0, homes[0]), StartAt(second, 1, homes[1]), StartAt(Fa, 1, FaeriesB),
                new PickPassTile(second, passes[0]), new PickPassTile(Fa, passes[3]),
            }).ToArray());
    }

    // The same with plenty of coins, and all 8 power in bowl 3.
    private static GameState Rich(GameState s, int coins = 200) =>
        s with { Players = new ValueList<PlayerState>(s.Players.Select(p => p with { Coins = coins, Power = new Power(0, 0, 8) })) };

    // The Faeries' turn again: they end theirs, and the Leprechauns pass (once).
    private static GameState Again(GameState s)
    {
        s = PlayFrom(s, End(Fa));
        return s.ActivePlayer == Le ? PlayFrom(s, PassKeeping(Le), End(Le)) : s;
    }

    private static string Refusal(GameState state, Move move)
    {
        var result = Rules.Apply(state, move);
        Assert.False(result.Accepted, $"{move} should have been refused.");
        return result.Issues[0].Message;
    }

    // The pass tiles nobody holds.
    private static List<int> Bank(GameState s) => s.PassTileBank.OfType<int>().ToList();

    // ---------- Costs ----------

    [Fact]
    public void A_house_costs_4_coins_and_each_spade_6()
    {
        var s = Rich(Start());
        Assert.Equal(200 - 4 - 6, PlayFrom(s, Build(Fa, 2, WastelandByFaeriesA))[Fa].Coins);
        Assert.Equal(200 - 4 - 12, PlayFrom(s, Build(Fa, 2, DesertByFaeriesB))[Fa].Coins);
        Assert.Equal(200 - 12, PlayFrom(s, new TransformTerrain(Fa, DesertByFaeriesB, Terrain.Forest))[Fa].Coins);
    }

    [Fact]
    public void Hexes_are_only_turned_into_home_terrain()
    {
        var s = Rich(Start());
        Assert.Equal("The Faeries can only turn hexes into their home terrain, Forest.",
            Refusal(s, new TransformTerrain(Fa, DesertByFaeriesB, Terrain.Lake)));
        Assert.Equal(Terrain.Forest, Assert.Single(Rules.TransformChoices(s, Fa, DesertByFaeriesB)).To);
        s = PlayFrom(s, new TakePowerAction(Fa, 10)); // 1 spade
        Assert.Equal("The Faeries can only turn hexes into their home terrain, Forest.",
            Refusal(s, new SpendSpades(Fa, DesertByFaeriesB, Terrain.Swamp)));
    }

    [Fact]
    public void A_trading_post_costs_7_coins_beside_a_neighbour_and_10_alone()
    {
        var s = Rich(Start());
        Assert.Equal(193, PlayFrom(s, UpgradeTo(Fa, PieceKind.TradingPost, 0, FaeriesA))[Fa].Coins);
        Assert.Equal(190, PlayFrom(s, UpgradeTo(Fa, PieceKind.TradingPost, 0, FaeriesB))[Fa].Coins);
    }

    [Fact]
    public void Either_palace_may_be_built_first()
    {
        var s = PlayFrom(Rich(Start()), UpgradeTo(Fa, PieceKind.TradingPost, 0, FaeriesA));
        s = PlayFrom(Again(s), UpgradeTo(Fa, PieceKind.TradingPost, 1, FaeriesB));
        s = Again(s);
        var coins = s[Fa].Coins;
        var income = s[Fa].Income;

        var right = PlayFrom(s, UpgradeTo(Fa, PieceKind.Stronghold, 1, FaeriesA));
        Assert.Equal(coins - 14, right[Fa].Coins);
        Assert.Equal((false, true), (right[Fa].LeftPalaceBuilt, right[Fa].RightPalaceBuilt));
        // The right palace gives no income; the trading post that went back takes its 3 coins and power with it.
        Assert.Equal(income.Coins - 3, right[Fa].Income.Coins);

        var left = PlayFrom(s, UpgradeTo(Fa, PieceKind.Stronghold, 0, FaeriesA));
        Assert.Equal((true, false), (left[Fa].LeftPalaceBuilt, left[Fa].RightPalaceBuilt));
        Assert.Equal(income.Coins - 3 + 2, left[Fa].Income.Coins);

        var both = PlayFrom(Again(right), UpgradeTo(Fa, PieceKind.Stronghold, 0, FaeriesB));
        Assert.Equal((true, true), (both[Fa].LeftPalaceBuilt, both[Fa].RightPalaceBuilt));
        Assert.Equal("That palace has already been built.", Refusal(Again(right), UpgradeTo(Fa, PieceKind.Stronghold, 1, FaeriesB)));
    }

    [Fact]
    public void Terra_Mystica_s_stronghold_isn_t_a_palace()
    {
        var witches = PlayerState.New(W).WithBank(PieceKind.Stronghold, ValueList.Of((Piece?)null));
        Assert.True(witches.StrongholdBuilt);
        Assert.False(witches.LeftPalaceBuilt || witches.RightPalaceBuilt);
    }

    // ---------- Power from neighbours' builds ----------

    [Fact]
    public void Neighbours_gain_1_power_for_each_building_next_to_a_build_at_no_cost()
    {
        var s = Start();
        s = s.WithPlayer(s[Fa] with { Coins = 100 }).WithPlayer(s[Le] with { Power = new Power(8, 0, 0) });
        var next = PlayFrom(s, UpgradeTo(Fa, PieceKind.TradingPost, 0, FaeriesA));
        Assert.Empty(next.PowerOffers);
        Assert.Equal((new Power(7, 1, 0), 0), (next[Le].Power, next[Le].VictoryPoints));
        PlayFrom(next, End(Fa)); // nothing to wait for

        // Two buildings next to the hex: 1 each, though one of them is a trading post.
        var two = s with
        {
            Map = s.Map.SetItem(LeprechaunsA, new Piece(Le, PieceKind.TradingPost, 0)).SetItem(WastelandByFaeriesA, new Piece(Le, PieceKind.Dwelling, 2)),
        };
        Assert.Equal(new Power(6, 2, 0), PlayFrom(two, UpgradeTo(Fa, PieceKind.TradingPost, 0, FaeriesA))[Le].Power);
    }

    // ---------- Power actions ----------

    [Fact]
    public void Two_free_spades_do_two_hexes_with_one_house_and_no_more_can_be_bought()
    {
        var s = PlayFrom(Rich(Start()), new TakePowerAction(Fa, 11));
        Assert.Equal(new Power(6, 0, 2), s[Fa].Power);

        var two = PlayFrom(s, new SpendSpades(Fa, WastelandByFaeriesA, Terrain.Forest));
        Assert.Equal("That needs 2 spades but only 1 is left, and no more can be bought now.",
            Refusal(two, new SpendSpades(Fa, DesertByFaeriesB, Terrain.Forest)));
        two = PlayFrom(two, new SpendSpades(Fa, LakeByFaeriesB, Terrain.Forest));
        two = PlayFrom(two, new BuildOnSpadedHex(new Piece(Fa, PieceKind.Dwelling, 2), LakeByFaeriesB));
        Assert.Equal(196, two[Fa].Coins);
        Assert.False(Rules.Apply(two, new BuildOnSpadedHex(new Piece(Fa, PieceKind.Dwelling, 3), WastelandByFaeriesA)).Accepted);

        var one = PlayFrom(s, new SpendSpades(Fa, DesertByFaeriesB, Terrain.Forest));
        Assert.Equal((0, 200), (one[Fa].SpadesOwed, one[Fa].Coins));
    }

    [Fact]
    public void One_free_spade_may_be_topped_up_even_after_two_were_taken_the_turn_before()
    {
        var s = PlayFrom(Rich(Start()), new TakePowerAction(Fa, 11), new SpendSpades(Fa, WastelandByFaeriesA, Terrain.Forest),
            new SpendSpades(Fa, LakeByFaeriesB, Terrain.Forest), new FinishSpades(Fa));
        s = Rich(Again(s));
        s = PlayFrom(s, new TakePowerAction(Fa, 10), new SpendSpades(Fa, DesertByFaeriesB, Terrain.Forest));
        Assert.Equal(194, s[Fa].Coins);
    }

    [Fact]
    public void Shipping_goes_up_for_coins_by_power_and_with_the_key_scoring_the_round_tile_each_time()
    {
        var s = Rich(Start(ShippingRoundTile));
        s = PlayFrom(s, new UpgradeShipping(Fa));
        Assert.Equal((1, 192, 2 + 2), (s[Fa].Shipping, s[Fa].Coins, s[Fa].VictoryPoints));
        s = PlayFrom(Again(s), new TakePowerAction(Fa, 8));
        Assert.Equal((2, 192, 4 + 3 + 2), (s[Fa].Shipping, s[Fa].Coins, s[Fa].VictoryPoints));
        Assert.Equal(4, s[Fa].Power.Bowl3);
        s = Town(Again(s));
        s = PlayFrom(s, new FormTown(Fa, 8, FaeriesA)); // the shipping key: 4 VP
        Assert.Equal((3, 9 + 4 + 4 + 2), (s[Fa].Shipping, s[Fa].VictoryPoints));
        Assert.False(Rules.Apply(s, new UpgradeShipping(Fa)).Accepted); // 3 is the highest
    }

    [Fact]
    public void Shipping_goes_up_without_the_round_tile_s_points_in_other_rounds()
    {
        var s = PlayFrom(Rich(Start()), new UpgradeShipping(Fa));
        Assert.Equal(2, s[Fa].VictoryPoints);
    }

    [Fact]
    public void The_other_power_actions_give_a_bridge_and_7_coins()
    {
        var s = PlayFrom(Rich(Start()), new TakePowerAction(Fa, 9));
        Assert.Equal((207, 4), (s[Fa].Coins, s[Fa].Power.Bowl3));
        s = PlayFrom(Again(s), new TakePowerAction(Fa, 6));
        Assert.Equal((207, 1, 1), (s[Fa].Coins, s[Fa].Power.Bowl3, s[Fa].BridgesOwed));
    }

    // ---------- Bridges ----------

    [Fact]
    public void Anyone_builds_up_to_three_bridges_for_10_coins_each()
    {
        var s = Rich(Start());
        for (var bridge = 1; bridge <= Config.BridgesPerPlayer; bridge++)
        {
            s = PlayFrom(s, new BuildBridge(Fa));
            Assert.Equal(200 - 10 * bridge, s[Fa].Coins);
            // Each from a hex the Faeries have, or are given here, a building on.
            var (a, b) = Rules.BridgeSpots(s, Fa)[0];
            s = PlayFrom(s, new PlaceBridge(Fa, a, b));
            var free = Rules.BridgeSpots(s, Fa).Count > 0 ? null
                : (int?)Enumerable.Range(0, 90).First(hex => s.Map[hex] is null && s.HexTerrain[hex] == Terrain.Forest
                    && Rules.BridgeSpots(s with { Map = s.Map.SetItem(hex, new Piece(Fa, PieceKind.Dwelling, 7)) }, Fa).Count > 0);
            s = Again(free is int hexToo ? s with { Map = s.Map.SetItem(hexToo, new Piece(Fa, PieceKind.Dwelling, 7)) } : s);
        }
        Assert.Equal("The Faeries have no bridges left.", Refusal(s, new BuildBridge(Fa)));
    }

    // ---------- Towns ----------

    // The Faeries given buildings on 4, 5, 6 and 16 (4-5-6 in a row, 16 touching 6): a palace, a trading post and two
    // houses, town value 3 + 2 + 1 + 1.
    private static GameState Town(GameState s, PieceKind third = PieceKind.TradingPost) => s with
    {
        HexTerrain = s.HexTerrain.SetItem(WastelandByFaeriesA, Terrain.Forest).SetItem(LakeByFaeriesB, Terrain.Forest),
        Map = s.Map.SetItem(FaeriesA, new Piece(Fa, PieceKind.Stronghold, 1)).SetItem(WastelandByFaeriesA, new Piece(Fa, PieceKind.Dwelling, 0))
            .SetItem(LakeByFaeriesB, new Piece(Fa, third, third == PieceKind.TradingPost ? 0 : 2)).SetItem(FaeriesB, new Piece(Fa, PieceKind.Dwelling, 1)),
    };

    [Fact]
    public void Each_player_has_four_keys_of_their_own_each_used_once()
    {
        var s = Town(Rich(Start()));
        Assert.Single(Rules.FormableTowns(s, Fa));
        Assert.Empty(Rules.FormableTowns(Town(Rich(Start()), PieceKind.Dwelling), Fa)); // value 6
        Assert.Equal("There is no such key token.", Refusal(s, new FormTown(Fa, 0, FaeriesA))); // Terra Mystica's

        var formed = PlayFrom(s, new FormTown(Fa, 9, FaeriesA)); // 5 VP, 6 coins
        Assert.Equal((5, 206), (formed[Fa].VictoryPoints, formed[Fa].Coins));
        Assert.Equal(new[] { 8, 10, 11 }, formed[Fa].PersonalKeys!.Value.Select(key => key.Id));
        Assert.Equal(4, formed[Le].PersonalKeys!.Value.Count);
        Assert.Empty(Rules.FormableTowns(formed, Fa)); // the same town again

        var used = s.WithPlayer(formed[Fa] with { TownHexes = ValueList<int>.Empty });
        Assert.Equal("The Faeries have already used that key token.", Refusal(used, new FormTown(Fa, 9, FaeriesA)));
        Assert.Empty(Rules.FormableTowns(s.WithPlayer(s[Fa] with { PersonalKeys = ValueList<KeyTile>.Empty }), Fa)); // all used
    }

    // ---------- Between rounds, and the end ----------

    // Both pass and swap tiles, whatever is in the bank.
    private static GameState EndRound(GameState s)
    {
        while (s.Phase == Phase.Playing)
        {
            var round = s.Round;
            var player = s.ActivePlayer!.Value;
            s = PlayFrom(s, new Pass(player, round < 5 ? Bank(s)[0] : null), End(player));
            if (s.Round != round)
                break;
        }
        return s;
    }

    [Fact]
    public void Between_rounds_anyone_converts_power_in_any_order_then_the_next_round_begins()
    {
        var s = EndRound(Rich(Start(), coins: 10));
        Assert.Equal((Phase.RoundEndConversions, 1, (Faction?)null), (s.Phase, s.Round, s.ActivePlayer));
        var (faeries, leprechauns) = (s[Fa].Coins, s[Le].Coins);
        s = PlayFrom(s, new ConvertPowerToCoin(Le), new ConvertPowerToCoin(Fa), new ConvertPowerToCoin(Le));
        Assert.Equal((faeries + 1, leprechauns + 2), (s[Fa].Coins, s[Le].Coins));
        Assert.Equal("The round has ended: only power can be converted before the next one.", Refusal(s, new UpgradeShipping(Fa)));
        var income = s[Fa].Income;
        s = PlayFrom(s, new FinishConversions());
        Assert.Equal((Phase.Playing, 2), (s.Phase, s.Round));
        Assert.Equal(faeries + 1 + income.Coins, s[Fa].Coins);
        Assert.False(Rules.Apply(s, new FinishConversions()).Accepted);
    }

    [Fact]
    public void Nobody_is_asked_between_rounds_with_no_power_in_bowl_3()
    {
        var s = Start();
        s = s with { Players = new ValueList<PlayerState>(s.Players.Select(p => p with { Power = new Power(8, 0, 0) })) };
        s = EndRound(s);
        Assert.Equal((Phase.Playing, 2), (s.Phase, s.Round));
    }

    [Fact]
    public void The_game_ends_after_round_5_with_coins_and_the_largest_network()
    {
        var s = Start();
        for (var round = 1; round <= 5; round++)
        {
            Assert.Equal(round, s.Round);
            if (round == 5)
                s = s.WithPlayer(s[Fa] with { Coins = 10, Power = new Power(3, 3, 2), VictoryPoints = 20 })
                    .WithPlayer(s[Le] with { Coins = 2, Power = new Power(8, 0, 0), VictoryPoints = 20 });
            s = EndRound(s);
            if (s.Phase == Phase.RoundEndConversions)
                s = PlayFrom(s, new FinishConversions());
        }
        Assert.Equal(Phase.Finished, s.Phase);
        var scores = s.FinalScores!.ToDictionary(score => score.Faction);
        // 10 coins and 2 power: 12 coins, 4 VP. (The 2 power can't be added to by burning.)
        Assert.Equal((12, 4), (scores[Fa].Coins, scores[Fa].CoinPoints));
        Assert.Equal((2, 0), (scores[Le].Coins, scores[Le].CoinPoints));
        // Four single houses: each player's largest network is 1, so they share 12 + 8.
        Assert.Equal((10, 10), (scores[Fa].NetworkPoints, scores[Le].NetworkPoints));
        Assert.All(scores.Values, score => Assert.Equal(0, score.TrackPoints.Sum()));
        Assert.Equal(Fa, Assert.Single(s.Winners!));
    }

    // ---------- What it doesn't have ----------

    [Fact]
    public void Terra_Mystica_s_actions_are_refused()
    {
        var s = Rich(Start());
        foreach (var move in new Move[] { new ConvertPowerToWorker(Fa), new ConvertPowerToPriest(Fa), new ConvertPriestToWorker(Fa), new ConvertWorkerToCoin(Fa), Place(Fa, 0, Track.Fire, 0) })
            Assert.Equal("There are no workers or priests in Terra Nova.", Refusal(s, move));
        foreach (var move in new Move[]
                 {
                     new UpgradeSpades(Fa), new BurnPower(Fa), UpgradeTo(Fa, PieceKind.Temple, 0, FaeriesA), UpgradeTo(Fa, PieceKind.Sanctuary, 0, FaeriesA),
                     new TakePowerAction(Fa, 0), new TakePowerAction(Fa, 12),
                 })
            Assert.False(Rules.Apply(s, move).Accepted, $"{move} should have been refused.");
        Assert.Contains("Calculator plays one", Refusal(GameState.Initial, new ChooseGame(GameKind.TerraNova,
            new GameOptions(Calculator: true, TerraNova: new TerraNovaOptions(TwoPlayerVariant.Planner)))));
    }

    [Fact]
    public void Messages_and_the_log_say_house_and_palace()
    {
        var s = PlayFrom(Rich(Start()), UpgradeTo(Fa, PieceKind.TradingPost, 0, FaeriesA));
        Assert.Contains("house", Refusal(Again(s), UpgradeTo(Fa, PieceKind.TradingPost, 1, FaeriesA)));
        var move = Build(Fa, 2, WastelandByFaeriesA);
        var before = Again(s);
        var result = Rules.Apply(before, move);
        Assert.Contains("Faeries build a house at", GameLog.Describe(before, move, result.Events, result.State));
        move = UpgradeTo(Fa, PieceKind.Stronghold, 1, FaeriesA);
        result = Rules.Apply(before, move);
        Assert.Contains("to a palace", GameLog.Describe(before, move, result.Events, result.State));
        Assert.Contains("(14c)", GameLog.Describe(before, move, result.Events, result.State));
    }

    // ---------- Whole games ----------

    // Whole games played by a simple player that takes any legal move, chosen by the seed: every pair of terrains, two to
    // four players, with the community's patch and expansion too. Nothing may be refused that was offered, every count must hold after every move, and the game must end after
    // round 5, load again as it was saved, and be told in Terra Nova's words.
    [Theory]
    [InlineData(1, "Faeries, Leprechauns")]
    [InlineData(2, "WaterSprites, Golems, SandCats")]
    [InlineData(3, "SeaDogs, Inventors, Druids, FireSprites")]
    [InlineData(4, "SunWorshippers, Faeries, WaterSprites")]
    [InlineData(5, "Golems, SunWorshippers")]
    [InlineData(6, "Leprechauns, FireSprites, SandCats, SeaDogs")]
    [InlineData(7, "Golems, WaterSprites, SunWorshippers, Leprechauns", true)]
    [InlineData(8, "Inventors, SandCats", true)]
    [InlineData(9, "Druids, FireSprites, Inventors", true)]
    public void A_whole_game_plays_to_the_end(int seed, string names, bool community = false)
    {
        var factions = names.Split(", ").Select(Enum.Parse<Faction>).ToArray();
        var random = new Random(seed);
        var history = new History(GameState.Initial);
        void Do(Move move)
        {
            var result = history.Apply(move);
            Assert.True(result.Accepted, $"{move} was refused: {string.Join("; ", result.Issues)}");
            Check(history.Current);
        }
        T Any<T>(IReadOnlyList<T> from) => from[random.Next(from.Count)];

        Do(new ChooseGame(GameKind.TerraNova, new GameOptions(StartingMode: PlayMode.Strict,
            TerraNova: new TerraNovaOptions(CommunityPatch: community, CommunityExpansion: community))));
        Do(new ChooseMap(MapId.TerraNova));
        foreach (var tile in RoundTiles.For(GameKind.TerraNova).Skip(community ? 5 : 0).Take(community ? 6 : 8).OrderBy(_ => random.Next()).Take(5).ToList())
            Do(new ChooseRoundTile(tile));
        Do(new ConfirmRoundTiles());
        if (community)
        {
            Do(new ChooseEndgameScoring(seed % 2 == 0 ? EndgameScoring.BestTown : EndgameScoring.Settlements));
            foreach (var action in PowerActions.For(GameKind.TerraNova).Reverse().Take(6))
                Do(new ChoosePowerAction(action));
            Do(new ConfirmPowerActions());
        }
        foreach (var tile in PassTiles.For(GameKind.TerraNova).Skip(community ? 4 : 0).Take(factions.Length + 3))
            Do(new AddPassTile(tile));
        Do(new ConfirmPassTiles());
        foreach (var faction in factions)
            Do(new AddPlayer(faction));
        Do(new ConfirmFactions());
        while (history.Current.Phase == Phase.PlacingDwellings)
        {
            var s = history.Current;
            var house = s[s.ActivePlayer!.Value].NextBuilding(PieceKind.Dwelling)!.Value;
            Do(Rules.MoveTo(s, house, Any(Rules.LegalDestinations(s, house).Destinations)));
        }
        while (history.Current.Phase == Phase.PickingPassTiles)
            Do(new PickPassTile(history.Current.ActivePlayer!.Value, Any(Bank(history.Current))));

        for (var step = 0; step < 2000 && history.Current.Phase != Phase.Finished; step++)
        {
            var s = history.Current;
            if (s.Phase == Phase.RoundEndConversions)
            {
                var rich = s.Players.Where(p => p.Power.Bowl3 > 0).ToList();
                Do(rich.Count > 0 && random.Next(4) > 0 ? new ConvertPowerToCoin(Any(rich).Faction) : new FinishConversions());
                continue;
            }
            Do(Any(Candidates(s, s.ActivePlayer!.Value)));
        }

        var end = history.Current;
        Assert.Equal((Phase.Finished, 5), (end.Phase, end.Round));
        Assert.Equal(factions.Length, end.FinalScores!.Count);
        var loaded = SaveGame.FromJson(SaveGame.ToJson(history));
        Assert.Null(loaded.Error);
        Assert.Null(loaded.Problem);
        Assert.Equal(end, loaded.History!.Current);
        foreach (var entry in history.Log())
            Assert.DoesNotMatch("dwelling|stronghold|priest|worker|cult", GameLog.Describe(entry));
        // Every victory point has a row of its own in the statistics, and nothing there is Terra Mystica's.
        var stats = GameStatistics.Compute(history.Log(), end);
        var rows = stats.VictoryPoints.Rows.Concat(stats.Actions.Rows).Concat(stats.Resources.Rows).Select(row => row.Label).ToList();
        Assert.DoesNotContain("Adjustments", rows);
        Assert.DoesNotMatch("(?i)dwelling|stronghold|priest|worker|cult|favor|temple|sanctuary|burning", string.Join(" ", rows));
    }

    // What the simple player could do now: everything it is owed first, then any action, and End turn after it.
    private static List<Move> Candidates(GameState s, Faction me)
    {
        List<Move> Legal(IEnumerable<Move> moves) => moves.Where(move => Rules.Apply(s, move).Accepted).ToList();
        var player = s[me];

        if (player.BridgesOwed > 0)
            return Legal(Rules.BridgeSpots(s, me).Select(spot => (Move)new PlaceBridge(me, spot.HexA, spot.HexB)));
        if (player.TownRewardOwed is not null)
            return new List<Move> { new ChooseTownReward(me, true), new ChooseTownReward(me, false) };
        if (player.EdgeHouseOwed || player.FreeBuildingOwed is not null)
            return player.Bank(player.FreeBuildingOwed ?? PieceKind.Dwelling).OfType<Piece>().SelectMany(piece =>
                Rules.LegalDestinations(s, piece).Destinations.Select(place => Rules.MoveTo(s, piece, place))).ToList();
        if (s.SpadesPending)
        {
            var spading = Rules.SpadeTargets(s, me).SelectMany(hex => Rules.TransformChoices(s, me, hex)).Select(choice => choice.Move)
                .Concat(player.NextBuilding(PieceKind.Dwelling) is Piece house
                    ? s.SpadedHexes.Select(hex => (Move)new BuildOnSpadedHex(house, hex)) : Array.Empty<Move>()).ToList();
            return Legal(spading) is { Count: > 0 } some ? some : new List<Move> { new FinishSpades(me) };
        }
        var towns = Rules.FormableTowns(s, me);
        if (towns.Count > 0 && s.ActionTaken)
            return Legal(towns[0].SelectMany(hex => player.PersonalKeys!.Value.Select(key => (Move)new FormTown(me, key.Id, hex))));
        if (s.ActionTaken)
            return Legal(new Move[] { new EndTurn(me), new ConvertPowerToVictoryPoints(me) }
                .Concat(Rules.RiverTowns(s, me).SelectMany(town => player.PersonalKeys!.Value.Select(key => (Move)new FormTown(me, key.Id, town.RiverHex)))));

        var actions = new List<Move> { new UpgradeShipping(me), new BuildBridge(me), new BonusSpades(me, BonusSource.PassTile),
            new BonusSpades(me, BonusSource.Stronghold), new BonusBridge(me, BonusSource.PassTile) };
        actions.AddRange(player.BonusActions.Where(bonus => bonus.Source == BonusSource.Stronghold && bonus.Action != BonusAction.PowerSpade)
            .SelectMany(bonus => Rules.BonusOptions(s, me, bonus).Destinations.Select(place => Rules.BonusMove(me, bonus, place))));
        actions.AddRange(s.PowerActionsOnBoard.Select(id => (Move)new TakePowerAction(me, id)));
        // Every hex for the next house and trading post, and for both palaces.
        foreach (var piece in new[] { player.NextBuilding(PieceKind.Dwelling), player.NextBuilding(PieceKind.TradingPost) }
                     .Concat(player.Bank(PieceKind.Stronghold)).OfType<Piece>())
            actions.AddRange(Rules.LegalDestinations(s, piece).Destinations.Select(place => Rules.MoveTo(s, piece, place)));
        var legal = Legal(actions);
        return legal.Count > 0 ? legal : s.Round == 5 ? new List<Move> { new Pass(me) }
            : Bank(s).Select(tile => (Move)new Pass(me, tile)).ToList();
    }

    // What must always hold: 8 power tokens each, no debts, nothing of Terra Mystica's, and every building in one place.
    private static void Check(GameState s)
    {
        foreach (var player in s.Players)
        {
            Assert.Equal(8, player.Power.Bowl1 + player.Power.Bowl2 + player.Power.Bowl3);
            Assert.True(player.Coins >= 0);
            Assert.Equal((0, 0, 0), (player.Workers, player.Priests.Count, player.PriestSupply.Count));
            foreach (var kind in new[] { PieceKind.Dwelling, PieceKind.TradingPost, PieceKind.Stronghold })
                Assert.Equal(Buildings.PerPlayer(player.Faction, kind), player.Bank(kind).Count(piece => piece is not null)
                    + s.Map.Count(piece => piece is Piece there && there.Owner == player.Faction && there.Kind == kind));
            Assert.Equal(4, player.PersonalKeys!.Value.Count + s.PlacedKeys.Count(key => key.Owner == player.Faction));
        }
    }
}
