using System.Text.RegularExpressions;
using Core;

namespace GameConvert;

// SnellmanConverter, continued: play: every row of the log, in order, turned into moves.
public sealed partial class SnellmanConverter
{
    private bool _started;       // the faction whose row this is has been given its turn
    private int? _lastBuilt;     // the hex last built on or upgraded in this row (a town's key goes there)
    private int? _connected;     // the river hex of "connect r12": the Mermaids' town across it
    private bool _incomeRows = true; // before the round's first turn: the setup, the income rows

    protected override void Play()
    {
        for (_row = 0; _row < _g.Rows.Count && !_stopped && S.Phase != Phase.Finished; _row++)
        {
            var row = _g.Rows[_row];
            _command = 0;
            if (row.Comment is not null)
                Comment(row);
            else if (S.Phase >= Phase.PlacingDwellings)
                PlayRow(row);
        }
    }

    private void Comment(LogRow row)
    {
        if (Regex.IsMatch(row.Comment!, @"^Round \d+ income"))
        {
            if (S.Phase == Phase.Playing && S.ActionTaken)
                EndOfRound(row);
            _incomeRows = true;
            SettleRoundEnd();
        }
        else if (Regex.IsMatch(row.Comment!, @"^Round \d+, turn 1$"))
        {
            Settle();
            _incomeRows = false;
        }
        else if (row.Comment!.StartsWith("Scoring ") && S.Phase == Phase.Playing)
            EndOfRound(row); // the last round
    }

    private void PlayRow(LogRow row)
    {
        var f = row.Faction!.Value;
        if (!S.IsInGame(f))
        {
            Stop(row, $"The {Name(f)} are not in the game.");
            return;
        }
        _started = false;
        _lastBuilt = _connected = null;
        for (_command = 0; _command < row.Commands.Count && !_stopped; _command++)
        {
            if (_used.Contains(row.Commands[_command]))
                continue;
            Play(f, row.Commands[_command], row);
            Use(row.Commands[_command]);
        }
        if (_stopped)
            return;
        Settle();
        TakeHeldPower(f, row);
        FlushDeferred();
        // Core gives a round's income at once, before the first of its rows: only each faction's last can agree.
        if (!_stopped && S.Phase == Phase.Playing && (!_incomeRows || !_g.Rows.Skip(_row + 1).TakeWhile(r => r.Comment?.EndsWith(", turn 1") != true).Any(r => r.Faction == f)))
            Check(row);
    }

    // The Alchemists' 12 power for their stronghold, which Core holds until it is asked for.
    private void TakeHeldPower(Faction f, LogRow row)
    {
        if (!_stopped && S.ActivePlayer == f && S[f].PowerHeld > 0)
            Do(new TakeHeldPower(f), row);
    }

    // The faction's turn, once a row: the turns before it are ended.
    private void Start(Faction f, LogRow row)
    {
        Settle();
        if (_started || _stopped || S.Phase != Phase.Playing)
            return;
        _started = true;
        EnsureActive(f, _g.Rows[_row].Commands.Skip(_command).Any(c => c.Is(Main)), row);
    }

    // The next part of a turn that is an action of its own: free spades still unspent are given up first.
    private void StartAction(Faction f, LogRow row)
    {
        Start(f, row);
        if (!_stopped && S.Phase == Phase.Playing && S.ActivePlayer == f && S.SpadesPending)
            Do(new FinishSpades(f), row);
    }

    private static int Number(Match match, int group) => match.Groups[group].Value.Length == 0 ? 1 : int.Parse(match.Groups[group].Value);

    private void Play(Faction f, Command command, LogRow row)
    {
        if (command.Is(@"setup|wait|dig \d+|cult_income.*|other_income.*|score_resources|\+\d+vp for .*|\[.*\]"))
            return; // no move of its own: "dig" pays for the transform or dwelling after it; the rest Core does
        if (command.Is(Answer))
        {
            Settle();
            // (No offer is made here to a player whose power is all in bowl 3: the log has them take it for nothing.)
            if (!_used.Contains(command) && command.Is("leech .*") && new[] { "VP", "P1", "P2", "P3" }.Any(key => row.Change(key) != 0))
                Problem(row, $"the log has the {Name(f)} take power here, but there is no such offer: {command.Text}");
        }
        else if (command.As(@"build (\w+)") is { } build)
            Build(f, Hex(build.Groups[1].Value), row);
        else if (command.As(@"upgrade (\w+) to (\w+)") is { } upgrade)
        {
            StartAction(f, row);
            _lastBuilt = Hex(upgrade.Groups[1].Value);
            if (!_stopped)
                Do(new UpgradeBuilding(Next(f, SnellmanTables.ToBuilding(upgrade.Groups[2].Value)), _lastBuilt.Value), row);
        }
        else if (command.As(@"transform (\w+)(?: to (\w+))?") is { } transform)
        {
            var to = transform.Groups[2].Success ? SnellmanTables.ToTerrain(transform.Groups[2].Value) : S[f].BuildTerrain;
            if (to is Terrain terrain)
                Transform(f, Hex(transform.Groups[1].Value), terrain, row);
            else
                Stop(row, "A transform with no terrain named.");
        }
        else if (command.As(@"action (\w+)") is { } action)
        {
            StartAction(f, row);
            if (!_stopped)
                Action(f, action.Groups[1].Value, row);
        }
        else if (command.As(@"send p to (\w+)(?: for (\d+))?") is { } send)
            SendPriest(f, SnellmanTables.ToTrack(send.Groups[1].Value), send.Groups[2].Success ? Number(send, 2) : null, row);
        else if (command.Is("advance ship") || command.Is("advance dig"))
        {
            StartAction(f, row);
            if (!_stopped)
                Do(command.Is("advance ship") ? new UpgradeShipping(f) : new UpgradeSpades(f), row);
        }
        else if (command.As(@"pass(?: bon(\d+))?") is { } pass)
        {
            var tile = pass.Groups[1].Success ? SnellmanTables.PassTile(Number(pass, 1)) : (int?)null;
            if (S.Phase == Phase.PickingPassTiles && tile is int first)
            {
                Do(new PickPassTile(f, first), row);
                return;
            }
            StartAction(f, row);
            if (!_stopped)
                Do(new Pass(f, tile), row);
        }
        else if (command.As(@"bridge (\w+):(\w+)") is { } bridge)
        {
            Start(f, row);
            if (!_stopped)
                Do(new PlaceBridge(f, Hex(bridge.Groups[1].Value), Hex(bridge.Groups[2].Value)), row);
        }
        else if (command.As(@"\+(\d*)fav(\d+)") is { } favour)
        {
            Start(f, row);
            if (!_stopped)
                Do(new TakeFavour(f, SnellmanTables.Favour(Number(favour, 2))), row);
        }
        else if (command.As(@"\+(\d*)tw(\d+)") is { } town)
            for (var i = 0; i < Number(town, 1) && !_stopped; i++)
                Town(f, SnellmanTables.KeyTile(Number(town, 2)), row);
        else if (command.As(@"connect (\w+)") is { } connect)
            _connected = Hex(connect.Groups[1].Value);
        else if (command.As(@"\+(\d*)(fire|water|earth|air)") is { } step)
        {
            Settle(); // the Cultists' step
            for (var i = 0; i < Number(step, 1) && !_stopped && !_used.Contains(command); i++)
                if (S[f].CultStepsOwed > 0)
                    Do(new TakeCultStep(f, SnellmanTables.ToTrack(step.Groups[2].Value)), row);
                else
                    Problem(row, $"the log has the {Name(f)} go up a cult, but they have no step to take: {command.Text}");
        }
        else if (command.Is(@"-\d*(fire|water|earth|air)"))
            Settle(); // normally used already, with the Volcano it pays for
        else if (command.Is("-spade"))
        {
            if (_incomeRows)
                return; // a round-end spade not used: given up already (SettleRoundEnd)
            Start(f, row);
            if (!_stopped && S.SpadesPending && S.ActivePlayer == f)
                Do(new FinishSpades(f), row);
        }
        else if (command.As(@"burn (\d+)") is { } burn)
        {
            for (var i = 0; i < Number(burn, 1) && !_stopped; i++)
                Conversion(f, new BurnPower(f), row);
        }
        else if (command.As(@"convert (\d*) ?(\w+) to (\d*) ?(\w+)") is { } convert)
            Convert(f, Number(convert, 1), convert.Groups[2].Value, convert.Groups[4].Value, row);
        else if (command.Is("gain p3 for vp|unlock-terrain .*"))
        {
            Settle();
            if (!_used.Contains(command))
                Problem(row, $"the log has the {Name(f)} \"{command.Text}\", but they have no such choice here");
        }
        else
            Stop(row, $"\"{command.Text}\" is not known to the converter.");
    }

    private void Build(Faction f, int hex, LogRow row)
    {
        if (S.Phase == Phase.PlacingDwellings)
        {
            Do(new PlaceStartingDwelling(Next(f, PieceKind.Dwelling), hex), row);
            return;
        }
        Start(f, row);
        _lastBuilt = hex;
        if (_stopped)
            return;
        // Free spades (a power action's, a pass tile's) with no transform of their own: "action ACT5. build E4".
        if (S.ActivePlayer == f && S[f].SpadesOwed > 0 && !S.SpadedHexes.Contains(hex) && S[f].BuildTerrain is Terrain home
            && S.HexTerrain[hex] != home && !Do(new SpendSpades(f, hex, home), row))
            return;
        if (S.ActivePlayer == f && S.SpadesPending && S.SpadedHexes.Contains(hex))
        {
            if (S[f].SpadesOwed == 0 || Do(new FinishSpades(f), row))
                Do(new BuildOnSpadedHex(Next(f, PieceKind.Dwelling), hex), row);
            return;
        }
        StartAction(f, row);
        if (!_stopped)
            Do(new BuildDwelling(Next(f, PieceKind.Dwelling), hex), row);
    }

    private void Transform(Faction f, int hex, Terrain to, LogRow row)
    {
        if (S.Phase == Phase.RoundEndSpades)
        {
            Do(new SpendSpades(f, hex, to), row);
            return;
        }
        Start(f, row);
        if (_stopped)
            return;
        if (S.ActivePlayer == f && S[f].SpadesOwed > 0)
        {
            Do(new SpendSpades(f, hex, to), row);
            return;
        }
        StartAction(f, row);
        // The hex's dwelling follows in the row: transformed and built on as one action.
        if (!_stopped)
            Do(new TransformTerrain(f, hex, to), row);
    }

    // "action ACT4" (a power action), "action BON1", "action FAV6", "action ACTW" (a stronghold's).
    private void Action(Faction f, string name, LogRow row)
    {
        if (Regex.Match(name, @"^act(\d)$") is { Success: true } power)
        {
            Do(new TakePowerAction(f, SnellmanTables.PowerAction(Number(power, 1))), row);
            return;
        }
        // The command of the row that says what the action is for ("+FIRE", "build E4"), if it needs one.
        Match? Rest(string pattern)
        {
            var found = TakeFromRow(pattern)?.As(pattern);
            if (found is null)
                Stop(row, $"\"{name.ToUpperInvariant()}\" without what it is used for.");
            return found;
        }
        var source = name.StartsWith("bon") ? BonusSource.PassTile : name.StartsWith("fav") ? BonusSource.Favour : BonusSource.Stronghold;
        switch (name)
        {
            case "bon1" or "actg":
                Do(new BonusSpades(f, source), row);
                break;
            case "bon2" or "fav6" or "acta":
                if (Rest(@"\+\d*(fire|water|earth|air)") is { } step)
                    Do(new BonusCultStep(f, source, SnellmanTables.ToTrack(step.Groups[1].Value)), row);
                break;
            case "actw":
                if (Rest(@"build (\w+)") is { } build)
                    Do(new BonusBuild(f, source, (_lastBuilt = Hex(build.Groups[1].Value)).Value), row);
                break;
            case "acts":
                if (Rest(@"upgrade (\w+) to tp") is { } upgrade)
                    Do(new BonusTradingPost(f, source, (_lastBuilt = Hex(upgrade.Groups[1].Value)).Value), row);
                break;
            case "actn":
                // "transform F6 to yellow", or straight "build F6" (which then builds there).
                if ((TakeFromRow(@"transform .*") ?? RestOfRow().FirstOrDefault(c => c.Is("build .*")))?.As(@"\w+ (\w+)(?: to \w+)?") is { } sandstorm)
                    Do(new BonusSandstorm(f, source, Hex(sandstorm.Groups[1].Value)), row);
                else
                    Stop(row, "\"ACTN\" without the hex it is used on.");
                break;
            case "actc":
                Do(new BonusDoubleAction(f, source), row);
                break;
            case "acte":
                Do(new BuildBridge(f), row); // "bridge E4:F5" follows
                break;
            case "acth5" or "acth6":
                if (Rest(@"pick-color (\w+)") is { } colour)
                    Do(new BonusShapeshift(f, source, SnellmanTables.ToTerrain(colour.Groups[1].Value), PayWithTokens: name == "acth6"), row);
                break;
            default:
                Stop(row, $"The action \"{name.ToUpperInvariant()}\" is not known to the converter.");
                break;
        }
    }

    // "send p to FIRE for 2"; without the steps, the best free slot.
    private void SendPriest(Faction f, Track track, int? steps, LogRow row)
    {
        StartAction(f, row);
        if (_stopped)
            return;
        var slot = Enumerable.Range(0, Config.PriestSlotsPerZone).Cast<int?>()
            .FirstOrDefault(i => !S.IsSlotTaken(track, i!.Value) && (steps is null || Config.PriestSlots[i.Value].Steps == steps));
        if (S[f].TopPriest is not Piece priest || slot is not int free)
            Stop(row, $"The {Name(f)} send a priest to {track}, but {(slot is null ? "no such place is free" : "they have none in hand")}.");
        else
            Do(new PlacePriest(priest, track, free), row);
    }

    // Snellman doesn't say where a town's key lies: on the hex just built on if it can, else on the first hex of the town;
    // the Mermaids' river town on the river hex they named.
    private void Town(Faction f, int key, LogRow row)
    {
        Start(f, row);
        if (_stopped)
            return;
        var hexes = new List<int>();
        if (_connected is int river)
            hexes.Add(river);
        if (_lastBuilt is int built)
            hexes.Add(built);
        hexes.AddRange(S.HexesBuiltOnBy(f));
        var hex = hexes.Cast<int?>().FirstOrDefault(h => Rules.Apply(S, new FormTown(f, key, h!.Value)).Accepted);
        _connected = null;
        Do(new FormTown(f, key, hex ?? hexes[0]), row);
    }

    // "convert 3PW to 1W": as many of Core's conversions, each of one coin, worker or priest.
    private void Convert(Faction f, int count, string from, string to, LogRow row)
    {
        if ((from, to) == ("w", "p")) // the Darklings' stronghold
        {
            Start(f, row);
            Do(new ExchangeWorkersForPriests(f, count), row);
            return;
        }
        if ((from, to) == ("c", "vp") && f != Faction.Alchemists && S.Round >= Config.Rounds)
        {
            // The end's coins into VP (3 for 1), done by hand on the last turn: Core does it in the final scoring. Until then
            // the counts differ, so this faction's are not compared any more.
            _ahead[f] = int.MaxValue;
            return;
        }
        (int Times, Move[] Moves) = (from, to) switch
        {
            ("pw", "c") => (count, new Move[] { new ConvertPowerToCoin(f) }),
            ("pw", "w") => (count / Config.PowerPerWorker, new Move[] { new ConvertPowerToWorker(f) }),
            ("pw", "p") => (count / Config.PowerPerPriest, new Move[] { new ConvertPowerToPriest(f) }),
            ("p", "w") => (count, new Move[] { new ConvertPriestToWorker(f) }),
            ("p", "c") => (count, new Move[] { new ConvertPriestToWorker(f), new ConvertWorkerToCoin(f) }),
            ("w", "c") => (count, new Move[] { new ConvertWorkerToCoin(f) }),
            ("vp", "c") => (count, new Move[] { new ConvertVictoryPointToCoin(f) }),
            ("c", "vp") => (count / Config.AlchemistsCoinsPerVictoryPoint, new Move[] { new ConvertCoinsToVictoryPoint(f) }),
            _ => (0, Array.Empty<Move>()),
        };
        if (Moves.Length == 0)
            Stop(row, $"Converting {from} to {to} is not known to the converter.");
        for (var i = 0; i < Times && !_stopped; i++)
            foreach (var move in Moves)
                Conversion(f, move, row);
    }

    private void Conversion(Faction f, Move move, LogRow row)
    {
        // After a build of the Cultists or Shapeshifters whose power offers are still open: the power they get if everyone
        // declines comes after the conversion, so it is made before the build if it can be.
        if (f is Faction.Cultists or Faction.Shapeshifters && S.PowerOffers.Count > 0 && S.PowerOffers[0].Builder == f && MoveBeforeAction(f, move, row))
            return;
        Start(f, row);
        TakeHeldPower(f, row);
        if (!_stopped)
            Free(f, move, row);
    }

    // ---------- Turns and rounds ----------

    // Before a faction's turn: the turns before it are ended (spades not spent are given up, then End turn). action: the
    // row takes a turn, so the faction's own turn ends first if it has already acted (everyone else has passed).
    private void EnsureActive(Faction f, bool action, LogRow row)
    {
        for (var guard = 0; guard < 12 && !_stopped; guard++)
        {
            Settle();
            if (_stopped || S.Phase != Phase.Playing || S.ActivePlayer is not Faction active || active == f && !(action && S.ActionTaken))
                return;
            if (!S.ActionTaken)
            {
                Problem(row, $"the log has the {Name(f)} act next, but here it is the {Name(active)}' turn and they have not acted");
                return; // the move itself will be refused and say why
            }
            CompleteTurn(active, row);
        }
    }

    // One step towards the end of the active faction's turn.
    private void CompleteTurn(Faction active, ILogEntry? n)
    {
        if (S.SpadesPending)
            Do(new FinishSpades(active), n);
        else if (S[active].BridgesOwed > 0 && S[active].BridgesOptional)
            Do(new SkipBridges(active), n);
        else if (_deferred.Count > 0)
        {
            FlushDeferred();
            if (_deferred.Count > 0)
                Stop(n, $"Conversions held back from the {Name(_deferred[0].Player)}' action could not be made before their turn ended.");
        }
        else
            Do(new EndTurn(active), n);
    }

    // The round's last turn ends: everyone has passed.
    private void EndOfRound(LogRow? row)
    {
        var round = S.Round;
        for (var guard = 0; guard < 12 && !_stopped; guard++)
        {
            Settle();
            if (_stopped || S.Phase != Phase.Playing || S.ActivePlayer is not Faction active || !S.ActionTaken)
                break;
            CompleteTurn(active, row);
        }
        if (!_stopped && S.Phase == Phase.Playing && S.Round == round && !InProgress)
            Problem(row, $"the log ends the round, but here the {Name(S.ActivePlayer)} still have a turn (passed so far: {string.Join(", ", S.PassOrder.Select(Factions.Name))})");
    }

    // The spades of the round's end, in Core's order (Snellman's players spend them in any): each faction's transforms
    // (the Acolytes' cult steps) before the next round's first turn; those not in the log are given up.
    private void SettleRoundEnd()
    {
        for (var guard = 0; guard < 40 && !_stopped && S.Phase == Phase.RoundEndSpades && S.ActivePlayer is Faction active; guard++)
        {
            var spent = _g.Rows.Skip(_row).TakeWhile(row => row.Comment is null || !row.Comment.EndsWith(", turn 1"))
                .Where(row => row.Faction == active).SelectMany(row => row.Commands)
                .FirstOrDefault(c => !_used.Contains(c) && c.Is(@"transform .*|\+\d*(fire|water|earth|air)"));
            if (spent is null && S[active].CultStepsOwed > 0)
            {
                Stop(Current, $"The {Name(active)} have a cult step to take, but the log has none for them here.");
                return;
            }
            if (spent is null)
            {
                Do(new FinishSpades(active), Current);
                continue;
            }
            Play(active, spent, spent.Row);
            _used.Add(spent); // (not Use: the income rows can be compared all the same)
        }
    }

    protected override void Finish()
    {
        EndOfRound(null); // a game in progress: the last turn ends too
        if (S.Phase != Phase.Finished && !InProgress)
            Problem(null, $"After the last row of the log the game has not ended here: {S.Phase}, {Name(S.ActivePlayer)} to act.");
    }
}
