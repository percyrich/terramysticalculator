import { useEffect, useMemo, useRef, useState } from 'react';
import {
  HEX_OUTLINE,
  hexCenter,
  hexPointsString,
  layoutSvgBounds,
  TERRAIN_COLORS,
  UI_STONE_DARK,
  UI_STONE_LIGHT,
} from '@art/index';
import {
  CUSTOM_SHAPES,
  customLayout,
  layoutHexCount,
  mapById,
  mapFileFromJson,
  mapFileToJson,
  mapName,
  mapRows,
  mapShortfall,
  PREMADE_MAPS,
  TERRAIN_WHEEL,
  type CustomShape,
  type MapDefinition,
  type MapId,
  type Terrain,
} from '@core/index';
import { openLocalFile, saveAsLocalFile, TMMAP_FILE_TYPES } from '@storage/index';
import { defaultHistoryStore, defaultInteractionStore, useInteractionStore } from '@store/index';
import { animAnchorHex, animAnchorSetupMap } from '@ui/anim-anchors';

export interface MapSelectScreenProps {
  readonly className?: string;
}

const MINI_RADIUS = 16;
const EDITOR_RADIUS = 24;
const BRUSH_TERRAINS: readonly Terrain[] = [...TERRAIN_WHEEL, 'River'];

function MiniMapSvg({ mapDef }: { readonly mapDef: MapDefinition }) {
  const count = layoutHexCount(mapDef.layout);
  const bounds = useMemo(() => layoutSvgBounds(mapDef.layout, MINI_RADIUS, 4), [mapDef.layout]);

  return (
    <svg viewBox={bounds.viewBox} className="h-auto w-full" aria-hidden="true">
      {Array.from({ length: count }, (_, hex) => {
        const c = hexCenter(mapDef.layout, hex, MINI_RADIUS);
        const terrain = mapDef.hexTerrain[hex]!;
        return (
          <polygon
            key={hex}
            points={hexPointsString(c.x, c.y, MINI_RADIUS)}
            fill={TERRAIN_COLORS[terrain]}
            stroke={terrain === 'River' ? TERRAIN_COLORS.River : HEX_OUTLINE}
            strokeWidth={terrain === 'River' ? 0.6 : 1.4}
            strokeLinejoin="round"
          />
        );
      })}
    </svg>
  );
}

export function MapSelectScreen({ className = '' }: MapSelectScreenProps) {
  const { customMapEditor } = useInteractionStore();
  const { open: customOpen, shape, terrains, undoStack, redoStack, fileName } = customMapEditor;

  const [brush, setBrush] = useState<Terrain>('River');
  const [importError, setImportError] = useState<string | null>(null);

  const paintingRef = useRef<{ active: boolean; pointerId: number | null; pushedUndo: boolean }>({
    active: false,
    pointerId: null,
    pushedUndo: false,
  });

  const layout = useMemo(() => customLayout(shape), [shape]);
  const editorBounds = useMemo(() => layoutSvgBounds(layout, EDITOR_RADIUS, 6), [layout]);
  const hexCount = layoutHexCount(layout);

  // Stop brush stroke when pointer is released anywhere
  useEffect(() => {
    const endStroke = (e: PointerEvent) => {
      if (paintingRef.current.active && paintingRef.current.pointerId === e.pointerId) {
        paintingRef.current = { active: false, pointerId: null, pushedUndo: false };
      }
    };
    window.addEventListener('pointerup', endStroke);
    window.addEventListener('pointercancel', endStroke);
    return () => {
      window.removeEventListener('pointerup', endStroke);
      window.removeEventListener('pointercancel', endStroke);
    };
  }, []);

  const paintHexInStroke = (hex: number) => {
    const cur = defaultInteractionStore.getSnapshot().customMapEditor;
    if (hex < 0 || hex >= cur.terrains.length || cur.terrains[hex] === brush) return;
    const shouldPush = !paintingRef.current.pushedUndo;
    defaultInteractionStore.paintCustomMapHex(hex, brush, shouldPush);
    if (shouldPush) {
      paintingRef.current.pushedUndo = true;
    }
  };

  const handleShapeChange = (nextShape: CustomShape) => {
    defaultInteractionStore.setCustomMapShape(nextShape);
  };

  const handlePickPremade = (id: MapId) => {
    defaultInteractionStore.closeCustomMapEditor();
    defaultHistoryStore.dispatch({ $type: 'ChooseMap', map: id });
    defaultInteractionStore.clearTransient();
  };

  const shortfall = useMemo(() => mapShortfall(terrains.slice(0, hexCount)), [terrains, hexCount]);

  const handleProceed = () => {
    const rows = mapRows(layout, terrains.slice(0, hexCount));
    const res = defaultHistoryStore.dispatch({ $type: 'ChooseCustomMap', rows });
    if (res.accepted) {
      defaultInteractionStore.closeCustomMapEditor();
      defaultInteractionStore.clearTransient();
    }
  };

  const handleResetMap = () => {
    setImportError(null);
    const original = mapById('Original');
    defaultInteractionStore.replaceCustomMap(shape, original.hexTerrain, {
      fileName: null,
      pushUndo: true,
    });
  };

  const handleExportMap = async () => {
    const json = mapFileToJson(layout, terrains.slice(0, hexCount));
    const saved = await saveAsLocalFile(json, {
      suggestedName: fileName ?? 'custom-map.tmmap',
      types: TMMAP_FILE_TYPES,
    });
    if (saved) {
      defaultHistoryStore.showNote(`Saved ${saved.name}`);
    }
  };

  const handleImportMap = async () => {
    setImportError(null);
    const opened = await openLocalFile({
      accept: '.tmmap,.json,application/json',
      types: TMMAP_FILE_TYPES,
    });
    if (!opened) return;
    const loaded = mapFileFromJson(opened.text);
    if (loaded.map === null) {
      setImportError(loaded.error ?? 'Could not read .tmmap file.');
      return;
    }
    defaultInteractionStore.replaceCustomMap(loaded.shape, loaded.map.hexTerrain, {
      open: true,
      fileName: opened.name,
      pushUndo: true,
    });
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!paintingRef.current.active || paintingRef.current.pointerId !== e.pointerId) return;
    const els = document.elementsFromPoint(e.clientX, e.clientY);
    const hexEl = els.find((el) => el.hasAttribute('data-editor-hex'));
    if (!hexEl) return;
    const hex = Number.parseInt(hexEl.getAttribute('data-editor-hex') ?? '', 10);
    if (!Number.isNaN(hex)) {
      paintHexInStroke(hex);
    }
  };

  const btnTouchClass = 'min-h-[var(--target-size,36px)] px-3 py-1.5 text-xs font-bold';

  return (
    <div
      className={`mx-auto flex w-full max-w-5xl flex-col items-center gap-4 px-4 py-5 ${className}`}
    >
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-extrabold text-slate-100">
            {customOpen ? 'Custom Map Editor' : 'Choose a Map'}
          </h2>
          {customOpen && fileName && (
            <span className="rounded bg-slate-800/90 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
              {fileName}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() =>
            customOpen
              ? defaultInteractionStore.closeCustomMapEditor()
              : defaultInteractionStore.openCustomMapEditor()
          }
          className={`cursor-pointer rounded-lg border border-amber-400/70 bg-slate-800 text-amber-200 hover:bg-slate-700 ${btnTouchClass}`}
        >
          {customOpen ? 'Back to Premade Maps' : 'Custom Map…'}
        </button>
      </div>

      {!customOpen ? (
        <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PREMADE_MAPS.map((id) => {
            const def = mapById(id);
            return (
              <button
                key={id}
                type="button"
                data-anim-anchor={animAnchorSetupMap(id)}
                onClick={() => handlePickPremade(id)}
                className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-slate-600/80 p-3 shadow-lg transition hover:border-amber-400 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
                style={{
                  background: `linear-gradient(180deg, ${UI_STONE_LIGHT} 0%, ${UI_STONE_DARK} 100%)`,
                }}
              >
                <div className="w-full overflow-hidden rounded-lg bg-slate-950/50 p-1.5">
                  <MiniMapSvg mapDef={def} />
                </div>
                <span className="text-sm font-extrabold text-slate-100">{mapName(id)}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div
          className="flex w-full flex-col gap-3 rounded-xl border-2 border-slate-600 p-4 shadow-xl"
          style={{
            background: `linear-gradient(180deg, ${UI_STONE_LIGHT} 0%, ${UI_STONE_DARK} 100%)`,
          }}
        >
          {/* Controls bar: Shape + Undo/Redo/Reset + Import/Export */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-slate-200">Shape:</span>
              {CUSTOM_SHAPES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => handleShapeChange(s)}
                  className={`cursor-pointer rounded ${btnTouchClass} ${
                    shape === s
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  {s === 'ThirteenTop'
                    ? '13/12 (9r)'
                    : s === 'TwelveTop'
                      ? '12/13 (9r)'
                      : '14/13 (10r)'}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={undoStack.length === 0}
                onClick={() => defaultInteractionStore.undoCustomMap()}
                className={`rounded ${btnTouchClass} ${
                  undoStack.length > 0
                    ? 'cursor-pointer bg-slate-800 text-slate-100 hover:bg-slate-700'
                    : 'cursor-not-allowed bg-slate-900/60 text-slate-500'
                }`}
              >
                Undo
              </button>
              <button
                type="button"
                disabled={redoStack.length === 0}
                onClick={() => defaultInteractionStore.redoCustomMap()}
                className={`rounded ${btnTouchClass} ${
                  redoStack.length > 0
                    ? 'cursor-pointer bg-slate-800 text-slate-100 hover:bg-slate-700'
                    : 'cursor-not-allowed bg-slate-900/60 text-slate-500'
                }`}
              >
                Redo
              </button>
              <button
                type="button"
                onClick={handleResetMap}
                className={`cursor-pointer rounded bg-slate-800 text-slate-200 hover:bg-slate-700 ${btnTouchClass}`}
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => void handleImportMap()}
                className={`cursor-pointer rounded bg-slate-800 text-slate-200 hover:bg-slate-700 ${btnTouchClass}`}
              >
                Import .tmmap
              </button>
              <button
                type="button"
                onClick={() => void handleExportMap()}
                className={`cursor-pointer rounded bg-slate-800 text-slate-200 hover:bg-slate-700 ${btnTouchClass}`}
              >
                Export .tmmap
              </button>
            </div>
          </div>

          {/* Brush palette */}
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Terrain brush"
          >
            {BRUSH_TERRAINS.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={brush === t}
                onClick={() => setBrush(t)}
                style={{ backgroundColor: TERRAIN_COLORS[t] }}
                className={`min-h-[var(--target-size,36px)] cursor-pointer rounded-md border-2 px-3 py-1.5 text-xs font-extrabold text-white drop-shadow transition ${
                  brush === t
                    ? 'scale-105 border-amber-300 ring-2 ring-amber-400'
                    : 'border-slate-900 opacity-80 hover:opacity-100'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {importError && <p className="text-xs font-semibold text-red-300">{importError}</p>}

          {/* Editable SVG hex map (click or drag to paint) */}
          <div
            data-anim-anchor={animAnchorSetupMap('Custom')}
            className="w-full overflow-hidden rounded-lg bg-slate-950/60 p-2"
          >
            <svg
              viewBox={editorBounds.viewBox}
              className="h-auto w-full select-none"
              style={{ touchAction: 'none', WebkitUserSelect: 'none' }}
              onPointerMove={handleCanvasPointerMove}
              role="application"
              aria-label="Custom map painting canvas"
            >
              {Array.from({ length: hexCount }, (_, hex) => {
                const c = hexCenter(layout, hex, EDITOR_RADIUS);
                const t = terrains[hex] ?? 'River';
                return (
                  <polygon
                    key={hex}
                    data-editor-hex={hex}
                    data-anim-anchor={animAnchorHex(hex)}
                    tabIndex={0}
                    role="button"
                    aria-label={`Hex ${hex + 1}: ${t}`}
                    points={hexPointsString(c.x, c.y, EDITOR_RADIUS)}
                    fill={TERRAIN_COLORS[t]}
                    stroke={t === 'River' ? TERRAIN_COLORS.River : HEX_OUTLINE}
                    strokeWidth={t === 'River' ? 0.8 : 2}
                    strokeLinejoin="round"
                    className="cursor-pointer outline-none hover:brightness-125 focus-visible:stroke-amber-300"
                    onPointerDown={(e) => {
                      if (e.button !== 0 && e.pointerType === 'mouse') return;
                      e.preventDefault();
                      paintingRef.current = {
                        active: true,
                        pointerId: e.pointerId,
                        pushedUndo: false,
                      };
                      paintHexInStroke(hex);
                    }}
                    onPointerEnter={(e) => {
                      if (
                        paintingRef.current.active &&
                        paintingRef.current.pointerId === e.pointerId
                      ) {
                        paintHexInStroke(hex);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        defaultInteractionStore.paintCustomMapHex(hex, brush, true);
                      }
                    }}
                  />
                );
              })}
            </svg>
          </div>

          {/* Validation & Back / Proceed */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-200">
              {shortfall.length === 0 ? (
                <span className="font-bold text-emerald-300">
                  Map meets minimum terrain counts — ready to Proceed.
                </span>
              ) : (
                <span className="font-semibold text-amber-200">
                  Still needed: {shortfall.map((s) => `${s.missing} ${s.terrain}`).join(', ')}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => defaultInteractionStore.closeCustomMapEditor()}
                className={`cursor-pointer rounded-lg border border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700 ${btnTouchClass}`}
              >
                Back
              </button>
              <button
                type="button"
                disabled={shortfall.length > 0}
                onClick={handleProceed}
                className={`min-h-[var(--target-size,36px)] rounded-lg border-2 px-4 py-2 text-xs font-extrabold transition ${
                  shortfall.length === 0
                    ? 'cursor-pointer border-amber-300 bg-amber-500 text-slate-950 hover:bg-amber-400'
                    : 'cursor-not-allowed border-slate-700 bg-slate-800 text-slate-500'
                }`}
              >
                Proceed
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
