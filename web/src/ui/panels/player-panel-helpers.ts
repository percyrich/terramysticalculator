import type { IconId } from '@art/index';
import {
  applyMove,
  bridgeEdges,
  piecesEqual,
  type BonusActionId,
  type GameState,
  type Move,
  type Piece,
  type PieceKind,
  type PlayerState,
} from '@core/index';
import type { HistoryStore, InteractionSnapshot, InteractionStore } from '@store/index';
import type { SelectionTarget } from '@ui/contracts';

export const GOBLIN_TREASURE_ROWS: readonly {
  readonly kind: PieceKind;
  readonly label: string;
}[] = [
  { kind: 'Stronghold', label: 'SH / SA' },
  { kind: 'TradingPost', label: 'Trading Post' },
  { kind: 'Temple', label: 'Temple' },
  { kind: 'Dwelling', label: 'Dwelling' },
];

export function bonusIconId(action: BonusActionId['action']): IconId {
  switch (action) {
    case 'CultStep':
    case 'TwoCultSteps':
      return 'anyCultStep';
    case 'OneSpade':
    case 'TwoSpades':
    case 'SelkiesSpade':
      return 'spade';
    case 'BuildOnHomeTerrain':
      return 'whenDwelling';
    case 'FreeTradingPost':
      return 'freeTradingPost';
    case 'DoubleAction':
      return 'doubleAction';
    case 'Sandstorm':
      return 'sandstorm';
    case 'Shapeshift':
      return 'shapeshift';
    case 'MoveBridge':
      return 'bridgeIcon';
    case 'TokensToBowlThree':
    case 'FourPower':
    case 'RiverTokens':
      return 'powerGain';
    case 'CoinsForTradingPosts':
      return 'coin';
    case 'SwapFavor':
      return 'actionOctagon';
    case 'MoveRock':
      return 'rock';
  }
}

export function countRemaining(bank: readonly (Piece | null)[]): number {
  let n = 0;
  for (const slot of bank) {
    if (slot !== null) n++;
  }
  return n;
}

export function isSamePieceTarget(selection: SelectionTarget | null, piece: Piece | null): boolean {
  if (selection === null || selection.kind !== 'piece' || piece === null) return false;
  return piecesEqual(selection.piece, piece);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function resolvePlayerConfirmAction(
  state: GameState,
  player: PlayerState,
  interaction: InteractionSnapshot,
  historyStore: HistoryStore,
  interactionStore: InteractionStore,
): (() => void) | undefined {
  // OrderingTurns: toggle turn order
  if (state.phase === 'OrderingTurns') {
    const chosen = state.startOrder?.includes(player.faction) ?? false;
    const move: Move = chosen
      ? { $type: 'UnchooseTurnOrder', faction: player.faction }
      : { $type: 'ChooseTurnOrder', faction: player.faction };
    return applyMove(state, move).accepted ? () => historyStore.dispatch(move) : undefined;
  }

  // Nafghar SafeTakeOut (Treasurers Emergency Department / Mint)
  if (state.safeTakeOut !== null && player.faction === 'Treasurers') {
    const most = state.safeTakeOut;
    const chosen = interaction.safeTakeOut
      ? {
          coins: clamp(interaction.safeTakeOut.coins, 0, most.coins),
          workers: clamp(interaction.safeTakeOut.workers, 0, most.workers),
        }
      : { coins: most.coins, workers: most.workers };
    const move: Move = {
      $type: 'TakeFromSafe',
      player: 'Treasurers',
      coins: chosen.coins,
      workers: chosen.workers,
    };
    return () => {
      historyStore.dispatch(move);
      interactionStore.setSafeTakeOut(null);
    };
  }

  // Nafghar Mirage Gallery recall skip
  if (
    (state.phase === 'Playing' || state.phase === 'RoundEndSpades') &&
    player.mirageRecallsOwed > 0
  ) {
    return () => historyStore.dispatch({ $type: 'RecallPriest', player: player.faction });
  }

  // Treasurers Safe Offer confirm
  if (state.treasuryOffer !== null && player.faction === 'Treasurers') {
    const chosen = state.treasuryChosen ?? { coins: 0, workers: 0, priests: 0, power: 0 };
    return () =>
      historyStore.dispatch({
        $type: 'StoreInTreasury',
        player: 'Treasurers',
        coins: chosen.coins,
        workers: chosen.workers,
        priests: chosen.priests,
      });
  }

  // Kingdom of Ember lava flow Done
  if (interaction.emberFlow !== null && player.faction === 'KingdomOfEmber') {
    const flow = interaction.emberFlow;
    return () => {
      if (flow.path.length === 0) {
        interactionStore.setEmberFlow(null);
        return;
      }
      if (!flow.bridging) {
        const hasBridges = bridgeEdges(state).some(
          (edge) =>
            applyMove(state, {
              $type: 'LetLavaFlow',
              player: 'KingdomOfEmber',
              from: flow.from,
              path: flow.path,
              bridgeA: edge.hexA,
              bridgeB: edge.hexB,
            }).accepted,
        );
        if (hasBridges) {
          interactionStore.setEmberFlow({ ...flow, bridging: true });
          return;
        }
      }
      historyStore.dispatch({
        $type: 'LetLavaFlow',
        player: 'KingdomOfEmber',
        from: flow.from,
        path: flow.path,
        bridgeA: flow.bridge?.[0] ?? null,
        bridgeB: flow.bridge?.[1] ?? null,
      });
      interactionStore.setEmberFlow(null);
    };
  }

  // Children of the Wyrm RiverTokens confirm
  if (
    interaction.selection?.kind === 'bonus' &&
    interaction.selection.faction === player.faction &&
    interaction.selection.bonus.action === 'RiverTokens'
  ) {
    const move: Move = {
      $type: 'BonusRiverTokens',
      player: player.faction,
      source: interaction.selection.bonus.source,
      hexA: interaction.wyrmRiverFirst,
    };
    if (applyMove(state, move).accepted) {
      return () => {
        historyStore.dispatch(move);
        interactionStore.clearSelection();
      };
    }
  }

  // Standard priority queue matching playStepMove
  const candidates: Move[] = [
    { $type: 'SkipFreeDwelling', player: player.faction },
    { $type: 'SkipBridges', player: player.faction },
    { $type: 'FinishSpades', player: player.faction },
    { $type: 'FinishPriestExchange', player: player.faction },
    { $type: 'DeclineCultStep', player: player.faction },
    { $type: 'AnswerTokenOffer', player: player.faction, accept: false },
    { $type: 'TakeHeldPower', player: player.faction },
    { $type: 'DeclineLandscapeBonus', player: player.faction },
    { $type: 'EndTurn', player: player.faction },
  ];
  for (const move of candidates) {
    if (applyMove(state, move).accepted) {
      return () => historyStore.dispatch(move);
    }
  }
  return undefined;
}
