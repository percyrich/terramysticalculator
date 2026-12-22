using System.Collections.Generic;
using Core;
using Godot;

namespace TMCalc;

// The rest of Main: the special landscapes' tooltips (Landscapes expansion). A file of the same class (partial).
//   Hovering the landscape's well on a full player panel for LandscapeTooltipDelay (1 s) shows the landscape's name,
//     prerequisite, cost and effect (Core: LandscapeSets.Text, the set's words, the side up) in a tooltip in the top
//     panel's style (TopPanelTooltip), where the pointer was then. It stays there, fixed, until the pointer leaves the
//     well; leaving and coming back starts the wait again. Nothing on a compact panel or on the map.
//   Once the landscape is placed, its well shows a faded copy of the token (LandscapeGhostOpacity) and keeps the tooltip.
//   Checked every frame (from _Process), so nothing else has to call it: the tooltip hides whenever something else has
//     the mouse (a drag, an open menu, a message box, the bookmark map, the end-game scores, the top panel).
public partial class Main
{
    [ExportGroup("Landscape tooltips")]
    [Export] public int LandscapeTooltipLayer { get; set; } = 19;      // under the message boxes (ModalLayer 20), over the top panel
    [Export] public float LandscapeGhostOpacity { get; set; } = 0.3f;  // the placed landscape's faded token in its well
    [Export] public float LandscapeTooltipDelay { get; set; } = 1f;    // seconds over the well before the tooltip shows

    private TopPanelTooltip _landscapeTooltip;                         // made the first time it is shown
    private readonly Dictionary<BuildingBoard, Sprite2D> _landscapeGhosts = new(); // each board's faded token, once made
    private Faction? _landscapeHovered;                                // the well the pointer is in (null: none)
    private ulong _landscapeHoverSince;                                // when it went in (Time.GetTicksMsec)
    private Vector2? _landscapeTooltipAt;                              // where the tooltip shows, once shown (fixed till the pointer leaves)

    // Every frame: each full panel's well (its faded token if the landscape is placed), and the tooltip for the well
    // under the pointer, if any.
    private void UpdateLandscapeTooltip()
    {
        GameState state = _history.Current;
        Vector2 mouse = GetGlobalMousePosition();
        Faction? hovered = null;
        foreach (PlayerState player in state.Players)
        {
            if (PanelFor(player.Faction)?.Board is not BuildingBoard board)
                continue;
            bool wellShown = state.Options.Landscapes && BoardsShown(state) && _board.Visible
                && !PanelFor(player.Faction).IsCompact && board.IsVisibleInTree() && board.LandscapeSlot is not null;
            ShowLandscapeGhost(board, player.Faction, wellShown && state.HasLandscape(player.Faction));
            if (wellShown && IsOverLandscapeWell(board, mouse))
                hovered = player.Faction;
        }

        LandscapeText text = hovered is Faction faction ? LandscapeSets.Text(state, faction, LandscapeSideShown(state, faction)) : null;
        if (text is null || MouseTakenElsewhere())
            hovered = null;
        // Into a well (or another one): the wait starts again; out of it: hidden.
        if (hovered != _landscapeHovered)
        {
            _landscapeHovered = hovered;
            _landscapeHoverSince = Time.GetTicksMsec();
            _landscapeTooltipAt = null;
        }
        if (hovered is null || Time.GetTicksMsec() - _landscapeHoverSince < (ulong)(LandscapeTooltipDelay * 1000))
        {
            if (_landscapeTooltip is not null)
                _landscapeTooltip.Visible = false;
            return;
        }
        _landscapeTooltipAt ??= GetViewport().GetMousePosition();
        if (_landscapeTooltip is null)
        {
            var layer = new CanvasLayer { Name = "LandscapeTooltipLayer", Layer = LandscapeTooltipLayer };
            AddChild(layer);
            layer.AddChild(_landscapeTooltip = new TopPanelTooltip { Name = "LandscapeTooltip" });
        }
        var rows = new List<(string, string)> { ("Prerequisite", text.Prerequisite), ("Cost", text.Cost) };
        if (text.Power is string power)
            rows.Add(("Power", power));
        if (text.Side is string side) // two-sided: the side up, and (in the well) how to turn it over
            rows.Add(("Side", state.HasLandscape(hovered.Value) ? side : $"{side} (click to turn over)"));
        rows.Add(("Effect", text.Effect));
        _landscapeTooltip.ShowAt(_landscapeTooltipAt.Value, text.Name, rows, _topPanel.FrameColour, _topPanel.PanelScale);
    }

    // Whether the point is inside the board's landscape well (the round token's size, as BuildingBoard sizes it).
    private static bool IsOverLandscapeWell(BuildingBoard board, Vector2 point) =>
        board.LandscapeSlot is Node2D well
        && well.GlobalPosition.DistanceTo(point) <= board.LandscapeTokenSize / 2 * well.GlobalScale.X;

    // Something else has the mouse now: a piece, worker, coin, key or bridge held; a menu or message box open; the
    // bookmark map or the end-game scores open; the pointer over the top panel.
    private bool MouseTakenElsewhere() =>
        _dragged is not null || _setupDragged is not null || _draggedWorker is not null || _draggedCoin is not null
        || _setupKey is not null || _setupBridgeSprite is not null || AnyMenuOpen
        || _modal?.IsOpen == true || _historyOverlay?.IsOpen == true || _endgame?.IsOpen == true || IsOverTopPanel();

    // The faded token in the board's well while the landscape is on the map (shown: false hides it). Made on first use,
    // and again if the board rebuilt its well; drawn for the faction the panel shows now.
    private void ShowLandscapeGhost(BuildingBoard board, Faction faction, bool shown)
    {
        _landscapeGhosts.TryGetValue(board, out Sprite2D ghost);
        if (!shown)
        {
            if (ghost is not null && IsInstanceValid(ghost))
                ghost.Visible = false;
            return;
        }
        if (ghost is null || !IsInstanceValid(ghost) || ghost.GetParent() != board.LandscapeSlot)
        {
            ghost = new Sprite2D { Name = "LandscapeGhost" };
            board.LandscapeSlot.AddChild(ghost);
            _landscapeGhosts[board] = ghost;
        }
        Texture2D token = LandscapeToken(_history.Current, faction, LandscapeTokenPixels, marks: true);
        ghost.Texture = token;
        ghost.Scale = Vector2.One * (board.LandscapeTokenSize / Mathf.Max(1, token.GetWidth()));
        ghost.Modulate = new Color(1, 1, 1, LandscapeGhostOpacity);
        ghost.Visible = true;
    }
}
