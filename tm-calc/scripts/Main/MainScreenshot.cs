using System;
using System.IO;
using System.Linq;
using Core;
using Godot;

namespace TMCalc;

// Optional CLI screenshot hook for automated visual inspection and porting reference.
// Inactive during normal play; activates only when `-- --screenshot=<path.png>` is passed to Godot.
// Supported user args (after `--`):
//   --screenshot=<path.png>   Save the viewport PNG and quit.
//   --load=<path.tmcalc>      Load a .tmcalc save before capturing.
//   --bookmark=<name>         Jump to a bookmark by name (case-insensitive substring match).
//   --undo=<N>                Step back N moves after loading.
//   --overlay=<map|log>       Open the bookmark map ("map") or game log ("log").
//   --wait-frames=<N>         Rendered frames to wait before capture (default: 6).
public partial class Main
{
    private void ReadyScreenshot()
    {
        string[] args = OS.GetCmdlineUserArgs();
        string outPath = GetArgValue(args, "--screenshot=");
        if (string.IsNullOrWhiteSpace(outPath))
            return;

        string loadPath = GetArgValue(args, "--load=");
        string bookmarkName = GetArgValue(args, "--bookmark=");
        string overlay = GetArgValue(args, "--overlay=");
        int undoCount = int.TryParse(GetArgValue(args, "--undo="), out int u) ? Math.Max(0, u) : 0;
        int waitFrames = int.TryParse(GetArgValue(args, "--wait-frames="), out int w) ? Math.Max(1, w) : 6;

        CaptureScreenshotAndQuit(outPath, loadPath, bookmarkName, undoCount, overlay, waitFrames);
    }

    private static string GetArgValue(string[] args, string prefix)
    {
        foreach (string arg in args)
        {
            if (arg.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
                return arg[prefix.Length..];
        }
        return null;
    }

    private async void CaptureScreenshotAndQuit(
        string outPath,
        string loadPath,
        string bookmarkName,
        int undoCount,
        string overlay,
        int waitFrames)
    {
        try
        {
            // Let the initial scene finish one frame before loading/jumping.
            await ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw);

            if (!string.IsNullOrWhiteSpace(loadPath))
            {
                string fullLoad = Path.GetFullPath(loadPath);
                Load(fullLoad);
            }

            if (!string.IsNullOrWhiteSpace(bookmarkName))
            {
                var bookmarks = _history.Map().Vertices
                    .Select(v => v.Bookmark)
                    .Where(b => b is not null)
                    .ToList();
                Bookmark match = bookmarks.FirstOrDefault(b =>
                    string.Equals(b.Name, bookmarkName, StringComparison.OrdinalIgnoreCase))
                    ?? bookmarks.FirstOrDefault(b =>
                        b.Name.Contains(bookmarkName, StringComparison.OrdinalIgnoreCase));
                if (match is not null)
                    JumpToBookmark(match);
                else
                    GD.PrintErr($"SCREENSHOT_WARN: Bookmark '{bookmarkName}' not found. Available: {string.Join(", ", bookmarks.Select(b => b.Name))}");
            }

            if (undoCount > 0)
            {
                for (int i = 0; i < undoCount && _history.CanUndo; i++)
                    _history.Undo();
                Render(animate: false);
            }

            if (!string.IsNullOrWhiteSpace(overlay))
            {
                switch (overlay.Trim().ToLowerInvariant())
                {
                    case "map":
                        if (!_historyOverlay.IsOpen)
                            ToggleHistoryMap();
                        break;
                    case "log":
                        SetLogOpen(true);
                        break;
                }
            }

            for (int i = 0; i < waitFrames; i++)
                await ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw);

            string fullOut = Path.GetFullPath(outPath);
            string dir = Path.GetDirectoryName(fullOut);
            if (!string.IsNullOrEmpty(dir))
                Directory.CreateDirectory(dir);

            Image image = GetViewport().GetTexture().GetImage();
            Error err = image.SavePng(fullOut);
            if (err == Error.Ok)
            {
                GD.Print($"SCREENSHOT_SAVED: {fullOut}");
                GetTree().Quit(0);
            }
            else
            {
                GD.PrintErr($"SCREENSHOT_ERROR: SavePng failed with {err}");
                GetTree().Quit(1);
            }
        }
        catch (Exception ex)
        {
            GD.PrintErr($"SCREENSHOT_ERROR: {ex}");
            GetTree().Quit(1);
        }
    }
}
