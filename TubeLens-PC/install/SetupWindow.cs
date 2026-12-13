// SPDX-License-Identifier: GPL-3.0-only
using System;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyVersion("0.1.3.0")]
[assembly: AssemblyFileVersion("0.1.3.0")]

internal sealed class SetupWindow : Form
{
    private sealed class Browser
    {
        public readonly string Id;
        public readonly string Label;
        public readonly string Page;
        public readonly bool Experimental;

        public Browser(string line)
        {
            var fields = line.Split('\t');
            Id = fields[0];
            Experimental = fields[3] == "1";
            Label = fields[1] + (Experimental ? Tr(" (experimental)", " (실험적 지원)") : "");
            Page = fields[2];
        }

        public override string ToString() { return Label; }
    }

    private static readonly bool Korean = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "ko";
    private readonly string bundle = AppDomain.CurrentDomain.BaseDirectory;
    private readonly ComboBox browserPicker = new ComboBox();
    private readonly TextBox instructions = new TextBox();
    private readonly TextBox extensionPath = new TextBox();
    private readonly Label status = new Label();
    private readonly FlowLayoutPanel actions = new FlowLayoutPanel();

    [STAThread]
    private static void Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new SetupWindow());
    }

    private static string Tr(string en, string ko) { return Korean ? ko : en; }

    private SetupWindow()
    {
        Text = Tr("TubeLens Setup", "TubeLens 설치");
        Icon = System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        ClientSize = new Size(626, 400);
        MinimumSize = new Size(590, 410);
        StartPosition = FormStartPosition.CenterScreen;
        Font = SystemFonts.MessageBoxFont;
        AutoScaleMode = AutoScaleMode.Font;

        var layout = new TableLayoutPanel();
        layout.ColumnCount = 1;
        layout.RowCount = 7;
        layout.Dock = DockStyle.Fill;
        layout.Padding = new Padding(20);
        for (var i = 0; i < layout.RowCount; i++)
            layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles[4] = new RowStyle(SizeType.Percent, 100);
        Controls.Add(layout);

        var browserLabel = new Label();
        browserLabel.AutoSize = true;
        browserLabel.Text = Tr("Browser", "브라우저");
        layout.Controls.Add(browserLabel);

        browserPicker.AccessibleName = browserLabel.Text;
        browserPicker.DropDownStyle = ComboBoxStyle.DropDownList;
        browserPicker.Dock = DockStyle.Top;
        browserPicker.Margin = new Padding(3, 3, 3, 14);
        browserPicker.SelectedIndexChanged += delegate { RefreshGuidance(); };
        layout.Controls.Add(browserPicker);

        actions.AutoSize = true;
        actions.Dock = DockStyle.Top;
        actions.Enabled = false;
        AddButton(actions, Tr("Register or update", "등록 또는 업데이트"), async delegate { await Apply("install"); });
        AddButton(actions, Tr("Check registration", "등록 상태 확인"), async delegate { await Apply("check"); });
        AddButton(actions, Tr("Remove registration", "등록 제거"), async delegate { await Apply("remove"); });
        layout.Controls.Add(actions);

        status.Text = Tr("Reading installer package…", "설치본을 확인하는 중…");
        status.AutoSize = true;
        status.MaximumSize = new Size(555, 0);
        status.Margin = new Padding(3, 8, 3, 12);
        layout.Controls.Add(status);

        instructions.AccessibleName = Tr("Extension loading instructions", "확장 프로그램 로드 방법");
        instructions.ReadOnly = true;
        instructions.Multiline = true;
        instructions.ScrollBars = ScrollBars.Vertical;
        instructions.Dock = DockStyle.Fill;
        layout.Controls.Add(instructions);

        extensionPath.AccessibleName = Tr("Extension path", "확장 프로그램 경로");
        extensionPath.ReadOnly = true;
        extensionPath.Dock = DockStyle.Top;
        extensionPath.Margin = new Padding(3, 10, 3, 4);
        layout.Controls.Add(extensionPath);

        var files = new FlowLayoutPanel();
        files.Dock = DockStyle.Top;
        files.AutoSize = true;
        AddButton(files, Tr("Copy path", "경로 복사"), delegate {
            if (extensionPath.Text.Length > 0) Clipboard.SetText(extensionPath.Text);
        });
        AddButton(files, Tr("Open folder", "폴더 열기"), delegate {
            var browser = browserPicker.SelectedItem as Browser;
            if (browser == null || extensionPath.Text.Length == 0) return;
            var folder = browser.Id == "firefox" ? Path.GetDirectoryName(extensionPath.Text) : extensionPath.Text;
            if (!Directory.Exists(folder))
            {
                status.Text = Tr("Register TubeLens to create the installed extension folder.", "TubeLens를 등록하면 확장 프로그램 설치 폴더가 만들어져요.");
                return;
            }
            Process.Start(new ProcessStartInfo(folder) { UseShellExecute = true });
        });
        layout.Controls.Add(files);
        Shown += async delegate { await LoadBrowsers(); };
    }

    private static void AddButton(FlowLayoutPanel parent, string label, EventHandler action)
    {
        var button = new Button();
        button.Text = label;
        button.AutoSize = true;
        button.Padding = new Padding(6, 4, 6, 4);
        button.Click += action;
        parent.Controls.Add(button);
    }

    private async Task LoadBrowsers()
    {
        try
        {
            var output = await RunNode("--list");
            foreach (var line in output.Split(new[] {'\r', '\n'}, StringSplitOptions.RemoveEmptyEntries))
                browserPicker.Items.Add(new Browser(line));
            if (browserPicker.Items.Count == 0) throw new InvalidOperationException(Tr("No supported browser targets.", "지원하는 브라우저 항목이 없어요."));
            browserPicker.SelectedIndex = 0;
            status.Text = Tr("Select your browser, then register the connection helper.", "사용할 브라우저를 선택하고 연결 프로그램을 등록해 주세요.");
            actions.Enabled = true;
        }
        catch (Exception error)
        {
            status.Text = Tr("Check the package and processor (x64 or ARM64).", "압축을 모두 풀었는지와 CPU 종류(x64 또는 ARM64)를 확인해 주세요.");
            ShowError(error);
        }
    }

    private async void RefreshGuidance()
    {
        var browser = browserPicker.SelectedItem as Browser;
        if (browser == null) return;
        var firefox = browser.Id == "firefox";
        extensionPath.Clear();
        var steps = firefox
            ? Tr("Choose Load Temporary Add-on and select the file below. Repeat after restarting Firefox.",
                "임시 부가 기능 로드를 눌러 아래 파일을 선택해 주세요. Firefox를 다시 시작하면 반복해야 해요.")
            : Tr("Register TubeLens, enable Developer mode, choose Load unpacked, and select the installed folder shown here.",
                "TubeLens를 등록하고 개발자 모드를 켠 뒤 압축해제된 확장 프로그램을 로드해 표시된 설치 폴더를 선택해 주세요.");
        instructions.Text = browser.Page + "\r\n\r\n" + steps;
        if (browser.Experimental)
        {
            instructions.AppendText(Tr("\r\n\r\nUses Chrome's registration path. A live connection with this browser has yet to be verified.",
                "\r\n\r\nChrome 등록 경로를 사용해요. 이 브라우저의 실제 연결은 검증 전이에요."));
        }
        try
        {
            var location = await RunNode("--extension-path " + browser.Id);
            if (browserPicker.SelectedItem == browser) extensionPath.Text = location;
        }
        catch (Exception error)
        {
            if (browserPicker.SelectedItem == browser) ShowError(error);
        }
    }

    private async Task Apply(string mode)
    {
        var browser = browserPicker.SelectedItem as Browser;
        if (browser == null) return;
        if (mode == "remove" && MessageBox.Show(this,
            Tr("Disconnect in TubeLens settings first, then continue to remove this browser's helper registration.",
                "먼저 TubeLens 설정에서 연결을 해제해 주세요. 계속하면 이 브라우저의 연결 프로그램 등록을 제거해요."),
            Text, MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return;
        if (mode == "install" && browser.Experimental && MessageBox.Show(this,
            Tr("This experimental target shares Chrome's registry key. Continue with registration?",
                "이 실험적 대상은 Chrome 등록 경로를 공유해요. 등록을 계속할까요?"),
            Text, MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return;
        actions.Enabled = false;
        browserPicker.Enabled = false;
        status.Text = Tr("Working…", "처리 중…");
        try
        {
            status.Text = await RunNode(mode + " " + browser.Id);
        }
        catch (Exception error)
        {
            status.Text = Tr("The request could not be completed.", "작업을 마치지 못했어요.");
            ShowError(error);
        }
        finally
        {
            actions.Enabled = true;
            browserPicker.Enabled = true;
        }
    }

    private async Task<string> RunNode(string arguments)
    {
        var start = new ProcessStartInfo(Path.Combine(bundle, @"runtime\node.exe"));
        start.Arguments = "\"" + Path.Combine(bundle, @"install\installer.mjs") + "\" " + arguments;
        start.WorkingDirectory = bundle;
        start.CreateNoWindow = true;
        start.UseShellExecute = false;
        start.RedirectStandardOutput = true;
        start.RedirectStandardError = true;
        start.StandardOutputEncoding = Encoding.UTF8;
        start.StandardErrorEncoding = Encoding.UTF8;
        start.EnvironmentVariables.Remove("NODE_OPTIONS");
        start.EnvironmentVariables.Remove("NODE_PATH");
        using (var process = Process.Start(start))
        {
            var results = await Task.WhenAll(process.StandardOutput.ReadToEndAsync(), process.StandardError.ReadToEndAsync());
            process.WaitForExit();
            if (process.ExitCode != 0) throw new InvalidOperationException(results[1].Trim());
            return results[0].Trim();
        }
    }

    private void ShowError(Exception error)
    {
        MessageBox.Show(this, error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
    }
}
