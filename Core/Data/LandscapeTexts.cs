namespace Core;

// The special landscapes in words (Landscapes expansion): name, prerequisite, cost and effect, as the tooltip on a
// player's board shows them. The official set only (the faction's one landscape, Landscapes.Name); null for a faction
// without one (the fan factions). 
public sealed record LandscapeText(string Name, string Prerequisite, string Cost, string Effect);

public static class LandscapeTexts
{
    private const string None = "None", Transforming = "Transforming";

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

    private static LandscapeText Text(Faction faction, string prerequisite, string cost, string effect) =>
        new(Landscapes.Name(faction), prerequisite, cost, effect);
}
