import { useState } from 'react';
import { factionPortraitUrl, TERRAIN_COLORS } from '@art/index';
import {
  applyMove,
  FACTION_LIST,
  factionHomeTerrain,
  factionKind,
  factionName,
  gameOptionsOf,
  isFanFaction,
  landscapeIdeas,
  lateTerrainChooser,
  playerKind,
  TERRAIN_WHEEL,
  unchosenPassTiles,
  type Faction,
  type Terrain,
} from '@core/index';
import { defaultHistoryStore, defaultInteractionStore, useHistoryStore } from '@store/index';
import { ColorWheelOverlay } from '@ui/board';
import { FavorBankGrid, PassTileCard } from '@ui/tiles';

export interface FactionSelectScreenProps {
  readonly className?: string;
}

interface FactionGroup {
  readonly label: string;
  readonly colorHex: string;
  readonly factions: readonly Faction[];
}

export function FactionSelectScreen({ className = '' }: FactionSelectScreenProps) {
  const { state } = useHistoryStore();
  const options = gameOptionsOf(state);
  const [landscapePickFaction, setLandscapePickFaction] = useState<Faction | null>(null);

  const canConfirm = applyMove(state, { $type: 'ConfirmFactions' }).accepted;

  // Build terrain-grouped faction rows matching MainFactions.cs
  const groups: FactionGroup[] = [];
  for (const terrain of TERRAIN_WHEEL) {
    const list = FACTION_LIST.filter(
      (f) =>
        factionKind(f) === 'Base' &&
        factionHomeTerrain(f) === terrain &&
        (!isFanFaction(f) || options.fanFactions),
    );
    groups.push({ label: terrain, colorHex: TERRAIN_COLORS[terrain], factions: list });
  }
  if (options.fireAndIce) {
    const ice = FACTION_LIST.filter(
      (f) => factionKind(f) === 'Ice' && (!isFanFaction(f) || options.fanFactions),
    );
    const volcano = FACTION_LIST.filter(
      (f) => factionKind(f) === 'Volcano' && (!isFanFaction(f) || options.fanFactions),
    );
    const variable = FACTION_LIST.filter(
      (f) => factionKind(f) === 'Variable' && (!isFanFaction(f) || options.fanFactions),
    );
    groups.push(
      { label: 'Ice', colorHex: TERRAIN_COLORS.Ice, factions: ice },
      { label: 'Volcano', colorHex: TERRAIN_COLORS.Volcano, factions: volcano },
      { label: 'Variable', colorHex: '#94a3b8', factions: variable },
    );
  }

  // Starting terrain chooser (Fire & Ice Ice/Variable during ChoosingFactions, or Volcano in ChoosingSpecialTerrain)
  const terrainChooser =
    state.phase === 'ChoosingFactions'
      ? (state.players.find((p) => {
          const k = playerKind(p);
          return (k === 'Ice' || k === 'Variable') && p.startingTerrain === null;
        })?.faction ?? null)
      : state.phase === 'ChoosingSpecialTerrain'
        ? lateTerrainChooser(state)
        : null;

  // Ice Maidens favor owed during setup
  const favorChooser = state.players.find((p) => p.favorsOwed > 0) ?? null;

  // Archivists extra pass tile owed during setup
  const archivists = state.players.find((p) => p.extraBankTileOwed) ?? null;

  const handleFactionClick = (faction: Faction) => {
    const ideas = landscapeIdeas(state, faction);
    if (ideas.length > 1) {
      if (applyMove(state, { $type: 'AddPlayer', faction, landscapeIdea: 1 }).accepted) {
        setLandscapePickFaction(faction);
      }
      return;
    }
    defaultHistoryStore.dispatch({ $type: 'AddPlayer', faction });
  };

  const handleConfirm = () => {
    const res = defaultHistoryStore.dispatch({ $type: 'ConfirmFactions' });
    if (res.accepted) {
      defaultInteractionStore.clearTransient();
    }
  };

  const colClass = options.fanFactions ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2';

  return (
    <div
      className={`mx-auto flex w-full max-w-4xl flex-col items-center gap-4 px-4 py-5 ${className}`}
    >
      <div className="flex w-full items-center justify-between gap-2">
        <h2 className="text-base font-extrabold text-slate-100">
          Choose Factions ({state.players.length} / {state.factionCount})
        </h2>
        <button
          type="button"
          disabled={!canConfirm}
          onClick={handleConfirm}
          className={`rounded-xl border-2 px-5 py-2 text-xs font-extrabold transition ${
            canConfirm
              ? 'cursor-pointer border-amber-300 bg-amber-500 text-slate-950 shadow hover:bg-amber-400'
              : 'cursor-not-allowed border-slate-700 bg-slate-800 text-slate-500'
          }`}
        >
          Confirm Factions
        </button>
      </div>

      {/* Ice Maidens starting favor prompt */}
      {favorChooser !== null && (
        <div className="flex flex-col items-center gap-2 rounded-xl border-2 border-amber-400 bg-slate-900/90 p-3 shadow-lg">
          <span className="text-xs font-bold text-amber-200">
            {factionName(favorChooser.faction)} must choose a starting favor:
          </span>
          <FavorBankGrid compact />
        </div>
      )}

      {/* Archivists extra pass tile prompt */}
      {archivists !== null && (
        <div className="flex flex-col items-center gap-2 rounded-xl border-2 border-amber-400 bg-slate-900/90 p-3 shadow-lg">
          <span className="text-xs font-bold text-amber-200">
            {factionName(archivists.faction)} must add a pass tile to the bank:
          </span>
          <div className="flex flex-wrap justify-center gap-2">
            {unchosenPassTiles(state).map((tileId) => (
              <PassTileCard
                key={tileId}
                tileId={tileId}
                highlighted
                compact
                onClick={() => defaultHistoryStore.dispatch({ $type: 'AddPassTile', tile: tileId })}
              />
            ))}
          </div>
        </div>
      )}

      {/* Terrain-grouped faction grid */}
      <div className="flex w-full flex-col gap-2.5">
        {groups.map((group) => (
          <div
            key={group.label}
            className="flex items-center gap-2.5 rounded-xl border border-slate-700/80 bg-slate-900/60 p-2"
          >
            <div
              className="flex h-16 w-3 shrink-0 rounded-full"
              style={{ backgroundColor: group.colorHex }}
              title={group.label}
              aria-hidden="true"
            />
            <div className={`grid flex-1 gap-2 ${colClass}`}>
              {group.factions.map((faction) => {
                const playerIdx = state.players.findIndex((p) => p.faction === faction);
                const chosenPlayer = playerIdx >= 0 ? state.players[playerIdx] : null;
                const isChosen = chosenPlayer !== null;
                const canAdd =
                  !isChosen &&
                  applyMove(state, {
                    $type: 'AddPlayer',
                    faction,
                    landscapeIdea: landscapeIdeas(state, faction).length > 0 ? 1 : undefined,
                  }).accepted;

                return (
                  <button
                    key={faction}
                    type="button"
                    disabled={!canAdd}
                    onClick={() => handleFactionClick(faction)}
                    aria-label={`${factionName(faction)}${isChosen ? ` (player ${playerIdx + 1})` : ''}`}
                    className={`relative flex items-center gap-2.5 rounded-lg border-2 px-2.5 py-1.5 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
                      isChosen
                        ? 'border-white bg-slate-800/95 ring-2 ring-amber-400/75'
                        : canAdd
                          ? 'cursor-pointer border-slate-600 bg-slate-800/70 hover:border-amber-300 hover:bg-slate-700/80'
                          : 'cursor-not-allowed border-slate-800 bg-slate-900/50 opacity-40'
                    }`}
                  >
                    <img
                      src={factionPortraitUrl(faction)}
                      alt=""
                      loading="lazy"
                      className="h-12 w-12 shrink-0 rounded-full object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-extrabold text-slate-100">
                        {factionName(faction)}
                      </div>
                      {chosenPlayer?.startingTerrain && (
                        <span
                          className="mt-0.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold text-white shadow"
                          style={{
                            backgroundColor:
                              TERRAIN_COLORS[chosenPlayer.startingTerrain as Terrain],
                          }}
                        >
                          {chosenPlayer.startingTerrain}
                        </span>
                      )}
                    </div>

                    {isChosen && (
                      <span className="pointer-events-none absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full border-2 border-slate-950 bg-amber-400 text-xs font-extrabold text-slate-950 shadow">
                        {playerIdx + 1}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Landscape idea picker modal for fan factions with multiple landscapes */}
      {landscapePickFaction !== null && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Choose landscape for ${factionName(landscapePickFaction)}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setLandscapePickFaction(null);
          }}
        >
          <div className="flex w-full max-w-md flex-col gap-3 rounded-xl border-2 border-amber-400 bg-slate-900 p-4 shadow-2xl">
            <h3 className="text-sm font-extrabold text-slate-100">
              Choose Landscape for {factionName(landscapePickFaction)}
            </h3>
            <div className="flex flex-col gap-2">
              {landscapeIdeas(state, landscapePickFaction).map((idea, idx) => (
                <button
                  key={idea.name}
                  type="button"
                  onClick={() => {
                    defaultHistoryStore.dispatch({
                      $type: 'AddPlayer',
                      faction: landscapePickFaction,
                      landscapeIdea: idx + 1,
                    });
                    setLandscapePickFaction(null);
                  }}
                  className="flex cursor-pointer flex-col items-start gap-0.5 rounded-lg border border-slate-600 bg-slate-800 p-2.5 text-left hover:border-amber-400 hover:bg-slate-700"
                >
                  <span className="text-xs font-extrabold text-amber-300">{idea.name}</span>
                  <span className="text-[11px] text-slate-300">{idea.effect}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setLandscapePickFaction(null)}
              className="self-end rounded bg-slate-800 px-3 py-1 text-xs font-bold text-slate-300 hover:bg-slate-700"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Fire & Ice starting terrain wheel overlay */}
      {terrainChooser !== null && (
        <ColorWheelOverlay
          mode="startingTerrain"
          faction={terrainChooser}
          title={`${factionName(terrainChooser)}: Choose Starting Terrain`}
          onClose={() => {
            // Required choice; stays open until picked unless undone
          }}
        />
      )}
    </div>
  );
}
