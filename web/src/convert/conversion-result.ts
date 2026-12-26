import type { Faction, History } from '@core/index';

// Where a conversion stopped: the site's number for that part of its log and the log line in
// plain words (both null during setup), the Core move refused there in the log's words (null if
// the converter stopped for another reason), and why.
export interface ConversionStop {
  readonly logMove: string | null;
  readonly logLine: string | null;
  readonly refusedMove: string | null;
  readonly reason: string;
}

// A final score that differs from the site's: the faction, its player, Core's total and the site's.
export interface ScoreDifference {
  readonly faction: Faction;
  readonly player: string;
  readonly core: number;
  readonly site: number;
}

// What a conversion gives: the history (the game line marked, at its last move), the report and
// trace (for bug reports), a one-paragraph summary, and for the app:
//   completed: the whole log converted (to the end of the game, or a game in progress to its latest move);
//   site, gameId, gameName, fileStem: where the game is from ("BGA"), its name there ("333098289",
//     "BGA table 333098289") and the name of the files made from it ("bga-333098289");
//   inProgress: the log has no final scoring yet;
//   stop: where and why it stopped (null when completed);
//   scoreDifferences: final scores here that differ from the site's (the game converted to its end);
//   versionDifferences: factions the site played by another version of their rules than Core's.
export interface ConversionResult {
  readonly history: History;
  readonly report: string;
  readonly trace: string;
  readonly summary: string;
  readonly completed: boolean;
  readonly site: string;
  readonly gameId: string;
  readonly gameName: string;
  readonly fileStem: string;
  readonly inProgress: boolean;
  readonly stop: ConversionStop | null;
  readonly scoreDifferences: readonly ScoreDifference[];
  readonly versionDifferences: readonly string[];
}
