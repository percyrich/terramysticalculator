using System.Collections.Generic;
using System.Linq;
using Godot;

namespace TMCalc;

// A switch in the top panel's style (the rules slider, TopPanelSlider): a notch for each label (two unless Labels
// gives more), each label over its notch of a groove (TopPanelArt.SliderGroove, drawn here), and the big round stone
// knob (TopPanelArt.Knob) at the chosen one. With two, a click anywhere on it changes sides; with more, a click goes to
// the nearest notch; or the knob can be dragged and let go nearer another. ValueChosen fires with the new notch (0 the
// left). Setting Value glides the knob there (the first value at once). Tooltips: one per notch, shown over its part.
// Sized like any Control; panel pixels.
//   var sw = new TopPanelSwitch { Labels = new[] { "13-top", "12-top" }, Size = new Vector2(260, 60) };
//   sw.ValueChosen += side => …;
[GlobalClass]
public partial class TopPanelSwitch : Control
{
    [Signal] public delegate void ValueChosenEventHandler(int value);

    public float GlideRate { get; set; } = 17f;
    public Color LabelColour { get; set; } = new("f7fafc");
    public Color LabelShadow { get; set; } = new(0, 0, 0, 0.6f);
    public float LabelEmbolden { get; set; } = 0.4f;
    public string[] Tooltips { get; set; } = { "", "" };

    public string[] Labels
    {
        get => _labels.Select(label => label.Text).ToArray();
        set
        {
            int count = Mathf.Max(2, value?.Length ?? 0);
            while (_labels.Count < count)
                AddLabel();
            while (_labels.Count > count)
            {
                _labels[^1].QueueFree();
                _labels.RemoveAt(_labels.Count - 1);
            }
            for (var i = 0; i < Count; i++)
                _labels[i].Text = value is not null && i < value.Length ? value[i] : "";
            _value = Mathf.Clamp(_value, 0, Count - 1);
            Restyle();
        }
    }

    public int LabelSize { get => _labelSize; set { _labelSize = value; Restyle(); } }

    public int Value
    {
        get => _value;
        set
        {
            _value = Mathf.Clamp(value, 0, Count - 1);
            if (!_shown)
                _at = _value;
            _shown = true;
            SetProcess(true);
        }
    }

    public Color Frame { get => _frame; set { _frame = value; QueueRedraw(); } }

    private int Count => _labels.Count;
    private int _value, _labelSize = (int)TopPanelArt.RulesLabelSize;
    private float _at, _pressedAt;
    private bool _drag, _moved, _shown;
    private Color _frame = IconArt.PowerPurple;
    private readonly List<Label> _labels = new();

    public TopPanelSwitch()
    {
        MouseFilter = MouseFilterEnum.Stop;
        FocusMode = FocusModeEnum.None;
        MouseDefaultCursorShape = CursorShape.PointingHand;
        AddLabel();
        AddLabel();
        Restyle();
        Resized += Relayout;
    }

    private void AddLabel()
    {
        var label = new Label
        {
            HorizontalAlignment = HorizontalAlignment.Center,
            VerticalAlignment = VerticalAlignment.Center,
            MouseFilter = MouseFilterEnum.Ignore,
        };
        AddChild(label);
        _labels.Add(label);
    }

    public override void _Notification(int what)
    {
        if (what == NotificationEnterTree)
            Relayout();
    }

    public override string _GetTooltip(Vector2 atPosition)
    {
        int notch = Mathf.RoundToInt(NotchAt(atPosition.X));
        return Tooltips is not null && notch < Tooltips.Length ? Tooltips[notch] : "";
    }

    private float NotchAt(float x)
    {
        float first = TopPanelArt.NotchX(Size, 0, Count), step = TopPanelArt.NotchX(Size, 1, Count) - first;
        return step <= 0 ? 0 : Mathf.Clamp((x - first) / step, 0, Count - 1);
    }

    public override void _GuiInput(InputEvent e)
    {
        switch (e)
        {
            case InputEventMouseButton { ButtonIndex: MouseButton.Left } button:
                if (button.Pressed)
                {
                    _drag = true;
                    _moved = false;
                    _pressedAt = button.Position.X;
                }
                else if (_drag)
                {
                    _drag = false;
                    // A click changes sides (more notches: the nearest one); a drag goes to the nearest notch.
                    int chosen = _moved ? Mathf.RoundToInt(_at) : Count == 2 ? 1 - _value : Mathf.RoundToInt(NotchAt(button.Position.X));
                    bool changed = chosen != _value;
                    _value = chosen;
                    if (changed)
                        EmitSignal(SignalName.ValueChosen, chosen);
                }
                SetProcess(true);
                QueueRedraw();
                AcceptEvent();
                break;
            case InputEventMouseMotion motion when _drag:
                if (Mathf.Abs(motion.Position.X - _pressedAt) > 4)
                    _moved = true;
                if (_moved)
                    _at = NotchAt(motion.Position.X);
                QueueRedraw();
                AcceptEvent();
                break;
        }
    }

    public override void _Process(double delta)
    {
        if (!_drag || !_moved)
        {
            _at = Mathf.Lerp(_at, _value, 1 - Mathf.Exp(-GlideRate * (float)delta));
            if (!_drag && Mathf.Abs(_at - _value) < 0.002f)
            {
                _at = _value;
                SetProcess(false);
            }
        }
        QueueRedraw();
    }

    public override void _Draw()
    {
        if (TopPanelArt.SliderGroove(Size, Count) is Texture2D groove)
            DrawTexture(groove, Vector2.Zero);
        Texture2D knob = TopPanelArt.Knob(_drag, _frame);
        if (knob is null)
            return;
        var centre = new Vector2(TopPanelArt.NotchX(Size, _at, Count), TopPanelArt.KnobY(Size));
        DrawTexture(knob, centre - Vector2.One * (TopPanelArt.KnobRadius + TopPanelArt.KnobMargin));
    }

    private void Relayout()
    {
        float step = TopPanelArt.NotchX(Size, 1, Count) - TopPanelArt.NotchX(Size, 0, Count), y = TopPanelArt.LabelY(Size), h = _labelSize * 1.5f;
        for (var i = 0; i < Count; i++)
        {
            _labels[i].Position = new Vector2(TopPanelArt.NotchX(Size, i, Count) - step / 2, y - h / 2);
            _labels[i].Size = new Vector2(step, h);
        }
        QueueRedraw();
    }

    private void Restyle()
    {
        var settings = new LabelSettings
        {
            Font = new FontVariation { BaseFont = ThemeDB.FallbackFont, VariationEmbolden = LabelEmbolden },
            FontSize = _labelSize,
            FontColor = LabelColour,
            ShadowColor = LabelShadow,
            ShadowSize = 2,
            ShadowOffset = new Vector2(0, 1),
        };
        foreach (Label label in _labels)
            if (label is not null)
                label.LabelSettings = settings;
        Relayout();
    }
}
