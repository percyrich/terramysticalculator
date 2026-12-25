import type { RenderablePieceKind } from '@art/index';
import { isInGame, playerColor, playerOf } from '@core/index';
import { useHistoryStore, useInteractionStore } from '@store/index';
import { IconSvg, PieceSvg } from '@ui/primitives';
import { KeyTileCard } from '@ui/tiles';

export function DragGhost() {
  const { state } = useHistoryStore();
  const { drag } = useInteractionStore();

  if (drag === null || !drag.isDragging) return null;

  const { target, x, y } = drag;

  const colorFor = (faction: typeof state.activePlayer) =>
    faction !== null && isInGame(state, faction)
      ? playerColor(playerOf(state, faction))
      : undefined;

  return (
    <div
      className="pointer-events-none fixed top-0 left-0 z-50 drop-shadow-[0_8px_16px_rgba(0,0,0,0.65)]"
      style={{
        transform: `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`,
      }}
      aria-hidden="true"
    >
      {target.kind === 'piece' && (
        <PieceSvg
          kind={
            target.piece.kind === 'Landscape' ? 'Plate' : (target.piece.kind as RenderablePieceKind)
          }
          color={colorFor(target.piece.owner)}
          size={48}
        />
      )}
      {target.kind === 'bridge' && (
        <PieceSvg kind="Bridge" color={colorFor(target.faction)} size={48} />
      )}
      {target.kind === 'townKey' && <KeyTileCard tileId={target.tileId} compact />}
      {target.kind === 'worker' && <IconSvg id="worker" size={38} />}
      {target.kind === 'coin' && <IconSvg id="coin" size={38} />}
      {target.kind === 'bonus' && <IconSvg id="actionOctagon" size={42} />}
    </div>
  );
}
