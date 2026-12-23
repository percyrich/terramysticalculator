namespace Core;

// Nafghar's landscapes for the fan factions (GameOptions.FanFactionLandscapes; words: LandscapeTexts.Nafghar). A fan
// faction's landscape works once it is on the map, as the idea it chose (PlayerState.LandscapeIdea; Plays). The rules
// where each acts call here. Automatic effects and costs:
//   Architects 1, Bridgehead: a hex across one of their bridges from it needs 2 fewer spades, not 1 (BridgeheadDiscount).
//   Atlanteans 2, Abyssal Quarry: their book bridge costs 1 worker (BridgeWorkers).
//   Chash Dallah 1, Grand Eyrie: +2 VP with every income track step (GrandEyriePoints).
//   Chash Dallah 3, Roost of the Exchequer: a power action paid in coins costs 1 coin less (CoinPowerActionCost).
//   Children of the Wyrm 1, Brood Pit: taking power from a build next to it costs 2 VP less, not 1 (WyrmOfferDiscount).
//   Children of the Wyrm 2, Subterranean Siphon: a power token into bowl I the first time an opponent takes power from
//     each of their builds (SiphonReset, Siphon; PlayerState.SiphonUsed).
//   Djinni 1, Esoteric Bazaar: a priest gained with their supply empty becomes 2 workers (EsotericBazaar).
//   Dynion Geifr 2, Shepherd's Fold: on placing, with no Earth 1, Water 1 or Air 1 favour, 1 VP per structure
//     (LandedNafghar).
//   Goblins 1, Sprawling Market: +2 coins income while they hold no treasures (LandscapeIncome).
//   Prospectors 1, Independent District: their stronghold action counts their own trading houses too (IndependentDistrictPosts).
//   Prospectors 2, Gold Seam: +2 coins whenever they gain spades (GoldSeam).
//   Wisps 2, Lantern Market: their trading houses always cost 2 workers and 3 coins (LanternMarketCost).
//   Selkies 1, Glacial Warden: a river dwelling with one of their bridges on its edge costs no extra worker (GlacialWardenWorkers).
//   Selkies 2, Drift Ice: shipping +1 for the transform that places it (GameState.DriftIceBoost, set by
//     ApplyPlaceLandscapeInSet).
//   Snow Shamans, Frozen Totem: on passing, 1 VP per shipping and spade advance not yet made (PassedWithNafghar).
// "May" gains that can't hurt are taken automatically (the Siphon's token).
// Cult bonuses, power actions and towns (no choices on screen):
//   Archivists, Esoteric Vault: a cult step owed for each coin on a pass tile taken when passing (EsotericVault).
//   Enlightened, Temple of Insight: power actions cost 1 more power and act twice; the 2-spade action is closed to them
//     (InsightTimes, InsightRefusal; PowerActionCost).
//   Time Travellers 2, Time Rift: the cult bonus of the next round (side A) or the previous one (side B) too, at double
//     its requirement (TimeRiftIncome, TimeRiftSpades; round 5's next is round 1's, round 1's previous round 5's).
//   Atlanteans 1, Tidal Forum: a town holding it needs 1 less power; in their stronghold's group, its last reward
//     needs 12 power, not 16 (TidalForumDiscount, AtlanteansThreshold).
//   Dynion Geifr 1, High Pasture: 10 VP when a town it made formable is their fifth (HighPasture).
//   Architects 2, Planning Office: after passing in round 6, 5 VP for each of their towns whose buildings (landscapes
//     aside) are all dwellings, all trading houses, or all temples and the sanctuary (PlanningOffice).
//   Atlanteans 3, Sunken Spire: joins towns as any structure (BuildingGroups); the key goes on land (FormTown).
// With choices on screen, or their own way of being placed or paid:
//   Chash Dallah 2, Flocking Office: on placing, up to 4 income track steps without their coins (workers and VP as
//     usual), each not an action, the rest given up with the tick (LandscapeOffer.IncomeSteps; PlayerState.FlockingStepsLeft;
//     ApplyAdvanceIncomeTrackWithLandscape).
//   Conspirators, Hall of the Covenant: on placing, a 3-step favour of a cult where their marker is on 0 (LandscapeOffer.
//     CovenantFavour; CovenantFavours; ApplyTakeFavourWithLandscape).
//   Goblins 2, Treasure Shrine: as their action, a treasure for a priest per 4 steps on a track (SpendTreasureAtShrine).
//   Djinni 2, Mirage Gallery: a priest gained with the supply empty lets them take one of theirs back from the cult
//     board (not from a slot that returns at the end of the turn), answered whoever's turn it is, like the Riverwalkers'
//     priest (PlayerState.MirageRecallsOwed; OwesPriestChoice; RecallPriest, Track null giving up the rest).
//   Wisps 1, Glimmering Pool: laid with their trading house's spade (only this idea: anything else builds nothing
//     there), on a Lake hex they reach as their action at no cost, or instead of their stronghold's free dwelling (not an
//     action); a dwelling right next to it upgrades to a trading house without the doubled coins (GlimmeringPool,
//     LanternMarketCost).
//   Time Travellers 1, Perpetual Hourglass: 1 power for each round tile scoring VP (side A; per tile, of the two they
//     score), or for each dwelling built or upgrade scoring none (side B); not in the turn it is placed (PlayerState.HourglassResting,
//     cleared wherever a turn ends, as the Darklings' exchanges are; Hourglass, from GainVictoryPoints).
//   Treasurers 1, Stock Exchange: storing the round's income, 1 worker into the Safe per 3 workers of it kept out, the
//     same for coins (ApplyStoreInTreasuryWithLandscape; GameState.TreasuryIncome).
//   Treasurers 2 and 4A, Emergency Department: on placing, up to 3 coins and 2 workers out of the Safe; 3 and 4B, Mint:
//     after storing the round's income, up to 2 and 2. Doubled from the supply onto their board; not received (no new
//     Safe offer). Everything else waits (GameState.SafeTakeOut; TakeFromSafe; SafeTakeOutRefusal).
public static partial class Rules
{
    private const int EmergencyCoins = 3, EmergencyWorkers = 2, MintCoins = 2, MintWorkers = 2, StockExchangeRate = 3;
    private const int FlockingSteps = 4, CovenantFavourSteps = 3, ShrineStepsPerPriest = 4;
    private const int TwoSpadeAction = 5, InsightExtraPower = 1, TidalForumPower = 1, TidalForumLastThreshold = 12;
    private const int HighPastureTowns = 5, HighPasturePoints = 10, PlanningOfficePoints = 5;
    private const int BridgeheadSpades = 2, QuarryBridgeWorkers = 1, EyriePoints = 2, RoostCoins = 1, BroodPitDiscount = 2;
    private const int BazaarWorkers = 2, SprawlingMarketCoins = 2, GoldSeamCoins = 2;
    private static readonly Cost LanternMarketPrice = new(Coins: 3, Workers: 2);

    // Whether the faction has placed its landscape and plays it as this idea (1 = the first).
    private static bool Plays(GameState state, Faction faction, int idea) =>
        state.IsInGame(faction) && state.HasLandscape(faction) && state[faction].LandscapeIdea == idea
        && LandscapeSets.IdeaOf(state, faction) is not null;

    // What placing the landscape brings at once (null: nothing here).
    private static GameState? LandedNafghar(GameState state, Faction faction, int hex, List<GameEvent> events)
    {
        if (faction == Faction.ChashDallah && Plays(state, faction, 2))
        {
            var steps = Math.Min(FlockingSteps, Config.ChashDallahIncomeTrackTop - state[faction].IncomeTrack);
            return steps <= 0 ? state
                : Offer(state.WithPlayer(state[faction] with { FlockingStepsLeft = steps }), faction, LandscapeOffer.IncomeSteps, events);
        }
        if (faction == Faction.Conspirators && Plays(state, faction, 1))
            return CovenantFavours(state, faction).Count > 0 ? Offer(state, faction, LandscapeOffer.CovenantFavour, events) : state;
        if (faction == Faction.TimeTravellers && Plays(state, faction, 1))
            return state.WithPlayer(state[faction] with { HourglassResting = true });
        if (faction == Faction.Treasurers && (Plays(state, faction, 2) || (Plays(state, faction, 4) && state[faction].LandscapeSide == LandscapeSide.A)))
            return OfferSafeTakeOut(state, faction, EmergencyCoins, EmergencyWorkers);
        if (faction == Faction.DynionGeifr && Plays(state, faction, 2)
            && !state[faction].FavourTiles.Any(tile => Favours.All[tile.Id] is { Steps: 1, Track: not Track.Fire }))
            return GainVictoryPoints(state, faction, state.HexesBuiltOnBy(faction).Count(), events,
                new PointsArea.Portrait(), new PointsArea.Landscape(hex));
        return null;
    }

    // Architects: what a bridge of theirs from this hex's other end saves (2 from their Bridgehead, else 1).
    private static int BridgeheadDiscount(GameState state, Faction faction, int otherEnd) =>
        Plays(state, faction, 1) && state.LandscapeHex(faction) == otherEnd ? BridgeheadSpades : 1;

    // The workers for a bridge built as the book action (the Atlanteans' Abyssal Quarry: 1).
    private static int BridgeWorkers(GameState state, Faction faction) =>
        faction == Faction.Atlanteans && Plays(state, faction, 2) ? QuarryBridgeWorkers : Config.EngineersBridgeWorkers;

    // Chash Dallah with their Grand Eyrie: the VP added to an income track step.
    private static int GrandEyriePoints(GameState state, Faction faction) =>
        faction == Faction.ChashDallah && Plays(state, faction, 1) ? EyriePoints : 0;

    // Chash Dallah, paying for a power action in coins (their stronghold): its cost, 1 less with their Roost.
    public static int CoinPowerActionCost(GameState state, Faction faction, int action) =>
        Math.Max(0, PowerActionCost(state, faction, action) - (faction == Faction.ChashDallah && Plays(state, faction, 3) ? RoostCoins : 0));

    // Children of the Wyrm: the VP an offer costs them less (1; 2 from a build next to their Brood Pit).
    private static int WyrmOfferDiscount(GameState state, PowerOffer offer) =>
        offer.Player != Faction.ChildrenOfTheWyrm ? 0
            : Plays(state, offer.Player, 1) && state.LandscapeHex(offer.Player) is int pit
              && OfferNeighbours(state, offer.Player, offer.Builder, offer.Hex).Contains(pit)
                ? BroodPitDiscount
                : Config.WyrmOfferVictoryPointDiscount;

    // Children of the Wyrm: a new build of theirs; its first taker brings their Siphon's token again.
    private static GameState SiphonReset(GameState state, Faction builder) =>
        builder == Faction.ChildrenOfTheWyrm && state.IsInGame(builder) && state[builder].SiphonUsed
            ? state.WithPlayer(state[builder] with { SiphonUsed = false })
            : state;

    // Children of the Wyrm with their Subterranean Siphon: an opponent took power from their build; the first time for
    // this build, a token into bowl I.
    private static GameState Siphon(GameState state, PowerOffer offer, List<GameEvent> events)
    {
        var wyrm = offer.Builder;
        if (wyrm != Faction.ChildrenOfTheWyrm || !Plays(state, wyrm, 2) || state[wyrm].SiphonUsed)
            return state;
        state = state.WithPlayer(state[wyrm] with { SiphonUsed = true });
        return AddTokens(state, wyrm, 1, 1, events);
    }

    // Djinni with their Esoteric Bazaar: a priest gained with none left in the supply brings 2 workers (null: not so).
    private static GameState? EsotericBazaar(GameState state, Faction faction, List<GameEvent> events, List<Issue> warnings) =>
        faction == Faction.Djinni && Plays(state, faction, 1)
            ? Receive(state, faction, new Income(0, BazaarWorkers, 0, 0), PowerSource.Landscape, events, warnings)
            : null;

    // The income a landscape adds (the Goblins' Sprawling Market: 2 coins while they hold no treasures).
    public static Income LandscapeIncome(GameState state, Faction faction) =>
        faction == Faction.Goblins && Plays(state, faction, 1) && state[faction].Treasures == 0
            ? new Income(SprawlingMarketCoins, 0, 0, 0)
            : default;

    // Prospectors with their Independent District: their own trading houses, for their stronghold action's coins.
    private static int IndependentDistrictPosts(GameState state, Faction faction) =>
        faction == Faction.Prospectors && Plays(state, faction, 1)
            ? state.Map.Count(piece => piece is { Kind: PieceKind.TradingPost } post && post.Owner == faction)
            : 0;

    // Prospectors with their Gold Seam: spades gained bring 2 coins (however many).
    private static GameState GoldSeam(GameState state, Faction faction, List<GameEvent> events)
    {
        if (faction != Faction.Prospectors || !Plays(state, faction, 2))
            return state;
        var coins = state[faction].Coins + GoldSeamCoins;
        events.Add(new CoinGained(faction, coins));
        return state.WithPlayer(state[faction] with { Coins = coins });
    }

    // Wisps: a trading house's price with their Lantern Market, wherever it is; with their Glimmering Pool, for a dwelling
    // right next to it, never doubled (null: the usual).
    private static Cost? LanternMarketCost(GameState state, PieceKind kind, Faction faction, int hex)
    {
        if (kind != PieceKind.TradingPost || faction != Faction.Wisps)
            return null;
        if (Plays(state, faction, 2))
            return LanternMarketPrice;
        if (Plays(state, faction, 1) && state.LandscapeHex(faction) is int pool && state.Layout.Neighbours(hex).Contains(pool))
            return Factions.BuildingCost(faction, kind);
        return null;
    }

    // Selkies: the extra workers for a dwelling on this river hex (none with their Glacial Warden and one of their bridges
    // across one of its edges).
    private static int GlacialWardenWorkers(GameState state, Faction faction, int riverHex) =>
        faction == Faction.Selkies && Plays(state, faction, 1)
        && state.Bridges.Any(bridge => bridge.Owner == faction
            && state.Layout.Neighbours(bridge.HexA).Contains(riverHex) && state.Layout.Neighbours(bridge.HexB).Contains(riverHex))
            ? 0
            : Config.SelkiesRiverDwellingWorkers;

    // Selkies with Drift Ice chosen and not yet placed: placing it, their shipping is 1 more.
    private static bool DriftIceBoosts(GameState state, Faction faction) =>
        faction == Faction.Selkies && state.IsInGame(faction) && !state.HasLandscape(faction) && state[faction].LandscapeIdea == 2
        && LandscapeSets.IdeaOf(state, faction) is not null;

    // On passing: the Snow Shamans' Frozen Totem, 1 VP for every shipping and spade advance not yet made; the
    // Architects' Planning Office in round 6.
    private static GameState PassedWithNafghar(GameState state, Faction faction, List<GameEvent> events)
    {
        if (faction == Faction.Architects && Plays(state, faction, 2) && state.Round == Config.Rounds)
            return PlanningOffice(state, faction, events);
        if (faction != Faction.SnowShamans || !Plays(state, faction, 1))
            return state;
        var player = state[faction];
        var left = Math.Max(0, Factions.MaxShipping(faction) - player.Shipping) + Math.Max(0, Factions.MaxSpadeUpgrades(faction) - player.SpadeUpgrades);
        return GainVictoryPoints(state, faction, left, events, new PointsArea.Portrait(), new PointsArea.Landscape(state.LandscapeHex(faction)!.Value));
    }

    // ---------- Cult bonuses, power actions and towns ----------

    // Archivists with their Esoteric Vault: a step owed for each coin on the pass tile just taken.
    private static GameState EsotericVault(GameState state, Faction faction, int coins, List<GameEvent> events)
    {
        if (faction != Faction.Archivists || !Plays(state, faction, 1) || coins <= 0)
            return state;
        for (var i = 0; i < coins; i++)
            events.Add(new CultStepOwed(faction));
        return state.WithPlayer(state[faction] with { CultStepsOwed = state[faction].CultStepsOwed + coins });
    }

    // Enlightened with their Temple of Insight: a power action acts twice (else once).
    private static int InsightTimes(GameState state, Faction faction) =>
        faction == Faction.Enlightened && Plays(state, faction, 1) ? 2 : 1;

    // Enlightened with their Temple of Insight: 1 more power for a power action.
    private static int InsightExtra(GameState state, Faction faction) =>
        InsightTimes(state, faction) == 2 ? InsightExtraPower : 0;

    // Enlightened with their Temple of Insight: the 2-spade action is no longer theirs.
    private static MoveResult? InsightRefusal(GameState state, TakePowerAction move) =>
        move.Action == TwoSpadeAction && InsightTimes(state, move.Player) == 2
            ? MoveResult.Rejected(state, $"The {Name(move.Player)} may no longer take the 2-spade action ({LandscapeSets.Name(state, move.Player)}).")
            : null;

    // Time Travellers with their Time Rift: the other round's tile for this round's cult bonus (null: none).
    private static RoundTileDefinition? TimeRiftTile(GameState state, Faction faction)
    {
        if (faction != Faction.TimeTravellers || !Plays(state, faction, 2) || state.Round < 1 || state.Round >= Config.Rounds)
            return null;
        var last = Config.Rounds - 1; // round 5: the last with a cult bonus
        var round = state.Round;
        var other = state[faction].LandscapeSide == LandscapeSide.B ? (round == 1 ? last : round - 1) : (round == last ? 1 : round + 1);
        return other <= state.ChosenRoundTiles.Count ? RoundTiles.All[state.ChosenRoundTiles[other - 1]] : null;
    }

    // How many times the Time Rift's tile rewards them: its steps doubled.
    private static int TimeRiftTimes(GameState state, Faction faction, RoundTileDefinition tile) =>
        tile.Track is Track track ? state[faction].TrackSteps[(int)track] / (2 * tile.StepsPerReward) : 0;

    // The Time Rift's income at the cult bonus (coins per priest on the tracks: per 2 priests).
    public static Income TimeRiftIncome(GameState state, Faction faction)
    {
        if (TimeRiftTile(state, faction) is not RoundTileDefinition tile)
            return default;
        var priestsOnTracks = state.PriestZones.Sum(zone => zone.Count(slot => slot is { } priest && priest.Owner == faction));
        return tile.Reward * TimeRiftTimes(state, faction, tile) + new Income(tile.CoinsPerPriestOnTracks * (priestsOnTracks / 2), 0, 0, 0);
    }

    // The Time Rift's spades at the cult bonus.
    private static int TimeRiftSpades(GameState state, Faction faction) =>
        TimeRiftTile(state, faction) is RoundTileDefinition tile ? tile.SpadesPerReward * TimeRiftTimes(state, faction, tile) : 0;

    // Atlanteans with their Tidal Forum: the power a town holding it needs less.
    private static int TidalForumDiscount(GameState state, Faction faction, IReadOnlyCollection<int> hexes) =>
        faction == Faction.Atlanteans && Plays(state, faction, 1) && state.LandscapeHex(faction) is int forum && hexes.Contains(forum)
            ? TidalForumPower : 0;

    // Atlanteans: the power for their stronghold group's next reward (the last 12, not 16, with the Tidal Forum in it).
    private static int AtlanteansThreshold(GameState state, IReadOnlyCollection<int> group, int claimed) =>
        claimed == Config.AtlanteansTownThresholds.Length - 1 && TidalForumDiscount(state, Faction.Atlanteans, group) > 0
            ? TidalForumLastThreshold
            : Config.AtlanteansTownThresholds[claimed];

    // Dynion Geifr with their High Pasture: forming their fifth town, made formable by placing it: 10 VP.
    private static GameState HighPasture(GameState state, Faction faction, TownMaker? maker, PointsArea key, List<GameEvent> events) =>
        faction == Faction.DynionGeifr && Plays(state, faction, 1) && maker?.Trigger is PointsArea.OnHex on
        && on.Hex == state.LandscapeHex(faction) && state.PlacedKeys.Count(placed => placed.Owner == faction) == HighPastureTowns
            ? GainVictoryPoints(state, faction, HighPasturePoints, events, new PointsArea.Landscape(on.Hex), key)
            : state;

    // Architects with their Planning Office, passing in round 6: 5 VP for each town all of one kind (landscapes aside;
    // bridges may be part of it). A town: buildings in towns joined by adjacency (their bridges included); each key in it
    // one town.
    private static GameState PlanningOffice(GameState state, Faction faction, List<GameEvent> events)
    {
        var inTowns = state[faction].TownHexes.Where(hex => OwnsBuildingAt(state, faction, hex)).ToHashSet();
        var seen = new HashSet<int>();
        var towns = 0;
        foreach (var start in inTowns.OrderBy(hex => hex))
        {
            if (!seen.Add(start))
                continue;
            var group = new List<int> { start };
            for (var i = 0; i < group.Count; i++)
                foreach (var n in AdjacentHexes(state, faction, group[i]))
                    if (inTowns.Contains(n) && seen.Add(n))
                        group.Add(n);
            var kinds = group.Select(hex => state.Map[hex]!.Value.Kind).Where(kind => kind != PieceKind.Landscape).ToList();
            var pure = kinds.Count > 0 && (kinds.All(kind => kind == PieceKind.Dwelling) || kinds.All(kind => kind == PieceKind.TradingPost)
                || kinds.All(kind => kind is PieceKind.Temple or PieceKind.Sanctuary));
            if (pure)
                towns += Math.Max(1, KeyHexesIn(state, faction, group).Count);
        }
        return towns == 0 ? state
            : GainVictoryPoints(state, faction, towns * PlanningOfficePoints, events, new PointsArea.Portrait(),
                new PointsArea.Landscape(state.LandscapeHex(faction)!.Value));
    }

    // ---------- Flocking Office, Hall of the Covenant, Treasure Shrine ----------

    // Chash Dallah: an income track step. With their Flocking Office's steps offered: without the coins, not an action.
    private static MoveResult ApplyAdvanceIncomeTrackWithLandscape(GameState state, AdvanceIncomeTrack move)
    {
        if (!state.IsInGame(move.Player) || !state[move.Player].LandscapeOffers.HasFlag(LandscapeOffer.IncomeSteps))
            return ApplyAdvanceIncomeTrack(state, move);
        if (CheckTurn(state, move.Player) is { } refusal)
            return refusal;
        var player = state[move.Player];
        if (player.IncomeTrack >= Config.ChashDallahIncomeTrackTop)
            return MoveResult.Rejected(state, $"{Name(move.Player)} are already at the top of their income track.");
        var left = player.FlockingStepsLeft - 1;
        var offers = left > 0 && player.IncomeTrack + 1 < Config.ChashDallahIncomeTrackTop
            ? player.LandscapeOffers : player.LandscapeOffers & ~LandscapeOffer.IncomeSteps;
        var paid = player.Pay(Config.ChashDallahIncomeStepCost with { Coins = 0 }) with
        {
            IncomeTrack = player.IncomeTrack + 1, FlockingStepsLeft = Math.Max(0, left), LandscapeOffers = offers,
        };
        var events = new List<GameEvent> { new IncomeTrackAdvanced(move.Player, paid.IncomeTrack) };
        var next = GainVictoryPoints(state.WithPlayer(paid), move.Player, Factions.IncomeTrackVictoryPoints(paid.IncomeTrack), events,
            new PointsArea.Portrait(), new PointsArea.Portrait());
        return MoveResult.Ok(next, events, DebtWarning(paid));
    }

    // Conspirators: the favours their Hall of the Covenant could give now: 3-step ones, still in the bank, on a track where
    // their marker is on 0.
    public static ValueList<int> CovenantFavours(GameState state, Faction faction)
    {
        if (!state.IsInGame(faction))
            return ValueList<int>.Empty;
        var player = state[faction];
        return new(Enumerable.Range(0, Favours.Count).Where(id => Favours.All[id].Steps == CovenantFavourSteps
            && player.TrackSteps[(int)Favours.All[id].Track] == 0 && state.FavourBank[id].Count > 0 && !player.HoldsFavour(id)));
    }

    // A favour taken. With the Hall of the Covenant's favour offered (and no other owed): one of CovenantFavours.
    private static MoveResult ApplyTakeFavourWithLandscape(GameState state, TakeFavour move)
    {
        if (!state.IsInGame(move.Player) || !state[move.Player].LandscapeOffers.HasFlag(LandscapeOffer.CovenantFavour)
            || state[move.Player].FavoursOwed > 0)
            return ApplyTakeFavour(state, move);
        if (!CovenantFavours(state, move.Player).Contains(move.Favour))
            return MoveResult.Rejected(state, $"The {LandscapeSets.Name(state, move.Player)} gives a 3-step favour of a cult where the {Name(move.Player)} are on 0.");
        var player = state[move.Player];
        var owing = state.WithPlayer(player with { FavoursOwed = 1, LandscapeOffers = player.LandscapeOffers & ~LandscapeOffer.CovenantFavour });
        var taken = ApplyTakeFavour(owing, move);
        return taken.Accepted ? taken : MoveResult.Rejected(state, taken.Issues.First().Message);
    }

    // Goblins with their Treasure Shrine, as the turn's action: a treasure for a priest per 4 steps on the track.
    private static MoveResult ApplySpendTreasureAtShrine(GameState state, SpendTreasureAtShrine move)
    {
        if (CheckAction(state, move.Player) is { } refusal)
            return refusal;
        if (move.Player != Faction.Goblins || !Plays(state, move.Player, 2))
            return MoveResult.Rejected(state, "Only the Goblins, with their Treasure Shrine, spend a treasure at it.");
        var player = state[move.Player];
        if (player.Treasures == 0)
            return MoveResult.Rejected(state, $"The {Name(move.Player)} have no treasure left.");
        var priests = player.TrackSteps[(int)move.Track] / ShrineStepsPerPriest;
        if (priests == 0)
            return MoveResult.Rejected(state, $"The {Name(move.Player)} need {ShrineStepsPerPriest} steps on {move.Track} for a priest.");
        var events = new List<GameEvent>();
        var warnings = new List<Issue>();
        var next = state.WithPlayer(player with { Treasures = player.Treasures - 1 }) with { ActionTaken = true };
        for (var i = 0; i < priests; i++)
            next = GainPriest(next, move.Player, events, warnings);
        return MoveResult.Ok(next, events, warnings);
    }

    // ---------- Mirage Gallery, Glimmering Pool, Perpetual Hourglass, the Treasurers' Safe ----------

    // A choice about a priest that everyone waits for: the Riverwalkers' (unlock or take), the Djinni's Mirage Gallery.
    private static bool OwesPriestChoice(PlayerState player) => player.PriestChoicesOwed > 0 || player.MirageRecallsOwed > 0;

    // Djinni: their priests on the cult board that the Mirage Gallery could take back (not from a slot that returns at
    // the end of the turn).
    public static List<(Track Track, int Slot)> MiragePriests(GameState state, Faction faction)
    {
        var found = new List<(Track, int)>();
        foreach (var track in Enum.GetValues<Track>())
            for (var slot = 0; slot < state.PriestZones[(int)track].Count; slot++)
                if (state.PriestZones[(int)track][slot] is { } priest && priest.Owner == faction
                    && slot < Config.PriestSlotsPerZone && !Config.PriestSlots[slot].ReturnsAtEndOfTurn)
                    found.Add((track, slot));
        return found;
    }

    // Djinni with their Mirage Gallery: a priest gained with none in the supply: one more of theirs may come back from the
    // cult board (null: not so, or none there to take).
    private static GameState? MirageGallery(GameState state, Faction faction, List<GameEvent> events)
    {
        if (faction != Faction.Djinni || !Plays(state, faction, 2))
            return null;
        var player = state[faction];
        var there = MiragePriests(state, faction).Count;
        return player.MirageRecallsOwed >= there ? null : state.WithPlayer(player with { MirageRecallsOwed = player.MirageRecallsOwed + 1 });
    }

    // Djinni: one of their priests back from the cult board (their marker stays), or none (the rest given up).
    private static MoveResult ApplyRecallPriest(GameState state, RecallPriest move)
    {
        if (!state.IsInGame(move.Player))
            return MoveResult.Rejected(state, $"The {Name(move.Player)} are not in the game.");
        var player = state[move.Player];
        if (player.MirageRecallsOwed == 0)
            return MoveResult.Rejected(state, $"The {Name(move.Player)} have no priest to take back.");
        if (move.Track is not Track track)
            return MoveResult.Ok(state.WithPlayer(player with { MirageRecallsOwed = 0 }));
        if (!MiragePriests(state, move.Player).Contains((track, move.Slot)))
            return MoveResult.Rejected(state, $"No priest of the {Name(move.Player)} there comes back with their {LandscapeSets.Name(state, move.Player)}.");
        var priest = state.PriestZones[(int)track][move.Slot]!.Value;
        var events = new List<GameEvent> { new PriestGained(priest) };
        var next = state with { PriestZones = state.PriestZones.SetItem((int)track, state.PriestZones[(int)track].SetItem(move.Slot, null)) };
        var left = Math.Min(player.MirageRecallsOwed - 1, MiragePriests(next, move.Player).Count);
        next = next.WithPlayer(player with { Priests = player.Priests.Add(priest), MirageRecallsOwed = left });
        return MoveResult.Ok(next, events, MoveResult.NoIssues);
    }

    // Wisps with the Glimmering Pool chosen and not yet placed.
    private static bool PoolChosen(GameState state, Faction faction) =>
        faction == Faction.Wisps && state.IsInGame(faction) && !state.HasLandscape(faction) && state[faction].LandscapeIdea == 1
        && LandscapeSets.IdeaOf(state, faction) is not null;

    // Wisps: their own ways to lay the Glimmering Pool (null: the usual way, or not the Wisps). Their trading house's
    // spade: with the Pool, the usual free-spade way (Rules.ApplyPlaceLandscape); with anything else, nothing there.
    private static MoveResult? GlimmeringPool(GameState state, PlaceLandscape move)
    {
        var faction = move.Player;
        var hex = move.Hex;
        if (faction != Faction.Wisps || !state.Options.Landscapes || !state.IsInGame(faction) || state.HasLandscape(faction))
            return null;
        var spending = state.SpadesPending && state.ActivePlayer == faction;
        if (!PoolChosen(state, faction))
            return spending && state.SpadeAnchorHex is not null
                ? MoveResult.Rejected(state, $"Nothing is built with the {Name(faction)}' trading house spade.")
                : null;
        var player = state[faction];
        var name = LandscapeSets.Name(state, faction);
        var onEmptyLake = state.Layout.Contains(hex) && state.HexTerrain[hex] == Terrain.Lake;
        if (player.LakeDwellingOwed)
        {
            if (CheckTurn(state, faction) is { } turnRefusal)
                return turnRefusal;
            if (!onEmptyLake)
                return MoveResult.Rejected(state, $"Instead of the free dwelling, the {name} goes on a Lake hex.");
            if (state.IsOccupied(hex) || state.PlacedKeys.Any(key => key.Hex == hex))
                return MoveResult.Rejected(state, "That hex is already occupied.");
            var events = new List<GameEvent>();
            var warnings = new List<Issue>();
            var next = Landed(state.WithPlayer(player with { LakeDwellingOwed = false }), faction, hex, events, warnings);
            return MoveResult.Ok(next, events, warnings);
        }
        if (spending || !onEmptyLake || state.Phase != Phase.Playing)
            return null;
        // Like a dwelling: on a Lake hex they reach, as their action, for nothing.
        if (CheckTurn(state, faction) is { } refusal)
            return refusal;
        if (state.IsOccupied(hex) || state.PlacedKeys.Any(key => key.Hex == hex))
            return MoveResult.Rejected(state, "That hex is already occupied.");
        if (CheckAction(state, faction) is { } actionRefusal)
            return actionRefusal;
        if (CheckHexTarget(state, faction, hex, allowSkip: true, out var reach) is { } hexRefusal)
            return hexRefusal;
        var placedEvents = new List<GameEvent>();
        var placedWarnings = new List<Issue>();
        var placed = PayForReach(state, faction, hex, reach, placedEvents, placedWarnings);
        placed = Landed(placed with { ActionTaken = true }, faction, hex, placedEvents, placedWarnings);
        placedWarnings.AddRange(DebtWarning(placed[faction]));
        return MoveResult.Ok(placed, placedEvents, placedWarnings);
    }

    // Time Travellers with their Perpetual Hourglass, the round tiles scoring (or not): side A, 1 power for each tile
    // giving VP (they score two at once); side B, 1 power for a dwelling built or an upgrade scoring none. Not in the
    // turn it was placed. What was scored is told by the trigger: a building of theirs on the hex (built or upgraded), a
    // key (a town), anything else spades.
    private static GameState Hourglass(GameState state, Faction faction, int amount, PointsArea? trigger, List<GameEvent> events)
    {
        if (faction != Faction.TimeTravellers || !Plays(state, faction, 1) || state[faction].HourglassResting)
            return state;
        PieceKind? built = trigger is PointsArea.OnHex on && state.Map[on.Hex] is { } piece && piece.Owner == faction
            && piece.Kind != PieceKind.Landscape ? piece.Kind : null;
        int power;
        if (state[faction].LandscapeSide == LandscapeSide.B)
            power = amount == 0 && built is not null ? 1 : 0;
        else if (amount <= 0)
            power = 0;
        else
        {
            int Scores(RoundTileDefinition tile) => built is PieceKind kind ? tile.VictoryPointsFor(kind)
                : trigger is PointsArea.KeyOn ? tile.VictoryPointsPerTown
                : tile.VictoryPointsPerSpade;
            power = Math.Max(1, ScoringTiles(state, faction).Count(tile => Scores(tile) > 0));
        }
        return power > 0 ? GainPower(state, faction, power, PowerSource.Landscape, events) : state;
    }

    // After every move: IKM's Chaos Portal's mark goes once no action is owed; whether the Treasurers' Safe offer holds
    // the round's income (kept while the offer waits).
    private static GameState AfterMoveWithNafghar(GameState before, Move move, GameState after, IReadOnlyList<GameEvent> events)
    {
        if (after.PortalActionAdded && after.ActionsOwed == 0) // IKM's Chaos Portal: its action used or given up
            after = after with { PortalActionAdded = false };
        var income = after.TreasuryOffer is not null
            && (events.Any(e => e is IncomeReceived { Faction: Faction.Treasurers }) || (before.TreasuryIncome && before.TreasuryOffer is not null));
        return after.TreasuryIncome == income ? after : after with { TreasuryIncome = income };
    }

    // Treasurers: the most they may take out of the Safe now (none: nothing offered).
    private static GameState OfferSafeTakeOut(GameState state, Faction faction, int coins, int workers)
    {
        var player = state[faction];
        var most = new Income(Math.Min(coins, player.SafeCoins), Math.Min(workers, player.SafeWorkers), 0, 0);
        return most == default ? state : state with { SafeTakeOut = most };
    }

    // While the Treasurers choose what to take out of the Safe: everything else waits (their Safe offer aside).
    private static MoveResult? SafeTakeOutRefusal(GameState state, Move move) =>
        state.SafeTakeOut is null || move is TakeFromSafe or StoreInTreasury or ChooseForSafe or SetMode or SelectFaction or SetRound || IsEdit(move)
            ? null
            : MoveResult.Rejected(state, $"Waiting for the {Name(Faction.Treasurers)} to choose what to take out of their Safe ({LandscapeSets.Name(state, Faction.Treasurers)}).");

    // Treasurers: what goes into the Safe settled. With the round's income: the Stock Exchange's extra, the Mint's offer.
    private static MoveResult ApplyStoreInTreasuryWithLandscape(GameState state, StoreInTreasury move)
    {
        var result = ApplyStoreInTreasury(state, move);
        var faction = move.Player;
        if (!result.Accepted || !state.TreasuryIncome || state.TreasuryOffer is not Income offer || faction != Faction.Treasurers)
            return result;
        var next = result.State;
        var issues = result.Issues.ToList();
        if (Plays(state, faction, 1))
        {
            int workers = Math.Max(0, offer.Workers - move.Workers) / StockExchangeRate, coins = Math.Max(0, offer.Coins - move.Coins) / StockExchangeRate;
            if (workers + coins > 0)
            {
                next = next.WithPlayer(next[faction] with { SafeWorkers = next[faction].SafeWorkers + workers, SafeCoins = next[faction].SafeCoins + coins });
                issues.Add(new Issue(Severity.Note, $"The {LandscapeSets.Name(state, faction)} adds {Stored(coins, workers)} to the {Name(faction)}' Safe."));
            }
        }
        if (Plays(state, faction, 3) || (Plays(state, faction, 4) && state[faction].LandscapeSide == LandscapeSide.B))
            next = OfferSafeTakeOut(next, faction, MintCoins, MintWorkers);
        return result with { State = next, Issues = issues };
    }

    private static string Stored(int coins, int workers) =>
        string.Join(" and ", new[] { coins > 0 ? $"{coins} coin{(coins == 1 ? "" : "s")}" : null, workers > 0 ? $"{workers} worker{(workers == 1 ? "" : "s")}" : null }
            .Where(part => part is not null));

    // Treasurers with their Emergency Department or Mint: this much out of the Safe, doubled from the supply, onto their
    // board (nothing: given up).
    private static MoveResult ApplyTakeFromSafe(GameState state, TakeFromSafe move)
    {
        if (move.Player != Faction.Treasurers || state.SafeTakeOut is not Income most || !state.IsInGame(move.Player))
            return MoveResult.Rejected(state, "Nothing can be taken out of the Safe now.");
        if (move.Coins < 0 || move.Workers < 0 || move.Coins > most.Coins || move.Workers > most.Workers)
            return MoveResult.Rejected(state, $"At most {most.Coins} coins and {most.Workers} workers come out of the Safe now.");
        var player = state[move.Player];
        var events = new List<GameEvent>();
        var warnings = new List<Issue>();
        var next = state.WithPlayer(player with { SafeCoins = player.SafeCoins - move.Coins, SafeWorkers = player.SafeWorkers - move.Workers })
            with { SafeTakeOut = null };
        if (move.Coins + move.Workers > 0)
            next = Receive(next, move.Player, new Income(2 * move.Coins, 2 * move.Workers, 0, 0), PowerSource.Landscape, events, warnings);
        return MoveResult.Ok(next, events, warnings);
    }
}
