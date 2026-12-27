using System;
using System.Collections.Generic;
using System.Linq;
using Core;
using Godot;

namespace TMCalc;

// The rest of Main: the faction selection screen, and the faction abilities that need a control of their own
// (book actions, the Cultists' cult step, the Alchemists' VP trades, the Darklings' priest exchange, the Mermaids'
// river towns). A file of the same class (partial), only to keep Main.cs a manageable size.
public partial class Main
{
    // ---------- The faction selection screen ----------
    // Built in code from faction_choice.tscn (Portrait, OrderLabel), one per faction, under %FactionSelect, in the space
    // the player boards take later (FactionGridArea, screen pixels): a row per colour, the home terrains in the wheel's
    // order, then the ice, volcano and variable factions (with Fire & Ice only); in each row the published factions, then
    // the fan factions (with them only). Each choice is scaled to fit its cell (FactionGridStep: the space it needs at
    // full size); the rows and columns are spread out to the screen's edges and the map (GridPlace), each name under
    // its portrait. The factions are clicked in turn order: each chosen one is highlighted and numbered with its place in
    // the middle of its highlight; one that can't be added now is dimmed (its colour taken, every faction chosen, a choice
    // owed first, ...). Undo takes a choice back.
    // Fire & Ice: a faction that chooses its starting terrain gets a colour wheel over its portrait (ice and variable
    // factions as soon as they are added, the volcano faction once the factions are confirmed:
    // Phase.ChoosingSpecialTerrain), the terrains it may take lit; once chosen, that terrain's circle (with the ice or
    // variable ring) stays on its portrait as a badge. The Ice Maidens then take their favour from the favour bank, lit
    // as for a temple; it sits centred on the middle of their portrait's right edge (FavourSpot) until their board
    // appears (RenderFavours). The Archivists add a pass tile to the bank: those not chosen are laid out over the
    // screen (the pass tile overlay).

    private const string FactionChoiceScene = "res://scenes/faction_choice.tscn";

    private readonly Dictionary<Faction, Node2D> _choices = new();

    private void BuildFactionSelect()
    {
        foreach (Node old in _factionSelect.GetChildren())
        {
            _factionSelect.RemoveChild(old);
            old.QueueFree();
        }
        var scene = GD.Load<PackedScene>(FactionChoiceScene);
        foreach (Faction faction in AllFactions)
        {
            Node2D choice = scene.Instantiate<Node2D>();
            choice.Name = faction.ToString();
            _factionSelect.AddChild(choice);
            Label order = choice.GetNode<Label>("OrderLabel"); // the place in the turn order
            TextStyle.OutlinedBlack(order);
            order.HorizontalAlignment = HorizontalAlignment.Center;
            order.VerticalAlignment = VerticalAlignment.Center;
            order.MouseFilter = Control.MouseFilterEnum.Ignore;
            order.ZIndex = 1;
            Sprite2D portrait = choice.GetNode<Sprite2D>("Portrait");
            portrait.Texture = Art.PortraitTexture(faction);
            portrait.Scale = Vector2.One * FactionPortraitScale;

            // The name under the portrait, on one line (placed in RenderFactionSelect, once the portraits' size is known).
            var name = new Label
            {
                Name = "NameLabel",
                Text = Factions.Name(faction),
                HorizontalAlignment = HorizontalAlignment.Center,
                MouseFilter = Control.MouseFilterEnum.Ignore,
            };
            name.AddThemeFontSizeOverride("font_size", FactionNameFontSize);
            name.AddThemeConstantOverride("outline_size", 6);
            name.AddThemeColorOverride("font_outline_color", new Color("1b1b1b"));
            choice.AddChild(name);
            var badge = new ColourWheel
            {
                Name = "TerrainBadge", Visible = false, ZIndex = 2,
                Position = FactionBadgeOffset * FactionPortraitScale, Scale = Vector2.One * FactionBadgeScale,
            };
            choice.AddChild(badge);
            badge.Spread = 0f; // one circle
            // Where the Ice Maidens' favour sits until their board appears (RenderFavours).
            // (placed in FavourSpot, once the portrait's drawn part is known).
            choice.AddChild(new Node2D { Name = "FavourSpot", Scale = Vector2.One * FactionFavourScale });
            _choices[faction] = choice;
        }

        _setupWheel = new ColourWheel
        {
            Name = "StartingTerrainWheel", Visible = false, ZIndex = 30,
            Scale = Vector2.One * FactionWheelScale, BackingColour = FactionWheelBackingColour,
        };
        _factionSelect.AddChild(_setupWheel);
        _setupWheel.TerrainChosen += terrain =>
        {
            if (TerrainChooser(_history.Current) is PlayerState chooser)
                Submit(new ChooseStartingTerrain(chooser.Faction, terrain));
            else if (ChangelingsChoosing(_history.Current)) // fan factions: B, then C (MainFanFactionsEmberGeologistsChangelings.cs)
                OnChangelingTerrainChosen(terrain);
        };
        BuildPassTileOverlay();
    }

    private ColourWheel _setupWheel;

    // The faction choosing its starting terrain now, if any: an ice or variable faction just added, or the volcano
    // faction once the factions are confirmed (before the Changelings' B and C: Rules.LateTerrainChooser).
    private static PlayerState TerrainChooser(GameState state) => state.Phase switch
    {
        Phase.ChoosingFactions => state.Players.FirstOrDefault(p => p.Kind is FactionKind.Ice or FactionKind.Variable && p.StartingTerrain is null),
        Phase.ChoosingSpecialTerrain => state.Players.FirstOrDefault(p => p.Kind == FactionKind.Volcano && p.Faction == Rules.LateTerrainChooser(state)),
        _ => null,
    };

    // Where a faction's favour taken during faction choice sits (the Ice Maidens'): beside its portrait.
    // The favour's centre on the middle of the right edge of the portrait's drawn part (+ FactionFavourOffset).
    private Node2D FavourSpot(Faction faction)
    {
        Node2D spot = Choice(faction).GetNode<Node2D>("FavourSpot");
        Sprite2D portrait = ChoicePortrait(faction);
        Rect2 painted = PaintedRect(portrait);
        spot.Position = portrait.Position + new Vector2(painted.End.X, painted.GetCenter().Y) * portrait.Scale + FactionFavourOffset;
        return spot;
    }

    // ---------- The Archivists' extra pass tile, chosen on the faction screen ----------

    private Node2D _passTileOverlay;
    private readonly Dictionary<int, Node2D> _overlayPassTiles = new();
    // Where each tile of the overlay was last shown (global position and scale): the one chosen flies from there to
    // the bank (RenderPassTiles), though the overlay is gone by then.
    private readonly Dictionary<int, (Vector2 Position, Vector2 Scale)> _overlayPassTileShown = new();

    private void BuildPassTileOverlay()
    {
        _passTileOverlay = new Node2D { Name = "PassTileOverlay", Visible = false, ZIndex = 40 };
        _factionSelect.AddChild(_passTileOverlay);
        const float far = 5000f; // the dim covers the whole screen, wherever the faction screen is
        _passTileOverlay.AddChild(new Polygon2D
        {
            Name = "Dim", Color = PassTileOverlayDimColour,
            Polygon = new[] { new Vector2(-far, -far), new Vector2(far, -far), new Vector2(far, far), new Vector2(-far, far) },
        });
        foreach (int tile in PassTiles.For(GameKind.TerraMystica))
        {
            Node2D view = PassTileView.Create(tile);
            view.Scale = Vector2.One * PassTileOverlayScale;
            _passTileOverlay.AddChild(view);
            _overlayPassTiles[tile] = view;
        }
    }

    // While the Archivists owe a pass tile: the tiles not chosen, in a row centred on PassTileOverlayCentre (screen
    // pixels), lit white (no glint).
    private void RenderPassTileOverlay(GameState state)
    {
        bool owing = state.Phase == Phase.ChoosingFactions && state.Players.Any(p => p.ExtraBankTileOwed);
        _passTileOverlay.Visible = owing;
        if (!owing)
            return;
        List<int> open = Rules.UnchosenPassTiles(state).ToList();
        Vector2 centre = _factionSelect.ToLocal(PassTileOverlayCentre);
        foreach (var (tile, view) in _overlayPassTiles)
        {
            int place = open.IndexOf(tile);
            view.Visible = place >= 0;
            if (place < 0)
                continue;
            view.Position = centre + new Vector2((place - (open.Count - 1) / 2f) * PassTileOverlayStep, 0);
            EdgeHighlight.Set(view, true, HighlightArt.Colour.White);
            _overlayPassTileShown[tile] = (view.GlobalPosition, view.GlobalScale);
        }
    }

    private int? OverlayPassTileUnder(Vector2 point) =>
        _passTileOverlay.Visible
            ? _overlayPassTiles.Where(pair => pair.Value.Visible && Hit.IsOver(pair.Value, point)).Select(pair => (int?)pair.Key).FirstOrDefault()
            : null;

    // ---------- The grid ----------

    // A faction's row: the base game's factions by home terrain in the wheel's order (0-6), then the ice (7), volcano
    // (8) and variable (9) factions.
    private static int GridRow(Faction faction) => Factions.Kind(faction) switch
    {
        FactionKind.Base => Terrains.Wheel.IndexOf(Factions.HomeTerrain(faction)),
        FactionKind.Ice => 7,
        FactionKind.Volcano => 8,
        _ => 9,
    };

    // The factions in the grid for these options: Fire & Ice's only with it, Terra Nova's snow factions with its community
    // expansion, the fan factions only with them.
    private static bool Shown(GameOptions options, Faction faction) =>
        Factions.GameOf(faction) == (options.TerraNova is null ? GameKind.TerraMystica : GameKind.TerraNova)
        && ((options.TerraNova is { } nova ? nova.CommunityExpansion : options.FireAndIce) || Factions.Kind(faction) == FactionKind.Base) && (options.FanFactions || !Factions.IsFanFaction(faction));

    // The rows shown (seven, or ten with Fire & Ice), and the most factions in a row (two, or four with the fan factions).
    private static List<int> ShownRows(GameOptions options) =>
        AllFactions.Where(faction => Shown(options, faction)).Select(GridRow).Distinct().OrderBy(row => row).ToList();

    private static int GridColumns(GameOptions options) =>
        AllFactions.Where(faction => Shown(options, faction)).GroupBy(GridRow).Max(row => row.Count());

    // A faction's column: its place in its row, in enum order (the published ones first).
    private static int GridColumn(GameOptions options, Faction faction) =>
        Math.Max(0, AllFactions.Where(other => GridRow(other) == GridRow(faction) && Shown(options, other)).ToList().IndexOf(faction));

    // One faction's cell, for the choices' size only: FactionGridArea's size shared out.
    private Vector2 FactionCell(GameOptions options) =>
        new(FactionGridArea.Size.X / GridColumns(options), FactionGridArea.Size.Y / ShownRows(options).Count);

    // A choice's size: as big as its cell allows (FactionGridStep is the space it takes at full size), never bigger.
    private float FactionChoiceScale(GameOptions options)
    {
        Vector2 cell = FactionCell(options);
        return Mathf.Min(1f, Mathf.Min(cell.X / FactionGridStep.X, cell.Y / FactionGridStep.Y));
    }

    // Where a faction's choice goes (its portrait's centre), the rows and columns evenly spread (screen pixels):
    // - top: the top row's portraits FactionGridMargin below the top of the screen;
    // - bottom: the bottom row FactionGridMargin above the bottom of the screen: its starting-terrain wheel (fully
    //   spread, with its backing) if it is a row of factions that choose their terrain here, and its names;
    // - left: the starting-terrain wheel over a portrait in the first column FactionGridMargin inside the left of the
    //   screen;
    // - right: the fourth column's portraits (there or not) as far from the map's left side (before the map is shown: the right of
    //   FactionGridArea) as the first column's are from the left of the screen.
    // %FactionSelect is taken to be at screen scale.
    private Vector2 GridPlace(Faction faction)
    {
        GameOptions options = _history.Current.Options;
        List<Faction> shown = AllFactions.Where(other => Shown(options, other)).ToList();
        List<int> rows = ShownRows(options);
        int columns = GridColumns(options);
        float scale = FactionChoiceScale(options);
        Rect2 box = PortraitBox();
        Rect2 screen = GetViewportRect();

        float wheelReach = (_setupWheel.RingRadius + _setupWheel.CircleRadius + _setupWheel.BackingMargin) * FactionWheelScale;

        float top = screen.Position.Y + FactionGridMargin - box.Position.Y * scale;
        float nameHeight = shown.Max(other => NameSize(other).Y);
        float bottom = screen.End.Y - FactionGridMargin - box.End.Y * scale - FactionNameGap - nameHeight * scale;
        int lastRow = rows[^1];
        if (shown.Any(other => GridRow(other) == lastRow && Factions.Kind(other) != FactionKind.Base))
            bottom = Mathf.Min(bottom, screen.End.Y - FactionGridMargin - wheelReach - FactionWheelOffset.Y);
        float rowStep = rows.Count > 1 ? (bottom - top) / (rows.Count - 1) : 0;

        float left = screen.Position.X + FactionGridMargin + wheelReach - FactionWheelOffset.X;
        float edgeGap = left + box.Position.X * scale - screen.Position.X; // the left of the screen to the first portraits
        Rect2 map = _map.ShownBounds();
        float mapLeft = map.Size.X > 0 ? map.Position.X : FactionGridArea.End.X;
        float right = mapLeft - edgeGap - box.End.X * scale;
        float columnStep = (right - left) / (Math.Max(columns, FactionGridColumns) - 1); // two columns: where the first two of four are

        int row = Math.Max(0, rows.IndexOf(GridRow(faction)));
        return _factionSelect.ToLocal(new Vector2(left + GridColumn(options, faction) * columnStep, top + row * rowStep));
    }

    private const int FactionGridColumns = 4; // with the fan factions

    // Every portrait's box in its choice's pixels: the drawn part of every portrait together (StandardPortraitRect).
    private Rect2 PortraitBox()
    {
        Sprite2D portrait = ChoicePortrait(AllFactions[0]);
        Rect2 painted = StandardPortraitRect();
        return new Rect2(portrait.Position + painted.Position * portrait.Scale, painted.Size * portrait.Scale);
    }

    // A name's size on one line, in its choice's pixels.
    private Vector2 NameSize(Faction faction) => Choice(faction).GetNode<Label>("NameLabel").GetCombinedMinimumSize();

    private Node2D Choice(Faction faction) => _choices[faction];
    private Sprite2D ChoicePortrait(Faction faction) => Choice(faction).GetNode<Sprite2D>("Portrait");

    private Faction? ChoiceUnder(Vector2 point) =>
        AllFactions
            .Where(faction => Choice(faction).Visible && IsUnder(ChoicePortrait(faction), point))
            .Select(faction => (Faction?)faction)
            .FirstOrDefault();

    // Every portrait in the grid: the chosen highlighted and numbered in turn order, those that can't be added now dimmed.
    private void RenderFactionSelect(GameState state)
    {
        if (!_factionSelect.Visible)
            return; // brought up to date when it shows again
        List<Faction> chosen = state.Players.Select(player => player.Faction).ToList();
        foreach (Faction faction in AllFactions)
        {
            Node2D choice = Choice(faction);
            bool inGame = state.IsInGame(faction);
            bool unavailable = !inGame && !Rules.Apply(state, new AddPlayer(faction, LandscapeSets.Ideas(state, faction).Count > 1 ? 1 : 0)).Accepted;
            ShowChosenFaction(choice, inGame);
            choice.Modulate = unavailable ? UnchosenTint : Colors.White;
            choice.Visible = Shown(state.Options, faction);
            choice.Scale = Vector2.One * FactionChoiceScale(state.Options);
            choice.Position = GridPlace(faction); // straight there: the portraits never slide about
            ShowTerrainBadge(choice, inGame ? state[faction] : null);

            // The place in the turn order, in the middle of the highlight.
            Label order = choice.GetNode<Label>("OrderLabel");
            int place = chosen.IndexOf(faction); // -1 if not chosen
            order.Text = place >= 0 ? (place + 1).ToString() : "";
            order.Size = FactionOrderLabelSize;
            order.Position = ChoiceHighlightRect(choice).GetCenter() - order.Size / 2;

            // The name under the portrait, centred on it, its top FactionNameGap (screen pixels) below the portraits' box
            // (0: touching it).
            Rect2 box = PortraitBox();
            Label name = choice.GetNode<Label>("NameLabel");
            name.Size = NameSize(faction);
            name.Position = new Vector2(box.GetCenter().X - name.Size.X / 2, box.End.Y + FactionNameGap / choice.Scale.Y);
        }

        // The starting-terrain wheel over the portrait of the faction choosing (the terrains it may take lit).
        PlayerState chooser = TerrainChooser(state);
        _setupWheel.Visible = chooser is not null;
        // Fan factions: the Changelings' B and C once every other terrain is chosen (B lit white once clicked).
        if (chooser is null && ChangelingsChoosing(state))
        {
            _setupWheel.Visible = true;
            _setupWheel.Position = GridPlace(Faction.Changelings) + FactionWheelOffset;
            _setupWheel.Wheel = Terrains.Wheel;
            List<Terrain> open = ChangelingChoices(state);
            _setupWheel.SetDisabled(Terrains.Wheel.Except(open));
            _setupWheel.ShowChoices(Terrains.Wheel[0], open,
                terrain => terrain == _changelingB ? HighlightArt.Colour.White : HighlightArt.Colour.Purple);
        }
        else
            _changelingB = null;
        if (chooser is not null)
        {
            _setupWheel.Position = GridPlace(chooser.Faction) + FactionWheelOffset;
            _setupWheel.Wheel = state.Ruleset.Wheel;
            List<Terrain> open = state.Ruleset.Wheel
                .Where(terrain => Rules.Apply(state, new ChooseStartingTerrain(chooser.Faction, terrain)).Accepted).ToList();
            _setupWheel.SetDisabled(state.Ruleset.Wheel.Except(open));
            _setupWheel.ShowChoices(state.Ruleset.Wheel[0], open);
        }
        RenderPassTileOverlay(state);
    }

    // A chosen starting terrain on the portrait: its circle, with the ice ring (ice factions) or the variable ring
    // (Riverwalkers, Shapeshifters) over it; volcano factions' just the circle. Nothing before it is chosen.
    private static void ShowTerrainBadge(Node2D choice, PlayerState player)
    {
        if (choice.GetNodeOrNull<ColourWheel>("TerrainBadge") is not ColourWheel badge)
            return;
        badge.Visible = player?.StartingTerrain is not null;
        if (player?.StartingTerrain is not Terrain start)
            return;
        badge.Focus = start;
        badge.Ring = player.Kind is FactionKind.Ice or FactionKind.Variable ? start : null;
        badge.RingIcon = player.Kind == FactionKind.Ice ? Icon.IceRing : Icon.VariableRing;
        badge.ShowStill(start);
    }

    // A chosen faction: a white edge highlight (no glints) round its portrait, as tiles and areas have elsewhere. The
    // same size for every faction: big enough for every portrait's drawing.
    private void ShowChosenFaction(Node2D choice, bool chosen) =>
        EdgeHighlight.SetOnArea(choice, chosen, ChoiceHighlightRect(choice), FactionHighlightCornerRadius, 0, HighlightArt.Colour.White,
            FactionHighlightScale);

    // The highlight's square, in the choice's own pixels: the drawn part of every portrait (StandardPortraitRect), grown
    // by FactionHighlightMargin.
    private Rect2 ChoiceHighlightRect(Node2D choice)
    {
        Sprite2D portrait = choice.GetNode<Sprite2D>("Portrait");
        Rect2 painted = StandardPortraitRect();
        return new Rect2(portrait.Position + painted.Position * portrait.Scale, painted.Size * portrait.Scale).Grow(FactionHighlightMargin);
    }

    // The part of a portrait that is drawn (its transparent margin left out), in the sprite's own pixels; worked out
    // once per picture.
    private readonly Dictionary<Texture2D, Rect2> _paintedPortraits = new();

    // Every portrait's drawing on the faction screen together (PaintedRect, in a portrait sprite's own pixels, round its
    // centre): the highlight's one size. Worked out once all the choices are made.
    private Rect2? _standardPortrait;

    private Rect2 StandardPortraitRect()
    {
        if (_standardPortrait is Rect2 known)
            return known;
        Rect2? all = null;
        foreach (Node2D choice in _choices.Values)
            if (choice.GetNodeOrNull<Sprite2D>("Portrait") is Sprite2D sprite && sprite.Texture is not null)
            {
                Rect2 painted = PaintedRect(sprite);
                all = all?.Merge(painted) ?? painted;
            }
        Rect2 standard = all ?? new Rect2(-50, -50, 100, 100);
        if (all is not null)
            _standardPortrait = standard;
        return standard;
    }

    private Rect2 PaintedRect(Sprite2D sprite)
    {
        Rect2 whole = sprite.GetRect();
        if (sprite.Texture is not Texture2D texture)
            return whole;
        if (!_paintedPortraits.TryGetValue(texture, out Rect2 used))
        {
            used = new Rect2(0, 0, 1, 1);
            Image image = texture.GetImage();
            if (image is not null && !image.IsEmpty())
            {
                if (image.IsCompressed())
                    image.Decompress();
                Rect2I area = image.GetUsedRect();
                if (area.Size.X > 0 && area.Size.Y > 0)
                {
                    Vector2 size = image.GetSize();
                    used = new Rect2((Vector2)area.Position / size, (Vector2)area.Size / size);
                }
            }
            _paintedPortraits[texture] = used;
        }
        return new Rect2(whole.Position + used.Position * whole.Size, used.Size * whole.Size);
    }

    // ---------- Faction abilities: clicks ----------

    // Handles a press on: a track while the Acolytes pay steps for a Volcano, while the Cultists (or the Acolytes)
    // owe a cult step, or while a key's track is to be chosen; the active player's book action (the Engineers' bridge); the Alchemists' VP (sells 1 for a coin)
    // or coins (picked up, to drop on their VP: 2 for 1 VP).
    // Returns false if the press was on none of these.
    private bool OnPressFactionAbilities(Vector2 mouse)
    {
        GameState state = _history.Current;
        if (state.Phase is not (Phase.Playing or Phase.RoundEndSpades) || state.ActivePlayer is not Faction active)
            return false;

        // The Acolytes paying for a Volcano (from a lit track), or taking the steps their spades became (between rounds too).
        if (state[active].CultStepsToPay > 0 && TrackAt(mouse) is Track paid)
        {
            Submit(new PayCultSteps(active, paid)); // refused with a reason if that track has too few steps
            return true;
        }
        if (state[active].CultStepsOwed > 0 && TrackAt(mouse) is Track track)
        {
            Submit(new TakeCultStep(active, track));
            return true;
        }
        // Fewer keys than tracks waiting at 9 for one (a town's steps on every track): the track the key takes up.
        if (state[active].TopStepChoiceOwed && TrackAt(mouse) is Track top)
        {
            Submit(new TakeTopStep(active, top)); // refused with a reason if that track isn't waiting
            return true;
        }

        if (state.Phase != Phase.Playing || PanelFor(active) is not PlayerPanel panel)
            return false;

        if (IsInteractive(panel) && panel.IsOverBookAction(mouse))
        {
            OnBookClicked(active); // the bridge, the fan factions' books (MainFanFactions.cs)
            return true;
        }

        if (active == Faction.Alchemists && IsInteractive(panel))
        {
            if (panel.IsOverVictoryPointZone(mouse))
            {
                Submit(new ConvertVictoryPointToCoin(active));
                return true;
            }
            if (panel.IsOverCoinZone(mouse))
            {
                TryStartCoinDrag(panel, active, mouse);
                return true;
            }
        }
        return false;
    }

    // ---------- The Alchemists: dragging coins onto their VP ----------

    private Sprite2D _draggedCoin;
    private PlayerPanel _coinDragPanel;

    private void TryStartCoinDrag(PlayerPanel panel, Faction faction, Vector2 mouse)
    {
        MoveResult trial = Rules.Apply(_history.Current, new ConvertCoinsToVictoryPoint(faction));
        if (!trial.Accepted)
        {
            ShowIssues(trial.Issues); // e.g. "The Alchemists need 2 coins for a victory point."
            return;
        }
        _draggedCoin = new Sprite2D
        {
            Texture = Art.ResourceIcon(ResourceKind.Coin, size: 64),
            ZIndex = 100,
            Scale = _pieceLayer.GlobalScale,
        };
        AddChild(_draggedCoin);
        _draggedCoin.GlobalPosition = mouse;
        _coinDragPanel = panel;
        panel.HighlightVictoryPointZone(true);
        ShowPrompt("Drop on their VP: 2 coins for 1 VP.");
    }

    private void EndCoinDrag()
    {
        PlayerPanel panel = _coinDragPanel;
        bool onVictoryPoints = panel.IsOverVictoryPointZone(GetGlobalMousePosition());
        panel.HighlightVictoryPointZone(false);
        _draggedCoin.QueueFree();
        _draggedCoin = null;
        _coinDragPanel = null;
        ShowNote("");
        if (onVictoryPoints && panel.ShownFaction is Faction faction)
            Submit(new ConvertCoinsToVictoryPoint(faction)); // dropped anywhere else: nothing happens
    }

    // ---------- Faction abilities: drawing ----------

    private readonly HashSet<Track> _cultTracksLit = new();
    private readonly HashSet<int> _riverTownHexesLit = new();

    private void RenderFactionAbilities(GameState state)
    {
        Faction? active = state.Phase is Phase.Playing or Phase.RoundEndSpades ? state.ActivePlayer : null;

        // A cult step owed (the Cultists', the Acolytes'): every track lit yellow, one glint, until one is clicked.
        // The Acolytes paying for a Volcano: only the tracks with enough steps. A key to place: the tracks it can take up.
        var lit = new HashSet<Track>();
        if (active is Faction stepper)
        {
            PlayerState player = state[stepper];
            if (player.CultStepsToPay > 0)
                lit.UnionWith(Rules.TracksThatCanPay(state, stepper, player.CultStepsToPay));
            else if (player.CultStepsOwed > 0 || (player.WitchesTownBonusHex is not null && _townStepsChosen)) // MainLandscapes.cs
                lit.UnionWith(AllTracks);
            else if (player.TopStepChoiceOwed && player.TopStepsHeld is { } held) // a key to place: the tracks waiting at 9
                lit.UnionWith(held.Where(track => player.TrackSteps[(int)track] == Config.TrackMax - 1));
        }
        lit.UnionWith(FanTracksLit(state)); // the Djinni's starting steps and lamp (MainFanFactions.cs)
        foreach (Track track in AllTracks)
            if (lit.Contains(track) || _cultTracksLit.Contains(track))
                EdgeHighlight.SetOnCultTrack(_tracks.GetNode<Node2D>(track.ToString()), lit.Contains(track), glints: 1);
        _cultTracksLit.Clear();
        _cultTracksLit.UnionWith(lit);

        // The Mermaids' river towns: each river hex a key could go on, lit white with one glint.
        var rivers = new HashSet<int>(RiverTownsNow(state).Select(river => river.RiverHex));
        foreach (int hex in _riverTownHexesLit.Except(rivers).ToList())
            _map.ShowHexHighlight(hex, false);
        foreach (int hex in rivers)
            _map.ShowHexHighlight(hex, true, glints: 1);
        _riverTownHexesLit.Clear();
        _riverTownHexesLit.UnionWith(rivers);
    }

    // The Mermaids' river towns open to them now: on their turn, while nothing else is under way (spades, a bridge,
    // power offers, a town they must form first, a cult step).
    private static ValueList<RiverTown> RiverTownsNow(GameState state)
    {
        if (state.Phase != Phase.Playing || state.ActivePlayer is not Faction active || active is not (Faction.Mermaids or Faction.SeaDogs)
            || state.SpadesPending || state[active].BridgesOwed > 0 || state.PowerOffers.Count > 0
            || Rules.FormableTowns(state, active).Count > 0)
            return ValueList<RiverTown>.Empty;
        return Rules.RiverTowns(state, active);
    }

    // ---------- Names in messages ----------

    // "Chaos Magicians" rather than the enum's ChaosMagicians; "nobody" for null.
    private static string NameOf(Faction? faction) => faction is Faction f ? Factions.Name(f) : "nobody";
}
