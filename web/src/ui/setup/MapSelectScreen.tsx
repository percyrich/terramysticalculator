import { useMemo, useState } from 'react';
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
import { defaultHistoryStore, defaultInteractionStore } from '@store/index';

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
  const [customOpen, setCustomOpen] = useState(false);
  const [shape, setShape] = useState<CustomShape>('ThirteenTop');
  const [brush, setBrush] = useState<Terrain>('River');
  const [terrains, setTerrains] = useState<Terrain[]>(() => [...mapById('Original').hexTerrain]);
  const [importError, setImportError] = useState<string | null>(null);

  const layout = useMemo(() => customLayout(shape), [shape]);
  const editorBounds = useMemo(() => layoutSvgBounds(layout, EDITOR_RADIUS, 6), [layout]);
  const hexCount = layoutHexCount(layout);

  const handleShapeChange = (nextShape: CustomShape) => {
    setShape(nextShape);
    const nextLayout = customLayout(nextShape);
    const nextCount = layoutHexCount(nextLayout);
    setTerrains((prev) => Array.from({ length: nextCount }, (_, i) => prev[i] ?? 'River'));
  };

  const handlePickPremade = (id: MapId) => {
    defaultHistoryStore.dispatch({ $type: 'ChooseMap', map: id });
    defaultInteractionStore.clearTransient();
  };

  const shortfall = useMemo(() => mapShortfall(terrains.slice(0, hexCount)), [terrains, hexCount]);

  const handleUseCustom = () => {
    const rows = mapRows(layout, terrains.slice(0, hexCount));
    const res = defaultHistoryStore.dispatch({ $type: 'ChooseCustomMap', rows });
    if (res.accepted) {
      defaultInteractionStore.clearTransient();
    }
  };

  const handleExportMap = () => {
    const json = mapFileToJson(layout, terrains.slice(0, hexCount));
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'custom-map.tmmap';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (file: File | undefined) => {
    if (!file) return;
    setImportError(null);
    void file.text().then((text) => {
      const loaded = mapFileFromJson(text);
      if (loaded.map === null) {
        setImportError(loaded.error ?? 'Could not read .tmmap file.');
        return;
      }
      setShape(loaded.shape);
      setTerrains([...loaded.map.hexTerrain]);
    });
  };

  return (
    <div
      className={`mx-auto flex w-full max-w-5xl flex-col items-center gap-4 px-4 py-5 ${className}`}
    >
      <div className="flex w-full items-center justify-between gap-3">
        <h2 className="text-lg font-extrabold text-slate-100">
          {customOpen ? 'Custom Map Editor' : 'Choose a Map'}
        </h2>
        <button
          type="button"
          onClick={() => setCustomOpen((v) => !v)}
          className="cursor-pointer rounded-lg border border-amber-400/70 bg-slate-800 px-3.5 py-1.5 text-xs font-bold text-amber-200 hover:bg-slate-700"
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
          {/* Controls bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-slate-200">Shape:</span>
              {CUSTOM_SHAPES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => handleShapeChange(s)}
                  className={`cursor-pointer rounded px-2.5 py-1 text-xs font-bold ${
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

            <div className="flex items-center gap-2">
              <label className="cursor-pointer rounded bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-200 hover:bg-slate-700">
                Import .tmmap
                <input
                  type="file"
                  accept=".tmmap,.json,application/json"
                  className="sr-only"
                  onChange={(e) => handleImportFile(e.target.files?.[0])}
                />
              </label>
              <button
                type="button"
                onClick={handleExportMap}
                className="cursor-pointer rounded bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-200 hover:bg-slate-700"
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
                className={`cursor-pointer rounded-md border-2 px-2.5 py-1 text-xs font-extrabold text-white drop-shadow transition ${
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

          {/* Editable SVG hex map */}
          <div className="w-full overflow-hidden rounded-lg bg-slate-950/60 p-2">
            <svg viewBox={editorBounds.viewBox} className="h-auto w-full select-none">
              {Array.from({ length: hexCount }, (_, hex) => {
                const c = hexCenter(layout, hex, EDITOR_RADIUS);
                const t = terrains[hex] ?? 'River';
                return (
                  <polygon
                    key={hex}
                    points={hexPointsString(c.x, c.y, EDITOR_RADIUS)}
                    fill={TERRAIN_COLORS[t]}
                    stroke={t === 'River' ? TERRAIN_COLORS.River : HEX_OUTLINE}
                    strokeWidth={t === 'River' ? 0.8 : 2}
                    strokeLinejoin="round"
                    className="cursor-pointer hover:brightness-125"
                    onClick={() => {
                      setTerrains((prev) => {
                        const next = prev.slice();
                        next[hex] = brush;
                        return next;
                      });
                    }}
                  />
                );
              })}
            </svg>
          </div>

          {/* Validation & confirm */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-200">
              {shortfall.length === 0 ? (
                <span className="font-bold text-emerald-300">
                  Map meets minimum terrain counts.
                </span>
              ) : (
                <span className="text-amber-200">
                  Needs: {shortfall.map((s) => `${s.missing} ${s.terrain}`).join(', ')}
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={shortfall.length > 0}
              onClick={handleUseCustom}
              className={`rounded-lg border-2 px-4 py-2 text-xs font-extrabold transition ${
                shortfall.length === 0
                  ? 'cursor-pointer border-amber-300 bg-amber-500 text-slate-950 hover:bg-amber-400'
                  : 'cursor-not-allowed border-slate-700 bg-slate-800 text-slate-500'
              }`}
            >
              Use Custom Map
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
