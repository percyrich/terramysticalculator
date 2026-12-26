import { useCallback, useEffect, useRef, useState } from 'react';
import { mapFileFromJson } from '@core/index';
import {
  readFileAsText,
  registerLaunchQueueConsumer,
  type FileSystemFileHandleLike,
  type OpenedLocalFile,
} from '@storage/index';
import {
  defaultHistoryStore,
  defaultInteractionStore,
  type HistoryStore,
  type InteractionStore,
} from '@store/index';

export interface GlobalFileDropHandlerProps {
  readonly historyStore?: HistoryStore;
  readonly interactionStore?: InteractionStore;
}

interface DataTransferItemWithHandle extends DataTransferItem {
  getAsFileSystemHandle?: () => Promise<FileSystemFileHandleLike | { kind?: string } | null>;
}

function hasDraggedFiles(dt: DataTransfer | null): boolean {
  if (!dt) return false;
  return Array.from(dt.types).includes('Files');
}

function isFileHandleLike(value: unknown): value is FileSystemFileHandleLike {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<FileSystemFileHandleLike>;
  return (
    candidate.kind === 'file' &&
    typeof candidate.getFile === 'function' &&
    typeof candidate.createWritable === 'function'
  );
}

/**
 * Handles desktop file drag-and-drop (`.tmcalc`, `.tmmap`, `.json`) across the entire window
 * and PWA `window.launchQueue` OS file launches, preserving `FileSystemFileHandle` when
 * available so subsequent `Ctrl+S` saves in-place.
 */
export function GlobalFileDropHandler({
  historyStore = defaultHistoryStore,
  interactionStore = defaultInteractionStore,
}: GlobalFileDropHandlerProps) {
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const dragDepthRef = useRef(0);

  const openFilePayload = useCallback(
    async (opened: OpenedLocalFile) => {
      const lowerName = opened.name.toLowerCase();

      if (lowerName.endsWith('.tmmap')) {
        const loaded = mapFileFromJson(opened.text);
        if (loaded.map === null) {
          historyStore.showNote(loaded.error ?? `Could not read ${opened.name}.`);
          return;
        }
        if (historyStore.getSnapshot().state.phase === 'ChoosingMap') {
          interactionStore.replaceCustomMap(loaded.shape, loaded.map.hexTerrain, {
            open: true,
            fileName: opened.name,
            pushUndo: true,
          });
          interactionStore.setOverlay('none');
          historyStore.showNote(`Loaded map ${opened.name}`);
        } else {
          historyStore.showNote('Start a new game and choose Custom Map to load a .tmmap file.');
        }
        return;
      }

      const isTmcalc = lowerName.endsWith('.tmcalc');
      const imported = await historyStore.importGameJson(opened.text, {
        handle: isTmcalc ? opened.handle : null,
        fileName: isTmcalc ? opened.name : null,
      });
      if (!imported.ok) {
        historyStore.showNote(imported.error ?? `Could not open ${opened.name}.`);
        return;
      }

      interactionStore.clearTransient();
      const conv = imported.outcome?.result ?? null;
      if (conv !== null && (!conv.completed || conv.scoreDifferences.length > 0)) {
        historyStore.showNote(
          `${conv.gameName}: ${conv.completed ? 'score differences found' : 'stopped early'}`,
        );
        interactionStore.setOverlay('import');
      } else {
        if (
          historyStore.getSnapshot().state.phase !== 'Finished' &&
          interactionStore.getSnapshot().activeOverlay !== 'endgame'
        ) {
          interactionStore.setOverlay('none');
        }
        if (historyStore.getSnapshot().note === null) {
          historyStore.showNote(`Loaded ${opened.name}`);
        }
      }
    },
    [historyStore, interactionStore],
  );

  // PWA file_handlers launchQueue consumer
  useEffect(() => {
    registerLaunchQueueConsumer((files) => {
      const first = files[0];
      if (first) {
        void openFilePayload(first);
      }
    });
  }, [openFilePayload]);

  // Global window drag-and-drop listeners
  useEffect(() => {
    const onDragEnter = (event: DragEvent) => {
      if (!hasDraggedFiles(event.dataTransfer)) return;
      event.preventDefault();
      dragDepthRef.current += 1;
      setIsDraggingFiles(true);
    };

    const onDragOver = (event: DragEvent) => {
      if (!hasDraggedFiles(event.dataTransfer)) return;
      event.preventDefault();
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'copy';
      }
    };

    const onDragLeave = (event: DragEvent) => {
      if (!hasDraggedFiles(event.dataTransfer)) return;
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) {
        setIsDraggingFiles(false);
      }
    };

    const onDrop = (event: DragEvent) => {
      dragDepthRef.current = 0;
      setIsDraggingFiles(false);
      if (!hasDraggedFiles(event.dataTransfer)) return;
      event.preventDefault();

      // Capture DataTransfer items synchronously before awaiting async handle/file reads
      const items = Array.from(event.dataTransfer?.items ?? []);
      const fileItem = items.find((item) => item.kind === 'file') as
        DataTransferItemWithHandle | undefined;
      const handlePromise =
        typeof fileItem?.getAsFileSystemHandle === 'function'
          ? fileItem.getAsFileSystemHandle().catch(() => null)
          : null;
      const fallbackFile = fileItem?.getAsFile() ?? event.dataTransfer?.files?.[0] ?? null;

      if (!handlePromise && !fallbackFile) return;

      void (async () => {
        try {
          const maybeHandle = handlePromise ? await handlePromise : null;
          if (isFileHandleLike(maybeHandle)) {
            const file = await maybeHandle.getFile();
            const text = await readFileAsText(file);
            await openFilePayload({
              name: file.name || maybeHandle.name,
              text,
              handle: maybeHandle,
            });
            return;
          }
          if (fallbackFile) {
            const text = await readFileAsText(fallbackFile);
            await openFilePayload({
              name: fallbackFile.name,
              text,
              handle: null,
            });
          }
        } catch {
          historyStore.showNote('Could not read the dropped file.');
        }
      })();
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [historyStore, openFilePayload]);

  if (!isDraggingFiles) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-6 backdrop-blur-[1px]"
    >
      <div className="tm-stone-frame flex max-w-md flex-col items-center gap-2 border-2 border-dashed border-amber-300/90 px-8 py-6 text-center shadow-2xl">
        <div className="text-base font-extrabold text-amber-200">Drop file to open</div>
        <div className="text-xs text-slate-200">
          Supports <code>.tmcalc</code> saves, <code>.tmmap</code> custom maps, and BGA/Snellman{' '}
          <code>.json</code> exports
        </div>
      </div>
    </div>
  );
}
