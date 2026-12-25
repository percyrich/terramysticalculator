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

    // The whole SVG for a faction, loaded from the shared assets/portraits/<faction>.svg embedded resource.
    public static string Document(Faction faction) =>
        SvgAssets.ReadText($"portraits/{faction.ToString().ToLowerInvariant()}.svg");
}
