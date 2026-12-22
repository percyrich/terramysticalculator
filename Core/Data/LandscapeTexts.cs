namespace Core;

// The special landscapes in words: name, prerequisite, cost and effect, as the tooltip on a player's board and the
// fan factions' choice of landscape show them. Three sets (LandscapeSets decides which one a game uses):
//   For: the official set, the base and Fire & Ice factions' (null for the fan factions);
//   Ikm: 더 IKM's revisions of it (no prerequisites; new effects for ten of them);
//   Nafghar: the fan factions' ideas, Nafghar's (none for Firewalkers, Kingdom of Ember, Geologists, Changelings).
// Side: a two-sided landscape's side up ("A, Happy times"); Power: a power value other than 1 ("2").
public sealed record LandscapeText(string Name, string Prerequisite, string Cost, string Effect, string? Side = null, string? Power = null);

// One of a fan faction's landscape ideas (Nafghar's): its name, cost and effect. Two-sided: Effect is side A's, EffectB
// side B's, each side named (SideA, SideB). OnRiver: placed on a river hex next to the faction's structure, for a spade
// (the Atlanteans' Sunken Spire). Power: its power value (the Dynion Geifr's are 2, as all their structures).
public sealed record LandscapeIdea(string Name, string Cost, string Effect, string? SideA = null, string? SideB = null,
    string? EffectB = null, bool OnRiver = false, int Power = 1)
{
    public bool TwoSided => EffectB is not null;
}

public static class LandscapeTexts
{
    public const string None = "None", Transforming = "Transforming";

    public static LandscapeText? For(Faction faction) => faction switch
    {
        Faction.Auren => Text(faction, None, Transforming,
            "Each time the Auren reach space 10 of a cult track, they gain 4 VP."),
        Faction.Witches => Text(faction, "2 Temples", Transforming,
            "Each time the Witches found a town, they choose either their usual 5 VP or 3 steps on one cult track."),
        Faction.Alchemists => Text(faction, "Stronghold", Transforming,
            "Once, on placing: the Alchemists advance shipping and/or the spade track without the priest cost. Other costs are paid and VP gained as usual."),
        Faction.Darklings => Text(faction, "Stronghold", Transforming,
            "Counts as a Dwelling for every tile that gives VP for Dwellings."),
        Faction.Cultists => Text(faction, None, Transforming,
            "No effect during play. In the final cult scoring the Cultists win ties: they count as half a step ahead on every track."),
        Faction.Halflings => Text(faction, "Stronghold", Transforming,
            "Transforming a hex directly next to the Driller needs 1 fewer spade (at least 1)."),
        Faction.Dwarves => Text(faction, None, Transforming,
            "Tunnelling from the Great Tunnel may pass 2 hexes instead of 1. Spades from cult bonuses may be used with tunnelling, with no workers paid for the tunnel."),
        Faction.Engineers => Text(faction, None, Transforming,
            "The Engineers may build Land Bridges: from a corner of the Bridge Tower, along the edge shared by the two hexes at that corner, whether they are river or land, occupied or not. A Land Bridge uses a bridge piece, doesn't change adjacency, and counts as a bridge for the Stronghold's bridge VP."),
        Faction.Mermaids => Text(faction, None, "1 spade",
            "Placed on a river hex directly next to a Mermaid structure. Other players can still use that river hex for expansion and indirect adjacency. Shipping works from it as from any structure. It joins a town only by the Mermaids' choice, with the key placed on the Coral Reef."),
        Faction.Swarmlings => Text(faction, "Sanctuary", Transforming,
            "A town holding the Breeding Ground keeps growing. At power 14 it takes a second town tile, at 21 a third, at 28 a fourth. With the Fire 2 favour: 12, 18, 24."),
        Faction.ChaosMagicians => Text(faction, "Stronghold", "Free with the Stronghold",
            "When the Stronghold is built, the Chaos Portal may be placed at once on any free Wasteland hex, anywhere on the map."),
        Faction.Giants => Text(faction, "Temple", Transforming,
            "Once, on placing: the Giants advance one free step on the spade track, gaining its usual 6 VP."),
        Faction.Fakirs => Text(faction, None, Transforming,
            "The Fakirs gain 2 coins every time they use their carpet flight."),
        Faction.Nomads => Text(faction, "Trading House", "Transforming or Sandstorm",
            "When another player builds next to the Trading Camp, the Nomads take power as usual or exactly 1 coin instead, losing no VP."),
        Faction.IceMaidens => Text(faction, None, Transforming,
            "The Ice Maidens gain 1 spade every time they build a Temple, and must spend it at once."),
        Faction.Yetis => Text(faction, None, Transforming,
            "Once, on placing: the Yetis place 2 power tokens from the supply in bowl III."),
        Faction.Acolytes => Text(faction, None, "3 steps down one cult track (transforming any terrain except Ice)",
            "The Acolytes also gain power for power thresholds they pass while moving down cult tracks."),
        Faction.Dragonlords => Text(faction, "Sanctuary", Transforming,
            "At the start of every round, the Dragonlords place 1 power token from the supply in bowl III."),
        Faction.Riverwalkers => Text(faction, None, "1 priest",
            "Placed on a river hex directly next to a Riverwalker structure. Other players can still use that river hex for expansion and indirect adjacency. Shipping works from it as from any structure."),
        Faction.Shapeshifters => Text(faction, None, Transforming,
            "Once, on placing: the Shapeshifters shift for free to any home terrain that is not an opponent's."),
        _ => null,
    };

    // ---------- 더 IKM revisions ----------

    // The faction's landscape in IKM's revisions: no prerequisite; the official effect except for ten of them.
    public static LandscapeText? Ikm(Faction faction) => faction switch
    {
        Faction.Swarmlings => Text(faction, None, Transforming,
            "A town holding the Breeding Ground keeps growing. At power 14 it takes a second town tile, at 21 a third, at 28 a fourth. Fire 2 lowers only the first town: 13, 20, 27."),
        Faction.Alchemists => Text(faction, None, Transforming,
            "Once, on placing: the Alchemists advance the spade track once or twice without the priest cost. Other costs are paid and VP gained as usual."),
        Faction.Darklings => Text(faction, None, Transforming,
            "The Darklings gain 2 VP whenever they both gain a spade by spending a priest and spend that spade adjacent to this landscape."),
        Faction.Cultists => Text(faction, None, Transforming,
            "When another player builds or upgrades next to the Cult Palace: if the Cultists take the power, that player advances 1 step on a cult track of their choice; if the Cultists decline, that player gains 1 power."),
        Faction.ChaosMagicians => Text(faction, None, Transforming,
            "After placing, the Chaos Magicians take another action at once. Their Stronghold costs 1 worker and 1 coin less when built directly next to the Chaos Portal."),
        Faction.Fakirs => Text(faction, None, Transforming,
            "A carpet flight starting from the Flight School has +1 range and gives 2 coins and 2 power. The extra range doesn't count for the network."),
        Faction.IceMaidens => Text(faction, None, Transforming,
            "Every time they build a Temple, the Ice Maidens may spend 1 spade at once on a hex directly next to that Temple or to Winterfall."),
        Faction.Acolytes => Text(faction, None, "3 steps down one cult track (transforming any terrain except Ice)",
            "For each spade from a cult bonus, the Acolytes may turn a hex directly next to the Altar into Volcano instead of taking the cult step. (Transform only; no build.)"),
        Faction.Dragonlords => Text(faction, None, Transforming,
            "Every time the Dragonlords pass with their Sanctuary built, they place 1 power token from the supply in bowl III."),
        Faction.Shapeshifters => Text(faction, None, Transforming,
            "On placing, the Shapeshifters may switch to the terrain the hex had before the transform. If that is another player's home terrain, they switch instead to the nearest terrain on the wheel that isn't (their choice on a tie). At their next pass they switch back, unless they have shifted with their Stronghold since."),
        _ => For(faction) is LandscapeText official ? official with { Prerequisite = None } : null,
    };

    // ---------- Nafghar (fan factions) ----------

    // The fan faction's landscape ideas, in Nafghar's order (idea 1 first); none for a faction without one, or not a fan
    // faction.
    public static IReadOnlyList<LandscapeIdea> Nafghar(Faction faction) =>
        NafgharIdeas.TryGetValue(faction, out var ideas) ? ideas : Array.Empty<LandscapeIdea>();

    private const string EmergencyDepartment =
        "Once, on placing: the Treasurers take up to 2 workers and 3 coins out of the Safe, add as many from the supply, and put them all on their faction board.";
    private const string Mint =
        "Every income phase, after putting resources into the Safe, the Treasurers may take up to 2 workers and 2 coins out of it, add as many from the supply, and put them all on their faction board.";

    private static readonly Dictionary<Faction, LandscapeIdea[]> NafgharIdeas = new()
    {
        [Faction.Architects] = new LandscapeIdea[]
        {
            new("Bridgehead", Transforming,
                "Terraforming and building on a hex joined to the Bridgehead by one of the Architects' bridges needs 2 fewer spades (instead of 1 fewer)."),
            new("Planning Office", Transforming,
                "After passing in round 6, the Architects gain 5 VP for each of their towns where every building is a Dwelling, or every building is a Trading House, or every building is a Temple or the Sanctuary. Bridges may be part of these towns."),
        },
        [Faction.Archivists] = new LandscapeIdea[]
        {
            new("Esoteric Vault", Transforming,
                "Every time the Archivists pass and take a new bonus card, they advance 1 step on any cult track for each coin on that card."),
        },
        [Faction.Atlanteans] = new LandscapeIdea[]
        {
            new("Tidal Forum", Transforming,
                "A town holding the Tidal Forum needs 1 less total power (on top of Fire 2). If the Tidal Forum is in a town with the Atlanteans' Stronghold, the Stronghold's 20 VP needs 12 power instead of 16."),
            new("Abyssal Quarry", Transforming,
                "A bridge the Atlanteans build with their faction ability costs only 1 worker."),
            new("Sunken Spire", "1 spade",
                "Placed on a river hex directly next to an Atlantean structure. Other players can still use that river hex for expansion and indirect adjacency. Shipping works from it as from any structure.",
                OnRiver: true),
        },
        [Faction.ChashDallah] = new LandscapeIdea[]
        {
            new("Grand Eyrie", Transforming,
                "Every time the Chash Dallah advance on the income track, they gain 2 VP."),
            new("Flocking Office", Transforming,
                "Once, on placing: the Chash Dallah advance up to 4 times on the income track without the coin cost. Workers are paid and VP gained as usual."),
            new("Roost of the Exchequer", Transforming,
                "A power action the Chash Dallah pay in coins with their Stronghold ability costs 1 coin less."),
        },
        [Faction.ChildrenOfTheWyrm] = new LandscapeIdea[]
        {
            new("Brood Pit", Transforming,
                "When another player builds or upgrades next to the Brood Pit, taking power costs the Children of the Wyrm 2 VP less instead of 1 less (at least 0)."),
            new("Subterranean Siphon", Transforming,
                "Every time at least one opponent takes power from a Children of the Wyrm build, the Children of the Wyrm may put 1 power token from the supply into bowl I."),
        },
        [Faction.Conspirators] = new LandscapeIdea[]
        {
            new("Hall of the Covenant", Transforming,
                "Once, on placing: the Conspirators take a 3-step favour tile of a cult where their marker is on space 0."),
        },
        [Faction.Djinni] = new LandscapeIdea[]
        {
            new("Esoteric Bazaar", Transforming,
                "Every time the Djinni gain a priest while their priest supply is empty, they take 2 workers instead."),
            new("Mirage Gallery", Transforming,
                "Every time the Djinni gain a priest while their priest supply is empty, they may take one of their priests from the cult board back to their faction board. Their cult marker does not move back."),
        },
        [Faction.DynionGeifr] = new LandscapeIdea[]
        {
            new("High Pasture", Transforming,
                "If placing the High Pasture completes the Dynion Geifr's fifth town, they gain 10 VP.", Power: 2),
            new("Shepherd's Fold", Transforming,
                "Once, on placing: if the Dynion Geifr hold no Earth 1, Water 1 or Air 1 favour tile, they gain 1 VP for each of their structures, the Shepherd's Fold included.",
                Power: 2),
        },
        [Faction.Enlightened] = new LandscapeIdea[]
        {
            new("Temple of Insight", Transforming,
                "Power actions cost the Enlightened 1 more power but give their effect twice. The single-spade action still gives only one build. The Enlightened may no longer take the 2-spade action."),
        },
        [Faction.Goblins] = new LandscapeIdea[]
        {
            new("Sprawling Market", Transforming,
                "While the Goblins hold no treasures, they get +2 coins income."),
            new("Treasure Shrine", Transforming,
                "As their action, the Goblins may spend 1 treasure to choose a cult track and gain 1 priest for every 4 steps they have on it (1 priest at 4–7, 2 at 8–10)."),
        },
        [Faction.Prospectors] = new LandscapeIdea[]
        {
            new("Independent District", Transforming,
                "The Prospectors' Stronghold action also gives 1 coin for each of their own Trading Houses."),
            new("Gold Seam", Transforming,
                "Every time the Prospectors gain one or more spades, they also gain 2 coins (2 coins per gain, however many spades)."),
        },
        [Faction.TimeTravellers] = new LandscapeIdea[]
        {
            new("Perpetual Hourglass", Transforming,
                "Every time the Time Travellers score VP from a scoring tile, they may gain 1 power (once per tile when several score at once). Not on the turn it is placed.",
                SideA: "Happy times", SideB: "Sad times",
                EffectB: "Every time the Time Travellers build or upgrade and score no VP from a scoring tile, they may gain 1 power. Not on the turn it is placed."),
            new("Time Rift", Transforming,
                "In the cult bonus phase the Time Travellers also get the next round's cult bonus, at double its requirement (e.g. 4 steps for a worker). After round 5, the next one is round 1's.",
                SideA: "Back to the future", SideB: "Forward to the past",
                EffectB: "In the cult bonus phase the Time Travellers also get the previous round's cult bonus, at double its requirement. Before round 1, the previous one is round 5's."),
        },
        [Faction.Treasurers] = new LandscapeIdea[]
        {
            new("Stock Exchange", Transforming,
                "In each income phase, for every 3 workers the Treasurers don't put into the Safe, 1 worker from the supply goes into the Safe; the same for every 3 coins."),
            new("Emergency Department", Transforming, EmergencyDepartment),
            new("Mint", Transforming, Mint),
            new("Emergency Department / Mint", Transforming, EmergencyDepartment,
                SideA: "Emergency Department", SideB: "Mint", EffectB: Mint),
        },
        [Faction.Wisps] = new LandscapeIdea[]
        {
            new("Glimmering Pool", Transforming,
                "When a spade from building a Trading House turns a hex to the Wisps' home terrain, they may place the Glimmering Pool on it at once. They may also place it, like a Dwelling, on a Lake hex they reach without a spade, or instead of the Dwelling from their Stronghold. Upgrading a Dwelling directly next to it to a Trading House always costs the reduced 3 coins."),
            new("Lantern Market", Transforming,
                "The Wisps' Trading Houses always cost 2 workers and 3 coins."),
        },
        [Faction.Selkies] = new LandscapeIdea[]
        {
            new("Glacial Warden", Transforming,
                "A Dwelling the Selkies place on a river hex with their faction ability costs no extra worker if one of their bridges is on at least one of its edges."),
            new("Drift Ice", Transforming,
                "When terraforming to place the Drift Ice, the Selkies' shipping range is +1 (on top of the Stronghold's)."),
        },
        [Faction.SnowShamans] = new LandscapeIdea[]
        {
            new("Frozen Totem", Transforming,
                "Every time the Snow Shamans pass, before their faction ability, they gain 1 VP for each shipping and spade advance they haven't made yet."),
        },
    };

    private static LandscapeText Text(Faction faction, string prerequisite, string cost, string effect) =>
        new(Landscapes.Name(faction), prerequisite, cost, effect);
}
