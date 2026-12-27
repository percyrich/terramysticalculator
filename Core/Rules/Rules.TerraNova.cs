namespace Core;

// Terra Nova: what only it does. (What it shares with Terra Mystica is in the other files, which read the numbers from
// GameState.Ruleset.)
public static partial class Rules
{
    // ---------- Setup ----------

    // Terra Nova chosen, with these options.
    private static MoveResult ChooseTerraNova(GameState state, GameOptions options)
    {
        if (options.Calculator && options.TerraNova is { Variant: not TwoPlayerVariant.None })
            return MoveResult.Rejected(state, "The two-player variants need two factions: Calculator plays one.");
        if (options.SetUpInProgress && options.StartingMode == PlayMode.Free && !options.Calculator)
            return MoveResult.Rejected(state, "A game in progress is set up for Strict or Lenient play, not Free.");
        return MoveResult.Ok(state with
        {
            Game = GameKind.TerraNova, Phase = Phase.ChoosingMap, ChosenOptions = options.ForTerraNova(),
            Mode = options.Calculator ? PlayMode.Free : options.StartingMode, // Calculator: always Free
            KeyBank = KeyTiles.FullBank(miniExpansion: false, GameKind.TerraNova), // empty: everyone has their own
        });
    }

    // Once the round tiles are confirmed. With the community expansion the endgame scoring and the power actions are
    // chosen; without it there is only what is printed, so they are set and the pass tiles come next.
    private static GameState AfterTerraNovaRoundTiles(GameState state) => state.TerraNova.CommunityExpansion
        ? state with { Phase = Phase.ChoosingEndgameScoring }
        : state with
        {
            Phase = Phase.ChoosingPassTiles,
            EndgameScoring = Core.EndgameScoring.LargestNetwork,
            ChosenPowerActions = PrintedPowerActions(state.TerraNova.Variant),
        };

    // The power actions printed on the board: the one for 2 to 4 players, or the one for the two-player variants.
    private static ValueList<int> PrintedPowerActions(TwoPlayerVariant variant) => new(PowerActions.For(GameKind.TerraNova)
        .Where(id => !PowerActions.All[id].CommunityExpansion
            && (variant == TwoPlayerVariant.None || !PowerActions.All[id].NotInTwoPlayerVariants)));

    // How many power actions the board has places for.
    public static int PowerActionPlaces(GameState state) => state.TerraNova.Variant == TwoPlayerVariant.None
        ? Config.TerraNovaPowerActions
        : Config.TerraNovaTwoPlayerVariantPowerActions;

    private static MoveResult ApplyChooseEndgameScoring(GameState state, ChooseEndgameScoring move)
    {
        if (state.Phase != Phase.ChoosingEndgameScoring)
            return MoveResult.Rejected(state, "The endgame scoring is not being chosen now.");
        return MoveResult.Ok(state with { Phase = Phase.ChoosingPowerActions, EndgameScoring = move.Scoring });
    }

    private static MoveResult ApplyChoosePowerAction(GameState state, ChoosePowerAction move)
    {
        if (state.Phase != Phase.ChoosingPowerActions)
            return MoveResult.Rejected(state, "Power actions are not being chosen now.");
        if (!PowerActions.For(GameKind.TerraNova).Contains(move.Action))
            return MoveResult.Rejected(state, "There is no such power action.");
        var chosen = state.ChosenPowerActions ?? ValueList<int>.Empty;
        if (chosen.Contains(move.Action))
            return MoveResult.Rejected(state, "That power action has already been chosen.");
        if (chosen.Count == PowerActionPlaces(state))
            return MoveResult.Rejected(state, $"All {PowerActionPlaces(state)} power actions have been chosen.");
        return MoveResult.Ok(state with { ChosenPowerActions = chosen.Add(move.Action) });
    }

    private static MoveResult ApplyConfirmPowerActions(GameState state)
    {
        if (state.Phase != Phase.ChoosingPowerActions)
            return MoveResult.Rejected(state, "Power actions are not being chosen now.");
        if (state.PowerActionsOnBoard.Count != PowerActionPlaces(state))
            return MoveResult.Rejected(state, $"Choose {PowerActionPlaces(state)} power actions first.");
        return MoveResult.Ok(state with { Phase = Phase.ChoosingPassTiles });
    }

    // ---------- Moves it doesn't have ----------

    // Terra Mystica's moves with workers, priests, tracks or favours are refused before anything is looked at, those that set
    // up a game in progress included. (Its other moves refuse themselves.)
    private static MoveResult? TerraNovaRefusal(GameState state, Move move)
    {
        if (state.Ruleset.Game != GameKind.TerraNova)
            return null;
        return move switch
        {
            PlacePriest or ConvertPowerToWorker or ConvertPowerToPriest or ConvertPriestToWorker or ConvertWorkerToCoin
                or EditGainPriest or EditReturnPriest or EditPlacePriest or EditResource { Resource: Resource.Workers }
                or PlaceNeutralPriest or CalculatorGain { Kind: GainKind.Worker or GainKind.Priest }
                => MoveResult.Rejected(state, "There are no workers or priests in Terra Nova."),
            EditTrack or EditFavour => MoveResult.Rejected(state, "There are no cult tracks or favours in Terra Nova."),
            _ => null,
        };
    }

    // ---------- Power from neighbours' builds ----------

    // Everyone else gains 1 power for each of their buildings next to the hex just built (or upgraded) on, whatever the
    // building; it costs no VP, so nobody is asked.
    private static GameState TerraNovaNeighboursGainPower(GameState state, Faction builder, int hex, List<GameEvent> events)
    {
        foreach (var faction in state.TurnOrder.Where(faction => faction != builder))
        {
            var neighbours = AdjacentHexes(state, faction, hex).Count(next => OwnsBuildingAt(state, faction, next));
            if (neighbours > 0)
                state = GainPower(state, faction, neighbours * Config.TerraNovaPowerPerNeighbour, PowerSource.NeighbouringBuild, events);
        }
        return state;
    }

    // ---------- Between rounds ----------

    // Once everyone has passed, anyone may still turn power into coins before the next round's income. Skipped when nobody
    // has power in bowl 3 to convert.
    private static bool AnyoneCanConvertBetweenRounds(GameState state) =>
        state.Ruleset.Game == GameKind.TerraNova && state.Players.Any(player => player.Power.Bowl3 > 0
            || BurningAllowed(state, player.Faction) && player.Power.CanBurn(1));

    private static MoveResult ApplyFinishConversions(GameState state)
    {
        if (state.Phase != Phase.RoundEndConversions)
            return MoveResult.Rejected(state, "There are no conversions between rounds to finish now.");
        var events = new List<GameEvent>();
        var warnings = new List<Issue>();
        return MoveResult.Ok(BeginRoundAfterNeutrals(state, events, warnings), events, warnings);
    }
}
