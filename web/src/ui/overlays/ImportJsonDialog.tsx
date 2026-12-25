import { useState } from 'react';
import { factionName } from '@core/index';
import { ALL_GAME_FILE_TYPES, openLocalFile, type FileSystemFileHandleLike } from '@storage/index';
import {
  defaultHistoryStore,
  defaultInteractionStore,
  useInteractionStore,
  type HistoryStore,
  type ImportGameOutcome,
  type InteractionStore,
} from '@store/index';
import { ModalDialog } from './ModalDialog';

export interface ImportJsonDialogProps {
  readonly historyStore?: HistoryStore;
  readonly interactionStore?: InteractionStore;
}

/**
 * Native `<dialog>` to upload a `.json` / `.tmcalc` file or paste raw BGA / Snellman JSON,
 * import via `historyStore.importGameJson(text)`, and display conversion summary / score diffs.
 */
export function ImportJsonDialog({
  historyStore = defaultHistoryStore,
  interactionStore = defaultInteractionStore,
}: ImportJsonDialogProps) {
  const interaction = useInteractionStore(interactionStore);
  const [rawText, setRawText] = useState('');
  const [result, setResult] = useState<ImportGameOutcome | null>(null);

  const open = interaction.activeOverlay === 'import';
  const close = () => {
    interactionStore.setOverlay('none');
  };

  const runImport = async (
    text: string,
    options?: {
      readonly handle?: FileSystemFileHandleLike | null;
      readonly fileName?: string | null;
    },
  ) => {
    const trimmed = text.trim();
    if (!trimmed) {
      setResult({ ok: false, outcome: null, error: 'Please paste JSON or choose a file first.' });
      return;
    }
    const imported = await historyStore.importGameJson(trimmed, options);
    setResult(imported);
    if (imported.ok) {
      interactionStore.clearTransient();
      // If it's a clean .tmcalc save or a spotless conversion with no stop/diffs, close automatically.
      const conv = imported.outcome?.result ?? null;
      if (conv === null || (conv.completed && conv.scoreDifferences.length === 0)) {
        setRawText('');
        if (
          historyStore.getSnapshot().state.phase !== 'Finished' &&
          interactionStore.getSnapshot().activeOverlay === 'import'
        ) {
          close();
        }
      }
    }
  };

  const handleChooseFile = async () => {
    const opened = await openLocalFile({
      accept: '.json,.tmcalc,application/json',
      types: ALL_GAME_FILE_TYPES,
    });
    if (!opened) return;
    setRawText(opened.text);
    const isTmcalc = opened.name.toLowerCase().endsWith('.tmcalc');
    await runImport(opened.text, {
      handle: isTmcalc ? opened.handle : null,
      fileName: isTmcalc ? opened.name : null,
    });
  };

  const convResult = result?.outcome?.result ?? null;

  return (
    <ModalDialog
      open={open}
      title="Import Game (BGA / Snellman JSON or .tmcalc)"
      onClose={close}
      widthClass="w-[min(94vw,46rem)]"
    >
      <div className="flex flex-col gap-3 text-sm">
        <p className="m-0 text-xs text-[#a9b9c8]">
          Upload a <code>.tmcalc</code> save or a <code>.json</code> export from the BGA or Snellman
          bookmarklet, or paste the raw JSON below.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleChooseFile()}
            className="tm-stone-key px-3 py-1.5 text-xs"
          >
            Choose .json / .tmcalc File
          </button>

          <button
            type="button"
            onClick={() => interactionStore.openBookmarklet('bga')}
            className="tm-stone-key px-2.5 py-1.5 text-xs"
          >
            BGA Bookmarklet
          </button>
          <button
            type="button"
            onClick={() => interactionStore.openBookmarklet('snellman')}
            className="tm-stone-key px-2.5 py-1.5 text-xs"
          >
            Snellman Bookmarklet
          </button>
        </div>

        <label className="flex flex-col gap-1 text-xs font-semibold text-[#c7d4e2]">
          <span>Paste JSON</span>
          <textarea
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            rows={8}
            placeholder='{"format": "bga-tm", ...}'
            className="tm-sunken w-full resize-y p-2 font-mono text-xs text-[#f2f6f9]"
          />
        </label>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setRawText('');
              setResult(null);
            }}
            className="tm-stone-key px-3 py-1.5 text-xs"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => void runImport(rawText)}
            className="tm-stone-key px-4 py-1.5 text-xs text-[#f0d27a]"
          >
            Import &amp; Load
          </button>
        </div>

        {result && !result.ok && (
          <div
            role="alert"
            className="rounded border border-[#ff6b6b]/60 bg-[#3a1919] p-2.5 text-xs text-[#ffd2d2]"
          >
            {result.error ?? 'Import failed.'}
          </div>
        )}

        {result && result.ok && convResult && (
          <div className="tm-sunken flex flex-col gap-2 p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-[#f0d27a]">
                Loaded {convResult.gameName} ({convResult.completed ? 'Completed' : 'Stopped early'}
                )
              </strong>
              <button type="button" onClick={close} className="tm-stone-key px-2.5 py-1 text-xs">
                Continue to Board
              </button>
            </div>
            <p className="m-0 text-[#c7d4e2]">{convResult.summary}</p>

            {convResult.stop && (
              <div className="rounded border border-[#fbba25]/50 bg-[#2e2614] p-2 text-[#ffe5a3]">
                <div>
                  <strong>Stopped:</strong> {convResult.stop.reason}
                </div>
                {convResult.stop.logLine && (
                  <div className="mt-0.5 font-mono text-[11px]">
                    Line: {convResult.stop.logLine}
                  </div>
                )}
                {convResult.stop.refusedMove && (
                  <div className="mt-0.5 font-mono text-[11px]">
                    Refused: {convResult.stop.refusedMove}
                  </div>
                )}
              </div>
            )}

            {convResult.scoreDifferences.length > 0 && (
              <div className="rounded border border-[#566f86] bg-[#14202c] p-2">
                <div className="mb-1 font-bold text-[#f0d27a]">Score Differences</div>
                <ul className="m-0 list-disc pl-4 text-[#d5e0ec]">
                  {convResult.scoreDifferences.map((diff) => (
                    <li key={diff.faction}>
                      {factionName(diff.faction)} ({diff.player}): Engine {diff.core} vs Site{' '}
                      {diff.site}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
