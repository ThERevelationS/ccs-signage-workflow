using System.Diagnostics;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Windows.Forms;
using CcsPermitServer.Core;

namespace CcsPermitServer.Host;

internal sealed class HostContext : ApplicationContext
{
    private const uint EsContinuous = 0x80000000;
    private const uint EsSystemRequired = 0x00000001;
    private const uint EsAwayModeRequired = 0x00000040;
    private readonly Settings _settings = Settings.Load();
    private readonly ApiClient _api;
    private readonly NotifyIcon _tray;
    private readonly System.Windows.Forms.Timer _timer;
    private readonly ToolStripMenuItem _statusItem;
    private readonly ToolStripMenuItem _startItem;
    private readonly ToolStripMenuItem _pauseItem;
    private readonly ToolStripMenuItem _resumeItem;
    private readonly ToolStripMenuItem _stopItem;
    private readonly ToolStripMenuItem _verificationItem;
    private readonly string _pipeName;
    private readonly CancellationTokenSource _pipeStop = new();
    private readonly Queue<DateTime> _restartTimes = new();
    private readonly HashSet<string> _crashLoops = new(StringComparer.OrdinalIgnoreCase);
    private readonly object _logLock = new();
    private Process? _controller;
    private DateTime? _restartAt;
    private DateTime? _healthySince;
    private DateTime? _stoppedSince;
    private long? _lastMismatch;
    private int _restartIndex;
    private int _polling;
    private bool _online;
    private bool _awake;
    private bool _restartPaused;
    private bool _hasBeenOnline;
    private bool _disposed;

    [DllImport("kernel32.dll")]
    private static extern uint SetThreadExecutionState(uint flags);

    public HostContext(string pipeName)
    {
        _pipeName = pipeName;
        _settings.Save();
        _api = new ApiClient(_settings.ApiBaseUrl);

        var menu = new ContextMenuStrip();
        _statusItem = new ToolStripMenuItem("Server: checking…") { Enabled = false };
        _startItem = new ToolStripMenuItem("Start server");
        _pauseItem = new ToolStripMenuItem("Pause");
        _resumeItem = new ToolStripMenuItem("Resume");
        _stopItem = new ToolStripMenuItem("Stop workers");
        _verificationItem = new ToolStripMenuItem("Verification mode") { CheckOnClick = false };
        var openApp = new ToolStripMenuItem("Open CCS Permit Server");
        var exit = new ToolStripMenuItem("Exit host (server keeps running)");
        menu.Items.Add(_statusItem);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(openApp);
        menu.Items.Add(_startItem);
        menu.Items.Add(_pauseItem);
        menu.Items.Add(_resumeItem);
        menu.Items.Add(_stopItem);
        menu.Items.Add(_verificationItem);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(exit);

        _startItem.Click += async (_, _) =>
        {
            if (_online) await RunActionAsync("Start", _api.StartAsync);
            else await StartControllerAsync(supervisedRestart: false, force: true);
        };
        _pauseItem.Click += async (_, _) => await RunActionAsync("Pause", _api.PauseAsync);
        _resumeItem.Click += async (_, _) => await RunActionAsync("Resume", _api.ResumeAsync);
        _stopItem.Click += async (_, _) => await RunActionAsync("Stop", _api.StopAsync);
        _verificationItem.Click += async (_, _) =>
        {
            try
            {
                var status = await _api.GetStatusAsync();
                await _api.SetVerificationAsync(!status.Verification);
                await PollAsync();
            }
            catch (Exception ex) { Notify("CCS Permit Server", ex.Message); }
        };
        openApp.Click += (_, _) => OpenApp();
        exit.Click += (_, _) => ExitHost();

        _tray = new NotifyIcon
        {
            Icon = LoadIcon(),
            Text = "CCS Permit Server",
            ContextMenuStrip = menu,
            Visible = true,
        };
        _tray.DoubleClick += (_, _) => OpenApp();
        menu.Opening += async (_, _) => await PollAsync();

        _timer = new System.Windows.Forms.Timer { Interval = 10000 };
        _timer.Tick += async (_, _) => await PollAsync();
        _timer.Start();
        _ = PipeLoopAsync(_pipeStop.Token);
        _ = PollAsync();
    }

    private static Icon LoadIcon()
    {
        var file = Path.Combine(AppContext.BaseDirectory, "CcsPermitServer.ico");
        try { if (File.Exists(file)) return new Icon(file); } catch (ArgumentException) { }
        return SystemIcons.Application;
    }

    private async Task RunActionAsync(string name, Func<CancellationToken, Task<ApiResult>> action)
    {
        try
        {
            await action(CancellationToken.None);
            Notify("CCS Permit Server", $"{name} request sent.");
            await PollAsync();
        }
        catch (Exception ex) { Notify("CCS Permit Server", ex.Message); }
    }

    private async Task PollAsync()
    {
        if (Interlocked.Exchange(ref _polling, 1) != 0 || _disposed) return;
        try
        {
            ControllerStatus? status = null;
            try
            {
                status = await _api.GetStatusAsync();
                var health = await _api.GetHealthAsync();
                _online = true;
                _hasBeenOnline = true;
                _healthySince ??= DateTime.UtcNow;
                if (DateTime.UtcNow - _healthySince > TimeSpan.FromMinutes(5))
                {
                    _restartIndex = 0;
                    _restartTimes.Clear();
                    _restartPaused = false;
                }
                ObserveHealth(status, health);
            }
            catch
            {
                var wasOnline = _online;
                _online = false;
                _healthySince = null;
                UpdateKeepAwake(ReadControlState());
                if (_restartAt is DateTime restartAt && DateTime.UtcNow >= restartAt)
                {
                    _restartAt = null;
                    await StartControllerAsync(supervisedRestart: true);
                }
                else if (_restartAt is null && !_restartPaused && !IsLockProcessAlive())
                {
                    if (wasOnline || _hasBeenOnline) ScheduleRestart();
                    else await StartControllerAsync(supervisedRestart: false);
                }
            }

            if (status is not null)
            {
                UpdateKeepAwake(status.State);
                UpdateStoppedTimer(status.State, status.UpdatedAt);
                UpdateTray(status);
            }
            else
            {
                _statusItem.Text = "Server: offline";
                _startItem.Enabled = true;
                _pauseItem.Enabled = _resumeItem.Enabled = _stopItem.Enabled = _verificationItem.Enabled = false;
                _tray.Text = "CCS Permit Server — offline";
            }
        }
        finally { Interlocked.Exchange(ref _polling, 0); }
    }

    private void ObserveHealth(ControllerStatus status, HealthResponse health)
    {
        foreach (var name in health.CrashLooping ?? [])
        {
            if (_crashLoops.Add(name)) Notify("Worker crash loop", $"{name} has been quarantined. Open the app for details.");
        }
        foreach (var worker in status.Workers ?? [])
        {
            if (!worker.CrashLooping) _crashLoops.Remove(worker.Name);
        }
        var guardLevel = status.Guard?.Level ?? 0;
        if (guardLevel >= 2) NotifyOnceGuard(guardLevel);
        else _lastGuardLevel = guardLevel;
        if (status.DevinModelMismatch is { T: long timestamp } mismatch && timestamp > (_lastMismatch ?? 0))
        {
            _lastMismatch = timestamp;
            Notify("AI model mismatch", mismatch.Detail ?? "A Devin session resolved to a different model.");
        }
    }

    private int _lastGuardLevel;
    private void NotifyOnceGuard(int level)
    {
        if (level <= _lastGuardLevel) return;
        _lastGuardLevel = level;
        Notify("Permit server memory guard", $"Memory guard entered level {level}.");
    }

    private void UpdateStoppedTimer(string? state, string? updatedAt)
    {
        if (state == "stopped")
        {
            if (_stoppedSince is null)
            {
                _stoppedSince = DateTime.TryParse(updatedAt, out var changedAt)
                    ? changedAt.ToUniversalTime()
                    : DateTime.UtcNow;
            }
            if (DateTime.UtcNow - _stoppedSince >= TimeSpan.FromHours(1))
            {
                Notify("Permit server stopped", "The controller has been stopped for more than one hour.");
                _stoppedSince = DateTime.UtcNow;
            }
        }
        else _stoppedSince = null;
    }

    private void UpdateTray(ControllerStatus status)
    {
        var state = status.State ?? "unknown";
        _statusItem.Text = $"Server: {state} · verification {(status.Verification ? "ON" : "OFF")}";
        _startItem.Enabled = state == "stopped";
        _pauseItem.Enabled = state == "running";
        _resumeItem.Enabled = state == "paused";
        _stopItem.Enabled = state != "stopped";
        _verificationItem.Enabled = true;
        _verificationItem.Checked = status.Verification;
        _tray.Text = $"CCS Permit Server — {state}";
    }

    private void ScheduleRestart()
    {
        _restartIndex = Math.Min(_restartIndex + 1, 2);
        _restartAt = DateTime.UtcNow.AddSeconds(new[] { 5, 15, 60 }[_restartIndex - 1]);
    }

    private void UpdateKeepAwake(string? state)
    {
        var want = state is not null and not "stopped";
        if (want == _awake) return;
        SetThreadExecutionState(want
            ? EsContinuous | EsSystemRequired | EsAwayModeRequired
            : EsContinuous);
        _awake = want;
    }

    private string? ReadControlState()
    {
        try
        {
            using var document = JsonDocument.Parse(File.ReadAllText(Path.Combine(_settings.RepoPath, ".audit-work", "server-control.json")));
            return document.RootElement.TryGetProperty("state", out var value) ? value.GetString() : null;
        }
        catch { return null; }
    }

    private bool IsLockProcessAlive()
    {
        try
        {
            var path = Path.Combine(_settings.RepoPath, ".audit-work", "permit-server.lock");
            using var doc = JsonDocument.Parse(File.ReadAllText(path));
            if (!doc.RootElement.TryGetProperty("pid", out var value)) return false;
            var pid = value.GetInt32();
            using var process = Process.GetProcessById(pid);
            return !process.HasExited;
        }
        catch { return false; }
    }

    private async Task StartControllerAsync(bool supervisedRestart, bool force = false)
    {
        if (_online || IsLockProcessAlive()) return;
        if (force)
        {
            _restartPaused = false;
            _restartTimes.Clear();
            _restartIndex = 0;
            _restartAt = null;
        }
        if (_restartPaused) return;
        var repo = _settings.RepoPath;
        var script = Path.Combine(repo, "scripts", "permit-server.mjs");
        if (!Directory.Exists(repo) || !File.Exists(script))
        {
            Notify("Permit server not started", $"Repository not found: {repo}");
            return;
        }

        if (supervisedRestart)
        {
            _restartTimes.Enqueue(DateTime.UtcNow);
            while (_restartTimes.Count > 0 && DateTime.UtcNow - _restartTimes.Peek() > TimeSpan.FromMinutes(10)) _restartTimes.Dequeue();
            if (_restartTimes.Count > 5)
            {
                _restartAt = null;
                _restartPaused = true;
                Notify("Controller restart paused", "More than five restarts occurred in ten minutes. Check permit-server.err.log.");
                return;
            }
        }

        try
        {
            var audit = Path.Combine(repo, ".audit-work");
            Directory.CreateDirectory(audit);
            var psi = new ProcessStartInfo
            {
                FileName = _settings.NodePath,
                WorkingDirectory = repo,
                UseShellExecute = false,
                CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
            };
            psi.ArgumentList.Add("scripts/permit-server.mjs");
            psi.Environment["PERMIT_AUTO_LOGIN"] = "1";
            var process = new Process { StartInfo = psi, EnableRaisingEvents = true };
            process.OutputDataReceived += (_, e) => AppendLog(Path.Combine(audit, "permit-server.out.log"), e.Data);
            process.ErrorDataReceived += (_, e) => AppendLog(Path.Combine(audit, "permit-server.err.log"), e.Data);
            process.Exited += (_, _) =>
            {
                if (_disposed) return;
                _healthySince = null;
                _restartIndex = Math.Min(_restartIndex + 1, 2);
                _restartAt = DateTime.UtcNow.AddSeconds(new[] { 5, 15, 60 }[_restartIndex - 1]);
            };
            if (!process.Start())
            {
                process.Dispose();
                Notify("Permit server not started", "Windows did not start the Node controller.");
                return;
            }
            process.BeginOutputReadLine();
            process.BeginErrorReadLine();
            _controller = process;
        }
        catch (Exception ex)
        {
            _restartIndex = Math.Min(_restartIndex + 1, 2);
            _restartAt = DateTime.UtcNow.AddSeconds(new[] { 5, 15, 60 }[_restartIndex - 1]);
            Notify("Permit server not started", ex.Message);
        }
        await Task.CompletedTask;
    }

    private void AppendLog(string path, string? line)
    {
        if (line is null) return;
        try
        {
            lock (_logLock) File.AppendAllText(path, line + Environment.NewLine, Encoding.UTF8);
        }
        catch { }
    }

    private void OpenApp()
    {
        try
        {
            var app = Path.Combine(AppContext.BaseDirectory, "CCS Permit Server.exe");
            if (File.Exists(app)) Process.Start(new ProcessStartInfo(app) { UseShellExecute = true });
            else Notify("CCS Permit Server", "The App executable is not installed beside the Host.");
        }
        catch (Exception ex) { Notify("CCS Permit Server", ex.Message); }
    }

    private async Task PipeLoopAsync(CancellationToken cancellationToken)
    {
        while (!_disposed && !cancellationToken.IsCancellationRequested)
        {
            try
            {
                await using var pipe = new NamedPipeServerStream(_pipeName, PipeDirection.In, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous);
                await pipe.WaitForConnectionAsync(cancellationToken);
                using var reader = new StreamReader(pipe, Encoding.UTF8, leaveOpen: true);
                var message = await reader.ReadLineAsync();
                if (message == "ENSURE") _ = StartControllerAsync(supervisedRestart: false, force: true);
            }
            catch (ObjectDisposedException) { return; }
            catch (OperationCanceledException) { return; }
            catch (IOException) { try { await Task.Delay(250, cancellationToken); } catch (OperationCanceledException) { return; } }
        }
    }

    private void Notify(string title, string message)
    {
        if (_disposed) return;
        try
        {
            _tray.BalloonTipTitle = title;
            _tray.BalloonTipText = message.Length > 240 ? message[..240] : message;
            _tray.BalloonTipIcon = ToolTipIcon.Warning;
            _tray.ShowBalloonTip(5000);
        }
        catch { }
    }

    private void ExitHost()
    {
        _disposed = true;
        _pipeStop.Cancel();
        _timer.Stop();
        UpdateKeepAwake("stopped");
        _tray.Visible = false;
        _tray.Dispose();
        _api.Dispose();
        _controller?.Dispose();
        ExitThread();
    }

    protected override void ExitThreadCore()
    {
        if (!_disposed) ExitHost();
        base.ExitThreadCore();
    }
}
