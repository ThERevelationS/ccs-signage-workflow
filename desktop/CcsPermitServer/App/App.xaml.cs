using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Threading;
using System.Windows;
using System.Globalization;

namespace CcsPermitServer.App;

public partial class App : Application
{
    private const string MutexName = "Local\\CCS-Permit-Server-App";
    private const string PipeName = "CCS-Permit-Server-App";
    private Mutex? _mutex;
    private CancellationTokenSource? _pipeStop;
    private bool _ownsMutex;

    public static string? ScreenshotDirectory { get; private set; }
    public static string? ApiBaseUrlOverride { get; private set; }
    public static Size? ScreenshotSize { get; private set; }
    public static double ScreenshotScale { get; private set; } = 1;
    public static bool ScreenshotMode => ScreenshotDirectory is not null;

    protected override void OnStartup(StartupEventArgs e)
    {
        ParseArguments(e.Args);
        if (!ScreenshotMode)
        {
            _mutex = new Mutex(initiallyOwned: true, MutexName, out _ownsMutex);
            if (!_ownsMutex)
            {
                SignalExistingApp();
                Shutdown();
                return;
            }
        }

        base.OnStartup(e);
        var window = new MainWindow();
        MainWindow = window;
        window.Show();
        if (!ScreenshotMode)
        {
            _pipeStop = new CancellationTokenSource();
            _ = PipeLoopAsync(window, _pipeStop.Token);
        }
    }

    protected override void OnExit(ExitEventArgs e)
    {
        _pipeStop?.Cancel();
        if (_ownsMutex)
        {
            try { _mutex?.ReleaseMutex(); } catch (ApplicationException) { }
        }
        _mutex?.Dispose();
        base.OnExit(e);
    }

    private static void ParseArguments(string[] args)
    {
        for (var i = 0; i < args.Length; i++)
        {
            if (args[i].Equals("--screenshots", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                ScreenshotDirectory = Path.GetFullPath(args[++i]);
            else if (args[i].Equals("--api-base-url", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                ApiBaseUrlOverride = args[++i];
            else if (args[i].Equals("--size", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
            {
                var parts = args[++i].Split('x', 'X');
                if (parts.Length == 2 &&
                    double.TryParse(parts[0], NumberStyles.Float, CultureInfo.InvariantCulture, out var width) &&
                    double.TryParse(parts[1], NumberStyles.Float, CultureInfo.InvariantCulture, out var height))
                    ScreenshotSize = new Size(width, height);
            }
            else if (args[i].Equals("--scale", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length &&
                     double.TryParse(args[++i], NumberStyles.Float, CultureInfo.InvariantCulture, out var scale) && scale > 0 && scale <= 3)
                ScreenshotScale = scale;
        }
    }

    private static void SignalExistingApp()
    {
        for (var attempt = 0; attempt < 3; attempt++)
        {
            try
            {
                using var pipe = new NamedPipeClientStream(".", PipeName, PipeDirection.Out);
                pipe.Connect(800);
                using var writer = new StreamWriter(pipe, Encoding.UTF8, leaveOpen: true);
                writer.WriteLine("FOCUS");
                return;
            }
            catch (TimeoutException) { }
            catch (IOException) { }
        }
    }

    private static async Task PipeLoopAsync(MainWindow window, CancellationToken cancellationToken)
    {
        while (!cancellationToken.IsCancellationRequested)
        {
            try
            {
                await using var pipe = new NamedPipeServerStream(PipeName, PipeDirection.In, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous);
                await pipe.WaitForConnectionAsync(cancellationToken);
                using var reader = new StreamReader(pipe, Encoding.UTF8, leaveOpen: true);
                if (await reader.ReadLineAsync(cancellationToken) == "FOCUS")
                {
                    await window.Dispatcher.InvokeAsync(() =>
                    {
                        if (window.WindowState == WindowState.Minimized) window.WindowState = WindowState.Normal;
                        window.Show();
                        window.Activate();
                    });
                }
            }
            catch (OperationCanceledException) { return; }
            catch (IOException) { await Task.Delay(200, cancellationToken).ContinueWith(_ => { }); }
        }
    }
}
