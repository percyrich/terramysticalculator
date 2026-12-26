import type { Faction } from './enums';
import { officialLandscapeName } from './landscapes';

export interface LandscapeText {
  readonly name: string;
  readonly prerequisite: string;
  readonly cost: string;
  readonly effect: string;
  readonly side: string | null;
  readonly power: string | null;
}

export interface LandscapeIdea {
  readonly name: string;
  readonly cost: string;
  readonly effect: string;
  readonly sideA: string | null;
  readonly sideB: string | null;
  readonly effectB: string | null;
  readonly onRiver: boolean;
  readonly power: number;
}

export function isTwoSidedIdea(idea: LandscapeIdea): boolean {
  return idea.effectB !== null;
}

export const LANDSCAPE_TEXT_NONE = 'None';
export const LANDSCAPE_TEXT_TRANSFORMING = 'Transforming';

function textFor(
  faction: Faction,
  prerequisite: string,
  cost: string,
  effect: string,
): LandscapeText {
  return Object.freeze({
    name: officialLandscapeName(faction),
    prerequisite,
    cost,
    effect,
    side: null,
    power: null,
  });
}

function idea(
  name: string,
  cost: string,
  effect: string,
  extra: Partial<Pick<LandscapeIdea, 'sideA' | 'sideB' | 'effectB' | 'onRiver' | 'power'>> = {},
): LandscapeIdea {
  return Object.freeze({
    name,
    cost,
    effect,
    sideA: extra.sideA ?? null,
    sideB: extra.sideB ?? null,
    effectB: extra.effectB ?? null,
    onRiver: extra.onRiver ?? false,
    power: extra.power ?? 1,
  });
}

export function officialLandscapeText(faction: Faction): LandscapeText | null {
  switch (faction) {
    case 'Auren':
      return textFor(
        faction,
        LANDSCAPE_TEXT_NONE,
        LANDSCAPE_TEXT_TRANSFORMING,
        'Each time the Auren reach space 10 of a cult track, they gain 4 VP.',
      );
    case 'Witches':
      return textFor(
        faction,
        '2 Temples',
        LANDSCAPE_TEXT_TRANSFORMING,
        'Each time the Witches found a town, they choose either their usual 5 VP or 3 steps on one cult track.',
      );
    case 'Alchemists':
      return textFor(
        faction,
        'Stronghold',
        LANDSCAPE_TEXT_TRANSFORMING,
        'Once, on placing: the Alchemists advance shipping and/or the spade track without the priest cost. Other costs are paid and VP gained as usual.',
      );
    case 'Darklings':
      return textFor(
        faction,
        'Stronghold',
        LANDSCAPE_TEXT_TRANSFORMING,
        'Counts as a Dwelling for every tile that gives VP for Dwellings.',
      );
    case 'Cultists':
      return textFor(
        faction,
        LANDSCAPE_TEXT_NONE,
        LANDSCAPE_TEXT_TRANSFORMING,
        'No effect during play. In the final cult scoring the Cultists win ties: they count as half a step ahead on every track.',
      );
    case 'Halflings':
      return textFor(
        faction,
        'Stronghold',
        LANDSCAPE_TEXT_TRANSFORMING,
        'Transforming a hex directly next to the Driller needs 1 fewer spade (at least 1).',
      );
    case 'Dwarves':
      return textFor(
        faction,
        LANDSCAPE_TEXT_NONE,
        LANDSCAPE_TEXT_TRANSFORMING,
        'Tunneling from the Great Tunnel may pass 2 hexes instead of 1. Spades from cult bonuses may be used with tunneling, with no workers paid for the tunnel.',
      );
    case 'Engineers':
      return textFor(
        faction,
        LANDSCAPE_TEXT_NONE,
        LANDSCAPE_TEXT_TRANSFORMING,
        "The Engineers may build Land Bridges: from a corner of the Bridge Tower, along the edge shared by the two hexes at that corner, whether they are river or land, occupied or not. A Land Bridge uses a bridge piece, doesn't change adjacency, and counts as a bridge for the Stronghold's bridge VP.",
      );
    case 'Mermaids':
      return textFor(
        faction,
        LANDSCAPE_TEXT_NONE,
        '1 spade',
        "Placed on a river hex directly next to a Mermaid structure. Other players can still use that river hex for expansion and indirect adjacency. Shipping works from it as from any structure. It joins a town only by the Mermaids' choice, with the key placed on the Coral Reef.",
      );
    case 'Swarmlings':
      return textFor(
        faction,
        'Sanctuary',
        LANDSCAPE_TEXT_TRANSFORMING,
        'A town holding the Breeding Ground keeps growing. At power 14 it takes a second town tile, at 21 a third, at 28 a fourth. With the Fire 2 favor: 12, 18, 24.',
      );
    case 'ChaosMagicians':
      return textFor(
        faction,
        'Stronghold',
        'Free with the Stronghold',
        'When the Stronghold is built, the Chaos Portal may be placed at once on any free Wasteland hex, anywhere on the map.',
      );
    case 'Giants':
      return textFor(
        faction,
        'Temple',
        LANDSCAPE_TEXT_TRANSFORMING,
        'Once, on placing: the Giants advance one free step on the spade track, gaining its usual 6 VP.',
      );
    case 'Fakirs':
      return textFor(
        faction,
        LANDSCAPE_TEXT_NONE,
        LANDSCAPE_TEXT_TRANSFORMING,
        'The Fakirs gain 2 coins every time they use their carpet flight.',
      );
    case 'Nomads':
      return textFor(
        faction,
        'Trading House',
        'Transforming or Sandstorm',
        'When another player builds next to the Trading Camp, the Nomads take power as usual or exactly 1 coin instead, losing no VP.',
      );
    case 'IceMaidens':
      return textFor(
        faction,
        LANDSCAPE_TEXT_NONE,
        LANDSCAPE_TEXT_TRANSFORMING,
        'The Ice Maidens gain 1 spade every time they build a Temple, and must spend it at once.',
      );
    case 'Yetis':
      return textFor(
        faction,
        LANDSCAPE_TEXT_NONE,
        LANDSCAPE_TEXT_TRANSFORMING,
        'Once, on placing: the Yetis place 2 power tokens from the supply in bowl III.',
      );
    case 'Acolytes':
      return textFor(
        faction,
        LANDSCAPE_TEXT_NONE,
        '3 steps down one cult track (transforming any terrain except Ice)',
        'The Acolytes also gain power for power thresholds they pass while moving down cult tracks.',
      );
    case 'Dragonlords':
      return textFor(
        faction,
        'Sanctuary',
        LANDSCAPE_TEXT_TRANSFORMING,
        'At the start of every round, the Dragonlords place 1 power token from the supply in bowl III.',
      );
    case 'Riverwalkers':
      return textFor(
        faction,
        LANDSCAPE_TEXT_NONE,
        '1 priest',
        'Placed on a river hex directly next to a Riverwalker structure. Other players can still use that river hex for expansion and indirect adjacency. Shipping works from it as from any structure.',
      );
    case 'Shapeshifters':
      return textFor(
        faction,
        LANDSCAPE_TEXT_NONE,
        LANDSCAPE_TEXT_TRANSFORMING,
        "Once, on placing: the Shapeshifters shift for free to any home terrain that is not an opponent's.",
      );
    default:
      return null;
  }
}

// ---------- 더 IKM revisions ----------

export function ikmLandscapeText(faction: Faction): LandscapeText | null {
  switch (faction) {
    case 'Swarmlings':
      return textFor(
        faction,
        LANDSCAPE_TEXT_NONE,
        LANDSCAPE_TEXT_TRANSFORMING,
        'A town holding the Breeding Ground keeps growing. At power 14 it takes a second town tile, at 21 a third, at 28 a fourth. Fire 2 lowers only the first town: 13, 20, 27.',
      );
    case 'Alchemists':
      return textFor(
        faction,
        LANDSCAPE_TEXT_NONE,
        LANDSCAPE_TEXT_TRANSFORMING,
        'Once, on placing: the Alchemists advance the spade track once or twice without the priest cost. Other costs are paid and VP gained as usual.',
      );
    case 'Darklings':
      return textFor(
        faction,
        LANDSCAPE_TEXT_NONE,
        LANDSCAPE_TEXT_TRANSFORMING,
        'The Darklings gain 2 VP whenever they both gain a spade by spending a priest and spend that spade adjacent to this landscape.',
      );
    case 'Cultists':
      return textFor(
        faction,
        LANDSCAPE_TEXT_NONE,
        LANDSCAPE_TEXT_TRANSFORMING,
        'When another player builds or upgrades next to the Cult Palace: if the Cultists take the power, that player advances 1 step on a cult track of their choice; if the Cultists decline, that player gains 1 power.',
      );
    case 'ChaosMagicians':
      return textFor(
        faction,
        LANDSCAPE_TEXT_NONE,
        LANDSCAPE_TEXT_TRANSFORMING,
        'After placing, the Chaos Magicians take another action at once. Their Stronghold costs 1 worker and 1 coin less when built directly next to the Chaos Portal.',
      );
    case 'Fakirs':
      return textFor(
        faction,
        LANDSCAPE_TEXT_NONE,
        LANDSCAPE_TEXT_TRANSFORMING,
        "A carpet flight starting from the Flight School has +1 range and gives 2 coins and 2 power. The extra range doesn't count for the network.",
      );
    case 'IceMaidens':
      return textFor(
        faction,
        LANDSCAPE_TEXT_NONE,
        LANDSCAPE_TEXT_TRANSFORMING,
        'Every time they build a Temple, the Ice Maidens may spend 1 spade at once on a hex directly next to that Temple or to Winterfall.',
      );
    case 'Acolytes':
      return textFor(
        faction,
        LANDSCAPE_TEXT_NONE,
        '3 steps down one cult track (transforming any terrain except Ice)',
        'For each spade from a cult bonus, the Acolytes may turn a hex directly next to the Altar into Volcano instead of taking the cult step. (Transform only; no build.)',
      );
    case 'Dragonlords':
      return textFor(
        faction,
        LANDSCAPE_TEXT_NONE,
        LANDSCAPE_TEXT_TRANSFORMING,
        'Every time the Dragonlords pass with their Sanctuary built, they place 1 power token from the supply in bowl III.',
      );
    case 'Shapeshifters':
      return textFor(
        faction,
        LANDSCAPE_TEXT_NONE,
        LANDSCAPE_TEXT_TRANSFORMING,
        "On placing, the Shapeshifters may switch to the terrain the hex had before the transform. If that is another player's home terrain, they switch instead to the nearest terrain on the wheel that isn't (their choice on a tie). At their next pass they switch back, unless they have shifted with their Stronghold since.",
      );
    default: {
      const official = officialLandscapeText(faction);
      return official ? Object.freeze({ ...official, prerequisite: LANDSCAPE_TEXT_NONE }) : null;
    }
  }
}

// ---------- Nafghar (fan factions) ----------

const EMERGENCY_DEPARTMENT =
  'Once, on placing: the Treasurers take up to 2 workers and 3 coins out of the Safe, add as many from the supply, and put them all on their faction board.';
const MINT =
  'Every income phase, after putting resources into the Safe, the Treasurers may take up to 2 workers and 2 coins out of it, add as many from the supply, and put them all on their faction board.';

const EMPTY_IDEAS: readonly LandscapeIdea[] = Object.freeze([]);

const NAFGHAR_IDEAS: Readonly<Partial<Record<Faction, readonly LandscapeIdea[]>>> = Object.freeze({
  Architects: Object.freeze([
    idea(
      'Bridgehead',
      LANDSCAPE_TEXT_TRANSFORMING,
      "Terraforming and building on a hex joined to the Bridgehead by one of the Architects' bridges needs 2 fewer spades (instead of 1 fewer).",
    ),
    idea(
      'Planning Office',
      LANDSCAPE_TEXT_TRANSFORMING,
      'After passing in round 6, the Architects gain 5 VP for each of their towns where every building is a Dwelling, or every building is a Trading House, or every building is a Temple or the Sanctuary. Bridges may be part of these towns.',
    ),
  ]),
  Archivists: Object.freeze([
    idea(
      'Esoteric Vault',
      LANDSCAPE_TEXT_TRANSFORMING,
      'Every time the Archivists pass and take a new bonus card, they advance 1 step on any cult track for each coin on that card.',
    ),
  ]),
  Atlanteans: Object.freeze([
    idea(
      'Tidal Forum',
      LANDSCAPE_TEXT_TRANSFORMING,
      "A town holding the Tidal Forum needs 1 less total power (on top of Fire 2). If the Tidal Forum is in a town with the Atlanteans' Stronghold, the Stronghold's 20 VP needs 12 power instead of 16.",
    ),
    idea(
      'Abyssal Quarry',
      LANDSCAPE_TEXT_TRANSFORMING,
      'A bridge the Atlanteans build with their faction ability costs only 1 worker.',
    ),
    idea(
      'Sunken Spire',
      '1 spade',
      'Placed on a river hex directly next to an Atlantean structure. Other players can still use that river hex for expansion and indirect adjacency. Shipping works from it as from any structure.',
      { onRiver: true },
    ),
  ]),
  ChashDallah: Object.freeze([
    idea(
      'Grand Eyrie',
      LANDSCAPE_TEXT_TRANSFORMING,
      'Every time the Chash Dallah advance on the income track, they gain 2 VP.',
    ),
    idea(
      'Flocking Office',
      LANDSCAPE_TEXT_TRANSFORMING,
      'Once, on placing: the Chash Dallah advance up to 4 times on the income track without the coin cost. Workers are paid and VP gained as usual.',
    ),
    idea(
      'Roost of the Exchequer',
      LANDSCAPE_TEXT_TRANSFORMING,
      'A power action the Chash Dallah pay in coins with their Stronghold ability costs 1 coin less.',
    ),
  ]),
  ChildrenOfTheWyrm: Object.freeze([
    idea(
      'Brood Pit',
      LANDSCAPE_TEXT_TRANSFORMING,
      'When another player builds or upgrades next to the Brood Pit, taking power costs the Children of the Wyrm 2 VP less instead of 1 less (at least 0).',
    ),
    idea(
      'Subterranean Siphon',
      LANDSCAPE_TEXT_TRANSFORMING,
      'Every time at least one opponent takes power from a Children of the Wyrm build, the Children of the Wyrm may put 1 power token from the supply into bowl I.',
    ),
  ]),
  Conspirators: Object.freeze([
    idea(
      'Hall of the Covenant',
      LANDSCAPE_TEXT_TRANSFORMING,
      'Once, on placing: the Conspirators take a 3-step favor tile of a cult where their marker is on space 0.',
    ),
  ]),
  Djinni: Object.freeze([
    idea(
      'Esoteric Bazaar',
      LANDSCAPE_TEXT_TRANSFORMING,
      'Every time the Djinni gain a priest while their priest supply is empty, they take 2 workers instead.',
    ),
    idea(
      'Mirage Gallery',
      LANDSCAPE_TEXT_TRANSFORMING,
      'Every time the Djinni gain a priest while their priest supply is empty, they may take one of their priests from the cult board back to their faction board. Their cult marker does not move back.',
    ),
  ]),
  DynionGeifr: Object.freeze([
    idea(
      'High Pasture',
      LANDSCAPE_TEXT_TRANSFORMING,
      "If placing the High Pasture completes the Dynion Geifr's fifth town, they gain 10 VP.",
      { power: 2 },
    ),
    idea(
      "Shepherd's Fold",
      LANDSCAPE_TEXT_TRANSFORMING,
      "Once, on placing: if the Dynion Geifr hold no Earth 1, Water 1 or Air 1 favor tile, they gain 1 VP for each of their structures, the Shepherd's Fold included.",
      { power: 2 },
    ),
  ]),
  Enlightened: Object.freeze([
    idea(
      'Temple of Insight',
      LANDSCAPE_TEXT_TRANSFORMING,
      'Power actions cost the Enlightened 1 more power but give their effect twice. The single-spade action still gives only one build. The Enlightened may no longer take the 2-spade action.',
    ),
  ]),
  Goblins: Object.freeze([
    idea(
      'Sprawling Market',
      LANDSCAPE_TEXT_TRANSFORMING,
      'While the Goblins hold no treasures, they get +2 coins income.',
    ),
    idea(
      'Treasure Shrine',
      LANDSCAPE_TEXT_TRANSFORMING,
      'As their action, the Goblins may spend 1 treasure to choose a cult track and gain 1 priest for every 4 steps they have on it (1 priest at 4–7, 2 at 8–10).',
    ),
  ]),
  Prospectors: Object.freeze([
    idea(
      'Independent District',
      LANDSCAPE_TEXT_TRANSFORMING,
      "The Prospectors' Stronghold action also gives 1 coin for each of their own Trading Houses.",
    ),
    idea(
      'Gold Seam',
      LANDSCAPE_TEXT_TRANSFORMING,
      'Every time the Prospectors gain one or more spades, they also gain 2 coins (2 coins per gain, however many spades).',
    ),
  ]),
  TimeTravellers: Object.freeze([
    idea(
      'Perpetual Hourglass',
      LANDSCAPE_TEXT_TRANSFORMING,
      'Every time the Time Travellers score VP from a scoring tile, they may gain 1 power (once per tile when several score at once). Not on the turn it is placed.',
      {
        sideA: 'Happy times',
        sideB: 'Sad times',
        effectB:
          'Every time the Time Travellers build or upgrade and score no VP from a scoring tile, they may gain 1 power. Not on the turn it is placed.',
      },
    ),
    idea(
      'Time Rift',
      LANDSCAPE_TEXT_TRANSFORMING,
      "In the cult bonus phase the Time Travellers also get the next round's cult bonus, at double its requirement (e.g. 4 steps for a worker). After round 5, the next one is round 1's.",
      {
        sideA: 'Back to the future',
        sideB: 'Forward to the past',
        effectB:
          "In the cult bonus phase the Time Travellers also get the previous round's cult bonus, at double its requirement. Before round 1, the previous one is round 5's.",
      },
    ),
  ]),
  Treasurers: Object.freeze([
    idea(
      'Stock Exchange',
      LANDSCAPE_TEXT_TRANSFORMING,
      "In each income phase, for every 3 workers the Treasurers don't put into the Safe, 1 worker from the supply goes into the Safe; the same for every 3 coins.",
    ),
    idea('Emergency Department', LANDSCAPE_TEXT_TRANSFORMING, EMERGENCY_DEPARTMENT),
    idea('Mint', LANDSCAPE_TEXT_TRANSFORMING, MINT),
    idea('Emergency Department / Mint', LANDSCAPE_TEXT_TRANSFORMING, EMERGENCY_DEPARTMENT, {
      sideA: 'Emergency Department',
      sideB: 'Mint',
      effectB: MINT,
    }),
  ]),
  Wisps: Object.freeze([
    idea(
      'Glimmering Pool',
      LANDSCAPE_TEXT_TRANSFORMING,
      "When a spade from building a Trading House turns a hex to the Wisps' home terrain, they may place the Glimmering Pool on it at once. They may also place it, like a Dwelling, on a Lake hex they reach without a spade, or instead of the Dwelling from their Stronghold. Upgrading a Dwelling directly next to it to a Trading House always costs the reduced 3 coins.",
    ),
    idea(
      'Lantern Market',
      LANDSCAPE_TEXT_TRANSFORMING,
      "The Wisps' Trading Houses always cost 2 workers and 3 coins.",
    ),
  ]),
  Selkies: Object.freeze([
    idea(
      'Glacial Warden',
      LANDSCAPE_TEXT_TRANSFORMING,
      'A Dwelling the Selkies place on a river hex with their faction ability costs no extra worker if one of their bridges is on at least one of its edges.',
    ),
    idea(
      'Drift Ice',
      LANDSCAPE_TEXT_TRANSFORMING,
      "When terraforming to place the Drift Ice, the Selkies' shipping range is +1 (on top of the Stronghold's).",
    ),
  ]),
  SnowShamans: Object.freeze([
    idea(
      'Frozen Totem',
      LANDSCAPE_TEXT_TRANSFORMING,
      "Every time the Snow Shamans pass, before their faction ability, they gain 1 VP for each shipping and spade advance they haven't made yet.",
    ),
  ]),
});

export function nafgharLandscapeIdeas(faction: Faction): readonly LandscapeIdea[] {
  return NAFGHAR_IDEAS[faction] ?? EMPTY_IDEAS;
}
