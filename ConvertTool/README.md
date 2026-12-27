# ConvertTool: a Board Game Arena or Snellman game → a .tmcalc save

The command-line converter. It reads a Terra Mystica game exported from Board Game Arena (BGA) or terra.snellman.net
(Snellman) and replays it through Core's rules, one log entry at a time, writing a save the app can load: the played
moves marked as the game line, in Strict mode, at the log's last move.

The converter itself is the library [`../GameConvert`](../GameConvert), shared with the app (bookmark map: **BGA
Bookmarklet**, **Snellman Bookmarklet** and **Load JSON**). This project is only the console program around it
(`Program.cs`), plus the bookmarklets' sources. Which site a file is from is read from the file.

## Running it

From `godot\`:

| Command | Converts |
|---|---|
| `run-convert.bat` | The sample game, `GameConvert\samples\EP1-333098289.json` |
| `run-convert.bat <game>.json` | One game exported with either bookmarklet |
| `run-convert.bat log.json gamedatas.json` | One BGA game given as two separate files |
| `run-convert-all.bat <folder>` | Every `.json` file in a folder (`run-convert-all.bat GameConvert\samples` runs the Terra Mystica test set, `run-convert-all.bat GameConvert\samples\terra-nova` the Terra Nova one) |

The scripts write to `ConvertTool\out\`, and copy the console output to `godot\convert-results.txt`.

By hand:

```
dotnet run --project ConvertTool -- <game.json | log.json | folder> [<gamedatas.json> | ""] [<output folder>]
```

Without an output folder, the files go beside the input.

## Output

`<game>` is `bga-<table>` or `snellman-<game>`.

| File | What it is |
|---|---|
| `<game>.tmcalc` | The save. Load it in the app (Ctrl+O). |
| `<game>-report.txt` | The setup read from the site, every problem and every difference from the site's counts, faction versions that differ from Core's, and the final scores side by side. |
| `<game>-trace.txt` | Every Core move made, with its log line, marked with BGA's move number or Snellman's log row. |
| `summary.txt` | Folder runs only: one line a game (`OK` or `STOP`, with its summary), then how many converted to the end. |

Each save is loaded back straight after it is written. A save that doesn't load cleanly is reported.

Exit codes:

| Code | Meaning |
|---|---|
| 0 | The whole game converted (folder: every game) |
| 2 | The files couldn't be read |
| 3 | Stopped part-way (folder: at least one game). The report says where and why; the save holds everything up to there. |
| 4 | The converter crashed |

## Inputs

**One file from a bookmarklet** (the usual way). BGA: `{ "format": "bga-tm", "table": …, "logs": [ … ], "gamedatas": { … } }`.
Snellman: `{ "format": "snellman-tm", "game": …, "state": { "ledger": [ … ], … } }`. See the main
[README](../README.md#importing-games) for installing and using them.

The bookmarklets' sources are [`bga-bookmarklet.js`](bga-bookmarklet.js) and
[`snellman-bookmarklet.js`](snellman-bookmarklet.js). The one-line versions to paste as a bookmark's URL are the
`.min.txt` files beside them; the app embeds the same files.

**Or two files** from the logged-in replay page of one BGA table:

1. **The move log:** the `logs` array of `logs.html?table=<id>&translated=true`, or the whole response.
2. **The game data:** `gameui.gamedatas` at the start of the replay (round tiles, bonus cards, the board, BGA's type
   tables).

Both finished games and games in progress work. A game in progress converts to its latest move, and the summary says
whose turn it is.

## The library

| In `../GameConvert` | |
|---|---|
| `GameConversion.cs` | The way in: a file's text → its conversion; sees which site it is from |
| `GameConverter.cs` | What both sites share: making Core's moves, moving a conversion before an action, the report and trace |
| `ConversionResult.cs` | What a conversion gives |
| `Bookmarklets.cs` | The bookmarklets' text, for the app |
| `Bga/`, `Snellman/` | Each site's log, its tables and its converter |

## How it converts: BGA

1. **Setup** from the game data and the first packets, played in Core's setup order:
   - the options;
   - the map, compared hex by hex with Core's maps; a board matching none of them becomes a custom map;
   - the round tiles and pass tiles (the Archivists' extra card added to the bank when they join);
   - the factions, in turn order;
   - auction bids, as starting VP: every faction set to the auction's opening value, then each bid in the order made;
     a sealed-bid auction (all bids in one packet) sets each faction's starting VP once;
   - the faction-specific setup: the Ice Maidens' favour, starting terrains, the Changelings' three terrains, the
     Atlanteans' starting town, the Djinni's starting steps, the Archivists' extra bonus card.
2. **Then each notification in order** becomes the equivalent Core move or moves:
   - builds, transforms, upgrades, priests, favours, towns, bridges;
   - power actions (Chash Dallah's paid in coins too);
   - passing and bonus cards;
   - the bonus cards' and favours' actions;
   - every faction's stronghold action and book action, the fan factions' included;
   - conversions and burns;
   - the special landscapes and what they offer.

   Turns end (`EndTurn`) when BGA moves on to someone else; spades left unused are given up.
3. **Conversions:** BGA gives totals, which are split into Core's single conversions. A conversion BGA logs in the
   middle of an action is made before the action instead: the action is undone, the conversion made, and the action
   replayed.
4. **Power offered to neighbours** is answered with what BGA recorded for that player and hex, a few packets further
   on: BGA asks everyone at once, Core one at a time.
5. **What Core does by itself** (income, cult rewards, VP, town bonuses, final scoring) is not copied but checked.
   After every BGA packet, each player's coins, workers, priests in hand, power bowls, free spades, VP and cult steps
   are compared with BGA's counts. A difference is reported when it appears, and again whenever it changes.
6. **Faction versions:** BGA's material for each faction in the game is compared with Core's, value by value
   (`MaterialCheck.cs`). Differences are listed in the report, not applied.
7. **A move Core refuses** stops the conversion there.

BGA's numbering of round tiles, bonus cards, favours, town tiles, power actions and priest spaces is translated in
[`../GameConvert/Bga/BgaTables.cs`](../GameConvert/Bga/BgaTables.cs).

## How it converts: Snellman

A row of Snellman's log is what one faction did in one go (`burn 2. action ACT5. build E4`), with its resources after it.

1. **Setup** from the rows before "Round 1 income" and the game's options: the map (`metadata.base_map`, compared hex by
   hex; none given is the original map), round tiles, pass tiles (all but those removed), the final scoring tile, the
   factions in turn order, starting terrains, the Ice Maidens' favour.
2. **Each command** becomes the equivalent Core move or moves. `dig` has no move of its own: it pays for the transform or
   dwelling after it. `action BON2`, `action FAV6`, `action ACTW` and the like are read together with the command that
   says what they are used for.
3. **Answers come later in the log:** power taken or declined (`leech 2 from witches`), the Cultists' step, the
   Shapeshifters' token, the Riverwalkers' unlocks. Core asks at once, so they are looked up ahead
   (`SnellmanConverter.Answers.cs`), each used once. An offer the log never answers is declined and reported.
4. **Round-end spades** are spent in Core's order, whatever order the log has.
5. **A town's key:** Snellman doesn't say where it lies. It goes on the hex just built on if it can, else on the first hex
   of the town; the Mermaids' river town's on the river hex of `connect`.
6. **After each row** the faction's coins, workers, priests, power bowls, VP and cult steps are compared with the row's.
   Not while Core is ahead of the log for that faction (an answer of a later row already given), nor in the income rows
   before each faction's last one.
7. **Hex names** are Snellman's, the same as Core's, except that maps beginning with a short row start at B there.

Snellman's tile numbers are translated in
[`../GameConvert/Snellman/SnellmanTables.cs`](../GameConvert/Snellman/SnellmanTables.cs).

## Where it stands

### BGA

The test set is the 253 BGA games in [`../GameConvert/samples`](../GameConvert/samples), covering every faction and
expansion. At the last full run:

- **247** converted to the end;
- **244** of those finished with every final score equal to BGA's.

The rest are known and understood:

| Cause | Effect |
|---|---|
| Older versions of the Goblins, Enlightened and Chash Dallah, which BGA has since changed | Reported by the faction-version check; Core plays the current version, so these games stop or differ |
| Older tables that count the Mermaids' Coral Reef as an ordinary structure in towns | Stop where BGA put the key on a river hex other than the Reef; a key on land is moved onto the Reef, with a warning |
| One BGA scoring quirk (Fakirs, table 250486323) | Final score differs by 2 VP |

Not yet seen in any BGA log, so how BGA records them is unknown: the Yetis' Frozen Peak, and the Witches' Raven's
Blunder taken as three cult steps. A notification type the converter doesn't know is reported as "not converted yet" the first time it appears.

### Snellman

15 games, in the same folder. **14** convert to the end, every one with every final score equal to Snellman's. 7pInsanity1
stops at the setup: it has 7 players, and Core plays up to 5.

Not yet seen in a Snellman log, so not known to work: factions dropped mid-game, the Lakes and Archipelago maps, the Auren.

## Citations in the code

Comments in Core, GameConvert and the tests cite BGA games where a rule follows what BGA does, as a table number and
BGA's move number in it: "as on BGA (649833286 #342)". Nearly all of those tables are in
[`../GameConvert/samples`](../GameConvert/samples) (the file named after it); the move number is the `move_id` of its log
packets. Any table can also be opened on BGA at `boardgamearena.com/table?table=<number>`.

Snellman games are cited by name and log row: "Snellman: MtLHiScoreEng1 row 395". They are in the same folder, and at
`terra.snellman.net/game/<name>`.
