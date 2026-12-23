using Core;

namespace GameConvert;

// What a conversion gives: the history (the game line marked, at its last move), the report and trace (for bug
// reports), a one-paragraph summary, and for the app:
//   Completed: the whole log converted (to the end of the game, or a game in progress to its latest move);
//   Site, GameId, GameName, FileStem: where the game is from ("BGA"), its name there ("333098289", "BGA table
//     333098289") and the name of the files made from it ("bga-333098289");
//   InProgress: the log has no final scoring yet;
//   Stop: where and why it stopped (null when completed);
//   ScoreDifferences: final scores here that differ from the site's (the game converted to its end);
//   VersionDifferences: factions the site played by another version of their rules than Core's.
public sealed record ConversionResult(History History, string Report, string Trace, string Summary, bool Completed,
    string Site, string GameId, string GameName, string FileStem, bool InProgress, ConversionStop? Stop,
    IReadOnlyList<ScoreDifference> ScoreDifferences, IReadOnlyList<string> VersionDifferences);

// Where a conversion stopped: the site's number for that part of its log and the log line in plain words (both null
// during setup), the Core move refused there in the log's words (null if the converter stopped for another reason), and why.
public sealed record ConversionStop(string? LogMove, string? LogLine, string? RefusedMove, string Reason);

// A final score that differs from the site's: the faction, its player, Core's total and the site's.
public sealed record ScoreDifference(Faction Faction, string Player, int Core, int Site);
