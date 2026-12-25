import { useEffect, useRef } from 'react';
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
import { defaultHistoryStore, defaultInteractionStore, useHistoryStore } from '@store/index';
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
  type InFlightResourceKind,
} from '@ui/anim-anchors';
import type { HistoryTransition } from '@ui/contracts';

const SHOT_INTERVAL_MS = 95;
const FLIGHT_DURATION_MS = 500;
const ROCK_FLIGHT_DURATION_MS = 560;
const CUE_DURATION_MS = 420;
const GATHER_DURATION_MS = 180;
const BURST_DURATION_MS = 220;

type ShotStyle =
  'gold' | 'loss' | 'coin' | 'worker' | 'spade' | 'bridge' | 'treasure' | 'priest' | 'cue' | 'rock';

interface AnchorRef {
  readonly anchor: string;
  readonly fallback?: string;
}

interface GainSpec {
  readonly faction: Faction;
  readonly kind: InFlightResourceKind | null;
  readonly amount: number;
  readonly source: AnchorRef;
  readonly trigger: AnchorRef;
  readonly target: AnchorRef;
  readonly style: ShotStyle;
  readonly isCue?: boolean;
}

interface PointShot {
  readonly faction: Faction;
  readonly kind: InFlightResourceKind | null;
  readonly sign: 1 | -1;
  readonly sourceRect: DOMRect;
  readonly triggerRect: DOMRect;
  readonly target: AnchorRef;
  readonly style: ShotStyle;
  readonly isCue: boolean;
}

const SETUP_NO_BOARDS_PHASES: ReadonlySet<Phase> = new Set<Phase>([
  'ChoosingGame',
  'ChoosingMap',
  'ChoosingRoundTiles',
  'ChoosingPassTiles',
  'ChoosingFactions',
  'ChoosingSpecialTerrain',
]);

function boardsShown(state: GameState): boolean {
  return state.players.length > 0 && !SETUP_NO_BOARDS_PHASES.has(state.phase);
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function queryAnchorRect(ref: AnchorRef): DOMRect | null {
  if (typeof document === 'undefined') return null;
  const primary = document.querySelector(`[data-anim-anchor="${CSS.escape(ref.anchor)}"]`);
  if (primary) {
    const rect = primary.getBoundingClientRect();
    if (rect.width > 0 || rect.height > 0) return rect;
  }
  if (ref.fallback) {
    const fallback = document.querySelector(`[data-anim-anchor="${CSS.escape(ref.fallback)}"]`);
    if (fallback) {
      const rect = fallback.getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) return rect;
    }
  }
  return null;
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

function extractGains(transition: HistoryTransition): readonly GainSpec[] {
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

function paletteForStyle(style: ShotStyle): { core: string; glow: string; size: number } {
  switch (style) {
    case 'loss':
      return { core: '#ef4444', glow: 'rgba(239, 68, 68, 0.72)', size: 15 };
    case 'coin':
      return { core: '#f6d155', glow: 'rgba(246, 209, 85, 0.72)', size: 14 };
    case 'worker':
      return { core: '#e2e8f0', glow: 'rgba(226, 232, 240, 0.68)', size: 14 };
    case 'spade':
      return { core: '#93c5fd', glow: 'rgba(147, 197, 253, 0.72)', size: 15 };
    case 'bridge':
      return { core: '#d6b48c', glow: 'rgba(214, 180, 140, 0.72)', size: 15 };
    case 'treasure':
      return { core: '#f59e0b', glow: 'rgba(245, 158, 11, 0.78)', size: 16 };
    case 'priest':
      return { core: '#c084fc', glow: 'rgba(192, 132, 252, 0.72)', size: 14 };
    case 'rock':
      return { core: '#38bdf8', glow: 'rgba(56, 189, 248, 0.85)', size: 18 };
    case 'cue':
      return { core: '#fde68a', glow: 'rgba(251, 186, 37, 0.75)', size: 16 };
    case 'gold':
    default:
      return { core: '#fbba25', glow: 'rgba(251, 186, 37, 0.78)', size: 15 };
  }
}

function rectCenter(rect: DOMRect): { x: number; y: number } {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

function buildArcKeyframes(
  sx: number,
  sy: number,
  ex: number,
  ey: number,
  isRock: boolean,
): Keyframe[] {
  const dx = ex - sx;
  const dy = ey - sy;
  const dist = Math.hypot(dx, dy);
  const lift = Math.min(110, Math.max(28, dist * 0.22));
  // Perpendicular normal biased slightly upward for an organic arc
  const nx = dist > 1 ? -dy / dist : 0;
  const ny = dist > 1 ? dx / dist : -1;
  const sign = ny > 0 ? -1 : 1;
  const cx = (sx + ex) / 2 + nx * lift * sign * 0.55;
  const cy = (sy + ey) / 2 + ny * lift * sign * 0.55 - lift * 0.45;

  const steps = 8;
  const frames: Keyframe[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    const x = inv * inv * sx + 2 * inv * t * cx + t * t * ex;
    const y = inv * inv * sy + 2 * inv * t * cy + t * t * ey;
    const scale = isRock
      ? 1.35 - 0.55 * t
      : i === 0
        ? 0.55
        : i === steps
          ? 0.75
          : 1 + 0.18 * Math.sin(t * Math.PI);
    const opacity = i === 0 ? 0.35 : i === steps ? 0.92 : 1;
    frames.push({
      transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(3)})`,
      opacity,
      offset: t,
    });
  }
  return frames;
}

export function GatheringLightLayer() {
  const history = useHistoryStore(defaultHistoryStore);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const generationRef = useRef(0);
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const animationsRef = useRef<Set<Animation>>(new Set());
  const nodesRef = useRef<Set<HTMLElement>>(new Set());
  const lastHandledRevRef = useRef<number>(-1);

  const cancelAll = () => {
    generationRef.current += 1;
    for (const timer of timersRef.current) {
      clearTimeout(timer);
    }
    timersRef.current.clear();

    for (const anim of animationsRef.current) {
      try {
        anim.cancel();
      } catch {
        // Ignore already-finished animations
      }
    }
    animationsRef.current.clear();

    for (const node of nodesRef.current) {
      node.remove();
    }
    nodesRef.current.clear();

    defaultInteractionStore.clearInFlight();
  };

  useEffect(() => {
    return () => {
      cancelAll();
    };
  }, []);

  useEffect(() => {
    const transition = history.lastTransition;
    if (!transition || transition.revision === lastHandledRevRef.current) return;
    lastHandledRevRef.current = transition.revision;

    if (
      transition.kind === 'undo' ||
      transition.kind === 'jump' ||
      transition.kind === 'load' ||
      transition.kind === 'reset'
    ) {
      cancelAll();
      return;
    }

    if (prefersReducedMotion()) {
      defaultInteractionStore.clearInFlight();
      return;
    }

    const container = containerRef.current;
    if (!container) return;

    const gains = extractGains(transition);
    if (gains.length === 0) return;

    const gen = generationRef.current;
    const shots: PointShot[] = [];

    for (const gain of gains) {
      const sourceRect = queryAnchorRect(gain.source);
      const triggerRect = queryAnchorRect(gain.trigger) ?? sourceRect;
      const targetRect = queryAnchorRect(gain.target);
      if (!sourceRect || !triggerRect || !targetRect) {
        // Anchor is off-screen or hidden (e.g. inactive mobile tab): do not withhold count.
        continue;
      }

      if (gain.kind !== null) {
        defaultInteractionStore.adjustInFlight(gain.faction, gain.kind, gain.amount);
      }

      const sign: 1 | -1 = gain.amount > 0 ? 1 : -1;
      const count = Math.abs(gain.amount);
      for (let i = 0; i < count; i++) {
        shots.push({
          faction: gain.faction,
          kind: gain.kind,
          sign,
          sourceRect,
          triggerRect,
          target: gain.target,
          style: gain.style,
          isCue: gain.isCue === true,
        });
      }
    }

    if (shots.length === 0) return;

    const trackNode = (el: HTMLElement) => {
      nodesRef.current.add(el);
      container.appendChild(el);
    };

    const untrackNode = (el: HTMLElement) => {
      nodesRef.current.delete(el);
      el.remove();
    };

    const spawnRing = (x: number, y: number, color: string, size: number, duration: number) => {
      const ring = document.createElement('span');
      ring.style.position = 'fixed';
      ring.style.left = '0';
      ring.style.top = '0';
      ring.style.width = `${size}px`;
      ring.style.height = `${size}px`;
      ring.style.borderRadius = '9999px';
      ring.style.border = `2px solid ${color}`;
      ring.style.boxShadow = `0 0 12px ${color}`;
      ring.style.pointerEvents = 'none';
      ring.style.willChange = 'transform, opacity';
      trackNode(ring);

      if (typeof ring.animate !== 'function') {
        untrackNode(ring);
        return;
      }
      const anim = ring.animate(
        [
          {
            transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) scale(0.45)`,
            opacity: 0.95,
          },
          {
            transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) scale(1.65)`,
            opacity: 0,
          },
        ],
        { duration, easing: 'ease-out', fill: 'forwards' },
      );
      animationsRef.current.add(anim);
      void anim.finished.then(
        () => {
          animationsRef.current.delete(anim);
          untrackNode(ring);
        },
        () => {
          animationsRef.current.delete(anim);
          untrackNode(ring);
        },
      );
    };

    shots.forEach((shot, index) => {
      const delayMs = index * SHOT_INTERVAL_MS;
      const timer = setTimeout(() => {
        timersRef.current.delete(timer);
        if (gen !== generationRef.current) return;

        const liveTargetRect = queryAnchorRect(shot.target);
        if (!liveTargetRect) {
          if (shot.kind !== null) {
            defaultInteractionStore.adjustInFlight(shot.faction, shot.kind, -shot.sign);
          }
          return;
        }

        const palette = paletteForStyle(shot.style);
        const start = rectCenter(shot.sourceRect);
        const triggerCenter = rectCenter(shot.triggerRect);
        const end = rectCenter(liveTargetRect);

        // Gather ring(s) at source & distinct trigger
        spawnRing(start.x, start.y, palette.core, palette.size * 1.4, GATHER_DURATION_MS);
        if (Math.hypot(triggerCenter.x - start.x, triggerCenter.y - start.y) > 12) {
          spawnRing(
            triggerCenter.x,
            triggerCenter.y,
            palette.core,
            palette.size * 1.3,
            GATHER_DURATION_MS,
          );
        }

        const orb = document.createElement('span');
        orb.style.position = 'fixed';
        orb.style.left = '0';
        orb.style.top = '0';
        orb.style.width = `${palette.size}px`;
        orb.style.height = `${palette.size}px`;
        orb.style.borderRadius = shot.style === 'rock' ? '38% 62% 52% 48%' : '9999px';
        orb.style.background =
          shot.style === 'rock'
            ? 'radial-gradient(circle at 35% 30%, #e0f2fe 0%, #38bdf8 48%, #1e3a5f 100%)'
            : `radial-gradient(circle at 35% 35%, #ffffff 0%, ${palette.core} 55%, rgba(0,0,0,0) 100%)`;
        orb.style.boxShadow = `0 0 12px ${palette.glow}, 0 0 4px #ffffff`;
        orb.style.pointerEvents = 'none';
        orb.style.willChange = 'transform, opacity';
        trackNode(orb);

        const settle = () => {
          untrackNode(orb);
          if (gen !== generationRef.current) return;
          if (!shot.isCue) {
            spawnRing(end.x, end.y, palette.core, palette.size * 1.5, BURST_DURATION_MS);
          }
          if (shot.kind !== null) {
            defaultInteractionStore.adjustInFlight(shot.faction, shot.kind, -shot.sign);
          }
        };

        if (typeof orb.animate !== 'function') {
          settle();
          return;
        }

        const keyframes: Keyframe[] = shot.isCue
          ? [
              {
                transform: `translate3d(${start.x.toFixed(1)}px, ${start.y.toFixed(1)}px, 0) translate(-50%, -50%) scale(0.6)`,
                opacity: 0.25,
                offset: 0,
              },
              {
                transform: `translate3d(${start.x.toFixed(1)}px, ${(start.y - 26).toFixed(1)}px, 0) translate(-50%, -50%) scale(1.25)`,
                opacity: 1,
                offset: 0.45,
              },
              {
                transform: `translate3d(${start.x.toFixed(1)}px, ${start.y.toFixed(1)}px, 0) translate(-50%, -50%) scale(0.7)`,
                opacity: 0,
                offset: 1,
              },
            ]
          : buildArcKeyframes(start.x, start.y, end.x, end.y, shot.style === 'rock');

        const duration = shot.isCue
          ? CUE_DURATION_MS
          : shot.style === 'rock'
            ? ROCK_FLIGHT_DURATION_MS
            : FLIGHT_DURATION_MS;

        const anim = orb.animate(keyframes, {
          duration,
          easing: shot.isCue ? 'ease-in-out' : 'cubic-bezier(0.22, 0.85, 0.36, 1)',
          fill: 'forwards',
        });
        animationsRef.current.add(anim);
        void anim.finished.then(
          () => {
            animationsRef.current.delete(anim);
            settle();
          },
          () => {
            animationsRef.current.delete(anim);
            untrackNode(orb);
          },
        );
      }, delayMs);

      timersRef.current.add(timer);
    });
  }, [history.lastTransition]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
    />
  );
}
