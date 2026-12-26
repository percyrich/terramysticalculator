import { PLAYER_COLORS } from '@art/index';
import { factionName, type GameState, type PlayerState, type PowerOffer } from '@core/index';
import { defaultInteractionStore } from '@store/index';
import { dispatchMapMove } from './hex-map-helpers';
import type { HexCenter } from './hex-map-types';

export interface HexMapOverlaysLayerProps {
  readonly state: GameState;
  readonly active: PlayerState | null;
  readonly centers: readonly HexCenter[];
  readonly witchesBonusHex: number | null;
  readonly witchesTownStepsChosen: boolean;
  readonly activePowerOffer: PowerOffer | null;
  readonly canTakeCoinInstead: boolean;
}

export function HexMapOverlaysLayer({
  state,
  active,
  centers,
  witchesBonusHex,
  witchesTownStepsChosen,
  activePowerOffer,
  canTakeCoinInstead,
}: HexMapOverlaysLayerProps) {
  return (
    <>
      {/* Layer 7: Witches Town Bonus chips (5 VP vs 3 Cult Steps) */}
      {witchesBonusHex !== null && active !== null && centers[witchesBonusHex] && (
        <g
          transform={`translate(${centers[witchesBonusHex]!.x}, ${centers[witchesBonusHex]!.y - 24})`}
        >
          {/* 5 VP chip */}
          <g
            role="button"
            tabIndex={0}
            aria-label="Choose 5 Victory Points"
            transform="translate(-44, 0)"
            opacity={witchesTownStepsChosen ? 0.5 : 1}
            onClick={(e) => {
              e.stopPropagation();
              defaultInteractionStore.setWitchesTownStepsChosen(false);
              dispatchMapMove(state, {
                $type: 'ChooseTownBonus',
                player: active.faction,
                track: null,
              });
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                defaultInteractionStore.setWitchesTownStepsChosen(false);
                dispatchMapMove(state, {
                  $type: 'ChooseTownBonus',
                  player: active.faction,
                  track: null,
                });
              }
            }}
            className="cursor-pointer"
          >
            <circle r={32} fill={PLAYER_COLORS.Green} stroke="#fbba25" strokeWidth={4} />
            <text
              x={0}
              y={-3}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={18}
              fontWeight={900}
              fill="#ffffff"
            >
              5 VP
            </text>
          </g>

          {/* 3 Cult Steps chip */}
          <g
            role="button"
            tabIndex={0}
            aria-label="Choose 3 Cult Steps"
            transform="translate(44, 0)"
            onClick={(e) => {
              e.stopPropagation();
              defaultInteractionStore.setWitchesTownStepsChosen(!witchesTownStepsChosen);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                defaultInteractionStore.setWitchesTownStepsChosen(!witchesTownStepsChosen);
              }
            }}
            className="cursor-pointer"
          >
            <circle
              r={32}
              fill={PLAYER_COLORS.Green}
              stroke={witchesTownStepsChosen ? '#ffffff' : '#fbba25'}
              strokeWidth={witchesTownStepsChosen ? 5 : 4}
            />
            <text
              x={0}
              y={-7}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={16}
              fontWeight={900}
              fill="#ffffff"
            >
              +3
            </text>
            <text
              x={0}
              y={12}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={12}
              fontWeight={800}
              fill="#fde68a"
            >
              Steps
            </text>
          </g>
        </g>
      )}

      {/* Layer 8: Power Offer chip (+ optional Nomads TakeCoinInstead chip) over triggering hex */}
      {activePowerOffer && centers[activePowerOffer.hex] && (
        <g
          transform={`translate(${centers[activePowerOffer.hex]!.x}, ${centers[activePowerOffer.hex]!.y - 10})`}
        >
          <g
            role="button"
            tabIndex={0}
            aria-label={`${factionName(activePowerOffer.player)}: accept ${activePowerOffer.power} power${
              activePowerOffer.power > 1 ? ` for ${activePowerOffer.power - 1} VP` : ''
            }`}
            onClick={(e) => {
              e.stopPropagation();
              dispatchMapMove(state, { $type: 'AcceptPower', player: activePowerOffer.player });
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                dispatchMapMove(state, { $type: 'AcceptPower', player: activePowerOffer.player });
              }
            }}
            className="cursor-pointer"
          >
            <rect
              x={-72}
              y={-32}
              width={144}
              height={64}
              rx={14}
              fill="#24132e"
              stroke="#fbba25"
              strokeWidth={4}
            />
            <text x={0} y={-6} textAnchor="middle" fontSize={20} fontWeight={800} fill="#f0d27a">
              +{activePowerOffer.power} pw
              {activePowerOffer.power > 1 ? ` / -${activePowerOffer.power - 1} VP` : ''}
            </text>
            <text x={0} y={18} textAnchor="middle" fontSize={14} fontWeight={700} fill="#e2e8f0">
              {factionName(activePowerOffer.player)}
            </text>
          </g>

          {canTakeCoinInstead && (
            <g
              role="button"
              tabIndex={0}
              aria-label={`${factionName(activePowerOffer.player)}: take 1 coin instead`}
              transform="translate(108, 0)"
              onClick={(e) => {
                e.stopPropagation();
                dispatchMapMove(state, {
                  $type: 'TakeCoinInstead',
                  player: activePowerOffer.player,
                });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  dispatchMapMove(state, {
                    $type: 'TakeCoinInstead',
                    player: activePowerOffer.player,
                  });
                }
              }}
              className="cursor-pointer"
            >
              <circle r={30} fill="#b45309" stroke="#fbba25" strokeWidth={4} />
              <text
                x={0}
                y={1}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={18}
                fontWeight={900}
                fill="#fef3c7"
              >
                +1c
              </text>
            </g>
          )}
        </g>
      )}
    </>
  );
}
