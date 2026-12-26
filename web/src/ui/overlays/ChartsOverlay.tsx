import {
  defaultHistoryStore,
  defaultInteractionStore,
  useInteractionStore,
  type HistoryStore,
  type InteractionStore,
} from '@store/index';
import { AnalysisCharts } from './AnalysisCharts';
import { ModalDialog } from './ModalDialog';

export interface ChartsOverlayProps {
  readonly historyStore?: HistoryStore;
  readonly interactionStore?: InteractionStore;
}

/**
 * Mid-game & post-game Game Analysis Charts overlay opened from TopPanelBar or BookmarkMapOverlay.
 */
export function ChartsOverlay({
  historyStore = defaultHistoryStore,
  interactionStore = defaultInteractionStore,
}: ChartsOverlayProps) {
  const interaction = useInteractionStore(interactionStore);
  const open = interaction.activeOverlay === 'charts';

  const handleClose = () => {
    interactionStore.setOverlay('none');
  };

  return (
    <ModalDialog
      open={open}
      title="Game Analysis Charts"
      onClose={handleClose}
      widthClass="w-[min(96vw,68rem)]"
    >
      {open ? (
        <AnalysisCharts
          historyStore={historyStore}
          interactionStore={interactionStore}
          onJump={handleClose}
        />
      ) : null}
    </ModalDialog>
  );
}
