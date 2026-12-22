namespace Core;

// The landscape sets' own moves (LandscapeSets; Rules.LandscapeSets.cs). AddPlayer's LandscapeIdea and PlaceLandscape's
// and EditLandscape's Side are in Moves.cs.

// Setting up a game in progress: the fan faction plays with this landscape idea instead (1 = the first). A placed
// landscape stays where it is; a side no longer there (the new idea is one-sided) falls back to A.
public sealed record EditLandscapeIdea(Faction Player, int Idea) : Move;

// 더 IKM's Acolytes, between rounds: a cult step owed for a cult bonus spade spent instead on making this hex, empty and
// directly next to their Altar of Sacrifice, Volcano.
public sealed record AltarVolcano(Faction Player, int Hex) : Move;

// Nafghar's Goblins with their Treasure Shrine, as the turn's action: a treasure for a priest per 4 steps on the track.
public sealed record SpendTreasureAtShrine(Faction Player, Track Track) : Move;

// Nafghar's Djinni with their Mirage Gallery, for a priest gained with none in the supply: one of their priests on the
// cult board (Track, Slot) back to their faction board, its marker staying. Track null: none (those still owed given up).
public sealed record RecallPriest(Faction Player, Track? Track = null, int Slot = 0) : Move;

// Nafghar's Treasurers with their Emergency Department or Mint: this much out of the Safe (GameState.SafeTakeOut), as
// much again from the supply, all onto their faction board. Nothing: given up.
public sealed record TakeFromSafe(Faction Player, int Coins, int Workers) : Move;
