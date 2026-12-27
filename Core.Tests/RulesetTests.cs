using System.Collections.Immutable;
using Core;

namespace Core.Tests;

// What differs from one game of the family to another (Ruleset), and what the rules need for a game other than Terra
// Mystica: a map with rows of one length, a shorter terrain wheel.
public class RulesetTests
{
    [Fact]
    public void Every_game_has_a_ruleset_of_its_own()
    {
        foreach (var game in Enum.GetValues<GameKind>())
            Assert.Equal(game, Rulesets.Of(game).Game);
    }

    [Fact]
    public void Before_a_game_is_chosen_the_rules_are_Terra_Mystica_s()
    {
        Assert.Null(GameState.Initial.Game);
        Assert.Same(Rulesets.TerraMystica, GameState.Initial.Ruleset);
    }

    [Fact]
    public void The_key_bank_holds_only_the_game_s_own_tokens()
    {
        var bank = KeyTiles.FullBank();
        for (var id = 0; id < KeyTiles.Count; id++)
            Assert.Equal(KeyTiles.All[id].Game == GameKind.TerraMystica ? KeyTiles.All[id].Copies : 0, bank[id].Count);
    }

    [Fact]
    public void With_rows_of_one_length_every_second_row_sits_half_a_hex_to_the_right()
    {
        // 0 1 2
        //  3 4 5
        // 6 7 8
        var layout = Maps.Parse("PPP", "PPP", "PPP").Layout;
        Assert.Equal(new[] { false, true, false }, new[] { 0, 1, 2 }.Select(layout.IsShifted));
        Assert.Equal(new[] { 1, 3 }, layout.Neighbours(0).OrderBy(h => h));
        Assert.Equal(new[] { 1, 2, 3, 5, 7, 8 }, layout.Neighbours(4).OrderBy(h => h));
        Assert.Equal(new[] { 2, 4, 8 }, layout.Neighbours(5).OrderBy(h => h));
        Assert.Equal(new[] { 4, 5, 7 }, layout.Neighbours(8).OrderBy(h => h));
    }

    [Fact]
    public void Spades_go_round_whichever_wheel_they_are_given()
    {
        var five = ImmutableArray.Create(Terrain.Wasteland, Terrain.Desert, Terrain.Swamp, Terrain.Lake, Terrain.Forest);
        Assert.Equal(1, Terrains.Spades(five, Terrain.Desert, Terrain.Swamp)); // 2 on Terra Mystica's, past Plains
        Assert.Equal(1, Terrains.Spades(five, Terrain.Forest, Terrain.Wasteland)); // wraps round
        Assert.Equal(2, Terrains.Spades(five, Terrain.Wasteland, Terrain.Lake));
        Assert.Null(Terrains.Spades(five, Terrain.Plains, Terrain.Desert)); // not on this wheel
    }
}
