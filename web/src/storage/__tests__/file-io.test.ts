import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  defaultSaveFileName,
  openLocalFile,
  registerLaunchQueueConsumer,
  saveAsLocalFile,
  saveLocalFile,
  supportsFileSystemAccess,
  TMCALC_FILE_TYPES,
  type FileSystemFileHandleLike,
  type OpenedLocalFile,
} from '../file-io';

type MockWindow = {
  showOpenFilePicker?: ReturnType<typeof vi.fn>;
  showSaveFilePicker?: ReturnType<typeof vi.fn>;
  launchQueue?: { setConsumer: ReturnType<typeof vi.fn> };
};

function makeFakeHandle(
  name: string,
  initialText = '',
): {
  handle: FileSystemFileHandleLike;
  written: string[];
  closed: { count: number };
} {
  const written: string[] = [];
  const closed = { count: 0 };
  const handle: FileSystemFileHandleLike = {
    kind: 'file',
    name,
    getFile: async () =>
      ({
        name,
        text: async () => initialText,
      }) as unknown as File,
    createWritable: async () => ({
      write: async (data) => {
        written.push(typeof data === 'string' ? data : String(data));
      },
      close: async () => {
        closed.count += 1;
      },
    }),
  };
  return { handle, written, closed };
}

describe('file-io', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('generates a dated default .tmcalc save filename', () => {
    const name = defaultSaveFileName();
    expect(name).toMatch(/^terra-mystica-\d{4}-\d{2}-\d{2}\.tmcalc$/);
  });

  it('detects File System Access API support from window pickers', () => {
    vi.stubGlobal('window', {} as MockWindow);
    expect(supportsFileSystemAccess()).toBe(false);

    vi.stubGlobal('window', {
      showOpenFilePicker: vi.fn(),
      showSaveFilePicker: vi.fn(),
    } as MockWindow);
    expect(supportsFileSystemAccess()).toBe(true);
  });

  it('saves in-place using an existing FileSystemFileHandle without opening a picker', async () => {
    const showSaveFilePicker = vi.fn();
    vi.stubGlobal('window', { showSaveFilePicker } as MockWindow);

    const { handle, written, closed } = makeFakeHandle('round3.tmcalc');
    const saved = await saveLocalFile('{"v":2}', {
      suggestedName: 'fallback.tmcalc',
      types: TMCALC_FILE_TYPES,
      existingHandle: handle,
    });

    expect(saved).toEqual({ name: 'round3.tmcalc', handle, usedHandle: true });
    expect(written).toEqual(['{"v":2}']);
    expect(closed.count).toBe(1);
    expect(showSaveFilePicker).not.toHaveBeenCalled();
  });

  it('returns null when user cancels Save As picker with AbortError', async () => {
    const showSaveFilePicker = vi
      .fn()
      .mockRejectedValue(new DOMException('User cancelled', 'AbortError'));
    vi.stubGlobal('window', { showSaveFilePicker } as MockWindow);

    const saved = await saveAsLocalFile('{"v":2}', {
      suggestedName: 'game.tmcalc',
      types: TMCALC_FILE_TYPES,
    });

    expect(saved).toBeNull();
  });

  it('falls back to Save As picker when existing handle write fails', async () => {
    const brokenHandle: FileSystemFileHandleLike = {
      kind: 'file',
      name: 'stale.tmcalc',
      getFile: async () => ({ name: 'stale.tmcalc', text: async () => '' }) as unknown as File,
      createWritable: async () => {
        throw new Error('Permission revoked');
      },
    };
    const replacement = makeFakeHandle('fresh.tmcalc');
    const showSaveFilePicker = vi.fn().mockResolvedValue(replacement.handle);
    vi.stubGlobal('window', { showSaveFilePicker } as MockWindow);

    const saved = await saveLocalFile('{"ok":true}', {
      suggestedName: 'fresh.tmcalc',
      existingHandle: brokenHandle,
    });

    expect(showSaveFilePicker).toHaveBeenCalledOnce();
    expect(saved?.name).toBe('fresh.tmcalc');
    expect(saved?.usedHandle).toBe(true);
    expect(replacement.written).toEqual(['{"ok":true}']);
  });

  it('opens a local file via showOpenFilePicker and returns its handle and text', async () => {
    const fake = makeFakeHandle('sample.tmcalc', '{"version":2}');
    const showOpenFilePicker = vi.fn().mockResolvedValue([fake.handle]);
    vi.stubGlobal('window', { showOpenFilePicker } as MockWindow);

    const opened = await openLocalFile();
    expect(opened).toEqual({
      name: 'sample.tmcalc',
      text: '{"version":2}',
      handle: fake.handle,
    });
  });

  it('registers a PWA launchQueue consumer and forwards opened files', async () => {
    let consumer:
      ((params: { files?: readonly FileSystemFileHandleLike[] }) => Promise<void>) | null = null;
    const setConsumer = vi.fn((fn) => {
      consumer = fn;
    });
    vi.stubGlobal('window', { launchQueue: { setConsumer } } as MockWindow);

    const received: OpenedLocalFile[] = [];
    registerLaunchQueueConsumer((files) => {
      received.push(...files);
    });

    expect(setConsumer).toHaveBeenCalledOnce();
    const fake = makeFakeHandle('launched.tmcalc', '{"launched":true}');
    await consumer!({ files: [fake.handle] });

    expect(received).toHaveLength(1);
    expect(received[0]?.name).toBe('launched.tmcalc');
    expect(received[0]?.text).toBe('{"launched":true}');
    expect(received[0]?.handle).toBe(fake.handle);
  });
});
