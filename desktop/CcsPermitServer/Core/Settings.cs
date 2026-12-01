using System.Text.Json;

namespace CcsPermitServer.Core;

public sealed class Settings
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        WriteIndented = true,
    };

    public string RepoPath { get; set; } = @"D:\DevinProjects\ccs-signage-workflow-clean";
    public string NodePath { get; set; } = "node";
    public string ApiBaseUrl { get; set; } = "http://127.0.0.1:4175";
    public bool StartHostAtSignIn { get; set; } = true;
    public bool KeepAwakeWhileRunning { get; set; } = true;
    public bool AlertCrashLoops { get; set; } = true;
    public bool AlertMemoryGuard { get; set; } = true;
    public bool AlertLongStop { get; set; } = true;
    public bool AlertModelMismatch { get; set; } = true;
    public string Theme { get; set; } = "Dark";
    public static string DirectoryPath => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "CCS Permit Server");

    public static string FilePath => Path.Combine(DirectoryPath, "settings.json");

    public static Settings Load()
    {
        try
        {
            if (File.Exists(FilePath))
            {
                return JsonSerializer.Deserialize<Settings>(File.ReadAllText(FilePath), JsonOptions) ?? new Settings();
            }
        }
        catch (IOException) { }
        catch (JsonException) { }

        return new Settings();
    }

    public void Save()
    {
        Directory.CreateDirectory(DirectoryPath);
        File.WriteAllText(FilePath, JsonSerializer.Serialize(this, JsonOptions));
    }
}
