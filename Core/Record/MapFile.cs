using System.Text.Json;
using System.Text.Json.Serialization;

namespace Core;

// A custom map on its own (the custom map editor's Save, Save as and Load): a .tmmap file, readable JSON, the map only.
//   { "Format": "tmmap", "Version": 1, "Rows": [ "PMFLDWPSWFLWS", "DRRPSRRDSRRD", ... ] }
// (and "NeutralHouses", the numbers of the hexes marked for them, on a Terra Nova map that has any)
// One string a row, top row first, one letter a hex (as Maps.Parse: W D P S L F M for the wheel's terrains, R river).
// Loading accepts only what the editor can make: one of the custom layouts (Maps.CustomLayout) and river and the
// seven terrains of the wheel. It need not be finished (at least 3 of each terrain is ChooseCustomMap's rule).
public sealed record MapLoadResult(MapDefinition? Map, CustomShape Shape, string? Error, ValueList<int>? NeutralHouses = null)
{
    public bool TwelveTop => Shape == CustomShape.TwelveTop;
}

public static class MapFile
{
    public const string Format = "tmmap";
    public const int Version = 1;
    public const string Extension = "tmmap";

    private sealed record MapData(string Format, int Version, string[] Rows,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int[]? NeutralHouses = null);

    private static readonly JsonSerializerOptions Options = new() { WriteIndented = true };

    // neutralHouses: the hexes marked for them (Terra Nova's two-player variants); null for none.
    public static string ToJson(MapLayout layout, IReadOnlyList<Terrain> terrain, IReadOnlyCollection<int>? neutralHouses = null) =>
        JsonSerializer.Serialize(new MapData(Format, Version, Maps.Rows(layout, terrain).Split('/'),
            neutralHouses is { Count: > 0 } ? neutralHouses.OrderBy(hex => hex).ToArray() : null), Options);

    public static MapLoadResult FromJson(string json)
    {
        MapData? data;
        try
        {
            data = JsonSerializer.Deserialize<MapData>(json, Options);
        }
        catch (Exception e) when (e is JsonException or NotSupportedException or ArgumentException)
        {
            return new MapLoadResult(null, default, $"Not a readable map: {e.Message}");
        }
        if (data is null || data.Format != Format || data.Rows is null)
            return new MapLoadResult(null, default, "Not a Terra Mystica Calculator map.");
        if (data.Version > Version)
            return new MapLoadResult(null, default, $"Saved by a newer version (format {data.Version}; this one reads up to {Version}).");
        if (Maps.FromRows(string.Join("/", data.Rows)) is not MapDefinition map)
            return new MapLoadResult(null, default, "The map has an empty row or an unknown letter.");
        if ((Maps.CustomShapeOf(map.Layout) ?? Maps.CustomShapeOf(map.Layout, GameKind.TerraNova)) is not CustomShape shape)
            return new MapLoadResult(null, default, Maps.CustomShapeRule + " " + Maps.TerraNovaCustomShapeRule);
        if (map.HexTerrain.Any(terrain => terrain != Terrain.River && !Terrains.IsBasic(terrain)))
            return new MapLoadResult(null, default, "A custom map has river and the seven terrains of the wheel only.");
        return new MapLoadResult(map, shape, null, data.NeutralHouses is { } marks ? new(marks.Where(map.Layout.Contains)) : null);
    }
}
