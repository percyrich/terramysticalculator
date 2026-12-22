using Core;
using static Core.Tests.TestHelpers;

namespace Core.Tests;

// 더 IKM's revisions of the special landscapes (Rules.LandscapesIkm.cs), phase 2a. Each starts as LandscapeTests does
// (one faction alone, Calculator, Free play, base map) and switches the game to IKM's set (Ikm).
// Base map hexes: row 0 is 0 to 12 left to right (4 Desert, 5 Wasteland, 6 Plains, 7 Swamp, 9 Forest), each next to
// the ones beside it. Darklings or Alchemists on Swamp 7 and 17; Chaos Magicians on Wasteland 5; Fakirs on Desert 4
// and 88.
public class IkmLandscapeTests
{
    private const Faction Al = Faction.Alchemists, Dk = Faction.Darklings, CM = Faction.ChaosMagicians, Fk = Faction.Fakirs,
        Sw = Faction.Swarmlings;

    private static GameState Ikm(GameState s) => s with { ChosenOptions = s.Options with { LandscapeSet = LandscapeSet.Ikm } };

    private static GameState Rich(GameState s, Faction f) => s.WithPlayer(s[f] with { Coins = 30, Workers = 30 });

    // The faction's landscape put straight onto the hex.
    private static GameState Landscape(GameState s, Faction f, int hex) =>
        s with { Map = s.Map.SetItem(hex, new Piece(f, PieceKind.Landscape, 0)) };

    // ---------- Swarmlings ----------

    [Fact]
    public void Fire_2_lowers_only_the_first_town_of_the_Breeding_Grounds_city()
    {
        var s = Play(Solo(Sw, 3, 10));
        Assert.Equal(new[] { 12, 18, 24 }, new[] { 2, 3, 4 }.Select(keys => Rules.CityPowerNeeded(s, 6, keys)));
        Assert.Equal(new[] { 13, 20, 27 }, new[] { 2, 3, 4 }.Select(keys => Rules.CityPowerNeeded(Ikm(s), 6, keys)));
        Assert.Equal(new[] { 14, 21, 28 }, new[] { 2, 3, 4 }.Select(keys => Rules.CityPowerNeeded(Ikm(s), 7, keys)));
    }

    // ---------- Alchemists ----------

    [Fact]
    public void The_Gloomy_Workshop_offers_two_spade_upgrades_without_a_priest_and_no_shipping()
    {
        var s = Ikm(Rich(Play(Solo(Al, 7, 17)), Al)); // no stronghold needed
        s = PlayFrom(s, new PlaceLandscape(Al, 6));      // Plains to Swamp
        Assert.Equal(LandscapeOffer.Spades | LandscapeOffer.SecondSpades, s[Al].LandscapeOffers);

        var first = PlayFrom(s, new UpgradeSpades(Al));
        Assert.Equal(s[Al].SpadeUpgrades + 1, first[Al].SpadeUpgrades);
        Assert.Equal(LandscapeOffer.Spades, first[Al].LandscapeOffers);
        var second = PlayFrom(first, new UpgradeSpades(Al));
        Assert.Equal(s[Al].SpadeUpgrades + 2, second[Al].SpadeUpgrades);
        Assert.Equal(LandscapeOffer.None, second[Al].LandscapeOffers);
        Assert.Equal(0, second[Al].PriestDebt);
    }

    // ---------- Darklings ----------

    [Fact]
    public void Priest_spades_score_only_by_the_Camp_and_the_Camp_is_not_a_dwelling()
    {
        var official = Landscape(Rich(Play(Solo(Dk, 7, 17)), Dk), Dk, 6);
        var ikm = Ikm(official);
        int Gain(GameState s, int hex) => PlayFrom(s, new TransformTerrain(Dk, hex, Terrain.Swamp))[Dk].VictoryPoints - s[Dk].VictoryPoints;
        Assert.Equal(Gain(official, 5), Gain(ikm, 5)); // next to the Camp: 2 VP a priest as ever
        Assert.True(Gain(ikm, 8) < Gain(official, 8));  // away from it (next to their 7): none for the priests
        var noCamp = Rich(Play(Solo(Dk, 7, 17)), Dk);
        Assert.True(Gain(Ikm(noCamp), 6) < Gain(noCamp, 6)); // before the Camp is placed: none either
        var camp = new Piece(Dk, PieceKind.Landscape, 0);
        Assert.Equal(PieceKind.Dwelling, LandscapeSets.CountsAs(official, camp));
        Assert.Equal(PieceKind.Landscape, LandscapeSets.CountsAs(ikm, camp));
    }

    // ---------- Chaos Magicians ----------

    [Fact]
    public void The_Chaos_Portal_is_placed_like_any_landscape_and_gives_another_action()
    {
        var s = Ikm(Rich(Play(Solo(CM, 5)), CM));
        var placed = PlayFrom(s, new PlaceLandscape(CM, 4)); // Desert to Wasteland, next to their 5
        Assert.Equal(4, placed.LandscapeHex(CM));
        Assert.False(placed.ActionTaken);
        Assert.Equal(1, placed.ActionsOwed);
        Assert.Equal(Factions.BuildingCost(CM, PieceKind.Stronghold) + new Cost(-1, -1), Rules.UpgradeCost(placed, PieceKind.Stronghold, CM, 5));
        Assert.Equal(Factions.BuildingCost(CM, PieceKind.Stronghold), Rules.UpgradeCost(placed, PieceKind.Stronghold, CM, 7)); // not next to it
    }

    [Fact]
    public void The_Chaos_Portal_placed_in_a_double_action_makes_three_actions()
    {
        var s = Ikm(Rich(Play(Solo(CM, 5)), CM));
        var first = PlayFrom(s with { ActionsOwed = 2 }, new PlaceLandscape(CM, 4)); // as the double action's first
        Assert.Equal(2, first.ActionsOwed);
        Assert.False(first.ActionTaken);
        Assert.True(first.PortalActionAdded);
        var second = PlayFrom(s with { ActionsOwed = 1 }, new PlaceLandscape(CM, 4)); // as its second
        Assert.Equal(1, second.ActionsOwed);
        Assert.False(second.ActionTaken);
    }

    // ---------- Cultists ----------

    // The Cultists on Plains 6 and 107, the Witches on 9 and 60; the Cult Palace on 8, next to 9; Witches to build on 21
    // (made Forest), next to their 9 and the Palace. The Witches' turn.
    private static GameState PalaceGame(bool ikm)
    {
        var s = Play(StartWith(new[] { Faction.Cultists, Faction.Witches }, 6, 9, 60, 107));
        s = Landscape(s, Faction.Cultists, 8) with { HexTerrain = s.HexTerrain.SetItem(21, Terrain.Forest), ActivePlayer = Faction.Witches };
        return ikm ? Ikm(s) : s;
    }

    [Fact]
    public void A_build_next_to_the_Cult_Palace_brings_the_builder_a_step_or_a_power()
    {
        var build = Build(Faction.Witches, 2, 21);
        Assert.Empty(PlayFrom(PalaceGame(ikm: false), build).PowerOffers); // official: 1 free power, taken without asking
        var built = PlayFrom(PalaceGame(ikm: true), build);
        Assert.Equal(Faction.Cultists, Assert.Single(built.PowerOffers).Player); // always asked
        var accepted = PlayFrom(built, Accept(Faction.Cultists));
        Assert.Equal(built[Faction.Witches].CultStepsOwed + 1, accepted[Faction.Witches].CultStepsOwed);
        var declined = PlayFrom(built, Decline(Faction.Cultists));
        Assert.Equal(built[Faction.Witches].CultStepsOwed, declined[Faction.Witches].CultStepsOwed);
        Assert.NotEqual(built[Faction.Witches].Power, declined[Faction.Witches].Power); // 1 power
    }

    // ---------- Fakirs ----------

    [Fact]
    public void A_carpet_flight_from_the_Flight_School_reaches_one_further_and_brings_coins()
    {
        var official = Landscape(Rich(Play(Solo(Fk, 4, 88)), Fk), Fk, 6);
        var ikm = Ikm(official);
        Assert.Equal(Reach.None, Rules.ReachOf(official, Fk, 9, allowSkip: true)); // 3 from the school, 5 from their 4
        Assert.Equal(Reach.Carpet, Rules.ReachOf(ikm, Fk, 9, allowSkip: true));
        var flown = PlayFrom(ikm, new TransformTerrain(Fk, 9, Terrain.Desert));
        Assert.Equal(ikm[Fk].Coins + 2, flown[Fk].Coins);
        var near = PlayFrom(official, new TransformTerrain(Fk, 8, Terrain.Desert)); // official: 2 coins every flight
        Assert.Equal(official[Fk].Coins + 2, near[Fk].Coins);
    }
}
