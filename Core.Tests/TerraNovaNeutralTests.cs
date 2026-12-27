using Core;
using static Core.Tests.TestHelpers;

namespace Core.Tests;

// Terra Nova's two-player variants: the marked hexes, and the neutral houses of the Planner and the Lucky Digger.
public class TerraNovaNeutralTests
{
    private const Faction Fa = Faction.Faeries;      // Forest
    private const Faction Le = Faction.Leprechauns;  // Swamp

    private static GameState AtTheMap(TwoPlayerVariant variant) =>
        Play(new ChooseGame(GameKind.TerraNova, new GameOptions(TerraNova: new TerraNovaOptions(variant))));

    // Everything chosen up to the pass tiles.
    private static GameState AfterPassTiles(TwoPlayerVariant variant) => PlayFrom(AtTheMap(variant),
        new Move[] { new ChooseMap(MapId.TerraNova) }
            .Concat(RoundTiles.For(GameKind.TerraNova).Take(5).Select(tile => (Move)new ChooseRoundTile(tile))).Append(new ConfirmRoundTiles())
            .Concat(PassTiles.For(GameKind.TerraNova).Take(5).Select(tile => (Move)new AddPassTile(tile))).Append(new ConfirmPassTiles()).ToArray());

    // The factions, their houses (on hexes that aren't marked: 4, 16; 3, 11) and pass tiles.
    private static GameState ToRoundOne(GameState s) => PlayFrom(s, new AddPlayer(Fa), new AddPlayer(Le), new ConfirmFactions(),
        StartAt(Fa, 0, 4), StartAt(Le, 0, 3), StartAt(Le, 1, 11), StartAt(Fa, 1, 16),
        new PickPassTile(Le, s.PassTileBank[0]!.Value), new PickPassTile(Fa, s.PassTileBank[2]!.Value));

    // Both pass; whatever comes between the rounds is left to the test.
    private static GameState EndRound(GameState s)
    {
        for (var i = 0; i < 2; i++)
        {
            var player = s.ActivePlayer!.Value;
            s = PlayFrom(s, new Pass(player, s.PassTileBank.OfType<int>().First()), End(player));
        }
        return s.Phase == Phase.RoundEndConversions ? PlayFrom(s, new FinishConversions()) : s;
    }

    private static string Refusal(GameState state, Move move)
    {
        var result = Rules.Apply(state, move);
        Assert.False(result.Accepted, $"{move} should have been refused.");
        return result.Issues[0].Message;
    }

    // ---------- The marked hexes ----------

    [Fact]
    public void The_standard_map_has_four_marked_hexes_of_each_terrain()
    {
        Assert.Equal(20, Maps.TerraNovaNeutralMarks.Distinct().Count());
        Assert.Null(Rules.NeutralMarkProblem(Maps.TerraNova.HexTerrain, Maps.TerraNovaNeutralMarks));
        Assert.Equal(20, PlayFrom(AtTheMap(TwoPlayerVariant.Planner), new ChooseMap(MapId.TerraNova)).NeutralMarks!.Value.Count);
        Assert.Null(PlayFrom(AtTheMap(TwoPlayerVariant.None), new ChooseMap(MapId.TerraNova)).NeutralMarks);
    }

    [Fact]
    public void A_custom_map_needs_exactly_four_of_each_marked_for_the_variants_only()
    {
        var rows = Maps.Rows(Maps.TerraNova.Layout, Maps.TerraNova.HexTerrain);
        var marks = Maps.TerraNovaNeutralMarks;
        var s = AtTheMap(TwoPlayerVariant.LuckyDigger);
        Assert.Contains("exactly 4", Refusal(s, new ChooseCustomMap(rows)));
        Assert.Contains("Lake has 3", Refusal(s, new ChooseCustomMap(rows, marks.RemoveAt(marks.IndexOf(12)))));
        Assert.Contains("Forest has 5", Refusal(s, new ChooseCustomMap(rows, marks.Add(4))));
        Assert.Contains("rivers", Refusal(s, new ChooseCustomMap(rows, marks.Add(0))));
        Assert.False(Rules.Apply(s, new ChooseCustomMap(rows, marks.Add(12))).Accepted); // twice
        Assert.False(Rules.Apply(s, new ChooseCustomMap(rows, marks.Add(900))).Accepted);
        Assert.Equal(20, PlayFrom(s, new ChooseCustomMap(rows, marks)).NeutralMarks!.Value.Count);
        var plain = AtTheMap(TwoPlayerVariant.None);
        Assert.Contains("only in the two-player variants", Refusal(plain, new ChooseCustomMap(rows, marks)));
        Assert.Null(PlayFrom(plain, new ChooseCustomMap(rows)).NeutralMarks);
    }

    // ---------- Planner ----------

    [Fact]
    public void Planner_places_two_of_one_colour_before_the_factions_and_the_rest_after_round_3()
    {
        var s = AfterPassTiles(TwoPlayerVariant.Planner);
        Assert.Equal((Phase.ChoosingNeutralHouses, 20), (s.Phase, Rules.NeutralHouseHexes(s).Count));
        Assert.Equal("A neutral house goes on an empty marked hex.", Refusal(s, new PlaceNeutralHouse(4)));
        s = PlayFrom(s, new PlaceNeutralHouse(27)); // Wasteland
        Assert.Equal((Terrain.Wasteland, 3), (s.NeutralTerrain!.Value, Rules.NeutralHouseHexes(s).Count));
        Assert.Contains("Wasteland", Refusal(s, new PlaceNeutralHouse(12)));
        s = PlayFrom(s, new PlaceNeutralHouse(64));
        Assert.Equal(Phase.ChoosingFactions, s.Phase);
        Assert.Contains("neutral colour", Refusal(s, new AddPlayer(Faction.Golems)));

        s = ToRoundOne(s);
        s = EndRound(EndRound(s));
        Assert.Equal((3, 2), (s.Round, s.Neutrals.Hexes.Count));
        // One of the others has been transformed by then: no house for it.
        var taken = s with { HexTerrain = s.HexTerrain.SetItem(34, Terrain.Forest) };
        Assert.Equal(ValueList.Of(27, 64, 34, 43), EndRound(s).Neutrals.Hexes);
        Assert.Equal(ValueList.Of(27, 64, 43), EndRound(taken).Neutrals.Hexes);
        Assert.Equal((Phase.Playing, 4), (EndRound(s).Phase, EndRound(s).Round));
        Assert.Equal(4, EndRound(EndRound(s)).Neutrals.Hexes.Count);
    }

    // ---------- Lucky Digger ----------

    [Fact]
    public void Lucky_Digger_places_two_of_different_unplayed_colours_before_every_round()
    {
        var s = AfterPassTiles(TwoPlayerVariant.LuckyDigger);
        Assert.Equal(Phase.ChoosingFactions, s.Phase);
        s = ToRoundOne(s);
        Assert.Equal((Phase.PlacingNeutralHouses, 0, 12), (s.Phase, s.Round, Rules.NeutralHouseHexes(s).Count)); // 3 colours
        Assert.Equal(7, s[Fa].Coins); // no income yet
        Assert.Contains("player's colour", Refusal(s, new PlaceNeutralHouse(24)));
        Assert.Contains("has a marked hex free", Refusal(s, new DiscardNeutralHouse()));
        Assert.Contains("neutral houses", Refusal(s, new UpgradeShipping(Fa)));
        s = PlayFrom(s, new PlaceNeutralHouse(12)); // Lake
        Assert.Contains("another colour's", Refusal(s, new PlaceNeutralHouse(36)));
        s = PlayFrom(s, new PlaceNeutralHouse(15)); // Desert
        Assert.Equal((Phase.Playing, 1), (s.Phase, s.Round));
        Assert.True(s[Fa].Coins > 7);
        s = EndRound(s);
        Assert.Equal((Phase.PlacingNeutralHouses, 1), (s.Phase, s.Round));
        s = PlayFrom(s, new PlaceNeutralHouse(36), new PlaceNeutralHouse(27));
        Assert.Equal((2, 4), (s.Round, s.Neutrals.Hexes.Count));
    }

    [Fact]
    public void Lucky_Digger_discards_a_house_only_for_a_colour_with_nowhere_left()
    {
        var s = ToRoundOne(AfterPassTiles(TwoPlayerVariant.LuckyDigger));
        // No Lake mark left: one house may be a Lake one, discarded, but only one.
        var noLake = s with { Neutral = NeutralBoard.Empty with { Hexes = ValueList.Of(12, 36, 44, 72) } };
        var discarded = PlayFrom(noLake, new DiscardNeutralHouse());
        Assert.Contains("has a marked hex free", Refusal(discarded, new DiscardNeutralHouse()));
        Assert.Equal(1, PlayFrom(discarded, new PlaceNeutralHouse(15)).Round);
        Assert.Equal(1, PlayFrom(noLake, new PlaceNeutralHouse(15), new DiscardNeutralHouse()).Round);
        Assert.Equal(1, PlayFrom(noLake, new PlaceNeutralHouse(15), new PlaceNeutralHouse(27)).Round);
        // Only Desert left: after its house nothing else can be placed, so the round begins.
        var onlyDesert = s with { Neutral = NeutralBoard.Empty with { Hexes = ValueList.Of(12, 36, 44, 72, 27, 34, 43, 64) } };
        Assert.Equal(1, PlayFrom(onlyDesert, new PlaceNeutralHouse(15)).Round);
    }

    // ---------- What they do ----------

    [Fact]
    public void A_neutral_house_is_a_neighbour_for_the_price_and_stands_in_the_way()
    {
        var s = ToRoundOne(PlayFrom(AfterPassTiles(TwoPlayerVariant.Planner), new PlaceNeutralHouse(15), new PlaceNeutralHouse(42)));
        s = s.WithPlayer(s[Fa] with { Coins = 100 }); // 16 touches the neutral house on 15 and nobody else's
        Assert.Equal(93, PlayFrom(s, UpgradeTo(Fa, PieceKind.TradingPost, 0, 16))[Fa].Coins);
        Assert.Contains("occupied", Refusal(s, Build(Fa, 2, 15)));
    }

    [Theory]
    [InlineData(TwoPlayerVariant.Planner)]
    [InlineData(TwoPlayerVariant.LuckyDigger)]
    public void A_variant_game_saves_loads_and_ends(TwoPlayerVariant variant)
    {
        var history = new History(GameState.Initial);
        void Do(Move move) => Assert.True(history.Apply(move) is { Accepted: true }, move.ToString());
        Do(new ChooseGame(GameKind.TerraNova, new GameOptions(TerraNova: new TerraNovaOptions(variant))));
        Do(new ChooseCustomMap(Maps.Rows(Maps.TerraNova.Layout, Maps.TerraNova.HexTerrain), Maps.TerraNovaNeutralMarks));
        foreach (var tile in RoundTiles.For(GameKind.TerraNova).Take(5)) Do(new ChooseRoundTile(tile));
        Do(new ConfirmRoundTiles());
        foreach (var tile in PassTiles.For(GameKind.TerraNova).Take(5)) Do(new AddPassTile(tile));
        Do(new ConfirmPassTiles());
        if (variant == TwoPlayerVariant.Planner)
        {
            Do(new PlaceNeutralHouse(27));
            Do(new PlaceNeutralHouse(64));
        }
        foreach (var move in new Move[] { new AddPlayer(Fa), new AddPlayer(Le), new ConfirmFactions(), StartAt(Fa, 0, 4), StartAt(Le, 0, 3), StartAt(Le, 1, 11), StartAt(Fa, 1, 16),
                     new PickPassTile(Le, 10), new PickPassTile(Fa, 12) })
            Do(move);
        while (history.Current.Phase != Phase.Finished)
        {
            var s = history.Current;
            Do(s.Phase switch
            {
                Phase.PlacingNeutralHouses => new PlaceNeutralHouse(Rules.NeutralHouseHexes(s)[0]),
                Phase.RoundEndConversions => new FinishConversions(),
                _ when s.ActionTaken => End(s.ActivePlayer!.Value),
                _ => new Pass(s.ActivePlayer!.Value, s.Round < 5 ? s.PassTileBank.OfType<int>().First() : null),
            });
        }
        Assert.Equal(variant == TwoPlayerVariant.Planner ? 4 : 10, history.Current.Neutrals.Hexes.Count);
        var loaded = SaveGame.FromJson(SaveGame.ToJson(history));
        Assert.Null(loaded.Error);
        Assert.Null(loaded.Problem);
        Assert.Equal(history.Current, loaded.History!.Current);
        foreach (var entry in history.Log())
            Assert.DoesNotMatch("dwelling|stronghold|priest|worker|cult", GameLog.Describe(entry));
    }
}
