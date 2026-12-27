using System;
using System.Collections.Generic;
using System.Linq;
using Core;
using Godot;

namespace TMCalc;

// The rest of Main: favour, round and pass tiles: the setup screens that choose them, drawing them on the board,
// and clicking them. A file of the same class (partial).
public partial class Main
{
    // ---------- Pass tiles: click one in the bank to pick it (setup) or to pass with it ----------

    // A pass tile in the bank, or the active player's own tile (the one on their panel).
    private int? PassTileUnder(Vector2 point)
    {
        GameState state = _history.Current;
        int? own = state.ActivePlayer is Faction active ? state[active].PassTile : null;
        int? extra = state.ActivePlayer is Faction holder ? state[holder].ExtraPassTile : null; // the Archivists' second
        return _passTileSprites
            .Where(pair => (_bankPassTiles.Contains(pair.Key) || pair.Key == own || pair.Key == extra) && Hit.IsOver(pair.Value, point))
            .OrderByDescending(pair => pair.Value.ZIndex)
            .Select(pair => (int?)pair.Key)
            .FirstOrDefault();
    }

    // Clicking your own tile passes (its pass bonuses score; in rounds 1-5 the bank then lights up).
    // Clicking a bank tile picks it: during setup, or after passing. The rules refuse anything else.
    private void OnPassTileClicked(int tile)
    {
        GameState state = _history.Current;
        if (state.ActivePlayer is not Faction active)
        {
            ShowNote("Nobody is taking a turn right now.");
            return;
        }
        // (The Archivists pass by clicking either of their two.)
        Submit(state[active].PassTile == tile || state[active].ExtraPassTile == tile ? new Pass(active) : new PickPassTile(active, tile));
    }

    // ---------- Favours: click a tile in the bank to take that favour ----------

    // The favour whose bank tile is under the point (the top tile of a stack wins), if any.
    private int? FavourUnder(Vector2 point) =>
        _favourSprites
            .Where(pair => _bankFavours.Contains(pair.Key) && Hit.IsOver(pair.Value, point))
            .OrderByDescending(pair => pair.Value.ZIndex)
            .Select(pair => (int?)pair.Key.Id)
            .FirstOrDefault();

    private void OnFavourClicked(int favour)
    {
        if (_history.Current.ActivePlayer is not Faction active)
        {
            ShowNote("Nobody is taking a turn right now.");
            return;
        }
        Submit(new TakeFavour(active, favour)); // Render flies the tile to the player's panel
    }

    // Favour tiles: stacked in the bank (one stack per favour, top copy drawn on top), or in a row
    // on their owner's panel (while the factions are chosen, before the boards appear: beside the owner's portrait, the
    // Ice Maidens'). While a player owes a favour (the active player; during faction choice, the Ice Maidens), the top
    // tile of every stack they could take from (not one they already have) has a yellow edge highlight with a glint, once
    // any power offers are answered.
    private void RenderFavours(GameState state, bool animate)
    {
        var placements = new Dictionary<FavourTile, Placement>();
        var onTop = new HashSet<FavourTile>(); // the top tile of each bank stack: the one that can be taken
        var inBank = new HashSet<FavourTile>();
        PlayerState owing = state.Phase == Phase.ChoosingFactions ? state.Players.FirstOrDefault(p => p.FavoursOwed > 0)
            : state.Phase is Phase.Playing or Phase.SettingUp // Setup: favours owed by the selected faction too
                && state.ActivePlayer is Faction active && state[active].FavoursOwed > 0 ? state[active] : null;
        // Not while power offers from the action wait: they are answered first (Rules.CheckOffersAnswered).
        bool owed = owing is not null && (state.Phase != Phase.Playing || state.PowerOffers.Count == 0);
        // The favours the player owing one already has: those can't be taken again, so aren't lit.
        var held = new HashSet<int>(owing?.FavourTiles.Select(owned => owned.Id) ?? Enumerable.Empty<int>());

        for (var id = 0; id < state.FavourBank.Count && state.Ruleset.Game == GameKind.TerraMystica; id++) // (Terra Nova: none on show)
        {
            ValueList<FavourTile> stack = state.FavourBank[id];
            Node2D anchor = _favourBank.GetNode<Node2D>($"Stack{FavourBankPlace(id)}");
            for (var i = 0; i < stack.Count; i++)
            {
                placements[stack[i]] = new Placement(anchor, FavourStackOffset * i, i, null);
                inBank.Add(stack[i]);
            }
            if (stack.Count > 0)
                onTop.Add(stack[^1]);
        }

        for (var p = 0; p < state.Players.Count; p++)
        {
            PlayerState player = state.Players[p];
            if (!BoardsShown(state)) // no board yet: beside the portrait (MainFactions.cs)
            {
                for (var i = 0; i < player.FavourTiles.Count; i++)
                    placements[player.FavourTiles[i]] = new Placement(FavourSpot(player.Faction), FavourStackOffset * i, i, null);
                continue;
            }
            PlayerPanel panel = _panels[p];
            for (var i = 0; i < player.FavourTiles.Count; i++)
                placements[player.FavourTiles[i]] = new Placement(panel.FavourRow,
                    panel.FavourOffset(i, player.FavourTiles.Count + player.FavoursOwed, FavourTileSize()), i, panel); // blanks after them
        }

        _bankFavours.Clear();
        _bankFavours.UnionWith(inBank);

        foreach (FavourTile gone in _favourSprites.Keys.Except(placements.Keys).ToList())
        {
            RemoveSprite(_favourSprites[gone]);
            _favourSprites.Remove(gone);
        }

        foreach (var (tile, placement) in placements)
        {
            // Tiles take the size of the marker they sit on; offsets are in that marker's pixels too.
            Vector2 scale = ScaleFor(placement);
            Vector2 target = TargetFor(placement.Panel is null ? placement with { Offset = placement.Offset * scale } : placement);
            Node2D sprite = FavourSpriteFor(tile, target, scale);
            sprite.ZIndex = placement.Depth + RaiseFor(placement.Panel) + (tile == _hoveredFavour ? FavourHoverRaise : 0);
            EdgeHighlight.Set(sprite, inBank.Contains(tile) && onTop.Contains(tile)
                    && ((owed && !held.Contains(tile.Id)) || CovenantFavourLit(state, tile.Id)), // (Nafghar's Hall of the Covenant: MainLandscapesNafghar.cs)
                HighlightArt.Colour.Yellow, glints: 1);
            // Its bonus action (if it has one), crossed out once its holder has used it this round.
            if (sprite is FavourTileView view)
                view.ShowActionUsed(placement.Panel?.ShownFaction is Faction holder
                    && Favours.All[tile.Id].BonusAction is BonusAction action
                    && state[holder].BonusActionsUsed.Contains(new BonusActionId(BonusSource.Favour, action)));
            bool onPassedPanel = placement.Panel is not null && ShownPassed(state, placement.Panel.ShownFaction!.Value);
            // On a panel, a tile fades with the part it sits on (if that part is hidden in the compact layout).
            bool shown = placement.Panel?.IsShownInLayout(placement.Anchor) ?? true;
            TintAndFade(sprite, onPassedPanel ? PlayerPanel.PassedTint : Colors.White, shown ? 1f : 0f, animate);
            Slide(sprite, target, animate);
            Resize(sprite, scale, animate);
        }

        RenderBlankFavours(state, animate); // favours owed (MainModes.cs)
    }

    // A favour tile's size in its own pixels: favour.tscn's Background (BlankTile.Favour at its TileScale), or the
    // blank tile's natural size without it.
    private Vector2 FavourTileSize()
    {
        if (_favourTileSize is Vector2 known)
            return known;
        FavourTileView probe = FavourTileView.Create(0);
        float scale = probe?.GetNodeOrNull<BlankTileSprite>("Background")?.TileScale ?? 1f;
        probe?.Free();
        _favourTileSize = IconArt.NaturalSize(BlankTile.Favour) * scale;
        return _favourTileSize.Value;
    }
    private Vector2? _favourTileSize;

    // A favour on a player's panel under the mouse comes to the top, so overlapping ones can be read.
    private const int FavourHoverRaise = 30;
    private FavourTile? _hoveredFavour;

    private void UpdateFavourHover(Vector2 mouse)
    {
        FavourTile? over = _board.Visible
            ? _favourSprites
                .Where(pair => !_bankFavours.Contains(pair.Key) && pair.Value.IsVisibleInTree() && Hit.IsOver(pair.Value, mouse))
                .OrderByDescending(pair => pair.Value.ZIndex)
                .Select(pair => (FavourTile?)pair.Key)
                .FirstOrDefault()
            : null;
        if (over == _hoveredFavour)
            return;
        if (_hoveredFavour is FavourTile old && _favourSprites.TryGetValue(old, out Node2D was))
            was.ZIndex -= FavourHoverRaise;
        _hoveredFavour = over;
        if (over is FavourTile now && _favourSprites.TryGetValue(now, out Node2D tile))
            tile.ZIndex += FavourHoverRaise;
    }

    // Where favour `id` sits in the bank: Stack0..Stack11, three per cult in track order (fire, water, earth, air),
    // and within a cult the 3-step favour first, then the 2-step, then the 1-step.
    private static int FavourBankPlace(int id) => (int)Favours.All[id].Track * 3 + (3 - Favours.All[id].Steps);

    // The existing view of this tile, or a new one (favour.tscn) created at its target.
    private Node2D FavourSpriteFor(FavourTile tile, Vector2 target, Vector2 scale)
    {
        if (_favourSprites.TryGetValue(tile, out Node2D sprite))
            return sprite;

        sprite = FavourTileView.Create(tile.Id);
        sprite.Position = target;
        sprite.Scale = scale;
        _pieceLayer.AddChild(sprite);
        _favourSprites[tile] = sprite;
        return sprite;
    }

    // ---------- Setup tile screens ----------

    // (Terra Nova's are under a node of their own: MainTerraNova.AddTileChoices.)
    private static Node2D TileChoice(Node2D screen, int tile) =>
        screen.GetNodeOrNull<Node2D>($"Tile{tile}") ?? screen.GetNode<Node2D>($"{NovaChoices}/Tile{tile}");

    // A choice shows the tile's view on its Tile sprite (which draws nothing itself).
    private static void SetUpTileChoice(Node2D choice, Node2D view)
    {
        TextStyle.OutlinedBlack(choice.GetNode<Label>("OrderLabel")); // the round number, once chosen
        choice.GetNode<Sprite2D>("Tile").AddChild(view);
    }

    private static int? TileChoiceUnder(Node2D screen, IEnumerable<int> tiles, Vector2 point) =>
        tiles
            .Where(tile => Hit.IsOver(TileChoice(screen, tile).GetNode<Sprite2D>("Tile"), point))
            .Select(tile => (int?)tile)
            .FirstOrDefault();

    private const int SpadeRoundTile = 4; // RoundTiles.All[4]: 2 VP per spade, a coin per earth step

    // A tile chosen is on the board (it flew there: RenderRoundTiles, RenderPassTiles), so its choice is hidden; the
    // mini-expansion's tiles are dimmed without it.
    private void RenderTileSelects(GameState state)
    {
        foreach (int tile in AllRoundTiles)
        {
            Node2D choice = TileChoice(_roundTileSelect, tile);
            choice.Visible = InThisGame(state, RoundTiles.All[tile]) && !state.ChosenRoundTiles.Contains(tile);
            choice.Modulate = RoundTiles.All[tile].MiniExpansion && !state.Options.MiniExpansion ? UnchosenTint : Colors.White;
            choice.GetNode<Label>("OrderLabel").Text = "";
        }
        foreach (int tile in AllPassTiles)
        {
            Node2D choice = TileChoice(_passTileSelect, tile);
            choice.Visible = InThisGame(state, PassTiles.All[tile]) && state.PassTileBank.IndexOf(tile) < 0;
            choice.Modulate = PassTiles.All[tile].MiniExpansion && !state.Options.MiniExpansion ? UnchosenTint : Colors.White;
            choice.GetNode<Label>("OrderLabel").Text = "";
        }
    }

    // ---------- Round tiles and pass tiles on the board ----------

    // The six chosen round tiles beside the map, round 1 at Round1 (at the bottom). Rounds without a tile yet (while
    // they are chosen; Calculator: rounds left without one) show a blank tile. A tile chosen flies there from its choice,
    // and back if undone. Rounds already played are dimmed; the current round's tile has a white edge highlight.
    // While they are chosen, round tile 4 (2 VP per spade, a coin per earth step) as the fifth or sixth round is lit red:
    // a reminder that the setup rules say to avoid it.
    // These never move, so each sprite is simply a child of its marker.
    private void RenderRoundTiles(GameState state, bool animate)
    {
        bool choosing = animate && _roundTileSelect.Visible; // tiles fly between the screen and the board
        for (var round = 1; round <= Config.Rounds; round++)
        {
            int index = round - 1;
            Node2D marker = _roundTileRow.GetNode<Node2D>($"Round{round}");
            // (Terra Nova: five rounds, and a square blank tile, shown as -2.)
            int? tile = round <= state.ChosenRoundTiles.Count ? state.ChosenRoundTiles[index]
                : round > state.Ruleset.Rounds ? null : state.Ruleset.Game == GameKind.TerraNova ? BlankSquareTile : -1;
            if (_roundTileShown[index] != tile) // the choice changed (e.g. undone during setup)
            {
                if (_roundTileSprites[index] is Node2D old)
                {
                    if (choosing && _roundTileShown[index] is int gone and >= 0)
                        FlyBackAndFree(old, TileChoice(_roundTileSelect, gone).GetNode<Node2D>("Tile"));
                    else if (choosing && _roundTileShown[index] is -1 or BlankSquareTile && tile >= 0)
                        FreeAfterSlide(old); // the blank stays under the tile flying in until it has landed
                    else
                        old.QueueFree();
                }
                _roundTileSprites[index] = null;
                if (tile is -1 or BlankSquareTile)
                {
                    _roundTileSprites[index] = new Sprite2D { Texture = Art.RoundTileTexture(square: tile == BlankSquareTile) }; // a blank round
                    marker.AddChild(_roundTileSprites[index]);
                    marker.MoveChild(_roundTileSprites[index], 0); // under a tile flying back out
                }
                else if (tile is int chosen)
                {
                    _roundTileSprites[index] = RoundTileView.Create(chosen, endOfRound: round < state.Ruleset.Rounds);
                    marker.AddChild(_roundTileSprites[index]);
                    if (choosing)
                        FlyIn(_roundTileSprites[index], TileChoice(_roundTileSelect, chosen).GetNode<Node2D>("Tile"));
                }
                _roundTileShown[index] = tile;
            }
            if (_roundTileSprites[index] is Node2D sprite)
            {
                sprite.Modulate = round < state.Round ? PastRoundTint : Colors.White;
                bool current = round == state.Round
                    && state.Phase is Phase.Playing or Phase.RoundEndSpades or Phase.SettingUp or Phase.OrderingTurns;
                // Fan factions: the Time Travellers' turn (or selected) scores the previous and next round's tiles:
                // their left halves lit yellow, and only the current round's right half (its cult reward) white.
                bool travellers = current && state.ActivePlayer == Faction.TimeTravellers && state.Phase == Phase.Playing;
                bool avoided = state.Phase == Phase.ChoosingRoundTiles && tile == SpadeRoundTile && round >= 5;
                EdgeHighlight.Set(sprite, current && !travellers || avoided,
                    avoided ? HighlightArt.Colour.Red : HighlightArt.Colour.White, glints: 0);
                ShowRoundTileHalf(sprite, 1, travellers, HighlightArt.Colour.White);
                bool scoring = state.ActivePlayer == Faction.TimeTravellers && state.Phase == Phase.Playing
                    && Rules.ScoringTiles(state, Faction.TimeTravellers).Any()
                    && (round == (state.Round == 1 ? Config.Rounds : state.Round - 1) || round == (state.Round == Config.Rounds ? 1 : state.Round + 1));
                ShowRoundTileHalf(sprite, 0, scoring, HighlightArt.Colour.Yellow);
            }
        }
    }

    // A blank round tile with a chosen tile flying onto it: gone once the tile has landed.
    private void FreeAfterSlide(Node2D blank) =>
        GetTree().CreateTimer(SlideSeconds).Timeout += () =>
        {
            if (IsInstanceValid(blank))
                blank.QueueFree();
        };

    // A held pass tile's income has been drawn this round: the round is under way and its holder hasn't passed (a tile
    // taken when passing pays next round).
    private static bool IncomeDrawn(GameState state, Faction faction) =>
        state.Phase == Phase.Playing && state.IsInGame(faction) && !state.HasPassed(faction);

    // The octagons on a player's board. A pass tile's only while it can be used: not on a tile picked before round 1, nor
    // once its holder has passed (the tile they take is for the next round), until the next round begins.
    private static ValueList<BonusActionId> ShownBonusActions(GameState state, PlayerState player)
    {
        bool nextRound = state.Phase is Phase.PickingPassTiles or Phase.RoundEndSpades
            || (state.Phase is Phase.Playing or Phase.OrderingTurns && (state.HasPassed(player.Faction) || state.SafeOpeningHeld));
        return nextRound
            ? new ValueList<BonusActionId>(player.BonusActions.Where(bonus => bonus.Source != BonusSource.PassTile))
            : player.BonusActions;
    }

    // What the panel's income shows: next round's, so not a held tile whose income has already been drawn.
    // Plus this round's cult reward as the tracks stand (coins, workers, priests, power: Rules.RoundEndIncome).
    // The Treasurers' Safe is not income: it shows on their board (PlayerPanel's book).
    private static Income PredictedIncome(GameState state, PlayerState player)
    {
        Income income = player.Income + Rules.RoundEndIncome(state, player.Faction) + Rules.LandscapeIncome(state, player.Faction); // (Nafghar's Sprawling Market)
        if (!IncomeDrawn(state, player.Faction))
            return income;
        foreach (int tile in new[] { player.PassTile, player.ExtraPassTile }.OfType<int>())
        {
            Income paid = PassTiles.All[tile].Income;
            income = new Income(income.Coins - paid.Coins, income.Workers - paid.Workers, income.Priests - paid.Priests,
                income.Power - paid.Power, income.VictoryPoints - paid.VictoryPoints);
        }
        return income;
    }

    // A half of a round tile lit (RoundTileView.HalfRect), on a holder node of its own (one EdgeHighlight per node).
    private static void ShowRoundTileHalf(Node2D tile, int half, bool on, HighlightArt.Colour colour)
    {
        var holder = tile.GetNodeOrNull<Node2D>($"Half{half}");
        if (holder is null)
        {
            if (!on || tile is not RoundTileView view || view.HalfRect(half) is null)
                return;
            holder = new Node2D { Name = $"Half{half}" };
            tile.AddChild(holder, false, InternalMode.Back);
        }
        if (tile is RoundTileView shown && shown.HalfRect(half) is Rect2 rect)
            EdgeHighlight.SetOnArea(holder, on, rect, rect.Size.X * 0.08f, 0, colour);
    }

    // The choice a pass tile flies from or back to, while the pass tile screen or the Archivists' overlay is shown.
    private Node2D PassTileChoiceShown(int tile) =>
        _passTileSelect.Visible ? TileChoice(_passTileSelect, tile).GetNode<Node2D>("Tile")
        : _passTileOverlay.Visible && _overlayPassTiles.TryGetValue(tile, out Node2D view) ? view
        : null;

    // Pass tiles: in their bank slot (with the coins on them), or on their holder's panel.
    // Those in the bank have a white edge highlight while a tile must be picked from it: during setup (once
    // the Atlanteans have the key token for their starting town), and after passing.
    private void RenderPassTiles(GameState state, bool animate)
    {
        bool choosing = state.Phase == Phase.PickingPassTiles && !state.Players.Any(player => player.StartingTownOwed)
            || state.Phase == Phase.Playing && state.ActivePlayer is Faction active
                && (state[active].PassTileOwed || state[active].ExtraPassTileOwed);
        // Fan factions: the Archivists picking two can't take back the tiles they held when passing (not lit).
        ValueList<int> givenBack = state.ActivePlayer is Faction picker && state.IsInGame(picker)
            ? state[picker].HeldPassTiles ?? ValueList<int>.Empty : ValueList<int>.Empty;
        var placements = new Dictionary<int, Placement>();
        for (var slot = 0; slot < state.PassTileBank.Count; slot++)
            if (state.PassTileBank[slot] is int tile)
                placements[tile] = new Placement(_passTileBank.GetNode<Node2D>($"Slot{slot}"), Vector2.Zero, 0, null);
        // The Archivists holding two (or picking their second): both shrunk (ArchivistsPassTileScale), the first in the
        // top left of the tile's place, the second in the bottom right.
        var small = new HashSet<int>();
        Vector2 corner = Art.PassTileTexture().GetSize() * (1 - ArchivistsPassTileScale) / 2;
        for (var p = 0; p < state.Players.Count; p++)
        {
            PlayerState holder = state.Players[p];
            bool two = holder.Faction == Faction.Archivists && (holder.ExtraPassTile is not null || holder.ExtraPassTileOwed);
            if (holder.PassTile is int held)
                placements[held] = new Placement(_panels[p].PassTileAnchor, two ? -corner : Vector2.Zero, 0, _panels[p]);
            if (holder.ExtraPassTile is int extra)
                placements[extra] = new Placement(_panels[p].PassTileAnchor, corner, 0, _panels[p]);
            if (two)
                small.UnionWith(new[] { holder.PassTile, holder.ExtraPassTile }.OfType<int>());
        }

        _bankPassTiles.Clear();
        _bankPassTiles.UnionWith(placements.Where(pair => pair.Value.Panel is null).Select(pair => pair.Key));

        foreach (int gone in _passTileSprites.Keys.Except(placements.Keys).ToList())
        {
            // Undone while the pass tiles (or the Archivists' extra one) are chosen: back to its choice.
            if (animate && PassTileChoiceShown(gone) is Node2D choice)
                FlyBackAndFree(_passTileSprites[gone], choice);
            else
                RemoveSprite(_passTileSprites[gone]);
            _passTileSprites.Remove(gone);
        }

        foreach (var (tile, placement) in placements)
        {
            // On a panel, as every other piece there: it moves and changes size with the panel's collapse and opening.
            Vector2 scale = ScaleFor(placement) * (small.Contains(tile) ? ArchivistsPassTileScale : 1f);
            Vector2 target = TargetFor(placement);
            if (!_passTileSprites.TryGetValue(tile, out Node2D sprite))
            {
                sprite = PassTileView.Create(tile);
                sprite.Position = target;
                sprite.Scale = scale;
                _pieceLayer.AddChild(sprite);
                _passTileSprites[tile] = sprite;
                // Chosen now: it flies in from its choice (the pass tile screen, or the Archivists' overlay).
                if (animate && PassTileChoiceShown(tile) is Node2D choice)
                    FlyIn(sprite, choice);
                else if (animate && state.Phase == Phase.ChoosingFactions && _overlayPassTileShown.TryGetValue(tile, out var overlaid))
                    FlyIn(sprite, overlaid.Position, overlaid.Scale);
            }

            if (sprite is PassTileView view)
            {
                view.ShowCoins(state.PassTileCoins[tile]);
                view.ShowIncomeDrawn(placement.Panel?.ShownFaction is Faction holding && IncomeDrawn(state, holding));
                // Its bonus action, crossed out once its holder has used it this round.
                Faction? holder = placement.Panel?.ShownFaction;
                bool used = holder is Faction owner && PassTiles.All[tile].BonusAction is BonusAction action
                    && state[owner].BonusActionsUsed.Contains(new BonusActionId(BonusSource.PassTile, action));
                bool selected = _bonus is { } waiting && waiting.Faction == holder
                    && waiting.Bonus.Source == BonusSource.PassTile;
                view.ShowAction(used, selected, PlayerPanel.SelectedTint);
            }

            sprite.ZIndex = RaiseFor(placement.Panel);
            EdgeHighlight.Set(sprite, choosing && placement.Panel is null && !givenBack.Contains(tile), HighlightArt.Colour.White, glints: 0);
            bool onPassedPanel = placement.Panel is not null && ShownPassed(state, placement.Panel.ShownFaction!.Value);
            bool shown = placement.Panel?.IsShownInLayout(placement.Anchor) ?? true;
            TintAndFade(sprite, onPassedPanel ? PlayerPanel.PassedTint : Colors.White, shown ? 1f : 0f, animate);
            Slide(sprite, target, animate);
            Resize(sprite, scale, animate);
        }
    }
}
