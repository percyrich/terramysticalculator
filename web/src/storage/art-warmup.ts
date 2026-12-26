/**
 * Polite background warm-up for the shared SVG artwork cache (`tmcalc-svg-art-v1`).
 *
 * Keeps initial page load and PWA install lightweight (~1 MB precache) while
 * opportunistically populating all 93 portrait and landscape SVGs during browser idle
 * time so unviewed factions also render cleanly offline.
 */

/** Matches `workbox.runtimeCaching[].options.cacheName` in `web/vite.config.ts`. */
export const SVG_ART_CACHE_NAME = 'tmcalc-svg-art-v1';

const DEFAULT_START_DELAY_MS = 2500;
const DEFAULT_BATCH_SIZE = 3;
const DEFAULT_BATCH_PAUSE_MS = 120;

interface NetworkInformationLike {
  readonly saveData?: boolean;
  readonly effectiveType?: string;
}

interface NavigatorWithConnection {
  readonly onLine?: boolean;
  readonly connection?: NetworkInformationLike;
  readonly serviceWorker?: {
    readonly controller?: unknown;
    readonly ready?: Promise<unknown>;
  };
}

interface IdleWindowLike {
  requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number;
  cancelIdleCallback?: (handle: number) => void;
}

export interface ArtCacheLike {
  match(request: RequestInfo | URL): Promise<Response | undefined>;
  put(request: RequestInfo | URL, response: Response): Promise<void>;
}

export interface CacheStorageLike {
  open(cacheName: string): Promise<ArtCacheLike>;
}

export interface WarmArtCacheOptions {
  readonly cacheName?: string;
  readonly batchSize?: number;
  readonly batchPauseMs?: number;
  readonly signal?: AbortSignal;
  readonly cachesApi?: CacheStorageLike | null;
  readonly fetchFn?: (input: string, init?: RequestInit) => Promise<Response>;
  readonly navigatorObj?: NavigatorWithConnection;
  readonly yieldBetweenBatches?: () => Promise<void>;
}

export interface WarmArtCacheResult {
  readonly skippedReason: string | null;
  readonly alreadyCached: number;
  readonly fetched: number;
  readonly failed: number;
}

export interface ScheduleArtWarmupOptions {
  readonly startDelayMs?: number;
  readonly batchSize?: number;
  readonly batchPauseMs?: number;
}

/**
 * Checks whether background SVG cache warm-up should run on the current device/network.
 * Skips when offline, when Cache Storage is unavailable, or when the user enabled Data
 * Saver / is on a 2G cellular link.
 */
export function shouldWarmArtCache(
  navigatorObj: NavigatorWithConnection | undefined = typeof navigator !== 'undefined'
    ? (navigator as unknown as NavigatorWithConnection)
    : undefined,
  cachesApi: CacheStorageLike | null | undefined = typeof caches !== 'undefined' ? caches : null,
): { readonly ok: boolean; readonly reason: string | null } {
  if (!cachesApi || typeof cachesApi.open !== 'function') {
    return { ok: false, reason: 'no-cache-storage' };
  }
  if (navigatorObj?.onLine === false) {
    return { ok: false, reason: 'offline' };
  }
  const conn = navigatorObj?.connection;
  if (conn?.saveData) {
    return { ok: false, reason: 'save-data' };
  }
  if (conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '2g') {
    return { ok: false, reason: 'slow-network' };
  }
  return { ok: true, reason: null };
}

function waitForIdle(delayMs: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }

    let settled = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let idleId: number | null = null;
    const win = typeof window !== 'undefined' ? (window as unknown as IdleWindowLike) : null;

    const cleanup = () => {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      if (idleId !== null && win?.cancelIdleCallback) {
        win.cancelIdleCallback(idleId);
        idleId = null;
      }
      signal?.removeEventListener('abort', onAbort);
    };

    const done = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const onAbort = () => done();
    signal?.addEventListener('abort', onAbort, { once: true });

    timeoutId = setTimeout(() => {
      timeoutId = null;
      if (win?.requestIdleCallback) {
        idleId = win.requestIdleCallback(done, { timeout: 1500 });
      } else {
        done();
      }
    }, delayMs);
  });
}

function toAbsoluteUrl(url: string): string {
  if (typeof window === 'undefined' || typeof window.location === 'undefined') {
    return url;
  }
  try {
    return new URL(url, window.location.href).href;
  } catch {
    return url;
  }
}

/**
 * Fetches any uncached SVG URLs in small, low-priority idle batches into `tmcalc-svg-art-v1`.
 * When a Service Worker controls the page, fetches flow through Workbox's `CacheFirst` route
 * (keeping Workbox expiration metadata accurate); otherwise successful responses are written
 * directly to the cache so first-visit warm-ups also work offline immediately.
 */
export async function warmArtCache(
  urls: readonly string[],
  options: WarmArtCacheOptions = {},
): Promise<WarmArtCacheResult> {
  const nav =
    options.navigatorObj ??
    (typeof navigator !== 'undefined'
      ? (navigator as unknown as NavigatorWithConnection)
      : undefined);
  const cachesApi =
    options.cachesApi !== undefined
      ? options.cachesApi
      : typeof caches !== 'undefined'
        ? caches
        : null;
  const fetchFn = options.fetchFn ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null);

  const check = shouldWarmArtCache(nav, cachesApi);
  if (!check.ok || !cachesApi) {
    return { skippedReason: check.reason, alreadyCached: 0, fetched: 0, failed: 0 };
  }
  if (!fetchFn) {
    return { skippedReason: 'no-fetch', alreadyCached: 0, fetched: 0, failed: 0 };
  }

  const cacheName = options.cacheName ?? SVG_ART_CACHE_NAME;
  const batchSize = Math.max(1, options.batchSize ?? DEFAULT_BATCH_SIZE);
  const batchPauseMs = options.batchPauseMs ?? DEFAULT_BATCH_PAUSE_MS;
  const signal = options.signal;

  let cache: ArtCacheLike;
  try {
    cache = await cachesApi.open(cacheName);
  } catch {
    return { skippedReason: 'cache-open-failed', alreadyCached: 0, fetched: 0, failed: 0 };
  }

  // Filter out URLs already present in Cache Storage so repeat visits do zero network work.
  let alreadyCached = 0;
  const missing: string[] = [];
  for (const rawUrl of urls) {
    if (signal?.aborted) {
      return { skippedReason: 'aborted', alreadyCached, fetched: 0, failed: 0 };
    }
    const url = toAbsoluteUrl(rawUrl);
    try {
      const hit = await cache.match(url);
      if (hit) {
        alreadyCached += 1;
      } else {
        missing.push(url);
      }
    } catch {
      missing.push(url);
    }
  }

  let fetched = 0;
  let failed = 0;

  for (let i = 0; i < missing.length; i += batchSize) {
    if (signal?.aborted || nav?.onLine === false) {
      break;
    }

    const batch = missing.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (url) => {
        if (signal?.aborted) return;
        try {
          const swControlled = Boolean(nav?.serviceWorker?.controller);
          const init: RequestInit & { priority?: 'low' | 'high' | 'auto' } = {
            credentials: 'same-origin',
            priority: 'low',
            signal,
          };
          const response = await fetchFn(url, init);
          if (!response.ok) {
            failed += 1;
            return;
          }
          // When Workbox controls the page, its CacheFirst route caches the response automatically.
          // When not yet controlled (e.g. first page load before claim), write directly so offline works.
          if (!swControlled) {
            await cache.put(url, response.clone());
          }
          fetched += 1;
        } catch {
          failed += 1;
        }
      }),
    );

    if (i + batchSize < missing.length && !signal?.aborted) {
      if (options.yieldBetweenBatches) {
        await options.yieldBetweenBatches();
      } else {
        await waitForIdle(batchPauseMs, signal);
      }
    }
  }

  return { skippedReason: null, alreadyCached, fetched, failed };
}

/**
 * Schedules a non-blocking background warm-up after the page finishes loading and the main
 * thread becomes idle. Returns a cleanup function that aborts any pending work.
 */
export function scheduleArtCacheWarmup(
  urls: readonly string[],
  options: ScheduleArtWarmupOptions = {},
): () => void {
  if (typeof window === 'undefined' || urls.length === 0) {
    return () => {};
  }

  const controller = new AbortController();
  const startDelayMs = options.startDelayMs ?? DEFAULT_START_DELAY_MS;

  const start = () => {
    void (async () => {
      await waitForIdle(startDelayMs, controller.signal);
      if (controller.signal.aborted) return;

      // Give the PWA Service Worker a brief chance to finish installing/claiming before fetching.
      if (typeof navigator !== 'undefined' && navigator.serviceWorker?.ready) {
        await Promise.race([
          navigator.serviceWorker.ready.catch(() => undefined),
          waitForIdle(1500, controller.signal),
        ]);
      }
      if (controller.signal.aborted) return;

      await warmArtCache(urls, {
        batchSize: options.batchSize,
        batchPauseMs: options.batchPauseMs,
        signal: controller.signal,
      });
    })();
  };

  if (typeof document !== 'undefined' && document.readyState === 'complete') {
    start();
  } else {
    window.addEventListener('load', start, { once: true });
  }

  return () => {
    window.removeEventListener('load', start);
    controller.abort();
  };
}
