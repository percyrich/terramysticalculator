import type { Faction, MapId, PieceKind, Terrain, Track } from '@core/index';

export type InFlightResourceKind = 'vp' | 'coin' | 'worker' | 'spade' | 'treasure';

export function animAnchorMapArea(): string {
  return 'map-area';
}

export function animAnchorSetupMap(mapId: MapId | 'Custom'): string {
  return `setup-map:${mapId}`;
}

export function animAnchorSetupRoundChoice(tileId: number): string {
  return `setup-round-choice:${tileId}`;
}

export function animAnchorSetupPassChoice(tileId: number): string {
  return `setup-pass-choice:${tileId}`;
}

export function animAnchorPlayerBoardStack(): string {
  return 'player-board-stack';
}

export function animAnchorSetupScreen(phase: string): string {
  return `setup-screen:${phase}`;
}

export function inFlightKey(faction: Faction, kind: InFlightResourceKind): string {
  return `${faction}:${kind}`;
}

export function animAnchorHex(hex: number): string {
  return `hex:${hex}`;
}

export function animAnchorBridge(hexA: number, hexB: number): string {
  return `bridge:${Math.min(hexA, hexB)}-${Math.max(hexA, hexB)}`;
}

export function animAnchorKeyOn(hex: number): string {
  return `key-on:${hex}`;
}

export function animAnchorRoundTile(round: number): string {
  return `round-tile:${round}`;
}

export function animAnchorFinalTile(): string {
  return 'final-tile';
}

export function animAnchorPowerAction(action: number): string {
  return `power-action:${action}`;
}

export function animAnchorPassTile(tileId: number): string {
  return `pass-tile:${tileId}`;
}

export function animAnchorFavor(faction: Faction, favorId: number): string {
  return `favor:${faction}:${favorId}`;
}

export function animAnchorCultTrack(track: Track): string {
  return `cult-track:${track}`;
}

export function animAnchorCultPadlock(track: Track): string {
  return `cult-padlock:${track}`;
}

export function animAnchorMarker(faction: Faction, track: Track): string {
  return `marker:${faction}:${track}`;
}

export function animAnchorPriestSlot(track: Track, slot: number): string {
  return `priest-slot:${track}:${slot}`;
}

export function animAnchorPanel(faction: Faction): string {
  return `panel:${faction}`;
}

export function animAnchorPortrait(faction: Faction): string {
  return `portrait:${faction}`;
}

export function animAnchorHolding(
  faction: Faction,
  kind: InFlightResourceKind | 'priest' | 'bridge',
): string {
  return `holding:${faction}:${kind}`;
}

export function animAnchorShipping(faction: Faction): string {
  return `shipping:${faction}`;
}

export function animAnchorSpades(faction: Faction): string {
  return `spades:${faction}`;
}

export function animAnchorBowl3(faction: Faction): string {
  return `bowl3:${faction}`;
}

export function animAnchorBowl2(faction: Faction): string {
  return `bowl2:${faction}`;
}

export function animAnchorBowl1(faction: Faction): string {
  return `bowl1:${faction}`;
}

export function animAnchorOctagon(faction: Faction, source: string, action: string): string {
  return `octagon:${faction}:${source}:${action}`;
}

export function animAnchorBook(faction: Faction): string {
  return `book:${faction}`;
}

export function animAnchorWheelTerrain(faction: Faction, terrain: Terrain): string {
  return `wheel:${faction}:${terrain}`;
}

export function animAnchorPiece(owner: Faction, kind: PieceKind, number: number): string {
  return `piece:${owner}:${kind}:${number}`;
}
