import { useEffect, useRef, useState } from 'react';
import { defaultHistoryStore, type HistoryStore } from '@store/index';
import { useRegisterSW } from 'virtual:pwa-register/react';

export interface PwaUpdateBannerProps {
  readonly historyStore?: HistoryStore;
}

const UPDATE_CHECK_MIN_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes

/**
 * Non-intrusive PWA update prompt (`registerType: 'prompt'`):
 * - Keeps the active tab's cached chunks intact while a new Service Worker waits.
 * - Checks for updates when returning to a long-lived tab (throttled to 30 min).
 * - Flushes IndexedDB autosave before activating the new Service Worker & reloading.
 */
export function PwaUpdateBanner({ historyStore = defaultHistoryStore }: PwaUpdateBannerProps) {
  const [updating, setUpdating] = useState(false);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const lastCheckAtRef = useRef<number>(0);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      registrationRef.current = registration;
      lastCheckAtRef.current = Date.now();
    },
  });

  // Check for new deployments when returning to an already-open tab or installed PWA.
  useEffect(() => {
    const checkForUpdate = () => {
      if (document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const registration = registrationRef.current;
      if (!registration) return;
      const now = Date.now();
      if (now - lastCheckAtRef.current < UPDATE_CHECK_MIN_INTERVAL_MS) return;
      lastCheckAtRef.current = now;
      void registration.update().catch(() => {});
    };

    document.addEventListener('visibilitychange', checkForUpdate);
    return () => {
      document.removeEventListener('visibilitychange', checkForUpdate);
    };
  }, []);

  // Safety net: if a lazy chunk ever fails to load after a deploy, flush autosave & reload.
  useEffect(() => {
    const onPreloadError = (event: Event) => {
      event.preventDefault();
      void historyStore.flushAutosave().finally(() => {
        if (needRefresh) {
          void updateServiceWorker(true);
        } else {
          window.location.reload();
        }
      });
    };

    window.addEventListener('vite:preloadError', onPreloadError);
    return () => {
      window.removeEventListener('vite:preloadError', onPreloadError);
    };
  }, [historyStore, needRefresh, updateServiceWorker]);

  if (!needRefresh) return null;

  const handleRefresh = () => {
    if (updating) return;
    setUpdating(true);
    void historyStore.flushAutosave().finally(() => {
      void updateServiceWorker(true);
    });
  };

  return (
    <aside
      role="status"
      aria-live="polite"
      aria-label="Application update available"
      className="tm-stone-frame fixed right-3 bottom-3 z-50 flex max-w-[min(22rem,calc(100vw-1.5rem))] items-center gap-3 px-3.5 py-2.5 shadow-xl"
      style={{
        bottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))',
        right: 'max(0.75rem, env(safe-area-inset-right, 0px))',
      }}
    >
      <div className="min-w-0 flex-1">
        <div className="text-xs font-bold text-[#f0d27a]">Update available</div>
        <div className="text-[11px] leading-snug text-[#c7d4e2]">
          Refresh to load the latest version. Your game is autosaved.
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => setNeedRefresh(false)}
          disabled={updating}
          className="tm-stone-key px-2 py-1 text-xs"
        >
          Later
        </button>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={updating}
          className="tm-stone-key tm-glow-yellow px-2.5 py-1 text-xs text-[#f0d27a]"
        >
          {updating ? 'Updating…' : 'Refresh'}
        </button>
      </div>
    </aside>
  );
}
