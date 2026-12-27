using System;
using System.Collections.Generic;
using System.Linq;
using Core;
using Godot;

namespace TMCalc;

// The rest of Main: what only Terra Nova has on screen. A file of the same class (partial).
//   Setup: its round and pass tiles to choose from (on the same two screens as Terra Mystica's); with the community
//     expansion, the endgame scoring (three squares: clicking one goes on) and the six or five power actions (clicked in
//     the order they go on the board, then the step button's tick).
//   The board: no cult tracks, priest zones, favours or shared keys (their places are left empty); everyone's personal keys
//     on their own boards, dragged or clicked from there to form a town.
//   Two-player variants: the map's marks for neutral houses, and the houses. Placing one: click a lit hex (Lucky Digger,
//     nowhere for the one drawn: the step button's tick puts it back).
//   Play: the "10 coins for a bridge" action on the building board; either palace first; a free house (the Fire Sprites',
//     a power action's) on a lit hex, or the step button's tick to give it up; the Water Sprites' patched town reward, two
//     chips over the town; between rounds, power into coins on any opened board until the step button's tick.
public partial class Main
{
    private GameKind Game => _history.Current.Ruleset.Game;

    // ---------- Setup screens ----------

    private static readonly IReadOnlyList<int> AllRoundTiles = RoundTiles.For(GameKind.TerraMystica).Concat(RoundTiles.For(GameKind.TerraNova)).ToList();
    private static readonly IReadOnlyList<int> AllPassTiles = PassTiles.For(GameKind.TerraMystica).Concat(PassTiles.For(GameKind.TerraNova)).ToList();
    private const int BlankSquareTile = -2; // RenderRoundTiles: a round without a tile yet, Terra Nova's

    private const string NovaChoices = "TerraNova";
    private const string TileChoiceScene = "res://scenes/tile_choice.tscn";
    private Node2D _endgameSelect, _powerActionSelect;
    private readonly Dictionary<EndgameScoring, Node2D> _endgameChoices = new();
    private readonly Dictionary<int, PowerActionView> _powerActionChoices = new();

    // Made once (from _Ready): the choices the scene doesn't have.
    private void ReadyTerraNova()
    {
        AddTileChoices(_roundTileSelect, RoundTiles.For(GameKind.TerraNova), NovaRoundTileStart, NovaRoundTileStep, NovaRoundTilesPerRow, 1f, id => RoundTileView.Create(id));
        AddTileChoices(_passTileSelect, PassTiles.For(GameKind.TerraNova), Vector2.Zero, new Vector2(NovaPassTileStep, 0), 0, NovaPassTileScale, id => PassTileView.Create(id));

        _endgameSelect = new Node2D { Name = "EndgameSelect", Visible = false, Position = NovaSelectCentre };
        AddChild(_endgameSelect);
        EndgameScoring[] scorings = Enum.GetValues<EndgameScoring>();
        for (var i = 0; i < scorings.Length; i++)
        {
            Node2D square = ChoiceSquare(scorings[i].ToString(), EndgameScoringIcon(scorings[i]), EndgameSquareSide);
            square.Position = new Vector2((i - (scorings.Length - 1) / 2f) * EndgameSquareStep, 0);
            square.AddChild(ChoiceName(EndgameScoringName(scorings[i]), EndgameSquareSide / 2 + 8, EndgameSquareStep));
            _endgameSelect.AddChild(square);
            _endgameChoices[scorings[i]] = square;
        }

        _powerActionSelect = new Node2D { Name = "PowerActionSelect", Visible = false, Position = NovaSelectCentre };
        AddChild(_powerActionSelect);
        var scene = GD.Load<PackedScene>("res://scenes/power_action.tscn");
        IReadOnlyList<int> actions = PowerActions.For(GameKind.TerraNova);
        int rows = (actions.Count + NovaPowerActionsPerRow - 1) / NovaPowerActionsPerRow;
        for (var i = 0; i < actions.Count; i++)
        {
            var view = scene.Instantiate<PowerActionView>();
            view.Name = $"Choice{actions[i]}";
            view.Scale = Vector2.One * NovaPowerActionScale;
            view.Position = new Vector2((i % NovaPowerActionsPerRow - (NovaPowerActionsPerRow - 1) / 2f) * NovaPowerActionStep.X,
                (i / NovaPowerActionsPerRow - (rows - 1) / 2f) * NovaPowerActionStep.Y);
            _powerActionSelect.AddChild(view);
            view.ShowAction(actions[i]);
            _powerActionChoices[actions[i]] = view;
        }
    }

    private static void AddTileChoices(Node2D screen, IReadOnlyList<int> tiles, Vector2 start, Vector2 step, int perRow, float scale, Func<int, Node2D> view)
    {
        var scene = GD.Load<PackedScene>(TileChoiceScene);
        var holder = new Node2D { Name = NovaChoices }; // apart from the scene's own, which their screen lays out itself (EvenlySpaced)
        screen.AddChild(holder);
        for (var i = 0; i < tiles.Count; i++)
        {
            var choice = scene.Instantiate<Node2D>();
            choice.Name = $"Tile{tiles[i]}";
            choice.Position = start + (perRow > 0 ? new Vector2(i % perRow * step.X, i / perRow * step.Y) : step * i);
            choice.Scale = Vector2.One * scale;
            choice.Visible = false;
            holder.AddChild(choice);
            SetUpTileChoice(choice, view(tiles[i]));
        }
    }

    private static Label ChoiceName(string text, float top, float width)
    {
        var name = new Label
        {
            Name = "Name", Text = text, HorizontalAlignment = HorizontalAlignment.Center, Position = new Vector2(-width / 2, top),
            Size = new Vector2(width, 30), MouseFilter = Control.MouseFilterEnum.Ignore,
        };
        name.AddThemeFontSizeOverride("font_size", 24);
        name.AddThemeConstantOverride("outline_size", 6);
        name.AddThemeColorOverride("font_outline_color", new Color("1b1b1b"));
        return name;
    }

    private static Icon EndgameScoringIcon(EndgameScoring scoring) => scoring switch
    {
        EndgameScoring.LargestNetwork => Icon.Network,
        EndgameScoring.Settlements => Icon.ScoringClusters,
        _ => Icon.ScoringBestTown,
    };

    private static string EndgameScoringName(EndgameScoring scoring) => scoring switch
    {
        EndgameScoring.LargestNetwork => "Largest network",
        EndgameScoring.Settlements => "Most settlements",
        _ => "Most valuable town",
    };

    // Tiles of the game being set up; the community expansion's only with it.
    private static bool InThisGame(GameState state, RoundTileDefinition tile) =>
        tile.Game == state.Ruleset.Game && (!tile.CommunityExpansion || state.TerraNova.CommunityExpansion);
    private static bool InThisGame(GameState state, PassTileDefinition tile) =>
        tile.Game == state.Ruleset.Game && (!tile.CommunityExpansion || state.TerraNova.CommunityExpansion);

    private void RenderTerraNovaScreens(GameState state, bool animate)
    {
        ShowScreen(_endgameSelect, state.Phase == Phase.ChoosingEndgameScoring, animate);
        ShowScreen(_powerActionSelect, state.Phase == Phase.ChoosingPowerActions, animate);
        foreach (var (action, view) in _powerActionChoices)
            view.Visible = !state.PowerActionsOnBoard.Contains(action); // (chosen: on the board)
    }

    private Move TerraNovaSetupMoveAt(GameState state, Vector2 point) => state.Phase switch
    {
        Phase.ChoosingEndgameScoring => _endgameChoices
            .Where(pair => IsOverSquare(pair.Value, Vector2.One * EndgameSquareSide, point))
            .Select(pair => new ChooseEndgameScoring(pair.Key)).FirstOrDefault(),
        Phase.ChoosingPowerActions => _powerActionChoices
            .Where(pair => pair.Value.Visible && Hit.IsOver(pair.Value, point))
            .Select(pair => new ChoosePowerAction(pair.Key)).FirstOrDefault(),
        Phase.ChoosingNeutralHouses when _map.HexAt(point) is int hex => new PlaceNeutralHouse(hex), // refused with a reason elsewhere
        _ => null,
    };

    // ---------- The board's parts ----------

    private void ShowGameParts()
    {
        bool mystica = Game == GameKind.TerraMystica;
        foreach (Node2D part in new[] { _tracks, _priestZones, _favourBank, _keyBank })
            if (part is not null)
                part.Visible = mystica;
        PlacePassTileBank(nova: !mystica);
    }

    private Vector2? _mysticaPassTileBank; // the scene's place for it

    // Terra Nova's pass tiles: NovaPassTileBankGap below the power actions, the first tile's left edge at the first action's.
    private void PlacePassTileBank(bool nova)
    {
        _mysticaPassTileBank ??= _passTileBank.Position;
        Vector2 place = _mysticaPassTileBank.Value;
        if (nova && PowerActionPlace(0).GetNodeOrNull<Sprite2D>("Background") is Sprite2D { Texture: not null } ribbon)
        {
            Vector2 corner = _powerActions.Position + PowerActionPlace(0).Position + ribbon.Position
                + new Vector2(-ribbon.Texture.GetSize().X * ribbon.Scale.X, ribbon.Texture.GetSize().Y * ribbon.Scale.Y) / 2;
            place = corner + new Vector2(0, NovaPassTileBankGap) + Art.PassTileTexture().GetSize() / 2;
        }
        _passTileBank.Position = place;
    }

    // What the panel's building board shows of Terra Nova (from RenderPanels, before the player is shown).
    private void ShowTerraNovaBoard(PlayerPanel panel, GameState state, PlayerState player)
    {
        if (panel.Board is not BuildingBoard board)
            return;
        bool nova = state.Ruleset.Game == GameKind.TerraNova;
        board.TerraNova = nova ? state.TerraNova : null;
        if (!nova)
            return;
        board.ShowRightPalaceBuilt(player.RightPalaceBuilt);
        panel.ShowSpecialToken(player.Power.Special > 0);
        bool patched = state.TerraNova.CommunityPatch;
        board.ShowTradingPostCoins(player.Faction != Faction.SandCats || !player.LeftPalaceBuilt ? null : patched ? (4, 5) : (5, 7));
        board.ShowBridgeAction(player.Colour, state.BridgesLeft(player.Faction),
            possible: state.Phase == Phase.Playing && state.ActivePlayer == player.Faction
                && Rules.Apply(state, new Core.BuildBridge(player.Faction)).Accepted);
    }

    // ---------- Personal keys ----------

    // The key token a click on this kind picks up: the top of its stack in the bank; in Terra Nova the active player's own.
    private KeyTile? KeyOfKind(int kind)
    {
        GameState state = _history.Current;
        if (state.Ruleset.PersonalKeys)
            return state.ActivePlayer is Faction active && state[active].PersonalKeys is { } own
                ? own.Where(key => key.Id == kind).Select(key => (KeyTile?)key).FirstOrDefault() : null;
        return state.KeyBank[kind].Count > 0 ? state.KeyBank[kind][^1] : null;
    }

    // Everyone's keys still to use, on their boards. Only the active player's can be picked up (and are lit for a town).
    private void PlacePersonalKeys(GameState state, Dictionary<KeyTile, (Placement Placement, float Scale)> placements, HashSet<KeyTile> usable)
    {
        if (!state.Ruleset.PersonalKeys)
            return;
        List<int> kinds = Enumerable.Range(0, KeyTiles.Count).Where(id => KeyTiles.All[id].Game == state.Ruleset.Game).ToList();
        for (var p = 0; p < state.Players.Count; p++)
        {
            PlayerPanel panel = _panels[p];
            if (panel.PersonalKeys is null)
                continue;
            foreach (KeyTile key in state.Players[p].PersonalKeys ?? ValueList<KeyTile>.Empty)
            {
                placements[key] = (new Placement(panel.PersonalKeys, panel.PersonalKeySpot(kinds.IndexOf(key.Id)), 0, panel), panel.PersonalKeyScale);
                if (state.ActivePlayer == state.Players[p].Faction && !panel.IsCompact)
                {
                    usable.Add(key);
                    _bankKeys.Add(key);
                }
            }
        }
    }

    // A key token's view; a personal one framed in its owner's colour.
    private Node2D CreateKey(KeyTile tile)
    {
        KeyTileView view = KeyTileView.Create(tile.Id);
        if (KeyTiles.All[tile.Id].Game == GameKind.TerraNova)
            view.Frame = Art.PieceColour((PlayerColour)tile.Copy); // (KeyTiles.Personal: Copy is the owner's colour)
        return view;
    }

    // ---------- Neutral houses ----------

    // The two-player variants: neutral houses, and marks on the map for them.
    private static bool HasNeutralHouses(GameState state) =>
        state.Ruleset.Game == GameKind.TerraNova && state.TerraNova.Variant != TwoPlayerVariant.None;

    // The marks still free, each at the bottom corner of its hex.
    private void RenderNeutralMarks(GameState state) =>
        _map.ShowNeutralMarks(HasNeutralHouses(state) && _board.Visible
            ? (state.NeutralMarks ?? ValueList<NeutralMark>.Empty).Where(mark => !state.IsOccupied(mark.Hex) && state.HexTerrain[mark.Hex] == mark.Terrain).ToList()
            : new List<NeutralMark>());

    // ---------- Free houses and the town reward ----------

    // The Fire Sprites' house at the edge, or a power action's (Terra Nova's community expansion).
    private static bool OwesFreeHouse(PlayerState player) => player.EdgeHouseOwed || player.FreeBuildingOwed == PieceKind.Dwelling;

    private static IReadOnlyList<int> FreeHouseHexes(GameState state) =>
        state.Phase == Phase.Playing && state.ActivePlayer is Faction active && OwesFreeHouse(state[active])
            && state[active].NextBuilding(PieceKind.Dwelling) is Piece house
            ? Enumerable.Range(0, state.Layout.HexCount).Where(hex => Rules.Apply(state, new PlaceFreeDwelling(house, hex)).Accepted).ToList()
            : Array.Empty<int>();

    // A power action's free trading post or palace: the buildings it could go on.
    private static IReadOnlyList<int> FreeUpgradeHexes(GameState state) =>
        state.Phase == Phase.Playing && state.ActivePlayer is Faction active
            && state[active].FreeBuildingOwed is PieceKind kind && Buildings.UpgradedFrom(kind) is PieceKind from
            ? Enumerable.Range(0, state.Map.Count).Where(hex => state.Map[hex] is Piece piece && piece.Owner == active && piece.Kind == from).ToList()
            : Array.Empty<int>();

    private readonly HashSet<int> _freeUpgradesLit = new();
    private PowerOfferChip _rewardPointsChip, _rewardCoinsChip;

    private void RenderTerraNova(GameState state)
    {
        RenderNeutralMarks(state);
        IReadOnlyList<int> reach = NeutralHouseChoices(state) is { Count: > 0 } neutral ? neutral : FreeHouseHexes(state);
        if (reach.Count > 0)
            _map.ShowReach(reach);

        IReadOnlyList<int> upgrades = FreeUpgradeHexes(state);
        foreach (int hex in _freeUpgradesLit.Except(upgrades).ToList())
            _map.ShowHexHighlight(hex, false);
        foreach (int hex in upgrades)
            _map.ShowHexHighlight(hex, true, glints: 1);
        _freeUpgradesLit.Clear();
        _freeUpgradesLit.UnionWith(upgrades);

        // The Water Sprites' patched town: 4 VP or 8 coins, a chip each over the town's key.
        if (state.Phase == Phase.Playing && state.ActivePlayer is Faction active && state[active].TownRewardOwed is int town)
        {
            _rewardPointsChip ??= AddChip("TownPointsChip");
            _rewardCoinsChip ??= AddChip("TownCoinsChip");
            Color colour = Art.PieceColour(state[active].Colour);
            foreach (var (chip, side, amount) in new[]
            {
                (_rewardPointsChip, -1, Amounts.Of(ResourceKind.VictoryPoint, Factions.TownVictoryPoints(active))),
                (_rewardCoinsChip, 1, Amounts.Of(ResourceKind.Coin, Config.WaterSpritesTownCoins)),
            })
            {
                chip.GlobalPosition = _map.Hex(town).GlobalPosition + new Vector2(side * TownRewardSpacing / 2, 0);
                chip.ShowContent(amount, colour, TownRewardRadius, Mathf.RoundToInt(TownRewardRadius * 1.2f), Mathf.RoundToInt(TownRewardRadius * 0.9f));
            }
        }
        else
        {
            _rewardPointsChip?.HideOffer();
            _rewardCoinsChip?.HideOffer();
        }
    }

    private static IReadOnlyList<int> NeutralHouseChoices(GameState state) =>
        state.Phase is Phase.ChoosingNeutralHouses or Phase.PlacingNeutralHouses ? Rules.NeutralHouseHexes(state) : ValueList<int>.Empty;

    // ---------- Clicks ----------

    // Before the usual handling (OnPress). True if the click was taken.
    private bool OnPressTerraNova(Vector2 mouse)
    {
        GameState state = _history.Current;
        if (state.Ruleset.Game != GameKind.TerraNova)
            return false;
        bool Take(Move move)
        {
            GetViewport().SetInputAsHandled();
            Submit(move);
            return true;
        }

        if (state.Phase == Phase.PlacingNeutralHouses)
            return _map.HexAt(mouse) is int mark && Take(new PlaceNeutralHouse(mark)); // refused with a reason elsewhere

        // Between rounds: bowl III of any board opened, and the Druids' power for victory points.
        if (state.Phase == Phase.RoundEndConversions)
        {
            if (_inspected is not PlayerPanel open || !open.IsOver(mouse) || open.ShownFaction is not Faction converting)
                return false;
            if (converting == Faction.Druids && open.IsOverBookAction(mouse))
                return Take(new ConvertPowerToVictoryPoints(converting));
            if (OnPressPowerBowls(mouse))
                GetViewport().SetInputAsHandled();
            return true;
        }

        if (state.Phase != Phase.Playing || state.ActivePlayer is not Faction active)
            return false;
        PlayerState player = state[active];
        if (player.TownRewardOwed is not null)
        {
            if (_rewardPointsChip?.IsOver(mouse) == true)
                return Take(new ChooseTownReward(active, Coins: false));
            if (_rewardCoinsChip?.IsOver(mouse) == true)
                return Take(new ChooseTownReward(active, Coins: true));
            return false;
        }
        if (OwesFreeHouse(player) && _map.HexAt(mouse) is int hex && player.NextBuilding(PieceKind.Dwelling) is Piece house)
            return Take(new PlaceFreeDwelling(house, hex));
        // Their own building board, open: 10 coins for a bridge.
        if (PanelFor(active) is { } panel && IsInteractive(panel) && _bonus is null && panel.Board?.IsOverBridgeAction(mouse) == true)
            return Take(new Core.BuildBridge(active));
        return false;
    }

    // ---------- Words ----------

    private string TerraNovaInstruction(GameState state)
    {
        if (state.Ruleset.Game != GameKind.TerraNova)
            return null;
        PlayerState me = state.Phase == Phase.Playing && state.ActivePlayer is Faction active ? state[active] : null;
        switch (state.Phase)
        {
            case Phase.ChoosingEndgameScoring:
                return "Choose the endgame scoring";
            case Phase.ChoosingPowerActions:
                int chosen = state.PowerActionsOnBoard.Count, places = Rules.PowerActionPlaces(state);
                return chosen == places ? "Power actions set: click confirm" : $"Click the power actions in this game ({chosen} of {places})";
            case Phase.ChoosingNeutralHouses:
                return state.NeutralTerrain is Terrain neutral
                    ? $"Neutral houses: click a second marked {neutral} hex"
                    : "Neutral houses: click two marked hexes of one colour";
            case Phase.PlacingNeutralHouses:
                return Rules.CanDiscardNeutralHouse(state)
                    ? "Neutral houses: click the hex drawn (or confirm: none left)"
                    : $"Neutral houses for round {state.Round + 1}: click the hex drawn";
            case Phase.RoundEndConversions:
                return "All passed: open a board to convert power, or click confirm";
        }
        if (me is null)
            return null;
        if (me.TownRewardOwed is not null)
            return $"{NameOf(me.Faction)} must choose for their town: VP or coins";
        if (me.EdgeHouseOwed)
            return $"{NameOf(me.Faction)} may place a free house at the edge: click a lit hex (or confirm)";
        return me.FreeBuildingOwed switch
        {
            PieceKind.Dwelling => $"{NameOf(me.Faction)} may place a free house: click a lit hex (or confirm)",
            PieceKind kind => $"{NameOf(me.Faction)} must place their free {Buildings.Noun(kind, state.Ruleset.Game)}: click a lit {Buildings.Noun(Buildings.UpgradedFrom(kind)!.Value, state.Ruleset.Game)}",
            null => null,
        };
    }

    // Text written with Terra Mystica's buildings, as the game being played calls them.
    private static string InWordsOf(GameState state, string text) =>
        state.Ruleset.Game == GameKind.TerraNova ? Buildings.InTerraNovaWords(text) : text;

    // Which palace an upgrade builds ("Left", "Right"); null for anything else.
    private static string PalaceSide(Move move) =>
        move is UpgradeBuilding { Building: { Kind: PieceKind.Stronghold } palace } && Factions.GameOf(palace.Owner) == GameKind.TerraNova
            ? palace.Number == 0 ? "Left" : "Right" : null;

    private static Label SideLabel(string text, float top)
    {
        Label label = ChoiceName(text, top, 120);
        label.AddThemeFontSizeOverride("font_size", 30);
        return label;
    }
}
