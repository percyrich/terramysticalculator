using System.Collections.Generic;
using System.Linq;
using Core;
using Godot;

namespace TMCalc;

// The building board as Terra Nova has it (FactionBoardArt.TerraNovaLayout): two palaces on top (the left one with its
// income), trading posts, the "10 coins for a bridge" action where the temples are, houses. The value column shows town
// value (green gems), not power: a neighbour's build brings 1 power per building whatever its kind. What each palace
// brings is shown beside it, drawn as the strongholds' bonuses are.
public partial class BuildingBoard
{
    // What the board needs to know of a Terra Nova game (null: Terra Mystica): the community patch changes some palaces.
    public TerraNovaOptions TerraNova
    {
        get => _terraNova;
        set
        {
            if (_terraNova == value)
                return;
            bool rebuilt = (_terraNova is null) != (value is null);
            _terraNova = value;
            _made.BonusShownFor = null;
            if (!rebuilt)
                return;
            ShownFaction = null; // one of the other game's: ShowFaction follows
            Changed();
        }
    }
    private TerraNovaOptions _terraNova;

    // The slot a layout row's place is: the layout keeps Terra Nova's right palace under Sanctuary, but it is the second
    // of the two Strongholds.
    private (PieceKind Kind, int Slot) SlotKey(PieceKind row, int slot) =>
        TerraNova is not null && row == PieceKind.Sanctuary ? (PieceKind.Stronghold, 1) : (row, slot);

    // ---------- 10 coins for a bridge ----------

    [ExportGroup("Bridge action")]
    [Export] public int BridgeActionIconSize { get; set; } = 54;
    [Export] public int BridgeActionFontSize { get; set; } = 32;

    private void AddBridgeAction()
    {
        if (!Rows.TryGetValue(PieceKind.Temple, out SlotRow row))
            return;
        _made.BridgeAction = Add(this, new Node2D { Name = "BridgeAction", Position = row.Panel.GetCenter() });
        var coins = new ResourceBundle
        {
            IconSize = BridgeActionIconSize, FontSize = BridgeActionFontSize, FontColour = TextColour, OutlineColour = TextOutlineColour,
            CountOffset = Vector2.Zero,
        };
        _made.BridgeAction.AddChild(coins);
        coins.ShowAmounts(Amounts.Of(ResourceKind.Coin, Config.TerraNovaBridgeCoins));
        _made.BridgeAction.AddChild(new Sprite2D { Texture = IconArt.Texture(Icon.TriggerArrow, BridgeActionIconSize) });
        _made.BridgeActionPiece = new Sprite2D();
        _made.BridgeAction.AddChild(_made.BridgeActionPiece);
        ShowBridgeAction(_bridgeColour, _bridgesLeft, _bridgePossible);
    }

    private PlayerColour _bridgeColour;
    private int _bridgesLeft;
    private bool _bridgePossible;

    // The bridge in the player's colour; faded once they have none left; lit (as the board's power actions) while they could
    // build one now.
    public void ShowBridgeAction(PlayerColour colour, int left, bool possible)
    {
        (_bridgeColour, _bridgesLeft, _bridgePossible) = (colour, left, possible);
        if (_made.BridgeAction is null || !IsInstanceValid(_made.BridgeAction))
            return;
        _made.BridgeActionPiece.Texture = Art.BridgeIconTexture(colour);
        // the coins, the arrow and the bridge as close as a palace's effects are, in the middle of the well
        Node2D[] parts = _made.BridgeAction.GetChildren().OfType<Node2D>().Where(part => part is ResourceBundle or Sprite2D).ToArray();
        Arrangement.InARow(StrongholdSpacing, parts);
        float middle = ExtentOf(parts).GetCenter().X;
        foreach (Node2D part in parts)
            part.Position -= new Vector2(middle, 0);
        _made.BridgeAction.Modulate = Colors.White with { A = left > 0 ? 1f : DimmedOpacity };
        if (Rows.TryGetValue(PieceKind.Temple, out SlotRow row))
            EdgeHighlight.SetOnArea(_made.BridgeAction, possible, new Rect2(-row.Panel.Size / 2, row.Panel.Size), 8f, 0, HighlightArt.Colour.Yellow, 0.6f);
    }

    public bool IsOverBridgeAction(Vector2 globalPoint) =>
        TerraNova is not null && IsVisibleInTree() && Rows.TryGetValue(PieceKind.Temple, out SlotRow row) && row.Panel.HasPoint(ToLocal(globalPoint));

    // The Sand Cats' left palace makes trading posts cheaper: what they cost next to someone and alone (null: as printed).
    private (int Beside, int Alone)? _tradingPostCoins;

    public void ShowTradingPostCoins((int Beside, int Alone)? coins)
    {
        if (_tradingPostCoins == coins)
            return;
        _tradingPostCoins = coins;
        Paint(ShownFaction ?? PreviewFaction);
    }

    // ---------- The palaces' bonuses ----------

    private bool _rightPalaceBuilt;
    private readonly List<Node2D> _dimmedRight = new();

    private void ShowPalaceBonuses(Faction faction)
    {
        if (_made.StrongholdBonus is null || _made.BonusShownFor == faction
            || !Rows.TryGetValue(PieceKind.Stronghold, out SlotRow left) || !Rows.TryGetValue(PieceKind.Sanctuary, out SlotRow right)
            || left.Spare is not Rect2 leftSpare || right.Spare is not Rect2 rightSpare)
            return;
        _made.BonusShownFor = faction;
        _made.Dimmed.Clear();
        _dimmedRight.Clear();
        foreach (Node2D holder in new[] { _made.StrongholdBonus, _made.RightPalaceBonus })
            foreach (Node old in holder.GetChildren())
            {
                holder.RemoveChild(old); // at once, so it is not measured below
                old.QueueFree();
            }

        _made.Effects = _made.StrongholdBonus;
        if (LeftPalaceEffect(faction))
            _made.Dimmed.AddRange(_made.StrongholdBonus.GetChildren().OfType<Node2D>());
        FitStrongholdBonus(_made.StrongholdBonus, leftSpare, sideBySide: false);
        _made.Effects = _made.RightPalaceBonus;
        if (RightPalaceEffect(faction))
        {
            List<Node2D> spent = _made.RightPalaceBonus.GetChildren().OfType<Node2D>().ToList();
            _dimmedRight.AddRange(faction == Faction.ArcticBeavers // (their "no more towns", after the rule, goes on)
                ? spent[0].GetChildren().OfType<Node2D>().Take(4) : spent);
        }
        FitStrongholdBonus(_made.RightPalaceBonus, rightSpare, sideBySide: false);
        ShowStrongholdBuilt(_strongholdBuilt);
        ShowRightPalaceBuilt(_rightPalaceBuilt);
    }

    public void ShowRightPalaceBuilt(bool built)
    {
        _rightPalaceBuilt = built;
        foreach (Node2D effect in _dimmedRight)
            if (IsInstanceValid(effect))
                effect.Modulate = Colors.White with { A = built ? DimmedOpacity : 1f };
    }

    // The left palace's effect. True if it fades once built: done once, or shown as an action from then on.
    private bool LeftPalaceEffect(Faction faction)
    {
        Color pieces = Art.PieceColour(Factions.ColourOf(faction));
        System.Action<Node2D> arrow = Picture(IconArt.Texture(Icon.TriggerArrow, StrongholdIconSize));
        if (Factions.Of(faction).LeftPalaceAction is BonusAction action && action != BonusAction.PowerTradingPost)
        {
            Effect(ActionOctagon(action, faction));
            return true;
        }
        switch (faction)
        {
            case Faction.SeaDogs: // "1x" a shipping level
                Effect(Text("1x"), Amount(Amounts.Of(ResourceKind.Shipping, 1), plusSigns: true));
                return true;
            case Faction.Leprechauns: // "1x" 6 power
                Effect(Text("1x"), Amount(Amounts.Of(ResourceKind.Power, Config.LeprechaunsPalacePower)));
                return true;
            case Faction.SnowSprites: // "1x" the special token, worth 3 power
                Effect(Text("1x"), Amount(Amounts.Of(ResourceKind.PowerValue, Config.SnowSpritesTokenPower)));
                return true;
            case Faction.Inventors: // 6 power: a trading post, as often as they like
                Effect(Amount(Amounts.Of(ResourceKind.PowerSpend, Config.InventorsTradingPostPower)), arrow,
                    Picture(IconArt.Texture(Icon.TradingPostAnywhere, StrongholdIconSize, pieces)));
                return true;
            case Faction.Druids: // when passing, power per settlement
                Effect(Picture(IconArt.Texture(Icon.OnPass, StrongholdIconSize)), Picture(IconArt.Texture(Icon.Settlement, StrongholdPictureSize * 2, pieces)),
                    arrow, Amount(Amounts.Of(ResourceKind.Power, Config.DruidsPowerPerSettlement)));
                return false;
            case Faction.Golems when !TerraNova.CommunityPatch: // 1 spade makes any terrain theirs
                Effect(Amount(Amounts.Of(ResourceKind.Spade, 1)), Text(":"), Picture(IconArt.Texture(Icon.GolemsOtherTerrains, StrongholdIconSize)),
                    Picture(IconArt.Texture(Icon.TriggerArrow, StrongholdIconSize / 2)),
                    Picture(IconArt.Texture(Icon.TerrainHex, StrongholdIconSize, HexArt.TerrainColour(Terrain.Wasteland))));
                return false;
            case Faction.Golems: // patched: every spade counts twice
                Effect(Amount(Amounts.Of(ResourceKind.Spade, 1)), arrow,
                    Amount(Amounts.Of(ResourceKind.Spade, 2), repeat: TwoSpadesStep));
                return false;
            case Faction.FireSprites: // "1x" a house at the edge of the map
                Effect(Text("1x"), Picture(IconArt.Texture(Icon.WhenDwellingBuilt, StrongholdIconSize, pieces)),
                    Picture(IconArt.Texture(Icon.MapEdge, StrongholdPictureSize * 2)));
                return true;
            case Faction.SandCats: // cheaper trading posts
                Effect(Building(PieceKind.TradingPost, faction), PlainCoins(TerraNova.CommunityPatch ? "4/5" : "5/7"));
                return false;
            default:
                return false;
        }
    }

    private const float PalaceKeyScale = 0.25f;                       // a town key beside a palace, of the key token's size
    private static readonly Vector2 TwoSpadesStep = new(-13, 13); // as on the 2 spades power action

    // The right palace's.
    private bool RightPalaceEffect(Faction faction)
    {
        Color pieces = Art.PieceColour(Factions.ColourOf(faction));
        System.Action<Node2D> arrow = Picture(IconArt.Texture(Icon.TriggerArrow, StrongholdIconSize));
        System.Action<Node2D> passing = Picture(IconArt.Texture(Icon.OnPass, StrongholdIconSize));
        if (Factions.Of(faction).RightPalaceAction is BonusAction action)
        {
            Effect(ActionOctagon(action, faction));
            return true;
        }
        if (Factions.Of(faction).RightPalaceTownsAtSix) // towns at a value of 6
        {
            Effect(Amount(Amounts.Of(ResourceKind.TownValue, Config.TownPower - 1)),
                Picture(IconArt.Texture(Icon.TriggerArrow, StrongholdIconSize / 2)),
                Picture(IconArt.PersonalKey(pieces, Art.LineFor(pieces), PalaceKeyScale)));
            return false;
        }
        switch (faction)
        {
            case Faction.ArcticBeavers: // "1x" a town with the palace, whatever its size | no more towns
                // (smaller than the others' and one effect, to fit)
                Effect(Text("1x"), Picture(IconArt.PersonalKey(pieces, Art.LineFor(pieces), PalaceKeyScale)),
                    Picture(IconArt.Texture(Icon.TriggerArrow, StrongholdIconSize * 2 / 3)), Building(PieceKind.Stronghold, faction, 0.75f),
                    Rule(), Picture(IconArt.Texture(Icon.NoMoreTowns, StrongholdIconSize * 3 / 4, pieces)));
                return true;
            case Faction.SnowSprites: // VP for a piece with none of its kind on the map
                Effect(Text("1st"), Picture(IconArt.Texture(Icon.AnyPieceBuilt, StrongholdIconSize, pieces)), arrow, Points(Config.SnowSpritesVictoryPointsPerNewKind));
                break;
            case Faction.Inventors: // VP per house built
                Effect(Picture(IconArt.Texture(Icon.WhenDwellingBuilt, StrongholdIconSize, pieces)), arrow, Points(Config.InventorsVictoryPointsPerHouse));
                break;
            case Faction.Druids: // VP per house upgraded
                Effect(Picture(IconArt.Texture(Icon.WhenTradingPostBuilt, StrongholdIconSize, pieces)), arrow, Points(Config.DruidsVictoryPointsPerUpgrade));
                break;
            case Faction.FireSprites: // when passing, VP per settlement at the edge
                Effect(passing, Picture(IconArt.Texture(Icon.EdgeSettlement, StrongholdPictureSize * 2, pieces)), arrow,
                    Amount(Amounts.Of(ResourceKind.VictoryPoint, Config.FireSpritesVictoryPointsPerEdgeSettlement), showOnes: true, countOffset: StrongholdPointsCountOffset));
                break;
            case Faction.SandCats: // when passing, VP per building not beside the river
                Effect(passing, Picture(IconArt.Texture(Icon.InlandHexes, StrongholdPictureSize * 2)), arrow,
                    Amount(Amounts.Of(ResourceKind.VictoryPoint, Config.SandCatsVictoryPointsPerDryBuilding), showOnes: true, countOffset: StrongholdPointsCountOffset));
                break;
        }
        return false;
    }

    // A building of the faction's, as big as the effects' icons (size: of theirs).
    private System.Action<Node2D> Building(PieceKind kind, Faction faction, float size = 1f) => effect =>
    {
        Texture2D texture = Art.PieceTexture(kind, Factions.ColourOf(faction));
        effect.AddChild(new Sprite2D { Texture = texture, Scale = Vector2.One * (StrongholdIconSize * size / Mathf.Max(1f, texture.GetSize().Y)) });
    };

    // A coin with words on it, e.g. "5/7".
    private System.Action<Node2D> PlainCoins(string text) => effect =>
    {
        var bundle = new ResourceBundle
        {
            IconSize = StrongholdIconSize, FontSize = StrongholdFontSize, FontColour = TextColour, OutlineColour = TextOutlineColour,
            Centred = true, CountOffset = Vector2.Zero,
        };
        effect.AddChild(bundle);
        bundle.ShowAmounts(Amounts.Of(ResourceKind.Coin, 1), texts: new Dictionary<ResourceKind, string> { [ResourceKind.Coin] = text });
    };
}
