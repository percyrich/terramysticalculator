using System.Collections.Generic;
using System.Linq;
using Godot;

namespace TMCalc;

// A tooltip in the top panel's style (the special landscapes' on a player's board: MainLandscapeTooltips.cs): the top
// panel's frame and stone, a title, then rows of a field's name (bold, in a column) and its text (wrapped beside it).
// Shown at once beside the pointer (below and to the right, or flipped to stay on screen). Built in panel pixels and
// scaled like the top panel (ShowAt's scale). It never takes the mouse. The content is only rebuilt when it changes.
[GlobalClass]
public partial class TopPanelTooltip : Control
{
    [ExportGroup("Layout")]
    [Export] public float Width { get; set; } = 640f;            // panel pixels
    [Export] public float Padding { get; set; } = 22f;           // inside the frame
    [Export] public int TitleFontSize { get; set; } = 28;
    [Export] public int FontSize { get; set; } = 22;
    [Export] public int LineSpacing { get; set; } = 3;           // extra pixels between wrapped lines
    [Export] public float FieldGap { get; set; } = 14f;          // between a field's name and its text
    [Export] public float RowGap { get; set; } = 10f;            // between rows, and under the title
    [Export] public Vector2 PointerOffset { get; set; } = new(18, 22); // screen pixels from the pointer
    [Export] public float ScreenMargin { get; set; } = 8f;       // screen pixels kept clear at the screen's edges
    [ExportGroup("Colours")]
    [Export] public Color TitleColour { get; set; } = new("f7fafc");
    [Export] public Color FieldColour { get; set; } = new("a7bacb");
    [Export] public Color TextColour { get; set; } = new("e4ebf1");

    private const float Frame = TopPanelArt.Frame;
    private readonly TextureRect _backing = new()
    {
        Name = "Backing", MouseFilter = MouseFilterEnum.Ignore, StretchMode = TextureRect.StretchModeEnum.Scale,
        ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize,
    };
    private readonly Label _title = new() { Name = "Title", MouseFilter = MouseFilterEnum.Ignore };
    private readonly List<Label> _rowLabels = new(); // each row's field name, then its text
    private string _shown;                           // what is built now (title, rows, frame), not to rebuild it every frame
    private Vector2 _size;                           // in panel pixels

    public override void _Ready()
    {
        MouseFilter = MouseFilterEnum.Ignore;
        AddChild(_backing);
        AddChild(_title);
        Visible = false;
    }

    // Shows the tooltip beside `pointer` (viewport pixels): `title`, then each row's field and text. frame and scale:
    // the top panel's.
    public void ShowAt(Vector2 pointer, string title, IReadOnlyList<(string Field, string Text)> rows, Color frame, float scale)
    {
        string content = string.Join("\n", rows.Select(row => $"{row.Field}\t{row.Text}").Prepend(title).Append(frame.ToHtml()));
        if (content != _shown)
        {
            Build(title, rows, frame);
            _shown = content;
        }
        Scale = Vector2.One * scale;
        Place(pointer, scale);
        Visible = true;
    }

    // The title and rows laid out down the tooltip, and the backing made to fit them.
    private void Build(string title, IReadOnlyList<(string Field, string Text)> rows, Color frame)
    {
        Font font = ThemeDB.FallbackFont;
        var bold = new FontVariation { BaseFont = font, VariationEmbolden = 0.5f };
        float x0 = Frame + Padding, inner = Width - 2 * x0, y = Frame + Padding * 0.8f;

        _title.Text = title ?? "";
        _title.LabelSettings = new LabelSettings
        {
            Font = bold, FontSize = TitleFontSize, FontColor = TitleColour,
            ShadowColor = new Color(0, 0, 0, 0.6f), ShadowSize = 2, ShadowOffset = new Vector2(0, 1),
        };
        _title.Position = new Vector2(x0, y);
        _title.Size = new Vector2(inner, TitleFontSize * 1.4f);
        y += TitleFontSize * 1.4f + RowGap;

        foreach (Label old in _rowLabels)
            old.QueueFree();
        _rowLabels.Clear();
        // The field names' column: as wide as the widest of them.
        float fieldWidth = rows.Count == 0 ? 0 : rows.Max(row => bold.GetStringSize(row.Field, HorizontalAlignment.Left, -1, FontSize).X) + 2;
        float textX = x0 + fieldWidth + FieldGap, textWidth = inner - fieldWidth - FieldGap;
        var fieldSettings = new LabelSettings { Font = bold, FontSize = FontSize, FontColor = FieldColour };
        var textSettings = new LabelSettings { Font = font, FontSize = FontSize, FontColor = TextColour, LineSpacing = LineSpacing };
        foreach ((string field, string text) in rows)
        {
            Vector2 measured = font.GetMultilineStringSize(text, HorizontalAlignment.Left, textWidth, FontSize);
            int lines = Mathf.Max(1, Mathf.RoundToInt(measured.Y / font.GetHeight(FontSize)));
            float height = measured.Y + lines * LineSpacing + 4; // the line spacing, and a little slack
            _rowLabels.Add(Add(new Label
            {
                Name = "Field", Text = field, LabelSettings = fieldSettings, MouseFilter = MouseFilterEnum.Ignore,
                Position = new Vector2(x0, y), Size = new Vector2(fieldWidth, font.GetHeight(FontSize)),
            }));
            _rowLabels.Add(Add(new Label
            {
                Name = "Text", Text = text, LabelSettings = textSettings, MouseFilter = MouseFilterEnum.Ignore,
                AutowrapMode = TextServer.AutowrapMode.WordSmart, Position = new Vector2(textX, y), Size = new Vector2(textWidth, height),
            }));
            y += height + RowGap;
        }

        _size = new Vector2(Width, y - RowGap + Padding + Frame);
        Size = _size;
        _backing.Texture = TopPanelArt.DrawerBacking(_size, frame);
        _backing.Size = _size;
    }

    private Label Add(Label label)
    {
        AddChild(label);
        return label;
    }

    // Below and to the right of the pointer; to its left, or above it, where it would leave the screen.
    private void Place(Vector2 pointer, float scale)
    {
        Vector2 screen = GetViewportRect().Size, shown = _size * scale;
        float x = pointer.X + PointerOffset.X, y = pointer.Y + PointerOffset.Y;
        if (x + shown.X > screen.X - ScreenMargin)
            x = pointer.X - PointerOffset.X - shown.X;
        if (y + shown.Y > screen.Y - ScreenMargin)
            y = pointer.Y - PointerOffset.Y - shown.Y;
        Position = new Vector2(Mathf.Max(ScreenMargin, x), Mathf.Max(ScreenMargin, y)).Round();
    }
}
