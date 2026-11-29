using System;
using System.Collections.Generic;
using Core;
using Godot;

namespace TMCalc;

// The rest of PlayerPanel: the spades waiting to be spent (PlayerState.SpadesOwed), a spade icon each in a row under the
// player button (the "Spades owed" exports), on any player's panel in the full layout; they fade out with the compact
// one. Spades still flying to it (Main's lights, ResourceKind.Spade in flight) are not shown yet: each appears as its
// light lands. The row is laid out for every spade owed (those flying included), so the icons keep their places as they
// arrive. A file of the same class (partial).
public partial class PlayerPanel
{
    private Node2D _spadesOwed;
    private readonly List<Sprite2D> _spadeIcons = new();
    private int _spadesOwedTotal; // the row is laid out for this many
    private Tween _spadesOwedFade;

    private Node2D SpadesOwedRow()
    {
        if (_spadesOwed is not null && IsInstanceValid(_spadesOwed))
            return _spadesOwed;
        _spadesOwed = new Node2D { Name = "SpadesOwed", Position = SpadesOwedCentre, ZIndex = SpadesOwedZIndex };
        _spadesOwed.Modulate = _spadesOwed.Modulate with { A = IsCompact ? 0f : 1f };
        AddChild(_spadesOwed);
        return _spadesOwed;
    }

    private void ShowSpadesOwed()
    {
        if (Engine.IsEditorHint() || _shownPlayer is not PlayerState player)
            return;
        Node2D row = SpadesOwedRow();
        int total = Math.Max(0, player.SpadesOwed);
        int shown = Math.Clamp(total - _inFlight.GetValueOrDefault(ResourceKind.Spade), 0, total);
        _spadesOwedTotal = total;
        while (_spadeIcons.Count > shown)
        {
            _spadeIcons[^1].QueueFree();
            _spadeIcons.RemoveAt(_spadeIcons.Count - 1);
        }
        Texture2D texture = IconArt.Texture(Icon.Spade, SpadesOwedIconSize);
        while (_spadeIcons.Count < shown)
        {
            var icon = new Sprite2D { Texture = texture };
            row.AddChild(icon);
            _spadeIcons.Add(icon);
        }
        for (var i = 0; i < _spadeIcons.Count; i++)
        {
            _spadeIcons[i].Texture = texture;
            _spadeIcons[i].Position = SpadeSlot(i, total);
        }
    }

    // The index-th of `total` spades, in the row's pixels: centred, SpadesOwedSpacing apart, closer if too wide.
    private Vector2 SpadeSlot(int index, int total)
    {
        float step = total > 1 ? Mathf.Min(SpadesOwedSpacing, (SpadesOwedWidth - SpadesOwedIconSize) / (total - 1)) : 0f;
        return new Vector2((index - (total - 1) / 2f) * step, 0);
    }

    // Where the index-th spade owed sits (global): what a spade's light flies to. Compact (the row hidden): the player
    // button, which the row hangs under.
    public Vector2 SpadeSlotCentre(int index)
    {
        if (IsCompact && PlayerButton is not null)
            return PlayerButton.GetGlobalTransform() * (PlayerButton.Size / 2);
        int total = Math.Max(1, _spadesOwedTotal);
        return SpadesOwedRow().ToGlobal(SpadeSlot(Math.Clamp(index, 0, total - 1), total));
    }

    private void FadeSpadesOwed(bool compact, float seconds)
    {
        if (Engine.IsEditorHint())
            return;
        Node2D row = SpadesOwedRow();
        if (_spadesOwedFade is not null && _spadesOwedFade.IsValid())
            _spadesOwedFade.Kill();
        _spadesOwedFade = null;
        float alpha = compact ? 0f : 1f;
        if (seconds <= 0 || !IsInsideTree())
        {
            row.Modulate = row.Modulate with { A = alpha };
            return;
        }
        _spadesOwedFade = CreateTween();
        _spadesOwedFade.TweenProperty(row, "modulate:a", alpha, seconds);
    }
}
