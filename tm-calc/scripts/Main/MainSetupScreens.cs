using System.Collections.Generic;
using System.Linq;
using Core;
using Godot;

namespace TMCalc;

// The rest of Main: how the setup screens come and go. Each setup screen (the game, the map, the round tiles, the pass
// tiles, the factions) fades in and out (FadeSeconds); the board fades in once the map is chosen, and the player boards
// (with everything on them and the cult trackers) once the factions are complete (BoardsShown): until then the board
// is drawn from the game with no players (BoardState). Tiles chosen fly from their choice to their place on the board,
// and back on undo (FlyIn, FlyBackAndFree). A file of the same class (partial), only to keep Main.cs a manageable size.
public partial class Main
{
    // The player boards are shown: the factions are complete (from the starting VP, Setup's editing or Calculator's
    // starting dwellings on).
    private static bool BoardsShown(GameState state) => state.Phase > Phase.ChoosingSpecialTerrain;

    // The game as the board shows it: before the player boards appear, with no players (their pieces, trackers and
    // panels stay hidden while the factions are chosen).
    private static GameState BoardState(GameState state) =>
        BoardsShown(state) ? state : state with { Players = ValueList<PlayerState>.Empty, TurnOrder = ValueList<Faction>.Empty };

    private bool _boardsWereShown; // at the last render: so their first showing can fade in

    // ---------- Screens fading in and out ----------

    private readonly Dictionary<CanvasItem, bool> _screenShown = new();   // where each screen is going
    private readonly Dictionary<CanvasItem, Tween> _screenFades = new();

    // Shows or hides a setup screen (or the board): at once, or fading over FadeSeconds (hidden once it has faded out).
    private void ShowScreen(CanvasItem screen, bool show, bool animate)
    {
        // There already, or on its way; a render without animation (a jump, a load) finishes a fade at once.
        if (_screenShown.TryGetValue(screen, out bool going) && going == show && (animate || !_screenFades.ContainsKey(screen)))
            return;
        _screenShown[screen] = show;
        if (_screenFades.Remove(screen, out Tween running))
            running.Kill();
        if (!animate)
        {
            screen.Visible = show;
            screen.Modulate = screen.Modulate with { A = 1f };
            return;
        }
        if (show && !screen.Visible)
        {
            screen.Modulate = screen.Modulate with { A = 0f };
            screen.Visible = true;
        }
        Tween tween = screen.CreateTween();
        tween.TweenProperty(screen, "modulate:a", show ? 1f : 0f, FadeSeconds);
        if (!show)
            tween.TweenCallback(Callable.From(() =>
            {
                screen.Visible = false;
                screen.Modulate = screen.Modulate with { A = 1f };
            }));
        _screenFades[screen] = tween;
    }

    // The player boards' first showing: each board, the pieces on it and the cult trackers fade in from nothing to
    // where their own fades are going (a part hidden in the compact layout stays hidden).
    private void FadeInBoards()
    {
        var items = new List<CanvasItem>();
        items.AddRange(_panels.Where(panel => panel.Visible));
        items.AddRange(_panelPieces.Where(_pieceSprites.ContainsKey).Select(piece => (CanvasItem)_pieceSprites[piece]));
        items.AddRange(_trackerSprites.Values);
        foreach (CanvasItem item in items)
        {
            float alpha = _fader.TargetOf(item);
            _fader.To(item, 0f);
            _fader.To(item, alpha, FadeSeconds);
        }
    }

    // ---------- Tiles flying between the setup screens and the board ----------

    // A tile's new picture flies in from where its choice is (global position and scale): it starts there, at that
    // size, and slides to its own place (its position and scale as already set), as pieces do.
    private void FlyIn(Node2D sprite, Vector2 fromPosition, Vector2 fromScale)
    {
        Vector2 position = sprite.Position, scale = sprite.Scale;
        Node2D parent = sprite.GetParent<Node2D>();
        sprite.Position = parent.ToLocal(fromPosition);
        sprite.Scale = fromScale / parent.GlobalScale;
        Slide(sprite, position, animate: true);
        Resize(sprite, scale, animate: true);
    }

    private void FlyIn(Node2D sprite, Node2D from) => FlyIn(sprite, from.GlobalPosition, from.GlobalScale);

    // A tile's picture going back (undone): it slides to its choice, at the choice's size, and is gone.
    private void FlyBackAndFree(Node2D sprite, Node2D to)
    {
        Node2D parent = sprite.GetParent<Node2D>();
        Slide(sprite, parent.ToLocal(to.GlobalPosition), animate: true);
        Resize(sprite, to.GlobalScale / parent.GlobalScale, animate: true);
        GetTree().CreateTimer(SlideSeconds).Timeout += () =>
        {
            if (IsInstanceValid(sprite))
                RemoveSprite(sprite);
        };
    }
}
