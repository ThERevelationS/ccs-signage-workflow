using System.Collections;
using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Data;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Imaging;
using Shapes = System.Windows.Shapes;
using System.Windows.Markup;
using System.Windows.Threading;
using System.Windows.Interop;
using System.Runtime.InteropServices;
using Microsoft.Win32;
using System.Text.Json;
using CcsPermitServer.Core;

namespace CcsPermitServer.App;

public partial class MainWindow : Window
{
    private Settings _settings = Settings.Load();
    private ApiClient _api = null!;
    private readonly DispatcherTimer _pollTimer;
    private readonly DispatcherTimer _toastTimer;
    private readonly DispatcherTimer _offlineTimer;
    private readonly List<ModelFamilyOption> _modelOptions = [];
    private readonly ObservableCollection<WorkerRow> _workerRows = [];
    private readonly List<CardBorder> _overviewCards = [];
    private readonly Dictionary<string, FrameworkElement> _settingControls = new(StringComparer.Ordinal);
    private readonly Dictionary<string, string> _settingDefaults = new(StringComparer.Ordinal);
    private readonly Dictionary<string, string> _settingBaseline = new(StringComparer.Ordinal);
    private readonly Dictionary<string, Border> _settingRows = new(StringComparer.Ordinal);
    private readonly Dictionary<string, TextBlock> _settingMarkers = new(StringComparer.Ordinal);
    private readonly Dictionary<string, Border> _settingSections = new(StringComparer.Ordinal);
    private ListBox _settingsSectionList = null!;
    private ScrollViewer _settingsScroller = null!;
    private StackPanel _settingsSectionsPanel = null!;
    private TextBox _settingsSearch = null!;
    private ControllerStatus? _status;
    private ModelCatalog? _models;
    private CoverageResponse? _coverage;
    private EventsResponse? _events;
    private HealthResponse? _health;
    private DateTime _lastProcessesRefresh;
    private WorkerStatus? _selectedWorker;
    private ModelFamily? _selectedFamily;
    private ModelInfo? _selectedModel;
    private bool _online;
    private bool _refreshing;
    private bool _screenshotDone;
    private bool _hasSeenController;
    private DateTime? _controllerUnresponsiveSince;
    private DateTime _lastCoverageRefresh;
    private DateTime _lastEventsRefresh;

    private static bool TryParseTheme(string? value, out ThemeMode mode)
    {
        switch (value?.Trim().ToLowerInvariant())
        {
            case "light": mode = ThemeMode.Light; return true;
            case "dark": mode = ThemeMode.Dark; return true;
            case "system": mode = ThemeMode.System; return true;
            case "none": mode = ThemeMode.None; return true;
            default: mode = ThemeMode.None; return false;
        }
    }

    public MainWindow()
    {
        InitializeComponent();
        SourceInitialized += (_, _) => ApplyMicaBackdrop();
        if (TryParseTheme(_settings.Theme, out var themeMode)) Application.Current.ThemeMode = themeMode;
        if (App.ScreenshotSize is Size screenshotSize)
        {
            Width = screenshotSize.Width / App.ScreenshotScale;
            Height = screenshotSize.Height / App.ScreenshotScale;
        }
        _api = new ApiClient(App.ApiBaseUrlOverride ?? _settings.ApiBaseUrl);
        BuildOverview();
        BuildWorkers();
        BuildModels();
        BuildCoverage();
        BuildActivity();
        BuildReview();
        BuildSettings();
        _pollTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(3) };
        _pollTimer.Tick += async (_, _) => await RefreshAsync();
        _toastTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(4) };
        _toastTimer.Tick += (_, _) => { ToastBanner.Visibility = Visibility.Collapsed; _toastTimer.Stop(); };
        _offlineTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1) };
        _offlineTimer.Tick += (_, _) => UpdateOfflineCountdown();
        StateChanged += (_, _) => UpdatePolling();
        IsVisibleChanged += (_, _) => UpdatePolling();
        SizeChanged += (_, _) => UpdateResponsiveLayout();
        Loaded += async (_, _) =>
        {
            UpdatePolling();
            await RefreshAsync();
            if (App.ScreenshotMode) await CaptureScreenshotsAsync();
        };
        Closed += (_, _) => { _pollTimer.Stop(); _toastTimer.Stop(); _offlineTimer.Stop(); _api.Dispose(); };
    }

    private void BuildOverview()
    {
        _overviewCards.Clear();
        var activity = Card();
        ActivityCard = activity;
        activity.Children.Add(Heading("What's happening now"));
        ActivitySummaryText = Muted("");
        ActivitySummaryText.Margin = new Thickness(0, 0, 0, 8);
        activity.Children.Add(ActivitySummaryText);
        ActivityBubbles = new WrapPanel();
        activity.Children.Add(ActivityBubbles);
        activity.Children.Add(new TextBlock { Text = "Latest actions", Foreground = DimBrush(), FontWeight = FontWeights.SemiBold, FontSize = 12, Margin = new Thickness(0, 10, 0, 4) });
        ActivityFeedPanel = new StackPanel();
        activity.Children.Add(ActivityFeedPanel);
        OverviewPanel.Children.Add(activity);

        var controls = Card();
        var actions = new WrapPanel();
        AddAction(actions, "Start", async () => await RunActionAsync(_api.StartAsync));
        AddAction(actions, "Pause", async () => await RunActionAsync(_api.PauseAsync));
        AddAction(actions, "Resume", async () => await RunActionAsync(_api.ResumeAsync));
        AddAction(actions, "Stop workers", async () => await RunActionAsync(_api.StopAsync));
        AddAction(actions, "Restart server", RequestServerRestart);
        var verification = new CheckBox { Content = "Verification mode", Margin = new Thickness(12, 9, 4, 4), VerticalAlignment = VerticalAlignment.Center };
        verification.Checked += VerificationChecked;
        verification.Unchecked += VerificationUnchecked;
        actions.Children.Add(verification);
        controls.Children.Add(actions);
        OverviewPanel.Children.Add(controls);
        _overviewCards.Add(controls);
        VerificationToggle = verification;

        var memory = Card();
        memory.Children.Add(Heading("Memory"));
        memory.Children.Add(new TextBlock { Text = "Available memory", Foreground = DimBrush(), Margin = new Thickness(0, 3, 0, 0) });
        AvailableBar = new ProgressBar { Height = 18, Maximum = 32, Margin = new Thickness(0, 5, 0, 8) };
        memory.Children.Add(AvailableBar);
        AvailableText = Muted("");
        memory.Children.Add(AvailableText);
        memory.Children.Add(new TextBlock { Text = "Commit headroom", Foreground = DimBrush(), Margin = new Thickness(0, 10, 0, 0) });
        CommitBar = new ProgressBar { Height = 18, Maximum = 32, Margin = new Thickness(0, 5, 0, 8) };
        memory.Children.Add(CommitBar);
        CommitText = Muted("");
        memory.Children.Add(CommitText);
        memory.Children.Add(Heading("Available memory · last 30 minutes"));
        Sparkline = new Canvas { Height = 85, Margin = new Thickness(0, 2, 0, 4) };
        SparklineLine = new Shapes.Polyline { Stroke = AccentBrush(), StrokeThickness = 2 };
        Sparkline.Children.Add(SparklineLine);
        memory.Children.Add(Sparkline);
        OverviewPanel.Children.Add(memory);
        _overviewCards.Add(memory);

        var progress = Card();
        progress.Children.Add(Heading("Verification progress"));
        progress.Children.Add(Muted("A promotion means an office advanced to VERIFIED after official-source evidence and quote checks passed — proven correct, not just found."));
        ProgressText = new TextBlock { FontSize = 15, Margin = new Thickness(0, 4, 0, 2) };
        progress.Children.Add(ProgressText);
        OverviewPanel.Children.Add(progress);
        _overviewCards.Add(progress);
        UpdateResponsiveLayout();
    }

    private Task RequestServerRestart()
    {
        if (MessageBox.Show("Restart the permit server? All workers stop and start again (about a minute).",
                "Restart server", MessageBoxButton.YesNo, MessageBoxImage.Question) != MessageBoxResult.Yes)
            return Task.CompletedTask;
        try
        {
            var host = Path.Combine(AppContext.BaseDirectory, "CCS Permit Server Host.exe");
            if (!File.Exists(host)) throw new InvalidOperationException("The Host executable is not installed beside the app.");
            Process.Start(new ProcessStartInfo(host, "--restart") { UseShellExecute = true });
            ShowToast("Restart requested", "The server will be back in about a minute.");
        }
        catch (Exception ex) { ShowToast("Restart failed", ex.Message, false); }
        return Task.CompletedTask;
    }

    private CheckBox? VerificationToggle { get; set; }
    private CardBorder? ActivityCard { get; set; }
    private TextBlock? ActivitySummaryText { get; set; }
    private WrapPanel? ActivityBubbles { get; set; }
    private StackPanel? ActivityFeedPanel { get; set; }
    private readonly Dictionary<string, WorkerBubble> _bubbles = new(StringComparer.OrdinalIgnoreCase);
    private EventsResponse? _overviewEvents;
    private ProgressBar? AvailableBar { get; set; }
    private ProgressBar? CommitBar { get; set; }
    private TextBlock? AvailableText { get; set; }
    private TextBlock? CommitText { get; set; }
    private TextBlock? ProgressText { get; set; }
    private Canvas? Sparkline { get; set; }
    private Shapes.Polyline? SparklineLine { get; set; }

    private void BuildWorkers()
    {
        WorkersTabs = new TabControl { Height = 680, Margin = new Thickness(0, 0, 0, 6) };
        var card = Card();
        card.Children.Add(Heading("Fleet workers"));
        var actions = new StackPanel { Orientation = Orientation.Horizontal };
        AddAction(actions, "Start selected", async () => await WorkerActionAsync("start"));
        AddAction(actions, "Stop selected", async () => await WorkerActionAsync("stop"));
        WorkerSelectedLabel = Muted("Select a worker to start or stop it.");
        WorkerSelectedLabel.VerticalAlignment = VerticalAlignment.Center;
        actions.Children.Add(WorkerSelectedLabel);
        card.Children.Add(actions);
        WorkersGrid = new DataGrid { Height = 560, AutoGenerateColumns = false, IsReadOnly = true, SelectionMode = DataGridSelectionMode.Single };
        AddColumn(WorkersGrid, "Name", nameof(WorkerRow.Name), 180);
        AddColumn(WorkersGrid, "Group", nameof(WorkerRow.Group), 110);
        AddColumn(WorkersGrid, "Status", nameof(WorkerRow.Status), 150);
        AddColumn(WorkersGrid, "Process ID", nameof(WorkerRow.Pid), 80, "Windows process ID of this worker (shows up in Task Manager → Details). Blank when the worker isn't running.");
        AddColumn(WorkersGrid, "Memory (MB)", nameof(WorkerRow.RssMb), 80, "Memory this worker is using right now, in megabytes (Task Manager's memory column). Over 1,500 MB the server restarts it.");
        AddColumn(WorkersGrid, "Restarts", nameof(WorkerRow.Restarts), 80);
        AddColumn(WorkersGrid, "Last event", nameof(WorkerRow.LastEvent), 430);
        WorkersGrid.ItemsSource = _workerRows;
        WorkersGrid.SelectionChanged += (_, _) =>
        {
            var row = WorkersGrid.SelectedItem as WorkerRow;
            _selectedWorker = row?.Source;
            if (WorkerSelectedLabel is not null) WorkerSelectedLabel.Text = row is null ? "Select a worker to start or stop it." : $"{row.Name}: {row.Status}";
        };
        card.Children.Add(WorkersGrid);
        var workersTab = new TabItem { Header = "Workers", Content = card };

        var processCard = Card();
        processCard.Children.Add(Heading("Server processes"));
        ProcessTotalsText = Muted("Waiting for process metrics…");
        processCard.Children.Add(ProcessTotalsText);
        ProcessesGrid = new DataGrid { Height = 560, AutoGenerateColumns = false, IsReadOnly = true, CanUserSortColumns = true, EnableRowVirtualization = true };
        AddColumn(ProcessesGrid, "Name", nameof(ProcessRow.Name), 220);
        AddColumn(ProcessesGrid, "PID", nameof(ProcessRow.Pid), 80);
        AddColumn(ProcessesGrid, "CPU %", nameof(ProcessRow.CpuPercent), 80, format: "{0:0.0}%");
        AddColumn(ProcessesGrid, "Working set (GB)", nameof(ProcessRow.WorkingSetGb), 120, format: "{0:0.00}");
        AddColumn(ProcessesGrid, "Private (GB)", nameof(ProcessRow.PrivateGb), 110, format: "{0:0.00}");
        AddColumn(ProcessesGrid, "Started", nameof(ProcessRow.Started), 170, format: "{0:g}");
        AddColumn(ProcessesGrid, "Status", nameof(ProcessRow.Status), 120);
        processCard.Children.Add(ProcessesGrid);
        WorkersTabs.Items.Add(workersTab);
        WorkersTabs.Items.Add(new TabItem { Header = "Processes", Content = processCard });
        WorkersTabs.SelectionChanged += async (_, _) =>
        {
            if (MainTabs.SelectedIndex == 1 && WorkersTabs.SelectedIndex == 1)
                await RefreshProcessesAsync(force: true);
        };
        WorkersPanel.Children.Add(WorkersTabs);
    }

    private TabControl WorkersTabs { get; set; } = null!;
    private DataGrid WorkersGrid { get; set; } = null!;
    private DataGrid ProcessesGrid { get; set; } = null!;
    private TextBlock ProcessTotalsText { get; set; } = null!;
    private TextBlock? WorkerSelectedLabel { get; set; }

    private void BuildModels()
    {
        ModelsPanel.Children.Clear();
        var card = Card();
        card.Children.Add(Heading("AI model"));
        CurrentModelText = new TextBlock { FontSize = 19, FontWeight = FontWeights.SemiBold, Margin = new Thickness(0, 2, 0, 2) };
        card.Children.Add(CurrentModelText);
        CurrentModelDetail = Muted("");
        card.Children.Add(CurrentModelDetail);

        var searchRow = new DockPanel { Margin = new Thickness(0, 14, 0, 8) };
        var refresh = NewButton("Refresh list");
        refresh.Click += async (_, _) => await RunButtonAsync(refresh, "Refreshing…", () => RefreshModelsAsync(force: true));
        DockPanel.SetDock(refresh, Dock.Right);
        searchRow.Children.Add(refresh);
        ModelFamilySelector = new ComboBox { MinWidth = 320, MaxWidth = 600, Margin = new Thickness(0, 0, 10, 0), ToolTip = "Choose a curated model family", DisplayMemberPath = nameof(ModelFamilyOption.Label) };
        ModelFamilySelector.GroupStyle.Add(new GroupStyle
        {
            HeaderTemplate = (DataTemplate)XamlReader.Parse(
                "<DataTemplate xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation'><TextBlock Text='{Binding Name}' FontWeight='Bold' Foreground='#94A3B8' Margin='6,8,0,3'/></DataTemplate>"),
        });
        ModelFamilySelector.SelectionChanged += (_, _) =>
        {
            if (ModelFamilySelector.SelectedItem is ModelFamilyOption option)
            {
                _selectedFamily = option.Family;
                RenderEfforts();
            }
        };
        searchRow.Children.Add(ModelFamilySelector);
        card.Children.Add(searchRow);

        card.Children.Add(Heading("Effort"));
        EffortPanel = new WrapPanel { Margin = new Thickness(0, 0, 0, 8) };
        card.Children.Add(EffortPanel);

        ModelExplanation = new Border
        {
            Background = PanelRaisedBrush(),
            BorderBrush = LineBrush(),
            BorderThickness = new Thickness(1),
            CornerRadius = new CornerRadius(8),
            Padding = new Thickness(14),
            Margin = new Thickness(0, 4, 0, 8),
            Child = new StackPanel(),
        };
        var explanation = (StackPanel)ModelExplanation.Child;
        ModelExplanationTitle = Heading("Select a model");
        explanation.Children.Add(ModelExplanationTitle);
        ModelExplanationText = Muted("Choose a family and effort to see its role, cost, context, and available variants.");
        explanation.Children.Add(ModelExplanationText);
        ModelBenchmarkText = Muted("Measured on your permit workload: Not benchmarked yet.");
        ModelBenchmarkText.Margin = new Thickness(0, 8, 0, 0);
        explanation.Children.Add(ModelBenchmarkText);
        card.Children.Add(ModelExplanation);

        var footer = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 8, 0, 0) };
        ApplyModelButton = NewButton("Choose a model");
        ApplyModelButton.IsEnabled = false;
        ApplyModelButton.Click += async (_, _) => await ApplyModelAsync();
        footer.Children.Add(ApplyModelButton);
        PaidModelWarning = Muted("");
        PaidModelWarning.Margin = new Thickness(10, 9, 0, 0);
        footer.Children.Add(PaidModelWarning);
        card.Children.Add(footer);
        ModelsPanel.Children.Add(card);
    }

    private TextBlock? CurrentModelText { get; set; }
    private TextBlock? CurrentModelDetail { get; set; }
    private ComboBox ModelFamilySelector { get; set; } = null!;
    private WrapPanel EffortPanel { get; set; } = null!;
    private Border ModelExplanation { get; set; } = null!;
    private TextBlock ModelExplanationTitle { get; set; } = null!;
    private TextBlock ModelExplanationText { get; set; } = null!;
    private TextBlock ModelBenchmarkText { get; set; } = null!;
    private Button ApplyModelButton { get; set; } = null!;
    private TextBlock PaidModelWarning { get; set; } = null!;

    private void BuildCoverage()
    {
        CoveragePanel.Children.Clear();
        CoveragePanel.Children.Add(Heading("Coverage areas"));
        CoveragePanel.Children.Add(Muted("Only Kentucky and Ohio are enabled by default. Other areas can be selected and saved, but are not yet supported by workers."));
    }

    private void BuildActivity()
    {
        ActivityPanel.Children.Clear();
        ActivityPanel.Children.Add(BuildActivityRollupCard());
        var card = Card();
        card.Children.Add(Heading("Recent activity"));
        card.Children.Add(Muted("Raw worker events newest-first. Use the rollup above for meaning; this table is the diagnostic trail."));
        ActivityGrid = new DataGrid { Height = 590, AutoGenerateColumns = false, IsReadOnly = true };
        AddColumn(ActivityGrid, "Time", nameof(EventRow.Time), 170);
        AddColumn(ActivityGrid, "Worker", nameof(EventRow.Worker), 130);
        AddColumn(ActivityGrid, "Stage", nameof(EventRow.Stage), 170);
        AddColumn(ActivityGrid, "OK", nameof(EventRow.Ok), 55);
        AddColumn(ActivityGrid, "Detail", nameof(EventRow.Detail), 540);
        card.Children.Add(ActivityGrid);
        ActivityPanel.Children.Add(card);
    }

    private DataGrid ActivityGrid { get; set; } = null!;

    private void BuildSettings()
    {
        _settingControls.Clear();
        _settingDefaults.Clear();
        _settingBaseline.Clear();
        _settingRows.Clear();
        _settingMarkers.Clear();
        _settingSections.Clear();
        SettingsPanel.Children.Clear();

        var root = new Grid();
        root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        root.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
        root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        SettingsPanel.Children.Add(root);
        _settingsSearch = new TextBox { Margin = new Thickness(0, 0, 0, 10), ToolTip = "Search setting names and help" };
        _settingsSearch.TextChanged += (_, _) => FilterSettings();
        Grid.SetRow(_settingsSearch, 0);
        root.Children.Add(_settingsSearch);

        var body = new Grid();
        body.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(190) });
        body.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        Grid.SetRow(body, 1);
        root.Children.Add(body);
        _settingsSectionList = new ListBox { Background = Brushes.Transparent, BorderThickness = new Thickness(0), Margin = new Thickness(0, 0, 10, 0) };
        Grid.SetColumn(_settingsSectionList, 0);
        body.Children.Add(_settingsSectionList);
        _settingsSectionsPanel = new StackPanel();
        _settingsScroller = new ScrollViewer { Content = _settingsSectionsPanel, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled };
        Grid.SetColumn(_settingsScroller, 1);
        body.Children.Add(_settingsScroller);
        _settingsSectionList.SelectionChanged += (_, _) =>
        {
            if (_settingsSectionList.SelectedItem is ListBoxItem item && item.Tag is string key && _settingSections.TryGetValue(key, out var section))
            {
                section.BringIntoView();
                _settingsScroller.ScrollToVerticalOffset(FindVerticalOffset(section, _settingsScroller));
            }
        };

        AddSettingsSection("General", section =>
        {
            AddSetting(section, "local.repo", "Repository path", "Controller source folder.", TextSettingInput(_settings.RepoPath), _settings.RepoPath, @"D:\DevinProjects\ccs-signage-workflow-clean");
            AddSetting(section, "local.node", "Node executable", "Executable name on PATH or full path.", TextSettingInput(_settings.NodePath), _settings.NodePath, "node");
            AddSetting(section, "local.startup", "Start Host at sign-in", "Controls this user's HKCU Run entry.", Toggle(_settings.StartHostAtSignIn), _settings.StartHostAtSignIn.ToString(), "True");
            AddSetting(section, "local.awake", "Keep PC awake while running", "Host prevents sleep while the controller is active.", Toggle(_settings.KeepAwakeWhileRunning), _settings.KeepAwakeWhileRunning.ToString(), "True");
            AddSetting(section, "local.theme", "Theme", "Use dark Fluent controls or follow the Windows theme.", Choice(["Dark", "Light", "System"], _settings.Theme), _settings.Theme, "Dark");
        });
        AddSettingsSection("Performance & safety", section =>
        {
            AddSetting(section, "limits.reserve", "Available-memory reserve (GB)", "Validated range: 2–10 GB.", NumberInput(ControlNumber("limits", "reserve_gb", 4), 2, 10), ControlNumber("limits", "reserve_gb", 4).ToString(), "4");
            AddSetting(section, "limits.budget", "Fleet memory budget (GB)", "Validated range: 1–28 GB.", NumberInput(ControlNumber("limits", "fleet_budget_gb", 12), 1, 28), ControlNumber("limits", "fleet_budget_gb", 12).ToString(), "12");
            AddSetting(section, "researchers.mode", "Researchers mode", "Auto scales; Manual follows the maximum below.", Choice(["auto", "manual"], ControlString("researchers", "mode", "auto")), ControlString("researchers", "mode", "auto"), "auto");
            AddSetting(section, "researchers.max", "Maximum researcher workers", "Validated range: 0–64; ignored in Auto mode.", NumberInput(ControlNumber("researchers", "max", 16), 0, 64), ControlNumber("researchers", "max", 16).ToString(), "16");
        });
        AddSettingsSection("Verification & audit", section =>
        {
            AddSetting(section, "verification", "Verification mode", "Turns verification work on or off.", Toggle(ControlBool("verification", true)), ControlBool("verification", true).ToString(), "True");
            var expansion = Toggle(ControlBool("expansion", false));
            var locked = ControlBool("expansion_locked", true);
            expansion.IsEnabled = !locked;
            expansion.ToolTip = locked ? "Expansion is locked until verification is complete." : "Enables expansion workers.";
            AddSetting(section, "expansion", "Expansion", locked ? "Locked until verification is complete." : "Enables expansion workers.", expansion, ControlBool("expansion", false).ToString(), "False");
            AddSetting(section, "promote.hold", "Promotion hold", "Keep strict-pass offices in judge review.", Toggle(ControlBool("promote_hold", true)), ControlBool("promote_hold", true).ToString(), "True");
            AddSetting(section, "audit.on", "AI audit", "Enables AI audit workers.", Toggle(ControlBool("ai_audit", true)), ControlBool("ai_audit", true).ToString(), "True");
            AddSetting(section, "audit.paused", "Pause AI demotions", "Temporarily pauses audit demotion decisions.", Toggle(ControlBool("ai_audit_paused", false)), ControlBool("ai_audit_paused", false).ToString(), "False");
            AddSetting(section, "audit.cap", "Demotion cap per hour", "Validated range: 1–500.", NumberInput(ControlNumber("ai_audit_settings", "demote_cap_hr", 50), 1, 500), ControlNumber("ai_audit_settings", "demote_cap_hr", 50).ToString(), "50");
            AddSetting(section, "audit.breaker", "Audit breaker (%)", "Validated range: 1–50.", NumberInput(ControlNumber("ai_audit_settings", "breaker_pct", 5), 1, 50), ControlNumber("ai_audit_settings", "breaker_pct", 5).ToString(), "5");
            AddSetting(section, "audit.sessions", "AI audit sessions", "Validated range: 1–20.", NumberInput(ControlNumber("ai_audit_settings", "sessions", 3), 1, 20), ControlNumber("ai_audit_settings", "sessions", 3).ToString(), "3");
            AddSetting(section, "audit.mode", "AI audit sessions mode", "Auto or fixed manual session count.", Choice(["auto", "manual"], ControlString("ai_audit_settings", "sessions_mode", "auto")), ControlString("ai_audit_settings", "sessions_mode", "auto"), "auto");
            AddSetting(section, "extract.on", "AI extraction", "Enables AI extraction workers.", Toggle(ControlBool("ai_extract", true)), ControlBool("ai_extract", true).ToString(), "True");
            AddSetting(section, "extract.sessions", "AI extraction sessions", "Validated range: 1–20.", NumberInput(ControlNumber("ai_extract_settings", "sessions", 2), 1, 20), ControlNumber("ai_extract_settings", "sessions", 2).ToString(), "2");
            AddSetting(section, "extract.mode", "AI extraction sessions mode", "Auto or fixed manual session count.", Choice(["auto", "manual"], ControlString("ai_extract_settings", "sessions_mode", "auto")), ControlString("ai_extract_settings", "sessions_mode", "auto"), "auto");
        });
        AddSettingsSection("AI", section =>
        {
            AddSettingLink(section, "AI model", "Open the curated model and effort selector.", "Open AI model", 2);
            AddSetting(section, "ai.sessions", "Live AI sessions", "Session counts follow the current model workers.", Muted(_status?.AiModel ?? "Load status to see the current model."), "", "");
        });
        AddSettingsSection("Coverage", section =>
        {
            AddSettingLink(section, "Coverage areas", "Coverage remains limited to Kentucky and Ohio by default.", "Open coverage", 3);
            AddSetting(section, "coverage.enabled", "Enabled coverage", "The controller owns the coverage file.", Muted("US-OH · US-KY"), "US-OH · US-KY", "US-OH · US-KY");
        });
        AddSettingsSection("Notifications", section =>
        {
            AddSetting(section, "notify.crash", "Worker crash loops", "Show Host alerts when a worker is quarantined.", Toggle(_settings.AlertCrashLoops), _settings.AlertCrashLoops.ToString(), "True");
            AddSetting(section, "notify.memory", "Memory guard", "Show Host alerts when guard level reaches 2+.", Toggle(_settings.AlertMemoryGuard), _settings.AlertMemoryGuard.ToString(), "True");
            AddSetting(section, "notify.stop", "Long stop", "Alert when the controller has been stopped for over an hour.", Toggle(_settings.AlertLongStop), _settings.AlertLongStop.ToString(), "True");
            AddSetting(section, "notify.model", "AI model mismatch", "Alert when a Devin session resolves to another model.", Toggle(_settings.AlertModelMismatch), _settings.AlertModelMismatch.ToString(), "True");
        });
        AddSettingsSection("Advanced", section =>
        {
            AddSetting(section, "local.api", "Controller API URL", "Local loopback URL, normally http://127.0.0.1:4175.", TextSettingInput(_settings.ApiBaseUrl), _settings.ApiBaseUrl, "http://127.0.0.1:4175");
            AddSettingLink(section, "Log locations", "Open the audit and application log folders.", "Open logs", -1);
            AddSettingLink(section, "Settings JSON", "Export or import local app settings.", "Export / import", -2);
        });

        var footer = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right, Margin = new Thickness(0, 10, 0, 0) };
        SettingsDiffText = Muted("No pending changes.");
        SettingsDiffText.VerticalAlignment = VerticalAlignment.Center;
        footer.Children.Add(SettingsDiffText);
        var cancel = NewButton("Cancel");
        cancel.Click += (_, _) => RestoreSettingsBaseline();
        footer.Children.Add(cancel);
        SettingsApplyButton = NewButton("Apply changes");
        SettingsApplyButton.Click += async (_, _) => await ApplySettingsAsync();
        footer.Children.Add(SettingsApplyButton);
        Grid.SetRow(footer, 2);
        root.Children.Add(footer);
        if (_settingsSectionList.Items.Count > 0) _settingsSectionList.SelectedIndex = 0;
        UpdateSettingsDiff();
    }

    private TextBlock SettingsDiffText { get; set; } = null!;
    private Button SettingsApplyButton { get; set; } = null!;

    private void AddSettingsSection(string title, Action<StackPanel> build)
    {
        var key = title.ToLowerInvariant().Replace(' ', '-');
        var content = new StackPanel();
        var header = new DockPanel { Margin = new Thickness(0, 0, 0, 8) };
        var reset = NewButton("Reset section");
        reset.ToolTip = $"Reset {title} to defaults";
        reset.Click += (_, _) => ResetSection(key);
        DockPanel.SetDock(reset, Dock.Right);
        header.Children.Add(reset);
        header.Children.Add(Heading(title));
        content.Children.Add(header);
        build(content);
        var card = Card();
        card.Margin = new Thickness(0, 0, 0, 12);
        card.Child = content;
        card.Tag = key;
        _settingsSectionsPanel.Children.Add(card);
        _settingSections[key] = card;
        _settingsSectionList.Items.Add(new ListBoxItem { Content = title, Tag = key });
    }

    private void AddSetting(StackPanel section, string key, string label, string help, FrameworkElement control, string current, string defaultValue)
    {
        var name = new TextBlock { Text = label, FontWeight = FontWeights.SemiBold };
        var description = Muted(help);
        var changed = Muted("Changed from default");
        changed.FontSize = 11;
        var text = new StackPanel();
        text.Children.Add(name);
        text.Children.Add(description);
        text.Children.Add(changed);
        var grid = new Grid();
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(230) });
        grid.Children.Add(text);
        Grid.SetColumn(control, 1);
        control.VerticalAlignment = VerticalAlignment.Center;
        grid.Children.Add(control);
        var row = new Border { Padding = new Thickness(10, 8, 10, 8), Margin = new Thickness(0, 2, 0, 2), BorderBrush = LineBrush(), BorderThickness = new Thickness(0, 0, 0, 1), Child = grid, Tag = $"{label} {help}".ToLowerInvariant() };
        section.Children.Add(row);
        _settingControls[key] = control;
        _settingRows[key] = row;
        _settingMarkers[key] = changed;
        _settingDefaults[key] = defaultValue;
        _settingBaseline[key] = current;
        changed.Visibility = current.Equals(defaultValue, StringComparison.OrdinalIgnoreCase) ? Visibility.Collapsed : Visibility.Visible;
        if (control is TextBox textBox) textBox.TextChanged += (_, _) => UpdateSettingsDiff();
        if (control is CheckBox checkBox)
        {
            checkBox.Checked += (_, _) => UpdateSettingsDiff();
            checkBox.Unchecked += (_, _) => UpdateSettingsDiff();
        }
        if (control is ComboBox comboBox) comboBox.SelectionChanged += (_, _) => UpdateSettingsDiff();
    }

    private void AddSettingLink(StackPanel section, string title, string help, string buttonLabel, int page)
    {
        var content = new StackPanel();
        content.Children.Add(new TextBlock { Text = title, FontWeight = FontWeights.SemiBold });
        content.Children.Add(Muted(help));
        var button = NewButton(buttonLabel);
        button.HorizontalAlignment = HorizontalAlignment.Left;
        button.Click += (_, _) =>
        {
            if (page >= 0) MainTabs.SelectedIndex = page;
            else if (page == -1) OpenLogFolders();
            else ExportOrImportSettings();
        };
        content.Children.Add(button);
        var border = new Border { Padding = new Thickness(10, 8, 10, 8), Margin = new Thickness(0, 2, 0, 2), BorderBrush = LineBrush(), BorderThickness = new Thickness(0, 0, 0, 1), Child = content, Tag = $"{title} {help}".ToLowerInvariant() };
        section.Children.Add(border);
    }

    private static TextBox TextSettingInput(string value) => new() { Text = value, MinWidth = 190, MaxWidth = 220 };
    private static TextBox NumberInput(int value, int min, int max) => new() { Text = value.ToString(), MinWidth = 100, MaxWidth = 140, ToolTip = $"Valid range: {min}–{max}" };
    private static CheckBox Toggle(bool value) => new() { IsChecked = value, HorizontalAlignment = HorizontalAlignment.Left };
    private static ComboBox Choice(string[] values, string current)
    {
        var combo = new ComboBox { MinWidth = 120, MaxWidth = 160, ItemsSource = values };
        combo.SelectedItem = current;
        return combo;
    }

    private bool ControlBool(string section, string key, bool fallback)
    {
        try
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(Path.Combine(_settings.RepoPath, ".audit-work", "server-control.json")));
            return doc.RootElement.GetProperty(section).GetProperty(key).GetBoolean();
        }
        catch { return fallback; }
    }

    private bool ControlBool(string key, bool fallback)
    {
        try
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(Path.Combine(_settings.RepoPath, ".audit-work", "server-control.json")));
            return doc.RootElement.GetProperty(key).GetBoolean();
        }
        catch { return fallback; }
    }

    private int ControlNumber(string section, string key, int fallback)
    {
        try
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(Path.Combine(_settings.RepoPath, ".audit-work", "server-control.json")));
            return doc.RootElement.GetProperty(section).GetProperty(key).GetInt32();
        }
        catch { return fallback; }
    }

    private string ControlString(string section, string key, string fallback)
    {
        try
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(Path.Combine(_settings.RepoPath, ".audit-work", "server-control.json")));
            return doc.RootElement.GetProperty(section).GetProperty(key).GetString() ?? fallback;
        }
        catch { return fallback; }
    }

    private static double FindVerticalOffset(FrameworkElement element, ScrollViewer viewer)
    {
        try { return element.TransformToAncestor(viewer).Transform(new Point(0, 0)).Y + viewer.VerticalOffset; }
        catch (InvalidOperationException) { return 0; }
    }

    private void FilterSettings()
    {
        var query = _settingsSearch.Text.Trim();
        foreach (var section in _settingsSectionsPanel.Children.OfType<Border>())
        {
            var stack = (StackPanel)section.Child;
            var rows = stack.Children.OfType<Border>().ToArray();
            foreach (var row in rows)
                row.Visibility = string.IsNullOrWhiteSpace(query) || row.Tag?.ToString()?.Contains(query, StringComparison.OrdinalIgnoreCase) == true
                    ? Visibility.Visible : Visibility.Collapsed;
            section.Visibility = string.IsNullOrWhiteSpace(query) || rows.Any(row => row.Visibility == Visibility.Visible)
                ? Visibility.Visible : Visibility.Collapsed;
        }
        foreach (var item in _settingsSectionList.Items.OfType<ListBoxItem>())
            item.Visibility = _settingSections.TryGetValue(item.Tag?.ToString() ?? "", out var section) && section.Visibility == Visibility.Visible
                ? Visibility.Visible : Visibility.Collapsed;
    }

    private string SettingValue(string key) => _settingControls[key] switch
    {
        CheckBox check => (check.IsChecked == true).ToString(),
        TextBox text => text.Text.Trim(),
        ComboBox choice => choice.SelectedItem?.ToString() ?? "",
        _ => "",
    };

    private void UpdateSettingsDiff()
    {
        if (SettingsDiffText is null) return;
        var changed = _settingControls.Keys.Where(key => SettingValue(key) != _settingBaseline.GetValueOrDefault(key)).ToArray();
        SettingsDiffText.Text = changed.Length == 0 ? "No pending changes." : $"{changed.Length} change{(changed.Length == 1 ? "" : "s")}: {string.Join(", ", changed.Select(key => key.Split('.').Last()))}";
        SettingsApplyButton.IsEnabled = changed.Length > 0;
        foreach (var key in _settingRows.Keys)
        {
            var isChanged = SettingValue(key) != _settingBaseline.GetValueOrDefault(key);
            _settingRows[key].BorderBrush = isChanged ? Brush("#FF6366F1") : LineBrush();
            _settingMarkers[key].Visibility = SettingValue(key).Equals(_settingDefaults[key], StringComparison.OrdinalIgnoreCase) ? Visibility.Collapsed : Visibility.Visible;
        }
    }

    private void ResetSection(string sectionKey)
    {
        foreach (var key in _settingControls.Keys.Where(key => SectionForSetting(key) == sectionKey))
        {
            var value = _settingDefaults[key];
            switch (_settingControls[key])
            {
                case CheckBox check: check.IsChecked = bool.TryParse(value, out var b) && b; break;
                case TextBox text: text.Text = value; break;
                case ComboBox choice: choice.SelectedItem = value; break;
            }
        }
    }

    private static string SectionForSetting(string key) => key switch
    {
        "local.api" => "advanced",
        "local.theme" => "general",
        _ => key.Split('.')[0] switch
        {
        "local" => "general",
        "notify" => "notifications",
        "limits" or "researchers" => "performance-&-safety",
        "verification" or "expansion" or "promote" or "audit" or "extract" => "verification-&-audit",
        "ai" => "ai",
        "coverage" => "coverage",
        _ => "advanced",
        },
    };

    private async Task ApplySettingsAsync()
    {
        var changed = _settingControls.Keys.Where(key => SettingValue(key) != _settingBaseline.GetValueOrDefault(key)).ToArray();
        if (changed.Length == 0) return;
        if (MessageBox.Show($"Apply {changed.Length} change(s)?\n\n{SettingsDiffText.Text}", "Review settings changes", MessageBoxButton.OKCancel, MessageBoxImage.Information) != MessageBoxResult.OK) return;

        SettingsApplyButton.IsEnabled = false;
        SettingsApplyButton.Content = "Applying…";
        var oldApi = _settings.ApiBaseUrl;
        try
        {
            if (!Directory.Exists(Value("local.repo"))) throw new InvalidOperationException("Repository path does not exist.");
            if (string.IsNullOrWhiteSpace(Value("local.node"))) throw new InvalidOperationException("Node executable is required.");
            if (!Uri.TryCreate(Value("local.api"), UriKind.Absolute, out var apiUri) || apiUri.Scheme is not ("http" or "https"))
                throw new InvalidOperationException("Controller API URL must be an absolute HTTP or HTTPS URL.");
            _settings.RepoPath = Value("local.repo");
            _settings.NodePath = Value("local.node");
            _settings.ApiBaseUrl = Value("local.api");
            _settings.Theme = Value("local.theme");
            _settings.StartHostAtSignIn = BoolValue("local.startup");
            _settings.KeepAwakeWhileRunning = BoolValue("local.awake");
            _settings.AlertCrashLoops = BoolValue("notify.crash");
            _settings.AlertMemoryGuard = BoolValue("notify.memory");
            _settings.AlertLongStop = BoolValue("notify.stop");
            _settings.AlertModelMismatch = BoolValue("notify.model");
            _settings.Save();
            using (var run = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true))
            {
                const string name = "CCS Permit Server Host";
                if (_settings.StartHostAtSignIn)
                    run?.SetValue(name, $"\"{Path.Combine(AppContext.BaseDirectory, "CCS Permit Server Host.exe")}\"");
                else run?.DeleteValue(name, false);
            }

            await ApplySettingsGroupAsync(["limits.reserve", "limits.budget"], "limits",
                new { reserve_gb = NumberValue("limits.reserve"), fleet_budget_gb = NumberValue("limits.budget") });
            await ApplySettingsGroupAsync(["researchers.mode", "researchers.max"], "researchers",
                new { mode = Value("researchers.mode"), max = NumberValue("researchers.max") });
            await ApplyToggleAsync("verification", "verification");
            await ApplyToggleAsync("expansion", "expansion");
            await ApplyToggleAsync("promote.hold", "promote-hold");
            await ApplyToggleAsync("audit.on", "ai-audit", "on");
            await ApplyToggleAsync("audit.paused", "ai-audit", "paused");
            await ApplySettingsGroupAsync(["audit.cap", "audit.breaker", "audit.sessions", "audit.mode"], "audit/settings",
                new { demote_cap_hr = NumberValue("audit.cap"), breaker_pct = NumberValue("audit.breaker"), sessions = NumberValue("audit.sessions"), sessions_mode = Value("audit.mode") });
            await ApplyToggleAsync("extract.on", "ai-extract");
            await ApplySettingsGroupAsync(["extract.sessions", "extract.mode"], "extract/settings",
                new { sessions = NumberValue("extract.sessions"), sessions_mode = Value("extract.mode") });

            if (TryParseTheme(_settings.Theme, out var mode)) Application.Current.ThemeMode = mode;
            if (oldApi != _settings.ApiBaseUrl)
            {
                _api.Dispose();
                _api = new ApiClient(_settings.ApiBaseUrl);
                await RefreshAsync();
            }
            foreach (var key in changed) _settingBaseline[key] = SettingValue(key);
            FooterText.Text = "Settings applied. Changes to repo or Node path require restarting the Host.";
            UpdateSettingsDiff();
            ShowToast("Settings applied", "Saved locally and sent to the controller.");
        }
        catch (Exception ex)
        {
            FooterText.Text = $"Settings could not be applied: {ex.Message}";
            ShowToast("Settings failed", ex.Message, false);
        }
        finally
        {
            SettingsApplyButton.Content = "Apply changes";
            UpdateSettingsDiff();
        }
    }

    private async Task ApplyToggleAsync(string key, string endpoint, string property = "on")
    {
        if (!_settingControls.ContainsKey(key) || SettingValue(key) == _settingBaseline.GetValueOrDefault(key)) return;
        var value = BoolValue(key);
        await ApplySettingsGroupAsync([key], endpoint, new Dictionary<string, bool> { [property] = value });
    }

    private async Task ApplySettingsGroupAsync(string[] keys, string endpoint, object body)
    {
        if (!keys.Any(key => _settingControls.ContainsKey(key) && SettingValue(key) != _settingBaseline.GetValueOrDefault(key))) return;
        try
        {
            if (endpoint == "limits")
                await _api.SetLimitsAsync(new LimitsUpdate(NumberValue("limits.reserve"), NumberValue("limits.budget")));
            else await _api.PostControlAsync(endpoint, body);
            foreach (var key in keys.Where(_settingControls.ContainsKey)) _settingBaseline[key] = SettingValue(key);
        }
        catch (Exception ex)
        {
            foreach (var key in keys.Where(_settingControls.ContainsKey)) SetSettingValue(key, _settingBaseline.GetValueOrDefault(key, ""));
            FooterText.Text = $"{endpoint} rejected the setting: {ex.Message}";
            ShowToast("Setting rejected", ex.Message, false);
        }
    }

    private string Value(string key) => SettingValue(key);
    private bool BoolValue(string key) => bool.TryParse(SettingValue(key), out var result) && result;
    private double NumberValue(string key) => double.TryParse(SettingValue(key), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var result) ? result : -1;

    private void SetSettingValue(string key, string value)
    {
        switch (_settingControls.GetValueOrDefault(key))
        {
            case CheckBox check: check.IsChecked = bool.TryParse(value, out var b) && b; break;
            case TextBox text: text.Text = value; break;
            case ComboBox choice: choice.SelectedItem = value; break;
        }
    }

    private void RestoreSettingsBaseline()
    {
        foreach (var pair in _settingBaseline) SetSettingValue(pair.Key, pair.Value);
        UpdateSettingsDiff();
    }

    private void OpenLogFolders()
    {
        try
        {
            Process.Start(new ProcessStartInfo(Path.Combine(_settings.RepoPath, ".audit-work")) { UseShellExecute = true });
            Process.Start(new ProcessStartInfo(Path.Combine(Settings.DirectoryPath, "logs")) { UseShellExecute = true });
        }
        catch (Exception ex) { ShowToast("Could not open logs", ex.Message, false); }
    }

    private void ExportOrImportSettings()
    {
        if (MessageBox.Show("Choose Yes to export local settings, or No to import a settings JSON file.", "Settings JSON", MessageBoxButton.YesNoCancel) == MessageBoxResult.Yes)
        {
            var dialog = new Microsoft.Win32.SaveFileDialog { Filter = "JSON files|*.json", FileName = "ccs-permit-settings.json" };
            if (dialog.ShowDialog(this) == true) File.WriteAllText(dialog.FileName, JsonSerializer.Serialize(_settings, new JsonSerializerOptions { WriteIndented = true }));
        }
        else if (MessageBox.Show("Import local settings JSON?", "Import settings", MessageBoxButton.YesNo) == MessageBoxResult.Yes)
        {
            var dialog = new Microsoft.Win32.OpenFileDialog { Filter = "JSON files|*.json" };
            if (dialog.ShowDialog(this) == true)
            {
                try
                {
                    _settings = JsonSerializer.Deserialize<Settings>(File.ReadAllText(dialog.FileName), new JsonSerializerOptions(JsonSerializerDefaults.Web)) ?? _settings;
                    _settings.Save();
                    RebuildSettingsPage();
                }
                catch (Exception ex) { ShowToast("Import failed", ex.Message, false); }
            }
        }
    }

    private void RebuildSettingsPage()
    {
        BuildSettings();
    }

    private void ShowToast(string title, string message, bool success = true)
    {
        ToastText.Text = $"{title}  ·  {message}";
        ToastText.Foreground = success ? HealthyBrush() : DangerBrush();
        ToastBanner.BorderBrush = success ? HealthyBrush() : DangerBrush();
        ToastBanner.Visibility = Visibility.Visible;
        _toastTimer.Stop();
        _toastTimer.Start();
    }

    private async Task RefreshAsync()
    {
        if (_refreshing) return;
        _refreshing = true;
        try
        {
            _status = await _api.GetStatusAsync();
            try { _health = await _api.GetHealthAsync(); } catch { _health = null; }
            _online = true;
            _hasSeenController = true;
            _controllerUnresponsiveSince = null;
            _offlineTimer.Stop();
            OfflineOverlay.Visibility = Visibility.Collapsed;
            RenderStatus();
            await RefreshVisibleTabAsync();
        }
        catch (Exception ex)
        {
            if (_hasSeenController)
            {
                _controllerUnresponsiveSince ??= DateTime.UtcNow;
                if (!_offlineTimer.IsEnabled) _offlineTimer.Start();
            }
            _online = false;
            StateText.Text = "Offline";
            StateChip.Background = DangerBrush();
            ModelSummary.Text = "";
            OfflineOverlay.Visibility = Visibility.Visible;
            if (_hasSeenController && _controllerUnresponsiveSince is DateTime since)
            {
                var remaining = Math.Max(0, 45 - (int)(DateTime.UtcNow - since).TotalSeconds);
                OfflineTitle.Text = "Server not responding — restarting automatically";
                OfflineDetail.Text = remaining > 0
                    ? $"The Host watchdog will restart the controller in about {remaining}s. {_settings.ApiBaseUrl} — {ex.Message}"
                    : $"The Host watchdog is restarting the controller. Workers are left running for recovery. {_settings.ApiBaseUrl} — {ex.Message}";
            }
            else
            {
                OfflineTitle.Text = "Permit server is offline";
                OfflineDetail.Text = $"{_settings.ApiBaseUrl} — {ex.Message}";
            }
            FooterText.Text = "Controller unreachable";
        }
        finally { _refreshing = false; }
    }

    private void UpdateOfflineCountdown()
    {
        if (_online || !_hasSeenController || _controllerUnresponsiveSince is not DateTime since) return;
        var remaining = Math.Max(0, 45 - (int)(DateTime.UtcNow - since).TotalSeconds);
        OfflineTitle.Text = "Server not responding — restarting automatically";
        OfflineDetail.Text = remaining > 0
            ? $"The Host watchdog will restart the controller in about {remaining}s."
            : "The Host watchdog is restarting the controller. Workers are left running for controller recovery.";
    }

    private void RenderStatus()
    {
        if (_status is null) return;
        StateText.Text = _status.State ?? "Unknown";
        StateChip.Background = _status.State switch
        {
            "running" => HealthyBrush(),
            "paused" => WarnBrush(),
            "stopped" => DangerBrush(),
            _ => PausedBrush(),
        };
        ModelSummary.Text = $"{_status.AiModelName ?? _status.AiModel}  ·  {_status.AiModel}";
        var free = _status.Memory?.AvailableGb;
        var guard = _status.Guard?.Level ?? 0;
        var promotionsPerHour = (_status.VerificationProgress?.Promotions?.Last24h ?? 0) / 24.0;
        var lag = _status.EventLoopLagMs?.P99;
        var stale = _status.AggregatesStale == true
            ? $"  ·  data {(_status.AggregatesAgeMs is double age ? Math.Max(0, (int)(age / 1000)) : 0)}s old"
            : "";
        MetricsSummary.Text = $"Guard L{guard}  ·  {free:0.0} GB free  ·  {promotionsPerHour:0.0}/h  ·  lag {lag:0}ms{stale}";
        FooterText.Text = _health?.WorkerRuntimeWarning is string warning && !string.IsNullOrWhiteSpace(warning)
            ? $"Named worker runtime fallback: {warning}"
            : $"API {_settings.ApiBaseUrl}  ·  guard level {_status.Guard?.Level ?? 0}";
        if (VerificationToggle is not null && VerificationToggle.IsChecked != _status.Verification)
        {
            VerificationToggle.Checked -= VerificationChecked;
            VerificationToggle.Unchecked -= VerificationUnchecked;
            VerificationToggle.IsChecked = _status.Verification;
            VerificationToggle.Checked += VerificationChecked;
            VerificationToggle.Unchecked += VerificationUnchecked;
        }
        RenderOverview();
        RenderWorkers();
    }

    private void VerificationChecked(object sender, RoutedEventArgs e) => _ = SetVerificationAsync(true);
    private void VerificationUnchecked(object sender, RoutedEventArgs e) => _ = SetVerificationAsync(false);

    private async Task RefreshVisibleTabAsync(bool force = false)
    {
        if (MainTabs.SelectedIndex == 0)
        {
            await RefreshOverviewEventsAsync();
        }
        else if (MainTabs.SelectedIndex == 1 && WorkersTabs.SelectedIndex == 1 &&
                 (force || DateTime.UtcNow - _lastProcessesRefresh >= TimeSpan.FromSeconds(2)))
        {
            await RefreshProcessesAsync(force);
        }
        else if (MainTabs.SelectedIndex == 2)
        {
            if (_models is null || force) await RefreshModelsAsync();
        }
        else if (MainTabs.SelectedIndex == 3)
        {
            if (_coverage is null || force || DateTime.UtcNow - _lastCoverageRefresh >= TimeSpan.FromSeconds(30))
                await RefreshCoverageAsync();
        }
        else if (MainTabs.SelectedIndex == 4)
        {
            if (_events is null || force || DateTime.UtcNow - _lastEventsRefresh >= TimeSpan.FromSeconds(10))
                await RefreshEventsAsync();
        }
        else if (MainTabs.SelectedIndex == 5)
        {
            await RefreshReviewAsync(force);
        }
    }

    private async Task RefreshProcessesAsync(bool force = false)
    {
        if (!force && DateTime.UtcNow - _lastProcessesRefresh < TimeSpan.FromSeconds(2)) return;
        try
        {
            var response = await _api.GetProcessesAsync();
            _lastProcessesRefresh = DateTime.UtcNow;
            ProcessesGrid.ItemsSource = (response.Processes ?? [])
                .Select(process => new ProcessRow(
                    process.Name,
                    process.Pid,
                    process.CpuPercent,
                    process.WorkingSetBytes / 1024d / 1024 / 1024,
                    process.PrivateBytes / 1024d / 1024 / 1024,
                    DateTimeOffset.TryParse(process.Started, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var started)
                        ? started.ToLocalTime()
                        : (DateTimeOffset?)null,
                    process.Status ?? "Running"))
                .ToArray();
            var totals = response.Totals;
            ProcessTotalsText.Text = totals is null
                ? "Process totals unavailable."
                : $"Permit server: {totals.ProcessCount} processes · {totals.WorkingSetBytes / 1024d / 1024 / 1024:0.00} GB · {totals.CpuPercent:0.0}% CPU";
        }
        catch (Exception ex)
        {
            ProcessTotalsText.Text = $"Process list unavailable: {ex.Message}";
        }
    }

    private sealed record ProcessRow(string Name, int Pid, double CpuPercent, double WorkingSetGb, double PrivateGb, DateTimeOffset? Started, string Status);

    private async Task RefreshModelsAsync(bool force = false)
    {
        if (!_online) return;
        try
        {
            _models = force ? await _api.RefreshModelsAsync() : await _api.GetModelsAsync();
            CurrentModelText!.Text = _models.CurrentDetail?.Name ?? _status?.AiModelName ?? _models.Current;
            CurrentModelDetail!.Text = $"{_models.Current} · {Cost(_models.CurrentDetail)}";
            _modelOptions.Clear();
            var families = _models.Families ?? [];
            var options = families.Select(family => new ModelFamilyOption(family)).ToArray();
            var tierOrder = new[] { "free", "budget", "standard", "premium", "new_not_reviewed" };
            foreach (var option in options.OrderBy(option => Array.IndexOf(tierOrder, option.TierKey)).ThenBy(option => option.Family.Name, StringComparer.OrdinalIgnoreCase))
                _modelOptions.Add(option);
            var view = new ListCollectionView(_modelOptions);
            view.GroupDescriptions.Add(new PropertyGroupDescription(nameof(ModelFamilyOption.TierLabel)));
            ModelFamilySelector.ItemsSource = view;
            var selected = _modelOptions.FirstOrDefault(option => option.Family.Models.Any(model => model.Id == _models.Current))
                ?? _modelOptions.FirstOrDefault();
            ModelFamilySelector.SelectedItem = selected;
            if (selected is not null)
            {
                _selectedFamily = selected.Family;
                RenderEfforts(_models.Current);
            }
            if (_models.Stale) FooterText.Text = "Model list is cached; refresh when the Devin CLI is available.";
        }
        catch (Exception ex) { ShowToast("Model list unavailable", ex.Message, false); }
    }

    private void RenderEfforts(string? preferredModel = null)
    {
        EffortPanel.Children.Clear();
        _selectedModel = null;
        if (_selectedFamily is null) return;
        foreach (var model in (_selectedFamily.Models ?? []).OrderBy(model => model.Effort, StringComparer.Ordinal))
        {
            var button = new RadioButton
            {
                GroupName = "ModelEffort",
                Content = $"{EffortLabel(model.Effort)}  ·  {(model.Free ? "Free" : Price(model.Pricing?.Output) + " / 1M out")}",
                Tag = model,
                Margin = new Thickness(4),
                Padding = new Thickness(10, 6, 10, 6),
                ToolTip = $"{model.Name} · {model.Id}",
                IsChecked = model.Id == preferredModel,
            };
            button.Checked += (_, _) =>
            {
                if (button.Tag is ModelInfo selected) SelectModel(selected);
            };
            EffortPanel.Children.Add(button);
        }
        var selectedModel = _selectedFamily.Models?.FirstOrDefault(model => model.Id == preferredModel)
            ?? _selectedFamily.Models?.FirstOrDefault();
        if (selectedModel is not null) SelectModel(selectedModel);
    }

    private void SelectModel(ModelInfo model)
    {
        _selectedModel = model;
        ModelExplanationTitle.Text = $"{model.Name} · {EffortLabel(model.Effort)}";
        ModelExplanationText.Text = $"{_selectedFamily?.Maker ?? "Not reviewed"} · {TierLabel(_selectedFamily?.Tier)}\n" +
            $"{_selectedFamily?.Summary}\n\n" +
            $"ID: {model.Id}\nContext: {model.Context ?? "Not listed"}\nPrice per 1M: {Cost(model)}\nImage support: Not listed";
        ApplyModelButton.IsEnabled = true;
        ApplyModelButton.Content = model.Free ? "Apply free model" : "Apply paid model";
        PaidModelWarning.Text = model.Free ? "" : $"Paid model · {Cost(model)}";
    }

    private static string EffortLabel(string? effort) =>
        string.IsNullOrWhiteSpace(effort) || effort == "default"
            ? "Default"
            : char.ToUpperInvariant(effort[0]) + effort[1..];

    private static string TierLabel(string? tier) => tier switch
    {
        "free" => "Free",
        "budget" => "Budget",
        "standard" => "Standard",
        "premium" => "Premium",
        "new_not_reviewed" => "New — not reviewed",
        _ => "Unclassified",
    };

    private async Task ApplyModelAsync()
    {
        if (_selectedModel is null) return;
        var paid = !_selectedModel.Free;
        if (paid)
        {
            if (MessageBox.Show($"Apply paid model {_selectedModel.Name}?\n\n{Cost(_selectedModel)}", "Confirm paid model", MessageBoxButton.YesNo, MessageBoxImage.Warning) != MessageBoxResult.Yes) return;
        }
        try
        {
            await _api.SelectModelAsync(_selectedModel.Id, confirmPaid: paid);
            _models = null;
            ShowToast("Model updated", $"Applied {_selectedModel.Name}. AI workers are restarting.");
            await RefreshAsync();
        }
        catch (Exception ex) { ShowToast("Model change failed", ex.Message, false); }
    }

    private async Task RefreshCoverageAsync()
    {
        if (!_online) return;
        try
        {
            _coverage = await _api.GetCoverageAsync();
            _lastCoverageRefresh = DateTime.UtcNow;
            RenderCoverage();
        }
        catch (Exception ex) { FooterText.Text = $"Coverage unavailable: {ex.Message}"; }
    }

    private void RenderCoverage()
    {
        if (_coverage is null) return;
        CoveragePanel.Children.Clear();
        CoveragePanel.Children.Add(Heading("Coverage areas"));
        CoveragePanel.Children.Add(Muted("Only Kentucky and Ohio are enabled by default. Unchecked unsupported areas are not supported yet; checking one queues it for a future worker rollout."));
        foreach (var region in new[] { "Northeast", "Midwest", "South", "West" })
        {
            var items = _coverage.Areas.Where(a => a.Country == "US" && a.Region == region).ToArray();
            CoveragePanel.Children.Add(CoverageGroup(region, items, "US", region));
        }
        CoveragePanel.Children.Add(CoverageGroup("Canada", _coverage.Areas.Where(a => a.Country == "CA").ToArray(), "CA", "Canada"));
    }

    private Border CoverageGroup(string title, CoverageArea[] areas, string country, string region)
    {
        var card = Card();
        var header = new DockPanel();
        var selected = areas.Count(a => a.Enabled);
        var summary = Muted($"{selected} of {areas.Length} enabled");
        DockPanel.SetDock(summary, Dock.Right);
        header.Children.Add(summary);
        var allButton = NewButton(selected == areas.Length ? "Clear all" : "Select all");
        allButton.Margin = new Thickness(12, 0, 0, 0);
        allButton.Click += async (_, _) =>
        {
            var enable = areas.Any(a => !a.Enabled);
            foreach (var area in areas.Where(a => a.Enabled != enable))
                await _api.UpdateCoverageAsync(area.Code, enable);
            await RefreshCoverageAsync();
        };
        DockPanel.SetDock(allButton, Dock.Right);
        header.Children.Add(allButton);
        header.Children.Add(Heading(title));
        card.Child = new StackPanel();
        var content = (StackPanel)card.Child;
        content.Children.Add(header);
        var grid = new UniformGrid { Columns = 4, Margin = new Thickness(0, 8, 0, 0) };
        foreach (var area in areas)
        {
            var stack = new StackPanel();
            var label = new CheckBox { Content = $"{area.Name} · {area.Abbr}", IsChecked = area.Enabled, FontWeight = FontWeights.SemiBold };
            label.Checked += async (_, _) => await UpdateAreaAsync(area, true);
            label.Unchecked += async (_, _) => await UpdateAreaAsync(area, false);
            stack.Children.Add(label);
            if (area.Counts is not null)
                stack.Children.Add(Muted($"{area.Counts.Jurisdictions:N0} jurisdictions · {area.Counts.Offices:N0} offices · {area.Counts.Verified:N0} verified"));
            else
                stack.Children.Add(Muted(area.Status));
            var border = new Border { BorderBrush = LineBrush(), BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(5), Padding = new Thickness(9), Margin = new Thickness(3), Child = stack };
            grid.Children.Add(border);
        }
        content.Children.Add(grid);
        return card;
    }

    private async Task UpdateAreaAsync(CoverageArea area, bool enabled)
    {
        if (area.Enabled == enabled) return;
        try { await _api.UpdateCoverageAsync(area.Code, enabled); await RefreshCoverageAsync(); }
        catch (Exception ex) { MessageBox.Show(ex.Message, "Could not update coverage", MessageBoxButton.OK, MessageBoxImage.Error); }
    }

    private async Task RefreshEventsAsync()
    {
        if (!_online) return;
        try
        {
            _events = await _api.GetEventsAsync(200);
            try { _activitySummary = await _api.GetActivitySummaryAsync(); } catch { _activitySummary = null; }
            RenderActivitySummary();
            _lastEventsRefresh = DateTime.UtcNow;
            ActivityGrid.ItemsSource = (_events.Events ?? []).Reverse().Select(e => new EventRow(
                EventTimes.EventTime(e.T) is DateTimeOffset time ? time.ToLocalTime().ToString("g") : "",
                e.Worker ?? "", e.Stage ?? "", e.Ok?.ToString() ?? "", e.Detail ?? e.Address ?? "")).ToArray();
        }
        catch (Exception ex) { FooterText.Text = $"Activity unavailable: {ex.Message}"; }
    }

    private async Task RefreshOverviewEventsAsync()
    {
        if (!_online) return;
        try
        {
            _overviewEvents = await _api.GetEventsAsync(40);
            RenderActivityFeed();
        }
        catch (Exception ex) { FooterText.Text = $"Activity feed unavailable: {ex.Message}"; }
    }

    private void RenderActivityFeed()
    {
        if (ActivityFeedPanel is null) return;
        var now = DateTimeOffset.UtcNow;
        var rows = (_overviewEvents?.Events ?? [])
            .Where(e => !string.IsNullOrWhiteSpace(e.Detail))
            .OrderByDescending(e => EventTimes.EventTime(e.T) ?? DateTimeOffset.MinValue)
            .Take(12);
        ActivityFeedPanel.Children.Clear();
        foreach (var e in rows)
        {
            var accent = e.Ok == true ? HealthyBrush() : e.Ok == false ? DangerBrush() : LineBrush();
            var inner = new Grid();
            inner.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(3) });
            inner.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            inner.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            inner.Children.Add(new Border { Background = accent, CornerRadius = new CornerRadius(2), Margin = new Thickness(0, 0, 8, 0) });
            var text = new TextBlock
            {
                Text = $"{FriendlyWorkerName(e.Worker)} — {e.Detail}",
                Foreground = SecondaryBrush(),
                FontSize = 12,
                TextTrimming = TextTrimming.CharacterEllipsis,
                VerticalAlignment = VerticalAlignment.Center,
                ToolTip = e.Detail,
            };
            Grid.SetColumn(text, 1);
            inner.Children.Add(text);
            var age = new TextBlock
            {
                Text = AgeText(EventTimes.EventTime(e.T), now),
                Foreground = DimBrush(),
                FontSize = 11,
                Margin = new Thickness(8, 0, 0, 0),
                VerticalAlignment = VerticalAlignment.Center,
            };
            Grid.SetColumn(age, 2);
            inner.Children.Add(age);
            ActivityFeedPanel.Children.Add(new Border
            {
                Background = PanelRaisedBrush(),
                BorderBrush = LineBrush(),
                BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(8),
                Padding = new Thickness(10, 5, 10, 5),
                Margin = new Thickness(0, 2, 0, 2),
                Child = inner,
            });
        }
    }

    private void RenderActivityBubbles()
    {
        if (ActivityBubbles is null || _status is null) return;
        var workers = _status.Workers ?? [];
        var now = DateTimeOffset.UtcNow;

        var working = workers.Count(w => w.Alive && ActivityAge(w, now) is TimeSpan age && age < TimeSpan.FromSeconds(60));
        var idle = workers.Count(w => w.Alive && !(ActivityAge(w, now) is TimeSpan active && active < TimeSpan.FromSeconds(60)));
        var waitingForMemory = workers.Count(w => string.Equals(w.Status, "blocked-by-memory", StringComparison.OrdinalIgnoreCase));
        var errors = workers.Count(w => w.CrashLooping || (w.Status?.Contains("error", StringComparison.OrdinalIgnoreCase) == true) || (w.Status?.Contains("crash", StringComparison.OrdinalIgnoreCase) == true));
        if (ActivitySummaryText is not null)
            ActivitySummaryText.Text = $"{working} working · {idle} idle · {waitingForMemory} waiting for memory · {errors} errors";

        var wanted = new List<(string Key, WorkerBubble Bubble)>();
        foreach (var worker in workers
                     .Where(w => w.Alive || w.CrashLooping)
                     .OrderBy(BubbleRank)
                     .ThenBy(w => w.Name, NaturalNameComparer.Instance))
        {
            if (!_bubbles.TryGetValue(worker.Name, out var bubble))
            {
                bubble = new WorkerBubble();
                _bubbles[worker.Name] = bubble;
            }
            bubble.Apply(worker, now);
            wanted.Add((worker.Name, bubble));
        }

        var grouped = workers.Where(w => !w.Alive && !w.CrashLooping).ToArray();
        var waiting = grouped.Where(w => string.Equals(w.Status, "blocked-by-memory", StringComparison.OrdinalIgnoreCase)).ToArray();
        var finished = grouped.Where(w => !string.Equals(w.Status, "blocked-by-memory", StringComparison.OrdinalIgnoreCase)).ToArray();
        if (waiting.Length > 0)
            wanted.Add(("#waiting", SummaryBubble("#waiting", $"{waiting.Length} {(waiting.All(w => w.Name.StartsWith("local-res-", StringComparison.OrdinalIgnoreCase)) ? "researchers" : "workers")} waiting for memory")));
        if (finished.Length > 0)
            wanted.Add(("#finished", SummaryBubble("#finished", $"{finished.Length} finished/stopped")));

        var wantedKeys = wanted.Select(item => item.Key).ToArray();
        var wantedSet = wantedKeys.ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var key in _bubbles.Keys.Where(key => !wantedSet.Contains(key)).ToArray())
        {
            ActivityBubbles.Children.Remove(_bubbles[key].Root);
            _bubbles.Remove(key);
        }
        foreach (var (key, bubble) in wanted) bubble.Root.Tag = key;
        var current = ActivityBubbles.Children.OfType<Border>().Select(b => b.Tag?.ToString() ?? "").ToArray();
        if (!current.SequenceEqual(wantedKeys, StringComparer.OrdinalIgnoreCase))
        {
            ActivityBubbles.Children.Clear();
            foreach (var (_, bubble) in wanted) ActivityBubbles.Children.Add(bubble.Root);
        }
    }

    private WorkerBubble SummaryBubble(string key, string text)
    {
        if (!_bubbles.TryGetValue(key, out var bubble))
        {
            bubble = new WorkerBubble();
            _bubbles[key] = bubble;
        }
        bubble.ApplySummary(text);
        return bubble;
    }

    private static int BubbleRank(WorkerStatus worker)
    {
        var name = worker.Name;
        if (name.StartsWith("ai-", StringComparison.OrdinalIgnoreCase) || name.Equals("judge-retro", StringComparison.OrdinalIgnoreCase)) return 0;
        if (name.StartsWith("local-res-", StringComparison.OrdinalIgnoreCase)) return 1;
        if (name is "authority-verifier" or "recheck-relabel" || string.Equals(worker.Group, "verification", StringComparison.OrdinalIgnoreCase)) return 2;
        if (name is "write-flusher" or "mirror-sync" or "seed-scan" or "pipe-trigger" or "queue-hygiene" or "profile-relink") return 3;
        return 4;
    }

    private static TimeSpan? ActivityAge(WorkerStatus worker, DateTimeOffset now)
    {
        DateTimeOffset? latest = EventTimes.EventTime(worker.LastEvent?.T);
        if (DateTimeOffset.TryParse(worker.LastHeartbeat?.At, null, System.Globalization.DateTimeStyles.RoundtripKind, out var heartbeatAt)
            && (latest is null || heartbeatAt > latest)) latest = heartbeatAt;
        return latest is DateTimeOffset at ? now - at : null;
    }

    private static string AgeText(DateTimeOffset? at, DateTimeOffset now)
    {
        if (at is not DateTimeOffset time) return "";
        var age = now - time;
        if (age < TimeSpan.Zero) age = TimeSpan.Zero;
        if (age < TimeSpan.FromMinutes(1)) return $"{(int)age.TotalSeconds}s ago";
        if (age < TimeSpan.FromHours(1)) return $"{(int)age.TotalMinutes}m ago";
        if (age < TimeSpan.FromDays(1)) return $"{(int)age.TotalHours}h ago";
        return $"{(int)age.TotalDays}d ago";
    }

    private static string FriendlyWorkerName(string? name)
    {
        if (string.IsNullOrWhiteSpace(name)) return "Server";
        if (name.StartsWith("local-res-", StringComparison.OrdinalIgnoreCase)
            && int.TryParse(name["local-res-".Length..], out var index)) return $"Researcher {index}";
        if (name.StartsWith("authverif", StringComparison.OrdinalIgnoreCase)) return "Authority verifier";
        return name switch
        {
            "write-flusher" or "flusher" => "Database writer",
            "mirror" or "mirror-sync" => "Data mirror",
            "seed-scan" or "sweep-seed" => "Office seeder",
            "permit-server" => "Server",
            "devin-llm" => "AI sessions",
            "dashboard" => "Dashboard",
            "pipe-trigger" => "Pipeline trigger",
            "authority-verifier" => "Authority verifier",
            "queue-hygiene" or "queuehyg" => "Queue cleanup",
            "profile-relink" => "Profile relink",
            "ai-extractor" => "AI extraction",
            "ai-auditor" => "AI audit",
            "recheck-relabel" => "Recheck relabel",
            "judge-retro" => "AI judge (retro)",
            _ => name,
        };
    }

    private sealed class NaturalNameComparer : IComparer<string>
    {
        public static readonly NaturalNameComparer Instance = new();
        public int Compare(string? x, string? y)
        {
            if (x is null) return y is null ? 0 : -1;
            if (y is null) return 1;
            var i = 0;
            var j = 0;
            while (i < x.Length && j < y.Length)
            {
                if (char.IsDigit(x[i]) && char.IsDigit(y[j]))
                {
                    var a = i; while (i < x.Length && char.IsDigit(x[i])) i++;
                    var b = j; while (j < y.Length && char.IsDigit(y[j])) j++;
                    var cmp = int.Parse(x[a..i]).CompareTo(int.Parse(y[b..j]));
                    if (cmp != 0) return cmp;
                }
                else
                {
                    var cmp = char.ToUpperInvariant(x[i]).CompareTo(char.ToUpperInvariant(y[j]));
                    if (cmp != 0) return cmp;
                    i++; j++;
                }
            }
            return (x.Length - i).CompareTo(y.Length - j);
        }
    }

    private sealed class WorkerBubble
    {
        private static readonly Color LineColor = (Color)ColorConverter.ConvertFromString("#2A3958");
        private static readonly Color AccentColor = (Color)ColorConverter.ConvertFromString("#FF6366F1");
        private readonly SolidColorBrush _borderBrush = new(LineColor);
        private readonly Shapes.Ellipse _dot;
        private readonly TextBlock _name;
        private readonly TextBlock _age;
        private readonly TextBlock _action;
        private string _eventKey = "";
        private bool _initialized;
        public Border Root { get; }

        public WorkerBubble()
        {
            _dot = new Shapes.Ellipse { Width = 10, Height = 10, Margin = new Thickness(0, 0, 7, 0), VerticalAlignment = VerticalAlignment.Center };
            _name = new TextBlock { FontWeight = FontWeights.SemiBold, FontSize = 12, TextTrimming = TextTrimming.CharacterEllipsis, VerticalAlignment = VerticalAlignment.Center };
            _age = new TextBlock { Foreground = DimBrush(), FontSize = 11, VerticalAlignment = VerticalAlignment.Center };
            _action = new TextBlock
            {
                Foreground = SecondaryBrush(),
                FontSize = 12,
                TextWrapping = TextWrapping.Wrap,
                TextTrimming = TextTrimming.CharacterEllipsis,
                MaxHeight = 34,
            };
            var header = new DockPanel();
            DockPanel.SetDock(_age, Dock.Right);
            header.Children.Add(_age);
            header.Children.Add(_dot);
            header.Children.Add(_name);
            var stack = new StackPanel();
            stack.Children.Add(header);
            stack.Children.Add(_action);
            Root = new Border
            {
                CornerRadius = new CornerRadius(14),
                Padding = new Thickness(12, 8, 12, 8),
                Width = 270,
                Margin = new Thickness(5),
                Background = PanelRaisedBrush(),
                BorderBrush = _borderBrush,
                BorderThickness = new Thickness(1),
                Child = stack,
            };
        }

        public void Apply(WorkerStatus worker, DateTimeOffset now)
        {
            var heartbeat = worker.LastHeartbeat;
            string? action;
            if (heartbeat?.State == "busy" && !string.IsNullOrWhiteSpace(heartbeat.Item)
                && DateTimeOffset.TryParse(heartbeat.At, null, System.Globalization.DateTimeStyles.RoundtripKind, out var heartbeatAt)
                && now - heartbeatAt < TimeSpan.FromMinutes(2))
                action = $"Working on {heartbeat.Item}";
            else action = worker.LastEvent?.Detail;
            action = string.IsNullOrWhiteSpace(action) ? "Waiting for work" : action;

            var status = worker.Status ?? "";
            var error = worker.CrashLooping || status.Contains("error", StringComparison.OrdinalIgnoreCase) || status.Contains("crash", StringComparison.OrdinalIgnoreCase);
            var age = ActivityAge(worker, now);
            _dot.Fill = error ? DangerBrush()
                : age is TimeSpan recent && recent < TimeSpan.FromSeconds(60) ? AccentBrush()
                : worker.Alive && age is TimeSpan warm && warm < TimeSpan.FromMinutes(5) ? HealthyBrush()
                : DimBrush();
            _name.Text = FriendlyWorkerName(worker.Name);
            _name.ToolTip = worker.Name;
            _age.Text = AgeText(EventTimes.EventTime(worker.LastEvent?.T), now);
            _action.Text = action;
            _action.Foreground = SecondaryBrush();
            Root.ToolTip = $"{action}\n{worker.LastEvent?.Stage ?? status} · {worker.Name}";

            var eventKey = $"{EventTimes.EventTime(worker.LastEvent?.T)?.ToUnixTimeMilliseconds()}|{worker.LastEvent?.Detail}";
            if (_initialized && eventKey != _eventKey)
                _borderBrush.BeginAnimation(SolidColorBrush.ColorProperty,
                    new ColorAnimation(AccentColor, LineColor, TimeSpan.FromMilliseconds(1500)));
            _eventKey = eventKey;
            _initialized = true;
        }

        public void ApplySummary(string text)
        {
            _dot.Fill = DimBrush();
            _name.Text = "";
            _age.Text = "";
            _action.Text = text;
            _action.Foreground = DimBrush();
            Root.ToolTip = text;
            _initialized = true;
        }
    }

    private void RenderOverview()
    {
        if (_status is null) return;
        var memory = _status.Memory;
        var total = Math.Max(1, memory?.TotalGb ?? 32);
        AvailableBar!.Maximum = total;
        AvailableBar.Value = Math.Clamp(memory?.AvailableGb ?? 0, 0, total);
        AvailableText!.Text = $"{memory?.AvailableGb ?? 0:0.0} GB available of {total:0.0} GB";
        CommitBar!.Maximum = total;
        CommitBar.Value = Math.Clamp(memory?.CommitHeadroomGb ?? 0, 0, total);
        CommitText!.Text = $"{memory?.CommitHeadroomGb ?? 0:0.0} GB commit headroom · {memory?.CommitUsedGb ?? 0:0.0} / {memory?.CommitLimitGb ?? 0:0.0} GB committed";
        DrawSparkline(memory?.History ?? []);
        var vp = _status.VerificationProgress;
        ProgressText!.Text = vp is null
            ? "Verification progress is not available yet."
            : $"{vp.Jurisdictions?.AllVerified ?? 0:N0} fully verified · {vp.Jurisdictions?.SomeVerified ?? 0:N0} partly verified · {vp.Jurisdictions?.NoneVerified ?? 0:N0} not verified · {vp.Jurisdictions?.NoOffices ?? 0:N0} no offices\n" +
              $"{vp.Offices?.StaffVerified ?? 0:N0} of {vp.Offices?.Total ?? 0:N0} offices verified · {vp.Offices?.NeedsVerification ?? 0:N0} need verification · {vp.Promotions?.Last24h ?? 0:N0} promotions in 24h · ETA {vp.Eta?.Hours ?? 0:N0} h";
        RenderActivityBubbles();
    }

    private void DrawSparkline(MemoryHistory[] history)
    {
        SparklineLine!.Points.Clear();
        var points = history.Where(h => h.T > DateTimeOffset.UtcNow.AddMinutes(-30).ToUnixTimeMilliseconds() && h.AvailableGb.HasValue).ToArray();
        if (points.Length < 2) return;
        var width = Math.Max(10, Sparkline!.ActualWidth);
        var height = Math.Max(10, Sparkline.ActualHeight);
        var values = points.Select(p => p.AvailableGb!.Value).ToArray();
        var min = Math.Min(0, values.Min());
        var max = Math.Max(1, values.Max());
        for (var i = 0; i < points.Length; i++)
        {
            var x = (width - 4) * i / (points.Length - 1) + 2;
            var y = height - 4 - (height - 8) * (values[i] - min) / Math.Max(1, max - min);
            SparklineLine!.Points.Add(new Point(x, y));
        }
    }

    private void RenderWorkers()
    {
        if (_status is null) return;
        var workers = _status.Workers ?? [];
        var incoming = workers.Select(worker => worker.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var existing = _workerRows.ToDictionary(row => row.Name, StringComparer.OrdinalIgnoreCase);
        foreach (var worker in workers)
        {
            if (existing.TryGetValue(worker.Name, out var row))
            {
                row.Apply(worker);
                if (ReferenceEquals(WorkersGrid.SelectedItem, row)) _selectedWorker = worker;
            }
            else _workerRows.Add(new WorkerRow(worker));
        }
        for (var i = _workerRows.Count - 1; i >= 0; i--)
        {
            if (!incoming.Contains(_workerRows[i].Name))
            {
                if (ReferenceEquals(WorkersGrid.SelectedItem, _workerRows[i])) _selectedWorker = null;
                _workerRows.RemoveAt(i);
            }
        }
    }

    private async Task WorkerActionAsync(string action)
    {
        if (_selectedWorker is null) return;
        try
        {
            await _api.SetWorkerAsync(_selectedWorker.Name, action);
            ShowToast($"Worker {action} requested", _selectedWorker.Name);
            await RefreshAsync();
        }
        catch (Exception ex) { ShowToast("Worker action failed", ex.Message, false); }
    }

    private async Task SetVerificationAsync(bool enabled)
    {
        try
        {
            await _api.SetVerificationAsync(enabled);
            ShowToast("Verification updated", enabled ? "Verification is on." : "Verification is off.");
            await RefreshAsync();
        }
        catch (Exception ex) { ShowToast("Verification update failed", ex.Message, false); await RefreshAsync(); }
    }

    private async Task RunActionAsync(Func<CancellationToken, Task<ApiResult>> action)
    {
        try
        {
            await action(CancellationToken.None);
            ShowToast("Action completed", "Controller accepted the request.");
            await RefreshAsync();
        }
        catch (Exception ex) { ShowToast("Action failed", ex.Message, false); }
    }

    private async Task RunButtonAsync(Button button, string pendingText, Func<Task> action)
    {
        var old = button.Content;
        button.IsEnabled = false;
        button.Content = pendingText;
        try { await action(); }
        catch (Exception ex) { ShowToast("Action failed", ex.Message, false); }
        finally { button.Content = old; button.IsEnabled = true; }
    }

    private async Task EnsureServerAsync()
    {
        try
        {
            using var pipe = new NamedPipeClientStream(".", "CCS-Permit-Server-Host", PipeDirection.Out);
            pipe.Connect(800);
            using var writer = new StreamWriter(pipe, Encoding.UTF8, leaveOpen: true);
            writer.WriteLine("ENSURE");
        }
        catch
        {
            try
            {
                var host = Path.Combine(AppContext.BaseDirectory, "CCS Permit Server Host.exe");
                if (File.Exists(host)) Process.Start(new ProcessStartInfo(host, "--ensure") { UseShellExecute = true });
            }
            catch (Exception ex) { OfflineDetail.Text = $"Could not start the Host: {ex.Message}"; }
        }
        for (var i = 0; i < 15; i++)
        {
            await Task.Delay(1000);
            await RefreshAsync();
            if (_online) return;
        }
    }

    private async void StartServer_Click(object sender, RoutedEventArgs e) =>
        await RunButtonAsync(StartServerButton, "Starting…", EnsureServerAsync);

    private async void OnSelectionChanged(object sender, SelectionChangedEventArgs e)
    {
        if (e.Source != MainTabs) return;
        if (SystemParameters.ClientAreaAnimation)
        {
            MainTabs.Opacity = 0.82;
            MainTabs.BeginAnimation(OpacityProperty, new DoubleAnimation(0.82, 1, TimeSpan.FromMilliseconds(180))
            {
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut },
            });
        }
        if (!_online) return;
        await RefreshVisibleTabAsync(force: true);
    }

    private void OnWindowSizeChanged(object sender, SizeChangedEventArgs e) => UpdateResponsiveLayout();

    private void UpdateResponsiveLayout()
    {
        if (!IsInitialized || ActualWidth <= 0) return;
        var compact = ActualWidth < 1100;
        foreach (var item in MainTabs.Items.OfType<TabItem>())
        {
            item.Width = compact ? 58 : 176;
            if (item.Header is StackPanel header && header.Children.Count > 1)
            {
                ((TextBlock)header.Children[1]).Visibility = compact ? Visibility.Collapsed : Visibility.Visible;
                header.HorizontalAlignment = compact ? HorizontalAlignment.Center : HorizontalAlignment.Left;
            }
        }
        if (OverviewPanel.ActualWidth <= 0) return;
        var columns = ActualWidth >= 1600 ? 3 : ActualWidth >= 1100 ? 2 : 1;
        var cardWidth = Math.Max(220, (OverviewPanel.ActualWidth - 20 * (columns - 1)) / columns);
        foreach (var card in _overviewCards) card.Width = cardWidth;
        if (ActivityCard is not null) ActivityCard.Width = OverviewPanel.ActualWidth;
        var workerWidths = ActualWidth < 1100 ? new[] { true, false, true, false, true, false, false } : null;
        for (var i = 0; i < WorkersGrid.Columns.Count; i++)
            WorkersGrid.Columns[i].Visibility = workerWidths is null || i >= workerWidths.Length || workerWidths[i] ? Visibility.Visible : Visibility.Collapsed;
        if (ActualWidth < 1300 && ActivityGrid.Columns.Count >= 5)
        {
            ActivityGrid.Columns[0].Visibility = Visibility.Visible;
            ActivityGrid.Columns[1].Visibility = Visibility.Visible;
            ActivityGrid.Columns[2].Visibility = Visibility.Visible;
            ActivityGrid.Columns[3].Visibility = Visibility.Collapsed;
            ActivityGrid.Columns[4].Visibility = Visibility.Visible;
            ActivityGrid.Columns[4].Width = new DataGridLength(1, DataGridLengthUnitType.Star);
        }
        else if (ActivityGrid.Columns.Count >= 5)
        {
            foreach (var column in ActivityGrid.Columns) column.Visibility = Visibility.Visible;
            ActivityGrid.Columns[4].Width = new DataGridLength(540);
        }
    }

    private void ApplyMicaBackdrop()
    {
        try
        {
            var handle = new WindowInteropHelper(this).Handle;
            var enabled = 1;
            var mica = 2;
            DwmSetWindowAttribute(handle, 20, ref enabled, sizeof(int));
            _ = DwmSetWindowAttribute(handle, 38, ref mica, sizeof(int));
        }
        catch (DllNotFoundException) { Background = Brush("#0F172A"); }
        catch (EntryPointNotFoundException) { Background = Brush("#0F172A"); }
    }

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int valueSize);

    private void MinimizeWindow(object sender, RoutedEventArgs e) => WindowState = WindowState.Minimized;
    private void ToggleMaximize(object sender, RoutedEventArgs e) =>
        WindowState = WindowState == WindowState.Maximized ? WindowState.Normal : WindowState.Maximized;
    private void CloseWindow(object sender, RoutedEventArgs e) => Close();

    private void UpdatePolling()
    {
        if (!IsVisible || WindowState == WindowState.Minimized)
        {
            _pollTimer.Stop();
            return;
        }
        if (!_pollTimer.IsEnabled)
        {
            _pollTimer.Start();
            _ = RefreshAsync();
        }
    }

    private async Task CaptureScreenshotsAsync()
    {
        if (_screenshotDone || App.ScreenshotDirectory is null) return;
        _screenshotDone = true;
        Directory.CreateDirectory(App.ScreenshotDirectory);
        var names = new[] { "overview", "workers", "ai-model", "coverage", "activity", "settings" };
        for (var i = 0; i < MainTabs.Items.Count; i++)
        {
            MainTabs.SelectedIndex = i;
            await RefreshVisibleTabAsync(force: true);
            await Dispatcher.InvokeAsync(() => UpdateLayout(), DispatcherPriority.Render);
            await Task.Delay(250);
            SaveScreenshot(Path.Combine(App.ScreenshotDirectory, names[i] + ".png"));
        }
        if (!_online)
        {
            OfflineOverlay.Visibility = Visibility.Visible;
            await Dispatcher.InvokeAsync(() => UpdateLayout(), DispatcherPriority.Render);
            SaveScreenshot(Path.Combine(App.ScreenshotDirectory, "offline.png"));
        }
        Application.Current.Shutdown();
    }

    private void SaveScreenshot(string path)
    {
        var width = Math.Max(1, (int)Math.Ceiling(ActualWidth * App.ScreenshotScale));
        var height = Math.Max(1, (int)Math.Ceiling(ActualHeight * App.ScreenshotScale));
        var dpi = 96 * App.ScreenshotScale;
        var bitmap = new RenderTargetBitmap(width, height, dpi, dpi, PixelFormats.Pbgra32);
        bitmap.Render(this);
        var encoder = new PngBitmapEncoder();
        encoder.Frames.Add(BitmapFrame.Create(bitmap));
        using var stream = File.Create(path);
        encoder.Save(stream);
    }

    private static CardBorder Card()
    {
        var card = new CardBorder
        {
            Background = Brush("#B31E293B"),
            BorderBrush = Brush("#66334155"),
            BorderThickness = new Thickness(1),
            CornerRadius = new CornerRadius(12),
            Padding = new Thickness(15),
            Margin = new Thickness(0, 0, 0, 12),
            Effect = (System.Windows.Media.Effects.DropShadowEffect)Application.Current.FindResource("CardShadow"),
            Child = new StackPanel(),
        };
        return AttachCardMotion(card);
    }

    private static CardBorder AttachCardMotion(CardBorder card)
    {
        var transform = new TranslateTransform();
        card.RenderTransform = transform;
        if (SystemParameters.ClientAreaAnimation)
        {
            card.MouseEnter += (_, _) => transform.BeginAnimation(TranslateTransform.YProperty,
                new DoubleAnimation(-2, TimeSpan.FromMilliseconds(140)) { EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut } });
            card.MouseLeave += (_, _) => transform.BeginAnimation(TranslateTransform.YProperty,
                new DoubleAnimation(0, TimeSpan.FromMilliseconds(140)) { EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut } });
        }
        return card;
    }

    private static Brush LineBrush() => Brush("#2A3958");

    private static TextBlock Heading(string text) => new()
    {
        Text = text,
        FontSize = 17,
        FontWeight = FontWeights.SemiBold,
        Margin = new Thickness(0, 2, 0, 8),
    };

    private static TextBlock Muted(string text) => new()
    {
        Text = text,
        Foreground = DimBrush(),
        FontSize = 12,
        TextWrapping = TextWrapping.Wrap,
    };

    private static Button NewButton(string text) => new() { Content = text, MinWidth = 90 };

    private static void AddAction(Panel panel, string label, Func<Task> action)
    {
        var button = NewButton(label);
        button.Click += async (_, _) =>
        {
            button.IsEnabled = false;
            button.Content = "Working…";
            try { await action(); }
            finally { button.Content = label; button.IsEnabled = true; }
        };
        panel.Children.Add(button);
    }

    private static void AddColumn(DataGrid grid, string header, string binding, double width, string? tooltip = null, string? format = null) =>
        grid.Columns.Add(new DataGridTextColumn
        {
            Header = tooltip is null ? header : new TextBlock { Text = header, ToolTip = tooltip },
            Binding = new Binding(binding) { StringFormat = format },
            Width = new DataGridLength(width),
        });

    private static string Cost(ModelInfo? model)
    {
        if (model is null) return "Price details unavailable";
        if (model.Free) return "Free";
        return $"{Price(model.Pricing?.Input)} input · {Price(model.Pricing?.CachedInput)} cached · {Price(model.Pricing?.Output)} output per 1M tokens";
    }

    private static string Price(decimal? value) => value is null ? "—" : $"${value:0.####}";
    private sealed class ModelFamilyOption
    {
        public ModelFamilyOption(ModelFamily family)
        {
            Family = family;
            TierKey = family.Tier ?? "new_not_reviewed";
        }
        public ModelFamily Family { get; }
        public string TierKey { get; }
        public string TierLabel => MainWindow.TierLabel(TierKey);
        public string Label
        {
            get
            {
                var output = Family.Models.Select(model => model.Pricing?.Output).Where(value => value.HasValue).Select(value => value!.Value).DefaultIfEmpty().Min();
                var price = Family.Models.Any(model => model.Free) ? "Free" : output == 0 ? "Price varies" : $"${output:0.####} out";
                return $"{Family.Name} · {price}";
            }
        }
    }
    private static Brush Brush(string color) => new SolidColorBrush((Color)ColorConverter.ConvertFromString(color));
    private static Brush DimBrush() => Brush("#FF94A3B8");
    private static Brush AccentBrush() => Brush("#FF6366F1");
    private static Brush HealthyBrush() => Brush("#FF14B8A6");
    private static Brush WarnBrush() => Brush("#FFF59E0B");
    private static Brush DangerBrush() => Brush("#FFF43F5E");
    private static Brush PausedBrush() => Brush("#FF64748B");
    private static Brush PanelRaisedBrush() => Brush("#CC263449");
    private static Brush SecondaryBrush() =>
        Application.Current.TryFindResource("SecondaryBrush") as Brush ?? Brush("#FFC9D4E3");

    private sealed class ModelRow(string family, ModelInfo model)
    {
        public string FamilyName { get; } = family;
        public string Name { get; } = model.Name;
        public string Id { get; } = model.Id;
        public string Context { get; } = model.Context is null ? "—" : model.Context + " context";
        public string Input { get; } = model.Free ? "Free" : Price(model.Pricing?.Input);
        public string Cached { get; } = model.Free ? "Free" : Price(model.Pricing?.CachedInput);
        public string Output { get; } = model.Free ? "Free" : Price(model.Pricing?.Output);
        public bool Free { get; } = model.Free;
    }

    private sealed class WorkerRow : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler? PropertyChanged;
        public string Name { get; }
        public string Group { get; private set; } = "";
        public string Status { get; private set; } = "";
        public string Pid { get; private set; } = "—";
        public string RssMb { get; private set; } = "—";
        public string Restarts { get; private set; } = "0";
        public string LastEvent { get; private set; } = "";
        public WorkerStatus Source { get; private set; }

        public WorkerRow(WorkerStatus source)
        {
            Name = source.Name;
            Source = source;
            Apply(source);
        }

        public void Apply(WorkerStatus source)
        {
            Source = source;
            Group = source.Group ?? "";
            Status = source.Status ?? "";
            Pid = source.Pid?.ToString() ?? "—";
            RssMb = source.RssMb?.ToString("0") ?? "—";
            Restarts = source.Restarts?.ToString() ?? "0";
            LastEvent = source.LastEvent?.Detail ?? source.CrashError ?? "";
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(string.Empty));
        }
    }
    private sealed record EventRow(string Time, string Worker, string Stage, string Ok, string Detail);

    private sealed class CardBorder : Border
    {
        public UIElementCollection Children => ((StackPanel)Child).Children;
    }
}
