using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using Core;
using Godot;

namespace TMCalc;

// IconArt, continued: what only Terra Nova needs. Most of its board, tiles and abilities are put together from the
// other games' icons (BuildingBoard.TerraNova.cs, the tile views); here is what they lacked.
public static partial class IconArt
{
    // ---------- The game's symbol ----------

    // The Terra Nova symbol: a new star rising over the edge of a new world, in the Terra Mystica symbol's gold and slate.
    private static void TerraNovaSymbol(Svg svg, float s)
    {
        Color gold = new("d9b452");
        float o = Mathf.Max(0.75f, Ow(s) / 3), r = s * 0.5f, centre = s * 0.62f, horizon = s * 0.33f;
        var star = new Vector2(0, -s * 0.08f);
        void Line(SvgPath path, float w)
        {
            svg.Stroke(path, Out, w + 2 * o, "round", "round");
            svg.Stroke(path, gold, w, "round", "round");
        }
        // rays above the world
        var rays = new SvgPath();
        for (var i = 0; i < 9; i += 2)
        {
            float t = Mathf.Pi + (i + 0.5f) / 9 * Mathf.Pi;
            rays.MoveTo(star + At(t, s * 0.3f)).LineTo(star + At(t, s * 0.4f));
        }
        Line(rays, s * 0.026f);
        // the world: the top of a big slate disc
        float a = Mathf.Asin((centre - horizon) / r);
        SvgPath world = new SvgPath().Arc(0, centre, r, Mathf.Pi + a, Tau - a).Close();
        float y = centre - r * 0.6f;
        svg.Fill(world, Paint.Radial(-r * 0.3f, y - r * 0.4f, 0, y, r, (0, new Color("6f879b")), (1, new Color("2f4053"))));
        Line(world, s * 0.032f);
        // the star: four long points, four short ones between them
        SvgPath points = SvgPath.Polygon(Enumerable.Range(0, 16).Select(i =>
            star + At(i / 16f * Tau - Mathf.Pi / 2, s * (i % 2 == 1 ? 0.075f : i % 4 == 2 ? 0.17f : 0.3f))));
        Outlined(svg, points, Paint.Linear(0, -s * 0.36f, 0, s * 0.36f, (0, new Color("f6df95")), (1, new Color("b38a2e"))), s, Out, o);
    }

    // ---------- Town value ----------

    // A building's town value: a green gem in a silver setting.
    private static void TownValue(Svg svg, float s)
    {
        float r = s * 0.47f;
        Outlined(svg, OctagonPath(r), Paint.Linear(-r, -r, r, r, (0, new Color("f3f6f7")), (1, new Color("8f9ba3"))), s);
        Outlined(svg, SvgPath.Polygon(HexCorners(Vector2.Zero, r * 0.62f)),
            Paint.Linear(-r, -r, r, r, (0, new Color("9be36a")), (1, new Color("2f8a35"))), s, new Color("1d4a22"), Ow(s) * 0.8f);
    }

    // Endgame scoring: the most valuable town: a town key with the town value on it.
    private static void ScoringBestTown(Svg svg, float s)
    {
        void Placed(float x, float y, Action draw)
        {
            svg.Save();
            svg.Translate(x, y);
            draw();
            svg.Restore();
        }
        Placed(-s * 0.13f, -s * 0.13f, () => PersonalKeyShape(svg, Vector2.Zero, s * 0.4f, Purple, Out));
        Placed(s * 0.24f, s * 0.24f, () => TownValue(svg, s * 0.5f));
    }

    // ---------- Things a round tile scores ----------

    private static readonly Color PlateSand = new("e3d3a5"); // the "when built" icons' ground plate

    private static void Plate(Svg svg, float x, float y, float unit)
    {
        svg.Save();
        svg.Translate(x, y);
        Solid(svg, PieceArt.PictureFor(PieceArt.Prop.Plate), 0, PlateSand, shadow: false, unit: unit);
        svg.Restore();
    }

    // "When a bridge is built": two plates side by side and the bridge above, an arrow down to where they meet.
    private static void BridgeBuilt(Svg svg, float s)
    {
        Plate(svg, -s * 0.23f, s * 0.34f, s * 0.44f);
        Plate(svg, s * 0.23f, s * 0.34f, s * 0.44f);
        BlackArrow(svg, s, new Vector2(-s * 0.03f, -s * 0.14f), new Vector2(0, s * 0.06f), new Vector2(0, s * 0.33f), 1.25f);
        BridgePiece(svg, new Vector2(0, -s * 0.2f), s * 0.42f, White);
    }

    // "When any building or bridge is built": all of them over the plate.
    private static void AnyPieceBuilt(Svg svg, float s)
    {
        Plate(svg, 0, s * 0.36f, s * 0.54f);
        BlackArrow(svg, s, new Vector2(0, 0), new Vector2(s * 0.04f, s * 0.14f), new Vector2(s * 0.03f, s * 0.34f), 1.25f);
        PlacedBuilding(svg, PieceKind.Dwelling, -s * 0.2f, -s * 0.29f, s * 0.24f, White);
        PlacedBuilding(svg, PieceKind.TradingPost, s * 0.18f, -s * 0.31f, s * 0.22f, White);
        PlacedBuilding(svg, PieceKind.Stronghold, -s * 0.19f, -s * 0.02f, s * 0.165f, White);
        BridgePiece(svg, new Vector2(s * 0.2f, -s * 0.03f), s * 0.24f, White);
    }

    // "When one of the board's power actions is taken": power spent, and an action octagon behind it.
    private static void PowerActionUsed(Svg svg, float s)
    {
        svg.Save();
        svg.Translate(s * 0.1f, s * 0.1f);
        Octagon(svg, s * 0.74f, used: false);
        svg.Restore();
        svg.Save();
        svg.Translate(-s * 0.2f, -s * 0.12f);
        PowerSpend(svg, s * 0.5f);
        svg.Restore();
    }

    // ---------- Things a palace counts ----------

    // A settlement: one group of buildings, a gold line round it.
    private static void Settlement(Svg svg, float s, Color pieces)
    {
        float r = s * 0.2f;
        (int Column, int Row, Color? Fill, PieceKind? Building)[] cells =
        {
            (0, 0, MapGrey, null), (1, 0, MapGrey, null), (0, 1, MapGrey, PieceKind.Dwelling), (1, 1, MapGrey, PieceKind.Dwelling),
            (0, 2, MapGrey, PieceKind.TradingPost), (1, 2, MapGrey, null),
        };
        Func<int, int, Vector2> place = HexGrid(svg, s, Vector2.Zero, r, cells, buildings: pieces);
        var group = new[] { (0, 1), (1, 1), (0, 2) };
        foreach (var (width, colour) in new[] { (r * 0.44f, Out), (r * 0.28f, new Color("ffd23f")) })
            foreach (var (column, row) in group)
                svg.Stroke(SvgPath.Polygon(HexCorners(place(column, row), r * 0.97f)), colour, width);
        // the group's hexes again, over the inner half of the line
        foreach (var cell in cells.Where(cell => cell.Building is not null))
        {
            Vector2 at = place(cell.Column, cell.Row);
            MapHex(svg, s, at, r * 0.97f, MapGrey);
            PlacedBuilding(svg, cell.Building.Value, at.X, at.Y + r * 0.04f, r * 0.62f, pieces);
        }
    }

    // A building not beside the river: one inland, the river at the right.
    private static void InlandBuilding(Svg svg, float s, Color pieces) =>
        HexGrid(svg, s, Vector2.Zero, s * 0.2f, new (int, int, Color?, PieceKind?)[]
        {
            (0, 0, MapGrey, PieceKind.Dwelling), (1, 0, MapGrey, null), (2, 0, null, null),
            (0, 1, MapGrey, null), (1, 1, MapGrey, null), (2, 1, null, null),
            (0, 2, MapGrey, PieceKind.TradingPost), (1, 2, MapGrey, null), (2, 2, null, null),
        }, buildings: pieces);

    // The edge of the map: hexes along its top and right-hand side, nothing on them. Returns the hexes' places: across from the
    // right-hand side (0) in half hexes, and down from the top row (0 to 4).
    private static Func<int, int, Vector2> EdgeHexes(Svg svg, float s, out float r)
    {
        float radius = r = s * 0.115f, step = Mathf.Sqrt(3) * radius;
        Vector2 Place(int halves, int row) => new(s * 0.36f - halves * step / 2, (row - 2) * 1.5f * radius);
        var hexes = new List<(Vector2, float)>();
        for (var k = 0; k < 4; k++)
            hexes.Add((Place(1 + 2 * k, 0), radius));
        hexes.Add((Place(1, 4), radius));
        for (var row = 1; row < 4; row++)
            hexes.Add((Place(row % 2 == 1 ? 0 : 1, row), radius));
        HexGroup(svg, hexes, ScoringLine(s));
        return Place;
    }

    private static void MapEdge(Svg svg, float s) => EdgeHexes(svg, s, out _);

    // A settlement at the edge of the map: the edge, and a group of buildings reaching it with a gold line round it.
    private static void EdgeSettlement(Svg svg, float s, Color pieces)
    {
        Func<int, int, Vector2> place = EdgeHexes(svg, s, out float r);
        (int Halves, int Row, PieceKind Kind)[] group =
        {
            (1, 2, PieceKind.TradingPost), (3, 2, PieceKind.Dwelling),
        };
        foreach (var (width, colour) in new[] { (r * 0.8f, Out), (r * 0.5f, new Color("ffd23f")) })
            foreach (var (halves, row, _) in group)
                svg.Stroke(SvgPath.Polygon(HexCorners(place(halves, row), r)), colour, width);
        foreach (var (halves, row, kind) in group)
        {
            Vector2 at = place(halves, row);
            MapHex(svg, s, at, r, MapGrey);
        }
        foreach (var (halves, row, kind) in group)
        {
            Vector2 at = place(halves, row);
            PlacedBuilding(svg, kind, at.X, at.Y, r * 0.95f, pieces);
        }
    }

    // Hexes built on that aren't beside the river count, one that is doesn't: three yellow hexes among grey ones, the river
    // at the right, a green tick on the two inland.
    private static void InlandHexes(Svg svg, float s)
    {
        Color yellow = HexArt.TerrainColour(Terrain.Desert);
        float r = s * 0.2f;
        Func<int, int, Vector2> place = HexGrid(svg, s, Vector2.Zero, r, new (int, int, Color?, PieceKind?)[]
        {
            (0, 0, yellow, null), (1, 0, MapGrey, null), (2, 0, null, null),
            (0, 1, MapGrey, null), (1, 1, yellow, null), (2, 1, null, null),
            (0, 2, yellow, null), (1, 2, MapGrey, null), (2, 2, null, null),
        });
        foreach (int row in new[] { 0, 2 })
        {
            Vector2 at = place(0, row);
            SvgPath tick = new SvgPath().MoveTo(at + new Vector2(-r * 0.55f, r * 0.02f)).LineTo(at + new Vector2(-r * 0.12f, r * 0.45f))
                .LineTo(at + new Vector2(r * 0.6f, -r * 0.5f));
            svg.Stroke(tick, Out, r * 0.62f, "round", "round");
            svg.Stroke(tick, new Color("3ddc3d"), r * 0.34f, "round", "round");
        }
    }

    // A trading post built on any terrain: as the "when built" icon, its ground plate in stripes of all five.
    private static void TradingPostAnywhere(Svg svg, float s, Color pieces)
    {
        ImmutableArray<Terrain> terrains = Rulesets.TerraNova.Wheel;
        PieceArt.Picture plate = PieceArt.PictureFor(PieceArt.Prop.Plate);
        float scale = s * 0.8f / PieceArt.Unit;
        Vector2 middle = plate.Bounds.GetCenter();
        List<Vector2> top = plate.Faces.OrderByDescending(face => face.Points.Length).First().Points.Select(p => (p - middle) * scale).ToList();
        svg.Save();
        svg.Translate(s * 0.02f, s * 0.3f);
        Solid(svg, plate, 0, new Color("8b8b8b"), shadow: false, unit: s * 0.8f);
        float left = top.Min(p => p.X), width = (top.Max(p => p.X) - left) / terrains.Length, high = top.Min(p => p.Y), low = top.Max(p => p.Y);
        svg.Save();
        svg.Clip(SvgPath.Polygon(top));
        for (var i = 0; i < terrains.Length; i++)
            svg.Fill(new SvgPath().Rect(left + i * width, high, width + 0.5f, low - high), HexArt.TerrainColour(terrains[i]));
        svg.Restore();
        svg.Stroke(SvgPath.Polygon(top), Out, Ow(s) * 0.5f);
        svg.Restore();
        CurveArrow(svg, new Vector2(-s * 0.04f, -s * 0.06f), new Vector2(s * 0.04f, s * 0.08f), new Vector2(s * 0.05f, s * 0.27f),
            ArrowBlack, ArrowEdge, s * 0.11f, s * 0.17f, s * 0.12f, Ow(s) * 0.5f);
        PlacedBuilding(svg, PieceKind.TradingPost, -s * 0.06f, -s * 0.18f, s * 0.3f, pieces);
    }

    // Any terrain but the Golems' own: a map hex in four stripes.
    private static void GolemsOtherTerrains(Svg svg, float s)
    {
        Terrain[] terrains = { Terrain.Swamp, Terrain.Desert, Terrain.Forest, Terrain.Lake };
        float r = s * 0.44f, half = r * Mathf.Sqrt(3) / 2, width = 2 * half / terrains.Length;
        SvgPath hex = SvgPath.Polygon(HexCorners(Vector2.Zero, r));
        svg.Save();
        svg.Clip(hex);
        for (var i = 0; i < terrains.Length; i++)
            svg.Fill(new SvgPath().Rect(-half + i * width, -r, width + 0.5f, 2 * r), HexArt.TerrainColour(terrains[i]));
        svg.Restore();
        svg.Stroke(hex, Out, Mathf.Max(1, r * 0.09f));
    }

    // No more towns: a personal key token's blank in the faction's colour, crossed out.
    private static void NoMoreTowns(Svg svg, float s, Color pieces)
    {
        PersonalKeyShape(svg, Vector2.Zero, s * 0.5f, pieces, Art.LineFor(pieces));
        float d = s * 0.2f;
        Band(svg, new SvgPath().MoveTo(-d, -d).LineTo(d, d).MoveTo(d, -d).LineTo(-d, d), s * 0.075f, new Color("e0332b"), s * 0.8f);
    }

    // ---------- Actions ----------

    // A free palace: a trading post, an arrow up to a palace (as the Swarmlings' dwelling to trading post).
    private static void TradingPostToPalace(Svg svg, float s, Color pieces) => ActionWith(svg, s, () =>
    {
        PlacedBuilding(svg, PieceKind.Stronghold, s * 0.12f, -s * 0.11f, s * 0.2f, pieces);
        PlacedBuilding(svg, PieceKind.TradingPost, -s * 0.13f, s * 0.2f, s * 0.2f, pieces);
        BlackArrow(svg, s, new Vector2(-s * 0.22f, s * 0.06f), new Vector2(-s * 0.24f, -s * 0.14f), new Vector2(-s * 0.06f, -s * 0.17f), 0.8f);
    });

    // The Faeries' left palace: power for a spade. The power spent (with its number), a spade beside it.
    private static void PowerForSpade(Svg svg, float s) => ActionWith(svg, s, () =>
    {
        svg.Save();
        svg.Translate(s * 0.14f, s * 0.08f);
        Spade(svg, s * 0.46f);
        svg.Restore();
        svg.Save();
        svg.Translate(-s * 0.17f, -s * 0.02f);
        Vector2 token = LabPower(svg, s * 0.4f, spend: true);
        GlyphText(svg, Config.FaeriesSpadePower.ToString(), token.X, token.Y, s * 0.17f);
        svg.Restore();
    });

    // ---------- Personal keys ----------

    // A personal key's blank tile: the key token's hexagon, its frame in the player's colour round parchment (its victory
    // points and reward are put on it as on the key tokens: KeyTileView).
    public static Texture2D PersonalKey(Color frame, Color line, float scale = 1f)
    {
        Vector2 size = NaturalSize(BlankTile.KeyToken);
        return Cached(("personal key", frame, line, scale), () =>
        {
            var svg = new Svg(size.X, size.Y);
            PersonalKeyShape(svg, size / 2, Mathf.Min(size.X / Mathf.Sqrt(3), size.Y / 2) - 2, frame, line);
            return Rasterise(svg.Text(), new Vector2I(Mathf.RoundToInt(size.X * scale), Mathf.RoundToInt(size.Y * scale)), scale);
        });
    }

    private static void PersonalKeyShape(Svg svg, Vector2 at, float r, Color frame, Color line)
    {
        float width = Mathf.Max(1f, r * 0.02f);
        SvgPath outer = SvgPath.Polygon(HexCorners(at, r)), inner = SvgPath.Polygon(HexCorners(at, r * 0.82f));
        svg.Fill(outer, Paint.Linear(at.X - r, at.Y - r, at.X + r, at.Y + r, (0, Shade(frame, 0.25f)), (1, Shade(frame, -0.25f))));
        svg.Stroke(outer, line, width * 1.5f);
        svg.Fill(inner, new Color("efe2b6"));
        svg.Stroke(inner, line, width);
    }

    // ---------- Neutral houses ----------

    // The mark on a map hex where a neutral house can go: a pale tab at its bottom corner with a house in the terrain's
    // colour. The texture is the whole hex's size (corner radius `radius`), to lie on the hex.
    public static Texture2D NeutralMark(Color terrain, float radius)
    {
        var size = new Vector2(radius * Mathf.Sqrt(3), radius * 2);
        return Cached(("neutral mark", terrain, radius), () =>
        {
            var svg = new Svg(size.X, size.Y);
            svg.Translate(size.X / 2, size.Y / 2);
            Vector2 Edge(float x) => new(x * radius, (1 - Mathf.Abs(x) * 0.577f) * radius); // on the hex's lower sides
            float top = radius * 0.44f;
            Vector2 from = Edge(-0.52f), to = Edge(0.52f);
            SvgPath tab = new SvgPath().MoveTo(from)
                .CubicTo(-0.3f * radius, 0.62f * radius, -0.3f * radius, top, -0.12f * radius, top).LineTo(0.12f * radius, top)
                .CubicTo(0.3f * radius, top, 0.3f * radius, 0.62f * radius, to.X, to.Y).LineTo(0, radius).Close();
            svg.Save();
            svg.Clip(SvgPath.Polygon(HexCorners(Vector2.Zero, radius * 0.955f)));
            svg.Fill(tab, new Color("f6f0e0", 0.92f));
            svg.Stroke(tab, new Color(0.08f, 0.08f, 0.08f, 0.55f), Mathf.Max(1, radius * 0.03f));
            svg.Restore();
            float h = radius * 0.115f, y = radius * 0.68f;
            svg.Fill(SvgPath.Polygon(new Vector2[] { new(-h, y + h), new(-h, y - h * 0.35f), new(0, y - h * 1.35f), new(h, y - h * 0.35f), new(h, y + h) }),
                terrain.Luminance > 0.4f ? Shade(terrain, -0.35f) : terrain);
            return Rasterise(svg.Text(), new Vector2I(Mathf.RoundToInt(size.X), Mathf.RoundToInt(size.Y)), 1f);
        });
    }

    // ---------- Round tiles ----------

    // Terra Nova's round tile: the scoring half of the round tile alone (there is no reward at the end of a round).
    private static void SquareRoundTile(Svg svg, float w, float h)
    {
        SvgPath outer = new SvgPath().RoundRect(1, 1, w - 2, h - 2, h * 0.09f);
        Stone(svg, outer, w, h, StoneTop, StoneBottom);
        svg.Stroke(outer, StoneEdge, 2);
        float margin = h * 0.08f;
        Sunken(svg, margin, margin, w - 2 * margin, h - 2 * margin, RoundTilePanelRadius, ToneDark);
    }
}
