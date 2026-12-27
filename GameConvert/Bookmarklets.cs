using System.Reflection;

namespace GameConvert;

// The TMC Export bookmarklets (ConvertTool/*-bookmarklet.min.txt, built into this library): the one line a user pastes as
// a bookmark's URL. Each downloads a game as a .json, which GameConversion converts:
//   Bga: on a Board Game Arena game in progress or a replay: bga-<table>.json;
//   Snellman: on any page of a game at terra.snellman.net: snellman-<game>.json.
public static class Bookmarklets
{
    public static string Bga { get; } = Read("bga-bookmarklet.min.txt");
    public static string Snellman { get; } = Read("snellman-bookmarklet.min.txt");

    private static string Read(string name)
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(name)
            ?? throw new InvalidOperationException($"{name} is missing from GameConvert.");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd().Trim();
    }
}
