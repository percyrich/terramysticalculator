import { CONFIG } from '../data/config';
import {
  addOffer,
  hasOffer,
  LandscapeOffer,
  removeOffer,
  type Faction,
  type PieceKind,
  type Terrain,
} from '../data/enums';
import { factionMaxSpadeUpgrades } from '../data/factions';
import { LANDSCAPES_CONFIG, officialLandscapeName } from '../data/landscapes';
import { layoutContains, layoutHexCount, layoutNeighbors } from '../data/map-layout';
import { isBasicTerrain, TERRAIN_WHEEL } from '../data/terrains';
import type { GameEvent } from '../moves/game-events';
import { moveOkWithIssues, moveRejected, type Issue, type MoveResult } from '../moves/move-result';
import type { AltarVolcanoMove, SpendSpadesMove } from '../moves/moves';
import { createCost, ZERO_COST, type Cost } from '../state/cost';
import {
  gameOptionsOf,
  hasLandscape,
  hexesBuiltOnBy,
  isHexOccupied,
  landscapeHex,
  playerOf,
  shippingOf,
  takenTerrains,
  withPlayer,
  type GameState,
} from '../state/game-state';
import type { PowerOffer } from '../state/game-state-parts';
import { playerHome, type PlayerState } from '../state/player-state';
import { offer } from './landscapes';
import { passedWithNafghar } from './landscapes-nafghar';
import { addTokens, gainPower } from './power';
import { distanceFrom, shapeshiftTargets, skipRange } from './queries';
import { continueAfterRoundEnd } from './rounds';
import { name } from './rules';
import { changeTerrain } from './terrain';
import { adjacentHexes } from './towns';

// 더 IKM's revisions of the special landscapes (GameOptions.landscapeSet 'Ikm'; words: landscape-texts.ts).
// Where IKM changes what a landscape does, the official rules (landscapes.ts and where each acts) call here,
// or skip their own effect with !isIkm. No prerequisites (landscape-sets.ts).

const FAKIRS_FLIGHT_SCHOOL_RANGE = 1;
const FAKIRS_FLIGHT_SCHOOL_COINS = 2;
const FAKIRS_FLIGHT_SCHOOL_POWER = 2;
const CHAOS_PORTAL_DISCOUNT = 1;

export function isIkm(state: GameState): boolean {
  return gameOptionsOf(state).landscapeSet === 'Ikm';
}

// What placing the landscape brings at once where IKM differs (null: the official effect, in landed).
export function landedIkm(
  state: GameState,
  faction: Faction,
  events: GameEvent[],
): GameState | null {
  if (!isIkm(state)) return null;
  const player = playerOf(state, faction);
  switch (faction) {
    case 'Darklings': // not a dwelling: no dwelling VP
      return state;
    case 'Alchemists': {
      // the spade track, once or twice, without the priest
      const left = factionMaxSpadeUpgrades(faction) - player.spadeUpgrades;
      return left <= 0
        ? state
        : offer(
            state,
            faction,
            left >= 2
              ? addOffer(LandscapeOffer.Spades, LandscapeOffer.SecondSpades)
              : LandscapeOffer.Spades,
            events,
          );
    }
    case 'ChaosMagicians':
      // another action at once, on top of any still owed (it may be given up, as their stronghold's second)
      return {
        ...state,
        actionTaken: false,
        actionsOwed: state.actionsOwed + 1,
        portalActionAdded: true,
      };
    case 'Shapeshifters':
      // their home to the hex's old terrain (or the nearest free), if they wish
      return landscapeShapeshiftTargets(state, faction).length > 0
        ? offer(state, faction, LandscapeOffer.Shapeshift, events)
        : state;
    default:
      return null;
  }
}

// Alchemists in IKM: after the first spade upgrade, the second is offered too (if there is room for it).
export function anotherSpadeUpgrade(player: PlayerState): PlayerState {
  if (!hasOffer(player.landscapeOffers, LandscapeOffer.SecondSpades)) return player;
  let offers = removeOffer(player.landscapeOffers, LandscapeOffer.SecondSpades);
  if (player.spadeUpgrades < factionMaxSpadeUpgrades(player.faction)) {
    offers = addOffer(offers, LandscapeOffer.Spades);
  }
  return { ...player, landscapeOffers: offers };
}

// Swarmlings: the power a group needs to hold this many keys in all (town power `needed`, from 1 key): officially
// `needed` for each; in IKM, Fire 2 lowers only the first, then the usual town power for each more (7: 14, 21, 28;
// 6: 13, 20, 27).
export function cityPowerNeeded(state: GameState, needed: number, keys: number): number {
  return isIkm(state) ? needed + CONFIG.townPower * (keys - 1) : needed * keys;
}

// Darklings: the VP for each priest paid for a spade on this hex. In IKM none unless the hex is next to the Camp or
// within the Darklings' shipping of it: none at all before the Camp is placed.
export function priestSpadePoints(state: GameState, faction: Faction, hex: number): number {
  if (isIkm(state) && faction === 'Darklings') {
    const camp = landscapeHex(state, faction);
    if (camp === null || !withinShippingOf(state, faction, camp, hex)) {
      return 0;
    }
  }
  return CONFIG.darklingsVictoryPointsPerPriestSpade;
}

// Whether the land hex is next to `from` (bridges count) or across at most its shipping of rivers.
function withinShippingOf(state: GameState, faction: Faction, from: number, hex: number): boolean {
  const shipping = shippingOf(state, faction);
  let frontier: number[] = [from];
  const seen = new Set<number>([from]);
  for (let crossed = 0; frontier.length > 0; crossed++) {
    const next: number[] = [];
    for (const at of frontier) {
      for (const neighbor of adjacentHexes(state, faction, at)) {
        if (neighbor === hex && state.hexTerrain[neighbor] !== 'River') return true;
        if (state.hexTerrain[neighbor] === 'River' && crossed < shipping && !seen.has(neighbor)) {
          seen.add(neighbor);
          next.push(neighbor);
        }
      }
    }
    frontier = next;
  }
  return false;
}

// Chaos Magicians in IKM: what their stronghold costs less directly next to the Chaos Portal (nothing elsewhere).
export function portalDiscount(
  state: GameState,
  kind: PieceKind,
  faction: Faction,
  hex: number,
): Cost {
  if (isIkm(state) && faction === 'ChaosMagicians' && kind === 'Stronghold') {
    const portal = landscapeHex(state, faction);
    if (portal !== null && layoutNeighbors(state.layout, portal).includes(hex)) {
      return createCost(-CHAOS_PORTAL_DISCOUNT, -CHAOS_PORTAL_DISCOUNT);
    }
  }
  return ZERO_COST;
}

// Fakirs in IKM: the hex is in reach of a carpet flight from the Flight School (1 further than their range).
export function flightSchoolReaches(state: GameState, faction: Faction, hex: number): boolean {
  if (!isIkm(state) || faction !== 'Fakirs') return false;
  const school = landscapeHex(state, faction);
  if (school === null) return false;
  const distance = distanceFrom(
    state,
    [school],
    hex,
    skipRange(state, faction) + FAKIRS_FLIGHT_SCHOOL_RANGE + 1,
  );
  return distance !== null && distance >= 2;
}

// Fakirs in IKM: a carpet flight that can start from the Flight School brings 2 coins and 2 power.
export function flightSchoolBonus(
  state: GameState,
  faction: Faction,
  hex: number,
  events: GameEvent[],
): GameState {
  if (!flightSchoolReaches(state, faction, hex)) return state;
  const current = playerOf(state, faction);
  const coins = current.coins + FAKIRS_FLIGHT_SCHOOL_COINS;
  const next = withPlayer(state, { ...current, coins });
  events.push({ kind: 'CoinGained', faction, newCoins: coins });
  return gainPower(next, faction, FAKIRS_FLIGHT_SCHOOL_POWER, 'Landscape', events);
}

// On passing, in IKM: the Dragonlords with their Lava Pond and their sanctuary built place a token in bowl III; the
// Shapeshifters' home moves back where it was before their Spectral Polestar moved it (unless their stronghold has
// moved it since).
export function passedWithLandscape(
  state: GameState,
  faction: Faction,
  events: GameEvent[],
): GameState {
  const afterNafghar = passedWithNafghar(state, faction, events); // Nafghar's (landscapes-nafghar.ts)
  if (!isIkm(afterNafghar) || !hasLandscape(afterNafghar, faction)) return afterNafghar;
  if (
    faction === 'Dragonlords' &&
    hexesBuiltOnBy(afterNafghar, faction).some((hex) => afterNafghar.map[hex]!.kind === 'Sanctuary')
  ) {
    return addTokens(afterNafghar, faction, 3, LANDSCAPES_CONFIG.dragonlordsTokensPerRound, events);
  }
  if (faction === 'Shapeshifters') {
    const player = playerOf(afterNafghar, faction);
    if (player.polestarReturnHome !== null) {
      return withPlayer(afterNafghar, {
        ...player,
        shapeshifterHome: player.polestarReturnHome,
        polestarReturnHome: null,
      });
    }
  }
  return afterNafghar;
}

// ---------- Cultists, Ice Maidens, Acolytes, Shapeshifters ----------

// Cultists in IKM: the offer to the Cultists comes from another player's build next to their Cult Palace.
export function palaceOffer(state: GameState, powerOffer: PowerOffer): boolean {
  if (!isIkm(state) || powerOffer.player !== 'Cultists' || powerOffer.builder === 'Cultists') {
    return false;
  }
  const palace = landscapeHex(state, 'Cultists');
  return (
    palace !== null && adjacentHexes(state, powerOffer.player, powerOffer.hex).includes(palace)
  );
}

// Cultists in IKM: the Cultists answered an offer from a build next to their Cult Palace. Taken: the builder owes a
// cult step; declined: the builder gains 1 power.
export function palaceReaction(
  state: GameState,
  powerOffer: PowerOffer,
  accepted: boolean,
  events: GameEvent[],
): GameState {
  if (!palaceOffer(state, powerOffer)) return state;
  if (!accepted) {
    return gainPower(
      state,
      powerOffer.builder,
      CONFIG.cultistsPowerWhenDeclined,
      'Landscape',
      events,
    );
  }
  events.push({ kind: 'CultStepOwed', faction: powerOffer.builder });
  const builder = playerOf(state, powerOffer.builder);
  return withPlayer(state, { ...builder, cultStepsOwed: builder.cultStepsOwed + 1 });
}

// Ice Maidens in IKM: Winterfall's spade only on a hex directly next to the new temple or to Winterfall.
export function winterfallRefusal(state: GameState, move: SpendSpadesMove): MoveResult | null {
  const temple = state.winterfallTempleHex;
  if (temple === null) return null;
  const winterfall = landscapeHex(state, move.player);
  if (
    layoutNeighbors(state.layout, temple).includes(move.hex) ||
    (winterfall !== null && layoutNeighbors(state.layout, winterfall).includes(move.hex))
  ) {
    return null;
  }
  return moveRejected(
    state,
    "Winterfall's spade goes on a hex next to the new temple or to Winterfall.",
  );
}

// Acolytes in IKM, between rounds: a cult step owed for a cult bonus spade spent instead on making a hex directly
// next to their Altar Volcano (empty, a basic terrain).
export function applyAltarVolcano(state: GameState, move: AltarVolcanoMove): MoveResult {
  const faction = move.player;
  if (faction !== 'Acolytes' || !isIkm(state)) {
    return moveRejected(
      state,
      "Only the Acolytes, with 더 IKM's Altar of Sacrifice, make Volcano with a cult bonus spade.",
    );
  }
  if (state.phase !== 'RoundEndSpades' || state.activePlayer !== faction) {
    return moveRejected(
      state,
      `The ${name(faction)} do this with their cult bonus spades, between rounds.`,
    );
  }
  if (playerOf(state, faction).cultStepsOwed === 0) {
    return moveRejected(state, `The ${name(faction)} have no cult bonus spade left.`);
  }
  const altar = landscapeHex(state, faction);
  if (altar === null) {
    return moveRejected(
      state,
      `The ${name(faction)} have not placed their ${officialLandscapeName(faction)}.`,
    );
  }
  if (
    !layoutContains(state.layout, move.hex) ||
    !layoutNeighbors(state.layout, altar).includes(move.hex)
  ) {
    return moveRejected(
      state,
      `The hex must be directly next to the ${officialLandscapeName(faction)}.`,
    );
  }
  if (isHexOccupied(state, move.hex) || state.placedKeys.some((key) => key.hex === move.hex)) {
    return moveRejected(state, 'That hex is not empty.');
  }
  const terrain = state.hexTerrain[move.hex]!;
  if (!isBasicTerrain(terrain)) {
    return moveRejected(state, `${terrain} cannot be made Volcano.`);
  }
  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  let next = changeTerrain(state, move.hex, 'Volcano', events);
  const current = playerOf(next, faction);
  next = withPlayer(next, { ...current, cultStepsOwed: current.cultStepsOwed - 1 });
  const updated = playerOf(next, faction);
  if (updated.cultStepsOwed === 0 && updated.spadesOwed === 0) {
    next = continueAfterRoundEnd(next, events, warnings);
  }
  return moveOkWithIssues(next, events, warnings);
}

// Every land change remembers the terrain the hex had before it (for IKM's Spectral Polestar).
export function noteTerrainBefore(state: GameState, hex: number, from: Terrain): GameState {
  const before =
    state.terrainBeforeChange !== null
      ? state.terrainBeforeChange.slice()
      : Array.from<Terrain | null>({ length: layoutHexCount(state.layout) }).fill(null);
  before[hex] = from;
  return { ...state, terrainBeforeChange: before };
}

// Shapeshifters: the terrains the Spectral Polestar may move their home to now. Official: any no faction has as its
// home. IKM: the terrain their landscape's hex had before it was transformed, or, if another faction has it, the
// nearest on the wheel that nobody else has (both, if two are as near); never their own home.
export function landscapeShapeshiftTargets(state: GameState, faction: Faction): Terrain[] {
  if (!isIkm(state)) return [...shapeshiftTargets(state, faction)];
  const hex = landscapeHex(state, faction);
  if (hex === null) return [];
  const from = state.terrainBeforeChange?.[hex] ?? null;
  if (from === null || !isBasicTerrain(from)) return [];
  const taken = new Set<Terrain>(takenTerrains(state, faction));
  const home = playerHome(playerOf(state, faction));
  const free = (terrain: Terrain): boolean => !taken.has(terrain) && terrain !== home;
  if (!taken.has(from)) {
    return from === home ? [] : [from];
  }
  const wheel = TERRAIN_WHEEL;
  const at = wheel.indexOf(from);
  for (let distance = 1; distance <= Math.floor(wheel.length / 2); distance++) {
    const candidates: Terrain[] = [
      wheel[(at + distance) % wheel.length]!,
      wheel[(at - distance + wheel.length) % wheel.length]!,
    ];
    const nearest: Terrain[] = [];
    for (const candidate of candidates) {
      if (free(candidate) && !nearest.includes(candidate)) {
        nearest.push(candidate);
      }
    }
    if (nearest.length > 0) return nearest;
  }
  return [];
}
