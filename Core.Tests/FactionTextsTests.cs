using Core;

namespace Core.Tests;

// The factions' words for the tooltip on their portraits (FactionTexts).
public class FactionTextsTests
{
    [Fact]
    public void Every_faction_but_the_Auren_has_a_passive_ability()
    {
        foreach (var faction in Enum.GetValues<Faction>())
            foreach (var patched in new[] { false, true })
                Assert.Equal(faction == Faction.Auren, string.IsNullOrWhiteSpace(FactionTexts.For(faction, patched).Ability));
    }

    // Terra Mystica's cards say Dwelling and Trading House, Terra Nova's House, Trading Post and Palace.
    [Fact]
    public void Each_game_uses_its_own_names_for_the_buildings()
    {
        foreach (var faction in Enum.GetValues<Faction>())
        {
            var ability = FactionTexts.For(faction, patched: true).Ability ?? "";
            if (Factions.GameOf(faction) == GameKind.TerraNova)
                Assert.False(ability.Contains("Dwelling") || ability.Contains("Trading House") || ability.Contains("Stronghold"), ability);
            else
                Assert.False(ability.Contains("Trading Post") || ability.Contains("Palace"), ability);
        }
    }

    [Fact]
    public void Only_ice_and_snow_factions_have_words_for_their_terrain()
    {
        foreach (var faction in Enum.GetValues<Faction>())
            Assert.Equal(Factions.Kind(faction) == FactionKind.Ice, FactionTexts.For(faction).Terrain is not null);
    }
}
