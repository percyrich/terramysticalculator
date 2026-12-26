import {
  bonusActionIdsEqual,
  findPlayer,
  isInGame,
  POWER_ACTIONS,
  ROUND_TILES,
  TRACKS,
  type Faction,
  type GameState,
  type Move,
  type Phase,
  type Piece,
  type PointsArea,
} from '@core/index';
import {
  animAnchorBook,
  animAnchorBridge,
  animAnchorBowl3,
  animAnchorCultTrack,
  animAnchorFavor,
  animAnchorFinalTile,
  animAnchorHex,
  animAnchorHolding,
  animAnchorKeyOn,
  animAnchorMarker,
  animAnchorOctagon,
  animAnchorPanel,
  animAnchorPassTile,
  animAnchorPiece,
  animAnchorPortrait,
  animAnchorPowerAction,
  animAnchorPriestSlot,
  animAnchorRoundTile,
  animAnchorShipping,
  animAnchorSpades,
  animAnchorWheelTerrain,
} from '@ui/anim-anchors';
import type { HistoryTransition } from '@ui/contracts';
import type { AnchorRef, GainSpec, ShotStyle } from './gathering-light-types';

const SETUP_NO_BOARDS_PHASES: ReadonlySet<Phase> = new Set<Phase>([
  'ChoosingGame',
  'ChoosingMap',
  'ChoosingRoundTiles',
  'ChoosingPassTiles',
  'ChoosingFactions',
  'ChoosingSpecialTerrain',
]);

export function boardsShown(state: GameState): boolean {
  return state.players.length > 0 && !SETUP_NO_BOARDS_PHASES.has(state.phase);
}

function pointsAreaKey(area: PointsArea): string {
  switch (area.kind) {
    case 'Octagon':
      return `Octagon:${area.bonus.source}:${area.bonus.action}`;
    case 'PowerAction':
      return `PowerAction:${area.action}`;
    case 'OnHex':
      return `OnHex:${area.hex}`;
    case 'KeyOn':
      return `KeyOn:${area.hex}`;
    case 'Landscape':
      return `Landscape:${area.hex}`;
    case 'OnBridge':
      return `OnBridge:${area.bridge.hexA}-${area.bridge.hexB}`;
    case 'Favor':
      return `Favor:${area.id}`;
    case 'PassTile':
      return `PassTile:${area.id}`;
    case 'Marker':
      return `Marker:${area.track}`;
    case 'CultTrack':
      return `CultTrack:${area.track}`;
    case 'Network':
      return `Network:${area.hexes.join(',')}`;
    default:
      return area.kind;
  }
}

function resolvePointsAreaAnchor(
  area: PointsArea,
  faction: Faction,
  state: GameState,
): AnchorRef | null {
  const panelFallback = animAnchorPanel(faction);
  switch (area.kind) {
    case 'OnHex':
    case 'Landscape':
      return { anchor: animAnchorHex(area.hex) };
    case 'KeyOn':
      return { anchor: animAnchorKeyOn(area.hex), fallback: animAnchorHex(area.hex) };
    case 'OnBridge':
      return {
        anchor: animAnchorBridge(area.bridge.hexA, area.bridge.hexB),
        fallback: animAnchorHex(area.bridge.hexA),
      };
    case 'RoundTile':
      return state.round >= 1 ? { anchor: animAnchorRoundTile(state.round) } : null;
    case 'Favor':
      return { anchor: animAnchorFavor(faction, area.id), fallback: panelFallback };
    case 'PassTile':
      return { anchor: animAnchorPassTile(area.id), fallback: panelFallback };
    case 'Portrait':
      return { anchor: animAnchorPortrait(faction), fallback: panelFallback };
    case 'Shipping':
      return { anchor: animAnchorShipping(faction), fallback: panelFallback };
    case 'Spades':
      return { anchor: animAnchorSpades(faction), fallback: panelFallback };
    case 'BowlThree':
      return { anchor: animAnchorBowl3(faction), fallback: panelFallback };
    case 'PowerAction':
      return { anchor: animAnchorPowerAction(area.action) };
    case 'Octagon':
      return {
        anchor: animAnchorOctagon(faction, area.bonus.source, area.bonus.action),
        fallback: panelFallback,
      };
    case 'BookAction':
      return { anchor: animAnchorBook(faction), fallback: panelFallback };
    case 'Marker':
      return {
        anchor: animAnchorMarker(faction, area.track),
        fallback: animAnchorCultTrack(area.track),
      };
    case 'CultTrack':
      return { anchor: animAnchorCultTrack(area.track) };
    case 'Coins':
      return { anchor: animAnchorHolding(faction, 'coin'), fallback: panelFallback };
    case 'FinalTile':
      return { anchor: animAnchorFinalTile() };
    case 'Network':
      return area.hexes.length > 0 ? { anchor: animAnchorHex(area.hexes[0]!) } : null;
  }
}

function extractCues(
  transition: HistoryTransition,
  flying: ReadonlySet<string>,
): readonly GainSpec[] {
  const { before, after, move, events } = transition;
  if (move && (move.$type === 'ToggleBonusAction' || move.$type === 'TogglePowerAction')) {
    return [];
  }

  const gains: GainSpec[] = [];

  const pushCue = (faction: Faction, area: PointsArea) => {
    if (flying.has(`${faction}|${pointsAreaKey(area)}`)) return;
    const ref = resolvePointsAreaAnchor(area, faction, after);
    if (!ref) return;
    gains.push({
      faction,
      kind: null,
      amount: 1,
      source: ref,
      trigger: ref,
      target: ref,
      style: 'cue',
      isCue: true,
    });
  };

  for (const player of after.players) {
    if (!isInGame(before, player.faction)) continue;
    const beforePlayer = findPlayer(before, player.faction);
    if (!beforePlayer) continue;
    for (const used of player.bonusActionsUsed) {
      const existed = beforePlayer.bonusActionsUsed.some((prev) => bonusActionIdsEqual(prev, used));
      if (!existed) {
        pushCue(player.faction, { kind: 'Octagon', bonus: used });
      }
    }
  }

  if (move && move.$type === 'TakePowerAction') {
    const faction = move.player;
    const area: PointsArea = { kind: 'PowerAction', action: move.action };
    const areaRef = resolvePointsAreaAnchor(area, faction, after);
    const def = POWER_ACTIONS[move.action];
    if (areaRef && def) {
      const panelFallback = animAnchorPanel(faction);
      const routed = flying.has(`${faction}|${pointsAreaKey(area)}`);
      if (def.income.coins > 0) {
        gains.push({
          faction,
          kind: 'coin',
          amount: def.income.coins,
          source: areaRef,
          trigger: areaRef,
          target: { anchor: animAnchorHolding(faction, 'coin'), fallback: panelFallback },
          style: 'coin',
        });
      }
      if (def.income.workers > 0) {
        gains.push({
          faction,
          kind: 'worker',
          amount: def.income.workers,
          source: areaRef,
          trigger: areaRef,
          target: { anchor: animAnchorHolding(faction, 'worker'), fallback: panelFallback },
          style: 'worker',
        });
      }
      const gainedPriests: Piece[] = [];
      for (const ev of events) {
        if (ev.kind === 'PriestGained' && ev.priest.owner === faction) {
          gainedPriests.push(ev.priest);
        }
      }
      for (let i = 0; i < def.income.priests; i++) {
        const priest = gainedPriests[i];
        const target: AnchorRef = priest
          ? {
              anchor: animAnchorPiece(priest.owner, priest.kind, priest.number),
              fallback: animAnchorHolding(faction, 'priest'),
            }
          : { anchor: animAnchorHolding(faction, 'priest'), fallback: panelFallback };
        gains.push({
          faction,
          kind: null,
          amount: 1,
          source: areaRef,
          trigger: areaRef,
          target,
          style: 'priest',
        });
      }
      if (!routed && def.income.coins <= 0 && def.income.workers <= 0 && def.income.priests <= 0) {
        gains.push({
          faction,
          kind: null,
          amount: 1,
          source: areaRef,
          trigger: areaRef,
          target: areaRef,
          style: 'cue',
          isCue: true,
        });
      }
    }
    return gains;
  }

  if (move && move.$type === 'SpendTreasure') {
    const had = findPlayer(before, move.player);
    const has = findPlayer(after, move.player);
    const bookRef: AnchorRef = {
      anchor: animAnchorBook(move.player),
      fallback: animAnchorPanel(move.player),
    };
    if (had && has) {
      if (move.kind === 'TradingPost' && has.coins > had.coins) {
        gains.push({
          faction: move.player,
          kind: 'coin',
          amount: has.coins - had.coins,
          source: bookRef,
          trigger: bookRef,
          target: {
            anchor: animAnchorHolding(move.player, 'coin'),
            fallback: animAnchorPanel(move.player),
          },
          style: 'coin',
        });
      } else if (move.kind === 'Temple' && has.workers > had.workers) {
        gains.push({
          faction: move.player,
          kind: 'worker',
          amount: has.workers - had.workers,
          source: bookRef,
          trigger: bookRef,
          target: {
            anchor: animAnchorHolding(move.player, 'worker'),
            fallback: animAnchorPanel(move.player),
          },
          style: 'worker',
        });
      }
    }
    return gains;
  }

  const bookCueMove: Move | null =
    move &&
    (move.$type === 'BuildBridge' ||
      move.$type === 'SwapTracks' ||
      move.$type === 'AdvanceIncomeTrack')
      ? move
      : null;
  if (bookCueMove) {
    pushCue(bookCueMove.player, { kind: 'BookAction' });
  }

  return gains;
}

export function extractGains(transition: HistoryTransition): readonly GainSpec[] {
  const { before, after, events } = transition;
  if (!boardsShown(before)) return [];

  const flying = new Set<string>();
  for (const ev of events) {
    if (ev.kind === 'SpadesGained' && ev.held && ev.source) {
      flying.add(`${ev.faction}|${pointsAreaKey(ev.source)}`);
    } else if (ev.kind === 'BridgesGained' && ev.source) {
      flying.add(`${ev.faction}|${pointsAreaKey(ev.source)}`);
    }
  }

  const gains: GainSpec[] = [...extractCues(transition, flying)];

  for (const ev of events) {
    switch (ev.kind) {
      case 'VictoryPointsGained': {
        if (ev.amount === 0 || !ev.source || !ev.trigger) break;
        const source = resolvePointsAreaAnchor(ev.source, ev.faction, after);
        const trigger = resolvePointsAreaAnchor(ev.trigger, ev.faction, after);
        if (!source || !trigger) break;
        gains.push({
          faction: ev.faction,
          kind: 'vp',
          amount: ev.amount,
          source,
          trigger,
          target: {
            anchor: animAnchorHolding(ev.faction, 'vp'),
            fallback: animAnchorPanel(ev.faction),
          },
          style: ev.amount > 0 ? 'gold' : 'loss',
        });
        break;
      }

      case 'RoundEndRewardReceived': {
        if (before.round < 1 || before.round > before.chosenRoundTiles.length) break;
        const tileId = before.chosenRoundTiles[before.round - 1];
        if (tileId === undefined) break;
        const tile = ROUND_TILES[tileId];
        if (!tile) break;
        const roundTileRef: AnchorRef = { anchor: animAnchorRoundTile(before.round) };
        const panelFallback = animAnchorPanel(ev.faction);
        let coins = ev.income.coins;
        const workers = ev.income.workers;

        if (tile.coinsPerPriestOnTracks > 0 && coins > 0) {
          const priestSlots: Array<{ track: (typeof TRACKS)[number]; slot: number }> = [];
          for (let t = 0; t < before.priestZones.length; t++) {
            const zone = before.priestZones[t];
            const track = TRACKS[t];
            if (!zone || !track) continue;
            for (let s = 0; s < zone.length; s++) {
              const slotPiece = zone[s];
              if (slotPiece && slotPiece.owner === ev.faction) {
                priestSlots.push({ track, slot: s });
              }
            }
          }
          if (priestSlots.length * tile.coinsPerPriestOnTracks === coins) {
            for (const { track, slot } of priestSlots) {
              gains.push({
                faction: ev.faction,
                kind: 'coin',
                amount: tile.coinsPerPriestOnTracks,
                source: roundTileRef,
                trigger: {
                  anchor: animAnchorPriestSlot(track, slot),
                  fallback: animAnchorCultTrack(track),
                },
                target: { anchor: animAnchorHolding(ev.faction, 'coin'), fallback: panelFallback },
                style: 'coin',
              });
            }
          } else {
            gains.push({
              faction: ev.faction,
              kind: 'coin',
              amount: coins,
              source: roundTileRef,
              trigger: roundTileRef,
              target: { anchor: animAnchorHolding(ev.faction, 'coin'), fallback: panelFallback },
              style: 'coin',
            });
          }
          coins = 0;
        }

        const markerRef: AnchorRef = tile.track
          ? {
              anchor: animAnchorMarker(ev.faction, tile.track),
              fallback: animAnchorCultTrack(tile.track),
            }
          : roundTileRef;
        if (coins > 0) {
          gains.push({
            faction: ev.faction,
            kind: 'coin',
            amount: coins,
            source: roundTileRef,
            trigger: markerRef,
            target: { anchor: animAnchorHolding(ev.faction, 'coin'), fallback: panelFallback },
            style: 'coin',
          });
        }
        if (workers > 0) {
          gains.push({
            faction: ev.faction,
            kind: 'worker',
            amount: workers,
            source: roundTileRef,
            trigger: markerRef,
            target: { anchor: animAnchorHolding(ev.faction, 'worker'), fallback: panelFallback },
            style: 'worker',
          });
        }
        break;
      }

      case 'TreasureGained': {
        const town = events.find((e) => e.kind === 'TownFormed' && e.faction === ev.faction);
        const upgraded = events.find(
          (e) => e.kind === 'BuildingUpgraded' && e.building.owner === ev.faction,
        );
        const from: AnchorRef | null =
          town && town.kind === 'TownFormed'
            ? { anchor: animAnchorKeyOn(town.hex), fallback: animAnchorHex(town.hex) }
            : upgraded && upgraded.kind === 'BuildingUpgraded'
              ? { anchor: animAnchorHex(upgraded.hex) }
              : null;
        if (from) {
          gains.push({
            faction: ev.faction,
            kind: 'treasure',
            amount: 1,
            source: from,
            trigger: from,
            target: {
              anchor: animAnchorHolding(ev.faction, 'treasure'),
              fallback: animAnchorPanel(ev.faction),
            },
            style: 'treasure',
          });
        }
        break;
      }

      case 'SafeOpened': {
        const safeRef: AnchorRef = {
          anchor: animAnchorBook(ev.faction),
          fallback: animAnchorPanel(ev.faction),
        };
        const panelFallback = animAnchorPanel(ev.faction);
        if (ev.coins > 0) {
          gains.push({
            faction: ev.faction,
            kind: 'coin',
            amount: ev.coins,
            source: safeRef,
            trigger: safeRef,
            target: { anchor: animAnchorHolding(ev.faction, 'coin'), fallback: panelFallback },
            style: 'coin',
          });
        }
        if (ev.workers > 0) {
          gains.push({
            faction: ev.faction,
            kind: 'worker',
            amount: ev.workers,
            source: safeRef,
            trigger: safeRef,
            target: { anchor: animAnchorHolding(ev.faction, 'worker'), fallback: panelFallback },
            style: 'worker',
          });
        }
        break;
      }

      case 'SpadesGained': {
        if (!ev.held || !ev.source || ev.count <= 0) break;
        const source = resolvePointsAreaAnchor(ev.source, ev.faction, before);
        const trigger = resolvePointsAreaAnchor(ev.trigger ?? ev.source, ev.faction, before);
        if (!source || !trigger) break;
        gains.push({
          faction: ev.faction,
          kind: 'spade',
          amount: ev.count,
          source,
          trigger,
          target: {
            anchor: animAnchorHolding(ev.faction, 'spade'),
            fallback: animAnchorSpades(ev.faction),
          },
          style: 'spade',
        });
        break;
      }

      case 'BridgesGained': {
        if (!ev.source || ev.count <= 0) break;
        const source = resolvePointsAreaAnchor(ev.source, ev.faction, before);
        if (!source) break;
        gains.push({
          faction: ev.faction,
          kind: null,
          amount: ev.count,
          source,
          trigger: source,
          target: {
            anchor: animAnchorHolding(ev.faction, 'bridge'),
            fallback: animAnchorPanel(ev.faction),
          },
          style: 'bridge',
        });
        break;
      }

      case 'FinalPointsScored': {
        if (ev.amount === 0) break;
        const target: AnchorRef = {
          anchor: animAnchorHolding(ev.faction, 'vp'),
          fallback: animAnchorPanel(ev.faction),
        };
        const style: ShotStyle = ev.amount > 0 ? 'gold' : 'loss';
        if (ev.source.kind === 'Network' && ev.source.hexes.length > 0) {
          const sign = ev.amount > 0 ? 1 : -1;
          const total = Math.abs(ev.amount);
          for (let i = 0; i < total; i++) {
            const hex = ev.source.hexes[i % ev.source.hexes.length]!;
            const hexRef: AnchorRef = { anchor: animAnchorHex(hex) };
            gains.push({
              faction: ev.faction,
              kind: 'vp',
              amount: sign,
              source: hexRef,
              trigger: hexRef,
              target,
              style,
            });
          }
        } else {
          const source = resolvePointsAreaAnchor(ev.source, ev.faction, after);
          const trigger = resolvePointsAreaAnchor(ev.trigger, ev.faction, after);
          if (!source || !trigger) break;
          gains.push({
            faction: ev.faction,
            kind: 'vp',
            amount: ev.amount,
            source,
            trigger,
            target,
            style,
          });
        }
        break;
      }

      default:
        break;
    }
  }

  // Geologists Flying Rocks: DwellingBuilt (Geologists) + RockMoved (placed: true)
  const geoDwelling = events.find(
    (e) => e.kind === 'DwellingBuilt' && e.dwelling.owner === 'Geologists',
  );
  const geoRock = events.find((e) => e.kind === 'RockMoved' && e.placed);
  if (
    geoDwelling &&
    geoDwelling.kind === 'DwellingBuilt' &&
    geoRock &&
    geoRock.kind === 'RockMoved'
  ) {
    const hexRef: AnchorRef = { anchor: animAnchorHex(geoDwelling.hex) };
    gains.push({
      faction: 'Geologists',
      kind: null,
      amount: 1,
      source: hexRef,
      trigger: hexRef,
      target: {
        anchor: animAnchorWheelTerrain('Geologists', geoRock.terrain),
        fallback: animAnchorPanel('Geologists'),
      },
      style: 'rock',
    });
  }

  return gains.filter((g) => g.amount !== 0 && isInGame(after, g.faction));
}
