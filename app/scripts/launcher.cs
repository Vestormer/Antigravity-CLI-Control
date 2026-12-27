using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;

[assembly: AssemblyTitle("Antigravity CLI Control Cyberpunk")]
[assembly: AssemblyDescription("Antigravity CLI Control Cyberpunk")]
[assembly: AssemblyProduct("Antigravity CLI Control Cyberpunk")]
[assembly: AssemblyCompany("Vestormer")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace AntigravityLauncher
{
    internal static class Program
    {
        private const string AppTitle = "Antigravity CLI Control Cyberpunk";
        private const uint MB_OK = 0x00000000;
        private const uint MB_ICONERROR = 0x00000010;

        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern int MessageBoxW(IntPtr hWnd, string text, string caption, uint type);

        [STAThread]
        private static int Main(string[] args)
        {
            string exePath = Assembly.GetExecutingAssembly().Location;
            string exeDir = Path.GetDirectoryName(exePath);
            if (string.IsNullOrEmpty(exeDir))
            {
                ShowError("Cannot determine launcher directory.");
                return 1;
            }

            string appDir = ResolveAppDir(exeDir);
            if (string.IsNullOrEmpty(appDir))
            {
                ShowError("Cannot locate app folder next to launcher.");
                return 1;
            }

            bool forceSetup = false;
            bool forceUninstall = false;
            bool forceLaunch = false;
            bool silent = false;

            if (args != null)
            {
                for (int i = 0; i < args.Length; i++)
                {
                    string a = args[i];
                    if (string.IsNullOrEmpty(a))
                    {
                        continue;
                    }

                    if (EqualsIgnoreCase(a, "--setup") ||
                        EqualsIgnoreCase(a, "/setup") ||
                        EqualsIgnoreCase(a, "--install") ||
                        EqualsIgnoreCase(a, "/install"))
                    {
                        forceSetup = true;
                    }
                    else if (EqualsIgnoreCase(a, "--uninstall") ||
                             EqualsIgnoreCase(a, "/uninstall"))
                    {
                        forceUninstall = true;
                    }
                    else if (EqualsIgnoreCase(a, "--launch") ||
                             EqualsIgnoreCase(a, "/launch"))
                    {
                        forceLaunch = true;
                    }
                    else if (EqualsIgnoreCase(a, "--silent") ||
                             EqualsIgnoreCase(a, "/silent"))
                    {
                        silent = true;
                        forceLaunch = true;
                    }
                }
            }

            try
            {
                if (forceSetup || forceUninstall)
                {
                    return StartInstaller(appDir, forceUninstall);
                }

                string installedMarker = Path.Combine(appDir, ".installed");
                if (forceLaunch || File.Exists(installedMarker))
                {
                    return StartControlApp(appDir, silent);
                }

                return StartInstaller(appDir, false);
            }
            catch (Exception ex)
            {
                ShowError("Failed to start application:\n" + ex.Message);
                return 1;
            }
        }

        private static string ResolveAppDir(string exeDir)
        {
            string nestedApp = Path.Combine(exeDir, "app");
            if (Directory.Exists(nestedApp) && HasAppFiles(nestedApp))
            {
                return nestedApp;
            }

            if (HasAppFiles(exeDir))
            {
                return exeDir;
            }

            return null;
        }

        private static bool HasAppFiles(string dir)
        {
            string vbs = Path.Combine(dir, "launch-control.vbs");
            string installPs1 = Path.Combine(dir, Path.Combine("scripts", "install.ps1"));
            return File.Exists(vbs) || File.Exists(installPs1);
        }

        private static int StartInstaller(string appDir, bool uninstall)
        {
            string installPs1 = Path.Combine(appDir, Path.Combine("scripts", "install.ps1"));
            if (!File.Exists(installPs1))
            {
                ShowError("Cannot locate installer script:\n" + installPs1);
                return 1;
            }

            string psArgs = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -STA -File \"" + installPs1 + "\"";
            if (uninstall)
            {
                psArgs += " -Uninstall";
            }

            ProcessStartInfo psi = new ProcessStartInfo();
            psi.FileName = "powershell.exe";
            psi.Arguments = psArgs;
            psi.WorkingDirectory = appDir;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;

            Process.Start(psi);
            return 0;
        }

        private static int StartControlApp(string appDir, bool silent)
        {
            string vbs = Path.Combine(appDir, "launch-control.vbs");
            if (!File.Exists(vbs))
            {
                ShowError("Cannot locate launch script:\n" + vbs);
                return 1;
            }

            string wscriptArgs = "\"" + vbs + "\"";
            if (silent)
            {
                wscriptArgs += " --silent";
            }

            ProcessStartInfo psi = new ProcessStartInfo();
            psi.FileName = "wscript.exe";
            psi.Arguments = wscriptArgs;
            psi.WorkingDirectory = appDir;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;

            Process.Start(psi);
            return 0;
        }

        private static bool EqualsIgnoreCase(string a, string b)
        {
            return string.Equals(a, b, StringComparison.OrdinalIgnoreCase);
        }

        private static void ShowError(string message)
        {
            MessageBoxW(IntPtr.Zero, message, AppTitle, MB_OK | MB_ICONERROR);
        }
    }
}
