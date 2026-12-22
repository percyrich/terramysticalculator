using System;
using System.Collections.Generic;
using System.Linq;
using Core;
using Godot;

namespace TMCalc;

// The rest of Main: the landscape sets' choices (LandscapeSets). A file of the same class (partial).
//   A fan faction's landscape: picking a fan faction with more than one of Nafghar's landscapes opens a choice
//     (TopPanelChoiceModal) listing each with its cost and effect (both sides of a two-sided one); Proceed adds the faction
//     with the one ticked (AddPlayer). The X, Esc or a click outside cancels the pick. Setting up a game in progress, a
//     right-click on the faction's landscape well opens the same choice to change it (EditLandscapeIdea).
//   A two-sided landscape: a click on its token in the well (a full panel; not while it is lit to be laid) turns it
//     over. The side shown is only on screen until the landscape is placed: placing it sends that side (WithLandscapeSide).
//   The token: LandscapeToken, the official picture (its mark as the set has it) or a fan faction's picture for its idea
//     and side (LandscapeArt.FanToken; a letter token for an idea without one).
public partial class Main
{
    private TopPanelChoiceModal _landscapeChoice;                              // made the first time it opens
    private readonly Dictionary<Faction, LandscapeSide> _landscapeSidesShown = new(); // two-sided tokens turned over in their wells
    private (Faction Faction, Vector2 At, MouseButton Button)? _landscapeWellPress;   // a press on a well, to see if it is a click

    // ---------- Joining with a landscape ----------

    // The move that adds this faction on the faction screen: AddPlayer, or (for a fan faction with a choice of landscape)
    // null, with the choice opened, its Proceed adding the faction. A faction that couldn't join anyway gets its AddPlayer
    // (refused, with the reason shown).
    private Move JoinMove(GameState state, Faction faction)
    {
        IReadOnlyList<LandscapeIdea> ideas = LandscapeSets.Ideas(state, faction);
        if (ideas.Count <= 1 || !Rules.Apply(state, new AddPlayer(faction, 1)).Accepted)
            return new AddPlayer(faction, ideas.Count > 1 ? 1 : 0);
        OpenLandscapeChoice(faction, ideas, -1, "Proceed", idea => Submit(new AddPlayer(faction, idea)));
        return null;
    }

    // The choice of the faction's landscape: each idea's name, then its cost and effect. current: the idea ticked to
    // start with (1 = the first; less: none). chosen: called with the idea chosen (1 = the first).
    private void OpenLandscapeChoice(Faction faction, IReadOnlyList<LandscapeIdea> ideas, int current, string keyText, Action<int> chosen)
    {
        if (_landscapeChoice is null)
        {
            var layer = new CanvasLayer { Name = "LandscapeChoiceLayer", Layer = ModalLayer };
            AddChild(layer);
            layer.AddChild(_landscapeChoice = new TopPanelChoiceModal { Name = "LandscapeChoice" });
        }
        // The click that opens it would otherwise go on to the choice's own dimmed screen, which closes it at once.
        GetViewport().SetInputAsHandled();
        string who = NameOf(faction);
        _landscapeChoice.Open($"The {who}' landscape", $"Choose which of Nafghar's landscapes the {who} play with.",
            ideas.Select(idea => (idea.Name, Describe(idea))).ToList(), current - 1, keyText,
            _topPanel.FrameColour, _topPanel.PanelScale, index => chosen(index + 1));
    }

    // An idea's cost and effect (and power value, if not 1); both sides of a two-sided one.
    private static string Describe(LandscapeIdea idea)
    {
        LandscapeText a = LandscapeSets.Text(idea, LandscapeSide.A);
        string head = $"Cost: {a.Cost}" + (a.Power is string power ? $". Power: {power}" : "");
        return idea.TwoSided
            ? $"{head}\nA, {idea.SideA}: {a.Effect}\nB, {idea.SideB}: {LandscapeSets.Text(idea, LandscapeSide.B).Effect}"
            : $"{head}\n{a.Effect}";
    }

    // While the choice is open: Esc closes it, and nothing else here sees the event (its keys do).
    private bool OnLandscapeChoiceInput(InputEvent @event)
    {
        if (_landscapeChoice is null || !_landscapeChoice.IsOpen)
            return false;
        if (@event.IsActionPressed("ui_cancel"))
        {
            GetViewport().SetInputAsHandled();
            _landscapeChoice.Close();
        }
        return true;
    }

    // ---------- Clicks on a well ----------

    // Seen before anything else handles the mouse (nothing is taken from them): a left click on a two-sided token in its
    // well turns it over; setting up a game in progress, a right-click on a well with a choice opens the choice. A click:
    // pressed and released within ClickSlop, on the same faction's well.
    private void NoteLandscapeClick(InputEvent @event)
    {
        if (@event is not InputEventMouseButton { ButtonIndex: MouseButton.Left or MouseButton.Right } button)
            return;
        GameState state = _history.Current;
        Vector2 mouse = GetGlobalMousePosition();
        Faction? well = LandscapeWellUnder(state, mouse);
        if (button.Pressed)
        {
            // (Not when something else has the mouse; on release it may: the token picked up by this very press.)
            _landscapeWellPress = well is Faction pressed && !MouseTakenElsewhere() ? (pressed, mouse, button.ButtonIndex) : null;
            return;
        }
        if (_landscapeWellPress is not { } press || press.Button != button.ButtonIndex || well != press.Faction
            || mouse.DistanceTo(press.At) > ClickSlop)
        {
            _landscapeWellPress = null;
            return;
        }
        _landscapeWellPress = null;
        Faction faction = press.Faction;
        if (button.ButtonIndex == MouseButton.Left && !state.HasLandscape(faction) && LandscapeSets.IsTwoSided(state, faction)
            && !IsLitToLay(faction))
        {
            _landscapeSidesShown[faction] = LandscapeSideShown(state, faction) == LandscapeSide.A ? LandscapeSide.B : LandscapeSide.A;
            ShowNote(""); // (a press that couldn't pick it up says why: not now)
            Render(animate: true);
        }
        else if (button.ButtonIndex == MouseButton.Right && state.Phase == Phase.SettingUp
                 && LandscapeSets.Ideas(state, faction) is { Count: > 1 } ideas)
            OpenLandscapeChoice(faction, ideas, state[faction].LandscapeIdea, "Change",
                idea => { if (idea != _history.Current[faction].LandscapeIdea) Submit(new EditLandscapeIdea(faction, idea)); });
    }

    // The faction whose landscape well (on a full panel) is under the point, if any.
    private Faction? LandscapeWellUnder(GameState state, Vector2 point)
    {
        foreach (PlayerState player in state.Players)
            if (PanelFor(player.Faction) is { IsCompact: false } panel && panel.Board is BuildingBoard board
                && board.IsVisibleInTree() && board.LandscapeSlot is not null && IsOverLandscapeWell(board, point))
                return player.Faction;
        return null;
    }

    // The token is lit to be laid (after a transform; the Chaos Portal): a click lays it instead.
    private bool IsLitToLay(Faction faction) =>
        _landscapeOfferSprite is not null && _pieceSprites.TryGetValue(LandscapePiece(faction), out Sprite2D token)
        && token == _landscapeOfferSprite;

    // ---------- Sides and tokens ----------

    // The side up: as placed once on the map; until then, as last turned over in the well (A to start with).
    private LandscapeSide LandscapeSideShown(GameState state, Faction faction) =>
        state.IsInGame(faction) && state.HasLandscape(faction) ? state[faction].LandscapeSide
            : _landscapeSidesShown.GetValueOrDefault(faction, LandscapeSide.A);

    // A landscape placed (or set up) with a two-sided token goes with the side shown in its well.
    private Move WithLandscapeSide(Move move)
    {
        GameState state = _history.Current;
        return move switch
        {
            PlaceLandscape m when LandscapeSets.IsTwoSided(state, m.Player) => m with { Side = LandscapeSideShown(state, m.Player) },
            EditLandscape { Hex: not null } m when LandscapeSets.IsTwoSided(state, m.Player) => m with { Side = LandscapeSideShown(state, m.Player) },
            _ => move,
        };
    }

    // The faction's token in this game, `size` pixels across. marks: what it needs shown (in the well).
    private Texture2D LandscapeToken(GameState state, Faction faction, int size, bool marks)
    {
        if (!Factions.IsFanFaction(faction))
            return LandscapeArt.Token(faction, size, marks && LandscapeArt.ShowsMark(faction, state.Options.LandscapeSet));
        Terrain ground = LandscapeSets.OnRiver(state, faction) ? Terrain.River : LandscapeArt.Ground(faction) ?? Terrain.Mountain;
        if (LandscapeSets.IdeaOf(state, faction) is { } idea
            && LandscapeArt.FanPictureKey(faction, state[faction].LandscapeIdea, idea.TwoSided, LandscapeSideShown(state, faction)) is { } key)
            return LandscapeArt.FanToken(key, ground, size, marks && idea.OnRiver); // the Sunken Spire's spade: its cost
        char letter = !LandscapeSets.IsTwoSided(state, faction) ? 'L' : LandscapeSideShown(state, faction) == LandscapeSide.B ? 'B' : 'A';
        return LandscapeArt.LetterToken(ground, size, letter);
    }
}
