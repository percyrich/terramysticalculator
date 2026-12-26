using System;
using System.Collections.Generic;
using Core;
using Godot;

namespace TMCalc;

// The special landscapes' tokens for the landscape sets (LandscapeSets), beside the official pictures (LandscapeArt.cs):
//   LandscapeArt.ShowsMark(faction, set)          whether the token shows its mark in this set: 더 IKM's revisions drop
//                                                 the prerequisites, so only the marks for a cost stay (the Mermaids'
//                                                 spade, the Riverwalkers' priest, the Acolytes' cult steps)
//   LandscapeArt.LetterToken(Terrain.Lake, 110, 'L')  a fan faction's token: the disc in the terrain's colour (as the
//                                                 official tokens' disc) with a big letter on it: L for a landscape, A
//                                                 or B for the side up of a two-sided one
//   LandscapeArt.FanPictureKey(faction, idea, twoSided, side)  the picture for a fan faction's idea with this side up
//                                                 (FanPictures, LandscapeArt.FanPictures.cs), or null if it has none
//   LandscapeArt.FanToken(key, Terrain.Lake, 110, spadeMark)  a fan faction's token with its picture: as the official
//                                                 tokens (disc, bevel, outline, the picture clipped inside), and the
//                                                 spade mark for the Sunken Spire (its cost) when asked
// The letter token stays for an idea with no picture. The letter is drawn, not typed (the SVG renderer is given no
// fonts): thick strokes in ice white with a dark edge, as the marks, about 0.9 of the token's height (LetterHeight of
// its radius, the strokes' ends included).
public static partial class LandscapeArt
{
    private const float LetterHeight = 1.0f;      // the letter's middle line's height, in units of the token's radius
    private const float LetterStroke = 0.17f;     // the letter's stroke, in the same units
    private const float LetterEdge = 0.07f;       // the dark edge each side of it

    public static bool ShowsMark(Faction faction, LandscapeSet set) =>
        set == LandscapeSet.Official || faction is Faction.Mermaids or Faction.Riverwalkers or Faction.Acolytes;

    // The Treasurers' fourth idea is the second and third on the two sides of one token.
    public static string FanPictureKey(Faction faction, int idea, bool twoSided, LandscapeSide side)
    {
        string key = faction == Faction.Treasurers && idea == 4 ? (side == LandscapeSide.B ? "treasurers-3" : "treasurers-2")
            : $"{faction.ToString().ToLowerInvariant()}-{idea}" + (twoSided ? side == LandscapeSide.B ? "b" : "a" : "");
        return SvgAssets.Exists($"fan-landscapes/{key}.svg") ? key : null;
    }

    // Raised to clear the spade mark, as the Mermaids' Coral Reef (the picture sits at the same height with or without it).
    private static readonly Dictionary<string, Fit> FanFits = new()
    {
        ["atlanteans-3"] = new(0.203f, 0.68f),
    };

    public static Texture2D FanToken(string key, Terrain ground, int size, bool spadeMark) =>
        IconArt.Cached(("landscape-fan", key, ground, size, spadeMark),
            () => IconArt.Rasterise(FanSvgText(key, ground, size, spadeMark), new Vector2I(size, size), 1f));

    public static string FanSvgText(string key, Terrain ground, int size, bool spadeMark)
    {
        var svg = new Svg(size, size);
        float r = size / 2f - 0.5f; // as SvgText
        var pen = new Pen(svg, r);
        Fit fit = FanFits.TryGetValue(key, out Fit known) ? known : new Fit(0, 0.68f);
        svg.Save();
        svg.Translate(size / 2f, size / 2f);
        svg.Save();
        svg.Scale(r, r);
        pen.Disc(HexArt.TerrainColour(ground), null);
        svg.Save();
        svg.Clip(SvgPath.Circle(0, 0, 1 - pen.Lw * 1.4f)); // inside the outline
        svg.Translate(0, -fit.Lift);
        svg.Scale(2 / ArtSize, 2 / ArtSize);
        svg.Translate(-ArtSize / 2, -ArtSize / 2);
        svg.Raw($"<g fill=\"none\">{SvgAssets.ReadInner($"fan-landscapes/{key}.svg")}</g>");
        svg.Restore();
        svg.Restore();
        if (spadeMark)
            DrawMark(svg, new[] { "spade" }, r, fit.MarkY);
        svg.Restore();
        return svg.Text();
    }

    public static Texture2D LetterToken(Terrain ground, int size, char letter) =>
        IconArt.Cached(("landscape-letter", ground, size, letter),
            () => IconArt.Rasterise(LetterSvgText(ground, size, letter), new Vector2I(size, size), 1f));

    public static string LetterSvgText(Terrain ground, int size, char letter)
    {
        var svg = new Svg(size, size);
        float r = size / 2f - 0.5f; // as SvgText
        var pen = new Pen(svg, r);
        svg.Save();
        svg.Translate(size / 2f, size / 2f);
        svg.Scale(r, r);
        pen.Disc(HexArt.TerrainColour(ground), null);
        SvgPath path = Letter(letter, LetterHeight / 2);
        svg.Stroke(path, Out, LetterStroke + 2 * LetterEdge, "round", "round");
        svg.Stroke(path, MarkColour, LetterStroke, "round", "round");
        svg.Restore();
        return svg.Text();
    }

    // The letter's strokes, centred on the token's middle, h above and below it.
    private static SvgPath Letter(char letter, float h) => letter switch
    {
        'A' => new SvgPath().MoveTo(-0.76f * h, h).LineTo(0, -h).LineTo(0.76f * h, h)
            .MoveTo(-0.44f * h, 0.24f * h).LineTo(0.44f * h, 0.24f * h),
        'B' => new SvgPath().MoveTo(-0.56f * h, h).LineTo(-0.56f * h, -h).LineTo(0.12f * h, -h)
            .CubicTo(0.72f * h, -h, 0.72f * h, 0, 0.12f * h, 0).LineTo(-0.56f * h, 0)
            .MoveTo(0.2f * h, 0).CubicTo(0.84f * h, 0, 0.84f * h, h, 0.2f * h, h).LineTo(-0.56f * h, h),
        'L' => new SvgPath().MoveTo(-0.5f * h, -h).LineTo(-0.5f * h, h).LineTo(0.6f * h, h),
        _ => throw new ArgumentException($"No drawn letter {letter}."),
    };
}
