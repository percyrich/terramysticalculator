using System.Collections.Immutable;

namespace Core;

// What differs from one game of the family to another before any faction, tile or map is looked at: how long the game
// is, how many can play, the terrain wheel, how many pieces everyone has. The rules read these from the game being
// played (GameState.Ruleset), or from the game a faction belongs to (Factions.RulesetOf), never straight from Config.
public sealed record Ruleset
{
    public required GameKind Game { get; init; }
    public required string Name { get; init; }                 // for the log

    public required int Rounds { get; init; }
    public required int MinPlayers { get; init; }              // outside Calculator
    public required int MaxPlayers { get; init; }
    public required int StartingVictoryPoints { get; init; }   // received with the starting coins

    // The terrains spades can make, in the wheel's order: one spade moves a hex one step round it.
    public required ImmutableArray<Terrain> Wheel { get; init; }

    // Whether power tokens may be burned (one in bowl 2 given up to move another to bowl 3).
    public required bool BurningAllowed { get; init; }

    // Whether each faction's starting VP can be changed before the starting buildings (auctions): a step of its own.
    public required bool StartingVictoryPointsStep { get; init; }

    // Whether every player has key tokens of their own, one of each kind (PlayerState.PersonalKeys), instead of the
    // bank all players take them from.
    public required bool PersonalKeys { get; init; }

    public required int PriestsPerPlayer { get; init; }        // 0: no priests in the game

    // How many of each building kind every player has; a kind left out is not in the game.
    public required ImmutableDictionary<PieceKind, int> BuildingsPerPlayer { get; init; }

    // Final scoring: VP for the largest / second / third largest network (Fire & Ice's final scoring tile: the same).
    public required ImmutableArray<int> NetworkPlacePoints { get; init; }

    // Setup: the fewest and most pass tiles, as many as the fewest and most players need.
    public int FewestPassTiles => MinPlayers + Config.ExtraPassTiles;
    public int MostPassTiles => MaxPlayers + Config.ExtraPassTiles;
}

// Every game's ruleset.
public static class Rulesets
{
    public static readonly Ruleset TerraMystica = new()
    {
        Game = GameKind.TerraMystica,
        Name = "Terra Mystica",
        Rounds = Config.Rounds,
        MinPlayers = Config.MinPlayers,
        MaxPlayers = Config.MaxPlayers,
        StartingVictoryPoints = Config.StartingVictoryPoints,
        Wheel = Terrains.Wheel,
        BurningAllowed = true,
        StartingVictoryPointsStep = true,
        PersonalKeys = false,
        PriestsPerPlayer = Config.PriestsPerPlayer,
        BuildingsPerPlayer = new Dictionary<PieceKind, int>
        {
            [PieceKind.Dwelling] = Config.DwellingsPerPlayer,
            [PieceKind.TradingPost] = Config.TradingPostsPerPlayer,
            [PieceKind.Temple] = Config.TemplesPerPlayer,
            [PieceKind.Stronghold] = Config.StrongholdsPerPlayer,
            [PieceKind.Sanctuary] = Config.SanctuariesPerPlayer,
        }.ToImmutableDictionary(),
        NetworkPlacePoints = ImmutableArray.Create(18, 12, 6),
    };

    // Terra Nova: no workers, priests, tracks, favours or spade upgrades; a palace is a Stronghold (Buildings.Noun).
    public static readonly Ruleset TerraNova = new()
    {
        Game = GameKind.TerraNova,
        Name = "Terra Nova",
        Rounds = 5,
        MinPlayers = 2,
        MaxPlayers = 4,
        StartingVictoryPoints = 0,
        Wheel = ImmutableArray.Create(Terrain.Wasteland, Terrain.Desert, Terrain.Swamp, Terrain.Lake, Terrain.Forest),
        BurningAllowed = false,
        StartingVictoryPointsStep = false,
        PersonalKeys = true,
        PriestsPerPlayer = 0,
        BuildingsPerPlayer = new Dictionary<PieceKind, int>
        {
            [PieceKind.Dwelling] = 8,
            [PieceKind.TradingPost] = 4,
            [PieceKind.Stronghold] = 2,
        }.ToImmutableDictionary(),
        NetworkPlacePoints = ImmutableArray.Create(12, 8, 4),
    };

    public static Ruleset Of(GameKind game) => game switch
    {
        GameKind.TerraMystica => TerraMystica,
        GameKind.TerraNova => TerraNova,
        _ => throw new ArgumentOutOfRangeException(nameof(game), game, "This game has no ruleset."),
    };
}
