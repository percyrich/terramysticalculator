import {
  FAN_LANDSCAPE_SLUGS,
  LANDSCAPE_SLUGS,
  PORTRAIT_SLUGS,
  landscapeUrl,
  portraitUrl,
} from '@art/index';
import { useHistoryStore } from '@store/history-store';

export function App() {
  const { state } = useHistoryStore();

  return (
    <main className="tm-safe-shell flex min-h-dvh flex-col items-center justify-center gap-6">
      <header className="flex flex-col items-center gap-3 text-center">
        <img
          src={`${import.meta.env.BASE_URL}icons/tm-icon.svg`}
          alt="Terra Mysticalculator emblem"
          width={80}
          height={80}
          className="h-20 w-20 rounded-2xl border border-(--tm-border) bg-(--tm-surface) p-2"
        />
        <h1 className="text-2xl font-semibold tracking-tight text-(--tm-text)">
          Terra Mysticalculator
        </h1>
        <p className="max-w-md text-sm text-(--tm-muted)">
          Web scaffold ready — Phase: <code className="text-(--tm-accent)">{state.phase}</code> ·
          Mode: <code className="text-(--tm-accent)">{state.mode}</code>
        </p>
      </header>

      <section
        aria-label="Shared SVG asset pipeline verification"
        className="flex flex-wrap items-center justify-center gap-6 rounded-2xl border border-(--tm-border)/60 bg-(--tm-surface) px-6 py-4"
      >
        <figure className="flex flex-col items-center gap-2">
          <img
            src={portraitUrl('auren')}
            alt="Auren faction portrait"
            width={96}
            height={96}
            className="tm-subtle-pulse h-24 w-24"
          />
          <figcaption className="text-xs text-(--tm-muted)">
            {PORTRAIT_SLUGS.length} portraits synced
          </figcaption>
        </figure>

        <figure className="flex flex-col items-center gap-2">
          <img
            src={landscapeUrl('auren')}
            alt="Auren Tree of Serenity landscape"
            width={96}
            height={96}
            className="tm-subtle-pulse h-24 w-24 rounded-full bg-[#2f7d3b] p-1"
          />
          <figcaption className="text-xs text-(--tm-muted)">
            {LANDSCAPE_SLUGS.length} official + {FAN_LANDSCAPE_SLUGS.length} fan landscapes synced
          </figcaption>
        </figure>
      </section>

      <div className="tm-sr-only" aria-live="polite" />
    </main>
  );
}
