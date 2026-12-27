namespace Core;

// Before round 1, in TM's own order: the game and its options, the map, the round tiles, the pass tiles (their number
// fixes the number of factions), the factions in turn order (the ice and variable factions' starting terrains, the Ice
// Maidens' favour and the Archivists' extra pass tile as each is chosen), then the special terrains (the volcano
// faction's starting terrain, the Changelings' B and C). Starting resources come once the factions are complete; then
// the starting VP, and Start: starting dwellings and the first pass tile picks (Phase.ChoosingGame to PickingPassTiles).
// Nothing chosen is unchosen: Undo takes a choice back.
// (Recording a game already in progress is Rules.EditPosition.cs.)
public static partial class Rules
{
    // ---------- Game ----------

    private static MoveResult ApplyChooseGame(GameState state, ChooseGame move)
    {
        if (state.Phase != Phase.ChoosingGame)
            return MoveResult.Rejected(state, "The game has already been chosen.");
        var options = move.Options ?? GameOptions.All;
        if (move.Game == GameKind.TerraNova)
            return ChooseTerraNova(state, options); // Rules.TerraNova.cs
        if (options.TerraNova is not null)
            return MoveResult.Rejected(state, "The two-player variants, the community patch and the community expansion are Terra Nova's.");
        if (options.FinalScoring is not null && !options.FireAndIce)
            return MoveResult.Rejected(state, "The final scoring tiles are from Fire & Ice, which is not in this game.");
        if (options.FanFactionLandscapes && !(options.FanFactions && options.Landscapes))
            return MoveResult.Rejected(state, "Nafghar's landscapes need both the fan factions and the special landscapes.");
        if (options.SetUpInProgress && options.StartingMode == PlayMode.Free && !options.Calculator)
            return MoveResult.Rejected(state, "A game in progress is set up for Strict or Lenient play, not Free.");
        return MoveResult.Ok(state with
        {
            Game = move.Game, Phase = Phase.ChoosingMap, ChosenOptions = options,
            Mode = options.Calculator ? PlayMode.Free : options.StartingMode, // Calculator: always Free
            KeyBank = KeyTiles.FullBank(options.MiniExpansion, move.Game),
        });
    }

    // ---------- Map, round tiles ----------

    private static MoveResult ApplyChooseMap(GameState state, ChooseMap move)
    {
        if (state.Phase != Phase.ChoosingMap)
            return MoveResult.Rejected(state, "The map is not being chosen now.");

        if (move.Map == MapId.Custom)
            return MoveResult.Rejected(state, "A custom map is made in the custom map editor.");
        if (!Maps.PremadeFor(state.Ruleset.Game).Contains(move.Map))
            return MoveResult.Rejected(state, "That map is from another game.");
        return MoveResult.Ok(WithNeutralMarks(WithMap(state, move.Map, Maps.ById(move.Map)), marks: null)); // (Rules.TerraNovaNeutral.cs)
    }

    private static MoveResult ApplyChooseCustomMap(GameState state, ChooseCustomMap move)
    {
        if (state.Phase != Phase.ChoosingMap)
            return MoveResult.Rejected(state, "The map is not being chosen now.");
        if (Maps.FromRows(move.Rows) is not MapDefinition map)
            return MoveResult.Rejected(state, "That is not a map.");
        var (game, wheel) = (state.Ruleset.Game, state.Ruleset.Wheel);
        if (Maps.CustomShapeOf(map.Layout, game) is null)
            return MoveResult.Rejected(state, game == GameKind.TerraNova ? Maps.TerraNovaCustomShapeRule : Maps.CustomShapeRule);
        if (map.HexTerrain.Any(terrain => terrain != Terrain.River && !wheel.Contains(terrain)))
            return MoveResult.Rejected(state, $"A custom map has river and the {(game == GameKind.TerraNova ? "five" : "seven")} terrains of the wheel only.");
        if (Maps.Shortfall(map.HexTerrain, game) is { Count: > 0 } missing)
            return MoveResult.Rejected(state, $"Every terrain needs at least {Config.CustomMapMinimumHexes} hexes: "
                + string.Join(", ", missing.Select(part => $"{part.Missing} more {part.Terrain}")) + ".");
        if (CheckNeutralMarks(state, map, move.NeutralMarks) is { } marksRefusal) // (Rules.TerraNovaNeutral.cs)
            return marksRefusal;
        return MoveResult.Ok(WithNeutralMarks(WithMap(state, MapId.Custom, map), move.NeutralMarks));
    }

    private static GameState WithMap(GameState state, MapId id, MapDefinition map) => state with
    {
        Phase = Phase.ChoosingRoundTiles,
        ChosenMap = id,
        Layout = map.Layout,
        HexTerrain = map.HexTerrain,
        Map = ValueList<Piece?>.Repeat(null, map.Layout.HexCount),
    };

    private static MoveResult ApplyChooseRoundTile(GameState state, ChooseRoundTile move)
    {
        if (state.Phase != Phase.ChoosingRoundTiles)
            return MoveResult.Rejected(state, "Round tiles are not being chosen now.");
        if (move.Tile < 0 || move.Tile >= RoundTiles.Count || RoundTiles.All[move.Tile].Game != state.Ruleset.Game)
            return MoveResult.Rejected(state, "There is no such round tile.");
        if (state.ChosenRoundTiles.Contains(move.Tile))
            return MoveResult.Rejected(state, "That round tile has already been chosen.");
        if (RoundTiles.All[move.Tile].MiniExpansion && !state.Options.MiniExpansion)
            return MoveResult.Rejected(state, "That round tile is from the mini-expansion, which is not in this game.");
        if (RoundTiles.All[move.Tile].CommunityExpansion && !state.TerraNova.CommunityExpansion)
            return MoveResult.Rejected(state, "That round tile is from the community expansion, which is not in this game.");
        if (state.ChosenRoundTiles.Count == state.Ruleset.Rounds)
            return MoveResult.Rejected(state, $"All {state.Ruleset.Rounds} round tiles have been chosen.");

        var next = state with { ChosenRoundTiles = state.ChosenRoundTiles.Add(move.Tile) };
        return MoveResult.Ok(next, new RoundTileChosen(move.Tile, next.ChosenRoundTiles.Count));
    }

    private static MoveResult ApplyConfirmRoundTiles(GameState state)
    {
        if (state.Phase != Phase.ChoosingRoundTiles)
            return MoveResult.Rejected(state, "Round tiles are not being chosen now.");
        if (state.ChosenRoundTiles.Count != state.Ruleset.Rounds && !state.Options.Calculator) // Calculator: the rest blank
            return MoveResult.Rejected(state, $"Choose a round tile for each of the {state.Ruleset.Rounds} rounds first.");
        return MoveResult.Ok(state.Ruleset.Game == GameKind.TerraNova
            ? AfterTerraNovaRoundTiles(state) // Rules.TerraNova.cs
            : state with { Phase = Phase.ChoosingPassTiles });
    }

    // ---------- Pass tiles ----------

    // As many as the fewest to the most factions need (Ruleset.FewestPassTiles, MostPassTiles; Terra Nova's two-player
    // variants: exactly two factions' worth); Calculator: at least the fewest, no most.
    public static int MostPassTiles(GameState state) => state.TerraNova.Variant == TwoPlayerVariant.None
        ? state.Ruleset.MostPassTiles
        : 2 + Config.ExtraPassTiles;

    // The pass tiles this game could still add to the bank (its own; an expansion's only with it).
    public static IEnumerable<int> UnchosenPassTiles(GameState state) =>
        Enumerable.Range(0, PassTiles.Count)
            .Where(tile => PassTiles.All[tile].Game == state.Ruleset.Game && (state.Options.MiniExpansion || !PassTiles.All[tile].MiniExpansion)
                && (state.TerraNova.CommunityExpansion || !PassTiles.All[tile].CommunityExpansion) && state.PassTileBank.IndexOf(tile) < 0);

    // Into the bank's next slot: while the pass tiles are chosen, or the Archivists' extra one just after they are.
    private static MoveResult ApplyAddPassTile(GameState state, AddPassTile move)
    {
        var archivists = state.Phase == Phase.ChoosingFactions
            ? state.Players.FirstOrDefault(player => player.ExtraBankTileOwed) : null;
        if (state.Phase != Phase.ChoosingPassTiles && archivists is null)
            return MoveResult.Rejected(state, "Pass tiles are not being chosen now.");
        if (move.Tile < 0 || move.Tile >= PassTiles.Count || PassTiles.All[move.Tile].Game != state.Ruleset.Game)
            return MoveResult.Rejected(state, "There is no such pass tile.");
        if (state.PassTileBank.IndexOf(move.Tile) >= 0)
            return MoveResult.Rejected(state, "That pass tile is already in the game.");
        if (PassTiles.All[move.Tile].MiniExpansion && !state.Options.MiniExpansion)
            return MoveResult.Rejected(state, "That pass tile is from the mini-expansion, which is not in this game.");
        if (PassTiles.All[move.Tile].CommunityExpansion && !state.TerraNova.CommunityExpansion)
            return MoveResult.Rejected(state, "That pass tile is from the community expansion, which is not in this game.");
        if (archivists is not null)
            return MoveResult.Ok(state.WithPlayer(archivists with { ExtraBankTileOwed = false }) with
            {
                PassTileBank = state.PassTileBank.Add(move.Tile),
            });
        if (!state.Options.Calculator && state.PassTileBank.Count >= MostPassTiles(state))
            return MoveResult.Rejected(state,
                $"At most {MostPassTiles(state)} pass tiles: at most {MostPassTiles(state) - Config.ExtraPassTiles} factions play, with {Config.ExtraPassTiles} more pass tiles than factions.");
        return MoveResult.Ok(state with { PassTileBank = state.PassTileBank.Add(move.Tile) });
    }

    // The tick: the pass tiles are final, and with them the number of factions. Calculator with none chosen: every pass
    // tile in this game, in tile order.
    private static MoveResult ApplyConfirmPassTiles(GameState state)
    {
        if (state.Phase != Phase.ChoosingPassTiles)
            return MoveResult.Rejected(state, "Pass tiles are not being chosen now.");
        var bank = state.PassTileBank;
        if (state.Options.Calculator && bank.Count == 0)
            bank = new ValueList<int?>(UnchosenPassTiles(state).Select(tile => (int?)tile));
        if (bank.Count < state.Ruleset.FewestPassTiles)
            return MoveResult.Rejected(state, state.Options.Calculator
                ? $"Choose at least {state.Ruleset.FewestPassTiles} pass tiles, or none for all of them."
                : $"Choose at least {state.Ruleset.FewestPassTiles} pass tiles ({Config.ExtraPassTiles} more than the number of factions, at least {state.Ruleset.MinPlayers}).");
        var factions = state.Options.Calculator ? 1 : bank.Count - Config.ExtraPassTiles;
        var phase = state.TerraNova.Variant == TwoPlayerVariant.Planner ? Phase.ChoosingNeutralHouses : Phase.ChoosingFactions;
        return MoveResult.Ok(state with { Phase = phase, PassTileBank = bank, FactionCount = factions });
    }

    // ---------- Factions ----------

    // The next faction in the turn order, up to the number the pass tiles allow.
    private static MoveResult ApplyAddPlayer(GameState state, AddPlayer move)
    {
        if (state.Phase != Phase.ChoosingFactions)
            return MoveResult.Rejected(state, "Factions are chosen once the pass tiles are confirmed.");
        if (Factions.GameOf(move.Faction) != state.Ruleset.Game)
            return MoveResult.Rejected(state, $"The {Name(move.Faction)} are from another game.");
        if (state.IsInGame(move.Faction))
            return MoveResult.Rejected(state, $"The {Name(move.Faction)} are already in the game.");
        if (state.NeutralTerrain is Terrain neutral && Factions.HomeTerrain(move.Faction) == neutral)
            return MoveResult.Rejected(state, $"{neutral} is the neutral colour, so the {Name(move.Faction)} can't play.");
        if (state.Players.Count >= state.FactionCount)
            return MoveResult.Rejected(state, state.Options.Calculator
                ? "Calculator plays one faction."
                : $"The pass tiles make this a {state.FactionCount}-faction game, and all {state.FactionCount} are chosen.");
        if (SetupChoiceWaiting(state) is { } waiting)
            return waiting;
        // One faction per colour: one ice faction, one volcano faction, and each basic terrain once (a base faction's
        // home, or a starting terrain chosen by an ice or variable faction).
        if (Factions.IsFanFaction(move.Faction) && !state.Options.FanFactions)
            return MoveResult.Rejected(state, $"The {Name(move.Faction)} are a fan faction, and the fan factions are not in this game.");
        var kind = Factions.Kind(move.Faction);
        var nova = state.Ruleset.Game == GameKind.TerraNova;
        if (nova && kind != FactionKind.Base && !state.TerraNova.CommunityExpansion)
            return MoveResult.Rejected(state, $"The {Name(move.Faction)} are from the community expansion, which is not in this game.");
        if (!nova && kind != FactionKind.Base && !state.Options.FireAndIce)
            return MoveResult.Rejected(state, $"The {Name(move.Faction)} are from Fire & Ice, which is not in this game.");
        // One faction of each Fire & Ice kind: one ice, one volcano, one variable (Riverwalkers or Shapeshifters).
        if (kind != FactionKind.Base
            && state.Players.FirstOrDefault(player => player.Kind == kind) is PlayerState sameKind)
        {
            var kindName = kind switch { FactionKind.Ice => nova ? "snow" : "ice", FactionKind.Volcano => "volcano", _ => "variable" };
            return MoveResult.Rejected(state, $"The {Name(sameKind.Faction)} are already in the game: only one {kindName} faction can play.");
        }
        if (kind == FactionKind.Base)
        {
            var home = Factions.HomeTerrain(move.Faction);
            if (state.Players.FirstOrDefault(player => (player.Kind == FactionKind.Base ? player.Home : player.StartingTerrain) == home) is PlayerState sameColour)
                return MoveResult.Rejected(state, sameColour.Kind == FactionKind.Base
                    ? $"The {Name(sameColour.Faction)} already have {home} as their home terrain: only one faction of each colour can play."
                    : $"The {Name(sameColour.Faction)} have chosen {home} as their starting terrain: only one faction of each colour can play.");
        }
        if (kind is FactionKind.Ice or FactionKind.Variable && !state.Ruleset.Wheel.Except(state.TakenTerrains()).Any(terrain => terrain != state.NeutralTerrain))
            return MoveResult.Rejected(state, $"Every terrain is taken: the {Name(move.Faction)} would have no starting terrain to choose.");

        var added = PlayerState.New(move.Faction);
        // The Archivists: one more pass tile in the bank, from those not chosen (if any are left).
        if (move.Faction == Faction.Archivists && UnchosenPassTiles(state).Any())
            added = added with { ExtraBankTileOwed = true };
        var next = state with
        {
            Players = state.Players.Add(added),
            TrackArrivals = new ValueList<ValueList<Faction>>(state.TrackArrivals.Select(order => order.Add(move.Faction))),
        };
        return MoveResult.Ok(next);
    }

    // During faction choice, a faction just added may still owe its starting terrain (ice, variable) and then, for the
    // Ice Maidens, a favour, or for the Archivists, a pass tile: nothing else happens until it has chosen. Null if
    // nothing is owed.
    private static MoveResult? SetupChoiceWaiting(GameState state)
    {
        foreach (var player in state.Players)
        {
            if (player.Kind is FactionKind.Ice or FactionKind.Variable && player.StartingTerrain is null)
                return MoveResult.Rejected(state, $"The {Name(player.Faction)} choose their starting terrain first.");
            if (player.FavoursOwed > 0)
                return MoveResult.Rejected(state, $"The {Name(player.Faction)} choose their favour first.");
            if (player.ExtraBankTileOwed)
                return MoveResult.Rejected(state, $"The {Name(player.Faction)} add a pass tile to the bank first.");
        }
        return null;
    }

    // A basic terrain no other faction in the game has taken (as its home or its starting terrain).
    private static MoveResult? CheckStartingTerrain(GameState state, Faction faction, Terrain terrain)
    {
        if (state.Ruleset.Game == GameKind.TerraNova && !state.Ruleset.Wheel.Contains(terrain))
            return MoveResult.Rejected(state, $"The starting terrain must be one of the five on the map, not {terrain}.");
        if (terrain == state.NeutralTerrain)
            return MoveResult.Rejected(state, $"{terrain} is the neutral colour: choose another.");
        if (!Terrains.IsBasic(terrain))
            return MoveResult.Rejected(state, $"The starting terrain must be one of the seven basic terrains, not {terrain}.");
        if (state.Players.FirstOrDefault(player => player.Faction != faction
                && (player.Kind == FactionKind.Base ? player.Home : player.StartingTerrain) == terrain) is PlayerState taken)
            return MoveResult.Rejected(state, $"{terrain} is the {(taken.Kind == FactionKind.Base ? "home" : "starting")} terrain of the {Name(taken.Faction)}: choose another.");
        return null;
    }

    // Ice and variable factions choose as soon as they are added; the volcano faction once every faction is chosen
    // (not in a game set up in progress, whose map is set directly). The choice sets up what goes with it: the
    // Shapeshifters' home, the Riverwalkers' locked terrains (a priest on each of the other six), the Ice Maidens' favour.
    private static MoveResult ApplyChooseStartingTerrain(GameState state, ChooseStartingTerrain move)
    {
        if (!state.IsInGame(move.Player))
            return MoveResult.Rejected(state, $"The {Name(move.Player)} are not in the game.");
        var player = state[move.Player];
        if (player.Kind == FactionKind.Base)
            return MoveResult.Rejected(state, $"The {Name(move.Player)} start on their home terrain: they don't choose one.");
        if (player.StartingTerrain is not null)
            return MoveResult.Rejected(state, $"The {Name(move.Player)} have already chosen {player.StartingTerrain}.");
        var volcano = player.Kind == FactionKind.Volcano;
        if (volcano && state.Options.SetUpInProgress)
            return MoveResult.Rejected(state, $"A game in progress has its map set directly: the {Name(move.Player)} don't choose a starting terrain.");
        if (volcano && state.Phase != Phase.ChoosingSpecialTerrain)
            return MoveResult.Rejected(state, $"The {Name(move.Player)} choose their starting terrain once every faction has been chosen.");
        if (!volcano && state.Phase != Phase.ChoosingFactions)
            return MoveResult.Rejected(state, "Starting terrains are chosen during faction choice.");
        if (CheckStartingTerrain(state, move.Player, move.Terrain) is { } refusal)
            return refusal;

        var chosen = player with { StartingTerrain = move.Terrain };
        if (move.Player == Faction.Shapeshifters)
            chosen = chosen with { ShapeshifterHome = move.Terrain };
        if (move.Player == Faction.Riverwalkers)
        {
            // One priest stays in the supply; the other six go on the wheel, one on every other terrain.
            var priests = player.PriestSupply;
            var locked = Terrains.Wheel.Where(terrain => terrain != move.Terrain)
                .Select((terrain, i) => new WheelPriest(terrain, priests[i + 1]));
            chosen = chosen with { PriestSupply = ValueList.Of(priests[0]), WheelPriests = new ValueList<WheelPriest>(locked) };
        }
        if (move.Player == Faction.IceMaidens)
            chosen = chosen with { FavoursOwed = chosen.FavoursOwed + 1 };
        if (move.Player == Faction.Geologists) // a glowing rock on it from the start
            chosen = chosen with { Rocks = ValueList.Of(move.Terrain) };

        var events = new List<GameEvent>();
        var warnings = new List<Issue>();
        if (move.Player == Faction.IceMaidens)
            events.Add(new FavoursEarned(move.Player, 1));
        var next = state.WithPlayer(chosen);
        if (volcano)
            next = AfterSpecialTerrains(next, events, warnings);
        return MoveResult.Ok(next, events, warnings);
    }

    // The tick: the factions are final, and the turn order is the order they were chosen in. Then the special terrains,
    // if anyone has one to choose; then starting resources (AfterSpecialTerrains).
    private static MoveResult ApplyConfirmFactions(GameState state)
    {
        if (state.Phase < Phase.ChoosingFactions)
            return MoveResult.Rejected(state, "Choose the pass tiles first.");
        if (state.Phase != Phase.ChoosingFactions)
            return MoveResult.Rejected(state, "The factions have already been confirmed.");
        if (state.Players.Count == 0)
            return MoveResult.Rejected(state, "Choose at least one faction first.");
        if (SetupChoiceWaiting(state) is { } waiting)
            return waiting;
        if (state.Players.Count < state.FactionCount)
            return MoveResult.Rejected(state,
                $"The pass tiles make this a {state.FactionCount}-faction game: choose {state.FactionCount - state.Players.Count} more.");

        var events = new List<GameEvent>();
        var warnings = new List<Issue>();
        var next = state with
        {
            Phase = Phase.ChoosingSpecialTerrain,
            TurnOrder = new ValueList<Faction>(state.Players.Select(player => player.Faction)),
        };
        next = AfterSpecialTerrains(next, events, warnings);
        return MoveResult.Ok(next, events, warnings);
    }

    // Once the factions are confirmed, the special terrains: the volcano faction's starting terrain (not in a game set up
    // in progress), then the Changelings' B and C. Who chooses now (null: nobody left).
    public static Faction? LateTerrainChooser(GameState state)
    {
        if (state.Phase != Phase.ChoosingSpecialTerrain)
            return null;
        if (!state.Options.SetUpInProgress
            && state.Players.FirstOrDefault(player => player.Kind == FactionKind.Volcano && player.StartingTerrain is null) is PlayerState volcano)
            return volcano.Faction;
        if (state.Players.Any(player => player.Faction == Faction.Changelings && player.TerrainB is null))
            return Faction.Changelings;
        return null;
    }

    // With nobody left to choose a special terrain: starting resources, then the starting VP. Calculator, Terra Nova: straight on to
    // the starting dwellings. A game in progress: the board opens for editing, the first faction selected.
    private static GameState AfterSpecialTerrains(GameState state, List<GameEvent> events, List<Issue> warnings)
    {
        if (LateTerrainChooser(state) is not null)
            return state;
        var next = GiveStartingResources(state, events, warnings);
        if (next.Options.SetUpInProgress)
            return next with { Phase = Phase.SettingUp, ActivePlayer = next.TurnOrder[0], Round = 1 };
        if (next.Options.Calculator || !next.Ruleset.StartingVictoryPointsStep)
            return BeginPlacements(next);
        return next with { Phase = Phase.SettingStartingVictoryPoints };
    }

    // Starting coins, workers and VP (the Firewalkers' pyro token behind them), priests (the Darklings start with one),
    // the Dynion Geifr's favour. A game in progress: the Djinni's starting steps are set directly instead.
    private static GameState GiveStartingResources(GameState state, List<GameEvent> events, List<Issue> warnings)
    {
        var next = state;
        foreach (var player in state.Players)
        {
            var paid = player with
            {
                Coins = player.Coins + Factions.StartingCoins(player.Faction) + PatchedStartingCoins(state, player.Faction),
                Workers = player.Workers + Factions.StartingWorkers(player.Faction),
                VictoryPoints = player.VictoryPoints + state.Ruleset.StartingVictoryPoints,
            };
            if (player.Faction == Faction.Firewalkers)
                paid = paid with { Pyro = PyroAtStart(paid.VictoryPoints) };
            next = next.WithPlayer(paid);
            for (var i = 0; i < Factions.StartingPriests(player.Faction); i++)
                next = GainPriest(next, player.Faction, events, warnings);
            if (player.Faction == Faction.DynionGeifr)
                next = DynionStartingFavour(next, player.Faction, events);
            if (state.Options.SetUpInProgress && player.StartingStepsOwed > 0)
                next = next.WithPlayer(next[player.Faction] with { StartingStepsOwed = 0 });
        }
        return next;
    }

    // The Firewalkers' pyro token at the start: a fixed distance behind their VP (never below 0).
    private static int PyroAtStart(int victoryPoints) => Math.Max(0, victoryPoints - Config.FirewalkersPyroBehind);

    // ---------- Starting VP, Start ----------

    // A faction's starting VP up or down: auctions, variants. A high bid can take it below 0.
    private static MoveResult ApplyAdjustStartingVictoryPoints(GameState state, AdjustStartingVictoryPoints move)
    {
        if (state.Phase != Phase.SettingStartingVictoryPoints)
            return MoveResult.Rejected(state, "Starting VP are set once the factions are chosen, before the starting dwellings.");
        if (!state.IsInGame(move.Player))
            return MoveResult.Rejected(state, $"The {Name(move.Player)} are not in the game.");
        if (move.Delta == 0)
            return MoveResult.Rejected(state, "Nothing to change.");
        var player = state[move.Player];
        var adjusted = player with { VictoryPoints = player.VictoryPoints + move.Delta };
        if (move.Player == Faction.Firewalkers) // the pyro token keeps its distance
            adjusted = adjusted with { Pyro = PyroAtStart(adjusted.VictoryPoints) };
        return MoveResult.Ok(state.WithPlayer(adjusted));
    }

    // "Start": the starting VP are final; on to the starting dwellings.
    private static MoveResult ApplyStartGame(GameState state)
    {
        if (state.Phase < Phase.SettingStartingVictoryPoints)
            return MoveResult.Rejected(state, "Finish the setup first.");
        if (state.Phase > Phase.SettingStartingVictoryPoints)
            return MoveResult.Rejected(state, "The game has already started.");
        return MoveResult.Ok(BeginPlacements(state));
    }

    // Starting dwellings: each player in turn order, then each in reverse turn order; then the Nomads' third; then, in
    // turn order, the Chaos Magicians' only dwelling, the Atlanteans' stronghold and the Djinni's starting steps
    // (TakeStartingSteps).
    private static GameState BeginPlacements(GameState state)
    {
        var twice = state.TurnOrder.Where(faction => Factions.StartingDwellings(faction) >= 2).ToList();
        // Terra Nova's community patch: the Sun Worshippers' extra house goes down first, before anyone's.
        var first = state.TurnOrder.Where(faction => faction == Faction.SunWorshippers && state.TerraNova.CommunityPatch).ToList();
        var placements = new ValueList<Faction>(first.Concat(twice)
            .Concat(Enumerable.Reverse(twice))
            .Concat(state.TurnOrder.Where(faction => Factions.StartingDwellings(faction) >= 3 && !first.Contains(faction)))
            .Concat(state.TurnOrder.Where(faction => Factions.StartingDwellings(faction) == 1 || faction == Faction.Djinni)));
        return state with
        {
            Phase = Phase.PlacingDwellings,
            PlacementQueue = placements,
            ActivePlayer = placements[0],
        };
    }

    // ---------- The turn-order step (after Done, or after Free: Rules.Modes.cs) ----------

    private static MoveResult ApplyChooseTurnOrder(GameState state, ChooseTurnOrder move) =>
        state.Phase == Phase.OrderingTurns
            ? OrderTurn(state, move.Faction)
            : MoveResult.Rejected(state, "Turn order is not being chosen now.");

    private static MoveResult ApplyUnchooseTurnOrder(GameState state, UnchooseTurnOrder move) =>
        state.Phase == Phase.OrderingTurns
            ? UnorderTurn(state, move.Faction)
            : MoveResult.Rejected(state, "Turn order is not being chosen now.");

    // ---------- Starting dwellings, first pass tiles ----------

    private static MoveResult ApplyPlaceStartingDwelling(GameState state, PlaceStartingDwelling move)
    {
        var dwelling = move.Dwelling;
        state = PastStartingTown(state, dwelling.Owner);
        if (state.Phase != Phase.PlacingDwellings)
            return MoveResult.Rejected(state, "Starting dwellings are only placed before round 1.");
        var atlanteans = dwelling.Owner == Faction.Atlanteans; // their stronghold instead
        if (dwelling.Kind != (atlanteans ? PieceKind.Stronghold : PieceKind.Dwelling))
            return MoveResult.Rejected(state, atlanteans ? "The Atlanteans start with their stronghold instead of dwellings." : "That piece is not a dwelling.");
        if (dwelling.Owner != state.ActivePlayer)
            return MoveResult.Rejected(state, $"It is not the {Name(dwelling.Owner)}' turn.");
        if (IsStartingStepsTurn(state))
            return MoveResult.Rejected(state, $"The {Name(dwelling.Owner)} choose the track for their starting steps now.");

        var player = state[dwelling.Owner];
        var bank = player.Bank(dwelling.Kind);
        if (CheckLeftmostInBank(state, bank, dwelling, Buildings.Noun(dwelling.Kind)) is { } bankRefusal)
            return bankRefusal;
        if (!state.Layout.Contains(move.Hex))
            return MoveResult.Rejected(state, "There is no such hex.");
        if (state.IsOccupied(move.Hex))
            return MoveResult.Rejected(state, "That hex is already occupied.");

        // Changelings: their A and B dwellings, each on its own terrain.
        var starting = dwelling.Owner == Faction.Changelings ? ChangelingTerrain(player, dwelling)!.Value : player.StartingTerrain ?? player.Home!.Value;
        if (state.HexTerrain[move.Hex] != starting)
            return MoveResult.Rejected(state, $"The {Name(dwelling.Owner)}' starting dwellings must be placed on {starting}.");
        if (dwelling.Owner == Faction.Riverwalkers && !state.Layout.Neighbours(move.Hex).Any(n => state.HexTerrain[n] == Terrain.River))
            return MoveResult.Rejected(state, $"The {Name(dwelling.Owner)} build only next to a river.");

        var fromSlot = bank.IndexOf(dwelling);
        var events = new List<GameEvent>();
        var placed = player.WithBank(dwelling.Kind, bank.SetItem(fromSlot, null));
        if (atlanteans) // their turn goes on until they take their starting town's key token (NextPlacement, ApplyFormTown)
        {
            placed = placed with { StartingTownOwed = true };
            events.Add(new StartingTownOwed(dwelling.Owner));
        }
        var next = state.WithPlayer(placed);
        // The ice and volcano factions' starting terrain turns into Ice or Volcano under the dwelling.
        if (player.Kind is FactionKind.Ice or FactionKind.Volcano)
            next = ChangeTerrain(next, move.Hex, player.BuildTerrain!.Value, events);
        next = next with
        {
            Map = next.Map.SetItem(move.Hex, dwelling),
            PlacementQueue = next.PlacementQueue.RemoveAt(0),
        };

        return MoveResult.Ok(NextPlacement(next), events, MoveResult.NoIssues);
    }

    // Next placement at once, or, once every starting dwelling is down (and the Djinni's steps taken), the pass tile
    // picks: each player once, in reverse turn order. The Atlanteans stay the active player until they take the key token
    // for their starting town (ApplyFormTown then comes here again).
    private static GameState NextPlacement(GameState next)
    {
        if (next.PlacementQueue.Count == 0)
            next = next with { Phase = Phase.PickingPassTiles, PlacementQueue = new ValueList<Faction>(next.TurnOrder.Reverse()) };
        var founding = next.Players.FirstOrDefault(player => player.StartingTownOwed);
        return next with { ActivePlayer = founding?.Faction ?? next.PlacementQueue[0] };
    }

    // Older saves have the last placements after the Atlanteans' stronghold (the Chaos Magicians' dwelling, the Djinni's
    // starting steps) before its key token: still accepted from the next in the queue, so that those saves load.
    private static GameState PastStartingTown(GameState state, Faction mover) =>
        state.Phase == Phase.PlacingDwellings && state.PlacementQueue.Count > 0 && state.PlacementQueue[0] == mover
            && state.Players.Any(player => player.StartingTownOwed)
            ? state with { ActivePlayer = mover }
            : state;

    // The Djinni's turn in the last placements (their dwellings down): their starting steps, not a dwelling.
    public static bool IsStartingStepsTurn(GameState state) =>
        state.Phase == Phase.PlacingDwellings && state.ActivePlayer is Faction active && state.IsInGame(active)
        && state[active].StartingStepsOwed > 0
        && state.HexesBuiltOnBy(active).Count() >= Factions.StartingDwellings(active);

    // (TakeStartingSteps moves the placements on: Rules.FanFactions.cs.)
    private static GameState AfterStartingSteps(GameState next) =>
        NextPlacement(next with { PlacementQueue = next.PlacementQueue.RemoveAt(0) });

    // After the last pick, coins go on the tiles left in the bank and round 1 begins (with the
    // picked tiles' income).
    private static MoveResult ApplyPickPassTile(GameState state, PickPassTile move)
    {
        if (state.Phase == Phase.Playing)
            return PickAfterPassing(state, move);
        if (state.Phase != Phase.PickingPassTiles)
            return MoveResult.Rejected(state, "Pass tiles are only picked after the starting dwellings, or after passing.");
        if (state.Players.FirstOrDefault(player => player.StartingStepsOwed > 0) is PlayerState stepping)
            return MoveResult.Rejected(state, $"The {Name(stepping.Faction)} choose the track for their starting steps first.");
        if (state.Players.FirstOrDefault(player => player.StartingTownOwed) is PlayerState founding)
            return MoveResult.Rejected(state, $"The {Name(founding.Faction)} take the key token for their starting town first.");
        if (move.Player != state.ActivePlayer)
            return MoveResult.Rejected(state, $"It is the {Name(state.ActivePlayer)}' turn to pick a pass tile.");
        if (state.PassTileBank.IndexOf(move.Tile) < 0)
            return MoveResult.Rejected(state, "That pass tile is not in the bank.");

        var events = new List<GameEvent>();
        var next = TakePassTile(state, move.Player, move.Tile, events);
        next = next with { PlacementQueue = next.PlacementQueue.RemoveAt(0) };

        var warnings = new List<Issue>();
        if (next.PlacementQueue.Count == 0)
        {
            next = AddCoinsToBankPassTiles(next);
            next = BeginRoundAfterNeutrals(next, events, warnings);
        }
        else
        {
            next = next with { ActivePlayer = next.PlacementQueue[0] };
        }
        return MoveResult.Ok(next, events, warnings);
    }
}
