using Core;

namespace GameConvert;

// SnellmanConverter, continued: what Core waits for after a move, found further on in the log.
public sealed partial class SnellmanConverter
{
    // Everything Core is waiting on that Snellman logs elsewhere: power offered to neighbours, the Acolytes' payment for a
    // Volcano, the Cultists' step, the Shapeshifters' token, the Riverwalkers' priests, where a key goes.
    private void Settle()
    {
        for (var guard = 0; guard < 60 && !_stopped; guard++)
        {
            if (S.PowerOffers.Count > 0)
                AnswerOffer();
            else if (S.Players.FirstOrDefault(p => p.CultStepsToPay > 0) is { } acolytes)
            {
                var payment = @"-\d*(fire|water|earth|air)";
                if (TakeFromRow(payment) is not { } paid)
                {
                    Stop(Current, $"The {Name(acolytes.Faction)} owe {acolytes.CultStepsToPay} cult steps, but the log has none paid here.");
                    return;
                }
                Do(new PayCultSteps(acolytes.Faction, SnellmanTables.ToTrack(paid.As(payment)!.Groups[1].Value)), paid.Row);
            }
            else if (S.Players.FirstOrDefault(p => p.Faction == Faction.Cultists && p.CultStepsOwed > 0) is not null)
            {
                if (AfterAccepted(Faction.Cultists, @"\+(fire|water|earth|air)", beforeNext: false) is { } step)
                    Do(new TakeCultStep(Faction.Cultists, SnellmanTables.ToTrack(step.Text[1..])), step.Row);
                else
                    Do(new DeclineCultStep(Faction.Cultists), (LogRow?)Current);
            }
            else if (S.Players.FirstOrDefault(p => p.TokenOfferOwed) is { } shapeshifters)
            {
                var token = AfterAccepted(shapeshifters.Faction, "gain p3 for vp", beforeNext: true);
                Do(new AnswerTokenOffer(shapeshifters.Faction, token is not null), token?.Row ?? Current);
            }
            else if (S.Players.FirstOrDefault(p => p.PriestChoicesOwed > 0) is { } riverwalkers)
            {
                // Every priest they gain has its own command: "unlock-terrain red", or "unlock-terrain gain-priest".
                var choice = Ahead().FirstOrDefault(c => c.Row.Faction == riverwalkers.Faction && c.Is("unlock-terrain .*"));
                if (choice is not null)
                    Use(choice);
                var terrain = choice?.Text["unlock-terrain ".Length..];
                Do(new ChoosePriest(riverwalkers.Faction, terrain is null or "gain-priest" ? null : SnellmanTables.ToTerrain(terrain)), choice?.Row ?? Current);
            }
            else if (S.Players.FirstOrDefault(p => p.TopStepChoiceOwed) is { } climber)
            {
                var row = _g.Rows[_row];
                var track = Enum.GetValues<Track>().Cast<Track?>().FirstOrDefault(t => row.Count(t!.Value.ToString().ToUpperInvariant()) == Config.TrackMax
                    && climber.TrackSteps[(int)t.Value] < Config.TrackMax && Rules.Apply(S, new TakeTopStep(climber.Faction, t.Value)).Accepted);
                if (track is not Track top)
                {
                    Stop(Current, $"The {Name(climber.Faction)} choose which track to finish with their key, but the log shows none on {Config.TrackMax} here.");
                    return;
                }
                Do(new TakeTopStep(climber.Faction, top), Current);
            }
            else
                return;
        }
    }

    // What a faction did once an opponent took the power from its build: the next command matching the pattern after the
    // log's next "[opponent accepted power]" for that faction, both marked used; null if there is none. The faction may
    // have taken other turns by then. beforeNext: it must come before the marker of a later build. Not the "+FIRE" of an
    // action ("action BON2. +FIRE").
    private Command? AfterAccepted(Faction f, string pattern, bool beforeNext)
    {
        var after = Ahead().Where(c => c.Row.Faction == f).SkipWhile(c => !c.Is(AcceptedMarker)).ToList();
        if (after.Count == 0)
            return null;
        Use(after[0]);
        var found = after.Skip(1).TakeWhile(c => !(beforeNext && c.Is(AcceptedMarker)))
            .FirstOrDefault(c => c.Is(pattern) && !c.Row.Commands.Take(c.Index).Any(a => !_used.Contains(a) && a.Is("action (bon2|fav6|acta)")));
        if (found is not null)
            Use(found);
        return found;
    }

    private const string AcceptedMarker = @"\[opponent accepted power\]";

    private const string Answer = @"(leech|decline) (\d+) from (\w+)";

    // The first power offer Core waits on: the player's next answer to that builder, before a turn of their own.
    private void AnswerOffer()
    {
        var offer = S.PowerOffers[0];
        var answer = FindAnswer(offer.Player, offer.Builder, offer.Power);
        if (answer is null)
            Problem(Current, $"the {Name(offer.Builder)}' build offers the {Name(offer.Player)} {offer.Power} power; the log has no answer, so it is declined");
        else
        {
            Use(answer);
            if (answer.As(Answer)!.Groups[2].Value is var amount && int.Parse(amount) != offer.Power)
                Problem(answer.Row, $"the {Name(offer.Builder)}' build offers the {Name(offer.Player)} {offer.Power} power here; the log says {amount}");
        }
        Do(answer?.As(Answer)!.Groups[1].Value == "leech" ? new AcceptPower(offer.Player) : new DeclinePower(offer.Player), answer?.Row ?? Current);
    }

    private Command? FindAnswer(Faction f, Faction builder, int power)
    {
        Command? other = null;
        foreach (var command in Ahead().Where(c => c.Row.Faction == f))
        {
            if (command.Is(Main))
                break;
            if (command.As(Answer) is not { } answer || SnellmanTables.ToFaction(answer.Groups[3].Value) != builder)
                continue;
            if (int.Parse(answer.Groups[2].Value) == power)
                return command;
            other ??= command;
        }
        return other;
    }

    // Power Core gave without asking (1, for no VP), at once or after the offers before it: its answer in the log is used up.
    // The same for the power the Cultists or the Shapeshifters get when everyone declines ("[all opponents declined power]").
    protected override void AfterMove(GameState before, Move move, MoveResult result, ILogEntry? n)
    {
        if (before.ActivePlayer is not Faction active || before.Phase != Phase.Playing)
            return;
        var answering = move is AcceptPower or DeclinePower;
        var builder = answering ? before.PowerOffers[0].Builder : active;
        foreach (var answered in result.Events.OfType<PowerOfferAnswered>().Skip(answering ? 1 : 0))
            if (FindAnswer(answered.Faction, builder, answered.Gained) is { } answer)
            {
                Use(answer);
                if (answer.Is("decline .*"))
                    Problem(answer.Row, $"the {Name(answered.Faction)} decline {answered.Gained} power worth no VP, which is taken without asking here");
            }
            else
                Problem(n, $"the {Name(answered.Faction)} gain {answered.Gained} power from the {Name(builder)}' build without asking here; the log has no answer");
        if (move is DeclinePower && result.Events.OfType<PowerGained>().Any(gained => gained.Faction == builder)
            && Ahead().FirstOrDefault(c => c.Row.Faction == builder && c.Is(@"\[all opponents declined power\]")) is { } marker)
            Use(marker);
    }
}
