/**
 * Browser persistence for autosaves (IndexedDB) and `.tmcalc` / `.tmmap` / `.json` file I/O.
 * Designed for Safari on iOS as well as desktop browsers, with graceful fallback when IndexedDB
 * is unavailable (e.g. private browsing or non-browser test environments).
 */

const DB_NAME = 'terramysticalculator';
const DB_VERSION = 1;
const STORE_NAME = 'autosaves';
const LATEST_KEY = 'latest';

let persistentStorageAsked = false;

function ensurePersistentStorage(): void {
  if (persistentStorageAsked) return;
  persistentStorageAsked = true;
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.persist === 'function'
    ) {
      void navigator.storage.persist().catch(() => {});
    }
  } catch {
    // Ignore unsupported / restricted storage persistence requests
  }
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) {
    return Promise.resolve(null);
  }
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'SecurityError') {
        resolve(null);
        return;
      }
      reject(error instanceof Error ? error : new Error(String(error)));
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      const err = request.error;
      if (err instanceof DOMException && err.name === 'SecurityError') {
        resolve(null);
        return;
      }
      reject(err ?? new Error('Failed to open IndexedDB.'));
    };
  });
}

export async function saveAutosaveJson(json: string): Promise<void> {
  ensurePersistentStorage();
  const db = await openDatabase();
  if (!db) return;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(json, LATEST_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to write autosave.'));
      tx.onabort = () => reject(tx.error ?? new Error('Autosave transaction aborted.'));
    });
  } finally {
    db.close();
  }
}

export async function loadAutosaveJson(): Promise<string | null> {
  const db = await openDatabase();
  if (!db) return null;
  try {
    return await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(LATEST_KEY);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => reject(req.error ?? new Error('Failed to read autosave.'));
    });
  } finally {
    db.close();
  }
}

export async function clearAutosaveJson(): Promise<void> {
  const db = await openDatabase();
  if (!db) return;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(LATEST_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to clear autosave.'));
      tx.onabort = () => reject(tx.error ?? new Error('Clear autosave transaction aborted.'));
    });
  } finally {
    db.close();
  }
}

export function downloadTextFile(
  filename: string,
  contents: string,
  mimeType = 'application/json',
): void {
  const blob = new Blob([contents], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('Failed to read file.'));
    };
    reader.readAsText(file);
  });
}
