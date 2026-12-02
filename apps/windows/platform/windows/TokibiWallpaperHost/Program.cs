using System.Windows.Forms;

namespace TokibiWallpaperHost;

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        ApplicationConfiguration.Initialize();

        var protocol = new JsonLineProtocol();
        using var sessionLock = new Mutex(true, @"Local\TokibiDesktop.WallpaperHost", out var firstInstance);
        if (!firstInstance)
        {
            protocol.Fail(1, "host_already_running");
            return;
        }
        using var window = new WallpaperWindow(protocol);
        window.Shown += (_, _) => protocol.Start(command =>
        {
            try
            {
                window.BeginInvoke(new Action(() => _ = window.HandleCommandAsync(command)));
            }
            catch (InvalidOperationException)
            {
                protocol.Fail(command.Id, "host_closing");
            }
        });
        Application.Run(window);
    }
}
