using Core;

namespace GameConvert;

// Snellman's names for Terra Mystica's pieces, and Core's. Matched by what each tile does (state.bonus_tiles,
// state.favors, state.towns, state.actions and state.score_tiles describe them).
public static class SnellmanTables
{
    // SCOREn, BONn, FAVn, TWn, ACTn → Core id: the n-th entry (n from 1).
    private static readonly int[] RoundTileIds = { 4, 5, 2, 0, 1, 3, 6, 7, 8 };
    private static readonly int[] PassTileIds = { 1, 8, 0, 5, 3, 4, 2, 6, 7, 9 };
    private static readonly int[] FavourIds = { 2, 5, 8, 11, 1, 4, 7, 10, 0, 3, 6, 9 };
    private static readonly int[] KeyTileIds = { 4, 2, 0, 3, 1, 7, 5, 6 };
    private static readonly int[] PowerActionIds = { 0, 1, 3, 2, 4, 5 };

    public static int RoundTile(int n) => Look(RoundTileIds, n, "SCORE");
    public static int PassTile(int n) => Look(PassTileIds, n, "BON");
    public static int Favour(int n) => Look(FavourIds, n, "FAV");
    public static int KeyTile(int n) => Look(KeyTileIds, n, "TW");
    public static int PowerAction(int n) => Look(PowerActionIds, n, "ACT");

    // Terrains go by their colour ("x": river).
    public static Terrain ToTerrain(string colour) => colour.Trim().ToLowerInvariant() switch
    {
        "red" => Terrain.Wasteland,
        "yellow" => Terrain.Desert,
        "brown" => Terrain.Plains,
        "black" => Terrain.Swamp,
        "blue" => Terrain.Lake,
        "green" => Terrain.Forest,
        "gray" or "grey" => Terrain.Mountain,
        "ice" => Terrain.Ice,
        "volcano" => Terrain.Volcano,
        "x" or "white" => Terrain.River,
        _ => throw new InvalidDataException($"Unknown terrain colour \"{colour}\"."),
    };

    public static PieceKind ToBuilding(string text) => text.ToLowerInvariant() switch
    {
        "d" => PieceKind.Dwelling,
        "tp" => PieceKind.TradingPost,
        "te" => PieceKind.Temple,
        "sh" => PieceKind.Stronghold,
        "sa" => PieceKind.Sanctuary,
        _ => throw new InvalidDataException($"Unknown building \"{text}\"."),
    };

    public static Track ToTrack(string text) => Enum.TryParse<Track>(text, ignoreCase: true, out var track) ? track
        : throw new InvalidDataException($"Unknown cult \"{text}\".");

    public static Faction ToFaction(string name) => Enum.TryParse<Faction>(name, ignoreCase: true, out var faction) ? faction
        : throw new InvalidDataException($"Unknown faction \"{name}\".");

    // "Added final scoring tile: connected-distance".
    public static FinalScoringTile ToFinalScoring(string name) => name switch
    {
        "connected-distance" => FinalScoringTile.Distance,
        "connected-sa-sh-distance" => FinalScoringTile.StrongholdSanctuary,
        "connected-clusters" => FinalScoringTile.Clusters,
        "building-on-edge" => FinalScoringTile.Edges,
        _ => throw new InvalidDataException($"Unknown final scoring tile \"{name}\"."),
    };

    private static int Look(int[] table, int n, string what) =>
        n >= 1 && n <= table.Length ? table[n - 1] : throw new InvalidDataException($"Unknown tile {what}{n}.");
}
