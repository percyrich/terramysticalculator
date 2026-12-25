import { PHASES, type Faction, type Phase } from '../data/enums';
import { FACTIONS } from '../data/factions';
import { KEY_TILES } from '../data/key-tiles';
import { POWER_ACTIONS } from '../data/power-actions';
import type { GameEvent, PowerGainedEvent, VictoryPointsGainedEvent } from '../moves/game-events';
import type { Move } from '../moves/moves';
import { isAction, isEdit } from '../rules';
import { gameOptionsOf, isInGame, playerOf, type GameState } from '../state/game-state';
import { createIncome, type Income } from '../state/income';
import { playerHome } from '../state/player-state';
import type { LogEntry } from './history';

const PHASE_INDEX: Readonly<Record<Phase, number>> = Object.freeze(
  Object.fromEntries(PHASES.map((phase, index) => [phase, index])) as Record<Phase, number>,
);

export interface StatRow {
  readonly label: string;
  readonly values: readonly (number | null)[] | null;
  readonly isSection: boolean;
}

export interface StatTable {
  readonly name: string;
  readonly rows: readonly StatRow[];
}

export interface GameStats {
  readonly factions: readonly Faction[];
  readonly totals: readonly number[];
  readonly places: readonly number[];
  readonly tied: readonly boolean[];
  readonly victoryPoints: StatTable;
  readonly actions: StatTable;
  readonly resources: StatTable;
}

// What each faction's own ability and its stronghold can give, for the statistics' dashes.
export const StatEffects = {
  None: 0,
  VictoryPoints: 1,
  VictoryPointsLost: 2,
  Coins: 4,
  Workers: 8,
  Priests: 16,
  Power: 32,
  StrongholdVictoryPoints: 64,
  StrongholdCoins: 128,
  StrongholdWorkers: 256,
  StrongholdPriests: 512,
  StrongholdPower: 1024,
} as const;

export type StatEffects = number;

function hasEffect(effects: StatEffects, flag: StatEffects): boolean {
  return (effects & flag) === flag;
}

// Unlisted: nothing (Auren, Giants, Chaos Magicians, Nomads, Mermaids, Yetis, Dragonlords,
// Acolytes, Riverwalkers, Goblins, Children of the Wyrm, Chash Dallah, Conspirators, Snow Shamans,
// Geologists, Changelings).
export function factionStatEffects(faction: Faction): StatEffects {
  switch (faction) {
    case 'Witches':
      return StatEffects.VictoryPoints; // +5 VP a town
    case 'Fakirs':
      return StatEffects.VictoryPoints; // carpet flights
    case 'Halflings':
      return StatEffects.VictoryPoints; // 1 VP a spade
    case 'Dwarves':
      return StatEffects.VictoryPoints; // tunnelling
    case 'Darklings':
      return StatEffects.VictoryPoints | StatEffects.StrongholdPriests; // priest spades; workers -> priests
    case 'Alchemists':
      return (
        StatEffects.VictoryPoints |
        StatEffects.VictoryPointsLost |
        StatEffects.Coins |
        StatEffects.StrongholdPower
      ); // VP <-> coins; 12 power, then 2 a spade
    case 'Cultists':
      return StatEffects.Power | StatEffects.StrongholdVictoryPoints; // power when declined; 7 VP
    case 'Engineers':
      return StatEffects.StrongholdVictoryPoints; // bridges when passing
    case 'Swarmlings':
      return StatEffects.Workers; // 3 workers a town
    case 'IceMaidens':
      return StatEffects.StrongholdVictoryPoints; // temples when passing
    case 'Shapeshifters':
      return StatEffects.Power | StatEffects.VictoryPointsLost;
    case 'Architects':
      return StatEffects.StrongholdVictoryPoints; // a bridge moved
    case 'Treasurers':
      return StatEffects.Coins | StatEffects.Workers | StatEffects.Priests; // the Safe, doubled
    case 'Djinni':
      return StatEffects.StrongholdVictoryPoints; // priests on the tracks when passing
    case 'Archivists':
      return StatEffects.Power; // power for the coins on a pass tile
    case 'TimeTravellers':
      return StatEffects.StrongholdPower; // tokens into bowl III
    case 'Prospectors':
      return (
        StatEffects.VictoryPoints |
        StatEffects.Power |
        StatEffects.Priests |
        StatEffects.StrongholdCoins
      ); // coin spades; a coin per opponent trading post
    case 'Wisps':
      return StatEffects.StrongholdVictoryPoints;
    case 'Atlanteans':
      return StatEffects.VictoryPoints; // the town's power thresholds
    case 'Enlightened':
      return StatEffects.StrongholdPower; // 4 power
    case 'DynionGeifr':
      return StatEffects.StrongholdPriests; // 2 priests
    case 'Selkies':
      return StatEffects.VictoryPoints; // river dwellings
    case 'Firewalkers':
      return (
        StatEffects.VictoryPoints |
        StatEffects.VictoryPointsLost |
        StatEffects.Power |
        StatEffects.StrongholdVictoryPoints
      ); // temple VP; volcano price; pyro; groups
    case 'KingdomOfEmber':
      return StatEffects.Power; // 1 power an upgrade
    default:
      return StatEffects.None;
  }
}

export function canUpgradeSpades(faction: Faction): boolean {
  return FACTIONS[faction].maxSpadeUpgrades > 0;
}

export function canUpgradeShipping(faction: Faction): boolean {
  const def = FACTIONS[faction];
  return def.hasShipping && def.maxShipping > def.startingShipping;
}

export const FactionStats = {
  effects: factionStatEffects,
  canUpgradeSpades,
  canUpgradeShipping,
} as const;

function makeRow(label: string, values: readonly (number | null)[] | null): StatRow {
  return { label, values, isSection: values === null };
}

export function computeGameStats(played: readonly LogEntry[], finalState: GameState): GameStats {
  const factions = firstTurnOrder(played, finalState);
  const n = factions.length;
  const column = (faction: Faction): number => factions.indexOf(faction);
  const sums = new Map<string, number[]>();

  const add = (key: string, faction: Faction, amount: number): void => {
    const c = column(faction);
    if (c < 0 || amount === 0) return;
    let values = sums.get(key);
    if (!values) {
      values = new Array<number>(n).fill(0);
      sums.set(key, values);
    }
    values[c] = values[c]! + amount;
  };

  const sum = (key: string): number[] => sums.get(key) ?? new Array<number>(n).fill(0);

  // Play begins with the first record into play (its before: the starting VP).
  let start = -1;
  for (let i = 0; i < played.length; i++) {
    const entry = played[i]!;
    if (
      entry.before !== null &&
      PHASE_INDEX[entry.before.phase] < PHASE_INDEX.OrderingTurns &&
      PHASE_INDEX[entry.after.phase] >= PHASE_INDEX.OrderingTurns
    ) {
      start = i;
      break;
    }
  }
  const startState = start >= 0 ? played[start]!.before : null;

  for (let i = 0; i < played.length; i++) {
    const entry = played[i]!;
    if (entry.move === null || entry.before === null) continue;
    const move = entry.move;
    const before = entry.before;
    const after = entry.after;
    const actor = statsActor(move) ?? before.activePlayer;
    const edit =
      isEdit(move) || move.$type === 'CalculatorGain' || move.$type === 'TakePassTileCoin';

    // ---- Actions (setup included: starting dwellings, the Ice Maidens' favor) ----
    if (!edit && actor !== null && isAction(before, move)) {
      add('actions', actor, 1);
    }
    for (const happened of entry.events) {
      switch (happened.kind) {
        case 'DwellingBuilt':
          add(`built ${happened.dwelling.kind}`, happened.dwelling.owner, 1);
          break;
        case 'BuildingUpgraded':
          add(`built ${happened.building.kind}`, happened.building.owner, 1);
          break;
        case 'LandscapePlaced':
          add('landscapes', happened.landscape.owner, 1);
          break;
        case 'TownFormed':
          add('towns', happened.faction, 1);
          break;
        case 'TerrainTransformed':
          if (actor !== null && isInGame(after, actor)) {
            add(
              playerHome(playerOf(after, actor)) === happened.to
                ? 'transform home'
                : 'transform other',
              actor,
              1,
            );
          }
          break;
      }
    }
    if (move.$type === 'TakeFavor') {
      add('favors', move.player, 1);
    }
    if (move.$type === 'TakePowerAction' && !edit) {
      add(`power action ${move.action}`, move.player, 1);
    }

    if (i < start || start < 0) continue;

    // ---- VPs ----
    if (!edit) {
      for (const happened of entry.events) {
        if (happened.kind === 'VictoryPointsGained') {
          add(pointsRow(happened), happened.faction, happened.amount);
        }
      }
    }

    // ---- Power ----
    for (const happened of entry.events) {
      if (happened.kind === 'PowerGained' && happened.source !== 'Calculator') {
        add(`power ${powerRow(happened)}`, happened.faction, happened.amount);
      } else if (happened.kind === 'PowerBurned') {
        add('power Burning', happened.faction, 1);
      }
    }

    // ---- Coins, workers, priests ----
    const finishing = after.phase === 'Finished' && before.phase !== 'Finished';
    for (const faction of factions) {
      if (!isInGame(before, faction) || !isInGame(after, faction)) continue;
      const explained: [number, number, number] = [0, 0, 0];
      const explain = (row: string, income: Income): void => {
        add(`coins ${row}`, faction, income.coins);
        add(`workers ${row}`, faction, income.workers);
        add(`priests ${row}`, faction, income.priests);
        explained[0] += income.coins;
        explained[1] += income.workers;
        explained[2] += income.priests;
      };

      for (const happened of entry.events) {
        switch (happened.kind) {
          case 'IncomeReceived':
            if (happened.faction === faction) explain('Income', happened.income);
            break;
          case 'RoundEndRewardReceived':
            if (happened.faction === faction) explain('Round bonus', happened.income);
            break;
          case 'PassTileTaken':
            if (happened.faction === faction) {
              explain('Pass tiles', createIncome(happened.coins, 0, 0, 0));
            }
            break;
          case 'TownFormed':
            if (happened.faction === faction) {
              explain('Towns', KEY_TILES[happened.tile.id]!.income);
            }
            break;
          case 'SafeOpened':
            if (happened.faction === faction) {
              explain(
                'Ability',
                createIncome(happened.coins, happened.workers, happened.priests, 0),
              );
            }
            break;
        }
      }

      if (move.$type === 'TakePowerAction' && move.player === faction && !edit) {
        explain('Power actions', POWER_ACTIONS[move.action]!.income);
      }
      if (edit || finishing) continue;

      const was = playerOf(before, faction);
      const now = playerOf(after, faction);
      const change: readonly [number, number, number] = [
        now.coins - was.coins,
        now.workers - was.workers,
        now.priests.length - was.priests.length,
      ];
      const row =
        faction !== actor
          ? 'Ability'
          : isConversionMove(move)
            ? 'Conversions'
            : move.$type === 'TakePowerAction'
              ? 'Ability'
              : isStrongholdMove(move, entry.events, faction)
                ? 'Stronghold'
                : 'Ability';
      const names: readonly [string, string, string] = ['coins', 'workers', 'priests'];
      for (let r = 0; r < 3; r++) {
        const diff = change[r]! - explained[r]!;
        if (diff > 0) {
          add(`${names[r]!} ${row}`, faction, diff);
        }
      }
    }
  }

  // ---- The tables ----
  const asNullable = (values: readonly number[]): (number | null)[] => values.map((v) => v);
  const applying = (
    values: readonly number[],
    applies: (faction: Faction) => boolean,
  ): (number | null)[] =>
    factions.map((faction, c) => (applies(faction) || values[c]! !== 0 ? values[c]! : null));
  const has = (faction: Faction, effect: StatEffects): boolean =>
    hasEffect(factionStatEffects(faction), effect);

  const finals = factions.map(
    (faction) => finalState.finalScores.find((score) => score.faction === faction) ?? null,
  );
  const options = gameOptionsOf(finalState);

  // VPs.
  const vp: StatRow[] = [];
  const starting = factions.map((faction) =>
    startState !== null && isInGame(startState, faction)
      ? playerOf(startState, faction).victoryPoints
      : 0,
  );
  vp.push(makeRow('Starting VPs', asNullable(starting)));
  vp.push(makeRow('Gains', null));
  for (const label of ['Round bonus', 'Favor tiles', 'Pass tiles', 'Towns']) {
    vp.push(makeRow(label, asNullable(sum(label))));
  }
  if (options.landscapes) {
    vp.push(makeRow('Landscapes', asNullable(sum('Landscapes'))));
  }
  vp.push(
    makeRow(
      'Faction ability',
      applying(sum('Faction ability'), (f) => has(f, StatEffects.VictoryPoints)),
    ),
  );
  vp.push(
    makeRow(
      'Faction Stronghold',
      applying(sum('Faction Stronghold'), (f) => has(f, StatEffects.StrongholdVictoryPoints)),
    ),
  );
  vp.push(makeRow('Spade upgrade', applying(sum('Spade upgrade'), canUpgradeSpades)));
  vp.push(makeRow('Shipping upgrade', applying(sum('Shipping upgrade'), canUpgradeShipping)));
  vp.push(makeRow('Losses', null));
  vp.push(makeRow('Paid for power', asNullable(sum('Paid for power'))));
  vp.push(
    makeRow(
      'Faction ability',
      applying(sum('Faction ability lost'), (f) => has(f, StatEffects.VictoryPointsLost)),
    ),
  );
  vp.push(makeRow('Endgame', null));
  vp.push(
    makeRow(
      'Area scoring',
      finals.map((score) => score?.networkPoints ?? 0),
    ),
  );
  vp.push(
    makeRow(
      'Cult scoring',
      finals.map((score) => {
        if (!score) return 0;
        let s = 0;
        for (const pts of score.trackPoints) s += pts;
        return s;
      }),
    ),
  );
  if (
    options.finalScoring !== null ||
    finals.some((score) => score !== null && score.tile !== null)
  ) {
    vp.push(
      makeRow(
        'Fire & Ice scoring',
        finals.map((score) => score?.tilePoints ?? 0),
      ),
    );
  }
  vp.push(
    makeRow(
      'Resource scoring',
      finals.map((score) => score?.coinPoints ?? 0),
    ),
  );

  const totals = factions.map(
    (faction, c) =>
      finals[c]?.total ??
      (isInGame(finalState, faction) ? playerOf(finalState, faction).victoryPoints : 0),
  );
  const adjustments = factions.map((_, c) => {
    let accounted = 0;
    for (const row of vp) {
      if (!row.isSection && row.values !== null) {
        accounted += row.values[c] ?? 0;
      }
    }
    return totals[c]! - accounted;
  });
  if (adjustments.some((value) => value !== 0)) {
    vp.push(makeRow('Adjustments', asNullable(adjustments)));
  }
  vp.push(makeRow('Total', null));
  vp.push(makeRow('Total', asNullable(totals)));

  // Actions.
  const actions: StatRow[] = [
    makeRow('Number of actions taken', asNullable(sum('actions'))),
    makeRow('Dwellings built', asNullable(sum('built Dwelling'))),
    makeRow('Trading posts built', asNullable(sum('built TradingPost'))),
    makeRow('Temples built', asNullable(sum('built Temple'))),
    makeRow('Sanctuary built', asNullable(sum('built Sanctuary'))),
    makeRow('Stronghold built', asNullable(sum('built Stronghold'))),
  ];
  if (options.landscapes) {
    actions.push(makeRow('Landscapes built', asNullable(sum('landscapes'))));
  }
  actions.push(makeRow('Towns founded', asNullable(sum('towns'))));
  actions.push(makeRow('Favor tiles taken', asNullable(sum('favors'))));
  actions.push(makeRow('Transforms to home terrain', asNullable(sum('transform home'))));
  actions.push(makeRow('Transforms to other terrain', asNullable(sum('transform other'))));

  const powerActionNames = ['Bridge', 'Priest', 'Coins', 'Workers', '1 Spade', '2 Spades'] as const;
  for (const id of [0, 1, 3, 2, 4, 5] as const) {
    actions.push(
      makeRow(`${powerActionNames[id]!} power actions`, asNullable(sum(`power action ${id}`))),
    );
  }

  // Resources.
  const resources: StatRow[] = [];
  const addSection = (
    title: string,
    key: string,
    rows: readonly string[],
    ability: StatEffects,
    stronghold: StatEffects,
  ): void => {
    resources.push(makeRow(title, null));
    const sectionValues: (number | null)[][] = [];
    for (const row of rows) {
      const values =
        row === 'Faction Stronghold'
          ? applying(sum(`${key} Stronghold`), (f) => has(f, stronghold))
          : row === 'Faction Ability'
            ? applying(sum(`${key} Ability`), (f) => has(f, ability))
            : asNullable(sum(`${key} ${row}`));
      if (values.every((value) => value === null)) continue;
      resources.push(makeRow(row, values));
      sectionValues.push(values);
    }
    const sectionTotals = factions.map((_, c) => {
      let s = 0;
      for (const vals of sectionValues) {
        s += vals[c] ?? 0;
      }
      return s;
    });
    resources.push(makeRow('Total', sectionTotals));
  };

  const usual = [
    'Income',
    'Power actions',
    'Towns',
    'Round bonus',
    'Conversions',
    'Faction Stronghold',
    'Faction Ability',
  ] as const;
  addSection(
    'Coins',
    'coins',
    [
      'Income',
      'Pass tiles',
      'Power actions',
      'Towns',
      'Round bonus',
      'Conversions',
      'Faction Stronghold',
      'Faction Ability',
    ],
    StatEffects.Coins,
    StatEffects.StrongholdCoins,
  );
  addSection('Workers', 'workers', usual, StatEffects.Workers, StatEffects.StrongholdWorkers);
  addSection('Priests', 'priests', usual, StatEffects.Priests, StatEffects.StrongholdPriests);
  addSection(
    'Power',
    'power',
    [
      'Income',
      'Buildings',
      'Cult tracks',
      'Towns',
      'Round bonus',
      'Burning',
      'Faction Stronghold',
      'Faction Ability',
    ],
    StatEffects.Power,
    StatEffects.StrongholdPower,
  );

  // Rows nobody here can have (all dashes) go.
  const kept = (rows: readonly StatRow[]): StatRow[] =>
    rows.filter(
      (row) => row.isSection || (row.values !== null && row.values.some((v) => v !== null)),
    );

  const places = totals.map((total) => 1 + totals.filter((other) => other > total).length);
  const tied = totals.map((total) => totals.filter((other) => other === total).length > 1);

  return {
    factions,
    totals,
    places,
    tied,
    victoryPoints: { name: 'VPs', rows: kept(vp) },
    actions: { name: 'Actions', rows: kept(actions) },
    resources: { name: 'Resources', rows: kept(resources) },
  };
}

function firstTurnOrder(played: readonly LogEntry[], finalState: GameState): Faction[] {
  const first = played.find((entry) => entry.after.phase === 'Playing' && entry.after.round === 1);
  const order =
    first && first.after.turnOrder.length > 0 ? first.after.turnOrder : finalState.turnOrder;
  const result: Faction[] = [];
  for (const faction of order) {
    if (isInGame(finalState, faction) && !result.includes(faction)) {
      result.push(faction);
    }
  }
  for (const player of finalState.players) {
    if (!result.includes(player.faction)) {
      result.push(player.faction);
    }
  }
  return result;
}

function pointsRow(gained: VictoryPointsGainedEvent): string {
  const source = gained.source ?? null;
  if (gained.amount < 0) {
    return source?.kind === 'OnHex' ? 'Paid for power' : 'Faction ability lost';
  }
  switch (source?.kind) {
    case 'RoundTile':
      return 'Round bonus';
    case 'Favor':
      return 'Favor tiles';
    case 'PassTile':
      return 'Pass tiles';
    case 'KeyOn':
      return 'Towns';
    case 'Spades':
      return 'Spade upgrade';
    case 'Shipping':
      return 'Shipping upgrade';
    case 'OnHex':
    case 'OnBridge':
      return 'Faction Stronghold';
    case 'Landscape':
      return 'Landscapes';
    default:
      return 'Faction ability';
  }
}

function powerRow(power: PowerGainedEvent): string {
  switch (power.source) {
    case 'Income':
      return 'Income';
    case 'NeighboringBuild':
      return 'Buildings';
    case 'Track':
      return 'Cult tracks';
    case 'Town':
      return 'Towns';
    case 'RoundEnd':
      return 'Round bonus';
    case 'Stronghold':
      return 'Stronghold';
    case 'Spades':
      return power.faction === 'Alchemists' ? 'Stronghold' : 'Ability';
    default:
      return 'Ability';
  }
}

function isConversionMove(move: Move): boolean {
  switch (move.$type) {
    case 'ConvertPowerToCoin':
    case 'ConvertPowerToWorker':
    case 'ConvertPowerToPriest':
    case 'ConvertPriestToWorker':
    case 'ConvertWorkerToCoin':
      return true;
    default:
      return false;
  }
}

function isStrongholdMove(move: Move, events: readonly GameEvent[], faction: Faction): boolean {
  if ('source' in move && move.source === 'Stronghold') return true;
  if (move.$type === 'ExchangeWorkersForPriests') return true;
  return events.some(
    (e) =>
      e.kind === 'BuildingUpgraded' &&
      e.building.owner === faction &&
      e.building.kind === 'Stronghold',
  );
}

function statsActor(move: Move): Faction | null {
  if ('player' in move) return move.player;
  if ('dwelling' in move) return move.dwelling.owner;
  if ('building' in move) return move.building.owner;
  if ('priest' in move) return move.priest.owner;
  return null;
}

export const GameStatistics = {
  compute: computeGameStats,
} as const;
