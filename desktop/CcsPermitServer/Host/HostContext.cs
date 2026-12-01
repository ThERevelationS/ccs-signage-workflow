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
    private Settings _settings = Settings.Load();
    private readonly ApiClient _api;
    private readonly NotifyIcon _tray;
    private readonly System.Windows.Forms.Timer _timer;
    private readonly ToolStripMenuItem _statusItem;
    private readonly ToolStripMenuItem _startItem;
    private readonly ToolStripMenuItem _pauseItem;
    private readonly ToolStripMenuItem _resumeItem;
    private readonly ToolStripMenuItem _stopItem;
    private readonly ToolStripMenuItem _restartItem;
    private readonly ToolStripMenuItem _verificationItem;
    private readonly string _pipeName;
    private readonly CancellationTokenSource _pipeStop = new();
    private readonly Queue<DateTime> _restartTimes = new();
    private readonly HashSet<string> _crashLoops = new(StringComparer.OrdinalIgnoreCase);
    private Process? _controller;
    private DateTime? _restartAt;
    private DateTime? _healthySince;
    private DateTime? _stoppedSince;
    private long? _lastMismatch;
    private DateTime? _apiUnresponsiveSince;
    private DateTime? _watchdogKilledAt;
    private int _restartIndex;
    private int _polling;
    private int _restarting;
    private bool _online;
    private bool _watchdogTriggered;
    private bool _awake;
    private bool _restartPaused;
    private bool _hasBeenOnline;
    private bool _disposed;

    [DllImport("kernel32.dll")]
    private static extern uint SetThreadExecutionState(uint flags);

    public HostContext(string pipeName, bool restartOnStartup = false)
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
        _restartItem = new ToolStripMenuItem("Restart server");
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
        menu.Items.Add(_restartItem);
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
        _restartItem.Click += async (_, _) => await RestartControllerAsync();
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
        if (restartOnStartup) _ = RestartControllerAsync();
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
            _settings = Settings.Load();
            ControllerStatus? status = null;
            try
            {
                var health = await _api.GetHealthAsync();
                _online = true;
                _hasBeenOnline = true;
                _apiUnresponsiveSince = null;
                _watchdogTriggered = false;
                _watchdogKilledAt = null;
                _healthySince ??= DateTime.UtcNow;
                if (DateTime.UtcNow - _healthySince > TimeSpan.FromMinutes(5))
                {
                    _restartIndex = 0;
                    _restartTimes.Clear();
                    _restartPaused = false;
                }
                try
                {
                    status = await _api.GetStatusAsync();
                    ObserveHealth(status, health);
                }
                catch (Exception statusError)
                {
                    LogHost($"Controller /status poll failed; watchdog unchanged: {statusError.Message}");
                }
            }
            catch (Exception ex)
            {
                if (!IsHealthTransportFailure(ex))
                {
                    LogHost($"Controller /health response failed without transport error; watchdog unchanged: {ex.Message}");
                    return;
                }
                var wasOnline = _online;
                _online = false;
                _healthySince = null;
                UpdateKeepAwake(ReadControlState());
                if (IsLockProcessAlive()) _apiUnresponsiveSince ??= DateTime.UtcNow;
                else if (_restartAt is null) _apiUnresponsiveSince = null;
                using (var controller = GetLockedController())
                {
                    if (controller is not null && _apiUnresponsiveSince is DateTime unresponsiveSince &&
                        DateTime.UtcNow - unresponsiveSince >= TimeSpan.FromSeconds(45) && !_watchdogTriggered)
                    {
                        try
                        {
                            controller.Kill(entireProcessTree: false);
                            _watchdogTriggered = true;
                            _watchdogKilledAt = DateTime.UtcNow;
                            LogHost($"Watchdog terminated unresponsive controller pid {controller.Id} after {(DateTime.UtcNow - unresponsiveSince).TotalSeconds:0}s: {ex.Message}");
                            Notify("Permit server not responding", "The controller API failed for 45 seconds. Restarting the controller; workers are left for controller recovery.");
                        }
                        catch (Exception killError) { LogHost($"Watchdog could not terminate controller pid {controller.Id}: {killError.Message}"); }
                    }
                }
                if (_restartAt is DateTime restartAt && DateTime.UtcNow >= restartAt)
                {
                    _restartAt = null;
                    await StartControllerAsync(supervisedRestart: true);
                }
                else if (_restartAt is null && !_restartPaused && !IsLockProcessAlive() &&
                         !(_watchdogKilledAt is DateTime killedAt && DateTime.UtcNow - killedAt < TimeSpan.FromSeconds(3)))
                {
                    _apiUnresponsiveSince = null;
                    _watchdogKilledAt = null;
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
        var want = _settings.KeepAwakeWhileRunning && state is not null and not "stopped";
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

    private Process? GetLockedController()
    {
        try
        {
            var path = Path.Combine(_settings.RepoPath, ".audit-work", "permit-server.lock");
            using var doc = JsonDocument.Parse(File.ReadAllText(path));
            if (!doc.RootElement.TryGetProperty("pid", out var value)) return null;
            var pid = value.GetInt32();
            if (!doc.RootElement.TryGetProperty("at", out var at) || !DateTime.TryParse(at.GetString(), out var lockedAt)) return null;
            var process = Process.GetProcessById(pid);
            var executableName = Path.GetFileName(process.MainModule?.FileName);
            if (process.HasExited ||
                !string.Equals(executableName, "node.exe", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(executableName, "CCS Permit Worker.exe", StringComparison.OrdinalIgnoreCase))
            {
                process.Dispose();
                return null;
            }
            if (Math.Abs((process.StartTime.ToUniversalTime() - lockedAt.ToUniversalTime()).TotalSeconds) > 60)
            {
                process.Dispose();
                return null;
            }
            return process;
        }
        catch { return null; }
    }

    private bool IsLockProcessAlive()
    {
        using var process = GetLockedController();
        return process is not null;
    }

    private static bool IsHealthTransportFailure(Exception exception) =>
        exception is TaskCanceledException ||
        exception is HttpRequestException { StatusCode: null };

    private void LogHost(string message)
    {
        try
        {
            var directory = Path.Combine(Settings.DirectoryPath, "logs");
            Directory.CreateDirectory(directory);
            File.AppendAllText(Path.Combine(directory, "host.log"), $"{DateTime.UtcNow:O} {message}{Environment.NewLine}");
        }
        catch { }
    }

    private async Task RestartControllerAsync()
    {
        if (Interlocked.Exchange(ref _restarting, 1) != 0 || _disposed) return;
        try
        {
            Notify("CCS Permit Server", "Restarting permit server…");
            LogHost("Restart requested.");
            string? priorState = null;
            try { priorState = (await _api.GetStatusAsync()).State; }
            catch (Exception ex) { LogHost($"Restart: could not read prior state: {ex.Message}"); }

            try { await _api.StopAsync(); }
            catch (Exception ex) { LogHost($"Restart: /stop request failed: {ex.Message}"); }

            var stoppedDeadline = DateTime.UtcNow.AddSeconds(90);
            while (DateTime.UtcNow < stoppedDeadline)
            {
                ControllerStatus? status = null;
                try { status = await _api.GetStatusAsync(); }
                catch { break; }
                if (!(status.Workers ?? []).Any(worker => worker.Alive && !string.Equals(worker.Group, "dashboard", StringComparison.OrdinalIgnoreCase)))
                    break;
                await Task.Delay(2000);
            }

            using (var controller = GetLockedController())
            {
                if (controller is not null)
                {
                    LogHost($"Restart: killing controller process tree pid {controller.Id}.");
                    try
                    {
                        using var taskkill = Process.Start(new ProcessStartInfo("taskkill", $"/PID {controller.Id} /T /F")
                        {
                            UseShellExecute = false,
                            CreateNoWindow = true,
                        });
                        taskkill?.WaitForExit(15000);
                    }
                    catch (Exception ex) { LogHost($"Restart: taskkill failed for pid {controller.Id}: {ex.Message}"); }
                    var exitDeadline = DateTime.UtcNow.AddSeconds(15);
                    while (!controller.HasExited && DateTime.UtcNow < exitDeadline) await Task.Delay(500);
                    if (!controller.HasExited) LogHost($"Restart: controller pid {controller.Id} did not exit within 15s.");
                }
            }
            if (IsLockProcessAlive())
            {
                LogHost("Restart aborted: the locked controller is still alive.");
                Notify("Permit server restart failed", "The existing controller is still running; check host.log before retrying.");
                return;
            }

            _restartPaused = false;
            _restartTimes.Clear();
            _restartIndex = 0;
            _restartAt = null;
            _apiUnresponsiveSince = null;
            _online = false;
            await StartControllerAsync(supervisedRestart: false, force: true);

            var healthDeadline = DateTime.UtcNow.AddSeconds(60);
            var healthy = false;
            while (DateTime.UtcNow < healthDeadline)
            {
                try { await _api.GetHealthAsync(); healthy = true; break; }
                catch { await Task.Delay(2000); }
            }
            if (!healthy)
            {
                LogHost("Restart: controller did not answer /health within 60s.");
                Notify("Permit server restart failed", "The controller did not come back within a minute. Check permit-server.err.log.");
                return;
            }
            if (priorState == "running")
            {
                try { await _api.StartAsync(); }
                catch (Exception ex) { LogHost($"Restart: /start request failed: {ex.Message}"); }
            }
            LogHost("Restart: controller restarted.");
            Notify("CCS Permit Server", "Permit server restarted.");
            await PollAsync();
        }
        finally { Interlocked.Exchange(ref _restarting, 0); }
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
            var runtime = WorkerRuntimeManager.Ensure(_settings.NodePath);
            if (runtime.Warning is null)
                LogHost($"Using named worker runtime {runtime.ExecutablePath} ({runtime.Version}, {runtime.Size} bytes). The copied executable is no longer Authenticode-signed; expected after its version-resource update.");
            else
            {
                LogHost($"Named worker runtime unavailable: {runtime.Warning}");
                Notify("Named worker runtime unavailable", runtime.Warning);
            }
            var psi = new ProcessStartInfo
            {
                FileName = "cmd.exe",
                Arguments = $"/d /s /c \"\"{runtime.ExecutablePath}\" \"scripts/permit-server.mjs\" >> \".audit-work\\permit-server.out.log\" 2>> \".audit-work\\permit-server.err.log\"\"",
                WorkingDirectory = repo,
                UseShellExecute = false,
                CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden,
            };
            psi.Environment["PERMIT_AUTO_LOGIN"] = "1";
            psi.Environment["PERMIT_WORKER_RUNTIME_PATH"] = runtime.ExecutablePath;
            psi.Environment["PERMIT_WORKER_RUNTIME_WARNING"] = runtime.Warning ?? "";
            var process = new Process { StartInfo = psi, EnableRaisingEvents = true };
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
                else if (message == "RESTART") _ = RestartControllerAsync();
            }
            catch (ObjectDisposedException) { return; }
            catch (OperationCanceledException) { return; }
            catch (IOException) { try { await Task.Delay(250, cancellationToken); } catch (OperationCanceledException) { return; } }
        }
    }

    private void Notify(string title, string message)
    {
        if (_disposed) return;
        if (title.Contains("crash loop", StringComparison.OrdinalIgnoreCase) && !_settings.AlertCrashLoops) return;
        if (title.Contains("memory guard", StringComparison.OrdinalIgnoreCase) && !_settings.AlertMemoryGuard) return;
        if (title.Contains("stopped", StringComparison.OrdinalIgnoreCase) && !_settings.AlertLongStop) return;
        if (title.Contains("model mismatch", StringComparison.OrdinalIgnoreCase) && !_settings.AlertModelMismatch) return;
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
