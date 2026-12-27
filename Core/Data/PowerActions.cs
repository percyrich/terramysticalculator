using System.Collections.Immutable;

namespace Core;

// One of the special power actions: spend power from bowl 3 (burning first if needed) for a benefit.
// Each can be taken by only one player per round, as that player's action.
public sealed record PowerActionDefinition(int Cost)
{
    public GameKind Game { get; init; } = GameKind.TerraMystica; // the game it belongs to
    public Income Income { get; init; }
    public int Spades { get; init; }   // free spades, spent at once (a dwelling may be built, paid as normal)
    public bool NoPaidSpades { get; init; } // no more spades may be bought to go with the free ones
    public int Bridges { get; init; }  // bridges to place at once
    public bool ShippingUpgrade { get; init; } // a free shipping upgrade, scoring as a paid one
    // A building for free: a dwelling on any empty hex of home terrain, in range or not; or an upgrade to this kind.
    public PieceKind? FreeBuilding { get; init; }
    public bool NotInTwoPlayerVariants { get; init; } // Terra Nova: missing from the board for the two-player variants
    public bool CommunityExpansion { get; init; } // Terra Nova: only with the community expansion (TerraNovaOptions)
}

public static class PowerActions
{
    private static PowerActionDefinition TerraNova(int cost) => new(cost) { Game = GameKind.TerraNova };

    // Indexed by action id. New ones go at the end (saves hold the ids).
    public static readonly ImmutableArray<PowerActionDefinition> All = ImmutableArray.Create(
        new PowerActionDefinition(3) { Bridges = 1 },
        new PowerActionDefinition(3) { Income = new Income(0, 0, 1, 0) },
        new PowerActionDefinition(4) { Income = new Income(7, 0, 0, 0) },
        new PowerActionDefinition(4) { Income = new Income(0, 2, 0, 0) },
        new PowerActionDefinition(4) { Spades = 1 },
        new PowerActionDefinition(6) { Spades = 2 },

        // Terra Nova.
        TerraNova(3) with { Bridges = 1 },
        TerraNova(4) with { Bridges = 1, NotInTwoPlayerVariants = true },
        TerraNova(4) with { ShippingUpgrade = true },
        TerraNova(4) with { Income = new Income(7, 0, 0, 0) },
        TerraNova(4) with { Spades = 1 },
        TerraNova(6) with { Spades = 2, NoPaidSpades = true },
        // Terra Nova's community expansion.
        TerraNova(4) with { FreeBuilding = PieceKind.Dwelling, CommunityExpansion = true },
        TerraNova(4) with { FreeBuilding = PieceKind.TradingPost, CommunityExpansion = true },
        TerraNova(7) with { FreeBuilding = PieceKind.Stronghold, CommunityExpansion = true });

    public static int Count => All.Length;

    // The actions of one game, by id.
    public static ImmutableArray<int> For(GameKind game) =>
        Enumerable.Range(0, Count).Where(id => All[id].Game == game).ToImmutableArray();

    public static string Describe(int id)
    {
        var action = All[id];
        var gain = action.Bridges > 0 ? "1 bridge"
            : action.ShippingUpgrade ? "shipping upgrade"
            : action.FreeBuilding is PieceKind kind ? $"free {Buildings.Noun(kind, action.Game)}"
            : action.Spades > 0 ? $"{action.Spades} spade{(action.Spades == 1 ? "" : "s")}"
            : action.Income.ToString();
        return $"{action.Cost} power: {gain}";
    }
}
