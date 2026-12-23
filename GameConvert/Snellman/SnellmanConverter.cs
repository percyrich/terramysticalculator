using Core;

namespace GameConvert;

// Replays a game from terra.snellman.net, one row of its log at a time (GameConverter says what every site shares). A row
// is what one faction did in one go ("burn 2. action ACT5. build E4"), with its resources afterwards: after each row
// they are compared with Core's.
//
// Snellman logs the answers to an action (power taken or declined, the Cultists' step, the Shapeshifters' token, the
// Riverwalkers' unlocks) in later rows, often after other players' turns; Core asks for them at once. They are looked up
// ahead and marked used (SnellmanConverter.Answers).
public sealed partial class SnellmanConverter : GameConverter
{
    private readonly SnellmanGame _g;
    private readonly List<Faction> _factions = new();              // in turn order
    private readonly Dictionary<string, int> _hexes = new();       // "e4", "r12" → Core's hex
    private readonly HashSet<Command> _used = new(ReferenceEqualityComparer.Instance); // commands already turned into moves
    private readonly Dictionary<Faction, int> _ahead = new();      // the last row of a faction's used before its turn came
    private int _row;                                              // the row being read (index in _g.Rows)
    private int _command;                                          // and its command

    public SnellmanConverter(SnellmanGame game) => _g = game;

    protected override string Site => "Snellman";
    protected override string GameId => _g.Id;
    protected override string GameName => $"Snellman game {_g.Id}";
    protected override string FileStem => $"snellman-{_g.Id}";
    protected override string LogSize => $"{_g.Rows.Count} log rows";
    protected override string CheckedAgainst => "log rows checked";
    protected override ILogEntry? Current => _row < _g.Rows.Count ? _g.Rows[_row] : null;
    protected override bool InProgress => !_g.Finished && !_g.Rows.Any(row => row.Comment == "Scoring network");

    // ---------- What the log says further on ----------

    // The commands from the one being read on, in order. Not those used.
    private IEnumerable<Command> Ahead()
    {
        for (var r = _row; r < _g.Rows.Count; r++)
            foreach (var command in _g.Rows[r].Commands)
                if ((r > _row || command.Index >= _command) && !_used.Contains(command))
                    yield return command;
    }

    // The rest of the row being read.
    private IEnumerable<Command> RestOfRow() => Ahead().TakeWhile(command => command.Row.Number == _row + 1);

    private void Use(Command command)
    {
        _used.Add(command);
        if (command.Row.Number > _row + 1 && command.Row.Faction is Faction f)
            _ahead[f] = Math.Max(_ahead.GetValueOrDefault(f), command.Row.Number);
    }

    // The next command of the row matching the pattern, marked used; null if there is none.
    private Command? TakeFromRow(string pattern)
    {
        var found = RestOfRow().FirstOrDefault(command => command.Is(pattern));
        if (found is not null)
            Use(found);
        return found;
    }

    // Commands that take a faction's turn, as opposed to conversions and answers.
    private const string Main = @"action .*|build .*|upgrade .*|send .*|advance .*|transform .*|dig .*|pass.*|bridge .*";

    private bool TakesTurn(LogRow row) => row.Commands.Any(command => !_used.Contains(command) && command.Is(Main));

    protected override bool BuildOnClosedSpadedHexFollows(Faction f, ILogEntry n) =>
        _closedSpaded.Count > 0 && S.ActivePlayer == f
        && RestOfRow().Any(command => command.As(@"build (\w+)") is { } build && _closedSpaded.Contains(Hex(build.Groups[1].Value)));

    // ---------- Small helpers ----------

    private int Hex(string name) => _hexes.TryGetValue(name, out var hex) ? hex
        : throw new InvalidDataException($"No hex \"{name.ToUpperInvariant()}\" on this map.");

    // After a row: the faction's resources, power, VP and cult steps in Core and in the log. Not while Core is ahead of the
    // log for this faction (an answer of a later row already given).
    private void Check(LogRow row)
    {
        if (row.Faction is not Faction f || !S.IsInGame(f) || _ahead.GetValueOrDefault(f) > row.Number || row.Count("VP") is null)
            return;
        _checks++;
        var p = S[f];
        void Compare(string what, string key, int core) => this.Compare(row, f, what, row.Count(key), core);
        Compare("coins", "C", p.Coins);
        Compare("workers", "W", p.Workers);
        Compare("priests", "P", p.Priests.Count);
        Compare("power in bowl 1", "P1", p.Power.Bowl1);
        Compare("power in bowl 2", "P2", p.Power.Bowl2);
        Compare("power in bowl 3", "P3", p.Power.Bowl3);
        Compare("VP", "VP", p.VictoryPoints);
        foreach (var track in Enum.GetValues<Track>())
            Compare($"steps on {track}", track.ToString().ToUpperInvariant(), p.TrackSteps[(int)track]);
    }

    protected override IEnumerable<(Faction Faction, string Player, int? Total, string? Lines)> SiteScores()
    {
        foreach (var f in _factions)
        {
            var lines = _g.Rows.Where(row => row.Faction == f).SelectMany(row => row.Commands).Where(command => command.Is(@"\+\d+vp for .*"))
                .Select(command => command.Text.Replace("vp", " VP")).ToList();
            yield return (f, PlayerName(f), J.Int(OnSite(f)?["VP"]), lines.Count > 0 ? string.Join("; ", lines) : null);
        }
    }
}
