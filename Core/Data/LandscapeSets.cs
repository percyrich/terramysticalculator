namespace Core;

// Which special landscapes a game plays with, chosen with the game (GameOptions):
//   LandscapeSet: the base and Fire & Ice factions' landscapes, Official or 더 IKM's revisions (Ikm);
//   FanFactionLandscapes: the fan factions' landscapes, Nafghar's (with both Landscapes and FanFactions only).
// A fan faction with more than one idea picks one as it joins (AddPlayer's LandscapeIdea; PlayerState.LandscapeIdea);
// one with a single idea gets it. A two-sided landscape is placed with a side up (PlaceLandscape's Side;
// PlayerState.LandscapeSide). Landscapes (the official set's names and numbers) and LandscapeTexts (the words) are
// read through here wherever the set matters.
public enum LandscapeSet { Official, Ikm }

public enum LandscapeSide { A, B }

public static class LandscapeSets
{
    public const string IkmName = "더 IKM revisions", NafgharName = "Nafghar";

    // Whether the faction has a special landscape in this game: every base and Fire & Ice faction with the landscapes
    // in; a fan faction only with Nafghar's in, and only if he gave it one.
    public static bool HasOne(GameState state, Faction faction) =>
        state.Options.Landscapes && (!Factions.IsFanFaction(faction) || Ideas(state, faction).Count > 0);

    // The fan faction's landscape ideas in this game (none without Nafghar's, or for a base or Fire & Ice faction).
    public static IReadOnlyList<LandscapeIdea> Ideas(GameState state, Faction faction) =>
        state.Options.Landscapes && state.Options.FanFactionLandscapes ? LandscapeTexts.Nafghar(faction) : Array.Empty<LandscapeIdea>();

    // The idea the fan faction plays with (null: none, or not in the game).
    public static LandscapeIdea? IdeaOf(GameState state, Faction faction)
    {
        var ideas = Ideas(state, faction);
        var idea = state.IsInGame(faction) ? state[faction].LandscapeIdea : 0;
        return idea >= 1 && idea <= ideas.Count ? ideas[idea - 1] : null;
    }

    public static bool IsTwoSided(GameState state, Faction faction) => IdeaOf(state, faction)?.TwoSided == true;

    // The landscape's name in this game.
    public static string Name(GameState state, Faction faction) =>
        Factions.IsFanFaction(faction) ? IdeaOf(state, faction)?.Name ?? "special landscape" : Landscapes.Name(faction);

    // What must stand on the map before it can be placed (null: nothing). Only the official set has prerequisites.
    public static (PieceKind Kind, int Count)? Prerequisite(GameState state, Faction faction) =>
        Factions.IsFanFaction(faction) || state.Options.LandscapeSet != LandscapeSet.Official ? null : Landscapes.Prerequisite(faction);

    // The prerequisite in words ("2 temples", "a stronghold", "nothing").
    public static string PrerequisiteText(GameState state, Faction faction) => Prerequisite(state, faction) is { } needed
        ? needed.Count == 1 ? $"a {Buildings.Noun(needed.Kind)}" : $"{needed.Count} {Buildings.Noun(needed.Kind)}s"
        : "nothing";

    // What a piece on the map counts as for the tiles that score kinds of building: the official Darklings' Camp as a
    // dwelling (Landscapes.CountsAs); in IKM's revisions it doesn't.
    public static PieceKind CountsAs(GameState state, Piece piece) =>
        state.Options.LandscapeSet == LandscapeSet.Ikm ? piece.Kind : Landscapes.CountsAs(piece);

    // Placed on a river hex next to one of the faction's structures (the Coral Reef, the Floating Palace, the Sunken Spire).
    public static bool OnRiver(GameState state, Faction faction) =>
        Factions.IsFanFaction(faction) ? IdeaOf(state, faction)?.OnRiver == true : Landscapes.OnRiver(faction);

    // A river landscape paid for with a spade (the Coral Reef, the Sunken Spire; the Floating Palace takes a priest).
    public static bool OnRiverForASpade(GameState state, Faction faction) =>
        faction == Faction.Mermaids || (Factions.IsFanFaction(faction) && OnRiver(state, faction));

    // The landscape in words for this game (null if the faction has none): a two-sided one with this side up.
    public static LandscapeText? Text(GameState state, Faction faction, LandscapeSide side = LandscapeSide.A)
    {
        if (!HasOne(state, faction))
            return null;
        if (!Factions.IsFanFaction(faction))
            return state.Options.LandscapeSet == LandscapeSet.Ikm ? LandscapeTexts.Ikm(faction) : LandscapeTexts.For(faction);
        return IdeaOf(state, faction) is { } idea ? Text(idea, side) : null;
    }

    // An idea in words (Nafghar's have no prerequisites): a two-sided one with this side up.
    public static LandscapeText Text(LandscapeIdea idea, LandscapeSide side = LandscapeSide.A) => new(
        idea.Name, LandscapeTexts.None, idea.Cost,
        side == LandscapeSide.B && idea.EffectB is string b ? b : idea.Effect,
        Side: idea.TwoSided ? side == LandscapeSide.B ? $"B, {idea.SideB}" : $"A, {idea.SideA}" : null,
        Power: idea.Power == 1 ? null : idea.Power.ToString());

    // ---------- In the log ----------

    // The sets chosen, after "special landscapes": "" for the official set alone, else e.g. " (더 IKM revisions, Nafghar)".
    public static string OptionsNote(GameOptions options)
    {
        var sets = new List<string>();
        if (options.LandscapeSet == LandscapeSet.Ikm)
            sets.Add(IkmName);
        if (options.FanFactionLandscapes)
            sets.Add(NafgharName);
        return sets.Count == 0 ? "" : $" ({string.Join(", ", sets)})";
    }

    // The idea a fan faction chose as it joined, e.g. " (landscape: Stock Exchange)"; "" if there was no choice.
    public static string ChoiceNote(GameState after, Faction faction) =>
        Ideas(after, faction).Count > 1 && IdeaOf(after, faction) is { } idea ? $" (landscape: {idea.Name})" : "";

    // The side a two-sided landscape is placed with, e.g. " (side B, Sad times)"; "" for a one-sided one.
    public static string SideNote(GameState state, Faction faction, LandscapeSide side) =>
        IdeaOf(state, faction) is { TwoSided: true } idea ? $" (side {side}, {(side == LandscapeSide.B ? idea.SideB : idea.SideA)})" : "";
}
