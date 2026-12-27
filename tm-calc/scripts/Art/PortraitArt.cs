using System.Linq;
using Core;
using Godot;

namespace TMCalc;

// The faction portraits, drawn from SVG (PortraitArt.Pictures: each faction's drawing, 256 × 256 units, the gold ring
// centred at 128, 128 with radius 120). Each is made into a texture Size × Size pixels, the ring RingWidth wide and
// centred: the layouts that show portraits (player panels, the faction screen, end-game scores) are measured for that.
// Parts that break out of the ring (the Architects' scope, the Enlightened's wings) stay inside the texture.
public static partial class PortraitArt
{
    // The texture's side.
    public const int Size = 256;

    // The ring's outer width in the texture's pixels.
    public const float RingWidth = 170f;

    private const float ArtSize = 256f;      // the drawings' side, in their own units
    private const float ArtRingWidth = 246f; // the ring's outer width in the drawings (radius 120 + half its 6 stroke, twice)

    // The faction's portrait, Size × Size (drawn at twice that for sharpness; see IconArt.Rasterise). Made once.
    public static Texture2D Texture(Faction faction) =>
        IconArt.Cached(("portrait", faction), () => IconArt.Rasterise(Document(faction), new Vector2I(Size, Size), 1f));

    // A faction whose portrait isn't drawn yet (Terra Nova's snow factions): the disc and ring with a snowflake.
    private static string Placeholder(Faction faction)
    {
        string arm = faction == Faction.SnowSprites
            ? "<path d=\"M128 128V52M128 78l-16-14M128 78l16-14M128 100l-20-16M128 100l20-16\"/><circle cx=\"128\" cy=\"44\" r=\"6\"/>"
            : "<path d=\"M128 128V46M128 92l-22-20M128 92l22-20\"/>";
        string arms = string.Concat(System.Linq.Enumerable.Range(0, 6).Select(i => $"<g transform=\"rotate({i * 60} 128 128)\">{arm}</g>"));
        return "<circle cx=\"128\" cy=\"128\" r=\"120\" fill=\"#000000\"/><circle cx=\"128\" cy=\"128\" r=\"120\" fill=\"none\" stroke=\"#fbba25\" stroke-width=\"6\"/>"
            + $"<g fill=\"none\" stroke=\"#e4edf2\" stroke-width=\"9\" stroke-linecap=\"round\">{arms}</g>";
    }

    // The whole SVG for a faction: its drawing scaled about the middle so the ring is RingWidth across.
    public static string Document(Faction faction)
    {
        float k = RingWidth / ArtRingWidth, half = ArtSize / 2f;
        string kk = k.ToString("0.#####", System.Globalization.CultureInfo.InvariantCulture);
        string h = half.ToString(System.Globalization.CultureInfo.InvariantCulture);
        return $"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"{Size}\" height=\"{Size}\" viewBox=\"0 0 {ArtSize} {ArtSize}\">"
            + $"<g transform=\"translate({h} {h}) scale({kk}) translate(-{h} -{h})\">{(Pictures.TryGetValue(faction, out string picture) ? picture : Placeholder(faction))}</g></svg>";
    }
}
