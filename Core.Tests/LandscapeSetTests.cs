using Core;
using static Core.Tests.TestHelpers;

namespace Core.Tests;

// The landscape sets (LandscapeSets, Rules.LandscapeSets.cs): choosing them with the game, a fan faction's choice of
// landscape as it joins, two-sided landscapes, IKM's missing prerequisites, names, words and the log.
// Base map hexes: Witches on Forest 9 and 60, Lake 10 next to 9; Time Travellers on Plains 16 and 107, Desert 4 next to 16.
public class LandscapeSetTests
{
    private const Faction W = Faction.Witches, Au = Faction.Auren, Tr = Faction.Treasurers, Av = Faction.Archivists,
        TT = Faction.TimeTravellers, Fw = Faction.Firewalkers;

    private static readonly GameOptions Nafghar = GameOptions.All with { FanFactions = true, FanFactionLandscapes = true };

    private static GameState Rich(GameState s, Faction f) => s.WithPlayer(s[f] with { Coins = 30, Workers = 30 });

    private static string Refusal(GameState s, Move move) => Assert.Single(Rules.Apply(s, move).Issues).Message;

    // Solo (TestHelpers) in Calculator with these options, the faction joining with this landscape idea.
    private static Move[] SoloWith(GameOptions options, Faction f, int idea, params int[] hexes)
    {
        var moves = Solo(f, hexes);
        moves[0] = new ChooseGame(GameKind.TerraMystica, options with { Calculator = true });
        var join = Array.FindIndex(moves, move => move is AddPlayer);
        moves[join] = new AddPlayer(f, idea);
        return moves;
    }

    // ---------- Choosing the sets ----------

    [Fact]
    public void The_fan_factions_and_the_special_landscapes_can_be_played_together()
    {
        Assert.True(Rules.Apply(GameState.Initial, new ChooseGame(GameKind.TerraMystica, GameOptions.All with { FanFactions = true })).Accepted);
        Assert.True(Rules.Apply(GameState.Initial, new ChooseGame(GameKind.TerraMystica, Nafghar)).Accepted);
        Assert.Equal("Nafghar's landscapes need both the fan factions and the special landscapes.",
            Refusal(GameState.Initial, new ChooseGame(GameKind.TerraMystica, Nafghar with { Landscapes = false })));
        Assert.Equal("Nafghar's landscapes need both the fan factions and the special landscapes.",
            Refusal(GameState.Initial, new ChooseGame(GameKind.TerraMystica, Nafghar with { FanFactions = false })));
    }

    [Fact]
    public void The_log_names_the_sets_chosen()
    {
        var options = Nafghar with { LandscapeSet = LandscapeSet.Ikm };
        var move = new ChooseGame(GameKind.TerraMystica, options);
        var result = Rules.Apply(GameState.Initial, move);
        Assert.Contains("special landscapes (더 IKM revisions, Nafghar)", GameLog.Describe(GameState.Initial, move, result.Events, result.State));
        Assert.Equal("", LandscapeSets.OptionsNote(GameOptions.All)); // the official set alone: as before
    }

    // ---------- A fan faction's choice ----------

    [Fact]
    public void A_fan_faction_with_a_choice_picks_one_of_its_landscapes_as_it_joins()
    {
        var s = Choosing(Nafghar, 2);
        Assert.Equal("The Treasurers must choose one of their 4 landscapes as they join.", Refusal(s, new AddPlayer(Tr)));
        Assert.Equal("The Treasurers must choose one of their 4 landscapes as they join.", Refusal(s, new AddPlayer(Tr, 5)));
        var move = new AddPlayer(Tr, 4);
        var result = Rules.Apply(s, move);
        Assert.True(result.Accepted);
        Assert.Equal(4, result.State[Tr].LandscapeIdea);
        Assert.Equal("Emergency Department / Mint", LandscapeSets.Name(result.State, Tr));
        Assert.True(LandscapeSets.IsTwoSided(result.State, Tr));
        Assert.EndsWith("(landscape: Emergency Department / Mint)", GameLog.Describe(s, move, result.Events, result.State));
    }

    [Fact]
    public void A_fan_faction_with_one_landscape_gets_it_without_choosing()
    {
        var s = Choosing(Nafghar, 2);
        var joined = PlayFrom(s, new AddPlayer(Av));
        Assert.Equal(1, joined[Av].LandscapeIdea);
        Assert.Equal("Esoteric Vault", LandscapeSets.Name(joined, Av));
        Assert.Equal("The Archivists have no landscape to choose in this game.", Refusal(s, new AddPlayer(Av, 1)));
    }

    [Fact]
    public void Without_Nafghar_or_an_idea_of_his_a_fan_faction_has_no_landscape()
    {
        var without = PlayFrom(Choosing(GameOptions.All with { FanFactions = true }, 2), new AddPlayer(Tr));
        Assert.False(LandscapeSets.HasOne(without, Tr));
        Assert.Equal(0, without[Tr].LandscapeIdea);
        Assert.Null(LandscapeSets.Text(without, Tr));

        var firewalkers = PlayFrom(Choosing(Nafghar, 2), new AddPlayer(Fw)); // Nafghar gave them none
        Assert.False(LandscapeSets.HasOne(firewalkers, Fw));
        Assert.Equal("The Firewalkers have no special landscape in this game.", Refusal(firewalkers, new PlaceLandscape(Fw, 0)));
    }

    [Fact]
    public void A_base_faction_chooses_no_landscape()
    {
        Assert.Equal("The Auren have no landscape to choose in this game.", Refusal(Choosing(Nafghar, 2), new AddPlayer(Au, 1)));
    }

    // ---------- Sides ----------

    [Fact]
    public void A_two_sided_landscape_is_placed_with_either_side_up()
    {
        var s = Rich(Play(SoloWith(Nafghar, TT, 1, 16, 107)), TT);
        var move = new PlaceLandscape(TT, 4, LandscapeSide.B);
        var result = Rules.Apply(s, move);
        Assert.True(result.Accepted);
        Assert.Equal(LandscapeSide.B, result.State[TT].LandscapeSide);
        Assert.StartsWith("Time Travellers place their Perpetual Hourglass (side B, Sad times) at ",
            GameLog.Describe(s, move, result.Events, result.State));
        Assert.Equal("B, Sad times", LandscapeSets.Text(result.State, TT, LandscapeSide.B)!.Side);
        Assert.StartsWith("Every time the Time Travellers build or upgrade", LandscapeSets.Text(result.State, TT, LandscapeSide.B)!.Effect);
    }

    [Fact]
    public void A_one_sided_landscape_has_no_side_B()
    {
        var s = Rich(Play(Solo(Au, 9, 60)), Au);
        Assert.Equal("The Auren' Tree of Serenity has only one side.", Refusal(s, new PlaceLandscape(Au, 10, LandscapeSide.B)));
    }

    // ---------- IKM ----------

    [Fact]
    public void IKMs_landscapes_have_no_prerequisites()
    {
        var s = Rich(Play(Solo(W, 9, 60)), W);
        Assert.False(Rules.Apply(s, new PlaceLandscape(W, 10)).Accepted); // official: 2 temples first
        var ikm = s with { ChosenOptions = s.Options with { LandscapeSet = LandscapeSet.Ikm } };
        Assert.Null(LandscapeSets.Prerequisite(ikm, W));
        Assert.True(Rules.Apply(ikm, new PlaceLandscape(W, 10)).Accepted);
        Assert.Equal(LandscapeTexts.None, LandscapeSets.Text(ikm, W)!.Prerequisite);
        Assert.Equal(LandscapeTexts.For(W)!.Effect, LandscapeSets.Text(ikm, W)!.Effect); // the Witches' effect unchanged
        Assert.StartsWith("The Darklings gain 2 VP", LandscapeTexts.Ikm(Faction.Darklings)!.Effect);
    }

    // ---------- Words ----------

    [Fact]
    public void Every_idea_has_its_words_and_two_sided_ones_both_sides()
    {
        foreach (Faction faction in Enum.GetValues<Faction>().Where(Factions.IsFanFaction))
            foreach (LandscapeIdea idea in LandscapeTexts.Nafghar(faction))
            {
                Assert.False(string.IsNullOrWhiteSpace(idea.Name));
                Assert.False(string.IsNullOrWhiteSpace(idea.Effect));
                Assert.Equal(idea.TwoSided, idea.SideA is not null && idea.SideB is not null);
            }
        Assert.Empty(LandscapeTexts.Nafghar(Faction.KingdomOfEmber));
        Assert.Equal(4, LandscapeTexts.Nafghar(Tr).Count);
        Assert.Equal("2", LandscapeSets.Text(LandscapeTexts.Nafghar(Faction.DynionGeifr)[0]).Power);
        foreach (Faction faction in Factions.For(GameKind.TerraMystica).Where(f => !Factions.IsFanFaction(f)))
            Assert.Equal(Landscapes.Name(faction), LandscapeTexts.Ikm(faction)!.Name);
    }
}
