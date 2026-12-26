import { useEffect, useRef, useState } from 'react';
import { playSfxCue, setSfxEnabled, useSfxEnabled } from '@ui/audio/tabletop-sfx';

export interface TabletopControlsProps {
  readonly className?: string;
}

const WAKE_LOCK_STORAGE_KEY = 'tmcalc:wake-lock';

function supportsWakeLock(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'wakeLock' in navigator &&
    typeof navigator.wakeLock?.request === 'function'
  );
}

function readStoredWakeLock(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(WAKE_LOCK_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeStoredWakeLock(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WAKE_LOCK_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

/**
 * Compact tabletop ergonomics controls for `TopPanelBar`:
 * - Optional synthesized Web Audio SFX toggle (muted by default)
 * - Optional Screen Wake Lock toggle (hidden cleanly when unsupported)
 */
export function TabletopControls({ className = '' }: TabletopControlsProps) {
  const sfxEnabled = useSfxEnabled();
  const wakeLockAvailable = supportsWakeLock();
  const [wakeLockEnabled, setWakeLockEnabled] = useState<boolean>(() =>
    wakeLockAvailable ? readStoredWakeLock() : false,
  );
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    if (!wakeLockAvailable || !wakeLockEnabled) {
      if (sentinelRef.current !== null) {
        const toRelease = sentinelRef.current;
        sentinelRef.current = null;
        void toRelease.release().catch(() => undefined);
      }
      return;
    }

    let cancelled = false;

    const acquire = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      if (sentinelRef.current !== null && !sentinelRef.current.released) return;
      try {
        const sentinel = await navigator.wakeLock.request('screen');
        if (cancelled) {
          void sentinel.release().catch(() => undefined);
          return;
        }
        sentinelRef.current = sentinel;
      } catch {
        // Silently ignore rejections (e.g. battery saver or denied permission)
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void acquire();
      }
    };

    void acquire();
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (sentinelRef.current !== null) {
        const toRelease = sentinelRef.current;
        sentinelRef.current = null;
        void toRelease.release().catch(() => undefined);
      }
    };
  }, [wakeLockAvailable, wakeLockEnabled]);

  const handleToggleSfx = () => {
    const next = !sfxEnabled;
    setSfxEnabled(next);
    if (next) {
      playSfxCue('build');
    }
  };

  const handleToggleWakeLock = () => {
    const next = !wakeLockEnabled;
    setWakeLockEnabled(next);
    writeStoredWakeLock(next);
  };

  return (
    <div className={`inline-flex shrink-0 items-center gap-0.5 sm:gap-1 ${className}`}>
      <button
        type="button"
        onClick={handleToggleSfx}
        aria-label="Toggle tabletop sound effects"
        aria-pressed={sfxEnabled}
        title={sfxEnabled ? 'Mute tabletop sounds' : 'Enable tabletop sounds (muted)'}
        className={`tm-stone-key tm-toolbar-btn shrink-0 px-1.5 py-1 ${
          sfxEnabled ? 'text-amber-300' : 'text-slate-300/80'
        }`}
      >
        {sfxEnabled ? (
          <svg
            width={15}
            height={15}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" />
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
          </svg>
        ) : (
          <svg
            width={15}
            height={15}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" />
            <line x1="22" y1="9" x2="16" y2="15" />
            <line x1="16" y1="9" x2="22" y2="15" />
          </svg>
        )}
      </button>

      {wakeLockAvailable && (
        <button
          type="button"
          onClick={handleToggleWakeLock}
          aria-label="Keep screen awake"
          aria-pressed={wakeLockEnabled}
          title={wakeLockEnabled ? 'Keep screen awake (on)' : 'Keep screen awake (off)'}
          className={`tm-stone-key tm-toolbar-btn shrink-0 px-1.5 py-1 ${
            wakeLockEnabled ? 'text-amber-300' : 'text-slate-300/80'
          }`}
        >
          <svg
            width={18}
            height={18}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.7}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {/* Light rays on the left of the phone screen */}
            <g opacity={wakeLockEnabled ? 1 : 0.35}>
              <path d="M2.2 8.4 3.9 9.2" />
              <path d="M1.5 12h2.2" />
              <path d="M2.2 15.6 3.9 14.8" />
            </g>

            {/* Phone bezel */}
            <rect x="5.5" y="3" width="9" height="18" rx="2" />
            {wakeLockEnabled && (
              <rect
                x="7"
                y="5"
                width="6"
                height="11.5"
                rx="0.8"
                fill="currentColor"
                opacity="0.28"
                stroke="none"
              />
            )}
            <line x1="9" y1="18.5" x2="11" y2="18.5" />

            {/* Padlock on the right: locked when awake, unlocked when off */}
            <rect
              x="16.5"
              y="11.5"
              width="6"
              height="5.5"
              rx="1.1"
              fill={wakeLockEnabled ? 'currentColor' : 'none'}
            />
            {wakeLockEnabled ? (
              <path d="M17.8 11.5V9.3a1.7 1.7 0 0 1 3.4 0v2.2" />
            ) : (
              <path d="M17.8 11.5V9.1a1.7 1.7 0 0 1 3.3-0.5" />
            )}
          </svg>
        </button>
      )}
    </div>
  );
}
