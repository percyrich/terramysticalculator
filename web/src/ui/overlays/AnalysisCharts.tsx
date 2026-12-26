import { useMemo, useState, type PointerEvent } from 'react';
import {
  factionPortraitUrl,
  frameEdgeColor,
  luminance,
  PLAYER_COLORS,
  shadeColor,
} from '@art/index';
import {
  computeAnalysisSeries,
  factionName,
  isInGame,
  playerColor,
  playerOf,
  type AnalysisRoundMarker,
  type AnalysisSeries,
  type Faction,
} from '@core/index';
import {
  defaultHistoryStore,
  defaultInteractionStore,
  useHistoryStore,
  type HistoryStore,
  type InteractionStore,
} from '@store/index';

export interface AnalysisChartsProps {
  readonly historyStore?: HistoryStore;
  readonly interactionStore?: InteractionStore;
  readonly onJump?: () => void;
}

type VpMode = 'raw' | 'projected';
type EconomyMetric = 'coins' | 'workers' | 'priests' | 'power';

const CATEGORY_COLORS: Readonly<Record<string, string>> = Object.freeze({
  starting: '#64748b',
  round: '#eab308',
  favors: '#3b82f6',
  pass: '#14b8a6',
  towns: '#a855f7',
  faction: '#f97316',
  endgame: '#22c55e',
  adjustments: '#94a3b8',
  losses: '#ef4444',
});

const ECONOMY_METRICS: readonly {
  readonly id: EconomyMetric;
  readonly label: string;
  readonly unit: string;
  readonly accent: string;
}[] = [
  { id: 'coins', label: 'Coins', unit: 'c', accent: '#f0d27a' },
  { id: 'workers', label: 'Workers', unit: 'w', accent: '#cbd5e1' },
  { id: 'priests', label: 'Priests', unit: 'p', accent: '#60a5fa' },
  { id: 'power', label: 'Power', unit: 'pw', accent: '#c084fc' },
];

function computeNiceTicks(minVal: number, maxVal: number, count = 5): readonly number[] {
  const safeMin = Math.min(0, minVal);
  const safeMax = Math.max(safeMin + 10, maxVal);
  const rawStep = (safeMax - safeMin) / Math.max(1, count - 1);
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;
  const niceNorm = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  const step = niceNorm * magnitude;
  const start = Math.floor(safeMin / step) * step;
  const end = Math.ceil(safeMax / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step * 0.001; v += step) {
    ticks.push(Math.round(v));
  }
  return ticks;
}

function factionStrokeStyle(baseColor: string): {
  readonly stroke: string;
  readonly casing: string;
  readonly isDark: boolean;
} {
  const dark = luminance(baseColor) < 0.22;
  return {
    stroke: dark ? shadeColor(baseColor, 0.28) : baseColor,
    casing: dark ? '#e2e8f0' : '#0b1118',
    isDark: dark,
  };
}

function formatSigned(value: number): string {
  if (value < 0) return `\u2212${Math.abs(value)}`;
  return String(value);
}

/**
 * Pure inline SVG interactive game analysis charts:
 * 1. VP Trajectory Line Chart (Raw VP vs Projected Total VP, clickable round markers, crosshair readout)
 * 2. VP Sources Stacked Bar Chart (categorized breakdown with negative-loss support)
 * 3. Round Economy Sparklines (per-round Coins / Workers / Priests / Power across R1–R6)
 */
export function AnalysisCharts({
  historyStore = defaultHistoryStore,
  interactionStore = defaultInteractionStore,
  onJump,
}: AnalysisChartsProps) {
  const history = useHistoryStore(historyStore);
  const [vpMode, setVpMode] = useState<VpMode>('projected');
  const [hoveredPointIdx, setHoveredPointIdx] = useState<number | null>(null);
  const [focusedFaction, setFocusedFaction] = useState<Faction | null>(null);
  const [selectedBreakdownRow, setSelectedBreakdownRow] = useState<number | null>(null);
  const [highlightedCategory, setHighlightedCategory] = useState<string | null>(null);
  const [economyMetric, setEconomyMetric] = useState<EconomyMetric>('coins');
  const [selectedEconRound, setSelectedEconRound] = useState<number | null>(null);

  const series: AnalysisSeries = useMemo(
    () => computeAnalysisSeries(history.logEntries, history.logIndex, history.state),
    [history.logEntries, history.logIndex, history.state],
  );

  const factionColors = useMemo(() => {
    const map = new Map<Faction, string>();
    const refState =
      history.logEntries.length > 0
        ? history.logEntries[history.logEntries.length - 1]!.after
        : history.state;
    for (const faction of series.factions) {
      if (isInGame(refState, faction)) {
        map.set(faction, PLAYER_COLORS[playerColor(playerOf(refState, faction))]);
      } else if (isInGame(history.state, faction)) {
        map.set(faction, PLAYER_COLORS[playerColor(playerOf(history.state, faction))]);
      } else {
        map.set(faction, '#7d92a6');
      }
    }
    return map;
  }, [history.logEntries, history.state, series.factions]);

  const jumpTo = (position: number, label: string) => {
    if (historyStore.jumpToPosition(position)) {
      interactionStore.clearTransient();
      historyStore.showNote(`Jumped to ${label}`);
      onJump?.();
    }
  };

  if (series.factions.length === 0 || series.turnPoints.length === 0) {
    return (
      <div className="tm-sunken rounded p-4 text-sm text-[#a9b9c8]">
        Analysis charts become available once Round 1 begins.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Shared Faction Legend (click to highlight a faction across charts) */}
      <div className="flex flex-wrap items-center gap-1.5" aria-label="Faction legend">
        {series.factions.map((faction, idx) => {
          const baseColor = factionColors.get(faction) ?? '#7d92a6';
          const ringColor = luminance(baseColor) < 0.25 ? frameEdgeColor(baseColor) : baseColor;
          const isFocused = focusedFaction === faction;
          const isDimmed = focusedFaction !== null && !isFocused;
          const latestPoint = series.turnPoints[series.turnPoints.length - 1]!;
          const latestVp =
            vpMode === 'raw' ? latestPoint.rawVp[idx]! : latestPoint.projectedVp[idx]!;
          return (
            <button
              key={faction}
              type="button"
              aria-pressed={isFocused}
              onClick={() => setFocusedFaction((prev) => (prev === faction ? null : faction))}
              className={`tm-stone-key inline-flex items-center gap-1.5 px-2 py-1 text-xs transition-opacity ${
                isFocused ? 'tm-glow-yellow' : isDimmed ? 'opacity-45' : ''
              }`}
            >
              <img
                src={factionPortraitUrl(faction)}
                alt=""
                aria-hidden="true"
                width={18}
                height={18}
                className="h-[18px] w-[18px] shrink-0 rounded-full object-cover"
                style={{ boxShadow: `0 0 0 2px ${ringColor}` }}
              />
              <span className="max-w-[7.5rem] truncate font-semibold text-[#f2f6f9]">
                {factionName(faction)}
              </span>
              <span className="font-mono text-[11px] font-bold text-[#f0d27a] tabular-nums">
                {latestVp}
              </span>
            </button>
          );
        })}
      </div>

      {/* Chart 1: VP Trajectory */}
      <VpTrajectoryChart
        series={series}
        factionColors={factionColors}
        vpMode={vpMode}
        onChangeVpMode={setVpMode}
        hoveredPointIdx={hoveredPointIdx}
        onHoverPoint={setHoveredPointIdx}
        focusedFaction={focusedFaction}
        onJump={jumpTo}
      />

      {/* Chart 2: VP Sources Stacked Bar Chart */}
      <VpBreakdownChart
        series={series}
        factionColors={factionColors}
        focusedFaction={focusedFaction}
        selectedRow={selectedBreakdownRow}
        onSelectRow={setSelectedBreakdownRow}
        highlightedCategory={highlightedCategory}
        onHighlightCategory={setHighlightedCategory}
      />

      {/* Chart 3: Per-Round Economy Sparklines */}
      {series.roundEconomy.length > 0 && (
        <RoundEconomyChart
          series={series}
          factionColors={factionColors}
          focusedFaction={focusedFaction}
          metric={economyMetric}
          onChangeMetric={setEconomyMetric}
          selectedRound={selectedEconRound}
          onSelectRound={setSelectedEconRound}
        />
      )}
    </div>
  );
}

// ============================================================================
// Chart 1: VP Trajectory Line Chart
// ============================================================================

interface VpTrajectoryChartProps {
  readonly series: AnalysisSeries;
  readonly factionColors: ReadonlyMap<Faction, string>;
  readonly vpMode: VpMode;
  readonly onChangeVpMode: (mode: VpMode) => void;
  readonly hoveredPointIdx: number | null;
  readonly onHoverPoint: (idx: number | null) => void;
  readonly focusedFaction: Faction | null;
  readonly onJump: (position: number, label: string) => void;
}

function VpTrajectoryChart({
  series,
  factionColors,
  vpMode,
  onChangeVpMode,
  hoveredPointIdx,
  onHoverPoint,
  focusedFaction,
  onJump,
}: VpTrajectoryChartProps) {
  const { factions, turnPoints, roundMarkers, currentPointIndex } = series;

  const width = 680;
  const height = 264;
  const padLeft = 42;
  const padRight = 18;
  const padTop = 20;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  let minVal = 0;
  let maxVal = 20;
  for (const pt of turnPoints) {
    const arr = vpMode === 'raw' ? pt.rawVp : pt.projectedVp;
    for (const v of arr) {
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
  }
  const yTicks = computeNiceTicks(minVal, maxVal, 5);
  const yMin = yTicks[0]!;
  const yMax = yTicks[yTicks.length - 1]!;
  const ySpan = Math.max(1, yMax - yMin);

  const xOf = (idx: number): number =>
    turnPoints.length <= 1
      ? padLeft + plotW / 2
      : padLeft + (idx / (turnPoints.length - 1)) * plotW;
  const yOf = (val: number): number => padTop + plotH - ((val - yMin) / ySpan) * plotH;

  const activeIdx =
    hoveredPointIdx !== null && hoveredPointIdx >= 0 && hoveredPointIdx < turnPoints.length
      ? hoveredPointIdx
      : null;
  const inspectIdx =
    activeIdx ?? (currentPointIndex >= 0 ? currentPointIndex : turnPoints.length - 1);
  const inspectPoint = turnPoints[inspectIdx]!;

  const updateFromPointer = (event: PointerEvent<SVGRectElement>) => {
    const svg = event.currentTarget.ownerSVGElement;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((event.clientX - rect.left) / rect.width) * width;
    const ratio = Math.max(0, Math.min(1, (svgX - padLeft) / Math.max(1, plotW)));
    const idx = Math.round(ratio * Math.max(0, turnPoints.length - 1));
    onHoverPoint(idx);
  };

  return (
    <section className="tm-sunken flex flex-col gap-2.5 rounded p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="m-0 text-sm font-bold text-[#f2f6f9]">VP Trajectory</h2>
          <p className="m-0 text-[11px] text-[#a9b9c8]">
            {vpMode === 'raw'
              ? 'In-game VP along the active timeline'
              : 'Raw VP + projected cult, network, tile & coin scoring'}
          </p>
        </div>
        <div
          role="group"
          aria-label="VP trajectory mode"
          className="inline-flex items-center gap-1"
        >
          <button
            type="button"
            aria-pressed={vpMode === 'raw'}
            onClick={() => onChangeVpMode('raw')}
            className={`tm-stone-key px-2.5 py-1 text-xs ${
              vpMode === 'raw' ? 'tm-glow-yellow' : 'opacity-75'
            }`}
          >
            Raw VP
          </button>
          <button
            type="button"
            aria-pressed={vpMode === 'projected'}
            onClick={() => onChangeVpMode('projected')}
            className={`tm-stone-key px-2.5 py-1 text-xs ${
              vpMode === 'projected' ? 'tm-glow-yellow' : 'opacity-75'
            }`}
          >
            Projected Total VP
          </button>
        </div>
      </div>

      {/* Inline SVG Line Chart */}
      <div className="w-full overflow-hidden rounded bg-[#0d151e] p-1">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`VP Trajectory line chart showing ${vpMode === 'raw' ? 'Raw VP' : 'Projected Total VP'} for ${factions.map((f) => factionName(f)).join(', ')}`}
          className="block h-auto w-full touch-pan-y select-none"
        >
          {/* Horizontal gridlines & Y ticks */}
          {yTicks.map((tick) => {
            const y = yOf(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#243545"
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 7}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="#8ea4b8"
                  fontSize={10.5}
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Round boundary vertical lines & clickable SVG labels */}
          {roundMarkers.map((marker: AnalysisRoundMarker) => {
            const x = xOf(marker.pointIndex);
            return (
              <g key={`${marker.label}-${marker.position}`}>
                <line
                  x1={x}
                  y1={padTop}
                  x2={x}
                  y2={height - padBottom}
                  stroke="#32485c"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                <g
                  role="button"
                  tabIndex={0}
                  aria-label={`Jump to ${marker.label}`}
                  className="cursor-pointer"
                  onClick={() => onJump(marker.position, marker.label)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onJump(marker.position, marker.label);
                    }
                  }}
                >
                  <circle
                    cx={x}
                    cy={height - padBottom}
                    r={4}
                    fill="#1a2734"
                    stroke="#f0d27a"
                    strokeWidth={1.5}
                  />
                  <text
                    x={x}
                    y={height - 10}
                    textAnchor="middle"
                    fill="#d5e0ec"
                    fontSize={11}
                    fontWeight={700}
                  >
                    {marker.label}
                  </text>
                </g>
              </g>
            );
          })}

          {/* Current history cursor */}
          {currentPointIndex >= 0 && currentPointIndex < turnPoints.length && (
            <g>
              <line
                x1={xOf(currentPointIndex)}
                y1={padTop - 4}
                x2={xOf(currentPointIndex)}
                y2={height - padBottom}
                stroke="#f0d27a"
                strokeWidth={1.8}
                strokeDasharray="4 3"
              />
              <rect
                x={Math.max(padLeft, Math.min(width - padRight - 34, xOf(currentPointIndex) - 17))}
                y={2}
                width={34}
                height={14}
                rx={3}
                fill="#f0d27a"
              />
              <text
                x={Math.max(padLeft + 17, Math.min(width - padRight - 17, xOf(currentPointIndex)))}
                y={12}
                textAnchor="middle"
                fill="#0c131a"
                fontSize={9.5}
                fontWeight={800}
              >
                NOW
              </text>
            </g>
          )}

          {/* Faction VP Paths (render focused faction last so it sits on top) */}
          {factions
            .map((faction, idx) => ({ faction, idx }))
            .sort((a, b) => {
              if (a.faction === focusedFaction) return 1;
              if (b.faction === focusedFaction) return -1;
              return 0;
            })
            .map(({ faction, idx }) => {
              const baseColor = factionColors.get(faction) ?? '#7d92a6';
              const { stroke, casing } = factionStrokeStyle(baseColor);
              const isDimmed = focusedFaction !== null && focusedFaction !== faction;
              const d = turnPoints
                .map((pt, pIdx) => {
                  const val = vpMode === 'raw' ? pt.rawVp[idx]! : pt.projectedVp[idx]!;
                  return `${pIdx === 0 ? 'M' : 'L'}${xOf(pIdx).toFixed(1)},${yOf(val).toFixed(1)}`;
                })
                .join(' ');

              return (
                <g key={faction} opacity={isDimmed ? 0.2 : 1}>
                  <path
                    d={d}
                    fill="none"
                    stroke={casing}
                    strokeWidth={4.4}
                    strokeOpacity={0.75}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={2.4}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                </g>
              );
            })}

          {/* Hover / Tap Crosshair & Dots */}
          {activeIdx !== null && (
            <g pointerEvents="none">
              <line
                x1={xOf(activeIdx)}
                y1={padTop}
                x2={xOf(activeIdx)}
                y2={height - padBottom}
                stroke="#a9b9c8"
                strokeWidth={1}
                strokeOpacity={0.65}
              />
              {factions.map((faction, idx) => {
                const baseColor = factionColors.get(faction) ?? '#7d92a6';
                const { stroke, casing } = factionStrokeStyle(baseColor);
                const val =
                  vpMode === 'raw'
                    ? turnPoints[activeIdx]!.rawVp[idx]!
                    : turnPoints[activeIdx]!.projectedVp[idx]!;
                return (
                  <circle
                    key={faction}
                    cx={xOf(activeIdx)}
                    cy={yOf(val)}
                    r={4.2}
                    fill={stroke}
                    stroke={casing}
                    strokeWidth={1.6}
                  />
                );
              })}
            </g>
          )}

          {/* Pointer interaction overlay across plot area */}
          <rect
            x={padLeft}
            y={padTop}
            width={plotW}
            height={plotH}
            fill="transparent"
            className="cursor-crosshair"
            onPointerMove={(e) => {
              if (e.pointerType === 'mouse') updateFromPointer(e);
            }}
            onPointerDown={(e) => updateFromPointer(e)}
            onPointerLeave={(e) => {
              if (e.pointerType === 'mouse') onHoverPoint(null);
            }}
          />
        </svg>
      </div>

      {/* Crosshair / Selected Point Readout (clamped & never overflows on iPhone) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-[#101923] px-2.5 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-bold text-[#f0d27a]">
            {inspectPoint.label}
            {activeIdx === null ? ' (current)' : ''}
          </span>
          {factions.map((faction, idx) => {
            const baseColor = factionColors.get(faction) ?? '#7d92a6';
            const { stroke } = factionStrokeStyle(baseColor);
            const raw = inspectPoint.rawVp[idx]!;
            const proj = inspectPoint.projectedVp[idx]!;
            return (
              <span key={faction} className="inline-flex items-center gap-1 tabular-nums">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full border border-[#d6d0c8]/40"
                  style={{ backgroundColor: stroke }}
                />
                <span className="text-[#cbd5e1]">{factionName(faction)}:</span>
                <span className="font-mono font-bold text-[#f2f6f9]">
                  {vpMode === 'raw' ? raw : proj}
                </span>
                {vpMode === 'projected' && proj !== raw && (
                  <span className="font-mono text-[10px] text-[#8ea4b8]">({raw})</span>
                )}
              </span>
            );
          })}
        </div>
        <div className="flex items-center gap-1.5">
          {activeIdx !== null && (
            <>
              <button
                type="button"
                onClick={() => onJump(inspectPoint.position, inspectPoint.label)}
                className="tm-stone-key px-2 py-0.5 text-[11px]"
              >
                Jump here
              </button>
              <button
                type="button"
                onClick={() => onHoverPoint(null)}
                className="tm-stone-key px-2 py-0.5 text-[11px] opacity-80"
                aria-label="Clear selected point"
              >
                Clear
              </button>
            </>
          )}
        </div>
      </div>

      {/* Accessible Round Jump Pills */}
      {roundMarkers.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Jump to round">
          <span className="text-[11px] font-semibold text-[#a9b9c8]">Jump to:</span>
          {roundMarkers.map((marker) => {
            const isCurrent = marker.position === series.currentPosition;
            return (
              <button
                key={`pill-${marker.label}-${marker.position}`}
                type="button"
                onClick={() => onJump(marker.position, marker.label)}
                className={`tm-stone-key px-2.5 py-1 text-xs ${isCurrent ? 'tm-glow-yellow' : ''}`}
              >
                {marker.label}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

// ============================================================================
// Chart 2: VP Sources Stacked Bar Chart
// ============================================================================

interface VpBreakdownChartProps {
  readonly series: AnalysisSeries;
  readonly factionColors: ReadonlyMap<Faction, string>;
  readonly focusedFaction: Faction | null;
  readonly selectedRow: number | null;
  readonly onSelectRow: (idx: number | null) => void;
  readonly highlightedCategory: string | null;
  readonly onHighlightCategory: (id: string | null) => void;
}

function VpBreakdownChart({
  series,
  factionColors,
  focusedFaction,
  selectedRow,
  onSelectRow,
  highlightedCategory,
  onHighlightCategory,
}: VpBreakdownChartProps) {
  const { factions, vpBreakdown } = series;
  const { categories, totals } = vpBreakdown;

  const width = 680;
  const rowHeight = 32;
  const padLeft = 112;
  const padRight = 46;
  const padTop = 10;
  const padBottom = 22;
  const height = padTop + factions.length * rowHeight + padBottom;
  const plotW = width - padLeft - padRight;

  // Compute max positive sum and max negative magnitude across factions
  let maxPos = 10;
  let maxNeg = 0;
  for (let c = 0; c < factions.length; c++) {
    let posSum = 0;
    let negSum = 0;
    for (const cat of categories) {
      const val = cat.values[c] ?? 0;
      if (val >= 0) posSum += val;
      else negSum += Math.abs(val);
    }
    if (posSum > maxPos) maxPos = posSum;
    if (negSum > maxNeg) maxNeg = negSum;
  }

  const totalSpan = Math.max(1, maxPos + maxNeg);
  const zeroX = padLeft + (maxNeg / totalSpan) * plotW;
  const scale = plotW / totalSpan;

  const activeRowIdx =
    selectedRow !== null && selectedRow >= 0 && selectedRow < factions.length ? selectedRow : null;

  return (
    <section className="tm-sunken flex flex-col gap-2.5 rounded p-3">
      <div>
        <h2 className="m-0 text-sm font-bold text-[#f2f6f9]">VP Sources Breakdown</h2>
        <p className="m-0 text-[11px] text-[#a9b9c8]">
          Categorized scoring mix at current position (tap a bar or category to inspect)
        </p>
      </div>

      {/* Category Color Legend */}
      <div className="flex flex-wrap items-center gap-1.5" aria-label="VP categories">
        {categories.map((cat) => {
          const color = CATEGORY_COLORS[cat.id] ?? '#94a3b8';
          const isSelected = highlightedCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onHighlightCategory(isSelected ? null : cat.id)}
              className={`tm-stone-key inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] ${
                isSelected ? 'tm-glow-yellow' : ''
              }`}
            >
              <span
                className="inline-block h-2.5 w-2.5 rounded-xs"
                style={{ backgroundColor: color }}
              />
              <span>{cat.label}</span>
            </button>
          );
        })}
      </div>

      {/* Horizontal Stacked Bars SVG */}
      <div className="w-full overflow-hidden rounded bg-[#0d151e] p-1">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`VP Sources stacked bar chart for ${factions.map((f) => factionName(f)).join(', ')}`}
          className="block h-auto w-full select-none"
        >
          {/* Zero baseline */}
          <line
            x1={zeroX}
            y1={padTop}
            x2={zeroX}
            y2={height - padBottom}
            stroke="#4c647d"
            strokeWidth={1.2}
          />
          <text
            x={zeroX}
            y={height - 6}
            textAnchor="middle"
            fill="#8ea4b8"
            fontSize={10}
            fontFamily="ui-monospace, SFMono-Regular, monospace"
          >
            0
          </text>

          {factions.map((faction, rowIdx) => {
            const y = padTop + rowIdx * rowHeight;
            const barY = y + 6;
            const barH = 18;
            const isRowSelected = activeRowIdx === rowIdx;
            const isDimmed = focusedFaction !== null && focusedFaction !== faction;
            const baseColor = factionColors.get(faction) ?? '#7d92a6';
            const { stroke } = factionStrokeStyle(baseColor);

            let posCursor = zeroX;
            let negCursor = zeroX;

            return (
              <g
                key={faction}
                opacity={isDimmed ? 0.3 : 1}
                role="button"
                tabIndex={0}
                aria-label={`Inspect VP breakdown for ${factionName(faction)}: ${totals[rowIdx] ?? 0} total VP`}
                className="cursor-pointer"
                onClick={() => onSelectRow(isRowSelected ? null : rowIdx)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectRow(isRowSelected ? null : rowIdx);
                  }
                }}
              >
                {isRowSelected && (
                  <rect
                    x={2}
                    y={y + 1}
                    width={width - 4}
                    height={rowHeight - 2}
                    rx={4}
                    fill="#1f2e3d"
                  />
                )}

                {/* Faction swatch + label */}
                <circle
                  cx={12}
                  cy={y + rowHeight / 2}
                  r={4.5}
                  fill={stroke}
                  stroke="#d6d0c8"
                  strokeOpacity={0.5}
                  strokeWidth={1}
                />
                <text
                  x={22}
                  y={y + rowHeight / 2 + 4}
                  fill="#e2ebf3"
                  fontSize={11.5}
                  fontWeight={600}
                >
                  {factionName(faction).slice(0, 14)}
                </text>

                {/* Stacked segments */}
                {categories.map((cat) => {
                  const val = cat.values[rowIdx] ?? 0;
                  if (val === 0) return null;
                  const segW = Math.abs(val) * scale;
                  const color = CATEGORY_COLORS[cat.id] ?? '#94a3b8';
                  const segDimmed = highlightedCategory !== null && highlightedCategory !== cat.id;

                  if (val > 0) {
                    const segX = posCursor;
                    posCursor += segW;
                    return (
                      <rect
                        key={cat.id}
                        x={segX}
                        y={barY}
                        width={Math.max(1.2, segW - 0.6)}
                        height={barH}
                        rx={2}
                        fill={color}
                        opacity={segDimmed ? 0.2 : 0.92}
                      />
                    );
                  }
                  negCursor -= segW;
                  return (
                    <rect
                      key={cat.id}
                      x={negCursor}
                      y={barY}
                      width={Math.max(1.2, segW - 0.6)}
                      height={barH}
                      rx={2}
                      fill={color}
                      opacity={segDimmed ? 0.2 : 0.92}
                    />
                  );
                })}

                {/* Total label */}
                <text
                  x={width - 8}
                  y={y + rowHeight / 2 + 4}
                  textAnchor="end"
                  fill="#f0d27a"
                  fontSize={12}
                  fontWeight={800}
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  {totals[rowIdx] ?? 0}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Selected Faction Breakdown Detail */}
      {activeRowIdx !== null && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded bg-[#101923] px-2.5 py-2 text-xs">
          <span className="font-bold text-[#f0d27a]">
            {factionName(factions[activeRowIdx]!)} ({totals[activeRowIdx] ?? 0} VP):
          </span>
          {categories.map((cat) => {
            const val = cat.values[activeRowIdx] ?? 0;
            if (val === 0) return null;
            return (
              <span key={cat.id} className="inline-flex items-center gap-1 tabular-nums">
                <span
                  className="inline-block h-2 w-2 rounded-xs"
                  style={{ backgroundColor: CATEGORY_COLORS[cat.id] ?? '#94a3b8' }}
                />
                <span className="text-[#a9b9c8]">{cat.label}:</span>
                <span
                  className={`font-mono font-bold ${val < 0 ? 'text-[#ff7a7a]' : 'text-[#f2f6f9]'}`}
                >
                  {formatSigned(val)}
                </span>
              </span>
            );
          })}
        </div>
      )}
    </section>
  );
}

// ============================================================================
// Chart 3: Round Economy Sparklines
// ============================================================================

interface RoundEconomyChartProps {
  readonly series: AnalysisSeries;
  readonly factionColors: ReadonlyMap<Faction, string>;
  readonly focusedFaction: Faction | null;
  readonly metric: EconomyMetric;
  readonly onChangeMetric: (metric: EconomyMetric) => void;
  readonly selectedRound: number | null;
  readonly onSelectRound: (round: number | null) => void;
}

function RoundEconomyChart({
  series,
  factionColors,
  focusedFaction,
  metric,
  onChangeMetric,
  selectedRound,
  onSelectRound,
}: RoundEconomyChartProps) {
  const { factions, roundEconomy } = series;
  const metricDef = ECONOMY_METRICS.find((m) => m.id === metric) ?? ECONOMY_METRICS[0]!;

  // Shared Y scale across all factions for fair visual comparison
  let globalMax = 1;
  for (const r of roundEconomy) {
    for (const f of r.byFaction) {
      const val = f[metric];
      if (val > globalMax) globalMax = val;
    }
  }

  const activeRound =
    selectedRound !== null ? (roundEconomy.find((r) => r.round === selectedRound) ?? null) : null;

  return (
    <section className="tm-sunken flex flex-col gap-2.5 rounded p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="m-0 text-sm font-bold text-[#f2f6f9]">Round Economy Sparklines</h2>
          <p className="m-0 text-[11px] text-[#a9b9c8]">
            {metricDef.label} gained per round (tap a round to inspect income &amp; total)
          </p>
        </div>
        <div role="group" aria-label="Economy resource metric" className="flex flex-wrap gap-1">
          {ECONOMY_METRICS.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={metric === m.id}
              onClick={() => onChangeMetric(m.id)}
              className={`tm-stone-key px-2.5 py-1 text-xs ${
                metric === m.id ? 'tm-glow-yellow' : 'opacity-75'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Round selector pills */}
      <div className="flex flex-wrap items-center gap-1" aria-label="Inspect economy round">
        <span className="text-[11px] font-semibold text-[#a9b9c8]">Round:</span>
        {roundEconomy.map((pt) => {
          const isSelected = selectedRound === pt.round;
          return (
            <button
              key={pt.round}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelectRound(isSelected ? null : pt.round)}
              className={`tm-stone-key px-2 py-0.5 text-[11px] ${
                isSelected ? 'tm-glow-yellow' : 'opacity-80'
              }`}
            >
              {pt.label}
            </button>
          );
        })}
      </div>

      {/* Sparkline Grid */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {factions.map((faction, fIdx) => {
          const baseColor = factionColors.get(faction) ?? '#7d92a6';
          const { stroke, casing } = factionStrokeStyle(baseColor);
          const isDimmed = focusedFaction !== null && focusedFaction !== faction;
          const values = roundEconomy.map((r) => r.byFaction[fIdx]![metric]);
          const total = values.reduce((acc, v) => acc + v, 0);

          const w = 220;
          const h = 68;
          const pL = 14;
          const pR = 14;
          const pT = 14;
          const pB = 18;
          const pW = w - pL - pR;
          const pH = h - pT - pB;

          const xAt = (i: number): number =>
            values.length <= 1 ? pL + pW / 2 : pL + (i / (values.length - 1)) * pW;
          const yAt = (v: number): number => pT + pH - (v / globalMax) * pH;

          const linePath = values
            .map((v, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`)
            .join(' ');
          const areaPath =
            values.length > 1
              ? `${linePath} L${xAt(values.length - 1).toFixed(1)},${(pT + pH).toFixed(1)} L${xAt(0).toFixed(1)},${(pT + pH).toFixed(1)} Z`
              : '';

          const activeMetrics = activeRound ? activeRound.byFaction[fIdx]! : null;
          const activeStartIncome = activeMetrics
            ? metric === 'coins'
              ? activeMetrics.startIncomeCoins
              : metric === 'workers'
                ? activeMetrics.startIncomeWorkers
                : metric === 'priests'
                  ? activeMetrics.startIncomePriests
                  : activeMetrics.startIncomePower
            : 0;

          return (
            <div
              key={faction}
              className={`rounded bg-[#0d151e] p-2.5 transition-opacity ${
                isDimmed ? 'opacity-35' : ''
              }`}
            >
              <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span
                    className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-[#d6d0c8]/40"
                    style={{ backgroundColor: stroke }}
                  />
                  <span className="truncate font-bold text-[#f2f6f9]">{factionName(faction)}</span>
                </div>
                <span className="shrink-0 font-mono text-[11px] font-bold text-[#f0d27a] tabular-nums">
                  {activeMetrics
                    ? `${activeRound!.label}: ${activeMetrics[metric]}${metricDef.unit} (inc ${activeStartIncome})`
                    : `Total: ${total}${metricDef.unit}`}
                </span>
              </div>

              <svg
                viewBox={`0 0 ${w} ${h}`}
                role="img"
                aria-label={`${factionName(faction)} ${metricDef.label} per round: ${roundEconomy.map((r, i) => `${r.label} ${values[i]}`).join(', ')}`}
                className="block h-auto w-full select-none"
              >
                <line
                  x1={pL}
                  y1={pT + pH}
                  x2={w - pR}
                  y2={pT + pH}
                  stroke="#243545"
                  strokeWidth={1}
                />
                {areaPath && <path d={areaPath} fill={stroke} fillOpacity={0.14} />}
                {values.length > 1 && (
                  <>
                    <path
                      d={linePath}
                      fill="none"
                      stroke={casing}
                      strokeWidth={3.6}
                      strokeOpacity={0.7}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                    <path
                      d={linePath}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={2}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  </>
                )}
                {roundEconomy.map((r, i) => {
                  const val = values[i]!;
                  const cx = xAt(i);
                  const cy = yAt(val);
                  const isSel = selectedRound === r.round;
                  return (
                    <g
                      key={r.round}
                      className="cursor-pointer"
                      onClick={() => onSelectRound(isSel ? null : r.round)}
                    >
                      <circle
                        cx={cx}
                        cy={cy}
                        r={isSel ? 4.2 : 2.8}
                        fill={isSel ? '#f0d27a' : stroke}
                        stroke={casing}
                        strokeWidth={1.2}
                      />
                      <text
                        x={cx}
                        y={h - 4}
                        textAnchor="middle"
                        fill={isSel ? '#f0d27a' : '#8ea4b8'}
                        fontSize={9}
                        fontWeight={isSel ? 700 : 500}
                      >
                        {r.label}
                      </text>
                      {(isSel || i === 0 || i === values.length - 1) && (
                        <text
                          x={cx}
                          y={Math.max(10, cy - 6)}
                          textAnchor="middle"
                          fill={isSel ? '#f0d27a' : '#cbd5e1'}
                          fontSize={9}
                          fontFamily="ui-monospace, SFMono-Regular, monospace"
                          fontWeight={700}
                        >
                          {val}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default AnalysisCharts;
