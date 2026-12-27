using Core;
using static Core.Tests.TestHelpers;

namespace Core.Tests;

// Terra Nova's ten factions, their palaces, the community patch, and what the community expansion's tiles do.
public class TerraNovaFactionTests
{
    // The standard map's hexes of each terrain, in order.
    private static int[] Home(Faction f) => Enumerable.Range(0, 90)
        .Where(hex => Maps.TerraNova.HexTerrain[hex] == Factions.HomeTerrain(f)).ToArray();

    // Round 1, the first faction to act, everyone rich and with 8 power in bowl 3. Starting houses on each faction's hexes
    // (the k-th of its Home list) or its first ones. roundTile: round 1's. The tiles taken are the first ones left.
    private static GameState Start(Faction[] factions, bool patch = false, bool expansion = false, int roundTile = 13,
        int[]? passes = null, int[]? actions = null, int coins = 100, params int[] homes)
    {
        var s = Play(new ChooseGame(GameKind.TerraNova, new GameOptions(TerraNova: new TerraNovaOptions(CommunityPatch: patch, CommunityExpansion: expansion))),
            new ChooseMap(MapId.TerraNova));
        s = PlayFrom(s, new[] { roundTile }.Concat(RoundTiles.For(GameKind.TerraNova).Where(tile => tile != roundTile)).Take(5)
            .Select(tile => (Move)new ChooseRoundTile(tile)).Append(new ConfirmRoundTiles()).ToArray());
        if (expansion)
            s = PlayFrom(s, new Move[] { new ChooseEndgameScoring(EndgameScoring.LargestNetwork) }
                .Concat((actions ?? new[] { 9, 10, 11, 12, 13, 14 }).Select(id => (Move)new ChoosePowerAction(id))).Append(new ConfirmPowerActions()).ToArray());
        s = PlayFrom(s, (passes ?? PassTiles.For(GameKind.TerraNova).ToArray()).Concat(PassTiles.For(GameKind.TerraNova)).Distinct().Take(factions.Length + 3)
            .Select(tile => (Move)new AddPassTile(tile)).Append(new ConfirmPassTiles()).ToArray());
        s = PlayFrom(s, factions.Select(f => (Move)new AddPlayer(f)).Append(new ConfirmFactions()).ToArray());
        var next = 0;
        while (s.Phase == Phase.PlacingDwellings)
        {
            var f = s.ActivePlayer!.Value;
            var hex = f == factions[0] && next < homes.Length ? homes[next++] : Home(f).Last(h => s.Map[h] is null);
            s = PlayFrom(s, new PlaceStartingDwelling(s[f].NextBuilding(PieceKind.Dwelling)!.Value, hex));
        }
        foreach (var f in factions.Reverse())
            s = PlayFrom(s, new PickPassTile(f, f == factions[0] ? s.PassTileBank.OfType<int>().First() : s.PassTileBank.OfType<int>().Last()));
        return s with { Players = new ValueList<PlayerState>(s.Players.Select(p => p with { Coins = coins, Power = new Power(0, 0, 8), VictoryPoints = 0 })) };
    }

    private static GameState Two(Faction me, Faction other = Faction.Golems, bool patch = false, params int[] homes) =>
        Start(new[] { me, other }, patch, homes: homes);

    // A palace (0 left, 1 right) put on the map without what building it does: only what having it does.
    private static GameState WithPalace(GameState s, Faction f, int number, int? at = null)
    {
        var hex = at ?? Home(f).First(h => s.Map[h] is null);
        return (s with { Map = s.Map.SetItem(hex, new Piece(f, PieceKind.Stronghold, number)) })
            .WithPlayer(s[f].WithBank(PieceKind.Stronghold, s[f].StrongholdBank.SetItem(number, null)));
    }

    private static GameState With(GameState s, Faction f, PieceKind kind, int number, int hex) =>
        s with { Map = s.Map.SetItem(hex, new Piece(f, kind, number)), HexTerrain = s.HexTerrain.SetItem(hex, Factions.HomeTerrain(f)) };

    // A trading post on the first of the faction's houses, then the palace built on it by the rules.
    private static GameState BuildPalace(GameState s, Faction f, int number)
    {
        var hex = s.HexesBuiltOnBy(f).First(h => s.Map[h]!.Value.Kind == PieceKind.Dwelling);
        s = (s with { Map = s.Map.SetItem(hex, new Piece(f, PieceKind.TradingPost, 0)) })
            .WithPlayer(s[f].WithBank(PieceKind.TradingPost, s[f].TradingPostBank.SetItem(0, null)));
        return PlayFrom(s, UpgradeTo(f, PieceKind.Stronghold, number, hex));
    }

    private static string Refusal(GameState state, Move move)
    {
        var result = Rules.Apply(state, move);
        Assert.False(result.Accepted, $"{move} should have been refused.");
        return result.Issues[0].Message;
    }

    // The others pass, and the first faction has its turn again.
    private static GameState Again(GameState s, Faction me)
    {
        s = PlayFrom(s, End(me));
        while (s.ActivePlayer != me)
            s = PlayFrom(s, PassKeeping(s.ActivePlayer!.Value), End(s.ActivePlayer!.Value));
        return s;
    }

    // Four buildings worth 6 on hexes 4, 5, 6 and 16, made the faction's home: a palace and three houses.
    private static GameState SixTown(GameState s, Faction f, int palace)
    {
        s = WithPalace(s, f, palace, at: 4);
        foreach (var (hex, number) in new[] { (5, 5), (6, 6), (16, 7) })
            s = With(s, f, PieceKind.Dwelling, number, hex);
        return s with { HexTerrain = s.HexTerrain.SetItem(4, Factions.HomeTerrain(f)) };
    }

    // ---------- Shared: towns at 6 ----------

    [Theory]
    [InlineData(Faction.WaterSprites)]
    [InlineData(Faction.Leprechauns)]
    [InlineData(Faction.Faeries)]
    [InlineData(Faction.Golems)]
    [InlineData(Faction.SunWorshippers)]
    public void The_right_palace_lets_a_town_form_at_6(Faction f)
    {
        var s = Two(f, Factions.HomeTerrain(f) == Terrain.Swamp ? Faction.SandCats : Faction.Inventors);
        Assert.Contains(Rules.FormableTowns(SixTown(s, f, 1), f), town => town.Contains(5));
        Assert.DoesNotContain(Rules.FormableTowns(SixTown(s, f, 0), f), town => town.Contains(5));
    }

    [Fact]
    public void Other_right_palaces_don_t()
    {
        var s = Two(Faction.SeaDogs);
        Assert.DoesNotContain(Rules.FormableTowns(SixTown(s, Faction.SeaDogs, 1), Faction.SeaDogs), town => town.Contains(5));
    }

    // ---------- Water Sprites ----------

    [Fact]
    public void Water_Sprites_score_4_VP_a_town_or_patched_may_take_8_coins()
    {
        const Faction f = Faction.WaterSprites;
        var s = PlayFrom(SixTown(Two(f), f, 1), new FormTown(f, 11, 5)); // 9 VP
        Assert.Equal((13, 100), (s[f].VictoryPoints, s[f].Coins));

        s = PlayFrom(SixTown(Two(f, patch: true), f, 1), new FormTown(f, 11, 5));
        Assert.Equal((9, 5), (s[f].VictoryPoints, s[f].TownRewardOwed!.Value));
        Assert.Contains("4 VP or 8 coins", Refusal(s, new ConvertPowerToCoin(f)));
        Assert.Equal((13, 100), Play2(s, new ChooseTownReward(f, false)));
        Assert.Equal((9, 108), Play2(s, new ChooseTownReward(f, true)));
        (int, int) Play2(GameState from, Move move) => PlayFrom(from, move)[f] is var p ? (p.VictoryPoints, p.Coins) : default;
    }

    [Fact]
    public void Water_Sprites_left_palace_builds_a_free_house_on_any_lake()
    {
        const Faction f = Faction.WaterSprites;
        var s = WithPalace(Two(f), f, 0);
        var far = Home(f).First(h => s.Map[h] is null && !Rules.IsInRange(s, f, h));
        s = PlayFrom(s, new BonusBuild(f, BonusSource.Stronghold, far));
        Assert.Equal(100, s[f].Coins);
        Assert.Contains("already used", Refusal(Again(s, f), new BonusBuild(f, BonusSource.Stronghold, Home(f).First(h => s.Map[h] is null))));
    }

    // ---------- Sea Dogs ----------

    [Fact]
    public void Sea_Dogs_may_found_a_town_across_one_river_hex()
    {
        const Faction f = Faction.SeaDogs;
        var s = Two(f);
        s = s with { Map = ValueList<Piece?>.Repeat(null, 90) };
        // 3, 4 and 5 in a row; 24 below, across the river hex 14.
        foreach (var (hex, kind, number) in new[] { (3, PieceKind.TradingPost, 0), (4, PieceKind.TradingPost, 1), (5, PieceKind.Dwelling, 5), (24, PieceKind.TradingPost, 2) })
            s = With(s, f, kind, number, hex);
        Assert.Empty(Rules.FormableTowns(s, f));
        Assert.Equal(new[] { 14 }, Rules.RiverTowns(s, f).Select(town => town.RiverHex).Where(river => river == 14).ToArray());
        Assert.Empty(Rules.RiverTowns(s, Faction.Golems));
        s = PlayFrom(s, new FormTown(f, 11, 14));
        Assert.Equal(9, s[f].VictoryPoints);
        Assert.Equal((7, 4), EndGame.BestTown(s, f) is var town ? (town.Value, town.Hexes.Count) : default); // one town of 4
    }

    [Fact]
    public void Sea_Dogs_palaces_raise_shipping_and_build_trading_posts()
    {
        const Faction f = Faction.SeaDogs;
        var s = BuildPalace(Start(new[] { f, Faction.Golems }, roundTile: 15), f, 0);
        Assert.Equal((1, 2 + 2), (s[f].Shipping, s[f].VictoryPoints)); // the space's 2 and the round tile's 2
        s = WithPalace(Two(f), f, 1);
        var house = s.HexesBuiltOnBy(f).First(h => s.Map[h]!.Value.Kind == PieceKind.Dwelling);
        Assert.Equal(100, PlayFrom(s, new BonusTradingPost(f, BonusSource.Stronghold, house))[f].Coins);
    }

    // ---------- Leprechauns ----------

    [Fact]
    public void Leprechauns_gain_2_power_a_spade_patched_only_those_paid_with_coins()
    {
        const Faction f = Faction.Leprechauns;
        foreach (var patch in new[] { false, true })
        {
            // Hex 3 (Swamp) touches 2 (Desert, 1 spade) and 4 (Forest, 2 spades).
            var s = Two(f, patch: patch, homes: new[] { 3, 56 });
            s = s.WithPlayer(s[f] with { Power = new Power(8, 0, 0) });
            Assert.Equal(new Power(4, 4, 0), PlayFrom(s, new TransformTerrain(f, 4, Terrain.Swamp))[f].Power);
            s = s.WithPlayer(s[f] with { Power = new Power(4, 0, 4) });
            s = PlayFrom(s, new TakePowerAction(f, 10)); // 1 free spade: 8/0/0
            Assert.Equal(patch ? new Power(6, 2, 0) : new Power(4, 4, 0), PlayFrom(s, new SpendSpades(f, 4, Terrain.Swamp))[f].Power);
        }
        var empty = Two(f);
        Assert.Equal(new Power(2, 6, 0), BuildPalace(empty.WithPlayer(empty[f] with { Power = new Power(8, 0, 0) }), f, 0)[f].Power);
    }

    // ---------- Inventors ----------

    [Theory]
    [InlineData(2, false, 2)]
    [InlineData(3, false, 1)]
    [InlineData(4, false, 1)]
    [InlineData(2, true, 3)]
    [InlineData(3, true, 2)]
    [InlineData(4, true, 1)]
    public void Inventors_and_Sand_Cats_gain_from_others_builds(int players, bool patch, int gain)
    {
        var all = new[] { Faction.Faeries, Faction.Inventors, Faction.SandCats, Faction.Golems }.Take(players).ToArray();
        var s = Start(all, patch, homes: new[] { 4, 16 });
        s = s.WithPlayer(s[Faction.Inventors] with { Power = new Power(8, 0, 0) });
        // A house on 5, next to none of theirs.
        Assert.Equal(new Power(8 - gain, gain, 0), PlayFrom(s, Build(Faction.Faeries, 2, 5))[Faction.Inventors].Power);
        if (players == 2) // the Sand Cats in the Inventors' place
            s = Start(new[] { Faction.Faeries, Faction.SandCats }, patch, homes: new[] { 4, 16 });
        Assert.Equal(100 + gain, PlayFrom(s, UpgradeTo(Faction.Faeries, PieceKind.TradingPost, 0, 4))[Faction.SandCats].Coins);
        Assert.Equal(100, PlayFrom(s, Build(Faction.Faeries, 2, 5))[Faction.SandCats].Coins);
    }

    [Fact]
    public void Inventors_left_palace_builds_trading_posts_for_6_power_as_often_as_they_like()
    {
        const Faction f = Faction.Inventors;
        var s = WithPalace(Start(new[] { f, Faction.SandCats }, roundTile: 11, homes: new[] { 3, 56 }), f, 0);
        var bonus = new BonusActionId(BonusSource.Stronghold, BonusAction.PowerTradingPost);
        Assert.Contains(new HexDestination(4), Rules.BonusOptions(s, f, bonus).Destinations);
        s = PlayFrom(s, new BonusPowerTradingPost(f, BonusSource.Stronghold, 4));
        Assert.Equal((new Power(6, 0, 2), 100, 3), (s[f].Power, s[f].Coins, s[f].VictoryPoints)); // the round tile's 3
        Assert.Equal((Terrain.Swamp, PieceKind.TradingPost), (s.HexTerrain[4], s.Map[4]!.Value.Kind));
        Assert.Equal(102, s[Faction.SandCats].Coins); // it counts as an upgrade
        Assert.Contains("6 power", Refusal(Again(s, f), new BonusPowerTradingPost(f, BonusSource.Stronghold, 2)));
        s = Again(s, f);
        s = s.WithPlayer(s[f] with { Power = new Power(0, 0, 8) });
        PlayFrom(s, new BonusPowerTradingPost(f, BonusSource.Stronghold, 2)); // again the same round
    }

    [Fact]
    public void Inventors_right_palace_scores_2_VP_a_house()
    {
        const Faction f = Faction.Inventors;
        var s = WithPalace(Two(f, homes: new[] { 3, 56 }), f, 1);
        Assert.Equal(2, PlayFrom(s, Build(f, 2, 4))[f].VictoryPoints);
    }

    // ---------- Faeries ----------

    [Fact]
    public void Faeries_have_2_power_income_and_a_spade_for_2_power()
    {
        const Faction f = Faction.Faeries;
        Assert.Equal(new Income(2, 0, 0, 2), Factions.BaseIncome(f));
        var s = WithPalace(Two(f, homes: new[] { 4, 16 }), f, 0);
        s = PlayFrom(s, new BonusSpades(f, BonusSource.Stronghold));
        Assert.Equal((new Power(2, 0, 6), 1), (s[f].Power, s[f].SpadesOwed));
        s = PlayFrom(s, new SpendSpades(f, 15, Terrain.Forest)); // 2 spades: the second paid
        Assert.Equal(94, s[f].Coins);
        s = Again(PlayFrom(s, new FinishSpades(f)), f);
        Assert.Contains("already used", Refusal(s, new BonusSpades(f, BonusSource.Stronghold)));
        var poor = WithPalace(Two(f), f, 0);
        poor = poor.WithPlayer(poor[f] with { Power = new Power(0, 7, 1) });
        Assert.Contains("2 power", Refusal(poor, new BonusSpades(f, BonusSource.Stronghold)));
    }

    // ---------- Druids ----------

    [Fact]
    public void Druids_turn_3_power_into_2_VP_and_do_so_at_the_end()
    {
        const Faction f = Faction.Druids;
        var s = PlayFrom(Two(f), new ConvertPowerToVictoryPoints(f), new ConvertPowerToVictoryPoints(f));
        Assert.Equal((new Power(6, 0, 2), 4), (s[f].Power, s[f].VictoryPoints));
        Assert.False(Rules.Apply(s, new ConvertPowerToVictoryPoints(f)).Accepted);
        Assert.False(Rules.Apply(Two(Faction.Faeries), new ConvertPowerToVictoryPoints(Faction.Faeries)).Accepted);

        var last = Two(f, homes: new[] { 4, 16 });
        var ended = EndGame.Finish(last.WithPlayer(last[f] with { Coins = 1 }), new List<GameEvent>());
        var score = ended.FinalScores.First(row => row.Faction == f);
        Assert.Equal((4, 3, 1), (score.VictoryPointsBefore, score.Coins, score.CoinPoints)); // 6 power for 4 VP, 2 for 2 coins
    }

    [Fact]
    public void Druids_palaces_give_power_for_settlements_and_VP_for_upgraded_houses()
    {
        const Faction f = Faction.Druids;
        var s = WithPalace(Two(f, homes: new[] { 4, 16 }), f, 0, at: 24);
        s = s.WithPlayer(s[f] with { Power = new Power(8, 0, 0) });
        Assert.Equal(new Power(2, 6, 0), PlayFrom(s, PassKeeping(f))[f].Power); // three settlements
        s = WithPalace(Two(f, homes: new[] { 4, 16 }), f, 1, at: 24);
        Assert.Equal(3, PlayFrom(s, UpgradeTo(f, PieceKind.TradingPost, 0, 4))[f].VictoryPoints);
    }

    // ---------- Golems ----------

    [Theory]
    [InlineData(0, 0)]
    [InlineData(1, 2)]
    [InlineData(2, 2)]
    [InlineData(3, 3)]
    [InlineData(4, 4)]
    public void Golems_score_their_trading_posts_on_passing(int tradingPosts, int points)
    {
        const Faction f = Faction.Golems;
        var s = Two(f, Faction.Faeries);
        foreach (var number in Enumerable.Range(0, tradingPosts))
            s = With(s, f, PieceKind.TradingPost, number, Home(f)[number]);
        Assert.Equal(points, PlayFrom(s, PassKeeping(f))[f].VictoryPoints);
    }

    [Fact]
    public void Golems_left_palace_as_printed_takes_1_spade_for_2()
    {
        const Faction f = Faction.Golems; // home at 5; 6 (Lake) is 2 spades from Wasteland, 4 (Forest) 1
        var s = WithPalace(Start(new[] { f, Faction.SunWorshippers }, roundTile: 16, homes: new[] { 5, 22 }), f, 0);
        Assert.Equal(2, Terrains.Spades(Rulesets.TerraNova.Wheel, Terrain.Lake, Terrain.Wasteland));
        var done = PlayFrom(s, new TransformTerrain(f, 6, Terrain.Wasteland));
        Assert.Equal((94, 2), (done[f].Coins, done[f].VictoryPoints)); // 1 spade scored
        done = PlayFrom(s, new TransformTerrain(f, 4, Terrain.Wasteland));
        Assert.Equal((94, 2, 0), (done[f].Coins, done[f].VictoryPoints, done[f].SpadesOwed));
        done = PlayFrom(s, new TakePowerAction(f, 11), new SpendSpades(f, 6, Terrain.Wasteland), new SpendSpades(f, 4, Terrain.Wasteland));
        Assert.Equal((100, 4), (done[f].Coins, done[f].VictoryPoints));
    }

    [Fact]
    public void Golems_left_palace_patched_doubles_every_spade()
    {
        const Faction f = Faction.Golems;
        var s = WithPalace(Start(new[] { f, Faction.SeaDogs }, patch: true, roundTile: 16, homes: new[] { 5, 22 }), f, 0, at: 38);
        var done = PlayFrom(s, new TransformTerrain(f, 6, Terrain.Wasteland));
        Assert.Equal((94, 4, 0), (done[f].Coins, done[f].VictoryPoints, done[f].SpadesOwed)); // 1 paid, 2 scored

        // 1 spade away: half the doubled spade is left for another hex.
        var one = PlayFrom(s, new TransformTerrain(f, 4, Terrain.Wasteland));
        Assert.Equal((94, 2, 1), (one[f].Coins, one[f].VictoryPoints, one[f].SpadesOwed));
        // One 2 spades away: topped up with a doubled spade bought, half of which is left in turn.
        var topped = PlayFrom(one, new SpendSpades(f, 6, Terrain.Wasteland));
        Assert.Equal((88, 6, 1), (topped[f].Coins, topped[f].VictoryPoints, topped[f].SpadesOwed));
        var other = Rules.SpadeTargets(one, f).First(hex => Rules.SpadesFor(one, f, hex, Terrain.Wasteland) == 1);
        var two = PlayFrom(one, new SpendSpades(f, other, Terrain.Wasteland));
        Assert.Equal((94, 4, 0), (two[f].Coins, two[f].VictoryPoints, two[f].SpadesOwed));
        PlayFrom(two, new BuildOnSpadedHex(two[f].NextBuilding(PieceKind.Dwelling)!.Value, 4));
        PlayFrom(one, new FinishSpades(f), new BuildOnSpadedHex(one[f].NextBuilding(PieceKind.Dwelling)!.Value, 4)); // or given up

        // A house built there at once: the spare half is still theirs to spend, but nothing more is built with it.
        var built = PlayFrom(s, new BuildDwelling(s[f].NextBuilding(PieceKind.Dwelling)!.Value, 4));
        Assert.Equal((90, 2, 1), (built[f].Coins, built[f].VictoryPoints, built[f].SpadesOwed));
        Assert.Contains(other, Rules.SpadeTargets(built, f));
        Assert.Contains("free spades", Refusal(built, End(f)));
        var after = PlayFrom(built, new SpendSpades(f, other, Terrain.Wasteland));
        Assert.Equal((90, 4, 0, false), (after[f].Coins, after[f].VictoryPoints, after[f].SpadesOwed, after.SpadesPending));
        PlayFrom(after, End(f));
        PlayFrom(built, new FinishSpades(f), End(f)); // or given up
        var full = PlayFrom(s, new BuildDwelling(s[f].NextBuilding(PieceKind.Dwelling)!.Value, 6)); // 2 spades: none left
        Assert.Equal(0, full[f].SpadesOwed);

        var four = PlayFrom(s, new TakePowerAction(f, 11));
        Assert.Equal(4, four[f].SpadesOwed);
        Assert.False(Rules.Apply(PlayFrom(four, new SpendSpades(f, 6, Terrain.Wasteland), new SpendSpades(f, 4, Terrain.Wasteland)),
            new SpendSpades(f, Rules.SpadeTargets(four, f).First(hex => hex is not (4 or 6) && Rules.SpadesFor(four, f, hex, Terrain.Wasteland) == 2), Terrain.Wasteland)).Accepted); // (that action's can't be topped up)
        Assert.Equal(2, PlayFrom(s, new TakePowerAction(f, 10))[f].SpadesOwed);
        Assert.Equal(new Cost(Coins: 6, Workers: 0), Rules.TransformCost(s, f, 6, Terrain.Wasteland));
    }

    // ---------- Fire Sprites ----------

    [Fact]
    public void Fire_Sprites_pay_1_less_for_power_actions()
    {
        const Faction f = Faction.FireSprites;
        var s = PlayFrom(Two(f, Faction.Faeries), new TakePowerAction(f, 9)); // 4
        Assert.Equal((new Power(3, 0, 5), 107), (s[f].Power, s[f].Coins));
    }

    [Fact]
    public void Fire_Sprites_left_palace_gives_a_free_house_at_the_edge()
    {
        const Faction f = Faction.FireSprites;
        var s = BuildPalace(Start(new[] { f, Faction.Faeries }, roundTile: 9), f, 0);
        Assert.Equal((86, true), (s[f].Coins, s[f].EdgeHouseOwed));
        var house = s[f].NextBuilding(PieceKind.Dwelling)!.Value;
        Assert.All(Rules.LegalDestinations(s, house).Destinations, place => Assert.Contains(((HexDestination)place).Hex, FinalScoring.OuterEdge(s.Layout)));
        Assert.Contains("edge", Refusal(s, new PlaceFreeDwelling(house, 33)));
        Assert.Contains("edge", Refusal(s, End(f)));
        var placed = PlayFrom(s, new PlaceFreeDwelling(house, 3), End(f));
        Assert.Equal((86, 2, Terrain.Wasteland), (placed[f].Coins, placed[f].VictoryPoints, placed.HexTerrain[3]));
        PlayFrom(s, new SkipFreeDwelling(f), End(f));
    }

    [Fact]
    public void Fire_Sprites_right_palace_scores_settlements_at_the_edge()
    {
        const Faction f = Faction.FireSprites;
        var s = Two(f, Faction.Faeries) with { Map = ValueList<Piece?>.Repeat(null, 90) };
        s = WithPalace(s, f, 1, at: 5);
        foreach (var (hex, number) in new[] { (4, 2), (33, 3), (88, 4) }) // 4 joins 5; 33 is inland; 88 is a settlement at the edge
            s = With(s, f, PieceKind.Dwelling, number, hex);
        Assert.Equal(2, PlayFrom(s, PassKeeping(f))[f].VictoryPoints);
    }

    // ---------- Sun Worshippers ----------

    [Fact]
    public void Sun_Worshippers_place_their_third_house_last_or_patched_their_first_before_anyone()
    {
        const Faction f = Faction.SunWorshippers;
        foreach (var patch in new[] { false, true })
        {
            var s = Play(new ChooseGame(GameKind.TerraNova, new GameOptions(TerraNova: new TerraNovaOptions(CommunityPatch: patch))), new ChooseMap(MapId.TerraNova));
            s = PlayFrom(s, RoundTiles.For(GameKind.TerraNova).Take(5).Select(tile => (Move)new ChooseRoundTile(tile)).Append(new ConfirmRoundTiles()).ToArray());
            s = PlayFrom(s, PassTiles.For(GameKind.TerraNova).Take(5).Select(tile => (Move)new AddPassTile(tile)).Append(new ConfirmPassTiles()).ToArray());
            s = PlayFrom(s, new AddPlayer(Faction.Faeries), new AddPlayer(f), new ConfirmFactions());
            Assert.Equal(patch ? ValueList.Of(f, Faction.Faeries, f, f, Faction.Faeries) : ValueList.Of(Faction.Faeries, f, f, Faction.Faeries, f), s.PlacementQueue);
            Assert.Equal(patch ? 4 : 5, s[f].Coins);
            Assert.Equal(7, s[Faction.Faeries].Coins);
        }
    }

    [Fact]
    public void Sun_Worshippers_left_palace_makes_a_touching_hex_home_but_not_across_a_bridge()
    {
        const Faction f = Faction.SunWorshippers;
        var s = WithPalace(Start(new[] { f, Faction.Golems }, roundTile: 16, homes: new[] { 15, 74, 42 }), f, 0);
        var made = PlayFrom(s, new BonusSandstorm(f, BonusSource.Stronghold, 5));
        Assert.Equal((Terrain.Desert, 0, 100), (made.HexTerrain[5], made[f].VictoryPoints, made[f].Coins)); // no spades scored
        Assert.Equal(96, PlayFrom(made, new BuildOnSpadedHex(made[f].NextBuilding(PieceKind.Dwelling)!.Value, 5))[f].Coins);
        var (a, b) = Rules.BridgeSpots(s, f)[0];
        var bridged = s with { Bridges = s.Bridges.Add(new Bridge(f, a, b)) };
        var end = s.Map[a] is null ? a : b;
        if (s.HexTerrain[end] != Terrain.Desert)
            Assert.Contains("not across a bridge", Refusal(bridged, new BonusSandstorm(f, BonusSource.Stronghold, end)));
    }

    // ---------- Sand Cats ----------

    [Theory]
    [InlineData(false, 5, 7)]
    [InlineData(true, 4, 5)]
    public void Sand_Cats_left_palace_makes_trading_posts_cheaper(bool patch, int beside, int alone)
    {
        const Faction f = Faction.SandCats; // 15 touches 16 (Forest)
        var s = Start(new[] { f, Faction.Faeries }, patch, homes: new[] { 15, 42 });
        s = WithPalace(s with { Map = s.Map.SetItem(16, new Piece(Faction.Faeries, PieceKind.Dwelling, 7)) }, f, 0);
        Assert.Equal(100 - beside, PlayFrom(s, UpgradeTo(f, PieceKind.TradingPost, 0, 15))[f].Coins);
        Assert.Equal(100 - alone, PlayFrom(s, UpgradeTo(f, PieceKind.TradingPost, 0, 42))[f].Coins);
    }

    [Fact]
    public void Sand_Cats_right_palace_scores_buildings_off_the_river()
    {
        const Faction f = Faction.SandCats;
        var s = WithPalace(Two(f), f, 1);
        var dry = s.HexesBuiltOnBy(f).Count(hex => s.Layout.Neighbours(hex).All(n => s.HexTerrain[n] != Terrain.River));
        s = With(s, f, PieceKind.Dwelling, 6, 5);
        dry += s.Layout.Neighbours(5).All(n => s.HexTerrain[n] != Terrain.River) ? 1 : 0;
        Assert.Equal(dry, PlayFrom(s, PassKeeping(f))[f].VictoryPoints);
    }

    [Fact]
    public void The_patch_changes_starting_coins()
    {
        int Coins(Faction f, Faction other) => Play(ToHouses(f, other))[f].Coins;
        Move[] ToHouses(Faction f, Faction other) => new Move[] { new ChooseGame(GameKind.TerraNova, new GameOptions(TerraNova: new TerraNovaOptions(CommunityPatch: true))), new ChooseMap(MapId.TerraNova) }
            .Concat(RoundTiles.For(GameKind.TerraNova).Take(5).Select(tile => (Move)new ChooseRoundTile(tile))).Append(new ConfirmRoundTiles())
            .Concat(PassTiles.For(GameKind.TerraNova).Take(5).Select(tile => (Move)new AddPassTile(tile))).Append(new ConfirmPassTiles())
            .Concat(new Move[] { new AddPlayer(f), new AddPlayer(other), new ConfirmFactions() }).ToArray();
        foreach (var f in new[] { Faction.Druids, Faction.Golems, Faction.WaterSprites, Faction.SeaDogs })
            Assert.Equal(8, Coins(f, Faction.Inventors));
        Assert.Equal(6, Coins(Faction.Leprechauns, Faction.Druids));
        foreach (var f in new[] { Faction.Faeries, Faction.FireSprites, Faction.SandCats })
            Assert.Equal(7, Coins(f, Faction.Inventors));
    }

    // ---------- The community expansion ----------

    [Fact]
    public void Its_power_actions_give_free_buildings()
    {
        const Faction f = Faction.Faeries;
        var s = Start(new[] { f, Faction.Golems }, expansion: true, roundTile: 18, homes: new[] { 4, 16 }); // 3 VP a power action
        var house = PlayFrom(s, new TakePowerAction(f, 12));
        Assert.Equal((3, PieceKind.Dwelling), (house[f].VictoryPoints, house[f].FreeBuildingOwed!.Value));
        Assert.Contains("free house", Refusal(house, End(f)));
        var far = Home(f).First(h => house.Map[h] is null && !Rules.IsInRange(house, f, h));
        Assert.Contains("Forest", Refusal(house, new PlaceFreeDwelling(house[f].NextBuilding(PieceKind.Dwelling)!.Value, 5)));
        house = PlayFrom(house, new PlaceFreeDwelling(house[f].NextBuilding(PieceKind.Dwelling)!.Value, far), End(f));
        Assert.Equal(100, house[f].Coins);

        Assert.Contains("nowhere", Refusal(s, new TakePowerAction(f, 14))); // no trading post yet
        var post = PlayFrom(s, new TakePowerAction(f, 13), UpgradeTo(f, PieceKind.TradingPost, 0, 16));
        Assert.Equal((100, new Power(4, 0, 4)), (post[f].Coins, post[f].Power));
        post = Again(post, f);
        post = post.WithPlayer(post[f] with { Power = new Power(0, 0, 8) });
        var palace = PlayFrom(post, new TakePowerAction(f, 14), UpgradeTo(f, PieceKind.Stronghold, 1, 16), End(f));
        Assert.Equal((100, true, new Power(7, 0, 1)), (palace[f].Coins, palace[f].RightPalaceBuilt, palace[f].Power));
    }

    [Fact]
    public void Its_tiles_score_bridges_and_pieces()
    {
        const Faction f = Faction.Faeries;
        foreach (var (roundTile, bridgePoints, housePoints) in new[] { (17, 3, 0), (19, 1, 1) })
        {
            var s = Start(new[] { f, Faction.Golems }, expansion: true, roundTile: roundTile, passes: new[] { 19, 18, 20 }, homes: new[] { 4, 16 });
            Assert.Equal(19, s[f].PassTile);
            var spot = Rules.BridgeSpots(PlayFrom(s, new BonusBridge(f, BonusSource.PassTile)), f)[0];
            var bridged = PlayFrom(s, new BonusBridge(f, BonusSource.PassTile), new PlaceBridge(f, spot.HexA, spot.HexB));
            Assert.Equal((100, bridgePoints), (bridged[f].Coins, bridged[f].VictoryPoints));
            Assert.Contains("already used", Refusal(Again(bridged, f), new BonusBridge(f, BonusSource.PassTile)));
            Assert.Equal(housePoints, PlayFrom(s, Build(f, 2, 5))[f].VictoryPoints);
            Assert.Equal(housePoints, PlayFrom(s, UpgradeTo(f, PieceKind.TradingPost, 0, 4))[f].VictoryPoints);
            // Passing with the bridge tile: 3 VP a bridge.
            bridged = Again(bridged, f);
            bridged = bridged.WithPlayer(bridged[f] with { PassTile = 18 });
            Assert.Equal(bridgePoints + 3, PlayFrom(bridged, PassKeeping(f))[f].VictoryPoints);
        }
    }

    [Fact]
    public void Its_endgame_scorings_rank_settlements_or_the_best_town()
    {
        const Faction f = Faction.WaterSprites;
        var s = PlayFrom(SixTown(Two(f), f, 1), new FormTown(f, 11, 5));
        Assert.Equal(6, EndGame.NetworkValue(s with { EndgameScoring = EndgameScoring.BestTown }, f));
        Assert.Equal(0, EndGame.NetworkValue(s with { EndgameScoring = EndgameScoring.BestTown }, Faction.Golems));
        // A trading post joined to it later counts too.
        var grown = With(s, f, PieceKind.TradingPost, 0, 7);
        Assert.Equal(8, EndGame.NetworkValue(grown with { EndgameScoring = EndgameScoring.BestTown }, f));
        Assert.Equal(FinalScoring.Clusters(s, f), EndGame.NetworkValue(s with { EndgameScoring = EndgameScoring.Settlements }, f));
        Assert.Equal(EndGame.LargestNetwork(s, f), EndGame.NetworkValue(s, f));
        var scores = EndGame.Preview(s with { EndgameScoring = EndgameScoring.BestTown });
        Assert.Equal((12, 0), (scores[0].NetworkPoints, scores[1].NetworkPoints));
    }
}
