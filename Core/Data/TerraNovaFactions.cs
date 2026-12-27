using System.Collections.Immutable;

namespace Core;

// What is printed on Terra Nova's faction boards. They differ from each other only in their incomes, the Sun Worshippers'
// starting coins and houses, and their abilities (which the rules apply where they happen).
internal static class TerraNovaFactions
{
    private static readonly Income None = default;
    private static Income C(int coins) => new(Coins: coins, Workers: 0, Priests: 0, Power: 0);
    private static Income P(int power) => new(Coins: 0, Workers: 0, Priests: 0, Power: power);

    // The usual income under the eight houses.
    private static readonly ImmutableArray<Income> UsualHouses = Slots(C(3), C(3), C(3), C(2), P(2), C(1), P(1), None);

    private static ImmutableArray<Income> Slots(params Income[] incomes) => ImmutableArray.Create(incomes);

    // houses, tradingPosts: the income under each slot, left to right. leftPalace: the left palace's income.
    private static FactionDefinition Board(string name, Terrain home, ImmutableArray<Income> houses,
        ImmutableArray<Income> tradingPosts, Income leftPalace) => new(name, home, Terrains.ColourOf(home))
    {
        Game = GameKind.TerraNova,
        StartingCoins = 7,
        StartingWorkers = 0,
        StartingPower = new(2, 2, 4),
        ShippingUpgradeCost = new(Coins: 8, Workers: 0),
        MaxSpadeUpgrades = 0,
        SpadeCoins = 6,
        BaseIncome = C(2),
        DwellingCost = new(Coins: 4, Workers: 0),
        DwellingIncome = houses,
        TradingPostCost = new(Coins: 7, Workers: 0),
        LonelyTradingPostCoins = 3,
        TradingPostIncome = tradingPosts,
        StrongholdCost = new(Coins: 14, Workers: 0),
        StrongholdIncome = leftPalace,
    };

    // CoinsAndPower: (coins, power) under each trading post.
    public static readonly ImmutableDictionary<Faction, FactionDefinition> All = new Dictionary<Faction, FactionDefinition>
    {
        [Faction.WaterSprites] = Board("Water Sprites", Terrain.Lake,
            Slots(C(3), C(3), C(3), None, P(2), C(1), P(1), None),
            FactionDefinition.CoinsAndPower((2, 1), (3, 1), (2, 1), (2, 1)), P(2)) with { TownVictoryPoints = 4, LeftPalaceAction = BonusAction.BuildOnHomeTerrain, RightPalaceTownsAtSix = true },
        [Faction.SeaDogs] = Board("Sea Dogs", Terrain.Lake, UsualHouses,
            FactionDefinition.CoinsAndPower((2, 1), (2, 1), (2, 1), (2, 1)), P(4)) with { RightPalaceAction = BonusAction.FreeTradingPost },
        [Faction.Leprechauns] = Board("Leprechauns", Terrain.Swamp,
            Slots(C(3), C(3), C(3), C(3), P(3), C(2), P(2), None),
            FactionDefinition.CoinsAndPower((2, 1), (2, 1), (3, 2), (3, 2)), C(5) + P(2)) with { RightPalaceTownsAtSix = true },
        [Faction.Inventors] = Board("Inventors", Terrain.Swamp,
            Slots(C(3), C(2), C(2), C(2), P(2), C(1), P(1), None),
            FactionDefinition.CoinsAndPower((2, 1), (2, 1), (1, 1), (1, 1)), P(2)) with { LeftPalaceAction = BonusAction.PowerTradingPost },
        [Faction.Faeries] = Board("Faeries", Terrain.Forest, UsualHouses,
            FactionDefinition.CoinsAndPower((3, 2), (3, 2), (3, 1), (3, 1)), C(2) + P(3)) with { BaseIncome = C(2) + P(2), LeftPalaceAction = BonusAction.PowerSpade, RightPalaceTownsAtSix = true },
        [Faction.Druids] = Board("Druids", Terrain.Forest, UsualHouses,
            FactionDefinition.CoinsAndPower((3, 1), (3, 1), (2, 1), (2, 1)), P(4)),
        [Faction.Golems] = Board("Golems", Terrain.Wasteland,
            Slots(C(3), C(2), C(2), C(2), P(2), C(1), P(1), None),
            FactionDefinition.CoinsAndPower((2, 1), (2, 1), (2, 1), (2, 1)), P(4)) with { RightPalaceTownsAtSix = true },
        [Faction.FireSprites] = Board("Fire Sprites", Terrain.Wasteland, UsualHouses,
            FactionDefinition.CoinsAndPower((2, 2), (2, 2), (2, 1), (2, 1)), P(4)),
        [Faction.SunWorshippers] = Board("Sun Worshippers", Terrain.Desert, UsualHouses,
            FactionDefinition.CoinsAndPower((2, 2), (2, 2), (2, 1), (2, 1)), P(2)) with { StartingCoins = 5, StartingDwellings = 3, LeftPalaceAction = BonusAction.Sandstorm, RightPalaceTownsAtSix = true },
        [Faction.SandCats] = Board("Sand Cats", Terrain.Desert,
            Slots(C(3), C(3), None, C(2), P(2), C(1), P(1), None),
            FactionDefinition.CoinsAndPower((2, 2), (2, 2), (2, 1), (3, 1)), P(2)),
        // The community expansion's snow factions, only one of them in a game (FactionKind.Ice).
        [Faction.ArcticBeavers] = Board("Arctic Beavers", Terrain.Ice,
            Slots(C(3), C(2), C(2), C(2), P(1), C(1), P(1), None),
            FactionDefinition.CoinsAndPower((2, 1), (2, 3), (2, 1), (2, 3)), P(5)) with { Kind = FactionKind.Ice, StartingPower = new(1, 4, 3), LeftPalaceAction = BonusAction.FreeBridge },
        [Faction.SnowSprites] = Board("Snow Sprites", Terrain.Ice,
            Slots(C(3), C(3), C(2), C(2), P(2), C(2), P(1), C(3)),
            FactionDefinition.CoinsAndPower((2, 1), (2, 1), (2, 1), (2, 1)), P(2)) with { Kind = FactionKind.Ice },
    }.ToImmutableDictionary();
}
