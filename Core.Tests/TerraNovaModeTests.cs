using Core;
using static Core.Tests.TestHelpers;

namespace Core.Tests;

// Terra Nova in Free play, set up as a game in progress, and in Calculator.
public class TerraNovaModeTests
{
    private const Faction Fa = Faction.Faeries;
    private const Faction Do = Faction.SeaDogs;

    private static Move[] ToFactions(GameOptions options, int passTiles = 5) => new Move[] { new ChooseGame(GameKind.TerraNova, options), new ChooseMap(MapId.TerraNova) }
        .Concat(RoundTiles.For(GameKind.TerraNova).Take(5).Select(tile => (Move)new ChooseRoundTile(tile))).Append(new ConfirmRoundTiles())
        .Concat(PassTiles.For(GameKind.TerraNova).Take(passTiles).Select(tile => (Move)new AddPassTile(tile))).Append(new ConfirmPassTiles()).ToArray();

    private static GameState Started() => PlayFrom(Play(ToFactions(new GameOptions())), new AddPlayer(Fa), new AddPlayer(Do), new ConfirmFactions(),
        StartAt(Fa, 0, 4), StartAt(Do, 0, 12), StartAt(Do, 1, 44), StartAt(Fa, 1, 16),
        new PickPassTile(Do, 10), new PickPassTile(Fa, 12));

    private static string Refusal(GameState state, Move move)
    {
        var result = Rules.Apply(state, move);
        Assert.False(result.Accepted, $"{move} should have been refused.");
        return result.Issues[0].Message;
    }

    // ---------- Free ----------

    [Fact]
    public void Free_play_takes_any_faction_s_actions_and_goes_through_the_rounds()
    {
        var s = Started();
        s = s with { Players = new ValueList<PlayerState>(s.Players.Select(p => p with { Coins = 60 })) };
        s = PlayFrom(s, new SetMode(PlayMode.Free), new BuildBridge(Fa), new PlaceBridge(Fa, Rules.BridgeSpots(s, Fa)[0].HexA, Rules.BridgeSpots(s, Fa)[0].HexB),
            new UpgradeShipping(Fa), new SelectFaction(Do), new UpgradeShipping(Do));
        Assert.Equal((1, 1, 42, 52), (s[Fa].Shipping, s[Do].Shipping, s[Fa].Coins, s[Do].Coins));
        var power = s[Do].Power;
        Assert.Equal(power, PlayFrom(s, new SelectFaction(Fa), UpgradeTo(Fa, PieceKind.TradingPost, 0, 4))[Do].Power); // nobody gains from builds

        // Everyone passes: the conversions between the rounds, then the next round, still Free.
        s = s with { Players = new ValueList<PlayerState>(s.Players.Select(p => p with { Power = new Power(0, 0, 8) })) };
        s = PlayFrom(s, new Pass(Do, 13), End(Do), new SelectFaction(Fa), new Pass(Fa, 14), End(Fa));
        Assert.Equal(Phase.RoundEndConversions, s.Phase);
        Assert.Contains("next round first", Refusal(s, new SetMode(PlayMode.Lenient)));
        s = PlayFrom(s, new ConvertPowerToCoin(Do), new FinishConversions());
        Assert.Equal((2, true), (s.Round, s.IsPlanning));
        // Back to playing by the rules: a round has gone by, so the turn order is chosen.
        s = PlayFrom(s, new SetMode(PlayMode.Lenient));
        Assert.Equal(Phase.OrderingTurns, s.Phase);
        Assert.Equal(Do, PlayFrom(s, new ChooseTurnOrder(Do), new ChooseTurnOrder(Fa)).ActivePlayer);
    }

    [Fact]
    public void A_game_can_start_in_Free()
    {
        var s = PlayFrom(Play(ToFactions(new GameOptions(StartingMode: PlayMode.Free))), new AddPlayer(Fa), new AddPlayer(Do), new ConfirmFactions(),
            StartAt(Fa, 0, 4), StartAt(Do, 0, 12), StartAt(Do, 1, 44), StartAt(Fa, 1, 16), new PickPassTile(Do, 10), new PickPassTile(Fa, 12));
        Assert.True(s.IsPlanning);
    }

    // ---------- A game in progress ----------

    private static GameState SettingUp(TwoPlayerVariant variant = TwoPlayerVariant.None) => PlayFrom(
        Play(ToFactions(new GameOptions(SetUpInProgress: true, TerraNova: new TerraNovaOptions(variant)))), new AddPlayer(Fa), new AddPlayer(Do), new ConfirmFactions());

    private static Move Put(Faction f, PieceKind kind, int number, int hex) => new EditBuilding(new Piece(f, kind, number), hex);

    [Fact]
    public void A_game_in_progress_is_set_up_and_played_on()
    {
        var s = SettingUp();
        Assert.Equal((Phase.SettingUp, 1), (s.Phase, s.Round));
        // The Faeries: a town of 4, 5, 6 and 16 with their 5 VP key; the right palace before the left.
        s = PlayFrom(s, new SetRound(3), Put(Fa, PieceKind.TradingPost, 0, 4), Put(Fa, PieceKind.TradingPost, 1, 5), Put(Fa, PieceKind.Stronghold, 1, 6), Put(Fa, PieceKind.Dwelling, 0, 16),
            new EditPlaceKey(Fa, 9, 5), new EditPassTile(Fa, 10), new EditPassTile(Do, 11), new EditResource(Fa, Resource.Coins, 5), new EditLevel(Fa, Level.Shipping, 1));
        Assert.Equal((true, false), (s[Fa].RightPalaceBuilt, s[Fa].LeftPalaceBuilt));
        Assert.Equal(new[] { 8, 10, 11 }, s[Fa].PersonalKeys!.Value.Select(key => key.Id));
        Assert.Contains("already used", Refusal(s, new EditPlaceKey(Fa, 9, 4)));
        Assert.Contains("no such key", Refusal(s, new EditPlaceKey(Fa, 0, 4)));

        // The Sea Dogs: a town across the river hex 14, its key there.
        s = PlayFrom(s, Put(Do, PieceKind.TradingPost, 0, 24), Put(Do, PieceKind.TradingPost, 1, 26));
        s = PlayFrom(s, new EditTerrain(33, Terrain.Lake));
        Assert.Contains("Plains", Refusal(s, new EditTerrain(33, Terrain.Plains)));

        // What Terra Nova hasn't got.
        foreach (var move in new Move[] { new EditGainPriest(Fa), new EditTrack(Fa, Track.Fire, 1), new EditFavour(Fa, 0, true), new EditResource(Fa, Resource.Workers, 1) })
            Assert.Contains("Terra Nova", Refusal(s, move));

        // Power: 8 tokens always.
        Assert.Contains("all their 8", Refusal(s, new EditPowerToken(Fa, null, 1)));
        var short1 = PlayFrom(s, new EditPowerToken(Fa, 1, null));
        Assert.Contains(Rules.SetupIssues(short1), issue => issue.StartsWith("Power tokens: Faeries"));
        s = PlayFrom(s, new EditPowerToken(Fa, 1, 3));
        Assert.Equal(new Power(1, 2, 5), s[Fa].Power);

        Assert.Empty(Rules.SetupIssues(s));
        s = PlayFrom(s, new FinishSetup(), new ChooseTurnOrder(Fa), new ChooseTurnOrder(Do), new UpgradeShipping(Fa));
        Assert.Equal((Phase.Playing, 3, 2), (s.Phase, s.Round, s[Fa].Shipping));
    }

    [Fact]
    public void Taking_a_key_off_the_map_gives_it_back_to_its_owner()
    {
        var s = PlayFrom(SettingUp(), Put(Fa, PieceKind.TradingPost, 0, 4), Put(Fa, PieceKind.TradingPost, 1, 5), Put(Fa, PieceKind.Stronghold, 0, 6), Put(Fa, PieceKind.Dwelling, 0, 16),
            new EditPlaceKey(Fa, 9, 5), new EditRemoveKey(5));
        Assert.Equal(new[] { 8, 9, 10, 11 }, s[Fa].PersonalKeys!.Value.Select(key => key.Id));
        Assert.Empty(s[Fa].TownHexes);
        Assert.Contains(Rules.SetupIssues(s), issue => issue.StartsWith("Town without a key: Faeries"));
    }

    [Fact]
    public void Neutral_houses_are_set_up_on_the_marked_hexes_for_a_variant()
    {
        var s = SettingUp(TwoPlayerVariant.LuckyDigger);
        Assert.Contains("marked hex", Refusal(s, new PlaceNeutralDwelling(3)));
        Assert.Contains("marked hex", Refusal(s, new PlaceNeutralDwelling(24))); // a player's colour
        s = PlayFrom(s, new PlaceNeutralDwelling(15), new PlaceNeutralDwelling(27), new RemoveNeutralDwelling(15));
        Assert.Equal(ValueList.Of(27), s.Neutrals.Hexes);
        Assert.False(Rules.Apply(SettingUp(), new PlaceNeutralDwelling(15)).Accepted);
    }

    // ---------- Calculator ----------

    [Fact]
    public void Calculator_plays_one_faction_with_a_neutral_opponent_and_resources_given_by_hand()
    {
        var s = PlayFrom(Play(new ChooseGame(GameKind.TerraNova, new GameOptions(Calculator: true)), new ChooseMap(MapId.TerraNova), new ConfirmRoundTiles(), new ConfirmPassTiles()),
            new AddPlayer(Fa), new ConfirmFactions(), StartAt(Fa, 0, 4), StartAt(Fa, 1, 16), new PickPassTile(Fa, 10));
        Assert.True(s.IsPlanning);
        s = PlayFrom(s, new PlaceNeutralDwelling(15), new CalculatorGain(Fa, GainKind.Coin), new CalculatorGain(Fa, GainKind.Power));
        Assert.Contains("no workers or priests", Refusal(s, new CalculatorGain(Fa, GainKind.Worker)));
        Assert.False(Rules.Apply(s, new PlaceNeutralPriest(Track.Fire, 0)).Accepted);
        var coins = s[Fa].Coins;
        s = PlayFrom(s, UpgradeTo(Fa, PieceKind.TradingPost, 0, 16)); // the neutral house is a neighbour
        Assert.Equal(coins - 7, s[Fa].Coins);
    }
}
