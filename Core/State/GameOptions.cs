using System.Text.Json.Serialization;

namespace Core;

// What a game includes, chosen with the game (ChooseGame); everything by default.
//   VariableTurnOrder: the pass order becomes the next round's turn order. Without it the first to
//     pass starts the next round and the others follow in the same order round the table (the printed base rule).
//   MiniExpansion: the shipping, 11 VP and 2 VP + 2 steps on every track key tokens, the last round tile (VP per
//     temple) and the last pass tile (VP per shipping level) (KeyTileDefinition, RoundTileDefinition and
//     PassTileDefinition.MiniExpansion).
//   FireAndIce: the ice, volcano and variable factions.
//   FinalScoring: Fire & Ice's final scoring tile scored at the end (FinalScoring), if one was chosen (Fire & Ice only).
//   StartingMode: the play mode the game starts in (GameState.Mode); later changes are SetMode moves.
//   SetUpInProgress: a game in progress is recorded (Phase.SettingUp) instead of starting from the beginning; the
//     volcano factions' starting terrain and the turn order are not chosen.
//   Calculator: one faction against a neutral opponent (GameState.Neutral): no turn order; round tiles may be left
//     out (those rounds blank); pass tiles: none chosen puts all in, else at least the usual number; always Free.
//     Without it a game needs at least two factions and exactly the usual number of pass tiles.
//   CalculatorStrict (with Calculator): debt and the Firewalkers' pyro rule are refused as in Strict mode, and the +1
//     panel gives only power; Free play's other freedoms stay (several actions a turn, no power offers).
//   LandscapeSet, FanFactionLandscapes (with Landscapes): which special landscapes, see LandscapeSets.
//   TerraNova: what a Terra Nova game includes (null: only what is printed); null for Terra Mystica, and left out of its
//     saves. Of the options above, Terra Nova has only VariableTurnOrder and StartingMode so far.
public sealed record GameOptions(bool VariableTurnOrder = true, bool MiniExpansion = true, bool FireAndIce = true,
    FinalScoringTile? FinalScoring = null, PlayMode StartingMode = PlayMode.Lenient, bool SetUpInProgress = false,
    bool Calculator = false, bool Landscapes = true, bool FanFactions = false, bool CalculatorStrict = false,
    LandscapeSet LandscapeSet = LandscapeSet.Official, bool FanFactionLandscapes = false,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] TerraNovaOptions? TerraNova = null)
{
    // Everything but the fan factions: the official landscapes.
    public static readonly GameOptions All = new();

    // These options for a game of Terra Nova: everything that is only Terra Mystica's taken out.
    public GameOptions ForTerraNova() => this with
    {
        MiniExpansion = false, FireAndIce = false, FinalScoring = null, Landscapes = false, FanFactions = false,
        LandscapeSet = LandscapeSet.Official, FanFactionLandscapes = false, TerraNova = TerraNova ?? new TerraNovaOptions(),
    };
}

// What a Terra Nova game includes besides what is printed.
//   Variant: a two-player variant: exactly two factions, neutral houses, one power action fewer.
//   CommunityPatch: the community's changes to the factions.
//   CommunityExpansion: the community's round tiles, pass tiles, power actions and endgame scorings can be chosen too.
public sealed record TerraNovaOptions(TwoPlayerVariant Variant = TwoPlayerVariant.None, bool CommunityPatch = false,
    bool CommunityExpansion = false);
