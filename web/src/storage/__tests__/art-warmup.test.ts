import { describe, expect, it, vi } from 'vitest';
import {
  shouldWarmArtCache,
  SVG_ART_CACHE_NAME,
  warmArtCache,
  type ArtCacheLike,
  type CacheStorageLike,
} from '@storage/art-warmup';

function createMemoryCacheStorage(initialUrls: readonly string[] = []): {
  storage: CacheStorageLike;
  entries: Map<string, Response>;
  putSpy: ReturnType<typeof vi.fn>;
} {
  const entries = new Map<string, Response>();
  for (const url of initialUrls) {
    entries.set(url, new Response('<svg/>', { status: 200 }));
  }
  const putSpy = vi.fn(async (req: RequestInfo | URL, res: Response) => {
    const key = typeof req === 'string' ? req : req instanceof URL ? req.href : req.url;
    entries.set(key, res);
  });
  const cache: ArtCacheLike = {
    match: async (req) => {
      const key = typeof req === 'string' ? req : req instanceof URL ? req.href : req.url;
      return entries.get(key);
    },
    put: putSpy,
  };
  return {
    storage: {
      open: vi.fn(async (name: string) => {
        expect(name).toBe(SVG_ART_CACHE_NAME);
        return cache;
      }),
    },
    entries,
    putSpy,
  };
}

describe('art-warmup', () => {
  it('respects offline, Data Saver, slow 2G networks, and missing Cache Storage', () => {
    const { storage } = createMemoryCacheStorage();

    expect(shouldWarmArtCache({ onLine: false }, storage)).toEqual({
      ok: false,
      reason: 'offline',
    });
    expect(shouldWarmArtCache({ onLine: true, connection: { saveData: true } }, storage)).toEqual({
      ok: false,
      reason: 'save-data',
    });
    expect(
      shouldWarmArtCache({ onLine: true, connection: { effectiveType: '2g' } }, storage),
    ).toEqual({
      ok: false,
      reason: 'slow-network',
    });
    expect(shouldWarmArtCache({ onLine: true }, null)).toEqual({
      ok: false,
      reason: 'no-cache-storage',
    });
    expect(
      shouldWarmArtCache({ onLine: true, connection: { effectiveType: '4g' } }, storage),
    ).toEqual({
      ok: true,
      reason: null,
    });
  });

  it('skips already-cached URLs and writes missing SVGs into Cache Storage when SW is not controlling', async () => {
    const urls = [
      'https://tmcalc.test/assets/portraits/witches.svg',
      'https://tmcalc.test/assets/portraits/halflings.svg',
      'https://tmcalc.test/assets/landscapes/witches.svg',
    ];
    const { storage, entries, putSpy } = createMemoryCacheStorage([urls[0]!]);
    const fetchFn = vi.fn(async () => new Response('<svg/>', { status: 200 }));

    const result = await warmArtCache(urls, {
      cachesApi: storage,
      fetchFn,
      navigatorObj: { onLine: true },
      batchSize: 2,
      yieldBetweenBatches: async () => {},
    });

    expect(result).toEqual({
      skippedReason: null,
      alreadyCached: 1,
      fetched: 2,
      failed: 0,
    });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(putSpy).toHaveBeenCalledTimes(2);
    expect(entries.size).toBe(3);
  });

  it('delegates cache storage writes to Workbox when a Service Worker controls the page', async () => {
    const urls = ['https://tmcalc.test/assets/portraits/darklings.svg'];
    const { storage, putSpy } = createMemoryCacheStorage();
    const fetchFn = vi.fn(async () => new Response('<svg/>', { status: 200 }));

    const result = await warmArtCache(urls, {
      cachesApi: storage,
      fetchFn,
      navigatorObj: { onLine: true, serviceWorker: { controller: {} } },
      yieldBetweenBatches: async () => {},
    });

    expect(result).toEqual({
      skippedReason: null,
      alreadyCached: 0,
      fetched: 1,
      failed: 0,
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(putSpy).not.toHaveBeenCalled();
  });

  it('handles HTTP errors, network rejections, and mid-run aborts cleanly', async () => {
    const urls = [
      'https://tmcalc.test/assets/portraits/auren.svg',
      'https://tmcalc.test/assets/portraits/giants.svg',
      'https://tmcalc.test/assets/portraits/nomads.svg',
    ];
    const { storage } = createMemoryCacheStorage();
    const controller = new AbortController();
    const fetchFn = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(new Response('not found', { status: 404 }))
      .mockRejectedValueOnce(new Error('network error'))
      .mockResolvedValueOnce(new Response('<svg/>', { status: 200 }));

    const result = await warmArtCache(urls, {
      cachesApi: storage,
      fetchFn,
      navigatorObj: { onLine: true },
      batchSize: 2,
      signal: controller.signal,
      yieldBetweenBatches: async () => {
        controller.abort();
      },
    });

    expect(result.failed).toBe(2);
    expect(result.fetched).toBe(0);
    // Third URL was skipped because the signal aborted between batches.
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});
