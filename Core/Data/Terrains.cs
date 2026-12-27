using System.Collections.Immutable;

namespace Core;

// The terrain wheel. The seven basic terrains form a cycle by colour: red, yellow, brown, black, blue,
// green, grey, and back to red. One spade moves a hex one step around it.
public static class Terrains
{
    public static readonly ImmutableArray<Terrain> Wheel = ImmutableArray.Create(
        Terrain.Wasteland, // red
        Terrain.Desert,    // yellow
        Terrain.Plains,    // brown
        Terrain.Swamp,     // black
        Terrain.Lake,      // blue
        Terrain.Forest,    // green
        Terrain.Mountain); // grey

    public static bool IsBasic(Terrain terrain) => Wheel.Contains(terrain); // (Terra Nova's five are among them)

    // The colour of a terrain: its place on the wheel; white for Ice, orange for Volcano.
    public static PlayerColour ColourOf(Terrain terrain) => terrain switch
    {
        Terrain.Ice => PlayerColour.White,
        Terrain.Volcano => PlayerColour.Orange,
        Terrain.River => throw new ArgumentOutOfRangeException(nameof(terrain), terrain, "Rivers have no colour."),
        _ => (PlayerColour)Wheel.IndexOf(terrain),
    };

    // Spades needed to turn one terrain into the other on Terra Mystica's wheel.
    public static int? Spades(Terrain from, Terrain to) => Spades(Wheel, from, to);

    // The same on any game's wheel (Ruleset.Wheel): the steps between them going either way round, whichever is
    // shorter. Null if either is not on the wheel (rivers, ice, volcano).
    // TODO: Age of Innovation restricts which way spades may turn the wheel.
    public static int? Spades(ImmutableArray<Terrain> wheel, Terrain from, Terrain to)
    {
        var a = wheel.IndexOf(from);
        var b = wheel.IndexOf(to);
        if (a < 0 || b < 0)
            return null;
        var steps = Math.Abs(a - b);
        return Math.Min(steps, wheel.Length - steps);
    }
}
