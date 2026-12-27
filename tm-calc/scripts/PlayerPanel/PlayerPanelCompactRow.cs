using System.Collections.Generic;
using System.Linq;
using Core;
using Godot;

namespace TMCalc;

// The rest of PlayerPanel: the compact layout's row in the low dark section beside the parchment strip (the backing's
// Left section, FactionBoardArt.BackingLayout(true)): bridges, priests, shipping (or the tunnel or carpet), spades, keys.
// Each is measured by a box round what it draws:
//   bridges: the full bank (Config.BridgesPerPlayer), centred on BridgeSupply (the bridges left are centred in it);
//   priests: the full supply (Config.PriestsPerPlayer, PriestPiece), centred on PriestSupply (the priests left are
//     centred in it: Main.PriestSupplySpot);
//   shipping: Shipping/Level, or the tunnel or carpet on ReachIcon with its number on ReachNumber (one box for both);
//   spades: Spades' icon and rate (or the Prospectors' golden spade); nothing for a faction without spades;
//   keys: HaveKeys.
// Every box is centred on the section's height. Across: the bridges start CompactRowEdgeGap from the section's left,
// the priests start where the bridges end, the keys end CompactRowEdgeGap from its right, and the three gaps between
// priests, shipping, spades and keys are equal. The boxes are placed by moving the CompactLayout's markers of those
// parts (BridgeSupply, PriestSupply, Shipping or ReachIcon and ReachNumber, Spades, HaveKeys), so their contents can
// change (a faction, a number's digits) without the row going uneven. Main calls ArrangeCompactRow on every render,
// after the panel's contents are shown.
public partial class PlayerPanel
{
    [ExportGroup("Compact row")]
    [Export] public float CompactRowEdgeGap { get; set; } = 3f; // panel pixels: the section's sides to the bridges and the keys

    // Main: a priest piece's size in the Pieces layer's pixels, and the step from one priest in the supply to the next
    // in PriestSupply's pixels (Main.PriestSupplyOffset), for the supply's box.
    public (Vector2 Size, float Step) PriestPiece { get; set; }

    private PlayerColour _bridgeColour;

    public void ArrangeCompactRow()
    {
        if (Game == GameKind.TerraNova)
            return; // its low section has places of its own (PlayerPanelTerraNova.cs)
        if (Engine.IsEditorHint() || _layout?.GetNodeOrNull<Sprite2D>("CompactBackground") is not Sprite2D background
            || background.Texture is null)
            return;
        Rect2? well = CompactWell(background);
        if (well is not Rect2 section)
            return;
        float middle = section.GetCenter().Y;

        // Each item: its markers and its box in the compact layout's pixels as the markers stand now.
        Rect2? bridges = MarkerBox("BridgeSupply", BridgeBankBox());
        Rect2? priests = MarkerBox("PriestSupply", PriestSupplyBox());
        (string[] Markers, Rect2? Box) shipping = ShippingItem();
        Rect2? spades = MarkerBox("Spades", SpadesBox());
        Rect2? keys = MarkerBox("HaveKeys", KeysBox());
        if (bridges is not Rect2 b || priests is not Rect2 p || shipping.Box is not Rect2 s || keys is not Rect2 k)
            return;
        Rect2 sp = spades ?? new Rect2(s.End.X, middle, 0, 0);

        float bridgesLeft = section.Position.X + CompactRowEdgeGap, priestsLeft = bridgesLeft + b.Size.X;
        float keysLeft = section.End.X - CompactRowEdgeGap - k.Size.X, priestsRight = priestsLeft + p.Size.X;
        float gap = (keysLeft - priestsRight - s.Size.X - sp.Size.X) / 3;
        float shippingLeft = priestsRight + gap, spadesLeft = shippingLeft + s.Size.X + gap;

        bool moved = false;
        moved |= MoveMarkers(new[] { "BridgeSupply" }, b, bridgesLeft, middle);
        moved |= MoveMarkers(new[] { "PriestSupply" }, p, priestsLeft, middle);
        moved |= MoveMarkers(shipping.Markers, s, shippingLeft, middle);
        if (spades is not null)
            moved |= MoveMarkers(new[] { "Spades" }, sp, spadesLeft, middle);
        moved |= MoveMarkers(new[] { "HaveKeys" }, k, keysLeft, middle);
        if (moved)
            _layout.Reapply(0.15f);
    }

    // The backing's Left section (the row's well), in the compact layout's pixels.
    private Rect2? CompactWell(Sprite2D background)
    {
        FactionBoardArt.BackingParts parts = FactionBoardArt.BackingLayout(compact: true);
        Rect2 drawn = background.GetRect(); // in the sprite's pixels, the whole backing
        if (parts.Size.X <= 0 || parts.Size.Y <= 0)
            return null;
        Vector2 per = drawn.Size / parts.Size;
        Vector2 from = background.Transform * (drawn.Position + parts.Left.Position * per);
        Vector2 to = background.Transform * (drawn.Position + parts.Left.End * per);
        return new Rect2(from, to - from).Abs();
    }

    // A part's box (in its own pixels) placed at its marker in the compact layout (null: no marker or nothing to measure).
    private Rect2? MarkerBox(string marker, Rect2? box)
    {
        if (box is not Rect2 local || _layout.GetNodeOrNull<Marker2D>(marker) is not Marker2D m)
            return null;
        return new Rect2(m.Position + local.Position * m.Scale, local.Size * m.Scale);
    }

    // Moves the markers together so that the box (as they stand now) has its left at `left` and its middle at `middle`.
    // True if any moved.
    private bool MoveMarkers(string[] markers, Rect2 box, float left, float middle)
    {
        var delta = new Vector2(left - box.Position.X, middle - box.GetCenter().Y);
        if (delta.LengthSquared() < 0.0001f)
            return false;
        foreach (string name in markers)
            if (_layout.GetNodeOrNull<Marker2D>(name) is Marker2D m)
                m.Position += delta;
        return true;
    }

    // ---------- What each part draws, in its own pixels ----------

    // The full bridge bank, centred on BridgeSupply's origin (as ShowBridgeSupply lays the bridges out).
    private Rect2 BridgeBankBox()
    {
        Rect2 icon;
        if (_supplyBridges.Count > 0 && IsInstanceValid(_supplyBridges[0]))
            icon = Arrangement.VisibleRect(_supplyBridges[0]);
        else
        {
            var probe = new Sprite2D { Texture = Art.BridgeIconTexture(_bridgeColour) };
            icon = Arrangement.VisibleRect(probe);
            probe.Free();
        }
        int count = Config.BridgesPerPlayer;
        float span = (count - 1) * BridgeSpacing;
        return new Rect2(icon.Position.X - span / 2, icon.Position.Y, icon.Size.X + span, icon.Size.Y);
    }

    // The full priest supply, centred on PriestSupply's origin: the priests are pieces in the Pieces layer, drawn at
    // their full size in the full layout, so measured back into PriestSupply's own pixels there.
    private Rect2? PriestSupplyBox()
    {
        var (size, step) = PriestPiece;
        if (size == Vector2.Zero || PriestSupply is null)
            return null;
        Vector2 perUnit = _layout.LayoutTransform(PriestSupply, compact: false).Scale * Scale; // PriestSupply's pixel in Pieces pixels
        if (perUnit.X <= 0 || perUnit.Y <= 0)
            return null;
        Vector2 piece = size / perUnit;
        float span = (Config.PriestsPerPlayer - 1) * step;
        return new Rect2(-(span + piece.X) / 2, -piece.Y / 2, span + piece.X, piece.Y);
    }

    // Shipping/Level in the Shipping part, or the tunnel or carpet (ReachIcon) and its number (ReachNumber) as one box.
    private (string[] Markers, Rect2? Box) ShippingItem()
    {
        if (_reach is { Visible: true } && IsInstanceValid(_reach) && !_reach.IsEmpty)
        {
            Rect2? icon = MarkerBox("ReachIcon", Drawn(_reach));
            Rect2? number = null;
            if (_sideCost is { Visible: true } && IsInstanceValid(_sideCost) && !_sideCost.IsEmpty)
                number = MarkerBox("ReachNumber", Drawn(_sideCost));
            else if (_sideText is { Visible: true } && IsInstanceValid(_sideText))
                number = MarkerBox("ReachNumber", new Rect2(_sideText.Position, _sideText.Size));
            Rect2? both = icon is Rect2 i ? number is Rect2 n ? i.Merge(n) : i : number;
            return (new[] { "ReachIcon", "ReachNumber" }, both);
        }
        var level = GetNodeOrNull<ResourceBundle>("Shipping/Level");
        return (new[] { "Shipping" }, MarkerBox("Shipping", level is { Visible: true } && !level.IsEmpty ? Drawn(level) : null));
    }

    // The spade and its rate (or the Prospectors' golden spade); null for a faction without spades (the part hidden).
    private Rect2? SpadesBox()
    {
        if (GetNodeOrNull<Node2D>("Spades") is not Node2D spades || !spades.Visible)
            return null;
        Rect2? all = null;
        var drawn = new List<Node2D> { _spadeIcon, spades.GetNodeOrNull<Node2D>("Rate") };
        if (_goldenSpade is not null && IsInstanceValid(_goldenSpade))
            drawn.Add(_goldenSpade);
        foreach (Node2D part in drawn.Where(part => part is not null && part.Visible))
            if (Drawn(part) is Rect2 box)
                all = all is Rect2 so ? so.Merge(box) : box;
        return all;
    }

    // HaveKeys: the key and its count.
    private Rect2? KeysBox() =>
        GetNodeOrNull<ResourceBundle>("HaveKeys") is ResourceBundle keys && !keys.IsEmpty
            ? new Rect2(keys.Left, keys.Top, keys.Right - keys.Left, keys.Bottom - keys.Top)
            : null;

    // What a node inside a part draws, in the part's pixels (null: nothing measurable).
    private static Rect2? Drawn(Node2D node)
    {
        Rect2 extent = Arrangement.Extent(node);
        return extent.Size == Vector2.Zero ? null : new Rect2(extent.Position + node.Position, extent.Size);
    }
}
