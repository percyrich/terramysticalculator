using System.Collections.Generic;
using System.Linq;
using Core;
using Godot;

namespace TMCalc;

// The rest of PlayerPanel: Terra Nova's panel. The scene is laid out for Terra Mystica; SetGame moves what is elsewhere in
// Terra Nova and hides what it doesn't have:
//   no workers, priests, favours or spade upgrades, so the backing has no section at the right and ends after the building
//     board and the pass tile (FactionBoardArt.BackingLayout), the pass tile and the player button moving left with it;
//   the section left of the building board (the low one, compact) holds shipping, the bridges and the personal keys:
//     PersonalKeys, whose four places are two rows of two (compact: a row).
// A file of the same class (partial).
public partial class PlayerPanel
{
    [ExportGroup("Terra Nova")]
    [Export] public Vector2 NovaBridges { get; set; } = new(104, 352);
    [Export] public Vector2 NovaCompactBridges { get; set; } = new(80, 220);
    [Export] public Vector2 NovaCompactShipping { get; set; } = new(180, 228);
    [Export] public float NovaBuildingRowX { get; set; } = 622f;       // compact: the first building's place
    // The personal keys: their width (of the key token's 150), the gap between them, and where the four are centred.
    [Export] public float PersonalKeyWidth { get; set; } = 74f;
    [Export] public float PersonalKeyCompactWidth { get; set; } = 66f;
    [Export] public float PersonalKeyGap { get; set; } = 3f;
    [Export] public Vector2 PersonalKeysCentre { get; set; } = new(104, 484);
    [Export] public Vector2 PersonalKeysCompactCentre { get; set; } = new(402, 220);
    // The snow factions' starting terrain, over the portrait's bottom edge in both layouts, and its size.
    [Export] public Vector2 NovaTerrainBadge { get; set; } = new(160, 168);
    [Export] public float NovaTerrainBadgeScale { get; set; } = 0.55f;
    // The coins and their income this far right of Terra Mystica's place; the power income this far from the coin income,
    // so that it ends 20 left of the bowls.
    [Export] public float NovaCoinShift { get; set; } = 20f;
    [Export] public float NovaPowerIncomeStep { get; set; } = 214f;
    // Compact: from one building in the banks to the next of its kind, and from the last of a kind to the next kind.
    [Export(PropertyHint.Range, "0,1,0.05")] public float NovaPalaceGhostOpacity { get; set; } = 0.35f; // the one palace built
    [Export] public float NovaPalaceSpacing { get; set; } = 72f;
    [Export] public float NovaBuildingSpacing { get; set; } = 30f;
    [Export] public float NovaGroupSpacing { get; set; } = 76f;
    [ExportGroup("")]

    // The game whose panel this is.
    public GameKind Game { get; private set; } = GameKind.TerraMystica;

    // Where the personal keys not yet placed sit: PersonalKeySpot(place) from this node.
    public Node2D PersonalKeys { get; private set; }

    // The scene's own places, to go back to: parts in the full layout, markers in the compact one.
    private readonly Dictionary<CanvasItem, Vector2> _mysticaPlaces = new();

    public void SetGame(GameKind game)
    {
        if (Game == game || _layout is null)
            return;
        Game = game;
        bool nova = game == GameKind.TerraNova;
        if (PersonalKeys is null)
        {
            PersonalKeys = new Node2D { Name = "PersonalKeys" };
            AddChild(PersonalKeys);
            _layout.AddChild(new Marker2D { Name = "PersonalKeys", Position = PersonalKeysCompactCentre });
            _layout.SetFullPlace(PersonalKeys, PersonalKeysCentre);
        }
        PersonalKeys.Visible = nova;

        void Full(string name, Vector2 place)
        {
            if (GetNodeOrNull<CanvasItem>(name) is not CanvasItem part)
                return;
            if (!_mysticaPlaces.ContainsKey(part))
                _mysticaPlaces[part] = _layout.FullPlace(part);
            _layout.SetFullPlace(part, nova ? place : _mysticaPlaces[part]);
        }
        void Compact(string name, Vector2 place)
        {
            if (_layout.GetNodeOrNull<Node2D>(name) is not Node2D marker)
                return;
            _mysticaPlaces.TryAdd(marker, marker.Position);
            marker.Position = nova ? place : _mysticaPlaces[marker];
        }
        float shift = FactionBoardArt.TerraNovaPassTileX - (_mysticaPlaces.TryGetValue(PassTileAnchor, out Vector2 usual)
            ? usual.X : _layout.FullPlace(PassTileAnchor).X); // how far left the pass tile goes, and everything over it
        Full("PassTile", _layout.FullPlace(PassTileAnchor) + new Vector2(nova ? shift : 0, 0));
        Full("PlayerButton", _layout.FullPlace(PlayerButton) + new Vector2(nova ? shift : 0, 0));
        Full("BridgeSupply", NovaBridges);
        if (_layout.GetNodeOrNull<Node2D>("PassTile") is Node2D compactTile)
            Compact("PassTile", new Vector2(FactionBoardArt.TerraNovaPassTileX, compactTile.Position.Y));
        Compact("BridgeSupply", NovaCompactBridges);
        Compact("Shipping", NovaCompactShipping);
        if (CompactBuildingRow is Node2D row)
            Compact("BuildingRow", new Vector2(NovaBuildingRowX, row.Position.Y));
        SpadesOwedCentre += new Vector2(nova ? shift : -shift, 0);

        // The counts and incomes without workers and priests; no keys to count.
        foreach (ResourceBundle bundle in _holdings.Concat(_incomes))
        {
            if (!bundle.HasMeta(MysticaKinds))
                bundle.SetMeta(MysticaKinds, bundle.Kinds);
            string kinds = bundle.GetMeta(MysticaKinds).AsString();
            if (nova)
                kinds = string.Join(", ", kinds.Split(',').Select(kind => kind.Trim()).Where(kind => kind is not ("workers" or "priests")));
            bundle.Kinds = kinds;
            if (!kinds.Contains("coins"))
                continue;
            if (!bundle.HasMeta(MysticaPlace))
            {
                bundle.SetMeta(MysticaPlace, bundle.Position);
                bundle.SetMeta(MysticaSpacing, bundle.Spacing);
            }
            bundle.Position = bundle.GetMeta(MysticaPlace).AsVector2() + new Vector2(nova ? NovaCoinShift : 0, 0);
            bundle.Spacing = nova ? NovaPowerIncomeStep : bundle.GetMeta(MysticaSpacing).AsSingle();
        }
        if (GetNodeOrNull<CanvasItem>("HaveKeys") is CanvasItem keys)
            keys.Visible = !nova;
        // The snow factions' starting terrain with its ring: at the bottom of the portrait.
        Full("TerrainMarker", NovaTerrainBadge);
        Compact("TerrainMarker", NovaTerrainBadge);
        PowerBank.MenuKinds = nova ? NovaConversions : PowerBowlsView.Conversions;
        ArrangePersonalKeys();
        _layout.Reapply(0f); // the parts to their markers' new places, if compact
    }

    private static readonly ResourceKind[] NovaConversions = { ResourceKind.Coin };
    private static readonly ResourceKind[] SpecialConversions = { ResourceKind.Coin, ResourceKind.PowerValue };

    // The Snow Sprites with their special token: it has a conversion of its own (3 coins).
    public void ShowSpecialToken(bool has) => PowerBank.MenuKinds = has ? SpecialConversions : NovaConversions;
    private const string MysticaKinds = "mystica_kinds", MysticaPlace = "mystica_place", MysticaSpacing = "mystica_spacing";

    // Where personal key `place` (0-3) goes from PersonalKeys, for the layout shown or being changed to; and its size, of
    // the key token's.
    public Vector2 PersonalKeySpot(int place)
    {
        float step = (IsCompact ? PersonalKeyCompactWidth : PersonalKeyWidth) + PersonalKeyGap;
        if (IsCompact)
            return new Vector2((place - 1.5f) * step, 0);
        float down = PersonalKeyWidth * 2 / Mathf.Sqrt(3) + PersonalKeyGap;
        return new Vector2((place % 2 - 0.5f) * step, (place / 2 - 0.5f) * down);
    }

    public float PersonalKeyScale => (IsCompact ? PersonalKeyCompactWidth : PersonalKeyWidth) / KeyTokenWidth;
    private const float KeyTokenWidth = 124.5f; // as key_token.tscn draws it: 0.83 (its TileScale) of 150

    // The compact marker, if its settings changed.
    private void ArrangePersonalKeys()
    {
        if (PersonalKeys is not null && _layout?.GetNodeOrNull<Marker2D>("PersonalKeys") is Marker2D marker)
            marker.Position = PersonalKeysCompactCentre;
    }

    // Compact: the palace built, faint in its place in the building row (null: none, or both built). at: from the row's node.
    private Sprite2D _palaceGhost;

    public void ShowPalaceGhost(Texture2D palace, Vector2 at = default, Vector2? scale = null)
    {
        if (palace is null)
        {
            if (_palaceGhost is not null)
                _palaceGhost.Visible = false;
            return;
        }
        if (_palaceGhost is null)
        {
            _palaceGhost = new Sprite2D { Name = "PalaceGhost" };
            CompactBuildingRow.AddChild(_palaceGhost);
        }
        _palaceGhost.Visible = true;
        _palaceGhost.Texture = palace;
        _palaceGhost.Position = at;
        _palaceGhost.Scale = scale ?? Vector2.One;
        _palaceGhost.Modulate = new Color(1, 1, 1, NovaPalaceGhostOpacity);
    }

    // Compact: how far a building in the row is from the one before it (first: the first of its kind).
    public float CompactRowStep(PieceKind kind, bool first) =>
        Game == GameKind.TerraMystica ? first ? CompactGroupSpacing : CompactBuildingSpacing
        : first ? NovaGroupSpacing : kind == PieceKind.Stronghold ? NovaPalaceSpacing : NovaBuildingSpacing;
}
