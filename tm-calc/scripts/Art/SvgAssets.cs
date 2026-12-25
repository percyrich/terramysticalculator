using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;

namespace TMCalc;

// Reads shared SVG files from ../assets/ embedded at build time via TMCalc.csproj.
// Both the Godot app and the web app load from the same committed SVG files.
internal static class SvgAssets
{
    private static readonly Assembly Asm = typeof(SvgAssets).Assembly;
    private static readonly HashSet<string> Names = new(Asm.GetManifestResourceNames(), StringComparer.Ordinal);

    public static bool Exists(string logicalName) => Names.Contains(logicalName);

    public static string ReadText(string logicalName)
    {
        using Stream stream = Asm.GetManifestResourceStream(logicalName)
            ?? throw new FileNotFoundException($"Missing embedded SVG asset '{logicalName}'.");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }

    // Strips the outer `<svg ...>` and `</svg>` wrapper so standalone SVG files can be embedded inside another Svg.
    public static string ReadInner(string logicalName)
    {
        string text = ReadText(logicalName);
        int openEnd = text.IndexOf('>');
        int closeStart = text.LastIndexOf("</svg>", StringComparison.OrdinalIgnoreCase);
        if (openEnd < 0 || closeStart <= openEnd)
            throw new InvalidDataException($"Invalid SVG wrapper in embedded asset '{logicalName}'.");
        return text[(openEnd + 1)..closeStart];
    }
}
