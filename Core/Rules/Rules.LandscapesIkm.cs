namespace Core;

// 더 IKM's revisions of the special landscapes (GameOptions.LandscapeSet Ikm; words: LandscapeTexts.Ikm). Where IKM
// changes what a landscape does, the official rules (Rules.Landscapes.cs and where each acts) call here, or skip their
// own effect with !IsIkm. No prerequisites (LandscapeSets.Prerequisite). So far (phase 2a):
//   Swarmlings: Fire 2 lowers only the first town's power (CityPowerNeeded).
//   Alchemists: up to two spade upgrades without the priest, no shipping (LandedIkm, AnotherSpadeUpgrade).
//   Darklings: the Camp is not a dwelling; priest spades score only next to it or within shipping of it, so none
//     before it is placed (PriestSpadePoints; Andrew, 2026-12-22).
//   Chaos Magicians: the Portal is placed like any landscape; another action after placing it, on top of any still
//     owed (three in all when placed in their stronghold's double action: LandedIkm, GameState.PortalActionAdded); their
//     stronghold directly next to it costs 1 worker and 1 coin less (PortalDiscount).
//   Fakirs: a carpet flight from the Flight School reaches 1 further (FlightSchoolReaches) and brings 2 coins and
//     2 power (FlightSchoolBonus); not every flight's 2 coins.
//   Dragonlords: a power token in bowl III when passing with their sanctuary built (PassedWithLandscape); not every
//     round's.
// Phase 2b:
//   Cultists: no tie-break. Another player's build next to the Cult Palace: the Cultists' offer is always asked; taken,
//     the builder owes a cult step (TakeCultStep); declined, the builder gains 1 power (PalaceReaction). With no offer
//     (no power fits), nothing.
//   Ice Maidens: Winterfall's spade with every temple may be given up (as any free spade: FinishSpades), and goes only
//     on a hex directly next to that temple or to Winterfall (GameState.WinterfallTempleHex; WinterfallRefusal).
//   Acolytes: no power on the way down. Between rounds, each cult step owed for a cult bonus spade may instead turn an
//     empty basic hex directly next to the Altar into Volcano (AltarVolcano; another faction's home terrain too).
//   Shapeshifters: the Spectral Polestar offers their home moving to the terrain the hex had before it was transformed
//     (GameState.TerrainBeforeChange), or the nearest on the wheel nobody else has (LandscapeShapeshiftTargets); at
//     their next pass it moves back, unless their stronghold moved it since (PlayerState.PolestarReturnHome).
public static partial class Rules
{
    private const int FakirsFlightSchoolRange = 1, FakirsFlightSchoolCoins = 2, FakirsFlightSchoolPower = 2;
    private const int ChaosPortalDiscount = 1;

    private static bool IsIkm(GameState state) => state.Options.LandscapeSet == LandscapeSet.Ikm;

    // What placing the landscape brings at once where IKM differs (null: the official effect, in Landed).
    private static GameState? LandedIkm(GameState state, Faction faction, List<GameEvent> events)
    {
        if (!IsIkm(state))
            return null;
        var player = state[faction];
        switch (faction)
        {
            case Faction.Darklings: // not a dwelling: no dwelling VP
                return state;
            case Faction.Alchemists: // the spade track, once or twice, without the priest
                var left = Factions.MaxSpadeUpgrades(faction) - player.SpadeUpgrades;
                return left <= 0 ? state
                    : Offer(state, faction, left >= 2 ? LandscapeOffer.Spades | LandscapeOffer.SecondSpades : LandscapeOffer.Spades, events);
            case Faction.ChaosMagicians: // another action at once, on top of any still owed (it may be given up, as their stronghold's second)
                return state with { ActionTaken = false, ActionsOwed = state.ActionsOwed + 1, PortalActionAdded = true };
            case Faction.Shapeshifters: // their home to the hex's old terrain (or the nearest free), if they wish
                return LandscapeShapeshiftTargets(state, faction).Count > 0 ? Offer(state, faction, LandscapeOffer.Shapeshift, events) : state;
            default:
                return null;
        }
    }

    // Alchemists in IKM: after the first spade upgrade, the second is offered too (if there is room for it).
    private static PlayerState AnotherSpadeUpgrade(PlayerState player)
    {
        if (!player.LandscapeOffers.HasFlag(LandscapeOffer.SecondSpades))
            return player;
        var offers = player.LandscapeOffers & ~LandscapeOffer.SecondSpades;
        if (player.SpadeUpgrades < Factions.MaxSpadeUpgrades(player.Faction))
            offers |= LandscapeOffer.Spades;
        return player with { LandscapeOffers = offers };
    }

    // Swarmlings: the power a group needs to hold this many keys in all (town power `needed`, from 1 key): officially
    // `needed` for each; in IKM, Fire 2 lowers only the first, then the usual town power for each more (7: 14, 21, 28;
    // 6: 13, 20, 27).
    public static int CityPowerNeeded(GameState state, int needed, int keys) =>
        IsIkm(state) ? needed + Config.TownPower * (keys - 1) : needed * keys;

    // Darklings: the VP for each priest paid for a spade on this hex. In IKM none unless the hex is next to the Camp or
    // within the Darklings' shipping of it: none at all before the Camp is placed.
    private static int PriestSpadePoints(GameState state, Faction faction, int hex) =>
        IsIkm(state) && faction == Faction.Darklings
        && !(state.LandscapeHex(faction) is int camp && WithinShippingOf(state, faction, camp, hex))
            ? 0
            : Config.DarklingsVictoryPointsPerPriestSpade;

    // Whether the land hex is next to `from` (the faction's bridges count) or across at most its shipping of rivers.
    private static bool WithinShippingOf(GameState state, Faction faction, int from, int hex)
    {
        var shipping = state.ShippingOf(faction);
        var frontier = new List<int> { from };
        var seen = new HashSet<int> { from };
        for (var crossed = 0; frontier.Count > 0; crossed++)
        {
            var next = new List<int>();
            foreach (var at in frontier)
                foreach (var neighbour in AdjacentHexes(state, faction, at))
                {
                    if (neighbour == hex && state.HexTerrain[neighbour] != Terrain.River)
                        return true;
                    if (state.HexTerrain[neighbour] == Terrain.River && crossed < shipping && seen.Add(neighbour))
                        next.Add(neighbour);
                }
            frontier = next;
        }
        return false;
    }

    // Chaos Magicians in IKM: what their stronghold costs less directly next to the Chaos Portal (nothing elsewhere).
    private static Cost PortalDiscount(GameState state, PieceKind kind, Faction faction, int hex) =>
        IsIkm(state) && faction == Faction.ChaosMagicians && kind == PieceKind.Stronghold
        && state.LandscapeHex(faction) is int portal && state.Layout.Neighbours(portal).Contains(hex)
            ? new Cost(Coins: -ChaosPortalDiscount, Workers: -ChaosPortalDiscount)
            : default;

    // Fakirs in IKM: the hex is in reach of a carpet flight from the Flight School (1 further than their range).
    private static bool FlightSchoolReaches(GameState state, Faction faction, int hex) =>
        IsIkm(state) && faction == Faction.Fakirs && state.LandscapeHex(faction) is int school
        && DistanceFrom(state, new[] { school }, hex, SkipRange(state, faction) + FakirsFlightSchoolRange + 1) is int distance
        && distance >= 2;

    // Fakirs in IKM: a carpet flight that can start from the Flight School brings 2 coins and 2 power.
    private static GameState FlightSchoolBonus(GameState state, Faction faction, int hex, List<GameEvent> events)
    {
        if (!FlightSchoolReaches(state, faction, hex))
            return state;
        var coins = state[faction].Coins + FakirsFlightSchoolCoins;
        state = state.WithPlayer(state[faction] with { Coins = coins });
        events.Add(new CoinGained(faction, coins));
        return GainPower(state, faction, FakirsFlightSchoolPower, PowerSource.Landscape, events);
    }

    // On passing, in IKM: the Dragonlords with their Lava Pond and their sanctuary built place a token in bowl III; the
    // Shapeshifters' home moves back where it was before their Spectral Polestar moved it (unless their stronghold has
    // moved it since).
    private static GameState PassedWithLandscape(GameState state, Faction faction, List<GameEvent> events)
    {
        state = PassedWithNafghar(state, faction, events); // Nafghar's (Rules.LandscapesNafghar.cs)
        if (!IsIkm(state) || !state.HasLandscape(faction))
            return state;
        if (faction == Faction.Dragonlords && state.HexesBuiltOnBy(faction).Any(hex => state.Map[hex]!.Value.Kind == PieceKind.Sanctuary))
            return AddTokens(state, faction, 3, Landscapes.DragonlordsTokensPerRound, events);
        if (faction == Faction.Shapeshifters && state[faction].PolestarReturnHome is Terrain back)
            return state.WithPlayer(state[faction] with { ShapeshifterHome = back, PolestarReturnHome = null });
        return state;
    }

    // ---------- Phase 2b ----------

    // Cultists in IKM: the offer to the Cultists comes from another player's build next to their Cult Palace.
    private static bool PalaceOffer(GameState state, PowerOffer offer) =>
        IsIkm(state) && offer.Player == Faction.Cultists && offer.Builder != Faction.Cultists
        && state.LandscapeHex(Faction.Cultists) is int palace
        && OfferNeighbours(state, offer.Player, offer.Builder, offer.Hex).Contains(palace);

    // Cultists in IKM: the Cultists answered an offer from a build next to their Cult Palace. Taken: the builder owes a
    // cult step; declined: the builder gains 1 power.
    private static GameState PalaceReaction(GameState state, PowerOffer offer, bool accepted, List<GameEvent> events)
    {
        if (!PalaceOffer(state, offer))
            return state;
        if (!accepted)
            return GainPower(state, offer.Builder, Config.CultistsPowerWhenDeclined, PowerSource.Landscape, events);
        events.Add(new CultStepOwed(offer.Builder));
        return state.WithPlayer(state[offer.Builder] with { CultStepsOwed = state[offer.Builder].CultStepsOwed + 1 });
    }

    // Ice Maidens in IKM: Winterfall's spade only on a hex directly next to the new temple or to Winterfall.
    private static MoveResult? WinterfallRefusal(GameState state, SpendSpades move)
    {
        if (state.WinterfallTempleHex is not int temple)
            return null;
        var winterfall = state.LandscapeHex(move.Player);
        if (state.Layout.Neighbours(temple).Contains(move.Hex) || (winterfall is int at && state.Layout.Neighbours(at).Contains(move.Hex)))
            return null;
        return MoveResult.Rejected(state, $"Winterfall's spade goes on a hex next to the new temple or to Winterfall.");
    }

    // Acolytes in IKM, between rounds: a cult step owed for a cult bonus spade spent instead on making a hex directly
    // next to their Altar Volcano (empty, a basic terrain).
    private static MoveResult ApplyAltarVolcano(GameState state, AltarVolcano move)
    {
        var faction = move.Player;
        if (faction != Faction.Acolytes || !IsIkm(state))
            return MoveResult.Rejected(state, "Only the Acolytes, with 더 IKM's Altar of Sacrifice, make Volcano with a cult bonus spade.");
        if (state.Phase != Phase.RoundEndSpades || state.ActivePlayer != faction)
            return MoveResult.Rejected(state, $"The {Name(faction)} do this with their cult bonus spades, between rounds.");
        if (state[faction].CultStepsOwed == 0)
            return MoveResult.Rejected(state, $"The {Name(faction)} have no cult bonus spade left.");
        if (state.LandscapeHex(faction) is not int altar)
            return MoveResult.Rejected(state, $"The {Name(faction)} have not placed their {Landscapes.Name(faction)}.");
        if (!state.Layout.Contains(move.Hex) || !state.Layout.Neighbours(altar).Contains(move.Hex))
            return MoveResult.Rejected(state, $"The hex must be directly next to the {Landscapes.Name(faction)}.");
        if (state.IsOccupied(move.Hex) || state.PlacedKeys.Any(key => key.Hex == move.Hex))
            return MoveResult.Rejected(state, "That hex is not empty.");
        if (!Terrains.IsBasic(state.HexTerrain[move.Hex]))
            return MoveResult.Rejected(state, $"{state.HexTerrain[move.Hex]} cannot be made Volcano.");
        var events = new List<GameEvent>();
        var warnings = new List<Issue>();
        var next = ChangeTerrain(state, move.Hex, Terrain.Volcano, events);
        next = next.WithPlayer(next[faction] with { CultStepsOwed = next[faction].CultStepsOwed - 1 });
        if (next[faction].CultStepsOwed == 0 && next[faction].SpadesOwed == 0)
            next = ContinueAfterRoundEnd(next, events, warnings);
        return MoveResult.Ok(next, events, warnings);
    }

    // Every land change remembers the terrain the hex had before it (for IKM's Spectral Polestar).
    private static GameState NoteTerrainBefore(GameState state, int hex, Terrain from)
    {
        var before = state.TerrainBeforeChange ?? new ValueList<Terrain?>(new Terrain?[state.Layout.HexCount]);
        return state with { TerrainBeforeChange = before.SetItem(hex, from) };
    }

    // Shapeshifters: the terrains the Spectral Polestar may move their home to now. Official: any no faction has as its
    // home. IKM: the terrain their landscape's hex had before it was transformed, or, if another faction has it, the
    // nearest on the wheel that nobody else has (both, if two are as near); never their own home.
    public static ValueList<Terrain> LandscapeShapeshiftTargets(GameState state, Faction faction)
    {
        if (!IsIkm(state))
            return ShapeshiftTargets(state, faction);
        if (state.LandscapeHex(faction) is not int hex || state.TerrainBeforeChange?[hex] is not Terrain from || !Terrains.IsBasic(from))
            return ValueList<Terrain>.Empty;
        var taken = state.TakenTerrains(except: faction).ToHashSet();
        var home = state[faction].Home;
        bool Free(Terrain terrain) => !taken.Contains(terrain) && terrain != home;
        if (!taken.Contains(from))
            return from == home ? ValueList<Terrain>.Empty : ValueList.Of(from);
        var wheel = Terrains.Wheel;
        var at = wheel.IndexOf(from);
        for (var distance = 1; distance <= wheel.Length / 2; distance++)
        {
            var nearest = new[] { wheel[(at + distance) % wheel.Length], wheel[(at - distance + wheel.Length) % wheel.Length] }
                .Where(Free).Distinct().ToArray();
            if (nearest.Length > 0)
                return new ValueList<Terrain>(nearest);
        }
        return ValueList<Terrain>.Empty;
    }
}
