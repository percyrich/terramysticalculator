import {
  CONFIG,
  createGameOptions,
  CUSTOM_SHAPES,
  customLayout,
  factionKind,
  factionName,
  hexName,
  layoutHexCount,
  mapById,
  mapFromRows,
  mapRows,
  MAPS,
  PREMADE_MAPS,
  type Faction,
  type FinalScoringTile,
  type MapDefinition,
  type MapId,
  type MapLayout,
  type Move,
  type Terrain,
} from '@core/index';
import type { SnellmanConverterHost } from './snellman-converter';
import {
  isJsonObject,
  jsonStr,
  type Command,
  type JsonObject,
  type LogRow,
  type SnellmanGame,
} from './snellman-game';
import { favor, passTile, roundTile, toFinalScoring, toTerrain } from './snellman-tables';

export function onSite(game: SnellmanGame, faction: Faction): JsonObject | null {
  const factions = game.state.factions;
  if (!isJsonObject(factions)) return null;
  const target = faction.toLowerCase();
  for (const [key, value] of Object.entries(factions)) {
    if (key.toLowerCase() === target) {
      return isJsonObject(value) ? value : null;
    }
  }
  return null;
}

export function playerName(game: SnellmanGame, faction: Faction): string {
  const site = onSite(game, faction);
  const username = jsonStr(site?.username) ?? jsonStr(site?.player);
  const players = game.state.players;
  if (Array.isArray(players)) {
    for (const entry of players) {
      if (isJsonObject(entry) && jsonStr(entry.username) === username) {
        return jsonStr(entry.displayname) ?? username ?? '?';
      }
    }
  }
  return username ?? '?';
}

function layoutsFitBoard(layout: MapLayout, board: readonly (readonly Terrain[])[]): boolean {
  if (layout.rowLengths.length !== board.length) return false;
  for (let i = 0; i < board.length; i++) {
    if (layout.rowLengths[i] !== board[i]!.length) return false;
  }
  return true;
}

function terrainsEqual(a: readonly Terrain[], b: readonly Terrain[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

// The setup, in Core's order: the game, map, round tiles, pass tiles, factions (in turn order),
// special terrains, starting VP, Start. All from the rows before "Round 1 income".
export function setupSnellman(host: SnellmanConverterHost): void {
  const { game } = host;

  const setupRows: LogRow[] = [];
  for (const row of game.rows) {
    if (row.comment !== null && /^Round 1 income/.test(row.comment)) break;
    setupRows.push(row);
  }

  const comments = (pattern: RegExp): RegExpMatchArray[] => {
    const matches: RegExpMatchArray[] = [];
    for (const row of setupRows) {
      if (row.comment === null) continue;
      const match = row.comment.match(pattern);
      if (match !== null) matches.push(match);
    }
    return matches;
  };

  const chosen: Command[] = [];
  for (const row of setupRows) {
    for (const command of row.commands) {
      if (command.is('setup')) {
        chosen.push(command);
        host.used.add(command);
        host.factions.push(command.row.faction!);
      }
    }
  }
  if (host.factions.length === 0) {
    host.stop(null, 'The log has no factions.');
    return;
  }

  // The map: the board compared hex by hex with each of Core's premade maps; none: a custom map.
  game.readBoard();
  let map: MapDefinition | null = null;
  let mapId: MapId | null = null;
  let customRows: string | null = null;
  if (game.board === null) {
    mapId = 'Original';
    map = MAPS.base;
  } else {
    const board = game.board;
    const terrain = board.flat();
    for (const id of PREMADE_MAPS) {
      if (map !== null) break;
      const premade = mapById(id);
      if (layoutsFitBoard(premade.layout, board) && terrainsEqual(premade.hexTerrain, terrain)) {
        mapId = id;
        map = premade;
      }
    }
    for (const shape of CUSTOM_SHAPES) {
      if (map !== null) break;
      const layout = customLayout(shape);
      if (layoutsFitBoard(layout, board)) {
        customRows = mapRows(layout, terrain);
        mapId = 'Custom';
        map = mapFromRows(customRows);
      }
    }
  }

  const tileName = comments(/^Added final scoring tile: (.+)$/)[0]?.[1] ?? null;
  const tile: FinalScoringTile | null = tileName === null ? null : toFinalScoring(tileName);
  const roundTiles = comments(/^Round (\d+) scoring: SCORE(\d+)/)
    .sort((a, b) => Number.parseInt(a[1]!, 10) - Number.parseInt(b[1]!, 10))
    .map((match) => roundTile(Number.parseInt(match[2]!, 10)));

  // The pass tiles in play: all but those removed; the tenth (VP per shipping level) only with its option.
  const removed = new Set(
    comments(/^Removing tile BON(\d+)/).map((match) => Number.parseInt(match[1]!, 10)),
  );
  const maxPassTile = game.has('shipping-bonus') ? 10 : 9;
  const passTiles: number[] = [];
  for (let n = 1; n <= maxPassTile; n++) {
    if (!removed.has(n)) passTiles.push(passTile(n));
  }

  const mini =
    game.has('mini-expansion-1') || game.has('temple-scoring-tile') || game.has('shipping-bonus');
  const fireAndIce = tile !== null || host.factions.some((f) => factionKind(f) !== 'Base');
  const variableOrder = game.has('variable-turn-order');

  const headerLines: string[] = [
    `Map: ${mapId ?? "NONE (no Core map matches this board, and it isn't one of the custom maps' shapes)"}`,
  ];
  if (customRows !== null) {
    headerLines.push(`Custom map rows: ${customRows}`);
  }
  headerLines.push(
    `Options: variable turn order ${variableOrder ? 'on' : 'off'}, mini-expansions ${mini ? 'on' : 'off'}, ` +
      `Fire & Ice ${fireAndIce ? 'on' : 'off'}; final scoring tile ${tile ?? 'off'}`,
  );
  for (let i = 0; i < host.factions.length; i++) {
    const faction = host.factions[i]!;
    headerLines.push(`  ${i + 1}. ${host.playerName(faction)}: ${factionName(faction)}`);
  }
  headerLines.push(`Round tiles (Core ids, round 1 first): ${roundTiles.join(', ')}`);
  headerLines.push(`Pass tiles (Core ids, bank order): ${passTiles.join(', ')}`);
  headerLines.push('Mode: Strict (a move leaving anyone in debt is refused).');
  host.setHeader(`${headerLines.join('\n')}\n`);

  if (host.factions.length > CONFIG.maxPlayers) {
    host.stop(
      null,
      `The game has ${host.factions.length} players; no more than ${CONFIG.maxPlayers} can play here.`,
    );
    return;
  }
  if (map === null || mapId === null) {
    host.stop(null, "The game's map is none of the maps here, nor one of the custom maps' shapes.");
    return;
  }

  const options = createGameOptions({
    variableTurnOrder: variableOrder,
    miniExpansion: mini,
    fireAndIce,
    finalScoring: tile,
    startingMode: 'Strict',
    landscapes: false,
  });
  if (
    !host.doMove({ $type: 'ChooseGame', game: 'TerraMystica', options }, null) ||
    !host.doMove(
      customRows !== null
        ? { $type: 'ChooseCustomMap', rows: customRows }
        : { $type: 'ChooseMap', map: mapId },
      null,
    )
  ) {
    return;
  }

  // Snellman's hex names: as Core's, except that a map beginning with an empty row is named from B.
  const hexCount = layoutHexCount(host.state.layout);
  for (let hex = 0; hex < hexCount; hex++) {
    const name = hexName(host.state, hex);
    const key =
      host.state.hexTerrain[hex] === 'River'
        ? name
        : `${String.fromCharCode(name.charCodeAt(0) - 65 + 97 + game.firstRow)}${name.slice(1)}`;
    host.hexes.set(key, hex);
  }

  const tileMoves: Move[] = [
    ...roundTiles.map((t): Move => ({ $type: 'ChooseRoundTile', tile: t })),
    { $type: 'ConfirmRoundTiles' },
    ...passTiles.map((t): Move => ({ $type: 'AddPassTile', tile: t })),
    { $type: 'ConfirmPassTiles' },
  ];
  for (const move of tileMoves) {
    if (!host.doMove(move, null)) return;
  }

  // What a faction chose in the setup, marked used.
  const choice = (faction: Faction, pattern: string): RegExpMatchArray | null => {
    for (const row of setupRows) {
      if (row.faction !== faction) continue;
      for (const command of row.commands) {
        if (!host.used.has(command) && command.is(pattern)) {
          host.used.add(command);
          return command.as(pattern);
        }
      }
    }
    return null;
  };

  const starts = new Map<Faction, Terrain | null>();
  for (const faction of host.factions) {
    const match = choice(faction, 'pick-color (.+)');
    starts.set(faction, match !== null ? toTerrain(match[1]!) : null);
  }

  for (const faction of host.factions) {
    if (!host.doMove({ $type: 'AddPlayer', faction }, null)) return;
    const kind = factionKind(faction);
    const start = starts.get(faction) ?? null;
    if (
      (kind === 'Ice' || kind === 'Variable') &&
      start !== null &&
      !host.doMove({ $type: 'ChooseStartingTerrain', player: faction, terrain: start }, null)
    ) {
      return;
    }
    if (faction === 'IceMaidens') {
      const favorMatch = choice(faction, '\\+fav(\\d+)');
      if (
        favorMatch !== null &&
        !host.doMove(
          {
            $type: 'TakeFavor',
            player: faction,
            favor: favor(Number.parseInt(favorMatch[1]!, 10)),
          },
          null,
        )
      ) {
        return;
      }
    }
  }

  if (!host.doMove({ $type: 'ConfirmFactions' }, null)) return;

  for (const faction of host.factions) {
    if (factionKind(faction) !== 'Volcano') continue;
    const start = starts.get(faction) ?? null;
    if (
      start !== null &&
      !host.doMove({ $type: 'ChooseStartingTerrain', player: faction, terrain: start }, null)
    ) {
      return;
    }
  }

  for (const command of chosen) {
    const vp = command.row.count('VP');
    if (
      vp !== null &&
      vp !== CONFIG.startingVictoryPoints &&
      !host.doMove(
        {
          $type: 'AdjustStartingVictoryPoints',
          player: command.row.faction!,
          delta: vp - CONFIG.startingVictoryPoints,
        },
        null,
      )
    ) {
      return;
    }
  }

  host.doMove({ $type: 'StartGame' }, null);
}
