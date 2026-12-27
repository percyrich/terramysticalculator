using Core;
using Godot;

namespace TMCalc;

// The rest of Main: the map screen. Every map is shown in miniature (MapPicker), two rows of three; clicking one
// chooses it (ChooseMap, through SetupMoveAt) and goes straight on to the round tiles: the miniature flies to the map's
// place on the board and grows to its size while the others fade out and the board fades in (FlyChosenMap). Under them,
// "Custom map" opens the custom map editor (MainCustomMap.cs). A file of the same class (partial), only to keep Main.cs a
// manageable size.
//   A map bigger than the usual 13 by 9 (a 14-top custom map) is shrunk to fit the usual map's place on the board,
//   centred in it (FitMap); the pieces, bridges and tokens on it shrink with it (MapToPieces).
public partial class Main
{
    private MapPicker _mapChoices;
    private (Vector2 Position, Vector2 Scale)? _mapHome; // the map's place and size as the scene has it (the usual map's)

    // How big the map's pixels are in the Pieces layer's (1 for the usual maps; less on a shrunk one).
    private float MapToPieces => _map.GlobalScale.Y / Mathf.Max(0.0001f, _pieceLayer.GlobalScale.Y);

    // How much the map is shrunk (1: not at all).
    private float MapShrink => _mapHome is { } home ? _map.Scale.Y / Mathf.Max(0.0001f, home.Scale.Y) : 1f;

    // After the map is built: a bigger layout shrunk (never grown) to fit the base map's outline box, centred on it.
    private void FitMap(MapLayout layout)
    {
        _mapHome ??= (_map.Position, _map.Scale);
        var (home, homeScale) = _mapHome.Value;
        Rect2 usual = _map.LayoutBounds(Maps.Base.Layout), own = _map.LayoutBounds(layout);
        float shrink = Mathf.Min(1f, Mathf.Min(usual.Size.X / Mathf.Max(1, own.Size.X), usual.Size.Y / Mathf.Max(1, own.Size.Y)));
        _map.Scale = homeScale * shrink;
        _map.Position = home + usual.GetCenter() * homeScale - own.GetCenter() * homeScale * shrink;
    }

    private void ReadyMapChoices()
    {
        _mapChoices = GetNodeOrNull<MapPicker>("%MapChoices");
        if (_mapChoices is null)
        {
            _mapChoices = new MapPicker { Name = "MapChoices", Position = MapChoicesCentre };
            _mapSelect.AddChild(_mapChoices);
        }
        ShowMapsOf(GameKind.TerraMystica);
        ReadyCustomMap(); // the "Custom map" key under them and its editor (MainCustomMap.cs)
    }

    private GameKind? _mapsShown;

    // The maps to choose from are the game's (RenderCustomMap keeps them so).
    private void ShowMapsOf(GameKind game)
    {
        if (_mapsShown == game)
            return;
        _mapsShown = game;
        _mapChoices.Build(Maps.PremadeFor(game));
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
