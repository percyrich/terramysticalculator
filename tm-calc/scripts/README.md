# The screen: everything Godot draws and every click

These scripts draw a position from Core and turn clicks into moves. No rule of the game is decided here: a click
builds a move, `Rules.Apply` (Core) says what happens, and the screen redraws from the new position.

All files are in the namespace `TMCalc`. Folders only organise them.

| Folder | What it holds |
|---|---|
| `Main/` | The one script on the main scene, written across many files: start-up, the draw loop, every click |
| `Board/` | The map and what sits on the shared board: hexes, glows, the colour wheel, cult tracks, priest zones |
| `PlayerPanel/` | One player's panel: building board, power bowls, the player button, the score badge |
| `Tiles/` | Favour, key, pass and round tiles, power actions, and the action token on them |
| `TopPanel/` | The bar across the top: message line, log, keys, the rules slider, tooltips, message and choice boxes, the bookmark map, the notes window, end-of-game scores |
| `Parts/` | Building blocks used everywhere: icon-and-number bundles, highlights, the gathering light, layout helpers, and sprites that show drawn pictures in the editor (`IconSprite`, `PortraitSprite`) |
| `Art/` | Pictures drawn in code: icons, pieces, hexes, faction boards, special landscapes, and the faction portraits (`PortraitArt`: SVG drawings kept as text in `PortraitArt.Pictures.cs`) |

## Main/

`Main` is one class written across these files. `Main.cs` is the place to start.

| File | Holds |
|---|---|
| `Main.cs` | Fields, start-up (`_Ready`), sending a move (`Submit`), the draw loop (`Render`), the top-line instruction |
| `MainSettings.cs` | Every setting shown in the Inspector, in the order and groups shown there |
| `MainInput.cs` | Mouse presses, hovering, dragging pieces and workers, inspecting another player's panel |
| `MainPieces.cs` | Where panels and pieces go, and sliding them there |
| `MainHexes.cs` | Clicking a hex: the colour wheel, transform costs, the build offer after spades |
| `MainTiles.cs` | Favour, round and pass tiles: setup screens, drawing, clicking |
| `MainBonusActions.cs`, `MainUpgrades.cs`, `MainPower.cs`, `MainTownsAndPower.cs`, `MainCults.cs` | One part of play each |
| `MainSetupScreens.cs` | Which setup screen shows, fading between them, the map and tiles flying into place, the boards fading in |
| `MainGameSelect.cs`, `MainFactions.cs`, `MainMaps.cs`, `MainCustomMap.cs` | The setup screens (the faction grid and the Archivists' pass tile overlay in `MainFactions.cs`), and the custom map editor |
| `MainTopPanel.cs`, `MainStepButton.cs`, `MainHistory.cs`, `MainSaveLoad.cs` | The top bar, the game button, undo and bookmarks, saving |
| `MainNotes.cs` | The notes window: every line of play, with bookmarks and jumps |
| `MainConvert.cs` | Loading a game from Board Game Arena or Snellman, and the bookmarklets' message boxes |
| `MainEndgame.cs` | The end-of-game scores and statistics |
| `MainModes.cs`, `MainNeutral.cs`, `MainCalculatorGain.cs` | Play modes and setting up a position; Calculator's neutral opponent and +1 bar |
| `MainTerraNova.cs` | What only Terra Nova has: its setup screens, personal keys, neutral houses and their marks, free houses and upgrades, power conversions between rounds. Its drawing is in `Art/IconArt.TerraNova.cs`, its boards in `PlayerPanel/BuildingBoard.TerraNova.cs` and `PlayerPanel/PlayerPanelTerraNova.cs` |
| `MainSafeEditor.cs` | Setting up a game in progress: filling the Treasurers' Safe |
| `MainPoints.cs`, `MainScorePreview.cs`, `MainBackground.cs` | Victory point lights, the score preview, the background |
| `MainFireAndIce.cs`, `MainLandscapes.cs` | The two expansions |
| `MainLandscapeChoice.cs` | A fan faction's choice of landscape, two-sided landscapes, and which token to draw |
| `MainLandscapeTooltips.cs` | The tooltips: a faction's portrait (its passive ability), a landscape on a full player board |
| `MainLandscapesIkm.cs`, `MainLandscapesNafghar.cs` | The clicks that 더 IKM's and Nafghar's landscapes need |
| `MainFanFactions.cs` | Fan factions: books and stronghold octagons |
| `MainFanFactionsOnMap.cs` | Fan factions that act on the map: lava, the Wyrm's tokens, Selkies, Snow Shamans, pyro, Atlanteans |
| `MainFanFactionsEmberGeologistsChangelings.cs` | The lava flow, the Geologists' wheel and rocks, the Changelings |

## Settings shown in the Inspector

Names follow one rule per kind of value: a duration ends in `Seconds`, a colour in `Colour`, a transparency in
`Opacity`, a multiplier in `Scale`, a nudge from an anchor in `Offset`, a draw order in `ZIndex`. Every setting is in
a group, and each class declares its settings together at the top.

Godot saves Inspector values in the scene files by name. Renaming a setting in code without renaming it in the
scenes resets it to its default, silently.

## Moving or renaming a script

Move its `.uid` file with it, and update its `res://scripts/...` path in any scene that uses it.
