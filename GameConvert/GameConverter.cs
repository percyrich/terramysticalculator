using System.Text;
using Core;

namespace GameConvert;

// One entry of a site's log, as the report cites it: a BGA notification, a row of Snellman's log.
public interface ILogEntry
{
    string Place { get; }   // "#152" (BGA's move number), "row 152"
    string? MoveId { get; } // the same for the app's message: "152"
    string? Line { get; }   // the log line in plain words; null if it has none
}

// Replays a game from a site's log through Core's rules, one log entry at a time, turning each into the Core moves that
// do the same thing. Moves Core does on its own (income, cult rewards, town bonuses, VP) are not sent; they are checked
// instead, against the site's own counts. A move Core refuses stops the conversion; everything up to it is kept.
//
// This is what every site shares: making the moves, moving a conversion before an action, the report and the trace.
// BgaConverter (Bga/) and SnellmanConverter (Snellman/) read their site's log.
public abstract class GameConverter
{
    protected History _h = new(GameState.Initial);
    protected readonly List<Move> _applied = new(); // every move accepted, in order: the save is rebuilt from these
    // Where the active player's current action began: the index in _applied of its first move and the state before it.
    protected (int Index, GameState Before)? _actionStart;
    protected readonly StringBuilder _trace = new();
    private readonly StringBuilder _problems = new();
    private readonly Dictionary<(Faction, string), int> _lastDiff = new(); // last reported difference, Core − site
    protected int _moves, _checks;
    private int _problemCount, _mismatchCount;
    protected bool _stopped;
    private string? _stopReason;
    private ConversionStop? _stop;
    private string? _refused;                   // the Core move just refused, in the log's words (for _stop)
    protected readonly List<string> _versionDiffs = new();
    protected string _header = "";

    protected GameState S => _h.Current;

    // ---------- What each site says ----------

    protected abstract string Site { get; }             // "BGA": whose log and counts these are
    protected abstract string GameId { get; }           // the site's name for the game
    protected abstract string GameName { get; }         // "BGA table 333098289"
    protected abstract string FileStem { get; }         // "bga-333098289": the files made from it
    protected abstract string LogSize { get; }          // "2207 notifications"
    protected abstract string CheckedAgainst { get; }   // "packets checked": what _checks counts
    protected abstract ILogEntry? Current { get; }      // the entry being read (for an error's place)
    protected abstract bool InProgress { get; }         // the log has no end of the game yet
    protected abstract void Setup();
    protected abstract void Play();
    protected abstract void Finish();
    // Each faction's player and final score on the site (null: not known), and the site's own final scoring lines.
    protected abstract IEnumerable<(Faction Faction, string Player, int? Total, string? Lines)> SiteScores();
    // After each move accepted (what a site's log needs to remember about it).
    protected virtual void AfterMove(GameState before, Move move, MoveResult result, ILogEntry? n) { }

    // ---------- The conversion ----------

    public ConversionResult Run()
    {
        try
        {
            Setup();
            if (!_stopped)
                Play();
            if (!_stopped)
                Finish();
        }
        catch (Exception e)
        {
            _stopped = true;
            _stopReason ??= $"converter error at {Current?.Place ?? "the end"}: {e.Message}";
            _stop ??= new ConversionStop(Current?.MoveId, Current?.Line, null, $"The converter failed here ({e.Message}).");
            Problem(Current, $"CONVERTER ERROR: {e}");
        }
        // Moves put back before an action (MoveBeforeAction) left side lines in _h: the save is the moves as finally made.
        var clean = new History(GameState.Initial);
        foreach (var move in _applied)
            if (!clean.Apply(move).Accepted)
            {
                Problem(null, $"CONVERTER ERROR: rebuilding the save, {move} was refused");
                break;
            }
        _h = clean;
        _h.MarkGameLine();

        // A game in progress (its log has no final scoring yet): converted when every entry was read.
        var caughtUp = !_stopped && S.Phase != Phase.Finished && InProgress;
        var completed = !_stopped && (S.Phase == Phase.Finished || caughtUp);
        var summary = new StringBuilder();
        summary.AppendLine($"{GameName}: {LogSize}, {_moves} Core moves.");
        summary.AppendLine(caughtUp ? $"Game in progress: converted to its latest move ({Name(S.ActivePlayer)} to act)."
            : completed ? "Converted to the end of the game."
            : $"Stopped: {_stopReason ?? $"Core is in {S.Phase}, not at the end of the game."}");
        summary.AppendLine($"{_checks} {CheckedAgainst} against {Site}'s counts: {_mismatchCount} differences, {_problemCount} other problems.");
        var report = new StringBuilder();
        report.AppendLine($"Conversion report — {GameName}");
        report.AppendLine();
        report.Append(_header);
        report.AppendLine();
        report.AppendLine("== Summary");
        report.Append(summary);
        report.AppendLine();
        report.AppendLine("== Problems and differences, in game order");
        report.AppendLine($"(Differences: \"Core x, {Site} y\" after that part of the log. A difference is reported again only when it changes.)");
        report.Append(_problems.Length == 0 ? "None.\n" : _problems.ToString());
        report.AppendLine();
        report.Append(FinalScores());
        var stop = completed ? null
            : _stop ?? new ConversionStop(null, null, null, $"{Site}'s log ended before the game did here ({S.Phase}).");
        return new ConversionResult(_h, report.ToString(), _trace.ToString(), summary.ToString(), completed,
            Site, GameId, GameName, FileStem, InProgress, stop, ScoreDifferences(), _versionDiffs);
    }

    // ---------- Final scores ----------

    // The final scores here that differ from the site's (none unless the game reached its end).
    private List<ScoreDifference> ScoreDifferences() => S.Phase != Phase.Finished ? new() :
        SiteScores().Where(s => s.Total is not null)
            .Select(s => (Site: s, Core: S.FinalScores.FirstOrDefault(score => score.Faction == s.Faction)))
            .Where(s => s.Core is not null && s.Core.Total != s.Site.Total)
            .Select(s => new ScoreDifference(s.Site.Faction, s.Site.Player, s.Core!.Total, s.Site.Total!.Value)).ToList();

    // Core's final scoring beside the site's.
    private string FinalScores()
    {
        var text = new StringBuilder("== Final scoring\n");
        if (S.Phase != Phase.Finished)
            return text.Append("Core's game did not reach the end.\n").ToString();
        foreach (var (f, player, total, lines) in SiteScores())
        {
            var core = S.FinalScores.FirstOrDefault(s => s.Faction == f);
            text.AppendLine($"{Factions.Name(f)} ({player}): Core {core?.Total.ToString() ?? "?"}, {Site} {total?.ToString() ?? "?"}");
            if (core is not null && S.Ruleset.Game == GameKind.TerraNova)
                text.AppendLine($"  Core: {core.VictoryPointsBefore} before final scoring; network {core.Network} → {core.NetworkPoints}; coins {core.Coins} → {core.CoinPoints}");
            else if (core is not null)
                text.AppendLine($"  Core: {core.VictoryPointsBefore} before final scoring; cults {string.Join("/", core.TrackPoints)} (steps {string.Join("/", core.TrackSteps)}); " +
                    $"network {core.Network} → {core.NetworkPoints}; tile {core.Tile?.ToString() ?? "none"} {core.TileValue} → {core.TilePoints}; coins {core.Coins} → {core.CoinPoints}");
            if (lines is not null)
                text.AppendLine($"  {Site}: {lines}");
        }
        return text.ToString();
    }

    // One of a faction's counts after this entry, Core's beside the site's (null: the site doesn't say). Reported when
    // the difference changes.
    protected void Compare(ILogEntry at, Faction f, string what, int? site, int core)
    {
        if (site is not int there)
            return;
        var diff = core - there;
        var key = (f, what);
        var before = _lastDiff.GetValueOrDefault(key);
        _lastDiff[key] = diff;
        if (diff == before)
            return;
        _mismatchCount += diff != 0 ? 1 : 0;
        Line(at, diff == 0
            ? $"  ok again: {Factions.Name(f)} {what} (Core {core}, {Site} {there})"
            : $"DIFFERENCE {Factions.Name(f)} {what}: Core {core}, {Site} {there}");
    }

    // ---------- Making moves ----------

    protected bool Do(Move move, ILogEntry? n)
    {
        if (_stopped)
            return false;
        var before = S;
        var result = _h.Apply(move);
        var at = n is null ? "setup" : n.Place;
        if (!result.Accepted)
        {
            var reason = string.Join(" ", result.Issues.Where(i => i.Severity == Severity.Error).Select(i => i.Message));
            _trace.AppendLine($"{at,-7} REFUSED {move} — {reason}");
            try { _refused = GameLog.Describe(before, move, Array.Empty<GameEvent>(), before); }
            catch (Exception) { _refused = move.ToString(); }
            Stop(n, $"Core REFUSED {move}: {reason}");
            return false;
        }
        _moves++;
        _applied.Add(move);
        AfterMove(before, move, result, n);
        NoteActionStart(before, result.State, move);
        string described;
        try { described = GameLog.Describe(before, move, result.Events, result.State); }
        catch (Exception e) { described = $"(no log line: {e.Message})"; }
        _trace.AppendLine($"{at,-7} {described}");
        foreach (var issue in result.Issues.Where(i => i.Severity != Severity.Error))
        {
            _trace.AppendLine($"        {issue.Severity}: {issue.Message}");
            if (issue.Severity == Severity.Warning)
                Problem(n, $"warning: {issue.Message}");
        }
        return true;
    }

    // Conversions and burns the site logs in the middle of an action (free spades still to spend, a favour or town to take,
    // offers still being answered, ...): Core takes free actions only between actions, so they wait and are made
    // as soon as the action is complete, at the latest before the turn ends.
    protected readonly List<(Faction Player, Move Move, ILogEntry Note)> _deferred = new();

    // Spaded hexes a move just closed (spades all spent, no dwelling affordable there in Strict): a conversion the site logs
    // next, before a dwelling on one of them, paid for that dwelling, so it goes before the action too.
    protected ValueList<int> _closedSpaded = ValueList<int>.Empty;

    // A dwelling on one of those hexes follows in the log, in the same go.
    protected abstract bool BuildOnClosedSpadedHexFollows(Faction f, ILogEntry n);

    // Conversions being made at an earlier point of the game than their place in the log.
    protected bool _convertingEarlier;

    // A conversion or burn: made now, before the action, or held until the action is complete.
    protected void Free(Faction f, Move move, ILogEntry n)
    {
        // Converting earlier (ConvertBeforeLastEndTurn); or mid-action where Core allows it (a town still to be formed:
        // 931629591 #359), unless a dwelling on a hex the action left closed follows (that conversion paid for it: made
        // before the action, below).
        if (_convertingEarlier || _deferred.Count == 0 && Rules.IsMidAction(S, f) && !BuildOnClosedSpadedHexFollows(f, n)
                && Rules.Apply(S, move).Accepted)
        {
            Do(move, n);
            return;
        }
        if (_deferred.Count == 0 && (Rules.IsMidAction(S, f) || BuildOnClosedSpadedHexFollows(f, n)) && MoveBeforeAction(f, move, n))
            return;
        if (_deferred.Count > 0 || Rules.IsMidAction(S, f))
        {
            if (_deferred.Count == 0)
                _trace.AppendLine($"{n.Place,-7} (conversion can't go before the action either: held until the {Name(f)}' action is complete)");
            _deferred.Add((f, move, n));
            return;
        }
        Do(move, n);
    }

    private void NoteActionStart(GameState before, GameState after, Move move)
    {
        if (before.SpadedHexes.Count > 0 && after.SpadedHexes.Count == 0 && after.ActivePlayer == before.ActivePlayer)
            _closedSpaded = new ValueList<int>(_closedSpaded.Concat(before.SpadedHexes).Distinct());
        // A transform whose hex is not open for a dwelling afterwards (not affordable yet in Strict).
        if (move switch { TransformTerrain t => t.Hex, SpendSpades sp => sp.Hex, _ => (int?)null } is int transformed
            && !after.SpadedHexes.Contains(transformed) && after.ActivePlayer == before.ActivePlayer)
            _closedSpaded = new ValueList<int>(_closedSpaded.Append(transformed).Distinct()); // all the action's closed hexes
        if (after.ActivePlayer != before.ActivePlayer || after.Phase != Phase.Playing)
        {
            _actionStart = null;
            _closedSpaded = ValueList<int>.Empty;
        }
        else if (!before.ActionTaken && after.ActionTaken)
            _actionStart = (_applied.Count - 1, before);
    }

    // A conversion the site logs in the middle of an action: made just before the action instead, the
    // action's moves then made again after it. False (and nothing changed) if that doesn't work.
    protected bool MoveBeforeAction(Faction f, Move move, ILogEntry n)
    {
        if (_actionStart is not (int index, GameState start) || S.ActivePlayer != f)
            return false;
        var tail = _applied.Skip(index).ToList();
        void Restore()
        {
            while (!ReferenceEquals(_h.Current, start) && _h.Undo()) { }
            foreach (var t in tail)
                _h.Apply(t); // the old positions are still there: the same states again
        }
        for (var guard = 0; guard <= tail.Count + 1 && !ReferenceEquals(_h.Current, start); guard++)
            _h.Undo();
        if (!ReferenceEquals(_h.Current, start))
        {
            Restore();
            return false;
        }
        var converted = _h.Apply(move);
        if (!converted.Accepted)
        {
            Restore();
            return false;
        }
        var afterConversion = _h.Current;
        foreach (var t in tail)
            if (!_h.Apply(t).Accepted)
            {
                // the action no longer works with the conversion first: back as it was
                while (!ReferenceEquals(_h.Current, start) && _h.Undo()) { }
                foreach (var u in tail)
                    _h.Apply(u);
                return false;
            }
        _applied.RemoveRange(index, tail.Count);
        _applied.Add(move);
        _applied.AddRange(tail);
        _actionStart = (index + 1, afterConversion);
        _moves++;
        string described;
        try { described = GameLog.Describe(start, move, converted.Events, converted.State); }
        catch (Exception e) { described = $"(no log line: {e.Message})"; }
        _trace.AppendLine($"{n.Place,-7} {described} (logged mid-action by {Site}: made before the action)");
        return true;
    }

    protected void FlushDeferred()
    {
        while (_deferred.Count > 0 && !_stopped)
        {
            var (f, move, n) = _deferred[0];
            if (S.ActivePlayer != f || Rules.IsMidAction(S, f))
                return;
            _deferred.RemoveAt(0);
            Do(move, n);
        }
    }

    // ---------- Stopping, problems ----------

    protected void Stop(ILogEntry? n, string reason)
    {
        _stopped = true;
        _stopReason ??= $"{(n is null ? "setup" : n.Place)}: {reason}";
        if (_stop is null)
        {
            // A refusal: Do's reason is "Core REFUSED <move>: <Core's words>"; the user gets Core's words.
            var refused = _refused is not null && reason.StartsWith("Core REFUSED ");
            var words = refused && reason.IndexOf("}: ", StringComparison.Ordinal) is int at && at >= 0 ? reason[(at + 3)..]
                : refused && reason.IndexOf(": ", StringComparison.Ordinal) is int colon && colon >= 0 ? reason[(colon + 2)..] : reason;
            _stop = new ConversionStop(n?.MoveId, n?.Line, refused ? _refused : null, words);
        }
        Problem(n, reason);
        if (n is not null)
            Line(n, $"  {Site}: {n}");
    }

    protected void Problem(ILogEntry? n, string text)
    {
        _problemCount++;
        Line(n, text);
    }

    private void Line(ILogEntry? n, string text) =>
        _problems.AppendLine($"{(n is null ? "setup" : n.Place),-7} {text}");

    // ---------- Small helpers ----------

    protected static string Name(Faction? f) => f is Faction x ? Factions.Name(x) : "nobody";

    protected Piece Next(Faction f, PieceKind kind) =>
        S[f].NextBuilding(kind) ?? throw new InvalidOperationException($"The {Factions.Name(f)} have no {kind} left in Core.");
}
