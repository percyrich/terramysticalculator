using System.Text;
using System.Text.Json.Nodes;
using Core;

namespace GameConvert;

// BgaConverter, continued: Terra Nova, whose log BGA writes almost as Terra Mystica's. Here: its setup, and the notes that
// mean something else or exist only there. Its power from neighbours, income and pass bonuses are Core's to give; they are
// only checked.
public sealed partial class BgaConverter
{
    private bool _nova; // this table is a game of Terra Nova

    // ---------- Setup ----------

    // Core's order: the game, map, round tiles, pass tiles, the Planner's two neutral houses, the factions in turn order.
    // (No starting VP; endgame scoring and power actions are chosen only with the community expansion, which BGA doesn't have.)
    private void SetupTerraNova(List<(string Id, Faction Faction, int Order, string? Start)> choices)
    {
        var notes = _g.Notes;
        var neutrals = notes.Where(n => n.Type == "neutralStructurePlaced").ToList();
        var variant = VariantOf(neutrals);

        MapId? map = BgaHexes(null) is { } hexes ? PremadeMap(hexes, GameKind.TerraNova) : null;
        ReadBridgeSpots(_g.GameData["board_bridge_spaces"] as JsonObject);
        foreach (var (id, node) in (JsonObject)_g.GameData["bonus_cards"]!)
            _passTiles[int.Parse(id)] = BgaTables.TerraNovaPassTile(J.Int(node?["bonus_type"]) ?? -1);
        foreach (var (id, node) in (JsonObject)_g.GameData["town_tiles"]!) // one of each for every player
            _keyTiles[int.Parse(id)] = BgaTables.TerraNovaKeyTile(J.Int(node?["town_type"]) ?? -1);
        var roundTiles = ((JsonObject)_g.GameData["scoring_tiles"]!)
            .Select(kv => (Round: int.Parse(kv.Key), Type: J.Int(kv.Value?["scoring_type"]) ?? -1))
            .OrderBy(t => t.Round).Select(t => BgaTables.TerraNovaRoundTile(t.Type)).ToList();
        var passTiles = _passTiles.OrderBy(kv => kv.Key).Select(kv => kv.Value).ToList();

        var header = new StringBuilder();
        header.AppendLine($"Terra Nova; map {(map?.ToString() ?? "NONE (the board isn't Core's)")}; {choices.Count} players"
            + (variant == TwoPlayerVariant.None ? "" : $", {variant} variant"));
        foreach (var c in choices)
            header.AppendLine($"  {c.Order}. {_nameById.GetValueOrDefault(c.Id, c.Id)}: {Factions.Name(c.Faction)}");
        header.AppendLine($"Round tiles (Core ids, round 1 first): {string.Join(", ", roundTiles)}");
        header.AppendLine($"Pass tiles (Core ids, bank order): {string.Join(", ", passTiles)}");
        header.AppendLine("Mode: Strict (a move leaving anyone in debt is refused).");
        foreach (var c in choices)
            if (MaterialCheck.MaterialOf(_g.GameData, c.Faction) is JsonObject material)
                _versionDiffs.AddRange(MaterialCheck.Differences(material, c.Faction).Select(d => $"{Factions.Name(c.Faction)}: {d}"));
        if (_versionDiffs.Count > 0)
            header.AppendLine("BGA's faction material differs from Core's:");
        foreach (var d in _versionDiffs)
            header.AppendLine($"  {d}");
        _header = header.ToString();
        foreach (var d in _versionDiffs)
            Problem(null, $"faction material: {d}");
        if (map is null)
        {
            Stop(null, "The BGA board isn't Core's Terra Nova map.");
            return;
        }

        var options = new GameOptions(VariableTurnOrder: true, StartingMode: PlayMode.Strict, TerraNova: new TerraNovaOptions(variant)).ForTerraNova();
        var moves = new List<(Move Move, Note? Note)> { (new ChooseGame(GameKind.TerraNova, options), null), (new ChooseMap(map.Value), null) };
        moves.AddRange(roundTiles.Select(tile => ((Move)new ChooseRoundTile(tile), (Note?)null)));
        moves.Add((new ConfirmRoundTiles(), null));
        moves.AddRange(passTiles.Select(tile => ((Move)new AddPassTile(tile), (Note?)null)));
        moves.Add((new ConfirmPassTiles(), null));
        foreach (var (move, note) in moves)
            if (!Do(move, note))
                return;
        if (variant == TwoPlayerVariant.Planner)
            foreach (var n in neutrals.Take(Config.TerraNovaNeutralHouses))
            {
                _usedNotes.Add(n.Index);
                if (!Do(new PlaceNeutralHouse(Hex(n.Str("bts_id"))), n))
                    return;
            }
        foreach (var c in choices)
            if (!Do(new AddPlayer(c.Faction), null))
                return;
        Do(new ConfirmFactions(), null);
    }

    // The two-player variant, named in the neutral houses' notes ("(Planner Variant)"); the Lucky Digger's hasn't been seen,
    // so any other neutral house means it, or variant_2p 3 (1: none, 2: Planner).
    private TwoPlayerVariant VariantOf(List<Note> neutrals) =>
        neutrals.Any(n => (n.Str("addendum") ?? "").Contains("Planner")) ? TwoPlayerVariant.Planner
        : neutrals.Count > 0 || J.Int(_g.GameData["variant_2p"]) == 3 ? TwoPlayerVariant.LuckyDigger
        : J.Int(_g.GameData["variant_2p"]) == 2 ? TwoPlayerVariant.Planner : TwoPlayerVariant.None;

    // ---------- Play ----------

    // A note only Terra Nova has, or that means something else there: true if it is dealt with here.
    private bool HandleTerraNova(Note n)
    {
        switch (n.Type)
        {
            case "powerViaStructures": // automatic
                return true;
            // Between two rounds: everyone's last conversions are made, and the next round begins.
            case "returnActionTokens":
                if (S.Phase == Phase.RoundEndConversions)
                    Do(new FinishConversions(), n);
                return true;
            case "neutralStructurePlaced":
                NeutralHouse(n);
                return true;
            // The Lucky Digger: a house drawn with nowhere to go (a guess from the Planner's wording, whose left-over houses Core
            // places by itself).
            case "justAMessage" when n.Log.Contains("neutral house"):
                if (S.Phase == Phase.PlacingNeutralHouses)
                    Do(new DiscardNeutralHouse(), n);
                return true;
            // Druids: 3 power for 2 VP each. The conversionsApplied after it counts that power too.
            case "justAMessage" when n.Log.Contains("Druids Ability"):
                WithPlayer(n, f =>
                {
                    var spent = n.Amount("power_spent");
                    _vpPower[(n.Packet, f)] = _vpPower.GetValueOrDefault((n.Packet, f)) + spent;
                    if (S.Phase != Phase.RoundEndConversions)
                        EnsureActive(f, StartsNextTurn(f, n), n);
                    for (var i = 0; i < spent / Config.DruidsPowerPerConversion && !_stopped; i++)
                        Free(f, new ConvertPowerToVictoryPoints(f), n);
                });
                return true;
            // Shipping by power action; for free (a town's, the Sea Dogs' palace) Core gives it by itself.
            case "advanceShippingTrack" when n.Log.Contains("(Power action)"):
                WithPlayer(n, f => PowerAction(n, f));
                return true;
            case "terrainTransformed" when IsFireSpritesPalace(n): // the house placed there next (dwellingPlaced) does it
                return true;
            case "dwellingPlaced" when IsFireSpritesPalace(n):
                WithPlayer(n, f => Do(new PlaceFreeDwelling(Next(f, PieceKind.Dwelling), Hex(n.Str("bts_id"))), n));
                return true;
            // The Inventors' trading post for 6 power, as often as they like (no actionUsed): the transform, if there is one,
            // then the trading post, whose move does both.
            case "terrainTransformed" when (n.Str("addendum") ?? "").Contains("Inventors Palace"):
                return true;
            case "structureUpgraded" when n.Log.Contains("Inventors Palace"):
                WithPlayer(n, f =>
                {
                    ResolveOffers();
                    EnsureActive(f, true, n);
                    Do(new BonusPowerTradingPost(f, BonusSource.Stronghold, Hex(J.Str(n.Args["new_struct"]?["bts_id"]))), n);
                });
                return true;
            default:
                return false;
        }
    }

    private readonly Dictionary<(int Packet, Faction), int> _vpPower = new(); // power the Druids turned into VP, by packet

    private static bool IsFireSpritesPalace(Note n) => (n.Str("addendum") ?? "").Contains("Fire Sprites Palace");

    private void NeutralHouse(Note n)
    {
        var hex = Hex(n.Str("bts_id"));
        if (S.Phase == Phase.PlacingNeutralHouses)
            Do(new PlaceNeutralHouse(hex), n);
        else if (!S.Neutrals.Hexes.Contains(hex)) // the Planner's other two after round 3: Core has placed them
            Problem(n, $"BGA has a neutral house at {n.Shown}, Core none");
    }

    // The Core move for a palace's action ("actionUsed" {stronghold: true} for the left one's, {sanctuary: true} for the
    // right one's), its effect in the notes after it; null if it isn't
    // known. effect: the first note of that type for this player in the packet, marked used.
    private Move? PalaceAction(Note n, Faction f, Func<string, Note?> effect)
    {
        var source = BonusSource.Stronghold;
        var definition = Factions.Of(f);
        var action = n.Args["sanctuary"] is not null ? definition.RightPalaceAction : definition.LeftPalaceAction;
        switch (action)
        {
            case BonusAction.BuildOnHomeTerrain when effect("dwellingPlaced") is Note house:
                return new BonusBuild(f, source, Hex(house.Str("bts_id")));
            case BonusAction.Sandstorm when effect("terrainTransformed") is Note made:
                return new BonusSandstorm(f, source, Hex(made.Str("bts_id")));
            case BonusAction.FreeTradingPost when effect("structureUpgraded") is Note upgraded:
                return new BonusTradingPost(f, source, Hex(J.Str(upgraded.Args["new_struct"]?["bts_id"])));
            case BonusAction.PowerSpade: // the transform follows as its own note (SpendSpades)
                return new BonusSpades(f, source);
            default:
                return null;
        }
    }

    // The Core move for the power action or book bridge behind a bridge note: BGA's actionUsed in the packet names the power
    // action; without one the bridge was bought with coins.
    private Move BridgeAction(Note n, Faction f) =>
        ActionIdAfter(n) is int id ? new TakePowerAction(f, PowerActionOf(id)) : new BuildBridge(f);

    private int? ActionIdAfter(Note n) =>
        _g.Notes.Skip(n.Index + 1).TakeWhile(m => m.Packet == n.Packet).FirstOrDefault(m => m.Type == "actionUsed")?.Int("action_id");

    // BGA's power action number → Core's. Terra Nova's numbers depend on the board (five actions or six), so they are read by
    // what they do.
    private int PowerActionOf(int id) => _nova
        ? BgaTables.TerraNovaPowerAction(_g.GameData["power_action_types"]?[id.ToString()] as JsonObject
            ?? throw new InvalidDataException($"Power action {id} is not in the game data."))
        : BgaTables.PowerAction(id);
}
