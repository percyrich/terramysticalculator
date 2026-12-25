import { useState } from 'react';
import { factionLandscapeUrl } from '@art/index';
import {
  factionName,
  isInGame,
  isTwoSidedIdea,
  landscapeIdeas,
  landscapeIdeaText,
  playerOf,
  type Faction,
  type GameState,
} from '@core/index';
import {
  defaultHistoryStore,
  defaultInteractionStore,
  useInteractionStore,
  type HistoryStore,
  type InteractionStore,
} from '@store/index';
import { ModalDialog } from '../overlays/ModalDialog';

export interface LandscapeChoiceDialogProps {
  readonly state: GameState;
  readonly historyStore?: HistoryStore;
  readonly interactionStore?: InteractionStore;
}

/**
 * Native `<dialog>` picker for a fan faction's Nafghar Special Landscape (`MainLandscapeChoice.cs`).
 * Driven by `interaction.landscapePickerFaction`:
 * - In `SettingUp`: pre-selects `player.landscapeIdea` and dispatches `EditLandscapeIdea`.
 * - In `ChoosingFactions`: lets the user pick an idea and dispatches `AddPlayer(faction, idea)`.
 */
export function LandscapeChoiceDialog({
  state,
  historyStore = defaultHistoryStore,
  interactionStore = defaultInteractionStore,
}: LandscapeChoiceDialogProps) {
  const interaction = useInteractionStore(interactionStore);
  const faction = interaction.landscapePickerFaction;
  const ideas = faction !== null ? landscapeIdeas(state, faction) : [];
  const isSetupEdit = state.phase === 'SettingUp' && faction !== null && isInGame(state, faction);
  const currentIdea = isSetupEdit ? playerOf(state, faction).landscapeIdea : 1;

  const [draftSelection, setDraftSelection] = useState<{
    readonly faction: Faction;
    readonly idea: number;
  } | null>(null);

  const selectedIdea =
    faction !== null && draftSelection?.faction === faction
      ? draftSelection.idea
      : currentIdea >= 1
        ? currentIdea
        : 1;

  const open = faction !== null && ideas.length > 1;
  if (!open || faction === null) {
    return null;
  }

  const close = () => interactionStore.openLandscapePicker(null);

  const handleConfirm = () => {
    if (selectedIdea < 1 || selectedIdea > ideas.length) return;
    if (isSetupEdit) {
      if (selectedIdea !== playerOf(state, faction).landscapeIdea) {
        historyStore.dispatch({
          $type: 'EditLandscapeIdea',
          player: faction,
          idea: selectedIdea,
        });
      }
    } else {
      historyStore.dispatch({
        $type: 'AddPlayer',
        faction,
        landscapeIdea: selectedIdea,
      });
    }
    close();
  };

  const who = factionName(faction);

  return (
    <ModalDialog
      open={open}
      title={`The ${who}' landscape`}
      onClose={close}
      widthClass="w-[min(94vw,40rem)]"
    >
      <div className="flex flex-col gap-3">
        <p className="m-0 text-xs text-[#a9b9c8]">
          Choose which of Nafghar&apos;s landscapes the {who} play with.
        </p>

        <div
          role="radiogroup"
          aria-label={`${who} landscape options`}
          className="flex flex-col gap-2"
        >
          {ideas.map((idea, index) => {
            const ideaNumber = index + 1;
            const checked = selectedIdea === ideaNumber;
            const textA = landscapeIdeaText(idea, 'A');
            const textB = isTwoSidedIdea(idea) ? landscapeIdeaText(idea, 'B') : null;
            const thumbUrl = factionLandscapeUrl(faction, ideaNumber, 'A');

            return (
              <label
                key={idea.name}
                className={`tm-sunken flex cursor-pointer items-start gap-3 p-2.5 transition ${
                  checked ? 'tm-glow-yellow' : 'hover:brightness-110'
                }`}
              >
                <input
                  type="radio"
                  name="landscape-idea"
                  value={ideaNumber}
                  checked={checked}
                  onChange={() => setDraftSelection({ faction, idea: ideaNumber })}
                  className="mt-1 shrink-0 accent-[#fbba25]"
                />
                {thumbUrl !== null && (
                  <img
                    src={thumbUrl}
                    alt=""
                    loading="lazy"
                    width={40}
                    height={40}
                    className="h-10 w-10 shrink-0 rounded-full border border-[#6e5528] bg-[#d8c38a] object-cover p-0.5"
                  />
                )}
                <div className="min-w-0 flex-1 text-xs">
                  <div className="font-bold text-[#f0d27a]">{idea.name}</div>
                  <div className="mt-0.5 text-[11px] text-[#c7d4e2]">
                    <span className="font-semibold text-[#a9b9c8]">Cost:</span> {textA.cost}
                    {textA.power !== null && (
                      <>
                        {' · '}
                        <span className="font-semibold text-[#a9b9c8]">Power:</span> {textA.power}
                      </>
                    )}
                  </div>
                  {isTwoSidedIdea(idea) && textB !== null ? (
                    <div className="mt-1 flex flex-col gap-0.5 text-[#f2f6f9]">
                      <div>
                        <span className="font-semibold text-[#f0d27a]">A, {idea.sideA}:</span>{' '}
                        {textA.effect}
                      </div>
                      <div>
                        <span className="font-semibold text-[#f0d27a]">B, {idea.sideB}:</span>{' '}
                        {textB.effect}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1 text-[#f2f6f9]">{textA.effect}</div>
                  )}
                </div>
              </label>
            );
          })}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#3f5567]/70 pt-3">
          <button type="button" onClick={close} className="tm-stone-key px-3 py-1.5 text-xs">
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="tm-stone-key tm-glow-yellow px-4 py-1.5 text-xs font-bold text-[#f0d27a]"
          >
            {isSetupEdit ? 'Change' : 'Proceed'}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
