import { useEffect, useId, useRef, type PointerEvent, type ReactNode } from 'react';

export interface ModalDialogProps {
  readonly open: boolean;
  readonly title: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
  readonly headerExtra?: ReactNode;
  readonly widthClass?: string;
}

function isOutsideRect(rect: DOMRect, clientX: number, clientY: number): boolean {
  return clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom;
}

/**
 * Accessible native `<dialog>` wrapper using `showModal()`, `aria-labelledby`,
 * `closedby="any"`, and a Safari pointerdown/pointerup outside-rect light-dismiss fallback.
 */
export function ModalDialog({
  open,
  title,
  onClose,
  children,
  headerExtra,
  widthClass = 'w-[min(94vw,44rem)]',
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pointerDownOutsideRef = useRef(false);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!open) return null;

  const handlePointerDown = (event: PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    pointerDownOutsideRef.current = isOutsideRect(
      dialog.getBoundingClientRect(),
      event.clientX,
      event.clientY,
    );
  };

  const handlePointerUp = (event: PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (
      pointerDownOutsideRef.current &&
      isOutsideRect(dialog.getBoundingClientRect(), event.clientX, event.clientY)
    ) {
      pointerDownOutsideRef.current = false;
      onClose();
    } else {
      pointerDownOutsideRef.current = false;
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className={`tm-dialog ${widthClass}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      {...({ closedby: 'any' } as Record<string, unknown>)}
    >
      <div className="tm-stone-frame flex max-h-[88dvh] flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-[#3f5567]/70 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <h1 id={titleId} className="m-0 truncate text-base font-bold text-[#f2f6f9]">
              {title}
            </h1>
            {headerExtra}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="tm-stone-key px-2.5 py-1 text-xs"
            aria-label={`Close ${title}`}
          >
            Close
          </button>
        </div>
        <div className="tm-scroll-drawer flex-1 p-4">{children}</div>
      </div>
    </dialog>
  );
}
