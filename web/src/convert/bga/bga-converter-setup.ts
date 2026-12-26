import {
  CONFIG,
  createGameOptions,
  customLayoutFromTwelveTop,
  factionKind,
  factionName,
  isFanFaction,
  KEY_TILES,
  layoutHexCount,
  layoutIndexOf,
  mapById,
  mapRows,
  PASS_TILES,
  PREMADE_MAPS,
  ROUND_TILES,
  type Faction,
  type FinalScoringTile,
  type MapId,
  type Move,
  type Terrain,
} from '@core/index';
import type { BgaConverterHost } from './bga-converter';
import { bgaInt, bgaStr, isJsonObject, type BgaNote, type JsonObject } from './bga-game';
import {
  bgaFavor,
  bgaKeyTile,
  bgaPassTile,
  bgaRoundTile,
  bgaToFaction,
  bgaToFinalScoring,
  bgaToTerrain,
} from './bga-tables';
import { materialDifferences, materialOf } from './material-check';

// BgaConverter, continued: the setup, in Core's order: the game, map, round tiles, pass tiles,
// factions (in turn order), special terrains, starting VP (the auction's bids), Start.

interface AuctionBid {
  readonly note: BgaNote;
  readonly faction: Faction;
  readonly points: number;
}

interface FactionChoice {
  readonly id: string;
  readonly faction: Faction;
  readonly order: number;
  readonly start: string | null;
}

export function readBridgeSpots(ctx: BgaConverterHost, spots: JsonObject | null): void {
  if (spots === null) return;
  for (const [id, node] of Object.entries(spots)) {
    const bbs = bgaInt(id);
    if (bbs === null || !isJsonObject(node)) continue;
    const up = bgaStr(node.bts_id_up);
    const down = bgaStr(node.bts_id_down);
    if (up !== null && down !== null) {
      ctx.bridgeSpots.set(bbs, { up, down });
    }
  }
}

// A sealed-bid auction: every player bids on every faction at once (one packet), and BGA works out
// the starting VP from all the bids together: there is no sequence of bids to follow.
function sealedBids(bids: readonly AuctionBid[]): boolean {
  if (bids.length <= 1) return false;
  const firstPacket = bids[0]!.note.packet;
  return bids.every((bid) => bid.note.packet === firstPacket);
}

// The starting VP. With an auction bid in turn: every faction first at the auction's opening value
// (its highest bid), in turn order, then each bid that changes a faction's value, in the order made
// (one Core move a bid, however far it drops). Without one (or with sealed bids, sealedBids): each
// faction's starting VP as BGA set it. Either way each faction must end on BGA's starting VP
// ("is playing ... with N Starting VPs"); any difference is reported and set right.
// False if Core refused.
function setStartingVictoryPoints(
  ctx: BgaConverterHost,
  factions: readonly { readonly id: string; readonly faction: Faction }[],
  bids: readonly AuctionBid[],
  startingVp: ReadonlyMap<string, number>,
): boolean {
  const points = new Map<Faction, number>(
    factions.map((f) => [f.faction, CONFIG.startingVictoryPoints]),
  );

  const set = (faction: Faction, value: number, note: BgaNote | null): boolean => {
    const current = points.get(faction)!;
    if (value === current) return true;
    if (
      !ctx.doMove(
        { $type: 'AdjustStartingVictoryPoints', player: faction, delta: value - current },
        note,
      )
    ) {
      return false;
    }
    points.set(faction, value);
    return true;
  };

  const isSealed = sealedBids(bids);
  if (bids.length > 0 && !isSealed) {
    let opening = bids[0]!.points;
    for (const bid of bids) {
      if (bid.points > opening) opening = bid.points;
    }
    for (const { faction } of factions) {
      if (!set(faction, opening, null)) return false;
    }
    for (const bid of bids) {
      if (!points.has(bid.faction)) {
        ctx.problem(
          bid.note,
          `a bid on the ${factionName(bid.faction)}, who are not in the game: left out`,
        );
        continue;
      }
      if (!set(bid.faction, bid.points, bid.note)) return false;
    }
  }
  for (const { id, faction } of factions) {
    const vp = startingVp.get(id);
    const current = points.get(faction)!;
    if (vp !== undefined && vp !== current) {
      if (bids.length > 0 && !isSealed) {
        ctx.problem(
          null,
          `auction: the ${factionName(faction)} end the bids on ${current} VP, BGA starts them on ${vp}: set to BGA's`,
        );
      }
      if (!set(faction, vp, null)) return false;
    }
  }
  return true;
}

export function setupBga(ctx: BgaConverterHost): void {
  const notes = ctx.game.notes;
  const gameData = ctx.game.gameData;

  const option = (prefix: string): string => {
    const found = notes.find((m) => m.type === 'justAMessage' && m.log.startsWith(prefix));
    return found !== undefined ? (found.str('board_name') ?? found.str('option_on') ?? '') : '';
  };
  const on = (prefix: string): boolean => option(prefix).startsWith('On'); // e.g. "On - no Fire & Ice" (fan factions)

  const board = option('Game board');
  let mini = on('Mini-expansions');
  let landscapes = on('Landscapes expansion');
  let fireAndIceFactions = on('Fire and Ice - Factions');
  let fan = on('Fan Factions');

  if (isJsonObject(gameData.players)) {
    for (const [id, node] of Object.entries(gameData.players)) {
      const name = isJsonObject(node) ? bgaStr(node.name) : null;
      if (name !== null) {
        ctx.idByName.set(name, id);
        ctx.nameById.set(id, name);
      }
    }
  }

  // The factions, by turn order. (BGA records each player's faction as its board is set: factionBoardSwapped.)
  const latestByPlayer = new Map<string, FactionChoice>();
  for (const n of notes) {
    if (n.type !== 'factionBoardSwapped') continue;
    const id = n.str('player_id');
    const newFaction = n.str('new_faction');
    if (id === null || newFaction === null) continue;
    latestByPlayer.set(id, {
      id,
      faction: bgaToFaction(newFaction),
      order: n.int('turn_order') ?? 0,
      start: n.str('faction_starting_terrain'),
    });
  }
  const choices = [...latestByPlayer.values()].sort((a, b) => a.order - b.order);
  if (choices.length === 0) {
    ctx.stop(null, 'The log has no faction choices (factionBoardSwapped).');
    return;
  }
  for (const c of choices) {
    ctx.factionById.set(c.id, c.faction);
  }

  // The faction auction: every bid in the order made ("bids on the Halflings with 38 Starting VPs"):
  // the faction and the starting VP it sets. None without an auction.
  const bids: AuctionBid[] = [];
  for (const n of notes) {
    if (n.type !== 'justAMessage' || !n.log.includes('bids on')) continue;
    const factionType = n.str('faction_type');
    if (factionType === null) continue;
    bids.push({
      note: n,
      faction: bgaToFaction(factionType),
      points: n.amount('starting_vp'),
    });
  }

  // Starting VP as BGA ends the setup (the auction's results); 20 without an auction.
  const startingVp = new Map<string, number>();
  for (const n of notes) {
    if (n.type === 'updateScoreSmallDelay' && n.hasArg('starting_vp')) {
      const id = n.str('player_id');
      if (id !== null) startingVp.set(id, n.amount('starting_vp'));
    }
  }
  // Older tables (no auction): BGA sets each faction's starting VP with its board
  // (factionBoardSwapped, then updateScore in the same packet: 45327837 has 27, 20, 20, 22).
  if (startingVp.size === 0) {
    for (const swapped of notes) {
      if (swapped.type !== 'factionBoardSwapped') continue;
      const pid = swapped.str('player_id');
      if (pid === null) continue;
      for (let i = swapped.index + 1; i < notes.length; i++) {
        const m = notes[i]!;
        if (m.packet !== swapped.packet) break;
        if (m.type === 'updateScore' && m.str('player_id') === pid) {
          if (m.hasArg('newScore')) startingVp.set(pid, m.amount('newScore'));
          break;
        }
      }
    }
  }

  // The map: the BGA board compared hex by hex with each of Core's premade maps; none: a custom
  // map. Custom boards are also in a newCustomBoard note (move 2), the only copy when the game
  // data leaves them out (585709876).
  const customBoard = notes.find((m) => m.type === 'newCustomBoard');
  const fromData = isJsonObject(gameData.board_terrain_spaces)
    ? gameData.board_terrain_spaces
    : null;
  const spaces =
    fromData !== null && Object.keys(fromData).length > 0
      ? fromData
      : customBoard !== undefined && isJsonObject(customBoard.args.board)
        ? customBoard.args.board
        : null;
  if (spaces === null || Object.keys(spaces).length === 0) {
    ctx.stop(null, 'Neither the game data nor the log has the board.');
    return;
  }

  const bgaHexes = Object.entries(spaces).map(([key, value]) => ({
    id: key,
    row: key.charCodeAt(0) - 65, // 'A'
    column: Number.parseInt(key.slice(1), 10) - 1,
    terrain: bgaToTerrain(isJsonObject(value) ? (bgaStr(value.bts_terrain) ?? '') : ''),
  }));

  let map: MapId | null = null;
  let customRows: string | null = null;
  for (const id of PREMADE_MAPS) {
    const definition = mapById(id);
    if (
      layoutHexCount(definition.layout) === bgaHexes.length &&
      bgaHexes.every((h) => {
        const i = layoutIndexOf(definition.layout, h.row, h.column);
        return i >= 0 && definition.hexTerrain[i] === h.terrain;
      })
    ) {
      map = id;
      break;
    }
  }
  if (map === null) {
    // Nine rows of 13 and 12 hexes in turn, as Core's custom maps (customLayoutFromTwelveTop).
    const rowCounts = new Map<number, number>();
    for (const h of bgaHexes) {
      rowCounts.set(h.row, (rowCounts.get(h.row) ?? 0) + 1);
    }
    const rowLengths = [...rowCounts.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, count]) => count);
    const firstRowLen = rowLengths[0];
    const layout =
      firstRowLen === 12 || firstRowLen === 13
        ? customLayoutFromTwelveTop(firstRowLen === 12)
        : null;
    if (
      layout !== null &&
      layout.rowLengths.length === rowLengths.length &&
      layout.rowLengths.every((len, idx) => len === rowLengths[idx]) &&
      bgaHexes.every((h) => layoutIndexOf(layout, h.row, h.column) >= 0)
    ) {
      const terrain: Terrain[] = new Array<Terrain>(layoutHexCount(layout));
      for (const h of bgaHexes) {
        terrain[layoutIndexOf(layout, h.row, h.column)] = h.terrain;
      }
      customRows = mapRows(layout, terrain);
      map = 'Custom';
    }
  }

  let tile: FinalScoringTile | null = null;
  let tileText = 'off';
  const finalActive = bgaStr(gameData.fire_ice_final_scoring_active);
  if (
    (finalActive === 'true' || finalActive === '1') &&
    isJsonObject(gameData.fire_ice_end_scoring_tile)
  ) {
    const scoring = gameData.fire_ice_end_scoring_tile;
    const title = isJsonObject(scoring.info) ? bgaStr(scoring.info.title) : null;
    const idx = bgaStr(scoring.index);
    tile = bgaToFinalScoring(idx, title);
    tileText = `"${title ?? ''}" (index ${idx ?? ''}) → ${tile ?? 'not recognised'}`;
  }

  const bridgeData = isJsonObject(gameData.board_bridge_spaces)
    ? gameData.board_bridge_spaces
    : null;
  readBridgeSpots(
    ctx,
    bridgeData !== null && Object.keys(bridgeData).length > 0
      ? bridgeData
      : customBoard !== undefined && isJsonObject(customBoard.args.bridges)
        ? customBoard.args.bridges
        : null,
  );

  if (isJsonObject(gameData.bonus_cards)) {
    for (const [id, node] of Object.entries(gameData.bonus_cards)) {
      const bonusType = isJsonObject(node) ? (bgaInt(node.bonus_type) ?? -1) : -1;
      ctx.passTiles.set(Number.parseInt(id, 10), bgaPassTile(bonusType));
    }
  }
  // The Archivists' extra bonus card: not in the game data (taken at move 1), added by its own
  // note. Added to the bank as they are chosen.
  const extraCards: number[] = [];
  for (const added of notes) {
    if (added.type !== 'addNewBonusCard') continue;
    const card = added.args.new_bonus_card;
    if (isJsonObject(card)) {
      const cardId = bgaInt(card.bonus_id);
      if (cardId !== null) {
        ctx.passTiles.set(cardId, bgaPassTile(bgaInt(card.bonus_type) ?? -1));
        extraCards.push(cardId);
      }
    }
  }
  if (isJsonObject(gameData.town_tiles)) {
    for (const [id, node] of Object.entries(gameData.town_tiles)) {
      const townType = isJsonObject(node) ? (bgaInt(node.town_type) ?? -1) : -1;
      ctx.keyTiles.set(Number.parseInt(id, 10), bgaKeyTile(townType));
    }
  }
  const roundTiles = isJsonObject(gameData.scoring_tiles)
    ? Object.entries(gameData.scoring_tiles)
        .map(([roundKey, val]) => ({
          round: Number.parseInt(roundKey, 10),
          type: isJsonObject(val) ? (bgaInt(val.scoring_type) ?? -1) : -1,
        }))
        .sort((a, b) => a.round - b.round)
        .map((t) => bgaRoundTile(t.type))
    : [];

  // The pass tiles in BGA's card order (the bank's order), the Archivists' apart.
  const passTiles = [...ctx.passTiles.entries()]
    .filter(([cardId]) => !extraCards.includes(cardId))
    .sort((a, b) => a[0] - b[0])
    .map(([, coreTile]) => coreTile);
  const archivistsTile: number | null =
    extraCards.length > 0 ? (ctx.passTiles.get(extraCards[0]!) ?? null) : null;

  // Older logs have no option lines: the game data and what is in play tell.
  if (option('Mini-expansions') === '') {
    mini =
      roundTiles.some((t) => ROUND_TILES[t]!.miniExpansion) ||
      passTiles.some((t) => PASS_TILES[t]!.miniExpansion) ||
      [...ctx.keyTiles.values()].some((t) => KEY_TILES[t]!.miniExpansion);
  }
  if (option('Landscapes expansion') === '') {
    const landscapeActive = bgaStr(gameData.landscape_active);
    landscapes =
      landscapeActive === 'true' ||
      landscapeActive === '1' ||
      notes.some((m) => m.type === 'landscapePlaced');
  }
  if (option('Fire and Ice - Factions') === '') {
    fireAndIceFactions = choices.some(
      (c) => !isFanFaction(c.faction) && factionKind(c.faction) !== 'Base',
    );
  }
  if (option('Fan Factions') === '') {
    fan = choices.some((c) => isFanFaction(c.faction));
  }

  const headerLines: string[] = [
    `Board: ${board} → Core map ${map ?? "NONE (no Core map matches this board, and it isn't one of the custom maps' shapes)"}`,
  ];
  if (customRows !== null) {
    headerLines.push(`Custom map rows: ${customRows}`);
  }
  headerLines.push(
    `Options: mini-expansions ${mini ? 'on' : 'off'}, landscapes ${landscapes ? 'on' : 'off'}, ` +
      `Fire & Ice factions ${fireAndIceFactions ? 'on' : 'off'}, fan factions ${fan ? 'on' : 'off'}; final scoring tile ${tileText}`,
  );
  for (const c of choices) {
    headerLines.push(
      `  ${c.order}. ${ctx.nameById.get(c.id) ?? c.id}: ${factionName(c.faction)}, starting VP ${startingVp.get(c.id) ?? CONFIG.startingVictoryPoints}`,
    );
  }
  headerLines.push(`Round tiles (Core ids, round 1 first): ${roundTiles.join(', ')}`);
  headerLines.push(
    `Pass tiles (Core ids, bank order): ${passTiles.join(', ')}` +
      (archivistsTile !== null ? `; the Archivists add ${archivistsTile}` : ''),
  );
  if (bids.length > 0) {
    const maxPoints = Math.max(...bids.map((b) => b.points));
    headerLines.push(
      sealedBids(bids)
        ? `Faction auction: sealed bids (${bids.length}, all at once): starting VP as BGA sets them`
        : `Faction auction: ${bids.length} bids, opening at ${maxPoints} VP`,
    );
  }
  headerLines.push('Mode: Strict (a move leaving anyone in debt is refused).');

  // BGA's material for each faction (the version this table was played with) against Core's.
  for (const c of choices) {
    const material = materialOf(gameData, c.faction);
    if (material !== null) {
      for (const diff of materialDifferences(material, c.faction)) {
        ctx.versionDiffs.push(`${factionName(c.faction)}: ${diff}`);
      }
    }
  }
  if (ctx.versionDiffs.length > 0) {
    headerLines.push(
      "BGA's faction material differs from Core's (another version of the faction, or a rule read differently):",
    );
    for (const d of ctx.versionDiffs) {
      headerLines.push(`  ${d}`);
    }
  }
  ctx.header = `${headerLines.join('\n')}\n`;
  for (const d of ctx.versionDiffs) {
    ctx.problem(null, `faction material: ${d}`);
  }

  if (map === null) {
    ctx.stop(
      null,
      `The BGA board "${board}" matches none of Core's maps and isn't a custom map's shape (nine rows of 13 and 12 hexes).`,
    );
    return;
  }
  if (landscapes && fan) {
    ctx.stop(null, "Core can't play the fan factions and the special landscapes together.");
    return;
  }

  const options = createGameOptions({
    variableTurnOrder: true,
    miniExpansion: mini,
    fireAndIce: fireAndIceFactions || tile !== null,
    finalScoring: tile,
    startingMode: 'Strict',
    landscapes,
    fanFactions: fan,
  });
  const mapMove: Move =
    customRows !== null
      ? { $type: 'ChooseCustomMap', rows: customRows }
      : { $type: 'ChooseMap', map };
  if (!ctx.doMove({ $type: 'ChooseGame', game: 'TerraMystica', options }, null)) return;
  if (!ctx.doMove(mapMove, null)) return;
  for (const roundTile of roundTiles) {
    if (!ctx.doMove({ $type: 'ChooseRoundTile', tile: roundTile }, null)) return;
  }
  if (!ctx.doMove({ $type: 'ConfirmRoundTiles' }, null)) return;
  for (const passTile of passTiles) {
    if (!ctx.doMove({ $type: 'AddPassTile', tile: passTile }, null)) return;
  }
  if (!ctx.doMove({ $type: 'ConfirmPassTiles' }, null)) return;

  // The factions in turn order: each ice or variable faction's starting terrain at once, the Ice
  // Maidens' favor, the Archivists' extra pass tile.
  for (const c of choices) {
    if (!ctx.doMove({ $type: 'AddPlayer', faction: c.faction }, null)) return;
    // The Changelings: BGA has all three terrains at the start ("forest,wasteland,swamp": A, B, C); A now.
    const kind = factionKind(c.faction);
    if ((kind === 'Ice' || kind === 'Variable') && c.start !== null) {
      const firstTerrain = c.start.split(',')[0] ?? '';
      if (
        !ctx.doMove(
          {
            $type: 'ChooseStartingTerrain',
            player: c.faction,
            terrain: bgaToTerrain(firstTerrain),
          },
          null,
        )
      ) {
        return;
      }
    }
    // The Ice Maidens take their favor now (BGA logs it just after the factions); the Dynion
    // Geifr's Fire favor Core gives them itself.
    if (c.faction === 'IceMaidens' || c.faction === 'DynionGeifr') {
      const favor = notes.find((m) => m.type === 'favorTileChosen' && m.str('player_id') === c.id);
      if (favor !== undefined) {
        ctx.usedNotes.add(favor.index);
        if (
          c.faction === 'IceMaidens' &&
          !ctx.doMove(
            {
              $type: 'TakeFavor',
              player: c.faction,
              favor: bgaFavor(favor.int('favor_type') ?? -1),
            },
            favor,
          )
        ) {
          return;
        }
      }
    }
    if (c.faction === 'Archivists' && archivistsTile !== null) {
      if (!ctx.doMove({ $type: 'AddPassTile', tile: archivistsTile }, null)) return;
    }
  }
  if (!ctx.doMove({ $type: 'ConfirmFactions' }, null)) return;

  // The special terrains: the volcano faction's starting terrain, then the Changelings' B and C.
  for (const c of choices) {
    if (factionKind(c.faction) === 'Volcano' && c.start !== null) {
      if (
        !ctx.doMove(
          {
            $type: 'ChooseStartingTerrain',
            player: c.faction,
            terrain: bgaToTerrain(c.start),
          },
          null,
        )
      ) {
        return;
      }
    }
  }
  for (const c of choices) {
    if (c.faction === 'Changelings' && c.start !== null) {
      const abc = c.start.split(',');
      if (abc.length === 3) {
        if (
          !ctx.doMove(
            {
              $type: 'ChooseChangelingTerrains',
              player: c.faction,
              b: bgaToTerrain(abc[1]!),
              c: bgaToTerrain(abc[2]!),
            },
            null,
          )
        ) {
          return;
        }
      }
    }
  }
  if (
    !setStartingVictoryPoints(
      ctx,
      choices.map((c) => ({ id: c.id, faction: c.faction })),
      bids,
      startingVp,
    )
  ) {
    return;
  }
  ctx.doMove({ $type: 'StartGame' }, null);
}
