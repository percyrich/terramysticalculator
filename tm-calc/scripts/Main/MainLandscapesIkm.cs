using System.Collections.Generic;
using System.Linq;
using Core;
using Godot;

namespace TMCalc;

// The rest of Main: 더 IKM's revisions of the special landscapes, where they need the screen (Core:
// Rules.LandscapesIkm.cs). A file of the same class (partial). The others need nothing new: the builder's cult step from
// the Cult Palace lights the tracks as any step owed; Winterfall's spade lights only the hexes it may go on (the spade
// targets); the Spectral Polestar's wheel lights only its terrains (MainFireAndIce.cs).
//   The Acolytes between rounds, a cult step owed for a cult bonus spade: besides the tracks, every hex next to the
//     Altar that could become Volcano instead is lit; clicking one makes it Volcano (AltarVolcano).
public partial class Main
{
    private readonly HashSet<int> _altarHexesLit = new();

    // The hexes the Acolytes could make Volcano now with a cult bonus spade (none outside that moment).
    private static ValueList<int> AltarVolcanoHexes(GameState state) =>
        state.Phase == Phase.RoundEndSpades && state.ActivePlayer == Faction.Acolytes
        && state[Faction.Acolytes].CultStepsOwed > 0 && state.LandscapeHex(Faction.Acolytes) is int altar
            ? new(state.Layout.Neighbours(altar).Where(hex => Rules.Apply(state, new AltarVolcano(Faction.Acolytes, hex)).Accepted))
            : ValueList<int>.Empty;

    // A lit hex clicked: it becomes Volcano. True if the press was taken.
    private bool OnPressAltarVolcano(Vector2 mouse)
    {
        GameState state = _history.Current;
        if (_map.HexAt(mouse) is not int hex || !AltarVolcanoHexes(state).Contains(hex))
            return false;
        GetViewport().SetInputAsHandled();
        Submit(new AltarVolcano(Faction.Acolytes, hex));
        return true;
    }

    // The lit hexes, as the Chaos Portal's (MainLandscapes.cs).
    private void RenderAltarVolcano(GameState state)
    {
        ValueList<int> hexes = AltarVolcanoHexes(state);
        foreach (int hex in _altarHexesLit.Except(hexes).ToList())
            _map.ShowHexHighlight(hex, false);
        foreach (int hex in hexes)
            _map.ShowHexHighlight(hex, true, BuildOfferGlints);
        _altarHexesLit.Clear();
        _altarHexesLit.UnionWith(hexes);
    }

    // After "click a track" between rounds: the Altar's other way, while it is open.
    private static string AltarVolcanoHint(GameState state) =>
        AltarVolcanoHexes(state).Count > 0 ? $", or a lit hex to make it Volcano ({Landscapes.Name(Faction.Acolytes)})" : "";
}
