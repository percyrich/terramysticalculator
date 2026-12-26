import { isPlanning, playerOf, type Faction } from '@core/index';
import {
  defaultHistoryStore,
  defaultInteractionStore,
  getOpenFaction,
  getPanelStackOrder,
  useHistoryStore,
  useInteractionStore,
  type HistoryStore,
  type InteractionStore,
} from '@store/index';
import { animAnchorPanel, animAnchorPlayerBoardStack } from '@ui/anim-anchors';
import { runViewTransition } from '@ui/animations';
import { CalculatorGainBar } from './CalculatorGainBar';
import { LandscapeChoiceDialog } from './LandscapeChoiceDialog';
import { NeutralBankPanel } from './NeutralBankPanel';
import { PlayerPanelView } from './PlayerPanelView';

export interface PlayerStackViewProps {
  readonly historyStore?: HistoryStore;
  readonly interactionStore?: InteractionStore;
  readonly className?: string;
}

/**
 * Renders all player panels in `getPanelStackOrder(state)` order, plus:
 * - `CalculatorGainBar` directly above the open/active player panel in Calculator mode
 * - `NeutralBankPanel` in Calculator mode
 * - `LandscapeChoiceDialog` for Nafghar landscape selection / setup editing
 */
export function PlayerStackView({
  historyStore = defaultHistoryStore,
  interactionStore = defaultInteractionStore,
  className = '',
}: PlayerStackViewProps) {
  const history = useHistoryStore(historyStore);
  const interaction = useInteractionStore(interactionStore);
  const { state, scorePreviews } = history;

  if (state.players.length === 0) {
    return (
      <LandscapeChoiceDialog
        state={state}
        historyStore={historyStore}
        interactionStore={interactionStore}
      />
    );
  }

  const order = getPanelStackOrder(state);
  const openFaction = getOpenFaction(state);
  const allCompactByPhase =
    state.phase === 'SettingStartingVictoryPoints' ||
    state.phase === 'OrderingTurns' ||
    state.phase === 'Finished';

  const previewByFaction = new Map(scorePreviews.map((p) => [p.faction, p]));
  const gainBarFaction = openFaction ?? order[0] ?? null;

  const handlePanelHeaderClick = (faction: Faction, isInspected: boolean) => {
    if (state.phase === 'OrderingTurns') {
      const chosen = state.startOrder?.includes(faction) ?? false;
      historyStore.dispatch(
        chosen ? { $type: 'UnchooseTurnOrder', faction } : { $type: 'ChooseTurnOrder', faction },
      );
      return;
    }

    const panelAnchor = animAnchorPanel(faction);
    const panelEl =
      typeof document !== 'undefined'
        ? document.querySelector<HTMLElement>(`[data-anim-anchor="${CSS.escape(panelAnchor)}"]`)
        : null;

    if ((state.phase === 'SettingUp' || isPlanning(state)) && !isInspected) {
      runViewTransition(
        () => {
          historyStore.dispatch({ $type: 'SelectFaction', faction });
          interactionStore.inspectFaction(null);
        },
        { transitionEl: panelEl, transitionName: 'tm-inspect-panel' },
      );
      return;
    }

    runViewTransition(
      () => {
        interactionStore.inspectFaction(isInspected ? null : faction);
      },
      { transitionEl: panelEl, transitionName: 'tm-inspect-panel' },
    );
  };

  return (
    <section
      aria-label="Player boards"
      data-anim-anchor={animAnchorPlayerBoardStack()}
      className={`flex flex-col gap-2 ${className}`}
    >
      {order.map((faction) => {
        const player = playerOf(state, faction);
        const isInspected = interaction.inspectedFaction === faction;
        const isOpen = !allCompactByPhase && openFaction === faction;
        const mode: 'open' | 'compact' | 'inspected' = isInspected
          ? 'inspected'
          : isOpen
            ? 'open'
            : 'compact';

        return (
          <div key={faction} className="flex flex-col gap-1.5">
            {gainBarFaction === faction && (
              <CalculatorGainBar state={state} faction={faction} historyStore={historyStore} />
            )}
            <PlayerPanelView
              player={player}
              state={state}
              mode={mode}
              scorePreview={previewByFaction.get(faction)}
              onInspectToggle={() => handlePanelHeaderClick(faction, isInspected)}
              historyStore={historyStore}
              interactionStore={interactionStore}
            />
          </div>
        );
      })}

      <NeutralBankPanel
        state={state}
        historyStore={historyStore}
        interactionStore={interactionStore}
      />

      <LandscapeChoiceDialog
        state={state}
        historyStore={historyStore}
        interactionStore={interactionStore}
      />
    </section>
  );
}
