import {
  factionLandscapeUrl,
  PIECE_OUTLINE,
  PLAYER_COLORS,
  type RenderablePieceKind,
} from '@art/index';
import { hasLandscape, isInGame, playerColor, playerOf } from '@core/index';
import { defaultInteractionStore, useHistoryStore, useInteractionStore } from '@store/index';
import { IconSvg, PieceSvg } from '@ui/primitives';
import { KeyTileCard } from '@ui/tiles';

const NEUTRAL_PURPLE = '#8a3b8f';

export function DragGhost() {
  const { state } = useHistoryStore();
  const { drag } = useInteractionStore();

  if (drag === null || !drag.isDragging) return null;

  const { target, x, y } = drag;

  const colorFor = (faction: typeof state.activePlayer) =>
    faction !== null && isInGame(state, faction)
      ? playerColor(playerOf(state, faction))
      : undefined;

  const renderLandscapeGhost = () => {
    if (target.kind !== 'piece' || target.piece.kind !== 'Landscape') return null;
    const owner = target.piece.owner;
    const player = isInGame(state, owner) ? playerOf(state, owner) : null;
    const side =
      player !== null && hasLandscape(state, owner)
        ? player.landscapeSide
        : defaultInteractionStore.landscapeSideFor(owner);
    const url = factionLandscapeUrl(owner, player?.landscapeIdea, side);
    const fill = player ? PLAYER_COLORS[playerColor(player)] : '#f1f5f8';

    if (!url) {
      return <PieceSvg kind="Plate" color={colorFor(owner)} size={48} />;
    }

    return (
      <div
        className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border-2"
        style={{
          backgroundColor: fill,
          borderColor: PIECE_OUTLINE,
          boxShadow: `0 0 0 2px ${fill}`,
        }}
      >
        <img src={url} alt="" className="h-full w-full rounded-full object-cover" />
      </div>
    );
  };

  return (
    <div
      className="pointer-events-none fixed top-0 left-0 z-50 drop-shadow-[0_8px_16px_rgba(0,0,0,0.65)]"
      style={{
        transform: `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`,
      }}
      aria-hidden="true"
    >
      {target.kind === 'piece' &&
        (target.piece.kind === 'Landscape' ? (
          renderLandscapeGhost()
        ) : (
          <PieceSvg
            kind={target.piece.kind as RenderablePieceKind}
            color={colorFor(target.piece.owner)}
            size={48}
          />
        ))}
      {target.kind === 'bridge' && (
        <PieceSvg kind="Bridge" color={colorFor(target.faction)} size={48} />
      )}
      {target.kind === 'neutral' && (
        <PieceSvg kind={target.piece} fillHex={NEUTRAL_PURPLE} size={48} />
      )}
      {target.kind === 'powerToken' && <IconSvg id="powerToken" size={40} />}
      {target.kind === 'townKey' && <KeyTileCard tileId={target.tileId} compact />}
      {target.kind === 'worker' && <IconSvg id="worker" size={38} />}
      {target.kind === 'coin' && <IconSvg id="coin" size={38} />}
      {target.kind === 'bonus' && <IconSvg id="actionOctagon" size={42} />}
    </div>
  );
}
