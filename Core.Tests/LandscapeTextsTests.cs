using Core;

namespace Core.Tests;

// The special landscapes' words for the tooltip (LandscapeTexts): every base and Fire & Ice faction has its landscape's,
// under the same name as the rules use; no fan faction has any.
public class LandscapeTextsTests
{
    [Fact]
    public void Every_base_and_Fire_and_Ice_faction_has_its_landscapes_text()
    {
        foreach (Faction faction in Factions.For(GameKind.TerraMystica).Where(f => !Factions.IsFanFaction(f)))
        {
            LandscapeText? text = LandscapeTexts.For(faction);
            Assert.NotNull(text);
            Assert.Equal(Landscapes.Name(faction), text!.Name);
            Assert.False(string.IsNullOrWhiteSpace(text.Prerequisite));
            Assert.False(string.IsNullOrWhiteSpace(text.Cost));
            Assert.False(string.IsNullOrWhiteSpace(text.Effect));
        }
    }

    [Fact]
    public void No_fan_faction_has_a_landscape_text()
    {
        foreach (Faction faction in Enum.GetValues<Faction>().Where(Factions.IsFanFaction))
            Assert.Null(LandscapeTexts.For(faction));
    }
}
