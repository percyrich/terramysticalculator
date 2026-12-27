namespace Core;

// What a faction's portrait says of it (the tooltip): the terrain it builds on, if that isn't simply one of the wheel's,
// and its passive ability: what it always has, not what its Stronghold (Terra Nova: a Palace) brings. Null: nothing to say.
public sealed record FactionText(string? Terrain, string? Ability);

public static class FactionTexts
{
    // patched: Terra Nova's community patch is in use (TerraNovaOptions.CommunityPatch).
    public static FactionText For(Faction faction, bool patched = false) => new(TerrainOf(faction), Ability(faction, patched));

    private static string? TerrainOf(Faction faction) => Factions.Kind(faction) != FactionKind.Ice ? null
        : Factions.GameOf(faction) == GameKind.TerraNova
            ? "Snow. Any terrain becomes Snow for 1 spade, and Snow becomes any other terrain for 1 spade."
            : "Ice. A hex takes as many spades to become Ice as it would to become their starting terrain; the starting terrain itself takes 1.";

    private static string? Ability(Faction faction, bool patched) => faction switch
    {
        // ---------- Terra Mystica ----------
        Faction.Witches => "5 extra VP for every town they found.",
        Faction.Giants => "Transforming a hex always takes exactly 2 spades, whatever the terrain.",
        Faction.ChaosMagicians => "Start with only 1 Dwelling, placed after everyone else's. Take 2 favour tiles instead of 1 for every Temple and Sanctuary.",
        Faction.Nomads => "Start with 3 Dwellings.",
        Faction.Fakirs => "Carpet flight: may skip 1 hex to reach the hex they transform or build on, for 1 priest, scoring 4 VP. Every town tile with shipping adds 1 to the range. No shipping, and only 1 spade upgrade.",
        Faction.Halflings => "1 VP for every spade they use.",
        Faction.Cultists => "When they build or upgrade next to opponents: if any opponent takes the power, the Cultists advance 1 step on a cult track of their choice. If every opponent declines, they gain 1 power.",
        Faction.Alchemists => "At any time in their turn, may trade 1 VP for 1 coin, or 2 coins for 1 VP.",
        Faction.Darklings => "Spades cost 1 priest each instead of workers, and every spade paid for scores 2 VP. No spade upgrades.",
        Faction.Mermaids => "May skip 1 river hex when founding a town. The town tile goes on that river hex.",
        Faction.Swarmlings => "3 extra workers for every town they found.",
        Faction.Dwarves => "Tunnelling: may skip 1 hex to reach the hex they transform or build on, for 2 workers, scoring 4 VP. No shipping.",
        Faction.Engineers => "As an action, any number of times a round, may build a bridge for 2 workers.",

        // ---------- Fire & Ice ----------
        Faction.IceMaidens => "Start with a favour tile of their choice.",
        Faction.Yetis => "Power actions cost 1 power less. Their Stronghold and Sanctuary have a power value of 4.",
        Faction.Dragonlords => "Build on Volcano. Turning a hex into Volcano removes 1 of their power tokens from the game, or 2 on another faction's home terrain. Every spade they gain is a new power token in bowl I instead.",
        Faction.Acolytes => "Build on Volcano. Turning a hex into Volcano costs 3 steps down one cult track, or 4 on another faction's home terrain. Every spade they gain is a step on a cult track of their choice instead.",
        Faction.Riverwalkers => "Build on any terrain they have unlocked, but only next to a river and reached by shipping. Never transform. Start with one terrain unlocked; when they gain a priest, they may unlock another instead, for 1 coin, or 2 for another faction's home terrain.",
        Faction.Shapeshifters => "When they build or upgrade next to opponents: if any opponent takes the power, they may pay 1 VP for a new power token in bowl III. If every opponent declines, they gain 1 power.",

        // ---------- Fan factions ----------
        Faction.Architects => "As an action, any number of times a round, may build a bridge for 1 priest. Each of their bridges adds 1 power to a town it touches, and saves 1 spade when they transform and build on the hex at its other end.",
        Faction.Treasurers => "Except in the last round, may put any coins, workers and priests from their income into the Safe. When the next round begins, everything in it comes back doubled.",
        Faction.Djinni => "Start with 2 steps on one cult track of their choice, and 3 magic lamps. As an action, may spend a lamp to swap their markers on two cult tracks.",
        Faction.Archivists => "The game has 1 extra pass tile. When they pass, they gain 2 power for every coin on the pass tile they take. No cult bonuses at the end of a round.",
        Faction.TimeTravellers => "Score the round tiles of the previous and the next round instead of the current one's (round 6 comes before round 1). No spade upgrades.",
        Faction.Prospectors => "Spades cost 4 coins each instead of workers. Every one bought brings 1 VP and 1 power, but doesn't score the round tile. Spades they gain are priests instead. No spade upgrades.",
        Faction.Goblins => "Start with 1 treasure, and gain 1 for every Temple and Sanctuary. As an action, may spend a treasure for one of: 1 power per Dwelling, 2 coins per Trading House, 1 worker per Temple, or cult steps: 1 for the Stronghold and 2 for the Sanctuary.",
        Faction.ChildrenOfTheWyrm => "Every building costs double the coins with no opponent next to it. Taking power from an opponent's build costs 1 VP less. Every power token they burn moves 2 others to bowl III instead of 1.",
        Faction.Wisps => "Every Trading House they build brings 1 free spade for a hex next to it. Nothing can be built there with that spade.",
        Faction.Atlanteans => "Start with their Stronghold, placed after everyone's Dwellings, and a town tile on it. When its town reaches power 7, 10 and 16, they gain a shipping upgrade, 2 steps on every cult track, and 20 VP. As an action, may build a bridge for 2 workers.",
        Faction.ChashDallah => "As an action, may advance 1 step on their income track for 2 workers and 2 coins. The 5 steps add 2 coins, 1 worker, 2 coins, 1 worker and 2 coins to their income, and score 0, 1, 2, 3 and 4 VP. No spade upgrades.",
        Faction.Enlightened => "Spades cost 3 power each instead of workers (2, then 1, with upgrades). Temples, the Sanctuary and the Stronghold cost priests instead of workers. At any time in their turn, may buy a new power token in bowl I for 1 coin.",
        Faction.Conspirators => "2 coins with every favour tile they take.",
        Faction.DynionGeifr => "All their buildings have a power value of 2. Start with the Fire 2 favour tile. A priest converts to 2 workers and 2 coins.",
        Faction.Selkies => "May build a Dwelling on a river hex next to two of their buildings that don't touch each other. It costs 1 extra worker, scores 2 VP and can't be upgraded.",
        Faction.SnowShamans => "Never pay for shipping or spade upgrades. Every time they pass, they take one of them for free, without its VP.",
        Faction.Firewalkers => "Build on Volcano. Turning a hex into Volcano costs 4 VP, or 6 on another faction's home terrain. Their VP can't fall behind their pyro token, which starts 4 behind. At any time in their turn, it may move 1 forward for 1 power. Every spade they gain moves it 4 back instead.",
        Faction.KingdomOfEmber => "Build on Volcano. Every spade they gain puts 1 lava under a Dwelling instead; every upgrade does too, and brings 1 power. As an action, a building with lava under it may flow along a path, leaving Volcano on the hexes behind it. Never transform.",
        Faction.Geologists => "Build on their starting terrain, or one next to a terrain covered by a rock on their wheel; building there covers it. Once all 7 are covered, every rock comes off. Never transform: every spade they gain places or removes a rock instead.",
        Faction.Changelings => "Have three terrains: their starting terrain and two more. Each building has the colour of one of them: a Dwelling goes on that terrain, and can only be upgraded to a building of the same colour.",

        // ---------- Terra Nova ----------
        Faction.WaterSprites => patched ? "4 extra VP or 8 coins for every town they found." : "4 extra VP for every town they found.",
        Faction.SeaDogs => "May skip 1 river hex when founding a town. The key token goes on that river hex.",
        Faction.Leprechauns => patched ? "2 power for every spade they pay for with coins." : "2 power for every spade they use.",
        Faction.Inventors => $"Whenever an opponent builds a House, they gain power: {OthersBuild(patched)}.",
        Faction.Faeries => "2 extra power in their income every round.",
        Faction.Druids => "At any time in their turn, and between rounds, may turn 3 power into 2 VP.",
        Faction.Golems => "When they pass, 1 VP for each of their Trading Posts on the map. With only one, 2 VP.",
        Faction.FireSprites => "Power actions cost 1 power less.",
        Faction.SunWorshippers => patched ? "Start with 3 Houses. The extra one is placed before anyone else's." : "Start with 3 Houses.",
        Faction.SandCats => $"Whenever an opponent upgrades a building, they gain coins: {OthersBuild(patched)}.",
        Faction.ArcticBeavers => "When they pass, 1 spade for a hex next to one of their buildings. Nothing can be built with it.",
        Faction.SnowSprites => "May burn power: remove a token in bowl II from the game to move another from bowl II to bowl III.",
        _ => null, // the Auren have none
    };

    // As Rules.PerOthersBuild.
    private static string OthersBuild(bool patched) => patched ? "3 with two players, 2 with three, 1 with four" : "2 with two players, 1 with more";
}
