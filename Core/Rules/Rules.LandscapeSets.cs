namespace Core;

// The landscape sets (LandscapeSets): what they add round the moves that join a faction and place or set up its
// landscape. Each wraps the move's own rules (ApplyAddPlayer, ApplyPlaceLandscape, ApplyEditLandscape), which know
// nothing of the sets beyond the names and prerequisites they read through LandscapeSets.
public static partial class Rules
{
    // A faction joins with its landscape idea: required (1 to the number of ideas) for a fan faction with a choice in
    // this game; none for any other (a fan faction with a single idea gets it).
    private static MoveResult ApplyAddPlayerWithLandscape(GameState state, AddPlayer move)
    {
        var joined = ApplyAddPlayer(state, move);
        if (!joined.Accepted)
            return joined;
        var faction = move.Faction;
        var ideas = LandscapeSets.Ideas(state, faction);
        if (ideas.Count > 1 && (move.LandscapeIdea < 1 || move.LandscapeIdea > ideas.Count))
            return MoveResult.Rejected(state, $"The {Name(faction)} must choose one of their {ideas.Count} landscapes as they join.");
        if (ideas.Count <= 1 && move.LandscapeIdea != 0)
            return MoveResult.Rejected(state, $"The {Name(faction)} have no landscape to choose in this game.");
        if (ideas.Count == 0)
            return joined;
        var idea = ideas.Count == 1 ? 1 : move.LandscapeIdea;
        return joined with { State = joined.State.WithPlayer(joined.State[faction] with { LandscapeIdea = idea }) };
    }

    // A landscape placed: the faction must have one in this game, and only a two-sided one goes side B up. The side
    // stays with the faction once it is on the map.
    private static MoveResult ApplyPlaceLandscapeInSet(GameState state, PlaceLandscape move)
    {
        if (state.Options.Landscapes && state.IsInGame(move.Player) && CheckSetLandscape(state, move.Player, move.Side) is { } refusal)
            return refusal;
        if (GlimmeringPool(state, move) is { } pool) // Nafghar's Glimmering Pool: the Wisps' own ways to lay it
            return pool;
        if (DriftIceBoosts(state, move.Player)) // Nafghar's Drift Ice: shipping +1 for its own transform
        {
            var boosted = WithSide(ApplyPlaceLandscape(state with { DriftIceBoost = true }, move), move.Player, move.Side);
            return boosted.Accepted ? boosted with { State = boosted.State with { DriftIceBoost = false } } : boosted; // (a refusal keeps nothing)
        }
        return WithSide(ApplyPlaceLandscape(state, move), move.Player, move.Side);
    }

    // Setup: the same for a landscape put on the map directly.
    private static MoveResult ApplyEditLandscapeInSet(GameState state, EditLandscape move)
    {
        if (state.Options.Landscapes && state.IsInGame(move.Player) && CheckSetLandscape(state, move.Player, move.Side) is { } refusal)
            return refusal;
        return move.Hex is null ? ApplyEditLandscape(state, move) : WithSide(ApplyEditLandscape(state, move), move.Player, move.Side);
    }

    // Setup: the fan faction's idea changed.
    private static MoveResult ApplyEditLandscapeIdea(GameState state, EditLandscapeIdea move)
    {
        var faction = move.Player;
        if (CheckEditing(state, faction) is { } refusal)
            return refusal;
        var ideas = LandscapeSets.Ideas(state, faction);
        if (ideas.Count <= 1)
            return MoveResult.Rejected(state, $"The {Name(faction)} have no landscape to choose in this game.");
        if (move.Idea < 1 || move.Idea > ideas.Count)
            return MoveResult.Rejected(state, $"The {Name(faction)} have {ideas.Count} landscapes to choose from.");
        if (move.Idea == state[faction].LandscapeIdea)
            return MoveResult.Rejected(state, $"The {Name(faction)} already play with their {ideas[move.Idea - 1].Name}.");
        var side = ideas[move.Idea - 1].TwoSided ? state[faction].LandscapeSide : LandscapeSide.A;
        return Edited(state.WithPlayer(state[faction] with { LandscapeIdea = move.Idea, LandscapeSide = side }));
    }

    // Why this faction can't place a landscape with this side up in this game, or null.
    private static MoveResult? CheckSetLandscape(GameState state, Faction faction, LandscapeSide side)
    {
        if (!LandscapeSets.HasOne(state, faction))
            return MoveResult.Rejected(state, $"The {Name(faction)} have no special landscape in this game.");
        if (side == LandscapeSide.B && !LandscapeSets.IsTwoSided(state, faction))
            return MoveResult.Rejected(state, $"The {Name(faction)}' {LandscapeSets.Name(state, faction)} has only one side.");
        return null;
    }

    // An accepted move that put the landscape on the map: the side it went with.
    private static MoveResult WithSide(MoveResult result, Faction faction, LandscapeSide side) =>
        result.Accepted && result.State.IsInGame(faction) && result.State.HasLandscape(faction)
            ? result with { State = result.State.WithPlayer(result.State[faction] with { LandscapeSide = side }) }
            : result;
}
