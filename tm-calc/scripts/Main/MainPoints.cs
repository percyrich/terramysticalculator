using System;
using System.Collections.Generic;
using System.Linq;
using Core;
using Godot;

namespace TMCalc;

// The rest of Main: victory points (and some coins and workers) shown arriving. For each point a player gains
// (VictoryPointsGained with a source and a trigger: Core says what scored it and what set that off), a GatheringLight
// gathers on the source and the trigger and flies to the player's VP count, one point at a time, PointsIntervalSeconds apart
// however many moves queue them (so points arrive at a steady rate); a point lost is the same light in
// PointsLossColour. The end of a round's cult rewards in coins and workers come the same way, one light per coin or
// worker, to those counts: from the round tile that ended and the player's marker on its track (or, for coins per
// priest in the priest zones, each of their priests there); spades as below; the other rewards are not shown. Each count
// ticks as its lights land (PlayerPanel.SetInFlight). Moves made here (Submit) and redone (StepForward, from the
// position's events) show them; undo and history jumps stop any still to come at once, and the counts show the true
// totals.
// The same lights, with no count, show other things arriving: spades gained, one light per spade, to the spades waiting
// under the player button (each icon appears as its light lands; a count like the others: PlayerPanel's spades owed);
// bridges gained to the player's bridges; a power action's coins and workers to their counts (which wait for them) and
// its priest to the priest going into the hand; the coins or workers a treasure of the Goblins' brings, from their book
// to their counts (its power or cult steps: no light at all); and, as a cue, a light on each octagon used (a bonus action, the book
// action, a power action giving nothing else shown) that rises and falls back onto it, unless its spades or bridge
// already fly from it. Final scoring's
// points (FinalPointsScored) fly like any others, the largest network's from each of its buildings in turn; the scores
// table waits for the last of them (RenderFinalScores).
// A file of the same class (partial), only to keep Main.cs a manageable size.
// Areas are measured when the move's lights are queued, just after its render starts (so a tile on its way somewhere,
// e.g. the pass tile given back, is measured where it was); the target is followed every frame (a panel may move).
public partial class Main
{
    private readonly Queue<PointShot> _pointShots = new(); // (ExportGroup("") must stand on a field or property)
    private readonly List<(GatheringLight Light, PointShot Shot)> _pointLights = new();
    private readonly Dictionary<(Faction, ResourceKind), int> _inFlight = new(); // queued or flying, signed
    private double _nextShotAt;                                                    // engine seconds
    private bool _endgameWaiting; // the game finished while lights were on their way: the scores open after the last

    // One light: from where to where. Kind null: nothing is counted (a cue, a bridge). Target: where it flies to (global,
    // followed every frame); null: the panel's count of Kind. A gain: an amount of one resource with what to show it from
    // (worked out when queued; null: nothing to show it from, so it is counted at once), and where each of its lights
    // flies (by its number in the gain; null: the count).
    private sealed record PointShot(Faction Faction, ResourceKind? Kind, int Sign, LightArea Source, LightArea Trigger, Func<Vector2?> Target);
    private sealed record Gain(Faction Faction, ResourceKind? Kind, int Amount, Func<LightArea?> Source, Func<LightArea?> Trigger,
        Func<int, Vector2?> Target = null);

    // Lights still to come or flying, or counts still waiting for theirs.
    private bool PointLightsBusy => _inFlight.Count > 0 || _pointShots.Count > 0 || _pointLights.Count > 0;

    private static double NowSeconds => Time.GetTicksMsec() / 1000.0;

    // What an accepted move gains that can be shown (a source, a trigger and a panel to fly to), counted as in flight
    // before the render, so the panels show the counts without it. before: the state the move was made in; move: the
    // move (null: none known).
    private List<Gain> TakeGainsInFlight(MoveResult result, GameState before, Move move)
    {
        var gains = new List<Gain>();
        if (!result.Accepted || !BoardsShown(before))
            return gains; // nothing flies during setup: the boards appear with everything already on them
        gains.AddRange(Cues(result, before, move));
        // Spades held: each light to its own icon under the player button, the first after those already there.
        var spadesHeld = result.Events.OfType<SpadesGained>().Where(gained => gained.Held)
            .GroupBy(gained => gained.Faction).ToDictionary(group => group.Key, group => group.Sum(gained => gained.Count));
        var spadesBefore = spadesHeld.ToDictionary(pair => pair.Key,
            pair => Math.Max(0, (result.State.IsInGame(pair.Key) ? result.State[pair.Key].SpadesOwed : 0) - pair.Value));
        foreach (GameEvent happened in result.Events)
            switch (happened)
            {
                case VictoryPointsGained { Source: PointsArea source, Trigger: PointsArea trigger } gained:
                    gains.Add(new Gain(gained.Faction, ResourceKind.VictoryPoint, gained.Amount,
                        () => AreaFor(source, gained.Faction, _history.Current), () => AreaFor(trigger, gained.Faction, _history.Current)));
                    break;
                case RoundEndRewardReceived reward:
                    gains.AddRange(RoundRewardGains(reward, before));
                    break;
                // Fan factions: the Goblins' treasure from the town's key or the temple or sanctuary built; the
                // Treasurers' Safe, doubled, from the Safe to their counts.
                case TreasureGained treasure:
                {
                    PointsArea from = result.Events.OfType<TownFormed>().Where(town => town.Faction == treasure.Faction)
                        .Select(town => (PointsArea)new PointsArea.KeyOn(town.Hex)).FirstOrDefault()
                        ?? result.Events.OfType<BuildingUpgraded>().Where(built => built.Building.Owner == treasure.Faction)
                            .Select(built => (PointsArea)new PointsArea.OnHex(built.Hex)).FirstOrDefault();
                    if (from is not null)
                        gains.Add(new Gain(treasure.Faction, ResourceKind.Treasure, 1,
                            () => AreaFor(from, treasure.Faction, _history.Current), () => AreaFor(from, treasure.Faction, _history.Current)));
                    break;
                }
                case SafeOpened opened:
                {
                    Func<LightArea?> safe = () => PanelFor(opened.Faction)?.BookNode is Node2D book ? ExtentArea(book) : null;
                    gains.Add(new Gain(opened.Faction, ResourceKind.Coin, opened.Coins, safe, safe));
                    gains.Add(new Gain(opened.Faction, ResourceKind.Worker, opened.Workers, safe, safe));
                    break;
                }
                // Spades to spend: from what gave them (the round tile and the marker as for the round's other rewards:
                // the round the move ended) to the spades under the player button.
                case SpadesGained { Held: true, Source: PointsArea source } spades:
                {
                    Faction faction = spades.Faction;
                    PointsArea trigger = spades.Trigger ?? source;
                    int first = spadesBefore[faction];
                    spadesBefore[faction] += spades.Count;
                    gains.Add(new Gain(faction, ResourceKind.Spade, spades.Count,
                        () => AreaFor(source, faction, before), () => AreaFor(trigger, faction, before),
                        n => PanelFor(faction)?.SpadeSlotCentre(first + n)));
                    break;
                }
                // Bridges to place: from what gave them to the player's bridges (nothing counted).
                case BridgesGained { Source: PointsArea source } bridges:
                {
                    Faction faction = bridges.Faction;
                    Func<LightArea?> from = () => AreaFor(source, faction, before);
                    gains.Add(new Gain(faction, null, bridges.Count, from, from, _ => PanelFor(faction)?.BridgeBankCentre));
                    break;
                }
                // Final scoring: the network's points from each of its buildings in turn; the rest as any points.
                case FinalPointsScored { Source: PointsArea.Network network } scored when network.Hexes.Count > 0:
                    for (var i = 0; i < Math.Abs(scored.Amount); i++)
                    {
                        int hex = network.Hexes[i % network.Hexes.Count];
                        Func<LightArea?> building = () => LightArea.MapHex(_map, hex, _board);
                        gains.Add(new Gain(scored.Faction, ResourceKind.VictoryPoint, Math.Sign(scored.Amount), building, building));
                    }
                    break;
                case FinalPointsScored scored:
                    gains.Add(new Gain(scored.Faction, ResourceKind.VictoryPoint, scored.Amount,
                        () => AreaFor(scored.Source, scored.Faction, _history.Current), () => AreaFor(scored.Trigger, scored.Faction, _history.Current)));
                    break;
            }
        gains.RemoveAll(gain => gain.Amount == 0 || PanelFor(gain.Faction) is null);
        foreach (Gain gain in gains)
            if (gain.Kind is ResourceKind kind)
                _inFlight[(gain.Faction, kind)] = _inFlight.GetValueOrDefault((gain.Faction, kind)) + gain.Amount;
        return gains;
    }

    // A light on each octagon the move used (a bonus action, the book action, a power action), rising from it and falling
    // back onto it: unless its spades or bridges fly from it (they are its light). Not for Setup's marks (used or not).
    private IEnumerable<Gain> Cues(MoveResult result, GameState before, Move move)
    {
        if (move is ToggleBonusAction or TogglePowerAction)
            yield break;
        HashSet<(Faction, PointsArea)> flying = result.Events.OfType<SpadesGained>().Where(spades => spades.Held)
            .Select(spades => (spades.Faction, spades.Source))
            .Concat(result.Events.OfType<BridgesGained>().Select(bridges => (bridges.Faction, bridges.Source)))
            .ToHashSet();
        Gain Cue(Faction faction, PointsArea token)
        {
            if (flying.Contains((faction, token)))
                return null;
            Func<LightArea?> area = () => AreaFor(token, faction, _history.Current);
            return new Gain(faction, null, 1, area, area, _ => area() is LightArea at ? (Vector2?)_board.ToGlobal(at.Centre) : null);
        }
        foreach (PlayerState player in result.State.Players.Where(player => before.IsInGame(player.Faction)))
            foreach (BonusActionId used in player.BonusActionsUsed.Except(before[player.Faction].BonusActionsUsed))
                if (Cue(player.Faction, new PointsArea.Octagon(used)) is Gain octagon)
                    yield return octagon;
        if (move is TakePowerAction power)
        {
            foreach (Gain gain in PowerActionGains(result, power, flying))
                yield return gain;
            yield break;
        }
        // The Goblins' treasure: coins and workers fly from their book to their counts; power and cult steps just come.
        if (move is SpendTreasure spent)
        {
            PlayerState had = before[spent.Player], has = result.State[spent.Player];
            Func<LightArea?> book = () => AreaFor(new PointsArea.BookAction(), spent.Player, _history.Current);
            if (spent.Kind == PieceKind.TradingPost)
                yield return new Gain(spent.Player, ResourceKind.Coin, has.Coins - had.Coins, book, book);
            else if (spent.Kind == PieceKind.Temple)
                yield return new Gain(spent.Player, ResourceKind.Worker, has.Workers - had.Workers, book, book);
            yield break;
        }
        Gain cue = move switch
        {
            BuildBridge built => Cue(built.Player, new PointsArea.BookAction()),
            SwapTracks swapped => Cue(swapped.Player, new PointsArea.BookAction()),
            AdvanceIncomeTrack advanced => Cue(advanced.Player, new PointsArea.BookAction()),
            _ => null,
        };
        if (cue is not null)
            yield return cue;
    }

    // A power action's light: to what it gives (coins and workers to their counts, counted as they land; each priest to
    // its sprite as it goes into the player's hand); its spades and bridges fly from it already (SpadesGained,
    // BridgesGained); otherwise a cue on it.
    private IEnumerable<Gain> PowerActionGains(MoveResult result, TakePowerAction taken, HashSet<(Faction, PointsArea)> flying)
    {
        Faction faction = taken.Player;
        var token = new PointsArea.PowerAction(taken.Action);
        Func<LightArea?> area = () => AreaFor(token, faction, _history.Current);
        Income income = PowerActions.All[taken.Action].Income;
        bool routed = flying.Contains((faction, token));
        if (income.Coins > 0)
            yield return new Gain(faction, ResourceKind.Coin, income.Coins, area, area);
        if (income.Workers > 0)
            yield return new Gain(faction, ResourceKind.Worker, income.Workers, area, area);
        List<Piece> priests = result.Events.OfType<PriestGained>().Select(gained => gained.Priest)
            .Where(priest => priest.Owner == faction).ToList();
        for (var i = 0; i < income.Priests; i++)
        {
            Piece? priest = i < priests.Count ? priests[i] : null; // none: the supply was empty (or the Riverwalkers choose)
            yield return new Gain(faction, null, 1, area, area, _ =>
                priest is Piece piece && _pieceSprites.TryGetValue(piece, out Sprite2D sprite) && IsInstanceValid(sprite)
                    ? (Vector2?)sprite.GlobalPosition
                    : PanelFor(faction)?.PriestStack is Node2D stack ? (Vector2?)stack.GlobalPosition : null);
        }
        if (!routed && income.Coins <= 0 && income.Workers <= 0 && income.Priests <= 0)
            yield return new Gain(faction, null, 1, area, area, _ => area() is LightArea at ? (Vector2?)_board.ToGlobal(at.Centre) : null);
    }

    // A round's cult reward in coins and workers: from that round's tile (the round the move ended) and the player's
    // marker on its track; coins per priest in the priest zones from each of their priests there.
    private IEnumerable<Gain> RoundRewardGains(RoundEndRewardReceived reward, GameState before)
    {
        if (before.Round < 1 || before.Round > before.ChosenRoundTiles.Count)
            yield break;
        int index = before.Round - 1;
        RoundTileDefinition tile = RoundTiles.All[before.ChosenRoundTiles[index]];
        Faction faction = reward.Faction;
        Func<LightArea?> roundTile = () => _roundTileSprites[index] is Node2D view ? ExtentArea(view) : null;
        int coins = reward.Income.Coins, workers = reward.Income.Workers;
        if (tile.CoinsPerPriestOnTracks > 0 && coins > 0)
        {
            List<Piece> priests = before.PriestZones.SelectMany(zone => zone)
                .Where(slot => slot is Piece priest && priest.Owner == faction).Select(slot => slot!.Value).ToList();
            if (priests.Count * tile.CoinsPerPriestOnTracks == coins)
                foreach (Piece priest in priests)
                    yield return new Gain(faction, ResourceKind.Coin, tile.CoinsPerPriestOnTracks, roundTile, () => PieceArea(priest));
            else
                yield return new Gain(faction, ResourceKind.Coin, coins, roundTile, roundTile);
            coins = 0;
        }
        Func<LightArea?> marker = tile.Track is Track track ? () => TrackerArea(faction, track) : roundTile;
        if (coins > 0)
            yield return new Gain(faction, ResourceKind.Coin, coins, roundTile, marker);
        if (workers > 0)
            yield return new Gain(faction, ResourceKind.Worker, workers, roundTile, marker);
    }

    // After the render: one shot per point (coin, worker, spade, bridge, cue), in the order Core gave them.
    private void QueueGains(List<Gain> gains)
    {
        foreach (Gain gain in gains)
        {
            if (gain.Source() is not LightArea from || gain.Trigger() is not LightArea by)
            {
                Land(gain.Faction, gain.Kind, gain.Amount); // nothing to show it from: counted at once
                continue;
            }
            int sign = gain.Amount > 0 ? 1 : -1;
            for (var i = 0; i < Mathf.Abs(gain.Amount); i++)
            {
                int n = i;
                Func<Vector2?> target = gain.Target is { } to ? () => to(n) : null;
                _pointShots.Enqueue(new PointShot(gain.Faction, gain.Kind, sign, from, by, target));
            }
        }
        _nextShotAt = Math.Max(_nextShotAt, NowSeconds);
    }

    // Where a light flies to now (global): its own target, or its count on the player's panel; null: nowhere to go.
    private Vector2? ShotTarget(PointShot shot) =>
        shot.Target is not null ? shot.Target()
        : shot.Kind is ResourceKind kind && PanelFor(shot.Faction) is PlayerPanel panel ? (Vector2?)panel.HoldingCentre(kind)
        : null;

    // Every frame: the next shots that are due, and each flying light's target where its count now is.
    private void UpdatePointLights()
    {
        double now = NowSeconds;
        while (_pointShots.Count > 0 && now >= _nextShotAt)
        {
            PointShot shot = _pointShots.Dequeue();
            _nextShotAt += PointsIntervalSeconds;
            if (PanelFor(shot.Faction) is null || ShotTarget(shot) is not Vector2 to)
            {
                Land(shot.Faction, shot.Kind, shot.Sign);
                continue;
            }
            GatheringLight light = GatheringLight.Play(_board, shot.Source, shot.Trigger, _board.ToLocal(to));
            if (shot.Sign < 0)
                light.Modulate = PointsLossColour;
            var entry = (light, shot);
            _pointLights.Add(entry);
            light.Landed += () => Land(shot.Faction, shot.Kind, shot.Sign);
            light.Finished += () => _pointLights.Remove(entry);
        }
        foreach (var (light, shot) in _pointLights)
        {
            if (!IsInstanceValid(light) || PanelFor(shot.Faction) is null || ShotTarget(shot) is not Vector2 to)
                continue;
            Vector2 target = _board.ToLocal(to);
            if (target.DistanceSquaredTo(light.Target) > 0.25f)
            {
                light.Target = target;
                light.Refresh();
            }
        }
        if (_endgameWaiting && !PointLightsBusy)
        {
            _endgameWaiting = false;
            RenderFinalScores(_history.Current); // the last light has landed: the scores (MainTownsAndPower.cs)
        }
    }

    private void Land(Faction faction, ResourceKind? counted, int amount)
    {
        if (counted is not ResourceKind kind)
            return; // a cue or a bridge: nothing to count
        int left = _inFlight.GetValueOrDefault((faction, kind)) - amount;
        if (left == 0)
            _inFlight.Remove((faction, kind));
        else
            _inFlight[(faction, kind)] = left;
        PanelFor(faction)?.ShowInFlight(kind, left);
    }

    // Before a panel shows its player: what is still flying to it.
    private void ShowInFlightOn(PlayerPanel panel, Faction faction)
    {
        panel.ClearInFlight();
        foreach (var ((owner, kind), amount) in _inFlight)
            if (owner == faction)
                panel.SetInFlight(kind, amount);
    }

    // Undo, redo, a history jump: every light still to come or flying goes, and the counts show the true totals
    // (the render that follows shows them).
    private void StopPointLights()
    {
        _pointShots.Clear();
        foreach (var (light, _) in _pointLights)
            if (IsInstanceValid(light))
                light.QueueFree();
        _pointLights.Clear();
        _inFlight.Clear();
        foreach (PlayerPanel panel in _panels)
            panel.ClearInFlight();
    }

    // A piece's sprite (a priest in a zone) and a cult track marker, as ellipses round what they draw.
    private LightArea? PieceArea(Piece piece) =>
        _pieceSprites.TryGetValue(piece, out Sprite2D sprite) ? EllipseArea(sprite) : null;

    private LightArea? TrackerArea(Faction faction, Track track) =>
        _trackerSprites.TryGetValue((faction, track), out Sprite2D sprite) ? EllipseArea(sprite) : null;

    private LightArea EllipseArea(Sprite2D sprite)
    {
        LightArea box = RoundedArea(sprite, Arrangement.VisibleRect(sprite), 0f);
        return LightArea.Ellipse(box.Centre, box.Size);
    }

    // ---------- Where things are, as light areas in the board's pixels ----------

    private LightArea? AreaFor(PointsArea area, Faction faction, GameState state)
    {
        PlayerPanel panel = PanelFor(faction);
        switch (area)
        {
            case PointsArea.OnHex on:
                return LightArea.MapHex(_map, on.Hex, _board);
            case PointsArea.KeyOn key: // on its way there now: where it lands, the hex at the key's size
                LightArea hex = LightArea.MapHex(_map, key.Hex, _board);
                return LightArea.Hex(hex.Centre, hex.HexRadius * KeyOnMapScale);
            case PointsArea.OnBridge on when _bridgeSprites.TryGetValue(on.Bridge, out Sprite2D bridge):
                return RoundedArea(bridge, Arrangement.VisibleRect(bridge), 4f);
            case PointsArea.RoundTile when state.Round >= 1 && _roundTileSprites[state.Round - 1] is Node2D tile:
                return ExtentArea(tile);
            case PointsArea.Favour favour:
            {
                FavourTile? held = state[faction].FavourTiles.Where(t => t.Id == favour.Id).Select(t => (FavourTile?)t).FirstOrDefault();
                return held is FavourTile owned && _favourSprites.TryGetValue(owned, out Node2D view) ? ExtentArea(view) : null;
            }
            case PointsArea.PassTile pass when _passTileSprites.TryGetValue(pass.Id, out Node2D view):
                return ExtentArea(view);
            case PointsArea.Portrait when panel?.Portrait is Sprite2D portrait:
            {
                LightArea box = RoundedArea(portrait, Arrangement.VisibleRect(portrait), 0f);
                return LightArea.Ellipse(box.Centre, box.Size);
            }
            case PointsArea.Shipping when panel?.GetNodeOrNull<Node2D>("Shipping") is Node2D shipping:
                return ExtentArea(shipping);
            case PointsArea.Spades when panel?.GetNodeOrNull<Node2D>("Spades") is Node2D spades:
                return ExtentArea(spades);
            case PointsArea.BowlThree when panel is not null:
                return RoundedArea(panel.PowerBank, PowerBowlsView.BowlRect(3), PointsTileCornerRadius);
            case PointsArea.PowerAction power:
            {
                PowerActionView view = PowerActionNode(power.Action);
                return OctagonArea(view.To ?? view);
            }
            case PointsArea.Octagon octagon when panel?.OctagonNode(octagon.Bonus) is Node2D node && node.IsVisibleInTree():
                return OctagonArea(node);
            case PointsArea.BookAction when panel?.BookNode is Node2D book && book.IsVisibleInTree():
                return ExtentArea(book);
            case PointsArea.Marker marker:
                return TrackerArea(faction, marker.Track);
            case PointsArea.CultTrack track when _tracks.GetNodeOrNull<Node2D>(track.Track.ToString()) is Node2D column:
                return RoundedArea(column, new Rect2(-CultArt.TrackSize / 2, CultArt.TrackSize), PointsTileCornerRadius);
            case PointsArea.Coins when panel?.HoldingNode(ResourceKind.Coin) is Sprite2D coins:
                return EllipseArea(coins);
            case PointsArea.FinalTile when _finalTileShown is not null && IsInstanceValid(_finalTileShown):
                return ExtentArea(_finalTileShown);
            default:
                return null;
        }
    }

    // An octagon (an ActionToken, or anything round), as an ellipse round what it draws.
    private LightArea? OctagonArea(Node2D node) =>
        ExtentArea(node) is LightArea box ? LightArea.Ellipse(box.Centre, box.Size) : null;

    // What a node draws (Arrangement.Extent), as a rounded rectangle; null if it draws nothing measurable.
    private LightArea? ExtentArea(Node2D node)
    {
        Rect2 drawn = Arrangement.Extent(node); // in its parent's pixels, round the node's origin
        if (drawn.Size == Vector2.Zero || node.GetParent() is not CanvasItem parent)
            return null;
        drawn.Position += node.Position;
        return RoundedArea(parent, drawn, PointsTileCornerRadius);
    }

    // A rectangle in a node's own pixels, as a rounded rectangle in the board's (upright, holding it).
    private LightArea RoundedArea(CanvasItem node, Rect2 rect, float cornerRadius)
    {
        Transform2D toBoard = _board.GetGlobalTransform().AffineInverse() * node.GetGlobalTransform();
        Vector2[] corners = { rect.Position, new(rect.End.X, rect.Position.Y), rect.End, new(rect.Position.X, rect.End.Y) };
        var box = new Rect2(toBoard * corners[0], Vector2.Zero);
        foreach (Vector2 corner in corners.Skip(1))
            box = box.Expand(toBoard * corner);
        return LightArea.RoundedRect(box, cornerRadius);
    }
}
