import { useSyncExternalStore } from 'react';
import type { Faction } from '@core/index';
import {
  DEFAULT_GAME_SETUP_DRAFT,
  type ActiveOverlay,
  type BookmarkletKind,
  type DragSession,
  type GameSetupDraft,
  type PendingHexMenu,
  type SelectionTarget,
} from '@ui/contracts';

export type MobileTab = 'board' | 'players';

export interface InteractionSnapshot {
  readonly selection: SelectionTarget | null;
  readonly drag: DragSession | null;
  readonly pendingHexMenu: PendingHexMenu | null;
  readonly inspectedFaction: Faction | null;
  readonly priestZonesExpanded: boolean;
  readonly activeOverlay: ActiveOverlay;
  readonly bookmarkletKind: BookmarkletKind;
  readonly setupDraft: GameSetupDraft;
  readonly mobileTab: MobileTab;
  readonly endgameDismissed: boolean;
}

type Listener = () => void;

const DRAG_THRESHOLD_PX = 6;

function createInitialInteractionSnapshot(): InteractionSnapshot {
  return Object.freeze({
    selection: null,
    drag: null,
    pendingHexMenu: null,
    inspectedFaction: null,
    priestZonesExpanded: false,
    activeOverlay: 'none',
    bookmarkletKind: 'bga',
    setupDraft: DEFAULT_GAME_SETUP_DRAFT,
    mobileTab: 'board',
    endgameDismissed: false,
  });
}

/**
 * Zero-dependency reactive store for client-side UI interaction state (tap-to-select, pointer
 * drag-and-drop, hex menus, inspected player panel, overlays, setup options draft, and mobile tab).
 */
export class InteractionStore {
  private readonly listeners = new Set<Listener>();
  private snapshot: InteractionSnapshot = createInitialInteractionSnapshot();

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): InteractionSnapshot => this.snapshot;

  select(target: SelectionTarget | null): void {
    if (this.snapshot.selection === target) return;
    this.patch({ selection: target });
  }

  clearSelection(): void {
    if (this.snapshot.selection === null) return;
    this.patch({ selection: null });
  }

  startDrag(drag: DragSession): void {
    this.patch({ drag });
  }

  moveDrag(x: number, y: number, isDragging?: boolean): void {
    const current = this.snapshot.drag;
    if (current === null) return;
    const dx = x - current.startX;
    const dy = y - current.startY;
    const dragging = isDragging ?? (current.isDragging || Math.hypot(dx, dy) > DRAG_THRESHOLD_PX);
    if (current.x === x && current.y === y && current.isDragging === dragging) return;
    this.patch({
      drag: Object.freeze({
        ...current,
        x,
        y,
        isDragging: dragging,
      }),
    });
  }

  endDrag(): void {
    if (this.snapshot.drag === null) return;
    this.patch({ drag: null });
  }

  openHexMenu(hex: number, kind: PendingHexMenu['kind']): void {
    const cur = this.snapshot.pendingHexMenu;
    if (cur !== null && cur.hex === hex && cur.kind === kind) return;
    this.patch({ pendingHexMenu: Object.freeze({ hex, kind }) });
  }

  closeHexMenu(): void {
    if (this.snapshot.pendingHexMenu === null) return;
    this.patch({ pendingHexMenu: null });
  }

  inspectFaction(faction: Faction | null): void {
    if (this.snapshot.inspectedFaction === faction) return;
    this.patch({ inspectedFaction: faction });
  }

  setPriestZonesExpanded(open: boolean): void {
    if (this.snapshot.priestZonesExpanded === open) return;
    this.patch({ priestZonesExpanded: open });
  }

  setOverlay(overlay: ActiveOverlay): void {
    if (this.snapshot.activeOverlay === overlay) return;
    this.patch({ activeOverlay: overlay });
  }

  openBookmarklet(kind: BookmarkletKind): void {
    if (this.snapshot.activeOverlay === 'bookmarklet' && this.snapshot.bookmarkletKind === kind) {
      return;
    }
    this.patch({ activeOverlay: 'bookmarklet', bookmarkletKind: kind });
  }

  updateSetupDraft(patch: Partial<GameSetupDraft>): void {
    const nextDraft: GameSetupDraft = Object.freeze({
      ...this.snapshot.setupDraft,
      ...patch,
    });
    this.patch({ setupDraft: nextDraft });
  }

  setMobileTab(tab: MobileTab): void {
    if (this.snapshot.mobileTab === tab) return;
    this.patch({ mobileTab: tab });
  }

  setEndgameDismissed(dismissed: boolean): void {
    if (this.snapshot.endgameDismissed === dismissed) return;
    this.patch({ endgameDismissed: dismissed });
  }

  /**
   * Clears transient pointer/menu state on every game move, undo, redo, or timeline jump.
   */
  clearTransient(): void {
    if (
      this.snapshot.selection === null &&
      this.snapshot.drag === null &&
      this.snapshot.pendingHexMenu === null
    ) {
      return;
    }
    this.patch({
      selection: null,
      drag: null,
      pendingHexMenu: null,
    });
  }

  reset(): void {
    this.snapshot = createInitialInteractionSnapshot();
    this.notify();
  }

  private patch(partial: Partial<InteractionSnapshot>): void {
    this.snapshot = Object.freeze({
      ...this.snapshot,
      ...partial,
    });
    this.notify();
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const defaultInteractionStore = new InteractionStore();

export function useInteractionStore(
  store: InteractionStore = defaultInteractionStore,
): InteractionSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
