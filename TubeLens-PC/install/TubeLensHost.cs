// SPDX-License-Identifier: GPL-3.0-only
using System;
using System.Diagnostics;
using System.IO;
using System.Threading;

// WinExe entry point for the packaged Windows native messaging host.
// Preserve the browser's binary length-prefixed protocol without a command shell.
internal static class TubeLensHost
{
    // Flush every chunk. Waiting for a full stream buffer would block short requests.
    private static void Relay(Stream source, Stream target)
    {
        byte[] buffer = new byte[16384];
        int count;
        while ((count = source.Read(buffer, 0, buffer.Length)) > 0)
        {
            target.Write(buffer, 0, count);
            target.Flush();
        }
    }

    private static int Main(string[] args)
    {
        try
        {
            string dir = AppDomain.CurrentDomain.BaseDirectory;
            bool firefox = new DirectoryInfo(dir).Name == "firefox";
            int index = firefox ? 1 : 0;
            string caller = firefox ? "tubelens@extension.invalid" :
                "chrome-extension://lhihngininnhkoioglgmgdkkaonffomb/";
            if (args.Length <= index || args[index] != caller) return 1;

            var start = new ProcessStartInfo(Path.Combine(dir, ".portable-node.exe"));
            start.WorkingDirectory = dir;
            start.Arguments = (firefox ? "host.mjs " : "launch.mjs ") + caller;
            start.UseShellExecute = false;
            start.CreateNoWindow = true;
            start.RedirectStandardInput = true;
            start.RedirectStandardOutput = true;
            start.EnvironmentVariables.Remove("NODE_OPTIONS");
            start.EnvironmentVariables.Remove("NODE_PATH");
            using (var child = Process.Start(start))
            {
                var input = child.StandardInput.BaseStream;
                ThreadPool.QueueUserWorkItem(delegate {
                    try
                    {
                        using (input) Relay(Console.OpenStandardInput(), input);
                    }
                    catch (IOException) { }
                    catch (ObjectDisposedException) { }
                });
                try
                {
                    Relay(child.StandardOutput.BaseStream, Console.OpenStandardOutput());
                }
                finally
                {
                    if (!child.WaitForExit(2000)) child.Kill();
                }
                return child.ExitCode;
            }
        }
        catch (Exception) { return 1; }
    }
}
