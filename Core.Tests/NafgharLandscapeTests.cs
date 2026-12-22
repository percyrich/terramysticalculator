using Core;
using static Core.Tests.TestHelpers;

namespace Core.Tests;

// Nafghar's landscapes for the fan factions (Rules.LandscapesNafghar.cs), phase 3a. Each starts one fan faction alone
// (Calculator, Free play, base map) with Nafghar's landscapes in, joining with the idea given; the landscape is put
// straight onto a hex unless placing it is the point. Each effect is compared with the same faction's other idea.
// Home hexes: Wisps on Lake 3 and 89; Goblins on Swamp 17 and 101; Prospectors on Plains 16 and 107; Chash Dallah on
// Forest 9 and 60 (the Enlightened too); Dynion Geifr on Mountain 1 and 108 (2 Forest next to 1); Djinni on Desert 4
// and 88; Conspirators on Mountain 1 and 108; Time Travellers on 16 and 107; Treasurers on 5 and 112 (their round 1
// income waiting for the Safe); Chash Dallah's 9 has Lake 10 beside it. Power actions: 2 is 7 coins, 5
// the 2 spades.
public class NafgharLandscapeTests
{
    private const Faction Wi = Faction.Wisps, Gb = Faction.Goblins, Pr = Faction.Prospectors, CD = Faction.ChashDallah,
        Dy = Faction.DynionGeifr, Dj = Faction.Djinni, En = Faction.Enlightened, Co = Faction.Conspirators,
        TT = Faction.TimeTravellers, Tr = Faction.Treasurers, Ar = Faction.Architects, At = Faction.Atlanteans,
        Wy = Faction.ChildrenOfTheWyrm, Av = Faction.Archivists, Se = Faction.Selkies, Sn = Faction.SnowShamans;

    private static readonly GameOptions Nafghar = GameOptions.All with { Calculator = true, FanFactions = true, FanFactionLandscapes = true };

    // Solo (TestHelpers) with Nafghar's landscapes, the faction joining with this idea (the Djinni taking their starting
    // steps on Water before the pass tile).
    private static GameState Start(Faction f, int idea, params int[] hexes)
    {
        var moves = Solo(f, hexes).ToList();
        moves[0] = new ChooseGame(GameKind.TerraMystica, Nafghar);
        moves[moves.FindIndex(move => move is AddPlayer)] = new AddPlayer(f, idea);
        if (f == Dj)
            moves.Insert(moves.Count - 1, new TakeStartingSteps(Dj, Track.Water));
        return Play(moves.ToArray());
    }

    private static GameState Rich(GameState s, Faction f) => s.WithPlayer(s[f] with { Coins = 30, Workers = 30 });

    // A Fire & Ice fan faction alone (as FanFactionFireAndIceTests.Start), joining with this idea: its starting terrain
    // if it chooses one, its starting dwellings (the Atlanteans' stronghold) on these hexes, the moves before the pass
    // tile, then pass tile 9.
    private static GameState IceStart(Faction f, int idea, Terrain? terrain, int[] hexes, params Move[] beforePick)
    {
        var moves = new List<Move>(TilesChosen(new ChooseGame(GameKind.TerraMystica, Nafghar))) { new AddPlayer(f, idea) };
        if (Factions.Kind(f) is FactionKind.Ice or FactionKind.Variable)
            moves.Add(new ChooseStartingTerrain(f, terrain!.Value));
        moves.Add(new ConfirmFactions());
        var kind = f == Faction.Atlanteans ? PieceKind.Stronghold : PieceKind.Dwelling;
        for (var i = 0; i < hexes.Length; i++)
            moves.Add(new PlaceStartingDwelling(new Piece(f, kind, i), hexes[i]));
        moves.AddRange(beforePick);
        moves.Add(new PickPassTile(f, 9));
        return Play(moves.ToArray());
    }

    private static int _nextNumber = 50; // piece numbers for buildings put down by the tests (only IDs)

    private static GameState Put(GameState s, Faction f, params (int Hex, PieceKind Kind)[] buildings)
    {
        foreach (var (hex, kind) in buildings)
            s = s with { Map = s.Map.SetItem(hex, new Piece(f, kind, _nextNumber++)) };
        return s;
    }

    private static GameState WithStronghold(GameState s, Faction f) =>
        s.WithPlayer(s[f] with { StrongholdBank = ValueList<Piece?>.Repeat(null, Config.StrongholdsPerPlayer) });

    // Every chosen round tile made this one (the Time Travellers score other rounds' tiles).
    private static GameState AllRoundTiles(GameState s, int tile) =>
        s with { ChosenRoundTiles = new ValueList<int>(s.ChosenRoundTiles.Select(_ => tile)) };

    private static GameState Landscape(GameState s, Faction f, int hex) =>
        s with { Map = s.Map.SetItem(hex, new Piece(f, PieceKind.Landscape, 0)) };

    [Fact]
    public void The_Lantern_Market_makes_every_trading_house_2_workers_and_3_coins()
    {
        Assert.Equal(new Cost(3, 2), Rules.UpgradeCost(Landscape(Start(Wi, 2, 3, 89), Wi, 2), PieceKind.TradingPost, Wi, 3));
        Assert.NotEqual(new Cost(3, 2), Rules.UpgradeCost(Start(Wi, 1, 3, 89), PieceKind.TradingPost, Wi, 3)); // alone: doubled
        // (Not with the Glimmering Pool next to the dwelling: it too saves the doubling.)
    }

    [Fact]
    public void The_Sprawling_Market_adds_2_coins_income_while_the_Goblins_hold_no_treasures()
    {
        var s = Landscape(Start(Gb, 1, 17, 101), Gb, 4);
        Assert.Equal(new Income(2, 0, 0, 0), Rules.LandscapeIncome(s.WithPlayer(s[Gb] with { Treasures = 0 }), Gb));
        Assert.Equal(default, Rules.LandscapeIncome(s.WithPlayer(s[Gb] with { Treasures = 1 }), Gb));
    }

    [Fact]
    public void The_Gold_Seam_brings_2_coins_with_spades()
    {
        int Coins(int idea)
        {
            var s = Charged(Landscape(Start(Pr, idea, 16, 107), Pr, 4));
            return PlayFrom(s, new TakePowerAction(Pr, 4))[Pr].Coins - s[Pr].Coins; // a spade: a priest for the Prospectors
        }
        Assert.Equal(Coins(1) + 2, Coins(2));
    }

    [Fact]
    public void The_Grand_Eyrie_adds_2_VP_to_each_income_track_step()
    {
        int Points(int idea)
        {
            var s = Rich(Landscape(Start(CD, idea, 9, 60), CD, 4), CD);
            return PlayFrom(s, new AdvanceIncomeTrack(CD))[CD].VictoryPoints - s[CD].VictoryPoints;
        }
        Assert.Equal(Points(3) + 2, Points(1));
    }

    [Fact]
    public void The_Shepherds_Fold_scores_a_VP_per_structure_without_a_scoring_favour()
    {
        int Points(int idea)
        {
            var s = Rich(Start(Dy, idea, 1, 108), Dy);
            return PlayFrom(s, new PlaceLandscape(Dy, 2))[Dy].VictoryPoints - s[Dy].VictoryPoints; // Forest next to their 1
        }
        Assert.Equal(Points(1) + 3, Points(2)); // their 1 and 108, and the Fold itself
    }

    [Fact]
    public void The_Esoteric_Bazaar_turns_a_priest_beyond_the_supply_into_2_workers()
    {
        int Workers(int idea)
        {
            var s = Charged(Landscape(Start(Dj, idea, 4, 88), Dj, 3));
            s = s.WithPlayer(s[Dj] with { PriestSupply = ValueList<Piece>.Empty });
            return PlayFrom(s, GetPriest(Dj))[Dj].Workers - s[Dj].Workers;
        }
        Assert.Equal(Workers(2) + 2, Workers(1));
    }

    [Fact]
    public void The_Temple_of_Insight_doubles_power_actions_for_1_more_power_and_closes_the_2_spades()
    {
        var without = Charged(Start(En, 0, 9, 60));
        var temple = Landscape(without, En, 4);
        Assert.Equal(Rules.PowerActionCost(without, En, 2) + 1, Rules.PowerActionCost(temple, En, 2));
        int Coins(GameState s) => PlayFrom(s, new TakePowerAction(En, 2))[En].Coins - s[En].Coins;
        Assert.Equal(2 * Coins(without), Coins(temple));
        Assert.False(Rules.Apply(temple, new TakePowerAction(En, 5)).Accepted);
        Assert.True(Rules.Apply(without, new TakePowerAction(En, 5)).Accepted);
    }

    [Fact]
    public void The_Flocking_Office_offers_income_steps_without_the_coins()
    {
        var s = Rich(Start(CD, 2, 9, 60), CD);
        var placed = PlayFrom(s, new PlaceLandscape(CD, 10)); // Lake to Forest, next to their 9
        Assert.Equal(LandscapeOffer.IncomeSteps, placed[CD].LandscapeOffers);
        Assert.True(placed[CD].FlockingStepsLeft > 0);
        var stepped = PlayFrom(placed, new AdvanceIncomeTrack(CD));
        Assert.Equal(placed[CD].IncomeTrack + 1, stepped[CD].IncomeTrack);
        Assert.Equal(placed[CD].Coins, stepped[CD].Coins);
        Assert.True(stepped[CD].Workers < placed[CD].Workers);
        Assert.Equal(placed[CD].FlockingStepsLeft - 1, stepped[CD].FlockingStepsLeft);
    }

    [Fact]
    public void The_Hall_of_the_Covenant_offers_a_3_step_favour_of_a_cult_at_0()
    {
        var s = Rich(Start(Co, 0, 1, 108), Co); // the Conspirators start on 0 everywhere
        var placed = PlayFrom(s, new PlaceLandscape(Co, 2)); // Forest to Mountain, next to their 1
        Assert.Equal(LandscapeOffer.CovenantFavour, placed[Co].LandscapeOffers);
        var favour = Rules.CovenantFavours(placed, Co)[0];
        Assert.Equal(3, Favours.All[favour].Steps);
        var taken = PlayFrom(placed, new TakeFavour(Co, favour));
        Assert.True(taken[Co].HoldsFavour(favour));
        Assert.Equal(LandscapeOffer.None, taken[Co].LandscapeOffers);
    }

    [Fact]
    public void The_Treasure_Shrine_turns_a_treasure_into_a_priest_per_4_steps()
    {
        var s = Landscape(Start(Gb, 2, 17, 101), Gb, 4);
        s = s.WithPlayer(s[Gb] with { Treasures = 1, TrackSteps = new ValueList<int>(new[] { 8, 0, 0, 0 }) });
        var spent = PlayFrom(s, new SpendTreasureAtShrine(Gb, Track.Fire));
        Assert.Equal(s[Gb].Priests.Count + 2, spent[Gb].Priests.Count);
        Assert.Equal(0, spent[Gb].Treasures);
        Assert.False(Rules.Apply(s, new SpendTreasureAtShrine(Gb, Track.Water)).Accepted); // 0 steps there
    }

    [Fact]
    public void The_Mirage_Gallery_takes_a_priest_back_from_the_cult_board_when_the_supply_is_empty()
    {
        var s = Charged(Landscape(Start(Dj, 2, 4, 88), Dj, 3));
        var priest = s[Dj].PriestSupply[0];
        s = s.WithPlayer(s[Dj] with { PriestSupply = ValueList<Piece>.Empty })
            with { PriestZones = s.PriestZones.SetItem((int)Track.Fire, s.PriestZones[(int)Track.Fire].SetItem(0, priest)) };
        var owed = PlayFrom(s, GetPriest(Dj));
        Assert.Equal(1, owed[Dj].MirageRecallsOwed);
        Assert.False(Rules.Apply(owed, new TakePowerAction(Dj, 2)).Accepted); // everyone waits
        var back = PlayFrom(owed, new RecallPriest(Dj, Track.Fire, 0));
        Assert.Equal(owed[Dj].Priests.Count + 1, back[Dj].Priests.Count);
        Assert.Null(back.PriestZones[(int)Track.Fire][0]);
        Assert.Equal(owed[Dj].TrackSteps, back[Dj].TrackSteps); // the marker stays
        Assert.Equal(0, back[Dj].MirageRecallsOwed);
        Assert.Equal(0, PlayFrom(owed, new RecallPriest(Dj))[Dj].MirageRecallsOwed); // given up
    }

    [Fact]
    public void The_Glimmering_Pool_goes_free_on_a_Lake_hex_in_reach_and_cheapens_trading_houses_next_to_it()
    {
        // No Lake is in reach of 3 or 89 (none next to them, none one river hex away): a dwelling of theirs on Plains 90
        // brings Lake 103 next to them.
        GameState Reaching(int idea)
        {
            var start = Rich(Start(Wi, idea, 3, 89), Wi);
            return start with { Map = start.Map.SetItem(90, new Piece(Wi, PieceKind.Dwelling, 7)) };
        }
        var s = Reaching(1);
        const int lake = 103;
        var placed = PlayFrom(s, new PlaceLandscape(Wi, lake));
        Assert.Equal(lake, placed.LandscapeHex(Wi));
        Assert.Equal((s[Wi].Coins, s[Wi].Workers), (placed[Wi].Coins, placed[Wi].Workers));
        Assert.False(Rules.Apply(Reaching(2), new PlaceLandscape(Wi, lake)).Accepted); // the Lantern Market: not so

        var next = s.Layout.Neighbours(3).First(hex => !s.IsOccupied(hex) && s.HexTerrain[hex] != Terrain.River);
        Assert.Equal(Factions.BuildingCost(Wi, PieceKind.TradingPost), Rules.UpgradeCost(Landscape(s, Wi, next), PieceKind.TradingPost, Wi, 3));
        Assert.NotEqual(Factions.BuildingCost(Wi, PieceKind.TradingPost), Rules.UpgradeCost(s, PieceKind.TradingPost, Wi, 3)); // alone: doubled
    }

    [Fact]
    public void The_Perpetual_Hourglass_gives_a_power_when_the_round_tile_scores()
    {
        var spadeTile = Enumerable.Range(0, RoundTiles.Count).First(i => RoundTiles.All[i].VictoryPointsPerSpade > 0);
        Power After(int idea)
        {
            var s = Rich(Landscape(Start(TT, idea, 16, 107), TT, 4), TT);
            // The Time Travellers score other rounds' tiles (ScoringTiles): every tile made the spade one.
            s = s with { ChosenRoundTiles = new ValueList<int>(s.ChosenRoundTiles.Select(_ => spadeTile)) };
            var home = s[TT].BuildTerrain!.Value;
            var target = Enumerable.Range(0, s.Layout.HexCount).First(hex => Rules.Apply(s, new TransformTerrain(TT, hex, home)).Accepted);
            return PlayFrom(s, new TransformTerrain(TT, target, home))[TT].Power;
        }
        Assert.NotEqual(After(2), After(1));
    }

    [Fact]
    public void The_Stock_Exchange_adds_a_worker_to_the_Safe_for_every_3_kept_out()
    {
        GameState Stored(int idea)
        {
            var s = Rich(Landscape(Start(Tr, idea, 5, 112), Tr, 4), Tr) with { TreasuryOffer = new Income(6, 3, 0, 0) };
            Assert.True(s.TreasuryIncome);
            return PlayFrom(s, new StoreInTreasury(Tr, 0, 0, 0));
        }
        Assert.Equal((Stored(2)[Tr].SafeCoins + 2, Stored(2)[Tr].SafeWorkers + 1), (Stored(1)[Tr].SafeCoins, Stored(1)[Tr].SafeWorkers));
    }

    [Fact]
    public void The_Mint_takes_up_to_2_and_2_out_of_the_Safe_after_the_income_doubled()
    {
        var s = Rich(Landscape(Start(Tr, 3, 5, 112), Tr, 4), Tr) with { TreasuryOffer = new Income(3, 3, 0, 0) };
        var stored = PlayFrom(s, new StoreInTreasury(Tr, 3, 3, 0));
        Assert.Equal(new Income(2, 2, 0, 0), stored.SafeTakeOut);
        Assert.False(Rules.Apply(stored, PassKeeping(Tr)).Accepted); // everything waits
        Assert.False(Rules.Apply(stored, new TakeFromSafe(Tr, 3, 0)).Accepted);
        var taken = PlayFrom(stored, new TakeFromSafe(Tr, 2, 1));
        Assert.Null(taken.SafeTakeOut);
        Assert.Equal((stored[Tr].SafeCoins - 2, stored[Tr].SafeWorkers - 1), (taken[Tr].SafeCoins, taken[Tr].SafeWorkers));
        Assert.Equal((stored[Tr].Coins + 4, stored[Tr].Workers + 2), (taken[Tr].Coins, taken[Tr].Workers));
        Assert.Null(taken.TreasuryOffer); // not received
    }

    [Fact]
    public void The_Emergency_Department_offers_up_to_3_coins_and_2_workers_out_of_the_Safe_on_placing()
    {
        var s = PlayFrom(Start(Tr, 2, 5, 112), new StoreInTreasury(Tr, 0, 0, 0));
        s = Rich(s, Tr);
        s = s.WithPlayer(s[Tr] with { SafeCoins = 5, SafeWorkers = 1 });
        var hex = Enumerable.Range(0, s.Layout.HexCount).First(h => Rules.Apply(s, new PlaceLandscape(Tr, h)).Accepted);
        var placed = PlayFrom(s, new PlaceLandscape(Tr, hex));
        Assert.Equal(new Income(3, 1, 0, 0), placed.SafeTakeOut);
        Assert.Null(PlayFrom(placed, new TakeFromSafe(Tr, 0, 0)).SafeTakeOut); // given up
    }

    // ---------- Phase 3a and 3b part 1, untested until now ----------

    [Fact]
    public void The_Bridgehead_saves_2_spades_across_a_bridge_from_it()
    {
        int Workers(int idea)
        {
            var s = Rich(Landscape(Start(Ar, idea, 5, 112), Ar, 17), Ar);
            s = s with { Bridges = s.Bridges.Add(new Bridge(Ar, 17, 31)) };
            return Rules.BuildCost(s, Ar, 31).Workers; // Forest to Wasteland: 2 spades
        }
        var spade = Start(Ar, 1, 5, 112)[Ar].SpadeCost.Workers;
        Assert.Equal(Workers(2) - spade, Workers(1)); // 1 saved by any bridge of theirs, 2 from the Bridgehead
        var bridged = Rich(Landscape(Start(Ar, 1, 5, 112), Ar, 17), Ar);
        bridged = bridged with { Bridges = bridged.Bridges.Add(new Bridge(Ar, 17, 31)) };
        Assert.Equal(new Cost(0, 0), Rules.BuildTransformCost(bridged, Ar, 31, Terrain.Wasteland)); // the hover cost: both spades saved
        Assert.Equal(bridged[Ar].SpadeCost * 2, Rules.TransformCost(bridged, Ar, 31, Terrain.Wasteland)); // terraforming alone: no saving
    }

    [Fact]
    public void The_Abyssal_Quarry_makes_the_Atlanteans_bridge_1_worker()
    {
        int Workers(int idea)
        {
            // Their stronghold on 3 has no bridge spot; a dwelling on 17 has one (17 to 31, as in the Architects' tests).
            var s = Rich(Landscape(IceStart(At, idea, null, new[] { 3 }, new FormTown(At, 4, 3)), At, 100), At);
            s = Put(s, At, (17, PieceKind.Dwelling));
            return s[At].Workers - PlayFrom(s, new BuildBridge(At))[At].Workers;
        }
        Assert.Equal(1, Workers(2));
        Assert.Equal(Config.EngineersBridgeWorkers, Workers(1));
    }

    [Fact]
    public void The_Roost_takes_a_coin_off_a_power_action_paid_in_coins()
    {
        Assert.Equal(Rules.CoinPowerActionCost(Landscape(Start(CD, 1, 9, 60), CD, 4), CD, 1) - 1,
            Rules.CoinPowerActionCost(Landscape(Start(CD, 3, 9, 60), CD, 4), CD, 1));
    }

    [Fact]
    public void The_Brood_Pit_makes_power_from_a_build_next_to_it_2_VP_cheaper()
    {
        // An opponent's build on Plains 16, next to the Wyrm's 17 and to the landscape on 4: 3 power offered.
        int Paid(int idea)
        {
            var s = Landscape(Start(Wy, idea, 17, 101), Wy, 4);
            s = s.WithPlayer(s[Wy] with { Power = new Power(5, 7, 0), VictoryPoints = 20 })
                with { PowerOffers = ValueList.Of(new PowerOffer(Wy, 3, 16, Faction.Giants)) };
            return s[Wy].VictoryPoints - PlayFrom(s, Accept(Wy))[Wy].VictoryPoints;
        }
        Assert.Equal(1, Paid(2)); // 3 power: 2 VP, 1 less for the Wyrm
        Assert.Equal(0, Paid(1));
    }

    [Fact]
    public void The_Subterranean_Siphon_brings_a_token_when_an_opponent_takes_power_from_a_Wyrm_build()
    {
        // The Wyrm on Swamp 21 (next to the Witches' 9) and 101; the Witches on 9 and 60. The Wyrm act first.
        Power After(int idea)
        {
            var moves = StartWith(new[] { Wy, Faction.Witches }, 21, 9, 60, 101).ToList();
            moves[0] = new ChooseGame(GameKind.TerraMystica, GameOptions.All with { Calculator = false, FanFactions = true, FanFactionLandscapes = true });
            moves[moves.FindIndex(move => move is AddPlayer { Faction: Faction.ChildrenOfTheWyrm })] = new AddPlayer(Wy, idea);
            var s = Rich(Landscape(Play(moves.ToArray()), Wy, 0), Wy);
            var built = PlayFrom(s, UpgradeTo(Wy, PieceKind.TradingPost, 0, 21));
            if (built.PowerOffers.Count > 0)
                built = PlayFrom(built, Accept(Faction.Witches));
            return built[Wy].Power;
        }
        Assert.Equal(After(1).Total + 1, After(2).Total);
        Assert.Equal(After(1).Bowl1 + 1, After(2).Bowl1);
    }

    [Fact]
    public void The_Independent_District_counts_the_Prospectors_own_trading_houses()
    {
        int Coins(int idea)
        {
            var s = Landscape(Start(Pr, idea, 16, 107), Pr, 4);
            s = WithStronghold(s with { Map = s.Map.SetItem(16, new Piece(Pr, PieceKind.TradingPost, 50)) }, Pr);
            return PlayFrom(s, new BonusCoinsForTradingPosts(Pr, BonusSource.Stronghold))[Pr].Coins - s[Pr].Coins;
        }
        Assert.Equal(Coins(2) + 1, Coins(1));
    }

    [Fact]
    public void The_Glacial_Warden_saves_the_extra_worker_of_a_river_dwelling_with_a_bridge_on_its_edge()
    {
        // River 15 between the Selkies' 2 and 27 (apart); a bridge of theirs from 16 to 27, both next to 15.
        int Workers(int idea)
        {
            var s = Rich(Landscape(IceStart(Se, idea, Terrain.Lake, new[] { 3, 89 }), Se, 4), Se);
            s = Put(s, Se, (2, PieceKind.Dwelling), (27, PieceKind.Dwelling)) with { Bridges = s.Bridges.Add(new Bridge(Se, 16, 27)) };
            return s[Se].Workers - PlayFrom(s, Build(Se, 2, 15))[Se].Workers;
        }
        Assert.Equal(Workers(2) - 1, Workers(1));
    }

    [Fact]
    public void Drift_Ice_reaches_one_river_further_when_placed()
    {
        GameState Selkies(int idea) => Rich(IceStart(Se, idea, Terrain.Lake, new[] { 3, 89 }), Se);
        GameState drift = Selkies(2), bridge = Selkies(1);
        var further = Enumerable.Range(0, drift.Layout.HexCount)
            .First(hex => Rules.Apply(drift, new PlaceLandscape(Se, hex)).Accepted && !Rules.Apply(bridge, new PlaceLandscape(Se, hex)).Accepted);
        Assert.False(PlayFrom(drift, new PlaceLandscape(Se, further)).DriftIceBoost); // only for that placing
    }

    [Fact]
    public void The_Frozen_Totem_scores_a_VP_for_each_advance_not_made_on_passing()
    {
        var s = IceStart(Sn, 0, Terrain.Lake, new[] { 3, 89 });
        var left = Factions.MaxShipping(Sn) - s[Sn].Shipping + Factions.MaxSpadeUpgrades(Sn) - s[Sn].SpadeUpgrades;
        Assert.True(left > 0);
        int Gain(GameState g) => PlayFrom(g, PassKeeping(Sn))[Sn].VictoryPoints - g[Sn].VictoryPoints;
        Assert.Equal(Gain(s) + left, Gain(Landscape(s, Sn, 4)));
    }

    [Fact]
    public void The_Esoteric_Vault_owes_a_cult_step_for_each_coin_on_the_pass_tile_taken()
    {
        GameState Passed(GameState s)
        {
            var tile = s.PassTileBank.OfType<int>().First();
            s = s with { PassTileCoins = s.PassTileCoins.SetItem(tile, 2) };
            return PlayFrom(s, new Pass(Av, tile));
        }
        var without = Start(Av, 0, 4, 88);
        Assert.Equal(Passed(without)[Av].CultStepsOwed + 2, Passed(Landscape(without, Av, 5))[Av].CultStepsOwed);
    }

    [Fact]
    public void The_Time_Rift_adds_the_other_rounds_cult_bonus_at_double_its_requirement()
    {
        var id = Enumerable.Range(0, RoundTiles.Count).First(i => RoundTiles.All[i].Track is not null
            && RoundTiles.All[i].SpadesPerReward == 0 && RoundTiles.All[i].Reward != default(Income) && RoundTiles.All[i].CoinsPerPriestOnTracks == 0);
        var tile = RoundTiles.All[id];
        Income Rift(int idea, LandscapeSide side)
        {
            var s = AllRoundTiles(Landscape(Start(TT, idea, 16, 107), TT, 4), id);
            s = s.WithPlayer(s[TT] with { TrackSteps = new ValueList<int>(new[] { 10, 10, 10, 10 }), LandscapeSide = side });
            return Rules.TimeRiftIncome(s, TT);
        }
        var expected = tile.Reward * (10 / (2 * tile.StepsPerReward));
        Assert.Equal(expected, Rift(2, LandscapeSide.A)); // the next round's
        Assert.Equal(expected, Rift(2, LandscapeSide.B)); // the previous round's (round 1: round 5's)
        Assert.Equal(default(Income), Rift(1, LandscapeSide.A));
    }

    [Fact]
    public void The_Tidal_Forum_lowers_its_towns_power_by_1()
    {
        // 89 (the landscape, 1), 100 (dwelling, 1), 101 and 102 (trading houses, 2 each): 6 power, 4 structures.
        bool Formable(int idea)
        {
            var s = IceStart(At, idea, null, new[] { 3 }, new FormTown(At, 4, 3));
            s = Put(Landscape(s, At, 89), At, (100, PieceKind.Dwelling), (101, PieceKind.TradingPost), (102, PieceKind.TradingPost));
            return Rules.FormableTowns(s, At).Any(town => town.Contains(89));
        }
        Assert.True(Formable(1));
        Assert.False(Formable(2));
    }

    [Fact]
    public void The_High_Pasture_scores_10_VP_when_it_makes_the_fifth_town()
    {
        // Every Dynion Geifr structure is 2 power: 1, 0 and 13 make 6 with three; the landscape on 2 makes the town.
        // Four keys of theirs are already on the map.
        int TownPoints(int idea)
        {
            var s = Rich(Start(Dy, idea, 1, 108), Dy);
            s = Put(s, Dy, (0, PieceKind.Dwelling), (13, PieceKind.Dwelling)) with
            {
                PlacedKeys = new ValueList<PlacedKey>(Enumerable.Range(0, 4).Select(i => new PlacedKey(new KeyTile(0, i), Dy, 109 + i))),
            };
            var placed = PlayFrom(s, new PlaceLandscape(Dy, 2));
            return PlayFrom(placed, new FormTown(Dy, 4, 1))[Dy].VictoryPoints - placed[Dy].VictoryPoints;
        }
        Assert.Equal(TownPoints(2) + 10, TownPoints(1));
    }

    [Fact]
    public void The_Planning_Office_scores_5_VP_for_a_town_of_one_building_kind_after_passing_in_round_6()
    {
        int Gain(int idea)
        {
            var s = Put(Landscape(Start(Ar, idea, 5, 112), Ar, 100), Ar, (4, PieceKind.Dwelling), (6, PieceKind.Dwelling));
            s = s.WithPlayer(s[Ar] with { TownHexes = new ValueList<int>(new[] { 4, 5, 6 }) }) with { Round = Config.Rounds };
            return PlayFrom(s, PassKeeping(Ar))[Ar].VictoryPoints - s[Ar].VictoryPoints;
        }
        Assert.Equal(Gain(1) + 5, Gain(2));
    }

    [Fact]
    public void The_Perpetual_Hourglass_side_B_gives_a_power_for_an_upgrade_scoring_nothing()
    {
        var quiet = Enumerable.Range(0, RoundTiles.Count).First(i => RoundTiles.All[i].VictoryPointsFor(PieceKind.TradingPost) == 0);
        Power After(int idea)
        {
            var s = Rich(AllRoundTiles(Landscape(Start(TT, idea, 16, 107), TT, 4), quiet), TT);
            s = s.WithPlayer(s[TT] with { LandscapeSide = LandscapeSide.B });
            return PlayFrom(s, UpgradeTo(TT, PieceKind.TradingPost, 0, 16))[TT].Power;
        }
        Assert.NotEqual(After(2), After(1));
    }

    [Fact]
    public void The_Perpetual_Hourglass_rests_in_the_turn_it_is_placed()
    {
        var spadeTile = Enumerable.Range(0, RoundTiles.Count).First(i => RoundTiles.All[i].VictoryPointsPerSpade > 0);
        var s = Ruled(Rich(AllRoundTiles(Start(TT, 1, 16, 107), spadeTile), TT));
        var hex = Enumerable.Range(0, s.Layout.HexCount).First(h => Rules.Apply(s, new PlaceLandscape(TT, h)).Accepted);
        var placed = PlayFrom(s, new PlaceLandscape(TT, hex));
        Assert.True(placed[TT].HourglassResting);
        Assert.False(PlayFrom(placed, End(TT))[TT].HourglassResting);

        // Resting, a scoring tile gives no power.
        var home = s[TT].BuildTerrain!.Value;
        Power After(GameState g)
        {
            var target = Enumerable.Range(0, g.Layout.HexCount).First(h => Rules.Apply(g, new TransformTerrain(TT, h, home)).Accepted);
            return PlayFrom(g, new TransformTerrain(TT, target, home))[TT].Power;
        }
        var awake = Landscape(Rich(AllRoundTiles(Start(TT, 1, 16, 107), spadeTile), TT), TT, 4);
        var resting = awake.WithPlayer(awake[TT] with { HourglassResting = true });
        var without = Landscape(Rich(AllRoundTiles(Start(TT, 2, 16, 107), spadeTile), TT), TT, 4);
        Assert.Equal(After(without), After(resting));
        Assert.NotEqual(After(without), After(awake));
    }
}
