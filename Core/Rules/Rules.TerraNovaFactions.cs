namespace Core;

// Terra Nova's ten factions, and the community expansion's two snow factions: their abilities, their palaces' (left and right), what the community patch changes in them
// (TerraNovaOptions.CommunityPatch), and the free buildings of the community expansion's power actions. What is only a
// number, an income or a bonus action every game has is on their boards (Data/TerraNovaFactions.cs). Abilities woven into
// the usual rules are there, each marked with the faction's name.
//
//   Water Sprites    4 VP per town (patched: or 8 coins). Left: a free house on any Lake, once a round. Right: towns at 6.
//   Sea Dogs         a town may span one river hex (RiverTowns). Left: shipping +1. Right: a free trading post, once a round.
//   Leprechauns      2 power per spade (patched: only those paid with coins). Left: 6 power. Right: towns at 6.
//   Inventors        power when anyone else builds a house. Left: 6 power for a trading post in reach. Right: 2 VP per house.
//   Faeries          +2 power income. Left: 2 power for a spade, once a round. Right: towns at 6.
//   Druids           3 power for 2 VP. Left: 2 power per settlement on passing. Right: 3 VP per house upgraded.
//   Golems           VP for trading posts on passing. Left: 2-spade hexes take 1 (patched: every spade counts 2). Right: towns at 6.
//   Fire Sprites     power actions cost 1 less. Left: a free house at the edge. Right: 1 VP per settlement at the edge on passing.
//   Sun Worshippers  3 houses to begin with. Left: a touching hex made home, once a round. Right: towns at 6.
//   Arctic Beavers   (snow) a spade on passing, next to a building. Left: a bridge, once a round. Right: a town of any size
//                    with that palace at once, and none after it.
//   Snow Sprites     (snow) may burn power. Left: a special power token worth 3 (Power.Special). Right: 2 VP for a piece
//                    with none of its kind on the map.
//   Sand Cats        coins when anyone else upgrades. Left: cheaper trading posts. Right: 1 VP per building off the river on passing.
public static partial class Rules
{
    // ---------- Other players' builds: the Inventors, the Sand Cats ----------

    // What the Inventors gain (power) from another faction's house, and the Sand Cats (coins) from another's upgrade: 2
    // with two players, 1 with more; patched, 3 / 2 / 1 with two, three and four.
    public static int PerOthersBuild(GameState state) =>
        state.TerraNova.CommunityPatch ? Math.Max(1, 5 - state.Players.Count) : state.Players.Count == 2 ? 2 : 1;

    // After any house built (not a starting one): the Inventors' power from others', their own VP with the right palace.
    private static GameState AfterTerraNovaHouse(GameState state, Faction builder, int hex, List<GameEvent> events)
    {
        if (!state.IsInGame(Faction.Inventors))
            return state;
        if (builder == Faction.Inventors)
            return state[builder].RightPalaceBuilt
                ? GainVictoryPoints(state, builder, Config.InventorsVictoryPointsPerHouse, events, PalaceArea(state, builder, 1), new PointsArea.OnHex(hex))
                : state;
        return state.IsPlanning ? state // Free play: nobody gains from others' builds
            : GainPower(state, Faction.Inventors, PerOthersBuild(state), PowerSource.NeighbouringBuild, events);
    }

    // After any upgrade: the Sand Cats' coins from others', the Druids' VP for a trading post, and what a palace does at once.
    private static GameState AfterTerraNovaUpgrade(GameState state, Piece building, int hex, List<GameEvent> events, List<Issue> warnings)
    {
        if (state.Ruleset.Game != GameKind.TerraNova)
            return state;
        var owner = building.Owner;
        if (state.IsInGame(Faction.SandCats) && owner != Faction.SandCats && !state.IsPlanning)
        {
            var coins = state[Faction.SandCats].Coins + PerOthersBuild(state);
            state = state.WithPlayer(state[Faction.SandCats] with { Coins = coins });
            events.Add(new CoinGained(Faction.SandCats, coins));
        }
        if (owner == Faction.Druids && building.Kind == PieceKind.TradingPost && state[owner].RightPalaceBuilt)
            state = GainVictoryPoints(state, owner, Config.DruidsVictoryPointsPerUpgrade, events, PalaceArea(state, owner, 1), new PointsArea.OnHex(hex));
        if (building.Kind != PieceKind.Stronghold)
            return state;
        if (building.Number != 0) // one right palace does something at once: the Arctic Beavers' town
            return owner == Faction.ArcticBeavers && AnyKeyLeft(state, owner)
                    && !BuildingGroups(state, owner).First(group => group.Contains(hex)).Any(state[owner].TownHexes.Contains)
                ? state.WithPlayer(state[owner] with { PalaceTownOwed = true }) : state;
        switch (owner)
        {
            case Faction.SeaDogs:
                return FreeShippingUpgrade(state, owner, new PointsArea.OnHex(hex), events, warnings);
            case Faction.Leprechauns:
                return GainPower(state, owner, Config.LeprechaunsPalacePower, PowerSource.Stronghold, events);
            case Faction.SnowSprites:
                state = state.WithPlayer(state[owner] with { Power = state[owner].Power.WithSpecial() });
                events.Add(new PowerTokensAdded(owner, 3, 1, state[owner].Power));
                return state;
            case Faction.FireSprites when state[owner].NextBuilding(PieceKind.Dwelling) is not null && EdgeHouseHexes(state).Any():
                events.Add(new FreeDwellingOffered(owner));
                return state.WithPlayer(state[owner] with { EdgeHouseOwed = true });
            default:
                return state;
        }
    }

    // The palace on the map (0 the left, 1 the right), for the view's lights; the portrait if it isn't there.
    private static PointsArea PalaceArea(GameState state, Faction faction, int number)
    {
        for (var hex = 0; hex < state.Map.Count; hex++)
            if (state.Map[hex] is { Kind: PieceKind.Stronghold } piece && piece.Owner == faction && piece.Number == number)
                return new PointsArea.OnHex(hex);
        return new PointsArea.Portrait();
    }

    // ---------- Free houses, and the free buildings of the community expansion's power actions ----------

    // A free house is owed: the Fire Sprites' at the edge, or a power action's on any empty home terrain.
    internal static bool OwesTerraNovaHouse(PlayerState player) => player.EdgeHouseOwed || player.FreeBuildingOwed == PieceKind.Dwelling;

    // The empty land hexes at the edge of the map.
    private static IEnumerable<int> EdgeHouseHexes(GameState state) =>
        FinalScoring.OuterEdge(state.Layout).Where(hex => state.HexTerrain[hex] != Terrain.River && !state.IsOccupied(hex));

    private static MoveResult PlaceTerraNovaFreeHouse(GameState state, PlaceFreeDwelling move)
    {
        var owner = move.Dwelling.Owner;
        var player = state[owner];
        if (move.Dwelling.Kind != PieceKind.Dwelling)
            return MoveResult.Rejected(state, "That piece is not a dwelling.");
        if (CheckLeftmostInBank(state, player.DwellingBank, move.Dwelling, "dwelling") is { } bankRefusal)
            return bankRefusal;
        if (!state.Layout.Contains(move.Hex) || state.HexTerrain[move.Hex] == Terrain.River)
            return MoveResult.Rejected(state, "The free dwelling goes on a land hex.");
        if (state.IsOccupied(move.Hex))
            return MoveResult.Rejected(state, "That hex is already occupied.");
        if (player.EdgeHouseOwed && !EdgeHouseHexes(state).Contains(move.Hex))
            return MoveResult.Rejected(state, "The free dwelling goes on a hex at the edge of the map.");
        if (!player.EdgeHouseOwed && !player.CanBuildOn(state.HexTerrain[move.Hex]))
            return MoveResult.Rejected(state, $"The free dwelling goes on {player.BuildTerrain}.");
        var events = new List<GameEvent>();
        // At the edge the hex becomes their home terrain, with no spades (so nothing scores for spades).
        var next = ChangeTerrain(state.WithPlayer(player with { EdgeHouseOwed = false, FreeBuildingOwed = null }), move.Hex, player.BuildTerrain!.Value, events);
        return MoveResult.Ok(PlaceDwelling(next, move.Dwelling, move.Hex, default, events), events, MoveResult.NoIssues);
    }

    // A power action's free building is refused if there is nothing to place, or nowhere to.
    private static MoveResult? CheckFreeBuilding(GameState state, Faction faction, PieceKind kind)
    {
        var player = state[faction];
        if (player.NextBuilding(kind) is null)
            return MoveResult.Rejected(state, $"The {Name(faction)} have no {Buildings.Noun(kind)}s left to build.");
        var place = Buildings.UpgradedFrom(kind) is PieceKind from
            ? state.Map.Any(piece => piece is Piece there && there.Owner == faction && there.Kind == from)
            : Enumerable.Range(0, state.Layout.HexCount).Any(hex => player.CanBuildOn(state.HexTerrain[hex]) && !state.IsOccupied(hex));
        return place ? null : MoveResult.Rejected(state, $"There is nowhere the {Name(faction)} could place a free {Buildings.Noun(kind)}.");
    }

    // ---------- Bonus actions ----------

    private static MoveResult ApplyBonusBridge(GameState state, BonusBridge move)
    {
        var bonus = new BonusActionId(move.Source, BonusAction.FreeBridge);
        if (CheckBonusAction(state, move.Player, bonus) is { } refusal)
            return refusal;
        if (state.BridgesLeft(move.Player) - state[move.Player].BridgesOwed <= 0)
            return MoveResult.Rejected(state, $"The {Name(move.Player)} have no bridges left.");
        if (BridgeSpots(state, move.Player).Count == 0)
            return MoveResult.Rejected(state, $"There is nowhere the {Name(move.Player)} could place a bridge.");
        var next = state.WithPlayer(state[move.Player] with { BridgesOwed = state[move.Player].BridgesOwed + 1 }) with { ActionTaken = true };
        return MoveResult.Ok(MarkBonusActionUsed(next, move.Player, bonus), new BridgesGained(move.Player, 1, new PointsArea.Octagon(bonus)));
    }

    // Inventors: the trading post comes straight from the bank (no house is replaced), and counts as an upgrade.
    private static MoveResult ApplyBonusPowerTradingPost(GameState state, BonusPowerTradingPost move)
    {
        if (CheckAction(state, move.Player) is { } refusal)
            return refusal;
        var bonus = new BonusActionId(move.Source, BonusAction.PowerTradingPost);
        if (!state[move.Player].HasUnlocked(bonus))
            return MoveResult.Rejected(state, $"The {Name(move.Player)} have not unlocked that bonus action.");
        if (state[move.Player].NextBuilding(PieceKind.TradingPost) is not Piece tradingPost)
            return MoveResult.Rejected(state, $"The {Name(move.Player)} have no trading posts left.");
        if (CheckHexTarget(state, move.Player, move.Hex, allowSkip: false, out _) is { } hexRefusal)
            return hexRefusal;
        var events = new List<GameEvent>();
        if (BurnAndSpend(state, move.Player, Config.InventorsTradingPostPower, events) is not GameState next)
            return MoveResult.Rejected(state, $"The {Name(move.Player)} need {Config.InventorsTradingPostPower} power in bowl 3 for that.");
        var warnings = new List<Issue>();
        next = ChangeTerrain(next, move.Hex, next[move.Player].Home!.Value, events);
        var bank = next[move.Player].TradingPostBank;
        var slot = bank.IndexOf(tradingPost);
        next = next.WithPlayer(next[move.Player] with { TradingPostBank = bank.SetItem(slot, null) }) with
        {
            Map = next.Map.SetItem(move.Hex, tradingPost), ActionTaken = true,
        };
        events.Add(new BuildingUpgraded(tradingPost, slot, move.Hex));
        next = NeighboursGainPower(next, move.Player, move.Hex, events);
        next = GainVictoryPoints(next, move.Player, RoundTilePoints(next, move.Player, tile => tile.VictoryPointsFor(PieceKind.TradingPost)), events,
            new PointsArea.RoundTile(), new PointsArea.OnHex(move.Hex));
        next = AfterTerraNovaUpgrade(next, tradingPost, move.Hex, events, warnings);
        return MoveResult.Ok(next, events, warnings);
    }

    // ---------- Spades: the Golems' left palace, patched ----------

    // How many spades each one gives: 2 for the Golems with their left palace, patched; 1 otherwise.
    private static int SpadesForEach(GameState state, Faction faction) =>
        faction == Faction.Golems && state.TerraNova.CommunityPatch && state[faction].LeftPalaceBuilt ? 2 : 1;

    // How many are paid for to have this many.
    public static int SpadesPaidFor(GameState state, Faction faction, int spades)
    {
        var each = SpadesForEach(state, faction);
        return (spades + each - 1) / each;
    }

    // A hex transformed as the action with half a doubled spade: the other half is theirs to spend on another hex at once,
    // topped up with coins if that hex needs more, or to give up (FinishSpades). built: a house went on the hex in the same
    // action, so the spade comes after it (conversions may come between) and nothing more can be built with it.
    private static GameState KeepGolemsSpade(GameState state, Faction faction, int hex, List<GameEvent> events, int used, bool built = false)
    {
        if (SpadesForEach(state, faction) == 1 || used % 2 == 0)
            return state;
        var left = state.WithPlayer(state[faction] with { SpadesOwed = 1 }) with { SpadedHexes = ValueList.Of(hex), RewardSpades = built };
        if (SpadeTargets(left, faction).Count == 0)
            return state; // nowhere for it
        events.Add(new SpadesGained(faction, 1, PalaceArea(state, faction, 0), PalaceArea(state, faction, 0)));
        return left;
    }

    // The Golems' house already built in this action, before the spare half of its doubled spade: no second one.
    private static bool GolemsHaveBuilt(GameState state, Faction faction) =>
        faction == Faction.Golems && state.SpadedHexes.Any(state.IsOccupied);

    // ---------- Costs ----------

    // The Sand Cats' trading posts with their left palace: 5 coins next to someone, 7 alone; patched 4 and 5. Null otherwise.
    private static Cost? SandCatsTradingPostCost(GameState state, PieceKind kind, Faction faction, int hex) =>
        faction != Faction.SandCats || kind != PieceKind.TradingPost || !state[faction].LeftPalaceBuilt ? null
        : new Cost(Workers: 0, Coins: (state.TerraNova.CommunityPatch, OpponentNext(state, faction, hex)) switch
        {
            (true, true) => 4,
            (true, false) => 5,
            (false, true) => 5,
            (false, false) => 7,
        });

    // The coins the community patch gives a faction to begin with, more or fewer than printed.
    public static int PatchedStartingCoins(GameState state, Faction faction) => !state.TerraNova.CommunityPatch ? 0 : faction switch
    {
        Faction.Druids or Faction.Golems or Faction.WaterSprites or Faction.SeaDogs => 1,
        Faction.SunWorshippers or Faction.Leprechauns => -1,
        _ => 0,
    };

    // ---------- Passing ----------

    // What the faction's own abilities bring when it passes (its pass tile has scored).
    private static GameState ScoreTerraNovaPass(GameState state, Faction faction, List<GameEvent> events)
    {
        var player = state[faction];
        switch (faction)
        {
            case Faction.ArcticBeavers: // a spade, spent before their turn ends (or given up); nothing is built with it
            {
                var spade = GainSpades(state with { SpadedHexes = ValueList<int>.Empty, RewardSpades = true, NoPaidSpades = true }, faction, 1, events,
                    source: new PointsArea.Portrait());
                if (SpadeTargets(spade, faction).Count > 0)
                    return spade;
                events.RemoveAt(events.Count - 1); // nowhere for it
                return state;
            }
            case Faction.Golems:
            {
                var tradingPosts = state.Map.Count(piece => piece is { Kind: PieceKind.TradingPost } post && post.Owner == faction);
                return GainVictoryPoints(state, faction, tradingPosts == 0 ? 0 : Math.Max(2, tradingPosts), events,
                    new PointsArea.Portrait(), new PointsArea.Portrait());
            }
            case Faction.Druids when player.LeftPalaceBuilt:
                return GainPower(state, faction, BuildingGroups(state, faction).Count * Config.DruidsPowerPerSettlement, PowerSource.Stronghold, events);
            case Faction.FireSprites when player.RightPalaceBuilt:
            {
                var edge = FinalScoring.OuterEdge(state.Layout);
                foreach (var settlement in BuildingGroups(state, faction).Where(group => group.Any(edge.Contains)))
                    state = GainVictoryPoints(state, faction, Config.FireSpritesVictoryPointsPerEdgeSettlement, events,
                        PalaceArea(state, faction, 1), new PointsArea.OnHex(settlement.First(edge.Contains)));
                return state;
            }
            case Faction.SandCats when player.RightPalaceBuilt:
                foreach (var hex in state.HexesBuiltOnBy(faction).ToList())
                    if (!state.Layout.Neighbours(hex).Any(n => state.HexTerrain[n] == Terrain.River))
                        state = GainVictoryPoints(state, faction, Config.SandCatsVictoryPointsPerDryBuilding, events,
                            PalaceArea(state, faction, 1), new PointsArea.OnHex(hex));
                return state;
            default:
                return state;
        }
    }

    // ---------- Snow Sprites ----------

    // Their right palace: 2 VP for a piece placed (a building or a bridge) with none of its kind of theirs on the map before.
    // The palace scores for itself if it is their first. kind: null for a bridge.
    private static GameState ScoreNewKind(GameState before, GameState after, Faction faction, PieceKind? kind, PointsArea placed, List<GameEvent> events)
    {
        if (faction != Faction.SnowSprites || !after[faction].RightPalaceBuilt)
            return after;
        var already = kind is PieceKind building
            ? before.Map.Any(piece => piece is { } there && there.Owner == faction && there.Kind == building)
            : before.Bridges.Any(bridge => bridge.Owner == faction);
        return already ? after
            : GainVictoryPoints(after, faction, Config.SnowSpritesVictoryPointsPerNewKind, events, PalaceArea(after, faction, 1), placed);
    }

    // ---------- Druids ----------

    private static MoveResult ApplyConvertPowerToVictoryPoints(GameState state, ConvertPowerToVictoryPoints move)
    {
        if (move.Player != Faction.Druids)
            return MoveResult.Rejected(state, "Only the Druids turn power into victory points.");
        if (CheckFreeAction(state, move.Player) is { } refusal)
            return refusal;
        if (!state[move.Player].Power.CanSpend(Config.DruidsPowerPerConversion))
            return MoveResult.Rejected(state, $"The {Name(move.Player)} need {Config.DruidsPowerPerConversion} power in bowl 3 for that.");
        var events = new List<GameEvent>();
        return MoveResult.Ok(ConvertDruidsPowerOnce(state, events), events, MoveResult.NoIssues);
    }

    private static GameState ConvertDruidsPowerOnce(GameState state, List<GameEvent> events)
    {
        var player = state[Faction.Druids];
        return GainVictoryPoints(state.WithPlayer(player with { Power = player.Power.Spend(Config.DruidsPowerPerConversion) }), Faction.Druids,
            Config.DruidsVictoryPointsPerConversion, events, new PointsArea.BowlThree(), new PointsArea.Portrait());
    }

    // At the end of the game: as often as they can (2 VP for 3 power is always more than its coins would score).
    internal static GameState ConvertDruidsPower(GameState state, List<GameEvent> events)
    {
        while (state.IsInGame(Faction.Druids) && state[Faction.Druids].Power.CanSpend(Config.DruidsPowerPerConversion))
            state = ConvertDruidsPowerOnce(state, events);
        return state;
    }

    // ---------- Towns ----------

    // Water Sprites, patched: the town just formed brings their 4 VP or 8 coins.
    private static MoveResult ApplyChooseTownReward(GameState state, ChooseTownReward move)
    {
        if (CheckTurn(state, move.Player) is { } refusal)
            return refusal;
        if (state[move.Player].TownRewardOwed is not int hex)
            return MoveResult.Rejected(state, $"The {Name(move.Player)} have no town reward to choose.");
        var player = state[move.Player] with { TownRewardOwed = null };
        var events = new List<GameEvent>();
        if (!move.Coins)
            return MoveResult.Ok(GainVictoryPoints(state.WithPlayer(player), move.Player, Factions.TownVictoryPoints(move.Player), events,
                new PointsArea.Portrait(), new PointsArea.KeyOn(hex)), events, MoveResult.NoIssues);
        player = player with { Coins = player.Coins + Config.WaterSpritesTownCoins };
        return MoveResult.Ok(state.WithPlayer(player), new CoinGained(move.Player, player.Coins));
    }

    // The faction's towns as they stand: every group of its buildings with a founded town in it (what has been joined to it
    // since, too), those a key on a river hex holds together (the Sea Dogs) as one.
    internal static List<List<int>> Towns(GameState state, Faction faction)
    {
        var towns = BuildingGroups(state, faction).Where(group => group.Any(state[faction].TownHexes.Contains)).ToList();
        foreach (var key in state.PlacedKeys.Where(key => key.Owner == faction && state.HexTerrain[key.Hex] == Terrain.River))
        {
            var around = state.Layout.Neighbours(key.Hex).ToHashSet();
            var joined = towns.Where(town => town.Any(around.Contains)).ToList();
            towns = towns.Except(joined).Append(joined.SelectMany(town => town).ToList()).ToList();
        }
        return towns;
    }
}
