using System.Text;
using System.Text.Json.Nodes;
using Core;

namespace GameConvert;

// Replays a BGA game, one BGA notification at a time (GameConverter says what every site shares). After every BGA packet,
// each player's coins, power, spades, workers, priests, VP and cult steps are compared with BGA's counts.
public sealed partial class BgaConverter : GameConverter
{
    private readonly BgaGame _g;
    private readonly Dictionary<string, Faction> _faction = new();             // BGA player id → faction
    private readonly Dictionary<string, string> _idByName = new();             // BGA player name → id
    private readonly Dictionary<string, string> _nameById = new();
    private readonly Dictionary<int, (string Up, string Down)> _bridgeSpots = new(); // bbs_id → the two hexes (BGA ids)
    private readonly Dictionary<int, int> _passTiles = new();                  // bonus_id → Core pass tile
    private readonly Dictionary<int, int> _keyTiles = new();                   // town_id → Core key tile
    private readonly HashSet<int> _consumed = new();                           // notes already turned into moves
    private readonly HashSet<string> _unknownTypes = new();
    private readonly Dictionary<string, int> _bgaScore = new();                // BGA's VP total so far, by player id
    private int _pos;

    public BgaConverter(BgaGame game) => _g = game;

    protected override string Site => "BGA";
    protected override string GameId => _g.TableId;
    protected override string GameName => $"BGA table {_g.TableId}";
    protected override string FileStem => $"bga-{_g.TableId}";
    protected override string LogSize => $"{_g.Notes.Count} notifications";
    protected override string CheckedAgainst => "packets checked";
    protected override ILogEntry? Current => _pos < _g.Notes.Count ? _g.Notes[_pos] : null;

    // The packet whose move made the Treasurers' Safe offer.
    protected override void AfterMove(GameState before, Move move, MoveResult result, ILogEntry? n)
    {
        if (before.TreasuryOffer is null && result.State.TreasuryOffer is not null)
            _treasuryOfferPacket = (n as Note)?.Packet;
    }

    // ---------- Small helpers ----------

    protected override bool BuildOnClosedSpadedHexFollows(Faction f, ILogEntry entry)
    {
        var n = (Note)entry;
        if (_closedSpaded.Count == 0 || S.ActivePlayer != f)
            return false;
        var build = _g.Notes.Skip(n.Index + 1).TakeWhile(m => m.Packet <= n.Packet + 1)
            .FirstOrDefault(m => m.Type == "dwellingPlaced" && m.Str("player_id") == n.Str("player_id"));
        return build?.Str("bts_id") is string bts && _closedSpaded.Contains(Hex(bts));
    }

    // A conversion or burn BGA logs just before an action of the same player that can't be part of the action already
    // taken (a priest sent, an upgrade, a power action): it belongs to the player's next turn (everyone else has
    // passed), so the turn ends first, as for an action (the priest in a returning slot is back by then).
    private static readonly HashSet<string> NewActionTypes = new() { "orderAPriest", "structureUpgraded", "powerActionConvert", "powerActionBridge" };

    private bool StartsNextTurn(Faction f, Note n) =>
        S.ActivePlayer == f && S.ActionTaken && !Rules.IsMidAction(S, f) && _closedSpaded.Count == 0
        && _g.Notes.Skip(n.Index + 1).TakeWhile(m => m.Packet == n.Packet)
            .Any(m => NewActionTypes.Contains(m.Type) && m.Str("player_id") == n.Str("player_id"));

    // BGA lets a town's key lie on its own piece on a river (Riverwalkers, Selkies); Core doesn't.
    // The key's hex matters to no score, so it goes on a land hex of the same town instead.
    private int KeyHex(Faction f, int hex)
    {
        if (f is Faction.Mermaids or Faction.SeaDogs || !S.Layout.Contains(hex) || S.HexTerrain[hex] != Terrain.River)
            return hex;
        foreach (var town in Rules.FormableTowns(S, f))
            if (town.Contains(hex))
                return town.Where(h => S.HexTerrain[h] != Terrain.River && !S.PlacedKeys.Any(k => k.Hex == h)).DefaultIfEmpty(hex).First();
        return hex;
    }

    private void WithPlayer(Note n, Action<Faction> act)
    {
        if (PlayerOf(n) is Faction f)
            act(f);
        else
            Problem(n, $"unknown player in {n}");
    }

    private Faction? PlayerOf(Note n)
    {
        var id = n.Str("player_id");
        if ((id is null || id == "null") && n.Str("player_name") is string name)
            _idByName.TryGetValue(name, out id);
        return id is not null && _faction.TryGetValue(id, out var f) ? f : null;
    }

    // The Changelings' dwelling BGA built: the one beside the stronghold (struct_order 9), else one Core accepts on
    // that hex, of its terrain if any (each dwelling has its own terrain: A, B or C); the leftmost if none.
    private Piece ChangelingDwelling(Note n, int hex, bool spaded = false)
    {
        var player = S[Faction.Changelings];
        if (n.Int("struct_order") == 9 && player.ExtraDwelling is Piece beside)
            return beside;
        // One of the hex's own terrain first (BGA logs any transform before it), so Core doesn't transform again.
        foreach (var piece in player.DwellingBank.OfType<Piece>().OrderBy(p => Rules.ChangelingTerrain(player, p) == S.HexTerrain[hex] ? 0 : 1))
            if (Rules.Apply(S, spaded ? (Move)new BuildOnSpadedHex(piece, hex) : new BuildDwelling(piece, hex)).Accepted)
                return piece;
        return Next(Faction.Changelings, PieceKind.Dwelling);
    }

    private int PassTileOf(Note n)
    {
        var id = n.Int("bonus_id") ?? -1;
        return _passTiles.TryGetValue(id, out var tile) ? tile : throw new InvalidDataException($"Bonus card {id} is not in the game data.");
    }

    // A BGA hex id ("H6": row H, 6th space counting rivers) → Core's hex number on the map being played.
    private int Hex(string? bts)
    {
        if (string.IsNullOrEmpty(bts) || bts.Length < 2 || !int.TryParse(bts[1..], out var column))
            throw new InvalidDataException($"Not a BGA hex id: \"{bts}\".");
        var hex = S.Layout.IndexOf(char.ToUpperInvariant(bts[0]) - 'A', column - 1);
        return hex >= 0 ? hex : throw new InvalidDataException($"BGA hex {bts} is off Core's map.");
    }
}
