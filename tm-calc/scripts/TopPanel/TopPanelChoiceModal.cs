using System;
using System.Collections.Generic;
using Godot;

namespace TMCalc;

// A choice in the top panel's style (a fan faction's landscape: MainLandscapeChoice.cs): centred over a dimmed screen,
// the top panel's frame and stone, a title, a line of text, then the options, each a tick box with the
// option's name (exactly one ticked, as radio buttons) and its description wrapped under it, and one stone key along the
// bottom (Proceed), dimmed until an option is ticked. The X key, Esc (Main) or a click on the dimmed screen closes it
// without choosing (Closed). Sized in panel pixels and scaled like the top panel (Open's scale), smaller if the screen is
// too small for it.
[GlobalClass]
public partial class TopPanelChoiceModal : Control
{
    [ExportGroup("Layout")]
    [Export] public float Width { get; set; } = 1100f;          // panel pixels
    [Export] public float Padding { get; set; } = 28f;          // inside the frame
    [Export] public int TitleFontSize { get; set; } = 30;
    [Export] public int FontSize { get; set; } = 22;
    [Export] public int OptionFontSize { get; set; } = 26;      // an option's name, beside its box
    [Export] public float OptionBoxSize { get; set; } = 32f;
    [Export] public float OptionRowHeight { get; set; } = 46f;
    [Export] public float DescriptionIndent { get; set; } = 44f; // an option's description, in from its box
    [Export] public int LineSpacing { get; set; } = 3;
    [Export] public float KeyHeight { get; set; } = 50f;
    [Export] public float KeyWidth { get; set; } = 260f;
    [Export] public float CloseSize { get; set; } = 46f;
    [Export] public float Gap { get; set; } = 16f;              // between the parts, and under each option
    [Export] public float ScreenMargin { get; set; } = 0.92f;   // at most this share of the screen's width and height
    [ExportGroup("Colours")]
    [Export] public Color DimColour { get; set; } = new(0, 0, 0, 0.55f);
    [Export] public Color TitleColour { get; set; } = new("f7fafc");
    [Export] public Color TextColour { get; set; } = new("e4ebf1");
    [Export] public Color DescriptionColour { get; set; } = new("cfdbe6");

    public bool IsOpen => Visible;
    public event Action Closed; // closed without a choice

    private const float Frame = TopPanelArt.Frame;
    private readonly Control _drawer = new() { Name = "Drawer", MouseFilter = MouseFilterEnum.Stop };
    private readonly TextureRect _backing = new()
    {
        Name = "Backing", MouseFilter = MouseFilterEnum.Ignore, StretchMode = TextureRect.StretchModeEnum.Scale,
        ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize,
    };
    private readonly Label _title = new() { Name = "Title", MouseFilter = MouseFilterEnum.Ignore };
    private readonly Label _body = new() { Name = "Body", MouseFilter = MouseFilterEnum.Ignore, AutowrapMode = TextServer.AutowrapMode.WordSmart };
    private readonly TopPanelTextKey _key = new() { Name = "Key" };
    private readonly TopPanelTextKey _close = new() { Name = "Close", Text = "X", TooltipText = "Close (Esc)" };
    private readonly List<TopPanelCheck> _boxes = new();
    private readonly List<Node> _optionNodes = new(); // the boxes and descriptions, rebuilt by Open
    private Action<int> _chosen;

    public override void _Ready()
    {
        SetAnchorsAndOffsetsPreset(LayoutPreset.FullRect);
        MouseFilter = MouseFilterEnum.Stop; // the dimmed screen takes the clicks
        var dim = new ColorRect { Name = "Dim", Color = DimColour, MouseFilter = MouseFilterEnum.Ignore };
        AddChild(dim);
        dim.SetAnchorsAndOffsetsPreset(LayoutPreset.FullRect);
        AddChild(_drawer);
        _drawer.AddChild(_backing);
        _drawer.AddChild(_title);
        _drawer.AddChild(_body);
        _drawer.AddChild(_key);
        _drawer.AddChild(_close);
        _key.Pressed += Proceed;
        _close.Pressed += () => Callable.From((Action)Close).CallDeferred();
        Visible = false;
    }

    // Shows the choice: title, a line of text, each option's name and description, `selected` ticked (-1: none), and the
    // key (keyText) calling chosen with the ticked option's index. frame and scale: the top panel's.
    public void Open(string title, string body, IReadOnlyList<(string Name, string Description)> options, int selected,
        string keyText, Color frame, float scale, Action<int> chosen)
    {
        _title.Text = title ?? "";
        _title.LabelSettings = new LabelSettings
        {
            Font = new FontVariation { BaseFont = ThemeDB.FallbackFont, VariationEmbolden = 0.5f },
            FontSize = TitleFontSize, FontColor = TitleColour,
            ShadowColor = new Color(0, 0, 0, 0.6f), ShadowSize = 2, ShadowOffset = new Vector2(0, 1),
        };
        _body.Text = body ?? "";
        _body.LabelSettings = new LabelSettings { Font = ThemeDB.FallbackFont, FontSize = FontSize, FontColor = TextColour, LineSpacing = LineSpacing };
        _key.Text = keyText ?? "";
        _key.FontSize = 21;
        _chosen = chosen;

        foreach (Node old in _optionNodes)
            old.QueueFree();
        _optionNodes.Clear();
        _boxes.Clear();
        var descriptionSettings = new LabelSettings
        {
            Font = ThemeDB.FallbackFont, FontSize = FontSize, FontColor = DescriptionColour, LineSpacing = LineSpacing,
        };
        for (var i = 0; i < options.Count; i++)
        {
            var box = new TopPanelCheck
            {
                Name = $"Option{i}", Text = options[i].Name, ButtonPressed = i == selected,
                FontSize = OptionFontSize, BoxSize = OptionBoxSize,
            };
            int index = i;
            box.Toggled += on => Tick(index, on);
            var description = new Label
            {
                Name = $"Description{i}", Text = options[i].Description, LabelSettings = descriptionSettings,
                AutowrapMode = TextServer.AutowrapMode.WordSmart, MouseFilter = MouseFilterEnum.Ignore,
            };
            _drawer.AddChild(box);
            _drawer.AddChild(description);
            _optionNodes.Add(box);
            _optionNodes.Add(description);
            _boxes.Add(box);
        }
        _key.Disabled = selected < 0;
        Visible = true;
        Place(frame, scale);
    }

    public void Close()
    {
        if (!Visible)
            return;
        Visible = false;
        _chosen = null;
        Closed?.Invoke();
    }

    // A click on the dimmed screen, outside the box (the box stops clicks inside it), closes it.
    public override void _GuiInput(InputEvent @event)
    {
        if (@event is InputEventMouseButton { Pressed: true, ButtonIndex: MouseButton.Left or MouseButton.Right or MouseButton.Middle })
        {
            AcceptEvent();
            Callable.From((Action)Close).CallDeferred();
        }
    }

    // An option ticked unticks the rest; the ticked one clicked again stays ticked.
    private void Tick(int index, bool on)
    {
        if (!on)
        {
            _boxes[index].SetPressedNoSignal(true);
            _boxes[index].QueueRedraw();
            return;
        }
        for (var i = 0; i < _boxes.Count; i++)
            if (i != index && _boxes[i].ButtonPressed)
            {
                _boxes[i].SetPressedNoSignal(false);
                _boxes[i].QueueRedraw();
            }
        _key.Disabled = false;
    }

    // The key: the ticked option is chosen, and the box closes (without Closed: a choice was made).
    private void Proceed()
    {
        int ticked = _boxes.FindIndex(box => box.ButtonPressed);
        if (ticked < 0)
            return;
        Action<int> chosen = _chosen;
        _chosen = null;
        Visible = false;
        chosen?.Invoke(ticked);
    }

    private float TextHeight(string text, float width)
    {
        if (string.IsNullOrEmpty(text))
            return 0;
        Font font = ThemeDB.FallbackFont;
        Vector2 measured = font.GetMultilineStringSize(text, HorizontalAlignment.Left, width, FontSize);
        int lines = Mathf.Max(1, Mathf.RoundToInt(measured.Y / font.GetHeight(FontSize)));
        return measured.Y + lines * LineSpacing + 6; // the line spacing, and a little slack
    }

    private void Place(Color frame, float scale)
    {
        float x0 = Frame + Padding, inner = Width - 2 * x0, y = Frame + Padding * 0.8f;
        _title.Position = new Vector2(x0, y);
        _title.Size = new Vector2(inner - CloseSize - Gap, TitleFontSize * 1.4f);
        _close.Size = new Vector2(CloseSize, CloseSize);
        _close.Position = new Vector2(Width - Frame - Padding * 0.6f - CloseSize, Frame + Padding * 0.6f);
        y += Mathf.Max(TitleFontSize * 1.4f, CloseSize * 0.6f) + Gap;

        float bodyHeight = TextHeight(_body.Text, inner);
        _body.Position = new Vector2(x0, y);
        _body.Size = new Vector2(inner, bodyHeight);
        y += bodyHeight + (bodyHeight > 0 ? Gap : 0);

        for (var i = 0; i < _boxes.Count; i++)
        {
            TopPanelCheck box = _boxes[i];
            Vector2 min = box.GetCombinedMinimumSize();
            box.Size = new Vector2(Mathf.Min(min.X, inner), Mathf.Max(min.Y, OptionRowHeight));
            box.Position = new Vector2(x0, y);
            y += box.Size.Y;
            var description = (Label)_optionNodes[2 * i + 1];
            float width = inner - DescriptionIndent, height = TextHeight(description.Text, width);
            description.Position = new Vector2(x0 + DescriptionIndent, y);
            description.Size = new Vector2(width, height);
            y += height + Gap;
        }

        _key.Size = new Vector2(KeyWidth, KeyHeight);
        _key.Position = new Vector2((Width - KeyWidth) / 2, y);
        y += KeyHeight + Gap;

        float total = y - Gap + Padding + Frame;
        var size = new Vector2(Width, total);
        _drawer.CustomMinimumSize = size;
        _drawer.Size = size;
        _backing.Texture = TopPanelArt.DrawerBacking(size, frame);
        _backing.Size = size;

        Vector2 screen = GetViewportRect().Size;
        scale = Mathf.Min(scale, Mathf.Min(screen.X * ScreenMargin / size.X, screen.Y * ScreenMargin / size.Y));
        _drawer.Scale = Vector2.One * scale;
        _drawer.Position = ((screen - size * scale) / 2).Round();
    }
}
