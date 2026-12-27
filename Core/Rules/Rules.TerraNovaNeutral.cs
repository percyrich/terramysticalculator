namespace Core;

// Terra Nova's variants for two players (TerraNovaOptions.Variant): neutral houses on the marked hexes, one colour's in the
// Planner variant, any unplayed colour's in the Lucky Digger. They stand in the way and count as somebody else's building
// for a trading post's price; placing one sets nothing off. The app draws nothing at random: whoever records the game places
// what was placed at the table. They are kept with the neutral opponent's pieces (GameState.Neutral).
public static partial class Rules
{
    // ---------- The marked hexes ----------

    // A custom map for a two-player variant needs exactly four marked hexes of each terrain; any other has none.
    private static MoveResult? CheckNeutralMarks(GameState state, MapDefinition map, ValueList<int>? marks)
    {
        if (state.TerraNova.Variant == TwoPlayerVariant.None)
            return marks is { Count: > 0 } ? MoveResult.Rejected(state, "Hexes are marked for neutral houses only in the two-player variants.") : null;
        var marked = marks ?? ValueList<int>.Empty;
        if (marked.Any(hex => !map.Layout.Contains(hex)) || marked.Distinct().Count() != marked.Count)
            return MoveResult.Rejected(state, "Those are not hexes of the map.");
        return NeutralMarkProblem(map.HexTerrain, marked) is string problem ? MoveResult.Rejected(state, problem) : null;
    }

    // What is still wrong with these marks (null: nothing), for the custom map screen.
    public static string? NeutralMarkProblem(IReadOnlyList<Terrain> terrain, IEnumerable<int> marks)
    {
        var counts = marks.GroupBy(hex => terrain[hex]).ToDictionary(group => group.Key, group => group.Count());
        if (counts.ContainsKey(Terrain.River))
            return "Neutral houses can't be marked on rivers.";
        var wrong = Rulesets.TerraNova.Wheel.Where(home => counts.GetValueOrDefault(home) != Config.TerraNovaNeutralMarksPerTerrain).ToList();
        return wrong.Count == 0 ? null
            : $"Mark exactly {Config.TerraNovaNeutralMarksPerTerrain} hexes of each terrain for neutral houses: "
                + string.Join(", ", wrong.Select(home => $"{home} has {counts.GetValueOrDefault(home)}")) + ".";
    }

    // marks: null for the standard map's own.
    private static GameState WithNeutralMarks(GameState state, ValueList<int>? marks) => state.TerraNova.Variant == TwoPlayerVariant.None
        ? state
        : state with { NeutralMarks = new((marks ?? Maps.TerraNovaNeutralMarks).OrderBy(hex => hex).Select(hex => new NeutralMark(hex, state.HexTerrain[hex]))) };

    // The marked hexes a neutral house could still go on: empty, and never transformed.
    private static IEnumerable<NeutralMark> FreeMarks(GameState state) =>
        (state.NeutralMarks ?? ValueList<NeutralMark>.Empty).Where(mark => !state.IsOccupied(mark.Hex) && state.HexTerrain[mark.Hex] == mark.Terrain);

    // Where the neutral house being placed now may go (for the view too); empty when none is.
    public static ValueList<int> NeutralHouseHexes(GameState state) => state.Phase switch
    {
        Phase.ChoosingNeutralHouses => new(FreeMarks(state).Where(mark => state.NeutralTerrain is null || mark.Terrain == state.NeutralTerrain).Select(mark => mark.Hex)),
        Phase.SettingUp => new(FreeMarks(state).Where(mark => state.NeutralTerrain is Terrain neutral ? mark.Terrain == neutral
            : !state.TakenTerrains().Contains(mark.Terrain)).Select(mark => mark.Hex)),
        Phase.PlacingNeutralHouses => new(FreeMarks(state).Where(mark => DrawableTerrains(state).Contains(mark.Terrain)).Select(mark => mark.Hex)),
        _ => ValueList<int>.Empty,
    };

    // ---------- Lucky Digger ----------

    // The colours a house could be drawn from now: nobody's, and not the one already drawn before this round.
    private static List<Terrain> DrawableTerrains(GameState state) => state.Ruleset.Wheel
        .Where(terrain => !state.TakenTerrains().Contains(terrain) && !(state.NeutralHousesDrawn ?? ValueList<Terrain>.Empty).Contains(terrain)).ToList();

    // Whether the house drawn could be one with nowhere to go (as many of them as there are such colours).
    public static bool CanDiscardNeutralHouse(GameState state) => state.Phase == Phase.PlacingNeutralHouses
        && DrawableTerrains(state).Count(terrain => FreeMarks(state).All(mark => mark.Terrain != terrain)) > state.NeutralHousesDiscarded;

    // The next round begins, once the variants' neutral houses are down: the Lucky Digger's two before every round's income
    // (skipped when no unplayed colour has a marked hex free); the Planner's other two after round 3, wherever their hexes
    // are still free, so without asking.
    private static GameState BeginRoundAfterNeutrals(GameState state, List<GameEvent> events, List<Issue> warnings)
    {
        if (state.TerraNova.Variant == TwoPlayerVariant.LuckyDigger)
        {
            var placing = state with { Phase = Phase.PlacingNeutralHouses, ActivePlayer = null, NeutralHousesDrawn = ValueList<Terrain>.Empty, NeutralHousesDiscarded = 0 };
            return NeutralHouseHexes(placing).Count > 0 ? placing : BeginRound(state, events, warnings);
        }
        if (state.TerraNova.Variant == TwoPlayerVariant.Planner && state.Round == Config.TerraNovaPlannerRound)
        {
            var hexes = new ValueList<int>(FreeMarks(state).Where(mark => mark.Terrain == state.NeutralTerrain).Select(mark => mark.Hex));
            if (hexes.Count > 0)
            {
                state = state with { Neutral = state.Neutrals with { Hexes = new(state.Neutrals.Hexes.Concat(hexes)) } };
                events.Add(new NeutralHousesPlaced(hexes));
            }
        }
        return BeginRound(state, events, warnings);
    }

    // Two houses placed or discarded, or nowhere left for another: on to the round.
    private static MoveResult AfterNeutralHouse(GameState state)
    {
        var events = new List<GameEvent>();
        var warnings = new List<Issue>();
        var drawn = (state.NeutralHousesDrawn?.Count ?? 0) + state.NeutralHousesDiscarded;
        return drawn >= Config.TerraNovaNeutralHouses || NeutralHouseHexes(state).Count == 0
            ? MoveResult.Ok(BeginRound(state with { NeutralHousesDrawn = null, NeutralHousesDiscarded = 0 }, events, warnings), events, warnings)
            : MoveResult.Ok(state);
    }

    // ---------- The moves ----------

    private static MoveResult ApplyPlaceNeutralHouse(GameState state, PlaceNeutralHouse move)
    {
        if (state.Phase is not (Phase.ChoosingNeutralHouses or Phase.PlacingNeutralHouses))
            return MoveResult.Rejected(state, "Neutral houses are not being placed now.");
        if (!NeutralHouseHexes(state).Contains(move.Hex))
            return MoveResult.Rejected(state, FreeMarks(state).FirstOrDefault(mark => mark.Hex == move.Hex) is { Terrain: var other } mark && mark != default
                ? state.Phase == Phase.ChoosingNeutralHouses ? $"The neutral colour is {state.NeutralTerrain}: both houses go on it."
                    : state.TakenTerrains().Contains(other) ? $"{other} is a player's colour: neutral houses are the other colours'."
                    : $"A neutral house on {other} has already been placed before this round: the other is another colour's."
                : "A neutral house goes on an empty marked hex.");
        var terrain = state.HexTerrain[move.Hex];
        var next = state with { Neutral = state.Neutrals with { Hexes = state.Neutrals.Hexes.Add(move.Hex) } };
        if (state.Phase == Phase.PlacingNeutralHouses)
            return AfterNeutralHouse(next with { NeutralHousesDrawn = (state.NeutralHousesDrawn ?? ValueList<Terrain>.Empty).Add(terrain) });
        next = next with { NeutralTerrain = terrain };
        return MoveResult.Ok(next.Neutrals.Hexes.Count == Config.TerraNovaNeutralHouses ? next with { Phase = Phase.ChoosingFactions } : next);
    }

    private static MoveResult ApplyDiscardNeutralHouse(GameState state)
    {
        if (state.Phase != Phase.PlacingNeutralHouses)
            return MoveResult.Rejected(state, "Neutral houses are not being placed now.");
        if (!CanDiscardNeutralHouse(state))
            return MoveResult.Rejected(state, "Every colour that could be drawn has a marked hex free: place the house.");
        return AfterNeutralHouse(state with { NeutralHousesDiscarded = state.NeutralHousesDiscarded + 1 });
    }
}
