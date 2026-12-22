# Special landscapes: every set, every landscape, every ruling

Updated 2026-12-22. This folder holds the two fan-made sources and this summary:
- `IKM - A proposal for revision of the original special landscapes.pdf`, by 더 IKM: the 더 IKM revisions set.
- `Nafghar - Some Thoughts on Landscapes for Fan Factions.pdf`, by Nafghar (Nov 2025): the Nafghar (FF) set.
- Not in this folder: the official set comes from the community rules (`TM_Special_Landscapes_RulesE_white`, errata v1.2, Feuerland).

Text conventions:
- Building names are capitalised.
- Third person, naming the faction (never "you").
- A tooltip says what the landscape does, not every global change its variant makes. The rules still follow the source in full.

---

## 1. Rules shared by every set

- Each faction has at most one special landscape. It is laid instead of a terrain tile when a hex is transformed to the faction's home terrain, in the Action phase only (never with spades between rounds).
- It is a structure with power 1 (unless its entry says otherwise). It counts for:
  - reach and adjacency;
  - towns;
  - power from neighbours, both ways;
  - networks and area scoring;
  - final scoring tiles;
  - the Trading House price next to opponents.

  It is none of the building types and is never upgraded.
- Ways to place one:
  1. On a hex just transformed to home terrain (free spades, a transform, a sandstorm), instead of the Dwelling that could go there.
  2. With free spades pending, spending them into home terrain.
  3. As the turn's action, paying the transform as usual (with a carpet flight or tunnel if that is how the hex is reached).

  A hex already of home terrain can't take it (exceptions: Wisps' Glimmering Pool, below).
- **2-spade rule:** within one batch of free spades (such as the 2-spade power action), a later spade can't go on a hex reached only through the landscape laid in that batch.
- **Keys and river hexes** [Andrew, 2026-11-09, revised 2026-11-16]:
  - No landscape goes on a hex holding a key, and no key goes on a hex already holding one.
  - No key goes on another faction's building or landscape.
  - No key goes on any river hex, except through the Mermaids' river town. That bars a faction's own river piece too, such as the Floating Palace or a Selkies river Dwelling.
- **Placing is the turn's action** only in the action case. Placing during free spades, on a hex just transformed, as the Chaos Portal (official) or instead of the Wisps' free Dwelling is not an action.
- **Setup** (game in progress):
  - A landscape can be put straight on the map; no prerequisite is checked when doing so.
  - SetupIssues reports "Landscape without its prerequisite". A higher building of the same line counts: a Sanctuary was a Temple; a Temple or Stronghold was a Trading House.

### Game screen and choosing
- Under Landscapes, shown only while it is ticked:
  - a radio pair, **Official** / **더 IKM revisions** (default Official);
  - a checkbox, **Nafghar (FF)** (default off), usable only while Fan factions is ticked.
- Landscapes and Fan factions no longer exclude each other. Nafghar (FF) needs both.
- Official or IKM applies to the 20 base and Fire & Ice factions only. Fan factions have landscapes only with Nafghar (FF) on.
- **No landscape at all:**
  - Geologists and Changelings.
  - Firewalkers and Kingdom of Ember, for now. Andrew dropped his own volcano designs.
  - Andrew's Ice Shelf and Ritual Site were also dropped. The Ice factions use Nafghar's designs.
- A faction without a landscape gets no well on its board.
- Fan factions with more than one idea: picking the faction opens a modal listing each idea in full, with a radio button each and **Proceed** at the bottom.
  - Proceed is greyed out until an idea is ticked; X, Esc or a click outside cancels the pick.
  - Factions with one idea get no modal.
  - The idea is fixed once picked: undo the pick to change it in play; Setup can change it (right-click the well). [Code: right-click, since left-click flips a two-sided token]
- **Two-sided landscapes** (Time Travellers' two ideas, Treasurers' idea 4):
  - The token shows a big A or B.
  - A left-click in the bank flips it, unless it is lit for placement (then a click places it, as usual).
  - The side is recorded by the placing move and logged. Flipping in the bank is display only.
- **Tooltips:**
  - Shown when hovering the landscape token, or its faded outline once placed, in the well of the **full** player panel only.
  - Content: name, prerequisite, cost and effect; for two-sided landscapes, the side up.
- **Art:** official and IKM landscapes use the existing pictures. Nafghar's use a landscape disc with a big **L** (or A/B), until the Gemini pictures replace them.
- **Log:** the options line adds "(더 IKM revisions)" and/or "(Nafghar)". A fan faction's joining line names its landscape, e.g. "(landscape: Stock Exchange)".

---

## 2. Official

Cost "Transforming" = the usual transform to home terrain.

| Faction | Landscape | Prerequisite | Cost | Effect |
|---|---|---|---|---|
| Auren | Tree of Serenity | none | Transforming | Each time the Auren reach space 10 of a cult track, they gain 4 VP. |
| Witches | Raven's Blunder | 2 Temples | Transforming | Each time the Witches found a town, they choose either their usual 5 VP or 3 steps on one cult track. |
| Alchemists | Gloomy Workshop | Stronghold | Transforming | Once, on placing: the Alchemists advance shipping and/or the spade track without the priest cost. Other costs are paid and VP gained as usual. |
| Darklings | Camp | Stronghold | Transforming | Counts as a Dwelling for every tile that gives VP for Dwellings. |
| Cultists | Cult Palace | none | Transforming | No effect during play. In the final cult scoring the Cultists win ties: they count as half a step ahead on every track. |
| Halflings | Driller | Stronghold | Transforming | Transforming a hex directly next to the Driller needs 1 fewer spade (at least 1). |
| Dwarves | Great Tunnel | none | Transforming | Tunnelling from the Great Tunnel may pass 2 hexes instead of 1. Spades from cult bonuses may be used with tunnelling, with no workers paid for the tunnel. |
| Engineers | Bridge Tower | none | Transforming | The Engineers may build Land Bridges: from a corner of the Bridge Tower, along the edge shared by the two hexes at that corner, whether they are river or land, occupied or not. A Land Bridge uses a bridge piece, doesn't change adjacency, and counts as a bridge for the Stronghold's bridge VP. |
| Mermaids | Coral Reef | none | 1 spade | Placed on a river hex directly next to a Mermaid structure. Other players can still use that river hex for expansion and indirect adjacency. Shipping works from it as from any structure. It joins a town only by the Mermaids' choice, with the key placed on the Coral Reef. |
| Swarmlings | Breeding Ground | Sanctuary | Transforming | A town holding the Breeding Ground keeps growing. At power 14 it takes a second town tile, at 21 a third, at 28 a fourth. With the Fire 2 favour: 12, 18, 24. |
| Chaos Magicians | Chaos Portal | Stronghold | free with the Stronghold | When the Stronghold is built, the Chaos Portal may be placed at once on any free Wasteland hex, anywhere on the map. |
| Giants | Cave of Wisdom | Temple | Transforming | Once, on placing: the Giants advance one free step on the spade track, gaining its usual 6 VP. |
| Fakirs | Flight School | none | Transforming | The Fakirs gain 2 coins every time they use their carpet flight. |
| Nomads | Trading Camp | Trading House | Transforming or Sandstorm | When another player builds next to the Trading Camp, the Nomads take power as usual or exactly 1 coin instead, losing no VP. |
| Ice Maidens | Winterfall | none | Transforming | The Ice Maidens gain 1 spade every time they build a Temple, and must spend it at once. |
| Yetis | Frozen Peak | none | Transforming | Once, on placing: the Yetis place 2 power tokens from the supply in bowl III. |
| Acolytes | Altar of Sacrifice | none | 3 steps down one cult track (transforming any terrain except Ice) | The Acolytes also gain power for power thresholds they pass while moving down cult tracks. |
| Dragonlords | Lava Pond | Sanctuary | Transforming | At the start of every round, the Dragonlords place 1 power token from the supply in bowl III. |
| Riverwalkers | Floating Palace | none | 1 priest | Placed on a river hex directly next to a Riverwalker structure. Other players can still use that river hex for expansion and indirect adjacency. Shipping works from it as from any structure. |
| Shapeshifters | Spectral Polestar | none | Transforming | Once, on placing: the Shapeshifters shift for free to any home terrain that is not an opponent's. |

### Official rulings
- Prerequisites need that exact building kind on the map during play. In Setup, a higher building of the same line counts.
- **Witches:** forming a town with Raven's Blunder gives everything but the 5 VP, then the choice (5 VP or 3 steps on one track) is owed before anything else.
- **Alchemists:** shipping and spades are offered (whichever can still go up) and may be taken or declined. They aren't actions.
- **Darklings:** placing the Camp scores the round tile's and favours' Dwelling VP. Pass tiles count the Camp as a Dwelling.
- **Cultists:** in the final cult ranking they count as half a step ahead, on a track where they have at least one step.
- **Halflings:** the 1-spade saving applies to every transform (choices, costs, free spades).
- **Dwarves:**
  - Spades between rounds may tunnel: no workers, the 4 VP still scored.
  - The final network reaches 3 hexes from the Great Tunnel, both ways.
- **Engineers:** Land Bridges are placed like other bridges, in play and in Setup.
- **Mermaids:**
  - A river town is always the Mermaids' free choice, never forced.
  - The Coral Reef joins a town only this way: the Reef plus every untowned group touching it, with the key on the Reef itself.
  - Another empty river hex is offered as a town only if it joins two or more untowned groups. It isn't offered when two of those groups are already joined through the Reef.
- **Chaos Magicians:** the Portal is offered when the Stronghold is built and a free Wasteland exists. It goes on any free Wasteland at no cost and isn't an action.
- **Giants:** the free spade step and its 6 VP are automatic, unless the track is already at the top.
- **Nomads:** an offer from a build next to the Trading Camp is made even when the Nomads have no power room, and is never accepted automatically. For the Cultists' or Shapeshifters' reactions, the coin counts as declining.
- **Ice Maidens:** after Winterfall's spade, a Dwelling may be built on that hex.
- **Acolytes:**
  - The Altar always costs 3 steps from one track, whatever the terrain, even another faction's home terrain. These 3 steps give no descent power.
  - Laid on a hex just made Volcano: steps still owed for that transform drop to at most 3.
  - Steps already paid beyond 3 come back to the track they were paid from, with no power.
- **Dragonlords:** the round's token arrives before income.
- **Riverwalkers:** land next to a structure on a river counts as reached across rivers.

---

## 3. 더 IKM revisions

Names are unchanged.

**Unchanged:** Auren, Dwarves, Engineers, Mermaids, Yetis and Riverwalkers.

**Prerequisite removed, otherwise unchanged:** Witches (Raven's Blunder), Halflings (Driller), Nomads (Trading Camp, still Transforming or Sandstorm) and Giants (Cave of Wisdom).

| Faction | Landscape | Prerequisite | Cost | Effect |
|---|---|---|---|---|
| Swarmlings | Breeding Ground | none | Transforming | A town holding the Breeding Ground keeps growing. At power 14 it takes a second town tile, at 21 a third, at 28 a fourth. Fire 2 lowers only the first town: 13, 20, 27. |
| Alchemists | Gloomy Workshop | none | Transforming | Once, on placing: the Alchemists advance the spade track once or twice without the priest cost. Other costs are paid and VP gained as usual. |
| Darklings | Camp | none | Transforming | The Darklings gain 2 VP whenever they both gain a spade by spending a priest and spend that spade adjacent to this landscape. |
| Cultists | Cult Palace | none | Transforming | When another player builds or upgrades next to the Cult Palace: if the Cultists take the power, that player advances 1 step on a cult track of their choice; if the Cultists decline, that player gains 1 power. |
| Chaos Magicians | Chaos Portal | none | Transforming | After placing, the Chaos Magicians take another action at once. Their Stronghold costs 1 worker and 1 coin less when built directly next to the Chaos Portal. |
| Fakirs | Flight School | none | Transforming | A carpet flight starting from the Flight School has +1 range and gives 2 coins and 2 power. The extra range doesn't count for the network. |
| Ice Maidens | Winterfall | none | Transforming | Every time they build a Temple, the Ice Maidens may spend 1 spade at once on a hex directly next to that Temple or to Winterfall. |
| Acolytes | Altar of Sacrifice | none | 3 steps down one cult track (transforming any terrain except Ice) | For each spade from a cult bonus, the Acolytes may turn a hex directly next to the Altar into Volcano instead of taking the cult step. (Transform only; no build.) |
| Dragonlords | Lava Pond | none | Transforming | Every time the Dragonlords pass with their Sanctuary built, they place 1 power token from the supply in bowl III. |
| Shapeshifters | Spectral Polestar | none | Transforming | On placing, the Shapeshifters may switch to the terrain the hex had before the transform. If that is another player's home terrain, they switch instead to the nearest terrain on the wheel that isn't (their choice on a tie). At their next pass they switch back, unless they have shifted with their Stronghold since. |

### IKM rulings
- **Prerequisite symbols:**
  - The symbols go wherever IKM removed the prerequisite, staying only for costs: the Mermaids' spade, the Riverwalkers' priest, the Acolytes' cult steps.
  - The Nomads keep "Transforming or Sandstorm".
- **Swarmlings:** 7 more power per extra key: 14/21/28, or 13/20/27 with Fire 2.
- **Alchemists:** up to two spade-track steps, no priest. Other costs and VP as usual. Offered one step at a time, each declinable.
- **Darklings:**
  - The tooltip describes only the Camp's bonus. The variant's global change (priest spades scoring by distance) is implied by choosing the set.
  - Rules in full: priest spades spent adjacent to the Camp or within shipping range of it score 2 VP. Those spent further away score nothing. The Camp isn't a Dwelling.
  - Before the Camp is placed, priest spades score nothing: with no Camp, no hex is next to it.
- **Cultists:**
  - The final-scoring tie-break goes.
  - The builder chooses the track.
  - The builder's step is owed like any cult step, not declinable.
  - If the Cultists can't gain power, nothing happens for the builder.
- **Chaos Magicians:**
  - The Portal is placed by transforming like any landscape. It no longer comes free with the Stronghold.
  - "Another turn" = one more action at once. It may be given up like their Stronghold's second action.
  - The Stronghold next to the Portal costs 1 worker and 1 coin less.
  - Placed during their Stronghold's double action, the extra action comes on top: three actions in all. Once one of them is taken, passing or ending the turn may give up the rest.
- **Fakirs:**
  - +1 range and 2 coins + 2 power only on flights from the Flight School.
  - The extra range doesn't count for the network.
  - A flight earns the bonus whenever the hex is within the Flight School's (range + 1), as if flown from it.
- **Ice Maidens:**
  - The spade is optional, on a hex directly next to the new Temple or to Winterfall. It is lost if there's none.
- **Acolytes:**
  - The cost stays 3 steps.
  - The official descent power goes.
  - "Cult spade" means spades from the round-end cult bonus only.
  - Transform only, no build.
  - The Volcano may go on another faction's home terrain.
- **Dragonlords:**
  - "SA" = Sanctuary: a token on every pass with the Sanctuary built.
  - The round-start token goes.
- **Shapeshifters:**
  - "Original colour" = the hex's terrain before the transform.
  - If that is an opponent's home terrain, the nearest on the wheel that isn't; their choice on a tie.
  - Optional.
  - Reverts at their next pass unless they have shifted with their Stronghold since.
  - The Polestar never targets their own current home.

---

## 4. Nafghar (FF)

- No prerequisites: Nafghar's design rule.
- Nafghar named only the Time Travellers' sides. Every other name is a suggestion only.
- Every idea is built.
- "May" gains that can't hurt are taken automatically (the Subterranean Siphon's token, the Perpetual Hourglass's power). Choices that cost or trade something stay choices.

### Architects
| Idea | Name | Cost | Effect |
|---|---|---|---|
| 1 | Bridgehead | Transforming | Terraforming and building on a hex joined to the Bridgehead by one of the Architects' bridges needs 2 fewer spades (instead of 1 fewer). |
| 2 | Planning Office | Transforming | After passing in round 6, the Architects gain 5 VP for each of their towns where every building is a Dwelling, or every building is a Trading House, or every building is a Temple or the Sanctuary. Bridges may be part of these towns. |

- Bridgehead: the 2-spade saving counts per bridge from it.
- Planning Office:
  - A town = a group of their town buildings joined by adjacency (bridges included). A group with several keys counts as that many towns.
  - Landscapes are ignored when judging whether a town is all one kind.

### Archivists: Esoteric Vault
- Cost: Transforming.
- Effect: Every time the Archivists pass and take a new bonus card, they advance 1 step on any cult track for each coin on that card.
- Ruling: each coin owes one step, chosen through the existing steps-owed flow.

### Atlanteans
| Idea | Name | Cost | Effect |
|---|---|---|---|
| 1 | Tidal Forum | Transforming | A town holding the Tidal Forum needs 1 less total power (on top of Fire 2). If the Tidal Forum is in a town with the Atlanteans' Stronghold, the Stronghold's 20 VP needs 12 power instead of 16. |
| 2 | Abyssal Quarry | Transforming | A bridge the Atlanteans build with their faction ability costs only 1 worker. |
| 3 | Sunken Spire | 1 spade | Placed on a river hex directly next to an Atlantean structure. Other players can still use that river hex for expansion and indirect adjacency. Shipping works from it as from any structure. |

- Sunken Spire:
  - Costs 1 spade.
  - It counts in towns like any structure. The key goes on a land structure of the town, never on the river hex.

### Chash Dallah
| Idea | Name | Cost | Effect |
|---|---|---|---|
| 1 | Grand Eyrie | Transforming | Every time the Chash Dallah advance on the income track, they gain 2 VP. |
| 2 | Flocking Office | Transforming | Once, on placing: the Chash Dallah advance up to 4 times on the income track without the coin cost. Workers are paid and VP gained as usual. |
| 3 | Roost of the Exchequer | Transforming | A power action the Chash Dallah pay in coins with their Stronghold ability costs 1 coin less. |

- Grand Eyrie: "track" means the income track.
- Flocking Office:
  - Each step is taken by clicking their book and isn't an action.
  - Up to 4 steps, or fewer if the track runs out first. The tick on their panel gives up the rest.

### Children of the Wyrm
| Idea | Name | Cost | Effect |
|---|---|---|---|
| 1 | Brood Pit | Transforming | When another player builds or upgrades next to the Brood Pit, taking power costs the Children of the Wyrm 2 VP less instead of 1 less (at least 0). |
| 2 | Subterranean Siphon | Transforming | Every time at least one opponent takes power from a Children of the Wyrm build, the Children of the Wyrm may put 1 power token from the supply into bowl I. |

- Subterranean Siphon: automatic, once per Wyrm build, when the first opponent takes power.

### Conspirators: Hall of the Covenant
- Cost: Transforming.
- Effect: Once, on placing: the Conspirators take a 3-step favour tile of a cult where their marker is on space 0.
- Ruling: the favours it could give (still in the bank, not already held) are lit. A click takes one; the tick skips it. No offer if none fits.

### Djinni
| Idea | Name | Cost | Effect |
|---|---|---|---|
| 1 | Esoteric Bazaar | Transforming | Every time the Djinni gain a priest while their priest supply is empty, they take 2 workers instead. |
| 2 | Mirage Gallery | Transforming | Every time the Djinni gain a priest while their priest supply is empty, they may take one of their priests from the cult board back to their faction board. Their cult marker does not move back. |

- Mirage Gallery:
  - Their priests on the cult board are lit; they click one or give it up with the tick.
  - One take-back per priest overflowing.
  - Answered whoever's turn it is; everyone waits, as for the Riverwalkers' priest choice.
  - Priests in the 1-step space (which come back at the end of the turn anyway) can't be taken.

### Dynion Geifr
| Idea | Name | Power | Cost | Effect |
|---|---|---|---|---|
| 1 | High Pasture | 2 | Transforming | If placing the High Pasture completes the Dynion Geifr's fifth town, they gain 10 VP. |
| 2 | Shepherd's Fold | 2 | Transforming | Once, on placing: if the Dynion Geifr hold no Earth 1, Water 1 or Air 1 favour tile, they gain 1 VP for each of their structures, the Shepherd's Fold included. |

- Shepherd's Fold counts itself.
- Both have power 2.
- High Pasture: the fifth town must be the one that placing the Pasture made formable.

### Enlightened: Temple of Insight
- Cost: Transforming.
- Effect: Power actions cost the Enlightened 1 more power but give their effect twice. The single-spade action still gives only one build. The Enlightened may no longer take the 2-spade action.
- Ruling: the single-spade action gives 2 spades and 1 build; the 2-spade action is refused.

### Goblins
| Idea | Name | Cost | Effect |
|---|---|---|---|
| 1 | Sprawling Market | Transforming | While the Goblins hold no treasures, they get +2 coins income. |
| 2 | Treasure Shrine | Transforming | As their action, the Goblins may spend 1 treasure to choose a cult track and gain 1 priest for every 4 steps they have on it (1 priest at 4–7, 2 at 8–10). |

- Treasure Shrine:
  - It is the turn's action.
  - Once it is built, clicking the treasure book also lights the tracks with at least 4 steps.

### Prospectors
| Idea | Name | Cost | Effect |
|---|---|---|---|
| 1 | Independent District | Transforming | The Prospectors' Stronghold action also gives 1 coin for each of their own Trading Houses. |
| 2 | Gold Seam | Transforming | Every time the Prospectors gain one or more spades, they also gain 2 coins (2 coins per gain, however many spades). |

### Time Travellers
| Idea | Name | Cost | Side A | Side B |
|---|---|---|---|---|
| 1 | Perpetual Hourglass | Transforming | Happy times: Every time the Time Travellers score VP from a scoring tile, they may gain 1 power (once per tile when several score at once). Not on the turn it is placed. | Sad times: Every time the Time Travellers build or upgrade and score no VP from a scoring tile, they may gain 1 power. Not on the turn it is placed. |
| 2 | Time Rift | Transforming | Back to the future: In the cult bonus phase the Time Travellers also get the next round's cult bonus, at double its requirement (e.g. 4 steps for a worker). After round 5, the next one is round 1's. | Forward to the past: In the cult bonus phase the Time Travellers also get the previous round's cult bonus, at double its requirement. Before round 1, the previous one is round 5's. |

- Perpetual Hourglass:
  - The power is automatic.
  - "Not on the turn it is placed" = the rest of the turn in which it is placed.
  - Side A gives 1 power per tile giving VP. The Time Travellers score two tiles at once: the previous and next rounds'.
  - Side B counts Dwellings built and upgrades only. Placing a landscape or building a bridge doesn't count.
- Time Rift: coins-per-priest tiles pay per 2 priests at the doubled requirement.

### Treasurers
| Idea | Name | Cost | Effect |
|---|---|---|---|
| 1 | Stock Exchange | Transforming | In each income phase, for every 3 workers the Treasurers don't put into the Safe, 1 worker from the supply goes into the Safe; the same for every 3 coins. |
| 2 | Emergency Department | Transforming | Once, on placing: the Treasurers take up to 2 workers and 3 coins out of the Safe, add as many from the supply, and put them all on their faction board. |
| 3 | Mint | Transforming | Every income phase, after putting resources into the Safe, the Treasurers may take up to 2 workers and 2 coins out of it, add as many from the supply, and put them all on their faction board. |
| 4 | Emergency Department / Mint (two-sided) | Transforming | A: idea 2 (Emergency Department). B: idea 3 (Mint). |

- Stock Exchange: only for the income at the start of a round, not a cult reward's Safe offer. "Kept out" is counted from that income.
- Emergency Department and Mint:
  - The amounts are chosen with a chooser starting at the most allowed (the Safe editor under the Safe: left click +1, right click −1, then the tick).
  - Everything else waits until they choose.
- Mint is offered straight after the income's Safe offer is settled.
- What comes out of the Safe isn't "received": it doesn't open a new Safe offer.

### Wisps
| Idea | Name | Cost | Effect |
|---|---|---|---|
| 1 | Glimmering Pool | Transforming | When a spade from building a Trading House turns a hex to the Wisps' home terrain, they may place the Glimmering Pool on it at once. They may also place it, like a Dwelling, on a Lake hex they reach without a spade, or instead of the Dwelling from their Stronghold. Upgrading a Dwelling directly next to it to a Trading House always costs the reduced 3 coins. |
| 2 | Lantern Market | Transforming | The Wisps' Trading Houses always cost 2 workers and 3 coins. |

- Glimmering Pool:
  - Placed "like a Dwelling" on a reachable Lake hex: the turn's action, at no cost.
  - Placed with the Trading House spade: free, part of that action.
  - The Trading House spade builds nothing with any other Wisps idea, as without landscapes.
  - Placed instead of the Stronghold's free Dwelling: the landscape takes the free placement and the Dwelling stays on the board; not an action.
  - "Directly next to": adjacent hexes only, not across bridges. Such a Trading House is never doubled (the base 3 coins, 2 workers).

### Selkies
| Idea | Name | Cost | Effect |
|---|---|---|---|
| 1 | Glacial Warden | Transforming | A Dwelling the Selkies place on a river hex with their faction ability costs no extra worker if one of their bridges is on at least one of its edges. |
| 2 | Drift Ice | Transforming | When terraforming to place the Drift Ice, the Selkies' shipping range is +1 (on top of the Stronghold's). |

### Snow Shamans: Frozen Totem
- Cost: Transforming.
- Effect: Every time the Snow Shamans pass, before their faction ability, they gain 1 VP for each shipping and spade advance they haven't made yet.
- Ruling: advances are counted up to each track's maximum.