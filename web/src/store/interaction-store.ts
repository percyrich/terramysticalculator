import { useSyncExternalStore } from 'react';
import {
  customLayout,
  layoutHexCount,
  mapById,
  type Bridge,
  type CustomShape,
  type Faction,
  type LandscapeSide,
  type Terrain,
  type Track,
} from '@core/index';
import { inFlightKey, type InFlightResourceKind } from '@ui/anim-anchors';
import {
  DEFAULT_GAME_SETUP_DRAFT,
  type ActiveOverlay,
  type BookmarkletKind,
  type ChangelingReturnChoice,
  type CustomMapEditorState,
  type DragSession,
  type EmberFlowState,
  type GameSetupDraft,
  type PendingHexMenu,
  type SafeTakeOutChoice,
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

  // Special Landscapes
  readonly landscapeSidesShown: Readonly<Partial<Record<Faction, LandscapeSide>>>;
  readonly landscapePickerFaction: Faction | null;
  readonly witchesTownStepsChosen: boolean;

  // Fire & Ice + Fan Factions interactive states
  readonly lookWheelFaction: Faction | null;
  readonly shapeshiftTarget: Terrain | null;
  readonly changelingB: Terrain | null;
  readonly changelingReturnChoice: ChangelingReturnChoice | null;
  readonly djinniSwap: { readonly active: boolean; readonly firstTrack: Track | null };
  readonly goblinsChoosing: boolean;
  readonly architectsBridgeMoving: Bridge | null;
  readonly conspiratorsSwapReturn: number | null;
  readonly wyrmRiverFirst: number | null;
  readonly chashPowerAction: number | null;
  readonly emberFlow: EmberFlowState | null;
  readonly safeEditorOpen: boolean;
  readonly safeTakeOut: SafeTakeOutChoice | null;

  // Custom Map Editor (synced with TopPanelBar undo/redo & instructions)
  readonly customMapEditor: CustomMapEditorState;

  // Setup issue cycling index & animation in-flight deltas
  readonly setupIssueIndex: number;
  readonly inFlightResources: Readonly<Partial<Record<string, number>>>;
}

type Listener = () => void;

const DRAG_THRESHOLD_PX = 6;
const MAX_MAP_UNDO = 60;

function createInitialCustomMapEditor(): CustomMapEditorState {
  return Object.freeze({
    open: false,
    shape: 'ThirteenTop' as CustomShape,
    terrains: Object.freeze([...mapById('Original').hexTerrain]),
    undoStack: Object.freeze([]),
    redoStack: Object.freeze([]),
    fileName: null,
  });
}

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
    landscapeSidesShown: Object.freeze({}),
    landscapePickerFaction: null,
    witchesTownStepsChosen: false,
    lookWheelFaction: null,
    shapeshiftTarget: null,
    changelingB: null,
    changelingReturnChoice: null,
    djinniSwap: Object.freeze({ active: false, firstTrack: null }),
    goblinsChoosing: false,
    architectsBridgeMoving: null,
    conspiratorsSwapReturn: null,
    wyrmRiverFirst: null,
    chashPowerAction: null,
    emberFlow: null,
    safeEditorOpen: false,
    safeTakeOut: null,
    customMapEditor: createInitialCustomMapEditor(),
    setupIssueIndex: 0,
    inFlightResources: Object.freeze({}),
  });
}

/**
 * Zero-dependency reactive store for client-side UI interaction state:
 * tap-to-select, pointer drag-and-drop, hex menus, inspected player panel, overlays,
 * setup options draft, mobile tab, Special Landscapes, Fan Factions multi-step choices,
 * Custom Map Editor undo/redo, and in-flight animation resource offsets.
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

  // ---------- Selection & Drag ----------

  select(target: SelectionTarget | null): void {
    if (this.snapshot.selection === target) return;
    this.patch({
      selection: target,
      shapeshiftTarget: null,
      architectsBridgeMoving: null,
      conspiratorsSwapReturn: null,
      wyrmRiverFirst: null,
    });
  }

  clearSelection(): void {
    if (
      this.snapshot.selection === null &&
      this.snapshot.shapeshiftTarget === null &&
      this.snapshot.architectsBridgeMoving === null &&
      this.snapshot.conspiratorsSwapReturn === null &&
      this.snapshot.wyrmRiverFirst === null
    ) {
      return;
    }
    this.patch({
      selection: null,
      shapeshiftTarget: null,
      architectsBridgeMoving: null,
      conspiratorsSwapReturn: null,
      wyrmRiverFirst: null,
    });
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

  // ---------- Special Landscapes ----------

  flipLandscapeSide(faction: Faction): LandscapeSide {
    const current = this.snapshot.landscapeSidesShown[faction] ?? 'A';
    const next: LandscapeSide = current === 'A' ? 'B' : 'A';
    this.patch({
      landscapeSidesShown: Object.freeze({
        ...this.snapshot.landscapeSidesShown,
        [faction]: next,
      }),
    });
    return next;
  }

  setLandscapeSide(faction: Faction, side: LandscapeSide): void {
    if ((this.snapshot.landscapeSidesShown[faction] ?? 'A') === side) return;
    this.patch({
      landscapeSidesShown: Object.freeze({
        ...this.snapshot.landscapeSidesShown,
        [faction]: side,
      }),
    });
  }

  landscapeSideFor(faction: Faction): LandscapeSide {
    return this.snapshot.landscapeSidesShown[faction] ?? 'A';
  }

  openLandscapePicker(faction: Faction | null): void {
    if (this.snapshot.landscapePickerFaction === faction) return;
    this.patch({ landscapePickerFaction: faction });
  }

  setWitchesTownStepsChosen(chosen: boolean): void {
    if (this.snapshot.witchesTownStepsChosen === chosen) return;
    this.patch({ witchesTownStepsChosen: chosen });
  }

  // ---------- Fire & Ice + Fan Factions ----------

  setLookWheelFaction(faction: Faction | null): void {
    if (this.snapshot.lookWheelFaction === faction) return;
    this.patch({ lookWheelFaction: faction });
  }

  setShapeshiftTarget(terrain: Terrain | null): void {
    if (this.snapshot.shapeshiftTarget === terrain) return;
    this.patch({ shapeshiftTarget: terrain });
  }

  setChangelingB(terrain: Terrain | null): void {
    if (this.snapshot.changelingB === terrain) return;
    this.patch({ changelingB: terrain });
  }

  setChangelingReturnChoice(choice: ChangelingReturnChoice | null): void {
    this.patch({ changelingReturnChoice: choice ? Object.freeze({ ...choice }) : null });
  }

  setDjinniSwap(active: boolean, firstTrack: Track | null = null): void {
    this.patch({
      djinniSwap: Object.freeze({ active, firstTrack: active ? firstTrack : null }),
      goblinsChoosing: active ? false : this.snapshot.goblinsChoosing,
      selection: active ? null : this.snapshot.selection,
    });
  }

  setGoblinsChoosing(choosing: boolean): void {
    this.patch({
      goblinsChoosing: choosing,
      djinniSwap: choosing
        ? Object.freeze({ active: false, firstTrack: null })
        : this.snapshot.djinniSwap,
      selection: choosing ? null : this.snapshot.selection,
    });
  }

  setArchitectsBridgeMoving(bridge: Bridge | null): void {
    this.patch({ architectsBridgeMoving: bridge });
  }

  setConspiratorsSwapReturn(favorId: number | null): void {
    if (this.snapshot.conspiratorsSwapReturn === favorId) return;
    this.patch({ conspiratorsSwapReturn: favorId });
  }

  setWyrmRiverFirst(hex: number | null): void {
    if (this.snapshot.wyrmRiverFirst === hex) return;
    this.patch({ wyrmRiverFirst: hex });
  }

  setChashPowerAction(actionId: number | null): void {
    if (this.snapshot.chashPowerAction === actionId) return;
    this.patch({ chashPowerAction: actionId });
  }

  setEmberFlow(flow: EmberFlowState | null): void {
    this.patch({
      emberFlow: flow
        ? Object.freeze({
            ...flow,
            path: Object.freeze([...flow.path]),
          })
        : null,
    });
  }

  setSafeEditorOpen(open: boolean): void {
    if (this.snapshot.safeEditorOpen === open) return;
    this.patch({ safeEditorOpen: open });
  }

  setSafeTakeOut(choice: SafeTakeOutChoice | null): void {
    this.patch({ safeTakeOut: choice ? Object.freeze({ ...choice }) : null });
  }

  // ---------- Custom Map Editor ----------

  openCustomMapEditor(): void {
    if (this.snapshot.customMapEditor.open) return;
    this.patch({
      customMapEditor: Object.freeze({
        ...this.snapshot.customMapEditor,
        open: true,
      }),
    });
  }

  closeCustomMapEditor(): void {
    if (!this.snapshot.customMapEditor.open) return;
    this.patch({
      customMapEditor: Object.freeze({
        ...this.snapshot.customMapEditor,
        open: false,
      }),
    });
  }

  setCustomMapShape(shape: CustomShape): void {
    const cur = this.snapshot.customMapEditor;
    if (cur.shape === shape) return;
    const nextCount = layoutHexCount(customLayout(shape));
    const nextTerrains = Array.from({ length: nextCount }, (_, i) => cur.terrains[i] ?? 'River');
    this.patch({
      customMapEditor: Object.freeze({
        ...cur,
        shape,
        terrains: Object.freeze(nextTerrains),
        undoStack: Object.freeze([...cur.undoStack.slice(-(MAX_MAP_UNDO - 1)), cur.terrains]),
        redoStack: Object.freeze([]),
      }),
    });
  }

  /**
   * Paints a single hex (pushing to undo stack when `pushUndo` is true — pass `true` on pointerDown
   * and `false` on subsequent pointerMove events within the same brush stroke).
   */
  paintCustomMapHex(hex: number, terrain: Terrain, pushUndo: boolean): void {
    const cur = this.snapshot.customMapEditor;
    if (hex < 0 || hex >= cur.terrains.length || cur.terrains[hex] === terrain) return;
    const nextTerrains = cur.terrains.slice();
    nextTerrains[hex] = terrain;
    this.patch({
      customMapEditor: Object.freeze({
        ...cur,
        terrains: Object.freeze(nextTerrains),
        undoStack: pushUndo
          ? Object.freeze([...cur.undoStack.slice(-(MAX_MAP_UNDO - 1)), cur.terrains])
          : cur.undoStack,
        redoStack: Object.freeze([]),
      }),
    });
  }

  /**
   * Replaces the editor map (e.g. from loading a `.tmmap` file or reopening after undoing `ChooseCustomMap`).
   */
  replaceCustomMap(
    shape: CustomShape,
    terrains: readonly Terrain[],
    options?: {
      readonly open?: boolean;
      readonly fileName?: string | null;
      readonly pushUndo?: boolean;
    },
  ): void {
    const cur = this.snapshot.customMapEditor;
    const nextCount = layoutHexCount(customLayout(shape));
    const sized = Array.from({ length: nextCount }, (_, i) => terrains[i] ?? 'River');
    this.patch({
      customMapEditor: Object.freeze({
        open: options?.open ?? cur.open,
        shape,
        terrains: Object.freeze(sized),
        undoStack: options?.pushUndo
          ? Object.freeze([...cur.undoStack.slice(-(MAX_MAP_UNDO - 1)), cur.terrains])
          : Object.freeze([]),
        redoStack: Object.freeze([]),
        fileName: options?.fileName !== undefined ? options.fileName : cur.fileName,
      }),
    });
  }

  undoCustomMap(): boolean {
    const cur = this.snapshot.customMapEditor;
    if (!cur.open || cur.undoStack.length === 0) return false;
    const prev = cur.undoStack[cur.undoStack.length - 1]!;
    const prevShape: CustomShape =
      prev.length === layoutHexCount(customLayout('FourteenTop'))
        ? 'FourteenTop'
        : cur.shape === 'FourteenTop'
          ? 'ThirteenTop'
          : cur.shape;
    this.patch({
      customMapEditor: Object.freeze({
        ...cur,
        shape: prevShape,
        terrains: prev,
        undoStack: Object.freeze(cur.undoStack.slice(0, -1)),
        redoStack: Object.freeze([...cur.redoStack, cur.terrains]),
      }),
    });
    return true;
  }

  redoCustomMap(): boolean {
    const cur = this.snapshot.customMapEditor;
    if (!cur.open || cur.redoStack.length === 0) return false;
    const next = cur.redoStack[cur.redoStack.length - 1]!;
    const nextShape: CustomShape =
      next.length === layoutHexCount(customLayout('FourteenTop'))
        ? 'FourteenTop'
        : cur.shape === 'FourteenTop'
          ? 'ThirteenTop'
          : cur.shape;
    this.patch({
      customMapEditor: Object.freeze({
        ...cur,
        shape: nextShape,
        terrains: next,
        undoStack: Object.freeze([...cur.undoStack, cur.terrains]),
        redoStack: Object.freeze(cur.redoStack.slice(0, -1)),
      }),
    });
    return true;
  }

  // ---------- Setup issues & In-flight animations ----------

  advanceSetupIssueIndex(total: number): number {
    if (total <= 0) {
      if (this.snapshot.setupIssueIndex !== 0) this.patch({ setupIssueIndex: 0 });
      return 0;
    }
    const current = this.snapshot.setupIssueIndex % total;
    this.patch({ setupIssueIndex: current + 1 });
    return current;
  }

  adjustInFlight(faction: Faction, kind: InFlightResourceKind, delta: number): void {
    if (delta === 0) return;
    const key = inFlightKey(faction, kind);
    const prev = this.snapshot.inFlightResources[key] ?? 0;
    const next = prev + delta;
    const copy: Record<string, number> = {
      ...(this.snapshot.inFlightResources as Record<string, number>),
    };
    if (next === 0) {
      delete copy[key];
    } else {
      copy[key] = next;
    }
    this.patch({ inFlightResources: Object.freeze(copy) });
  }

  clearInFlight(): void {
    if (Object.keys(this.snapshot.inFlightResources).length === 0) return;
    this.patch({ inFlightResources: Object.freeze({}) });
  }

  /**
   * Clears transient pointer/menu/multi-step fan-faction states on every game move, undo, redo, or timeline jump.
   */
  clearTransient(): void {
    const s = this.snapshot;
    const needsClear =
      s.selection !== null ||
      s.drag !== null ||
      s.pendingHexMenu !== null ||
      s.witchesTownStepsChosen ||
      s.shapeshiftTarget !== null ||
      s.changelingReturnChoice !== null ||
      s.djinniSwap.active ||
      s.goblinsChoosing ||
      s.architectsBridgeMoving !== null ||
      s.conspiratorsSwapReturn !== null ||
      s.wyrmRiverFirst !== null ||
      s.chashPowerAction !== null ||
      s.emberFlow !== null ||
      s.landscapePickerFaction !== null;
    if (!needsClear) return;
    this.patch({
      selection: null,
      drag: null,
      pendingHexMenu: null,
      witchesTownStepsChosen: false,
      shapeshiftTarget: null,
      changelingReturnChoice: null,
      djinniSwap: Object.freeze({ active: false, firstTrack: null }),
      goblinsChoosing: false,
      architectsBridgeMoving: null,
      conspiratorsSwapReturn: null,
      wyrmRiverFirst: null,
      chashPowerAction: null,
      emberFlow: null,
      landscapePickerFaction: null,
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
