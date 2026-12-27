using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using Core;
using GameConvert;
using Godot;

namespace TMCalc;

// Games from Board Game Arena and Snellman (terra.snellman.net), through three keys of the bookmark map:
//   BGA Bookmarklet, Snellman Bookmarklet: a message box (TopPanelModal) saying how to make that site's TMC Export bookmark,
//     with the bookmarklet's text to select and a "Copy to Clipboard" key. Closing it leaves the bookmark map open
//     underneath.
//   Load JSON: a file dialog for the .json either bookmarklet downloads (starting in Downloads, then wherever the last
//     one was). GameConvert sees which site it is from and turns it into a history (on a worker thread, so the screen
//     keeps drawing), which is saved beside the .json as bga-<table>.tmcalc or snellman-<game>.tmcalc (overwriting one
//     of that name; it becomes Save's file) and replaces the history on screen, as Load does, at the game's last move:
//     the end of the game (final scoring) or, for a game in progress, its latest move.
//     A file that isn't a TMC Export file: "Converter failed: incorrect JSON". A conversion that stopped part-way: the
//     game up to there is loaded (and saved), and a message box says where and why, with a key copying the converter's
//     report. A game converted to its end whose final scores differ from the site's, or played with another version of a
//     faction: a message box saying so. Otherwise a note on the top line.
// The message boxes are on their own CanvasLayer (ModalLayer) above the top panel and the map. While one is open,
// _Input leaves everything to it: Esc closes it; keys go to its text box (Ctrl+A, Ctrl+C).
public partial class Main
{
    private TopPanelModal _modal;
    private string _jsonFolder;     // where the last .json was chosen
    private bool _converting;
    private int _copiedSequence;

    // After ReadySaveLoad (the bookmark map, the file dialog).
    private void ReadyConvert()
    {
        var layer = new CanvasLayer { Name = "ModalLayer", Layer = ModalLayer };
        AddChild(layer);
        layer.AddChild(_modal = new TopPanelModal { Name = "Modal" });
        _historyOverlay.BgaBookmarkletRequested += ShowBgaBookmarklet;
        _historyOverlay.SnellmanBookmarkletRequested += ShowSnellmanBookmarklet;
        _historyOverlay.LoadJsonRequested += OpenJsonLoad;
    }

    // While a message box is open: Esc closes it, and nothing else here sees the event (its keys and text box do).
    private bool OnModalInput(InputEvent @event)
    {
        if (_modal is null || !_modal.IsOpen)
            return false;
        if (@event.IsActionPressed("ui_cancel"))
        {
            GetViewport().SetInputAsHandled();
            _modal.Close();
        }
        return true;
    }

    private void ShowModal(string title, string body, string code = null, string keyText = null, Action keyPressed = null) =>
        _modal.Open(title, body, _topPanel.FrameColour, _topPanel.PanelScale, code, keyText, keyPressed);

    // ---------- The bookmarklets ----------

    private void ShowBgaBookmarklet() => ShowBookmarklet("BGA Bookmarklet", Bookmarklets.Bga, "TMC Export",
        "You must either be viewing a game in progress, or a game replay, for it to work.");

    private void ShowSnellmanBookmarklet() => ShowBookmarklet("Snellman Bookmarklet", Bookmarklets.Snellman, "TMC Export Snellman",
        "You must be viewing a game on terra.snellman.net for it to work: any page of it will do.");

    private void ShowBookmarklet(string title, string text, string bookmark, string where) =>
        ShowModal(title,
            $"Use this bookmarklet to download a file that you can load in here (Load JSON). {where}\n\n" +
            $"To make a bookmarklet, create a new bookmark on any page in your browser, rename it to \"{bookmark}\", and " +
            "paste the contents of the bookmarklet into the URL field.",
            text, "Copy to Clipboard", () => CopyFromModal(text, "Copy to Clipboard"));

    // Copies the text; the key says "Copied" for a moment.
    private void CopyFromModal(string text, string keyText)
    {
        DisplayServer.ClipboardSet(text);
        _modal.SetKeyText("Copied");
        int sequence = ++_copiedSequence;
        GetTree().CreateTimer(1.5).Timeout += () =>
        {
            if (sequence == _copiedSequence)
                _modal.SetKeyText(keyText);
        };
    }

    // ---------- Load JSON ----------

    private void OpenJsonLoad()
    {
        if (_converting)
            return;
        ShowFileDialog(FileDialog.FileModeEnum.OpenFile, path => LoadJson(path),
            new[] { "*.json ; Board Game Arena and Snellman exports (TMC Export)" },
            _jsonFolder ?? OS.GetSystemDir(OS.SystemDir.Downloads));
    }

    private async void LoadJson(string path)
    {
        string full = ProjectSettings.GlobalizePath(path), name = Path.GetFileName(full);
        _jsonFolder = Path.GetDirectoryName(full);
        string json;
        try
        {
            json = File.ReadAllText(full);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            ShowModal("Converter failed", $"Couldn't read {name}: {e.Message}");
            return;
        }

        _converting = true;
        ShowNote($"Converting {name}…");
        (ConversionResult Result, string Error) outcome;
        try
        {
            outcome = await Task.Run(() => GameConversion.Convert(json));
        }
        catch (Exception e)
        {
            outcome = (null, e.Message);
        }
        finally
        {
            _converting = false;
        }
        if (outcome.Result is not ConversionResult result)
        {
            ShowNote("");
            ShowModal("Converter failed",
                "Converter failed: incorrect JSON.\n\n" +
                $"{name} isn't a Terra Mystica or Terra Nova game exported with a TMC Export bookmarklet (see BGA Bookmarklet and " +
                "Snellman Bookmarklet on the bookmark map).");
            return;
        }

        ReplaceHistory(result.History, null);
        string savePath = Path.Combine(_jsonFolder ?? OS.GetUserDataDir(), $"{SafeFileName(result.FileStem)}.{SaveGame.Extension}");
        string saved;
        if (!_history.CanUndo)
            saved = "Nothing could be converted, so nothing was saved.";
        else if (WriteTo(savePath, quiet: true))
        {
            _savePath = savePath;
            saved = $"Saved as {Path.GetFileName(savePath)}, beside {name}.";
        }
        else
            saved = $"It couldn't be saved beside {name}: use Save as to keep it.";
        ReportConversion(result, saved);
    }

    private void ReportConversion(ConversionResult result, string saved)
    {
        string game = result.GameName, site = result.Site;
        // What the site numbers its log by: BGA's moves, Snellman's log rows.
        string part = site == "BGA" ? "BGA's move" : $"{site}'s log row";
        var diffs = result.ScoreDifferences ?? Array.Empty<ScoreDifference>();
        var versions = result.VersionDifferences ?? Array.Empty<string>();
        Action copyReport = () => CopyFromModal(result.Report, "Copy report");

        if (result.Stop is ConversionStop stop)
        {
            ShowNote($"{game}: converted part of the way");
            var body = new StringBuilder();
            if (stop.LogMove is null)
                body.Append("The game couldn't be set up from this file.\n\n");
            else
                body.Append($"The game was converted up to {part} {stop.LogMove}, where the calculator couldn't follow it. " +
                    "You're at the last position it reached; the moves after it weren't converted.\n\n");
            if (stop.LogMove is not null && stop.LogLine is not null)
                body.Append($"{part} {stop.LogMove}: {stop.LogLine}\n");
            body.Append(stop.RefusedMove is not null
                ? $"The calculator's rules refuse: {stop.RefusedMove}. {stop.Reason}\n\n"
                : $"Why: {stop.Reason}\n\n");
            body.Append(saved);
            body.Append("\nTo report it, copy the converter's report and send it with the .json file.");
            ShowModal("Conversion stopped", body.ToString(), keyText: "Copy report", keyPressed: copyReport);
            return;
        }

        string where = result.InProgress
            ? $"game in progress, {(_history.Current.ActivePlayer is Faction active ? Factions.Name(active) : "nobody")} to act"
            : "the whole game, to its final scoring";
        if (diffs.Count == 0 && versions.Count == 0)
        {
            ShowNote($"Loaded {game}: {where} · {saved}");
            return;
        }
        ShowNote($"Loaded {game}: {where}");
        var text = new StringBuilder($"{game} was converted ({where}), but it doesn't match {site} exactly.\n");
        if (diffs.Count > 0)
        {
            text.Append($"\nFinal scores that differ from {site}'s:\n");
            foreach (ScoreDifference d in diffs)
                text.Append($"•  {Factions.Name(d.Faction)} ({d.Player}): {d.Core} VP here, {d.Site} on {site}\n");
        }
        if (versions.Count > 0)
        {
            text.Append($"\n{site}'s game used another version of some factions than the calculator does:\n");
            foreach (string v in versions)
                text.Append($"•  {v}\n");
        }
        text.Append($"\n{saved}");
        ShowModal("Converted, with differences", text.ToString(), keyText: "Copy report", keyPressed: copyReport);
    }

    private static string SafeFileName(string name)
    {
        string safe = new(name.Select(c => Path.GetInvalidFileNameChars().Contains(c) ? '_' : c).ToArray());
        return safe.Length > 0 ? safe : "game";
    }
}
