using System.IO.Pipes;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace CcsPermitServer.Host;

internal static class Program
{
    private const string MutexName = "Local\\CCS-Permit-Server-Host";
    private const string PipeName = "CCS-Permit-Server-Host";

    [STAThread]
    private static void Main(string[] args)
    {
        var restart = args.Contains("--restart", StringComparer.OrdinalIgnoreCase);
        using var mutex = new Mutex(initiallyOwned: true, MutexName, out var created);
        if (!created)
        {
            SignalExistingHost(restart ? "RESTART" : args.Contains("--ensure", StringComparer.OrdinalIgnoreCase) ? "ENSURE" : "PING");
            return;
        }

        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new HostContext(PipeName, restartOnStartup: restart));
    }

    private static void SignalExistingHost(string message)
    {
        try
        {
            using var pipe = new NamedPipeClientStream(".", PipeName, PipeDirection.Out);
            pipe.Connect(1200);
            using var writer = new StreamWriter(pipe, Encoding.UTF8, leaveOpen: true);
            writer.WriteLine(message);
        }
        catch (TimeoutException) { }
        catch (IOException) { }
    }
}
