import {
  PARCHMENT_BOTTOM,
  PARCHMENT_EDGE,
  PARCHMENT_TOP,
  TRACK_COLORS,
  UI_STONE_DARK,
  UI_STONE_LIGHT,
  type IconId,
} from '@art/index';
import { describeRoundTile, isZeroIncome, ROUND_TILES, type Track } from '@core/index';
import { animAnchorRoundTile } from '@ui/anim-anchors';
import { IconSvg } from '@ui/primitives';

export interface RoundTileCardProps {
  readonly tileId: number | null;
  readonly roundNumber?: number;
  readonly isPast?: boolean;
  readonly isCurrent?: boolean;
  readonly selected?: boolean;
  readonly orderBadge?: number;
  readonly compact?: boolean;
  readonly animAnchor?: string;
  readonly onClick?: () => void;
  readonly className?: string;
}

function trackStepIcon(track: Track): IconId {
  switch (track) {
    case 'Fire':
      return 'fireStep';
    case 'Water':
      return 'waterStep';
    case 'Earth':
      return 'earthStep';
    case 'Air':
      return 'airStep';
  }
}

export function RoundTileCard({
  tileId,
  roundNumber,
  isPast = false,
  isCurrent = false,
  selected = false,
  orderBadge,
  compact = false,
  animAnchor,
  onClick,
  className = '',
}: RoundTileCardProps) {
  const tile = tileId !== null ? (ROUND_TILES[tileId] ?? null) : null;
  const iconSize = compact ? 22 : 28;
  const anchor =
    animAnchor ?? (roundNumber !== undefined ? animAnchorRoundTile(roundNumber) : undefined);

  const borderColor = isCurrent || selected ? '#fbba25' : PARCHMENT_EDGE;
  const ringClass =
    isCurrent || selected
      ? 'ring-2 ring-amber-400/90 shadow-[0_0_12px_rgba(251,186,37,0.45)]'
      : 'hover:brightness-110';

  const inner =
    tile === null ? (
      <div
        className="flex h-full w-full items-center justify-center rounded-md border-2 text-xs font-semibold text-slate-300/85"
        style={{
          background: `linear-gradient(180deg, ${UI_STONE_LIGHT} 0%, ${UI_STONE_DARK} 100%)`,
          borderColor: isCurrent || selected ? '#fbba25' : '#22303b',
        }}
      >
        {roundNumber !== undefined ? `R${roundNumber}` : '—'}
      </div>
    ) : (
      <div
        className="relative flex h-full w-full items-center justify-between gap-1.5 rounded-md border-2 px-2 py-1"
        style={{
          background: `linear-gradient(180deg, ${PARCHMENT_TOP} 0%, ${PARCHMENT_BOTTOM} 100%)`,
          borderColor,
        }}
      >
        {/* Left: Scoring trigger + VP */}
        <div className="flex items-center gap-1">
          {tile.victoryPointsPerBuilding > 0 && (
            <>
              <IconSvg
                id={
                  tile.scoredBuildings.includes('Stronghold')
                    ? 'whenBigBuilding'
                    : tile.scoredBuildings.includes('TradingPost')
                      ? 'whenTradingPost'
                      : tile.scoredBuildings.includes('Temple')
                        ? 'whenTemple'
                        : 'whenDwelling'
                }
                size={iconSize}
              />
              <IconSvg id="points" size={iconSize - 2} count={tile.victoryPointsPerBuilding} />
            </>
          )}
          {tile.victoryPointsPerSpade > 0 && (
            <>
              <IconSvg id="spade" size={iconSize} />
              <IconSvg id="points" size={iconSize - 2} count={tile.victoryPointsPerSpade} />
            </>
          )}
          {tile.victoryPointsPerTown > 0 && (
            <>
              <IconSvg id="town" size={iconSize} />
              <IconSvg id="points" size={iconSize - 2} count={tile.victoryPointsPerTown} />
            </>
          )}
        </div>

        {/* Center divider */}
        <div className="h-7 w-px shrink-0 bg-amber-950/35" aria-hidden="true" />

        {/* Right: End-of-round cult reward */}
        <div className="flex items-center gap-1">
          {tile.track !== null && (
            <>
              <div
                className="flex items-center gap-0.5 rounded px-1 py-0.5"
                style={{ backgroundColor: `${TRACK_COLORS[tile.track]}2e` }}
              >
                <IconSvg
                  id={trackStepIcon(tile.track)}
                  size={iconSize - 4}
                  count={tile.stepsPerReward > 1 ? tile.stepsPerReward : undefined}
                />
              </div>
              <span className="text-[11px] font-bold text-amber-950" aria-hidden="true">
                →
              </span>
              {tile.spadesPerReward > 0 && (
                <IconSvg
                  id="spade"
                  size={iconSize - 2}
                  count={tile.spadesPerReward > 1 ? tile.spadesPerReward : undefined}
                />
              )}
              {!isZeroIncome(tile.reward) && (
                <>
                  {tile.reward.coins > 0 && (
                    <IconSvg id="coin" size={iconSize - 2} count={tile.reward.coins} />
                  )}
                  {tile.reward.workers > 0 && (
                    <IconSvg id="worker" size={iconSize - 2} count={tile.reward.workers} />
                  )}
                  {tile.reward.priests > 0 && (
                    <IconSvg id="priest" size={iconSize - 2} count={tile.reward.priests} />
                  )}
                  {tile.reward.power > 0 && (
                    <IconSvg id="powerGain" size={iconSize - 2} count={tile.reward.power} />
                  )}
                </>
              )}
            </>
          )}
          {tile.coinsPerPriestOnTracks > 0 && (
            <>
              <IconSvg id="priest" size={iconSize - 4} />
              <span className="text-[11px] font-bold text-amber-950" aria-hidden="true">
                →
              </span>
              <IconSvg id="coin" size={iconSize - 2} count={tile.coinsPerPriestOnTracks} />
            </>
          )}
        </div>

        {/* Round number badge on left edge */}
        {roundNumber !== undefined && (
          <span
            className={`pointer-events-none absolute -top-1.5 -left-1.5 flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold shadow ${
              isCurrent
                ? 'border-slate-950 bg-amber-400 text-slate-950'
                : 'border-slate-900 bg-slate-800 text-slate-100'
            }`}
          >
            {roundNumber}
          </span>
        )}

        {/* Chosen order badge during setup */}
        {orderBadge !== undefined && (
          <span className="pointer-events-none absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full border-2 border-slate-950 bg-amber-400 text-xs font-extrabold text-slate-950 shadow">
            {orderBadge}
          </span>
        )}
      </div>
    );

  const label =
    tileId !== null
      ? `${roundNumber !== undefined ? `Round ${roundNumber}: ` : ''}${describeRoundTile(tileId).replace(/\n/g, '; ')}`
      : roundNumber !== undefined
        ? `Round ${roundNumber} empty slot`
        : 'Empty round tile slot';

  const baseClass = `relative block text-left transition ${compact ? 'h-11 w-36' : 'h-14 w-44'} ${
    isPast ? 'opacity-45 saturate-50' : ''
  } ${ringClass} ${className}`;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        data-anim-anchor={anchor}
        title={tileId !== null ? describeRoundTile(tileId) : undefined}
        aria-label={label}
        aria-pressed={selected || undefined}
        className={`${baseClass} cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400`}
      >
        {inner}
      </button>
    );
  }

  return (
    <div
      data-anim-anchor={anchor}
      title={tileId !== null ? describeRoundTile(tileId) : undefined}
      aria-label={label}
      className={baseClass}
    >
      {inner}
    </div>
  );
}
