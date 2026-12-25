import { playerOf, type Faction } from '@core/index';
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
import { PlayerPanelView } from './PlayerPanelView';

export interface PlayerStackViewProps {
  readonly historyStore?: HistoryStore;
  readonly interactionStore?: InteractionStore;
  readonly className?: string;
}

/**
 * Renders all player panels in `getPanelStackOrder(state)` order.
 * Active/open player sits on top in full size, others stack compactly;
 * clicking any compact panel inspects it in full size.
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
    return null;
  }

  const order = getPanelStackOrder(state);
  const openFaction = getOpenFaction(state);
  const allCompactByPhase =
    state.phase === 'SettingStartingVictoryPoints' || state.phase === 'Finished';

  const previewByFaction = new Map(scorePreviews.map((p) => [p.faction, p]));

  const toggleInspect = (faction: Faction) => {
    interactionStore.inspectFaction(interaction.inspectedFaction === faction ? null : faction);
  };

  return (
    <section aria-label="Player boards" className={`flex flex-col gap-2 ${className}`}>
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
          <PlayerPanelView
            key={faction}
            player={player}
            state={state}
            mode={mode}
            scorePreview={previewByFaction.get(faction)}
            onInspectToggle={() => toggleInspect(faction)}
            historyStore={historyStore}
            interactionStore={interactionStore}
          />
        );
      })}
    </section>
  );
}
