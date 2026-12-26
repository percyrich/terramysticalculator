import { useEffect, useMemo, useState } from 'react';
import {
  buildShareUrl,
  defaultSaveFileName,
  encodeShareHash,
  hasAlternateBranches,
  type ShareEncodeResult,
} from '@storage/index';
import {
  defaultHistoryStore,
  defaultInteractionStore,
  useHistoryStore,
  useInteractionStore,
  type HistoryStore,
  type InteractionStore,
} from '@store/index';
import { ModalDialog } from './ModalDialog';

export interface ShareLinkDialogProps {
  readonly historyStore?: HistoryStore;
  readonly interactionStore?: InteractionStore;
}

const COMPACT_URL_THRESHOLD = 4000;

function fallbackCopyText(text: string): boolean {
  if (typeof document === 'undefined') return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  textarea.style.pointerEvents = 'none';
  document.body.appendChild(textarea);
  textarea.select();
  let ok: boolean;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  } finally {
    document.body.removeChild(textarea);
  }
  return ok;
}

function canShareNativeUrl(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

function buildSaveFile(json: string, activeFileName: string | null): File | null {
  if (typeof File === 'undefined') return null;
  const fileName = activeFileName ?? defaultSaveFileName();
  return new File([json], fileName, { type: 'application/json' });
}

function canShareSaveFile(file: File | null): boolean {
  if (!file || typeof navigator === 'undefined') return false;
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
    return false;
  }
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

/**
 * Share Game modal dialog:
 * - Generates a zero-backend `#g=v1.<base64url>` link via native `deflate-raw`.
 * - Live-updates link & size metrics when opened, when `history.revision` changes,
 *   or when the "Include alternate branches" toggle changes.
 * - Supports clipboard copy (with textarea fallback), Web Share API for the URL,
 *   and Web Share API for sharing the `.tmcalc` file when supported.
 */
export function ShareLinkDialog({
  historyStore = defaultHistoryStore,
  interactionStore = defaultInteractionStore,
}: ShareLinkDialogProps) {
  const history = useHistoryStore(historyStore);
  const interaction = useInteractionStore(interactionStore);
  const open = interaction.activeOverlay === 'share';

  const [includeBranches, setIncludeBranches] = useState(false);
  const [encoded, setEncoded] = useState<ShareEncodeResult | null>(null);
  const [encodeError, setEncodeError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const hasBranches = useMemo(() => {
    if (!open) return false;
    return hasAlternateBranches(historyStore.exportHistoryData());
    // Recompute when dialog opens or timeline changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, history.revision, historyStore]);

  const effectiveIncludeBranches = hasBranches && includeBranches;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const data = historyStore.exportHistoryData();
    void encodeShareHash(data, { includeBranches: effectiveIncludeBranches }).then(
      (result) => {
        if (!cancelled) {
          setEncodeError(null);
          setEncoded(result);
        }
      },
      (err: unknown) => {
        if (!cancelled) {
          const message = err instanceof Error ? err.message : String(err);
          setEncoded(null);
          setEncodeError(message);
        }
      },
    );

    return () => {
      cancelled = true;
    };
  }, [open, history.revision, effectiveIncludeBranches, historyStore]);

  const shareUrl = useMemo(() => {
    if (!encoded) return '';
    return buildShareUrl(encoded.hash);
  }, [encoded]);

  const supportsWebShare = canShareNativeUrl();

  const shareFileCandidate = useMemo(() => {
    if (!open || !supportsWebShare) return null;
    return buildSaveFile(historyStore.exportSaveJson(), history.activeFileName);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, supportsWebShare, history.revision, history.activeFileName, historyStore]);

  const supportsFileShare = useMemo(
    () => canShareSaveFile(shareFileCandidate),
    [shareFileCandidate],
  );

  const close = () => {
    setCopied(false);
    interactionStore.setOverlay('none');
  };

  const handleCopy = async () => {
    if (!shareUrl) return;
    let ok: boolean;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        ok = true;
      } catch {
        ok = fallbackCopyText(shareUrl);
      }
    } else {
      ok = fallbackCopyText(shareUrl);
    }

    if (ok) {
      setCopied(true);
      historyStore.showNote('Share link copied to clipboard.');
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      historyStore.showNote('Could not copy share link to clipboard.');
    }
  };

  const handleNativeShareLink = async () => {
    if (!shareUrl || !supportsWebShare) return;
    const moveCount = encoded?.moveCount ?? 0;
    const text =
      moveCount > 0
        ? `Terra Mystica game (${moveCount.toLocaleString()} ${moveCount === 1 ? 'move' : 'moves'})`
        : 'Terra Mystica game';
    try {
      await navigator.share({
        title: 'Terra Mystica Game',
        text,
        url: shareUrl,
      });
    } catch (err) {
      if (isAbortError(err)) return;
      const msg = err instanceof Error ? err.message : String(err);
      historyStore.showNote(`Could not share link: ${msg}`);
    }
  };

  const handleNativeShareFile = async () => {
    if (!shareFileCandidate || !supportsFileShare) return;
    try {
      await navigator.share({
        title: 'Terra Mystica Game',
        files: [shareFileCandidate],
      });
    } catch (err) {
      if (isAbortError(err)) return;
      const msg = err instanceof Error ? err.message : String(err);
      historyStore.showNote(`Could not share .tmcalc file: ${msg}`);
    }
  };

  const charCount = shareUrl.length;
  const isCompact = charCount > 0 && charCount <= COMPACT_URL_THRESHOLD;
  const isLong = charCount > COMPACT_URL_THRESHOLD;
  const lineLabel = encoded?.includesBranches ? 'all branches' : 'active line';

  return (
    <ModalDialog open={open} title="Share Game" onClose={close} widthClass="w-[min(94vw,34rem)]">
      <div className="flex flex-col gap-3 text-xs text-[#d5e0ec]">
        <p className="m-0 leading-relaxed text-[#b8c8d8]">
          Anyone with this link can open the exact game state in their browser — no server or
          account required.
        </p>

        {encodeError && (
          <div
            role="alert"
            className="rounded-md border border-rose-400/50 bg-rose-950/50 px-3 py-2 text-rose-200"
          >
            Could not generate share link: {encodeError}
          </div>
        )}

        {encoded && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#3f5567]/60 bg-[#15202b]/80 px-3 py-2">
            <span className="font-mono text-[11px] text-[#dce7f2]">
              {charCount.toLocaleString()} chars · {encoded.moveCount.toLocaleString()}{' '}
              {encoded.moveCount === 1 ? 'move' : 'moves'} · {lineLabel}
            </span>
            {isCompact && (
              <span className="rounded-full border border-emerald-400/40 bg-emerald-950/60 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                Compact
              </span>
            )}
            {isLong && (
              <span className="rounded-full border border-amber-400/50 bg-amber-950/60 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                Long link
              </span>
            )}
          </div>
        )}

        {isLong && (
          <p className="m-0 rounded-md border border-amber-400/35 bg-amber-950/35 px-3 py-2 text-[11px] leading-snug text-amber-200">
            This link is over {COMPACT_URL_THRESHOLD.toLocaleString()} characters. Some messaging
            apps may truncate very long URLs — consider unchecking alternate branches or sharing the{' '}
            <code>.tmcalc</code> file instead.
          </p>
        )}

        {hasBranches && (
          <label className="flex cursor-pointer items-center gap-2 select-none">
            <input
              type="checkbox"
              checked={includeBranches}
              onChange={(e) => setIncludeBranches(e.target.checked)}
              className="h-4 w-4 accent-[#f0d27a]"
            />
            <span className="text-xs text-[#e6eef6]">Include alternate branches</span>
          </label>
        )}

        <div className="flex flex-col gap-1">
          <label htmlFor="tm-share-url-input" className="text-[11px] font-semibold text-[#b8c8d8]">
            Shareable URL
          </label>
          <input
            id="tm-share-url-input"
            type="text"
            readOnly
            value={shareUrl}
            placeholder={encodeError ? '' : 'Generating link…'}
            aria-label="Shareable game URL"
            onFocus={(e) => e.currentTarget.select()}
            className="tm-sunken w-full px-2.5 py-2 font-mono text-[11px] text-[#f0d27a]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {supportsFileShare && (
            <button
              type="button"
              onClick={() => void handleNativeShareFile()}
              className="tm-stone-key px-3 py-1.5 text-xs"
            >
              Share .tmcalc File…
            </button>
          )}
          {supportsWebShare && (
            <button
              type="button"
              disabled={!shareUrl}
              onClick={() => void handleNativeShareLink()}
              className="tm-stone-key px-3 py-1.5 text-xs"
            >
              Share Link…
            </button>
          )}
          <button
            type="button"
            disabled={!shareUrl}
            onClick={() => void handleCopy()}
            className="tm-stone-key tm-glow-yellow px-3.5 py-1.5 text-xs text-[#f0d27a]"
          >
            {copied ? 'Copied!' : 'Copy Link'}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
