using System.Collections;
using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Data;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Shapes = System.Windows.Shapes;
using System.Windows.Markup;
using System.Windows.Threading;
using CcsPermitServer.Core;

namespace CcsPermitServer.App;

public partial class MainWindow : Window
{
    private readonly Settings _settings = Settings.Load();
    private readonly ApiClient _api;
    private readonly DispatcherTimer _pollTimer;
    private readonly List<ModelRow> _allModels = [];
    private readonly ObservableCollection<WorkerRow> _workerRows = [];
    private ControllerStatus? _status;
    private ModelCatalog? _models;
    private CoverageResponse? _coverage;
    private EventsResponse? _events;
    private WorkerStatus? _selectedWorker;
    private ModelRow? _selectedModel;
    private bool _online;
    private bool _refreshing;
    private bool _screenshotDone;
    private DateTime _lastCoverageRefresh;
    private DateTime _lastEventsRefresh;

    public MainWindow()
    {
        InitializeComponent();
        _api = new ApiClient(App.ApiBaseUrlOverride ?? _settings.ApiBaseUrl);
        BuildOverview();
        BuildWorkers();
        BuildModels();
        BuildCoverage();
        BuildActivity();
        _pollTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(3) };
        _pollTimer.Tick += async (_, _) => await RefreshAsync();
        StateChanged += (_, _) => UpdatePolling();
        IsVisibleChanged += (_, _) => UpdatePolling();
        Loaded += async (_, _) =>
        {
            UpdatePolling();
            await RefreshAsync();
            if (App.ScreenshotMode) await CaptureScreenshotsAsync();
        };
        Closed += (_, _) => { _pollTimer.Stop(); _api.Dispose(); };
    }

    private void BuildOverview()
    {
        var controls = Card();
        var actions = new WrapPanel();
        AddAction(actions, "Start", async () => await RunActionAsync(_api.StartAsync));
        AddAction(actions, "Pause", async () => await RunActionAsync(_api.PauseAsync));
        AddAction(actions, "Resume", async () => await RunActionAsync(_api.ResumeAsync));
        AddAction(actions, "Stop workers", async () => await RunActionAsync(_api.StopAsync));
        var verification = new CheckBox { Content = "Verification mode", Margin = new Thickness(12, 9, 4, 4), VerticalAlignment = VerticalAlignment.Center };
        verification.Checked += VerificationChecked;
        verification.Unchecked += VerificationUnchecked;
        actions.Children.Add(verification);
        controls.Children.Add(actions);
        OverviewPanel.Children.Add(controls);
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

        var progress = Card();
        progress.Children.Add(Heading("Verification progress"));
        ProgressText = new TextBlock { FontSize = 15, Margin = new Thickness(0, 4, 0, 2) };
        progress.Children.Add(ProgressText);
        OverviewPanel.Children.Add(progress);
    }

    private CheckBox? VerificationToggle { get; set; }
    private ProgressBar? AvailableBar { get; set; }
    private ProgressBar? CommitBar { get; set; }
    private TextBlock? AvailableText { get; set; }
    private TextBlock? CommitText { get; set; }
    private TextBlock? ProgressText { get; set; }
    private Canvas? Sparkline { get; set; }
    private Shapes.Polyline? SparklineLine { get; set; }

    private void BuildWorkers()
    {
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
        AddColumn(WorkersGrid, "PID", nameof(WorkerRow.Pid), 80);
        AddColumn(WorkersGrid, "RSS MB", nameof(WorkerRow.RssMb), 80);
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
        WorkersPanel.Children.Add(card);
    }

    private DataGrid WorkersGrid { get; set; } = null!;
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
        refresh.Click += async (_, _) => await RefreshModelsAsync(force: true);
        DockPanel.SetDock(refresh, Dock.Right);
        searchRow.Children.Add(refresh);
        ModelSearch = new TextBox { MinWidth = 250, Margin = new Thickness(0, 0, 10, 0), ToolTip = "Search model name, ID, or family" };
        ModelSearch.TextChanged += (_, _) => FilterModels();
        searchRow.Children.Add(ModelSearch);
        card.Children.Add(searchRow);

        ModelsGrid = new DataGrid { Height = 530, AutoGenerateColumns = false, IsReadOnly = true, SelectionMode = DataGridSelectionMode.Single };
        AddColumn(ModelsGrid, "Family", nameof(ModelRow.FamilyName), 155);
        AddColumn(ModelsGrid, "Name", nameof(ModelRow.Name), 220);
        AddColumn(ModelsGrid, "ID", nameof(ModelRow.Id), 210);
        AddColumn(ModelsGrid, "Context", nameof(ModelRow.Context), 115);
        AddColumn(ModelsGrid, "Input / 1M", nameof(ModelRow.Input), 105);
        AddColumn(ModelsGrid, "Cached / 1M", nameof(ModelRow.Cached), 110);
        AddColumn(ModelsGrid, "Output / 1M", nameof(ModelRow.Output), 105);
        ModelsGrid.GroupStyle.Add(new GroupStyle
        {
            HeaderTemplate = (DataTemplate)XamlReader.Parse(
                "<DataTemplate xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation'><TextBlock Text='{Binding Name}' FontWeight='Bold' Foreground='#E6EDF7' Margin='4,8,0,3'/></DataTemplate>"),
        });
        VirtualizingPanel.SetIsVirtualizingWhenGrouping(ModelsGrid, true);
        ModelsGrid.SelectionChanged += (_, _) =>
        {
            _selectedModel = ModelsGrid.SelectedItem as ModelRow;
            ApplyModelButton.Content = _selectedModel is null ? "Choose a model" : _selectedModel.Free ? "Use free model" : "Confirm paid model";
            PaidModelWarning.Text = _selectedModel is { Free: false } row
                ? $"Paid model: {row.Name} · {row.Input} input · {row.Cached} cached · {row.Output} output per 1M tokens."
                : "";
        };
        card.Children.Add(ModelsGrid);
        var footer = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 8, 0, 0) };
        ApplyModelButton = NewButton("Choose a model");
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
    private TextBox ModelSearch { get; set; } = null!;
    private DataGrid ModelsGrid { get; set; } = null!;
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
        var card = Card();
        card.Children.Add(Heading("Recent activity"));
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

    private async Task RefreshAsync()
    {
        if (_refreshing) return;
        _refreshing = true;
        try
        {
            _status = await _api.GetStatusAsync();
            _online = true;
            OfflineOverlay.Visibility = Visibility.Collapsed;
            RenderStatus();
            await RefreshVisibleTabAsync();
        }
        catch (Exception ex)
        {
            _online = false;
            StateText.Text = "Offline";
            StateChip.Background = DangerBrush();
            ModelSummary.Text = "";
            OfflineOverlay.Visibility = Visibility.Visible;
            OfflineDetail.Text = $"{_settings.ApiBaseUrl} — {ex.Message}";
            FooterText.Text = "Controller unreachable";
        }
        finally { _refreshing = false; }
    }

    private void RenderStatus()
    {
        if (_status is null) return;
        StateText.Text = _status.State ?? "Unknown";
        StateChip.Background = _status.State switch
        {
            "running" => AccentBrush(),
            "paused" => WarnBrush(),
            _ => PanelRaisedBrush(),
        };
        ModelSummary.Text = $"{_status.AiModelName ?? _status.AiModel}  ·  {_status.AiModel}";
        FooterText.Text = $"API {_settings.ApiBaseUrl}  ·  guard level {_status.Guard?.Level ?? 0}";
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
        if (MainTabs.SelectedIndex == 2)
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
    }

    private async Task RefreshModelsAsync(bool force = false)
    {
        if (!_online) return;
        try
        {
            _models = force ? await _api.RefreshModelsAsync() : await _api.GetModelsAsync();
            _allModels.Clear();
            foreach (var family in _models.Families ?? [])
            foreach (var model in family.Models ?? [])
                _allModels.Add(new ModelRow(family.Name, model));
            CurrentModelText!.Text = _models.CurrentDetail?.Name ?? _status?.AiModelName ?? _models.Current;
            CurrentModelDetail!.Text = $"{_models.Current} · {Cost(_models.CurrentDetail)}";
            FilterModels();
        }
        catch (Exception ex) { FooterText.Text = $"Model list unavailable: {ex.Message}"; }
    }

    private void FilterModels()
    {
        if (ModelsGrid is null) return;
        var q = ModelSearch.Text.Trim();
        var filtered = _allModels.Where(m =>
            string.IsNullOrWhiteSpace(q) ||
            m.Name.Contains(q, StringComparison.OrdinalIgnoreCase) ||
            m.Id.Contains(q, StringComparison.OrdinalIgnoreCase) ||
            m.FamilyName.Contains(q, StringComparison.OrdinalIgnoreCase)).ToArray();
        var view = new ListCollectionView(filtered.ToList());
        view.GroupDescriptions.Add(new PropertyGroupDescription(nameof(ModelRow.FamilyName)));
        ModelsGrid.ItemsSource = view;
        if (_models is null) return;
        var currentId = _models.Current;
        ModelsGrid.SelectedItem = filtered.FirstOrDefault(m => m.Id == currentId) ?? filtered.FirstOrDefault();
    }

    private async Task ApplyModelAsync()
    {
        if (_selectedModel is null) return;
        var paid = !_selectedModel.Free;
        if (paid)
        {
            var price = $"{_selectedModel.Input} input · {_selectedModel.Cached} cached · {_selectedModel.Output} output per 1M tokens";
            if (MessageBox.Show($"Apply paid model {_selectedModel.Name}?\n\n{price}", "Confirm paid model", MessageBoxButton.YesNo, MessageBoxImage.Warning) != MessageBoxResult.Yes) return;
        }
        try
        {
            await _api.SelectModelAsync(_selectedModel.Id, confirmPaid: paid);
            _models = null;
            await RefreshAsync();
        }
        catch (Exception ex) { MessageBox.Show(ex.Message, "Could not change model", MessageBoxButton.OK, MessageBoxImage.Error); }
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
            _lastEventsRefresh = DateTime.UtcNow;
            ActivityGrid.ItemsSource = (_events.Events ?? []).Reverse().Select(e => new EventRow(
                e.T is long time ? DateTimeOffset.FromUnixTimeMilliseconds(time).ToLocalTime().ToString("g") : "",
                e.Worker ?? "", e.Stage ?? "", e.Ok?.ToString() ?? "", e.Detail ?? e.Address ?? "")).ToArray();
        }
        catch (Exception ex) { FooterText.Text = $"Activity unavailable: {ex.Message}"; }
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
            await RefreshAsync();
        }
        catch (Exception ex) { MessageBox.Show(ex.Message, "Worker action failed", MessageBoxButton.OK, MessageBoxImage.Warning); }
    }

    private async Task SetVerificationAsync(bool enabled)
    {
        try { await _api.SetVerificationAsync(enabled); await RefreshAsync(); }
        catch (Exception ex) { FooterText.Text = ex.Message; }
    }

    private async Task RunActionAsync(Func<CancellationToken, Task<ApiResult>> action)
    {
        try { await action(CancellationToken.None); await RefreshAsync(); }
        catch (Exception ex) { FooterText.Text = ex.Message; }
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

    private void StartServer_Click(object sender, RoutedEventArgs e) => _ = EnsureServerAsync();

    private async void OnSelectionChanged(object sender, SelectionChangedEventArgs e)
    {
        if (e.Source != MainTabs || !_online) return;
        await RefreshVisibleTabAsync(force: true);
    }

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
        var names = new[] { "overview", "workers", "ai-model", "coverage", "activity" };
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
        var width = Math.Max(1, (int)Math.Ceiling(ActualWidth));
        var height = Math.Max(1, (int)Math.Ceiling(ActualHeight));
        var bitmap = new RenderTargetBitmap(width, height, 96, 96, PixelFormats.Pbgra32);
        bitmap.Render(this);
        var encoder = new PngBitmapEncoder();
        encoder.Frames.Add(BitmapFrame.Create(bitmap));
        using var stream = File.Create(path);
        encoder.Save(stream);
    }

    private static CardBorder Card() => new()
    {
        Background = Brush("#141C30"),
        BorderBrush = Brush("#2A3958"),
        BorderThickness = new Thickness(1),
        CornerRadius = new CornerRadius(7),
        Padding = new Thickness(15),
        Margin = new Thickness(0, 0, 0, 12),
        Child = new StackPanel(),
    };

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

    private static void AddAction(Panel panel, string label, Action action)
    {
        var button = NewButton(label);
        button.Click += (_, _) => action();
        panel.Children.Add(button);
    }

    private static void AddColumn(DataGrid grid, string header, string binding, double width) =>
        grid.Columns.Add(new DataGridTextColumn { Header = header, Binding = new Binding(binding), Width = new DataGridLength(width) });

    private static string Cost(ModelInfo? model)
    {
        if (model is null) return "Price details unavailable";
        if (model.Free) return "Free";
        return $"{Price(model.Pricing?.Input)} input · {Price(model.Pricing?.CachedInput)} cached · {Price(model.Pricing?.Output)} output per 1M tokens";
    }

    private static string Price(decimal? value) => value is null ? "—" : $"${value:0.####}";
    private static Brush Brush(string color) => new SolidColorBrush((Color)ColorConverter.ConvertFromString(color));
    private static Brush DimBrush() => Brush("#91A0B8");
    private static Brush AccentBrush() => Brush("#44D7A8");
    private static Brush WarnBrush() => Brush("#D09B2D");
    private static Brush DangerBrush() => Brush("#8D3A42");
    private static Brush PanelRaisedBrush() => Brush("#1A2540");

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
