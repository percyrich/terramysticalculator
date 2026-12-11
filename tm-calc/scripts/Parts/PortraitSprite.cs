using Core;
using Godot;

namespace TMCalc;

// A Sprite2D for a faction portrait (PortraitArt), so scenes show one in the editor without a picture file. The faction
// set in the Inspector is only a preview: at run time the game sets Texture itself (Art.PortraitTexture), and nothing
// is drawn here. The texture is never saved into the scene file.
[Tool]
[GlobalClass]
public partial class PortraitSprite : Sprite2D
{
    [Export] public Faction Faction { get => _faction; set { _faction = value; Redraw(); } }

    private Faction _faction = Faction.Giants;

    public override void _Ready() => Redraw();

    private void Redraw()
    {
        if (Engine.IsEditorHint() && IsInsideTree())
            Texture = PortraitArt.Texture(_faction);
    }

    // The texture comes from the game (or from Faction in the editor), so it isn't stored with the scene.
    public override void _ValidateProperty(Godot.Collections.Dictionary property)
    {
        if (property["name"].AsStringName() == Sprite2D.PropertyName.Texture)
            property["usage"] = (long)PropertyUsageFlags.None; // neither shown nor saved
    }
}
