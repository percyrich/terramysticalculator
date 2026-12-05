using Core;
using Godot;

namespace TMCalc;

// The rest of Main: the map screen. Every map is shown in miniature (MapPicker), two rows of three; clicking one
// chooses it (ChooseMap, through SetupMoveAt) and goes straight on to the round tiles: the miniature flies to the map's
// place on the board and grows to its size while the others fade out and the board fades in (FlyChosenMap). Under them,
// "Custom map" opens the custom map editor (MainCustomMap.cs). A file of the same class (partial), only to keep Main.cs a
// manageable size.
public partial class Main
{
    private MapPicker _mapChoices;

    private void ReadyMapChoices()
    {
        _mapChoices = GetNodeOrNull<MapPicker>("%MapChoices");
        if (_mapChoices is null)
        {
            _mapChoices = new MapPicker { Name = "MapChoices", Position = MapChoicesCentre };
            _mapSelect.AddChild(_mapChoices);
        }
        _mapChoices.Build(Maps.Premade);
        ReadyCustomMap(); // the "Custom map" key under them and its editor (MainCustomMap.cs)
    }

    // The map just chosen: a copy of its miniature flies from it to the map's place on the board, growing to the map's
    // size (MoveSeconds), and is gone; the miniature itself is hidden meanwhile (shown again with the map screen:
    // RenderCustomMap). A custom map (from the editor) has no miniature: the board simply fades in.
    private void FlyChosenMap(GameState state)
    {
        if (state.ChosenMap is not MapId id || id == MapId.Custom || _mapChoices.ChoiceFor(id) is not Node2D choice)
            return;
        Node2D copy = MapPicker.Miniature(Maps.ById(id), _mapChoices.MapWidth, out Vector2 size);
        AddChild(copy);
        copy.GlobalPosition = choice.GlobalPosition;
        copy.Scale = choice.GlobalScale;
        choice.Visible = false;
        Rect2 bounds = _map.ShownBounds();
        float scale = size.X > 0 ? bounds.Size.X / size.X : 1f;
        Tween tween = copy.CreateTween().SetParallel();
        tween.TweenProperty(copy, "global_position", bounds.GetCenter(), MoveSeconds)
            .SetTrans(Tween.TransitionType.Cubic).SetEase(Tween.EaseType.InOut);
        tween.TweenProperty(copy, "scale", Vector2.One * scale, MoveSeconds)
            .SetTrans(Tween.TransitionType.Cubic).SetEase(Tween.EaseType.InOut);
        tween.Chain().TweenCallback(Callable.From(copy.QueueFree));
    }
}
