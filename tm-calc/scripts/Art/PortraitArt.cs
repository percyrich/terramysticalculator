using Core;
using Godot;

namespace TMCalc;

// The faction portraits, drawn from SVG (PortraitArt.Pictures: each faction's drawing, 256 × 256 units, the gold ring
// centred at 128, 128 with radius 120). They took the place of the old 256 × 256 picture files (since deleted)
// and keep their size: a texture Size × Size pixels with the ring as wide as the old pictures' rings (RingWidth),
// centred, so every layout made for the old pictures (player panels, the faction screen, end-game scores) still fits.
// Parts that break out of the ring (the Architects' scope, the Enlightened's wings) stay inside the texture.
public static partial class PortraitArt
{
    // The texture's side, as the old pictures (256 × 256).
    public const int Size = 256;

    // The ring's outer width in the texture's pixels: the old pictures' rings were about 170 px across.
    public const float RingWidth = 170f;

    private const float ArtSize = 256f;      // the drawings' side, in their own units
    private const float ArtRingWidth = 246f; // the ring's outer width in the drawings (radius 120 + half its 6 stroke, twice)

    // The faction's portrait, Size × Size (drawn at twice that for sharpness; see IconArt.Rasterise). Made once.
    public static Texture2D Texture(Faction faction) =>
        IconArt.Cached(("portrait", faction), () => IconArt.Rasterise(Document(faction), new Vector2I(Size, Size), 1f));

    // The whole SVG for a faction: its drawing scaled about the middle so the ring is RingWidth across.
    public static string Document(Faction faction)
    {
        float k = RingWidth / ArtRingWidth, half = ArtSize / 2f;
        string kk = k.ToString("0.#####", System.Globalization.CultureInfo.InvariantCulture);
        string h = half.ToString(System.Globalization.CultureInfo.InvariantCulture);
        return $"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"{Size}\" height=\"{Size}\" viewBox=\"0 0 {ArtSize} {ArtSize}\">"
            + $"<g transform=\"translate({h} {h}) scale({kk}) translate(-{h} -{h})\">{Pictures[faction]}</g></svg>";
    }
}
