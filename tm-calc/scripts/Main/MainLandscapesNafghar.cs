using System.Collections.Generic;
using System.Linq;
using Core;
using Godot;

namespace TMCalc;

// The rest of Main: Nafghar's landscapes for the fan factions, where they need the screen (Core:
// Rules.LandscapesNafghar.cs). A file of the same class (partial).
//   Chash Dallah's Flocking Office: its free income steps are taken with their book (as the book action), the rest given
//     up with the tick; the top line says how many are left.
//   The Conspirators' Hall of the Covenant: the favours it could give are lit in the bank (MainTiles.RenderFavours); a click
//     takes one (TakeFavour); the tick gives it up.
//   The Goblins' Treasure Shrine: with their treasure book clicked, the tracks they could spend it on are lit too
//     (MainFanFactions.cs).
//   The Djinni's Mirage Gallery (whoever's turn it is): their priests that could come back are lit on the cult board; a
//     click takes one back (RecallPriest); the tick on their panel leaves the rest.
//   The Treasurers' Emergency Department and Mint: their panel opens with the Safe's editor under the Safe; a left click
//     on its coin or worker takes one more out, a right click one fewer (kept here, starting at the most allowed); the
//     top line says how many; the tick takes them (TakeFromSafe; none: given up).
//   The Wisps' Glimmering Pool: laid by dragging its token like any landscape (a Lake hex in reach, the Lake hex of their
//     stronghold's free dwelling, the hex of their trading house's spade); the top line says so.
public partial class Main
{
    private Income _takeOut;                 // the Treasurers: what is being taken out of the Safe
    private Income? _takeOutMost;            // ... out of this offer (another offer: back to its most)
    private PlayerPanel _takeOutPanel;       // the panel whose Safe editor shows for it
    private readonly HashSet<Sprite2D> _miragePriestsLit = new();

    // The Djinni owing a Mirage Gallery choice, if any.
    private static PlayerState MirageOwing(GameState state) =>
        state.Phase is Phase.Playing or Phase.RoundEndSpades ? state.Players.FirstOrDefault(p => p.MirageRecallsOwed > 0) : null;

    // What is being taken out of the Safe (a new offer: its most).
    private Income TakeOutChosen(GameState state) =>
        state.SafeTakeOut == _takeOutMost ? _takeOut : state.SafeTakeOut ?? default;

    // ---------- Clicks ----------

    // Early in _Input: a lit priest (the Mirage Gallery), the Safe editor's coin or worker (the Emergency Department,
    // the Mint). True if the event was taken.
    private bool OnNafgharInput(InputEvent @event)
    {
        if (@event is not InputEventMouseButton { Pressed: true, ButtonIndex: MouseButton.Left or MouseButton.Right } button)
            return false;
        GameState state = _history.Current;
        Vector2 mouse = GetGlobalMousePosition();
        if (state.SafeTakeOut is Income most && _takeOutPanel is PlayerPanel panel && panel.SafeEditorKindAt(mouse) is ResourceKind kind)
        {
            GetViewport().SetInputAsHandled();
            int step = button.ButtonIndex == MouseButton.Right ? -1 : 1;
            Income chosen = TakeOutChosen(state);
            _takeOutMost = most;
            if (kind == ResourceKind.Coin)
                chosen = chosen with { Coins = Mathf.Clamp(chosen.Coins + step, 0, most.Coins) };
            else if (kind == ResourceKind.Worker)
                chosen = chosen with { Workers = Mathf.Clamp(chosen.Workers + step, 0, most.Workers) };
            _takeOut = chosen;
            RenderControls(state);
            return true;
        }
        if (button.ButtonIndex == MouseButton.Left && MirageOwing(state) is PlayerState djinni && PriestSlotAt(mouse) is { } slot
            && Rules.MiragePriests(state, djinni.Faction).Contains(slot))
        {
            GetViewport().SetInputAsHandled();
            Submit(new RecallPriest(djinni.Faction, slot.Track, slot.Slot));
            return true;
        }
        return false;
    }

    // The tick on a panel: the Mirage Gallery's priests left on the board; what the Safe gives up taken. True if used.
    private bool OnNafgharTick(Faction faction)
    {
        GameState state = _history.Current;
        if (faction == Faction.Treasurers && state.SafeTakeOut is not null)
        {
            Income chosen = TakeOutChosen(state);
            Submit(new TakeFromSafe(faction, chosen.Coins, chosen.Workers));
            return true;
        }
        if (MirageOwing(state) is PlayerState djinni && djinni.Faction == faction)
        {
            Submit(new RecallPriest(faction));
            return true;
        }
        return false;
    }

    // The player buttons while these wait: the tick for the one answering (with the Safe's take-out, nobody else's).
    private static PlayerButton.Mode? NafgharPlayerButtonMode(GameState state, Faction faction)
    {
        if (state.SafeTakeOut is not null)
            return faction == Faction.Treasurers ? PlayerButton.Mode.Confirm : PlayerButton.Mode.Hidden;
        if (MirageOwing(state) is PlayerState djinni && djinni.Faction == faction)
            return PlayerButton.Mode.Confirm;
        return null;
    }

    // ---------- Drawing ----------

    // After every render: the Mirage Gallery's priests lit; the Safe editor under the Treasurers' Safe for a take-out.
    private void RenderNafghar(GameState state)
    {
        var lit = new HashSet<Sprite2D>();
        if (MirageOwing(state) is PlayerState djinni)
            foreach ((Track track, int slot) in Rules.MiragePriests(state, djinni.Faction))
                if (state.PriestZones[(int)track][slot] is Piece priest && _pieceSprites.TryGetValue(priest, out Sprite2D sprite))
                    lit.Add(sprite);
        foreach (Sprite2D gone in _miragePriestsLit.Except(lit).ToList())
            if (IsInstanceValid(gone))
                EdgeHighlight.SetOnArea(gone, false, default);
        foreach (Sprite2D sprite in lit)
        {
            Rect2 rect = Arrangement.VisibleRect(sprite).Grow(BuildOfferMargin);
            EdgeHighlight.SetOnArea(sprite, true, rect, Mathf.Min(rect.Size.X, rect.Size.Y) / 2, 1, HighlightArt.Colour.Yellow);
        }
        _miragePriestsLit.Clear();
        _miragePriestsLit.UnionWith(lit);

        _takeOut = TakeOutChosen(state);
        _takeOutMost = state.SafeTakeOut;
        PlayerPanel panel = state.SafeTakeOut is not null && PanelFor(Faction.Treasurers) is PlayerPanel { IsCompact: false } open ? open : null;
        if (_takeOutPanel is not null && _takeOutPanel != panel && _safeEditPanel != _takeOutPanel && IsInstanceValid(_takeOutPanel))
            _takeOutPanel.ShowSafeEditor(false);
        _takeOutPanel = panel;
        panel?.ShowSafeEditor(true);
    }

    // ---------- Messages ----------

    // The top line while one of these waits, whoever's turn it is (null otherwise): from FanInstruction.
    private string NafgharFanInstruction(GameState state)
    {
        if (state.SafeTakeOut is Income most)
            return $"{NameOf(Faction.Treasurers)} may take up to {most.Coins} coin(s) and {most.Workers} worker(s) out of their Safe, doubled "
                + $"({LandscapeSets.Name(state, Faction.Treasurers)}): taking {TakeOutChosen(state).Coins} and {TakeOutChosen(state).Workers} - click the coin or worker "
                + "under the Safe for one more, right click for one fewer, then click confirm";
        if (MirageOwing(state) is PlayerState djinni)
            return $"{NameOf(djinni.Faction)} may take a priest back from the cult board ({LandscapeSets.Name(state, djinni.Faction)}): "
                + "click a lit priest (or click confirm to leave them)";
        if (state.Phase == Phase.Playing && state.ActivePlayer is Faction active && active == Faction.Wisps && state[active].LakeDwellingOwed
            && state[active].LandscapeIdea == 1 && !state.HasLandscape(active) && LandscapeSets.IdeaOf(state, active) is not null)
            return $"{NameOf(active)} may place their free dwelling on a Lake hex, or drag their {LandscapeSets.Name(state, active)} onto one instead "
                + "(or click confirm to skip)";
        return null;
    }

    // The Goblins have their Treasure Shrine on the map.
    private static bool ShrineOpen(GameState state, Faction faction) =>
        faction == Faction.Goblins && state.IsInGame(faction) && state.HasLandscape(faction) && state[faction].LandscapeIdea == 2
        && LandscapeSets.IdeaOf(state, faction) is not null;

    // A favour the Hall of the Covenant could give the active Conspirators now (once power offers are answered).
    private static bool CovenantFavourLit(GameState state, int favour) =>
        state.Phase == Phase.Playing && state.PowerOffers.Count == 0 && state.ActivePlayer is Faction active
        && state[active].LandscapeOffers.HasFlag(LandscapeOffer.CovenantFavour) && Rules.CovenantFavours(state, active).Contains(favour);

    // The top line while a Nafghar landscape offers something (null otherwise).
    private static string NafgharLandscapeInstruction(GameState state, PlayerState me)
    {
        string who = Factions.Name(me.Faction), name = LandscapeSets.Name(state, me.Faction);
        if (me.LandscapeOffers.HasFlag(LandscapeOffer.IncomeSteps))
            return $"{who} may take {me.FlockingStepsLeft} more income step(s) without the coins ({name}): click their book (or click confirm to stop)";
        if (me.LandscapeOffers.HasFlag(LandscapeOffer.CovenantFavour))
            return $"{who} may take a 3-step favour of a cult they are on 0 in ({name}): click a lit favour (or click confirm to skip)";
        return null;
    }
}
