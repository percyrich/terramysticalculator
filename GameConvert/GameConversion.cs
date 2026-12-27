using System.Text.Json;
using System.Text.Json.Nodes;

namespace GameConvert;

// The way in, for the app and the console tool: the text of a file a TMC Export bookmarklet saved → its conversion.
// Which site it is from is read from the file ("format"). Error (and no Result) when the text isn't JSON or isn't a
// Terra Mystica export; otherwise the Result, complete or stopped part-way (ConversionResult.Stop).
// bgaGameData: the game data of a BGA move log saved without it (the console tool only).
public static class GameConversion
{
    public static (ConversionResult? Result, string? Error) Convert(string json, string? bgaGameData = null)
    {
        GameConverter converter;
        try
        {
            if (JsonNode.Parse(json) is JsonObject root && SnellmanGame.IsExport(root))
                converter = new SnellmanConverter(SnellmanGame.Parse(root));
            else
            {
                var game = BgaGame.Parse(json, bgaGameData);
                if (game.Notes.Count == 0)
                    return (null, "The file holds no moves.");
                converter = new BgaConverter(game);
            }
        }
        catch (Exception e) when (e is JsonException or InvalidDataException or InvalidOperationException or FormatException)
        {
            return (null, e.Message);
        }
        return (converter.Run(), null);
    }
}
