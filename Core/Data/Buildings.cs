namespace Core;

// Fixed facts about each kind of building, so rules can treat every building kind the same way.
public static class Buildings
{
    // Every building kind, in the order the banks are listed.
    public static readonly PieceKind[] All =
    {
        PieceKind.Dwelling, PieceKind.TradingPost, PieceKind.Temple, PieceKind.Stronghold, PieceKind.Sanctuary,
    };

    // How many of this kind the faction has (0: the kind is not in its game).
    public static int PerPlayer(Faction faction, PieceKind kind) =>
        Factions.RulesetOf(faction).BuildingsPerPlayer.GetValueOrDefault(kind);

    // The building an upgrade to this kind replaces on the map.
    // Null for a dwelling, which is built on an empty hex rather than by upgrading.
    public static PieceKind? UpgradedFrom(PieceKind kind) => kind switch
    {
        PieceKind.TradingPost => PieceKind.Dwelling,
        PieceKind.Temple      => PieceKind.TradingPost,
        PieceKind.Stronghold  => PieceKind.TradingPost,
        PieceKind.Sanctuary   => PieceKind.Temple,
        _ => null,
    };

    public static bool IsUpgrade(PieceKind kind) => UpgradedFrom(kind) is not null;

    // Every kind an existing building of this kind can be upgraded to (a trading post has two choices).
    public static IEnumerable<PieceKind> UpgradesOf(PieceKind kind) => All.Where(to => UpgradedFrom(to) == kind);

    // For messages: "trading post", "temple", ... In Terra Nova a dwelling is a house and a stronghold a palace.
    public static string Noun(PieceKind kind, GameKind game = GameKind.TerraMystica) => kind switch
    {
        PieceKind.Dwelling when game == GameKind.TerraNova => "house",
        PieceKind.Stronghold when game == GameKind.TerraNova => "palace",
        PieceKind.TradingPost => "trading post",
        PieceKind.Landscape => "special landscape",
        _ => kind.ToString().ToLowerInvariant(),
    };

    // A message or log line written for Terra Mystica in Terra Nova's words: a dwelling is a house, a stronghold a palace.
    public static string InTerraNovaWords(string text) => text
        .Replace("dwelling", "house").Replace("Dwelling", "House").Replace("stronghold", "palace").Replace("Stronghold", "Palace") is var words
        ? IceWord.Replace(words, "Snow") : words; // the snow factions' terrain
    private static readonly System.Text.RegularExpressions.Regex IceWord = new(@"\bIce\b", System.Text.RegularExpressions.RegexOptions.Compiled);
}
