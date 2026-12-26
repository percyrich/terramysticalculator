import { downloadTextFile, readFileAsText } from './autosave';

/**
 * Minimal structural typing for the File System Access API so TypeScript compiles cleanly
 * across desktop Chromium/Edge, Safari, Firefox, and Node test environments.
 */
export interface FileSystemWritableFileStreamLike {
  write(data: string | Blob | BufferSource): Promise<void>;
  close(): Promise<void>;
}

export interface FileSystemFileHandleLike {
  readonly kind?: 'file';
  readonly name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<FileSystemWritableFileStreamLike>;
}

export interface FilePickerAcceptTypeLike {
  readonly description?: string;
  readonly accept: Readonly<Record<string, readonly string[]>>;
}

interface OpenFilePickerOptionsLike {
  readonly multiple?: boolean;
  readonly excludeAcceptAllOption?: boolean;
  readonly types?: readonly FilePickerAcceptTypeLike[];
}

interface SaveFilePickerOptionsLike {
  readonly suggestedName?: string;
  readonly excludeAcceptAllOption?: boolean;
  readonly types?: readonly FilePickerAcceptTypeLike[];
}

interface LaunchParamsLike {
  readonly files?: readonly FileSystemFileHandleLike[];
}

interface LaunchQueueLike {
  setConsumer(consumer: (launchParams: LaunchParamsLike) => void | Promise<void>): void;
}

interface FileSystemAccessWindow {
  showOpenFilePicker?: (
    options?: OpenFilePickerOptionsLike,
  ) => Promise<readonly FileSystemFileHandleLike[]>;
  showSaveFilePicker?: (options?: SaveFilePickerOptionsLike) => Promise<FileSystemFileHandleLike>;
  launchQueue?: LaunchQueueLike;
}

export interface OpenedLocalFile {
  readonly name: string;
  readonly text: string;
  readonly handle: FileSystemFileHandleLike | null;
}

export interface SavedLocalFile {
  readonly name: string;
  readonly handle: FileSystemFileHandleLike | null;
  readonly usedHandle: boolean;
}

export interface OpenLocalFileOptions {
  readonly accept?: string;
  readonly types?: readonly FilePickerAcceptTypeLike[];
}

export interface SaveLocalFileOptions {
  readonly suggestedName: string;
  readonly mimeType?: string;
  readonly types?: readonly FilePickerAcceptTypeLike[];
  readonly existingHandle?: FileSystemFileHandleLike | null;
}

export const TMCALC_FILE_TYPES: readonly FilePickerAcceptTypeLike[] = Object.freeze([
  {
    description: 'Terra Mystica Calculator save (.tmcalc)',
    accept: { 'application/json': ['.tmcalc'] },
  },
]);

export const TMMAP_FILE_TYPES: readonly FilePickerAcceptTypeLike[] = Object.freeze([
  {
    description: 'Terra Mystica custom map (.tmmap)',
    accept: { 'application/json': ['.tmmap'] },
  },
]);

export const ALL_GAME_FILE_TYPES: readonly FilePickerAcceptTypeLike[] = Object.freeze([
  {
    description: 'Terra Mystica saves, maps & exports (.tmcalc, .json, .tmmap)',
    accept: { 'application/json': ['.tmcalc', '.json', '.tmmap'] },
  },
]);

function fsaWindow(): FileSystemAccessWindow | null {
  if (typeof window === 'undefined') return null;
  return window as unknown as FileSystemAccessWindow;
}

export function supportsFileSystemAccess(): boolean {
  const win = fsaWindow();
  return (
    win !== null &&
    typeof win.showOpenFilePicker === 'function' &&
    typeof win.showSaveFilePicker === 'function'
  );
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function pickFileViaInput(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    input.style.opacity = '0';

    let settled = false;
    const finish = (file: File | null) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(file);
    };

    input.addEventListener('change', () => {
      finish(input.files?.[0] ?? null);
    });
    input.addEventListener('cancel', () => {
      finish(null);
    });

    document.body.append(input);
    input.click();
  });
}

/**
 * Opens a local file using the File System Access API (`showOpenFilePicker`) when available,
 * falling back cleanly to `<input type="file">` on Safari, Firefox, and iOS.
 * Returns `null` if the user cancels the dialog.
 */
export async function openLocalFile(
  options: OpenLocalFileOptions = {},
): Promise<OpenedLocalFile | null> {
  const win = fsaWindow();
  if (win !== null && typeof win.showOpenFilePicker === 'function') {
    try {
      const handles = await win.showOpenFilePicker({
        multiple: false,
        types: options.types ?? ALL_GAME_FILE_TYPES,
      });
      const handle = handles[0];
      if (!handle) return null;
      const file = await handle.getFile();
      const text = await readFileAsText(file);
      return { name: file.name || handle.name, text, handle };
    } catch (error) {
      if (isAbortError(error)) return null;
      // Fall through to <input type="file"> on unexpected browser restriction
    }
  }

  if (typeof document === 'undefined') return null;
  const file = await pickFileViaInput(options.accept ?? '.tmcalc,.json,.tmmap,application/json');
  if (!file) return null;
  const text = await readFileAsText(file);
  return { name: file.name, text, handle: null };
}

async function writeToHandle(handle: FileSystemFileHandleLike, contents: string): Promise<void> {
  const writable = await handle.createWritable();
  try {
    await writable.write(contents);
  } finally {
    await writable.close();
  }
}

/**
 * Saves text contents in-place when `existingHandle` is provided and writable,
 * otherwise prompts `showSaveFilePicker` when supported, or falls back to
 * `downloadTextFile` (with Safari-safe 1000ms deferred `URL.revokeObjectURL`).
 * Returns `null` if the user cancels a native save picker.
 */
export async function saveLocalFile(
  contents: string,
  options: SaveLocalFileOptions,
): Promise<SavedLocalFile | null> {
  if (options.existingHandle) {
    try {
      await writeToHandle(options.existingHandle, contents);
      return {
        name: options.existingHandle.name || options.suggestedName,
        handle: options.existingHandle,
        usedHandle: true,
      };
    } catch (error) {
      if (isAbortError(error)) return null;
      // Permission revoked or handle stale — fall through to Save As
    }
  }
  return saveAsLocalFile(contents, options);
}

/**
 * Always prompts "Save As" via `showSaveFilePicker` when supported, or falls back
 * to `downloadTextFile` on Safari/Firefox/iOS.
 */
export async function saveAsLocalFile(
  contents: string,
  options: Omit<SaveLocalFileOptions, 'existingHandle'>,
): Promise<SavedLocalFile | null> {
  const win = fsaWindow();
  if (win !== null && typeof win.showSaveFilePicker === 'function') {
    try {
      const handle = await win.showSaveFilePicker({
        suggestedName: options.suggestedName,
        types: options.types ?? TMCALC_FILE_TYPES,
      });
      await writeToHandle(handle, contents);
      return {
        name: handle.name || options.suggestedName,
        handle,
        usedHandle: true,
      };
    } catch (error) {
      if (isAbortError(error)) return null;
      // Fall through to Blob download if picker fails unexpectedly
    }
  }

  if (typeof document !== 'undefined') {
    downloadTextFile(options.suggestedName, contents, options.mimeType ?? 'application/json');
  }
  return { name: options.suggestedName, handle: null, usedHandle: false };
}

let storagePersistRequested = false;

/**
 * Requests durable storage (`navigator.storage.persist()`) once per session so the browser
 * avoids evicting IndexedDB autosaves under storage pressure. Safe no-op where unsupported.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (storagePersistRequested) return false;
  storagePersistRequested = true;
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.persist === 'function'
    ) {
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore storage persistence errors (e.g. private browsing / restricted origins)
  }
  return false;
}

/**
 * Registers a PWA `window.launchQueue` consumer for files opened via OS file associations
 * (`.tmcalc` / `.tmmap` configured in the Web App Manifest `file_handlers`).
 */
export function registerLaunchQueueConsumer(
  onFiles: (files: readonly OpenedLocalFile[]) => void,
): void {
  const win = fsaWindow();
  if (!win?.launchQueue || typeof win.launchQueue.setConsumer !== 'function') {
    return;
  }
  win.launchQueue.setConsumer(async (launchParams) => {
    const handles = launchParams.files;
    if (!handles || handles.length === 0) return;
    const opened: OpenedLocalFile[] = [];
    for (const handle of handles) {
      try {
        const file = await handle.getFile();
        const text = await readFileAsText(file);
        opened.push({ name: file.name || handle.name, text, handle });
      } catch {
        // Ignore unreadable launched handles
      }
    }
    if (opened.length > 0) {
      onFiles(opened);
    }
  });
}

export function defaultSaveFileName(): string {
  return `terra-mystica-${new Date().toISOString().slice(0, 10)}.tmcalc`;
}
