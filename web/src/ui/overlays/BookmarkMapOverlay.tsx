import { useState } from 'react';
import { BOOKMARK_GOLD, UI_STONE_LIGHT } from '@art/index';
import type { MapVertex } from '@core/index';
import {
  defaultSaveFileName,
  openLocalFile,
  saveAsLocalFile,
  saveLocalFile,
  TMCALC_FILE_TYPES,
} from '@storage/index';
import {
  defaultHistoryStore,
  defaultInteractionStore,
  useHistoryStore,
  useInteractionStore,
  type HistoryStore,
  type InteractionStore,
} from '@store/index';
import { IconSvg } from '@ui/primitives';

export interface BookmarkMapOverlayProps {
  readonly historyStore?: HistoryStore;
  readonly interactionStore?: InteractionStore;
}

interface GraphNode {
  readonly vertex: MapVertex;
  readonly x: number;
  readonly y: number;
}

function buildGraphLayout(vertices: readonly MapVertex[]): {
  nodes: readonly GraphNode[];
  byPosition: ReadonlyMap<number, GraphNode>;
  width: number;
  height: number;
} {
  const rowHeight = 36;
  const colWidth = 44;
  const padX = 28;
  const padY = 24;

  const nodes: GraphNode[] = [];
  const byPosition = new Map<number, GraphNode>();
  let maxIndent = 0;

  for (let i = 0; i < vertices.length; i++) {
    const vertex = vertices[i]!;
    if (vertex.indent > maxIndent) maxIndent = vertex.indent;
    const node: GraphNode = {
      vertex,
      x: padX + vertex.indent * colWidth,
      y: padY + i * rowHeight,
    };
    nodes.push(node);
    byPosition.set(vertex.position, node);
  }

  return {
    nodes,
    byPosition,
    width: Math.max(220, padX * 2 + (maxIndent + 1) * colWidth),
    height: Math.max(160, padY * 2 + Math.max(1, vertices.length) * rowHeight),
  };
}

/**
 * Full Bookmark Map drawer (`M`) matching Godot's `HistoryOverlay` + `HistoryMapView`:
 * - Left: scrollable indented bookmark list with inline rename, delete, current jewel,
 *   and bottom stone action buttons (Save, Load, Load JSON, Bookmarklets, Game Line, Notes, New Game).
 * - Right: interactive native SVG branching tree graph synced with hover & click.
 */
export function BookmarkMapOverlay({
  historyStore = defaultHistoryStore,
  interactionStore = defaultInteractionStore,
}: BookmarkMapOverlayProps) {
  const history = useHistoryStore(historyStore);
  const interaction = useInteractionStore(interactionStore);

  const [hoveredPos, setHoveredPos] = useState<number | null>(null);
  const [editingPos, setEditingPos] = useState<number | null>(null);
  const [editName, setEditName] = useState('');

  if (interaction.activeOverlay !== 'map') return null;

  const { historyMap, hasGameLine, activeLineIsGameLine, state } = history;
  const canShowCharts =
    state.players.length > 0 &&
    (state.round >= 1 ||
      state.phase === 'Playing' ||
      state.phase === 'RoundEndSpades' ||
      state.phase === 'Finished');
  const canShareGame = history.canUndo || history.canRedo || state.phase !== 'ChoosingGame';
  const layout = buildGraphLayout(historyMap.vertices);
  const close = () => interactionStore.setOverlay('none');

  const handleSave = async (saveAs: boolean) => {
    const json = historyStore.exportSaveJson();
    const suggestedName = historyStore.getSnapshot().activeFileName ?? defaultSaveFileName();
    const saved = saveAs
      ? await saveAsLocalFile(json, {
          suggestedName,
          types: TMCALC_FILE_TYPES,
        })
      : await saveLocalFile(json, {
          suggestedName,
          types: TMCALC_FILE_TYPES,
          existingHandle: historyStore.getActiveFileHandle(),
        });
    if (saved) {
      historyStore.setActiveFileHandle(saved.handle, saved.name);
      historyStore.showNote(`Saved ${saved.name}`);
    }
  };

  const handleLoad = async () => {
    const opened = await openLocalFile({
      accept: '.tmcalc,.json,application/json',
      types: TMCALC_FILE_TYPES,
    });
    if (!opened) return;
    const result = historyStore.loadSaveJson(opened.text, {
      handle: opened.handle,
      fileName: opened.name,
    });
    if (!result.ok && result.error) {
      historyStore.showNote(result.error);
    } else {
      interactionStore.clearTransient();
      if (!result.warning) {
        historyStore.showNote(`Loaded ${opened.name}`);
      }
      if (
        historyStore.getSnapshot().state.phase !== 'Finished' &&
        interactionStore.getSnapshot().activeOverlay === 'map'
      ) {
        close();
      }
    }
  };

  const handleJump = (vertex: MapVertex) => {
    if (vertex.bookmark) {
      historyStore.jumpToBookmark(vertex.bookmark);
    } else {
      historyStore.jumpToPosition(vertex.position);
    }
    interactionStore.clearTransient();
    close();
  };

  const commitRename = (vertex: MapVertex) => {
    if (vertex.bookmark && editName.trim().length > 0) {
      historyStore.renameBookmark(vertex.bookmark, editName.trim());
    }
    setEditingPos(null);
  };

  const atNode = layout.byPosition.get(historyMap.at);
  const towardsNode =
    historyMap.towards !== null ? layout.byPosition.get(historyMap.towards) : undefined;
  const knobX = atNode && towardsNode ? (atNode.x + towardsNode.x) / 2 : (atNode?.x ?? 28);
  const knobY = atNode && towardsNode ? (atNode.y + towardsNode.y) / 2 : (atNode?.y ?? 24);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-3"
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section
        aria-label="Bookmark Map"
        className="tm-stone-frame flex max-h-[88dvh] w-[min(96vw,64rem)] flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-[#3f5567]/70 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <IconSvg id="map" size={20} />
            <h2 className="m-0 text-sm font-bold text-[#f2f6f9]">Bookmark Map &amp; Timeline</h2>
          </div>
          <button type="button" onClick={close} className="tm-stone-key px-2.5 py-1 text-xs">
            Close (Esc)
          </button>
        </div>

        <div className="tm-scroll-drawer flex min-h-0 flex-1 flex-col gap-3 p-3 md:grid md:grid-cols-[minmax(280px,1.15fr)_minmax(240px,1fr)] md:overflow-hidden">
          {/* Left Column: Bookmark List + Stone Actions */}
          <div className="flex shrink-0 flex-col gap-2.5 md:min-h-0">
            <div className="tm-sunken tm-scroll-drawer max-h-[36dvh] min-h-[140px] flex-1 p-2 md:max-h-none">
              {historyMap.vertices.map((vertex) => {
                const isHere = historyMap.at === vertex.position && historyMap.towards === null;
                const isHovered = hoveredPos === vertex.position;
                const isEditing = editingPos === vertex.position;
                const label = vertex.bookmark?.name ?? 'Current branch end';

                return (
                  <div
                    key={vertex.position}
                    onMouseEnter={() => setHoveredPos(vertex.position)}
                    onMouseLeave={() => setHoveredPos(null)}
                    className={`flex items-center gap-1.5 rounded px-1.5 py-1 text-xs ${
                      isHere
                        ? 'bg-[#2b3f54] ring-1 ring-[#f0d27a]'
                        : isHovered
                          ? 'bg-[#1f2e3d]'
                          : ''
                    }`}
                    style={{ paddingLeft: `${8 + vertex.indent * 16}px` }}
                  >
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{
                        backgroundColor: isHere
                          ? '#fbba25'
                          : vertex.onGameLine
                            ? BOOKMARK_GOLD
                            : vertex.active
                              ? '#f2f6f9'
                              : '#5d7388',
                      }}
                      title={
                        isHere ? 'Current position' : vertex.onGameLine ? 'Game line' : 'Branch'
                      }
                    />

                    {vertex.bookmark && <IconSvg id="bookmarkFilled" size={14} />}

                    {isEditing ? (
                      <form
                        className="flex min-w-0 flex-1 items-center gap-1"
                        onSubmit={(e) => {
                          e.preventDefault();
                          commitRename(vertex);
                        }}
                      >
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          autoFocus
                          className="min-w-0 flex-1 rounded border border-[#566f86] bg-[#101820] px-1.5 py-0.5 text-xs text-[#f2f6f9]"
                        />
                        <button type="submit" className="tm-stone-key px-1.5 py-0.5 text-[11px]">
                          OK
                        </button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleJump(vertex)}
                        className="min-w-0 flex-1 truncate border-0 bg-transparent p-0 text-left text-xs font-medium text-[#f2f6f9] hover:text-[#f0d27a]"
                      >
                        {label}
                      </button>
                    )}

                    {vertex.bookmark && !isEditing && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPos(vertex.position);
                            setEditName(vertex.bookmark?.name ?? '');
                          }}
                          className="tm-stone-key px-1 py-0.5"
                          aria-label={`Rename ${label}`}
                          title="Rename bookmark"
                        >
                          <IconSvg id="pencil" size={13} />
                        </button>
                        {vertex.position > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              if (vertex.bookmark) {
                                historyStore.deleteBookmark(vertex.bookmark);
                              }
                            }}
                            className="tm-stone-key px-1 py-0.5"
                            aria-label={`Delete ${label}`}
                            title="Delete bookmark"
                          >
                            <IconSvg id="bin" size={13} />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => void handleSave(false)}
                title={
                  history.activeFileName
                    ? `Save to ${history.activeFileName} (Ctrl+S)`
                    : 'Save (.tmcalc) (Ctrl+S)'
                }
                className="tm-stone-key px-2.5 py-1 text-xs"
              >
                Save (.tmcalc)
              </button>

              <button
                type="button"
                onClick={() => void handleSave(true)}
                title="Save As (.tmcalc) (Ctrl+Shift+S)"
                className="tm-stone-key px-2.5 py-1 text-xs"
              >
                Save As…
              </button>

              <button
                type="button"
                onClick={() => void handleLoad()}
                title="Load (.tmcalc) (Ctrl+O)"
                className="tm-stone-key px-2.5 py-1 text-xs"
              >
                Load (.tmcalc)
              </button>

              <button
                type="button"
                onClick={() => interactionStore.setOverlay('share')}
                disabled={!canShareGame}
                className="tm-stone-key px-2.5 py-1 text-xs"
              >
                Share Link
              </button>

              {canShowCharts && (
                <button
                  type="button"
                  onClick={() => interactionStore.setOverlay('charts')}
                  className="tm-stone-key px-2.5 py-1 text-xs"
                >
                  Charts
                </button>
              )}

              <button
                type="button"
                onClick={() => interactionStore.setOverlay('import')}
                className="tm-stone-key px-2.5 py-1 text-xs"
              >
                Load JSON
              </button>

              <button
                type="button"
                onClick={() => interactionStore.openBookmarklet('bga')}
                className="tm-stone-key px-2.5 py-1 text-xs"
              >
                BGA Bookmarklet
              </button>

              <button
                type="button"
                onClick={() => interactionStore.openBookmarklet('snellman')}
                className="tm-stone-key px-2.5 py-1 text-xs"
              >
                Snellman Bookmarklet
              </button>

              <button
                type="button"
                onClick={() => historyStore.markGameLine()}
                disabled={activeLineIsGameLine && hasGameLine}
                className="tm-stone-key px-2.5 py-1 text-xs"
              >
                Mark as game line
              </button>

              <button
                type="button"
                onClick={() => {
                  historyStore.returnToGameLine();
                  interactionStore.clearTransient();
                  close();
                }}
                disabled={!hasGameLine || activeLineIsGameLine}
                className="tm-stone-key px-2.5 py-1 text-xs"
              >
                Back to game line
              </button>

              <button
                type="button"
                onClick={() => interactionStore.setOverlay('notes')}
                className="tm-stone-key px-2.5 py-1 text-xs"
              >
                Open Notes
              </button>

              <button
                type="button"
                onClick={() => {
                  historyStore.reset();
                  interactionStore.reset();
                }}
                className="tm-stone-key px-2.5 py-1 text-xs text-[#ffb3b3]"
              >
                New Game
              </button>
            </div>
          </div>

          {/* Right Column: Interactive SVG Branching Tree Graph */}
          <div className="tm-sunken tm-scroll-drawer min-h-[220px] shrink-0 p-2 md:min-h-0">
            <svg
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              width={layout.width}
              height={layout.height}
              role="img"
              aria-label="History branching tree graph"
              className="mx-auto block"
            >
              {/* Edges */}
              {layout.nodes.map((node) => {
                if (node.vertex.from === null) return null;
                const parent = layout.byPosition.get(node.vertex.from);
                if (!parent) return null;

                const stroke = node.vertex.onGameLine
                  ? BOOKMARK_GOLD
                  : node.vertex.active
                    ? '#f2f6f9'
                    : UI_STONE_LIGHT;
                const d =
                  parent.x === node.x
                    ? `M ${parent.x} ${parent.y} L ${node.x} ${node.y}`
                    : `M ${parent.x} ${parent.y} C ${parent.x} ${node.y - 14}, ${node.x} ${parent.y + 14}, ${node.x} ${node.y}`;

                return (
                  <path
                    key={`edge-${parent.vertex.position}-${node.vertex.position}`}
                    d={d}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={node.vertex.active || node.vertex.onGameLine ? 2.5 : 1.75}
                    strokeLinecap="round"
                  />
                );
              })}

              {/* Vertices */}
              {layout.nodes.map((node) => {
                const isHovered = hoveredPos === node.vertex.position;
                const isBookmarked = node.vertex.bookmark !== null;
                return (
                  <g
                    key={`node-${node.vertex.position}`}
                    transform={`translate(${node.x}, ${node.y})`}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredPos(node.vertex.position)}
                    onMouseLeave={() => setHoveredPos(null)}
                    onClick={() => handleJump(node.vertex)}
                  >
                    <circle
                      r={isHovered ? 10 : 7}
                      fill={isBookmarked ? BOOKMARK_GOLD : '#566f86'}
                      stroke="#101820"
                      strokeWidth={2}
                    />
                    <text
                      x={14}
                      y={4}
                      fill={isHovered ? '#fbba25' : '#d5e0ec'}
                      fontSize={11}
                      fontWeight={isHovered ? 700 : 500}
                    >
                      {node.vertex.bookmark?.name ?? 'Branch end'}
                    </text>
                  </g>
                );
              })}

              {/* Current Position Knob */}
              <circle
                cx={knobX}
                cy={knobY}
                r={5.5}
                fill="#fbba25"
                stroke="#ffffff"
                strokeWidth={2}
                pointerEvents="none"
              />
            </svg>
          </div>
        </div>
      </section>
    </div>
  );
}
