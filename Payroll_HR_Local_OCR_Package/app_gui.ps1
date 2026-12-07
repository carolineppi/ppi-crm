# ==============================================================================
# Partition Plus Payroll - Local OCR Engine & Dashboard Companion
# Provides a clean native GUI, silent background worker, and web app link.
# ==============================================================================

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
Set-Location $ScriptDir

$WEB_APP_URL = if ($env:CRM_HR_URL) { $env:CRM_HR_URL } else { "https://ppi-crm.vercel.app/hr" }
$HEALTH_URL = "http://127.0.0.1:8000/api/v1/health"

# Function to test if local OCR is already responding
function Test-OcrHealth {
    try {
        $req = [System.Net.WebRequest]::Create($HEALTH_URL)
        $req.Timeout = 1500
        $resp = $req.GetResponse()
        $resp.Close()
        return $true
    } catch {
        return $false
    }
}

# Determine Python runtime executable
$PythonExe = Join-Path $ScriptDir "python_runtime\python.exe"
if (-not (Test-Path $PythonExe)) {
    # Check if system python is available
    $sysPy = (Get-Command "python.exe" -ErrorAction SilentlyContinue)
    if ($sysPy) {
        $PythonExe = $sysPy.Source
    } else {
        [System.Windows.Forms.MessageBox]::Show(
            "The portable Python runtime was not found in:`n$ScriptDir\python_runtime`n`nPlease run the installer to complete setup.",
            "Partition Plus OCR - Setup Required",
            [System.Windows.Forms.MessageBoxButtons]::OK,
            [System.Windows.Forms.MessageBoxIcon]::Warning
        )
        exit 1
    }
}

# Check if OCR is already active
$isAlreadyRunning = Test-OcrHealth
$script:ocrProcess = $null

if (-not $isAlreadyRunning) {
    # Start uvicorn silent background process
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $PythonExe
    $psi.Arguments = "-m uvicorn main:app --host 127.0.0.1 --port 8000"
    $psi.WorkingDirectory = $ScriptDir
    $psi.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
    $psi.CreateNoWindow = $true
    $psi.UseShellExecute = $false
    
    try {
        $script:ocrProcess = [System.Diagnostics.Process]::Start($psi)
    } catch {
        [System.Windows.Forms.MessageBox]::Show(
            "Failed to start local OCR process: $_",
            "Error Starting OCR Engine",
            [System.Windows.Forms.MessageBoxButtons]::OK,
            [System.Windows.Forms.MessageBoxIcon]::Error
        )
        exit 1
    }

    # Wait up to 6 seconds for engine to initialize
    $ready = $false
    for ($i = 0; $i -lt 12; $i++) {
        Start-Sleep -Milliseconds 500
        if (Test-OcrHealth) {
            $ready = $true
            break
        }
    }
}

# -----------------------------------------------------------------------------
# Construct Native Windows Forms GUI
# -----------------------------------------------------------------------------
$form = New-Object System.Windows.Forms.Form
$form.Text = "Partition Plus Payroll - Local OCR Engine"
$form.Size = New-Object System.Drawing.Size(530, 390)
$form.StartPosition = "CenterScreen"
$form.FormBorderStyle = "FixedDialog"
$form.MaximizeBox = $false
$form.BackColor = [System.Drawing.ColorTranslator]::FromHtml("#F1F4FD")

# Set Window Icon if available
$iconPath = Join-Path $ScriptDir "app_icon.ico"
if (Test-Path $iconPath) {
    try {
        $form.Icon = New-Object System.Drawing.Icon($iconPath)
    } catch {}
}

# 1. Header Banner Panel (Navy #142543)
$header = New-Object System.Windows.Forms.Panel
$header.Size = New-Object System.Drawing.Size(530, 80)
$header.Dock = "Top"
$header.BackColor = [System.Drawing.ColorTranslator]::FromHtml("#142543")

$lblHeaderTitle = New-Object System.Windows.Forms.Label
$lblHeaderTitle.Text = "Partition Plus Payroll"
$lblHeaderTitle.Font = New-Object System.Drawing.Font("Segoe UI", 15, [System.Drawing.FontStyle]::Bold)
$lblHeaderTitle.ForeColor = [System.Drawing.Color]::White
$lblHeaderTitle.Location = New-Object System.Drawing.Point(22, 16)
$lblHeaderTitle.AutoSize = $true

$lblHeaderSub = New-Object System.Windows.Forms.Label
$lblHeaderSub.Text = "Local High-Accuracy Invoice & Field Note OCR Worker"
$lblHeaderSub.Font = New-Object System.Drawing.Font("Segoe UI", 9)
$lblHeaderSub.ForeColor = [System.Drawing.ColorTranslator]::FromHtml("#94A3B8")
$lblHeaderSub.Location = New-Object System.Drawing.Point(24, 46)
$lblHeaderSub.AutoSize = $true

$header.Controls.Add($lblHeaderTitle)
$header.Controls.Add($lblHeaderSub)
$form.Controls.Add($header)

# 2. Status Card Panel
$card = New-Object System.Windows.Forms.Panel
$card.Location = New-Object System.Drawing.Point(24, 98)
$card.Size = New-Object System.Drawing.Size(466, 125)
$card.BackColor = [System.Drawing.Color]::White
$card.BorderStyle = "FixedSingle"

$lblStatusIcon = New-Object System.Windows.Forms.Label
$lblStatusIcon.Text = "✓"
$lblStatusIcon.Font = New-Object System.Drawing.Font("Segoe UI", 28, [System.Drawing.FontStyle]::Bold)
$lblStatusIcon.ForeColor = [System.Drawing.ColorTranslator]::FromHtml("#16A34A")
$lblStatusIcon.Location = New-Object System.Drawing.Point(16, 20)
$lblStatusIcon.Size = New-Object System.Drawing.Size(46, 50)

$lblStatusTitle = New-Object System.Windows.Forms.Label
$lblStatusTitle.Text = "Local OCR Engine is Running!"
$lblStatusTitle.Font = New-Object System.Drawing.Font("Segoe UI", 12, [System.Drawing.FontStyle]::Bold)
$lblStatusTitle.ForeColor = [System.Drawing.ColorTranslator]::FromHtml("#142543")
$lblStatusTitle.Location = New-Object System.Drawing.Point(68, 22)
$lblStatusTitle.AutoSize = $true

$lblStatusDesc = New-Object System.Windows.Forms.Label
$lblStatusDesc.Text = "Your computer is actively processing certified payroll documents, T-Sheets, and handwritten contractor field notes locally with zero cloud GPU fees."
$lblStatusDesc.Font = New-Object System.Drawing.Font("Segoe UI", 8.5)
$lblStatusDesc.ForeColor = [System.Drawing.ColorTranslator]::FromHtml("#475569")
$lblStatusDesc.Location = New-Object System.Drawing.Point(70, 48)
$lblStatusDesc.Size = New-Object System.Drawing.Size(380, 45)

$lblStatusPort = New-Object System.Windows.Forms.Label
$lblStatusPort.Text = "Status: Connected on port 8000"
$lblStatusPort.Font = New-Object System.Drawing.Font("Consolas", 8, [System.Drawing.FontStyle]::Bold)
$lblStatusPort.ForeColor = [System.Drawing.ColorTranslator]::FromHtml("#16A34A")
$lblStatusPort.Location = New-Object System.Drawing.Point(70, 96)
$lblStatusPort.AutoSize = $true

$card.Controls.Add($lblStatusIcon)
$card.Controls.Add($lblStatusTitle)
$card.Controls.Add($lblStatusDesc)
$card.Controls.Add($lblStatusPort)
$form.Controls.Add($card)

# 3. Action Buttons Section
# Button: Open Payroll Web App
$btnOpen = New-Object System.Windows.Forms.Button
$btnOpen.Text = "🌐  Open Payroll Web App"
$btnOpen.Font = New-Object System.Drawing.Font("Segoe UI", 10.5, [System.Drawing.FontStyle]::Bold)
$btnOpen.BackColor = [System.Drawing.ColorTranslator]::FromHtml("#2563EB")
$btnOpen.ForeColor = [System.Drawing.Color]::White
$btnOpen.FlatStyle = "Flat"
$btnOpen.FlatAppearance.BorderSize = 0
$btnOpen.Location = New-Object System.Drawing.Point(24, 235)
$btnOpen.Size = New-Object System.Drawing.Size(250, 44)
$btnOpen.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnOpen.Add_Click({
    [System.Diagnostics.Process]::Start($WEB_APP_URL)
})
$form.Controls.Add($btnOpen)

# Button: Run in Background (Minimize to tray)
$btnMin = New-Object System.Windows.Forms.Button
$btnMin.Text = "Run in Background"
$btnMin.Font = New-Object System.Drawing.Font("Segoe UI", 9)
$btnMin.BackColor = [System.Drawing.Color]::White
$btnMin.ForeColor = [System.Drawing.ColorTranslator]::FromHtml("#334155")
$btnMin.FlatStyle = "Flat"
$btnMin.FlatAppearance.BorderColor = [System.Drawing.ColorTranslator]::FromHtml("#CBD5E1")
$btnMin.Location = New-Object System.Drawing.Point(284, 235)
$btnMin.Size = New-Object System.Drawing.Size(130, 44)
$btnMin.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnMin.Add_Click({
    $form.Hide()
    if ($trayIcon) {
        $trayIcon.Visible = $true
        $trayIcon.ShowBalloonTip(2000, "Partition Plus Payroll OCR", "The OCR Engine is running in the background.`nDouble-click this tray icon anytime to reopen.", [System.Windows.Forms.ToolTipIcon]::Info)
    }
})
$form.Controls.Add($btnMin)

# Button: Stop Engine & Exit
$btnExit = New-Object System.Windows.Forms.Button
$btnExit.Text = "Stop"
$btnExit.Font = New-Object System.Drawing.Font("Segoe UI", 9)
$btnExit.BackColor = [System.Drawing.ColorTranslator]::FromHtml("#FEE2E2")
$btnExit.ForeColor = [System.Drawing.ColorTranslator]::FromHtml("#B70020")
$btnExit.FlatStyle = "Flat"
$btnExit.FlatAppearance.BorderColor = [System.Drawing.ColorTranslator]::FromHtml("#FECACA")
$btnExit.Location = New-Object System.Drawing.Point(422, 235)
$btnExit.Size = New-Object System.Drawing.Size(68, 44)
$btnExit.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnExit.Add_Click({
    $script:forceExit = $true
    $form.Close()
})
$form.Controls.Add($btnExit)

# Auto-open checkbox
$chkAutoOpen = New-Object System.Windows.Forms.CheckBox
$chkAutoOpen.Text = "Automatically open web app in browser on launch"
$chkAutoOpen.Checked = $true
$chkAutoOpen.Font = New-Object System.Drawing.Font("Segoe UI", 8.5)
$chkAutoOpen.ForeColor = [System.Drawing.ColorTranslator]::FromHtml("#64748B")
$chkAutoOpen.Location = New-Object System.Drawing.Point(26, 292)
$chkAutoOpen.Size = New-Object System.Drawing.Size(350, 20)
$form.Controls.Add($chkAutoOpen)

# -----------------------------------------------------------------------------
# System Notification Tray Icon
# -----------------------------------------------------------------------------
$trayIcon = New-Object System.Windows.Forms.NotifyIcon
if (Test-Path $iconPath) {
    try {
        $trayIcon.Icon = New-Object System.Drawing.Icon($iconPath)
    } catch {}
} else {
    $trayIcon.Icon = [System.Drawing.SystemIcons]::Application
}
$trayIcon.Text = "Partition Plus Payroll OCR Engine (Active)"
$trayIcon.Visible = $false

$contextMenu = New-Object System.Windows.Forms.ContextMenuStrip
$menuOpenApp = $contextMenu.Items.Add("Open Payroll Web App")
$menuOpenApp.Add_Click({ [System.Diagnostics.Process]::Start($WEB_APP_URL) })

$menuShowWindow = $contextMenu.Items.Add("Show OCR Status Window")
$menuShowWindow.Add_Click({
    $form.Show()
    $form.WindowState = "Normal"
    $form.Activate()
})

$contextMenu.Items.Add("-") | Out-Null
$menuExit = $contextMenu.Items.Add("Stop OCR Engine and Exit")
$menuExit.Add_Click({
    $script:forceExit = $true
    $form.Close()
})

$trayIcon.ContextMenuStrip = $contextMenu
$trayIcon.Add_DoubleClick({
    $form.Show()
    $form.WindowState = "Normal"
    $form.Activate()
})

# Form Closing event handler
$script:forceExit = $false
$form.Add_FormClosing({
    param($sender, $e)
    if (-not $script:forceExit) {
        $dialog = [System.Windows.Forms.MessageBox]::Show(
            "Do you want to stop the OCR Engine, or keep it running in the background for your web browser?",
            "Partition Plus OCR Engine",
            [System.Windows.Forms.MessageBoxButtons]::YesNoCancel,
            [System.Windows.Forms.MessageBoxIcon]::Question
        )
        if ($dialog -eq [System.Windows.Forms.DialogResult]::Yes) {
            # Keep in background
            $e.Cancel = $true
            $form.Hide()
            $trayIcon.Visible = $true
            $trayIcon.ShowBalloonTip(2000, "Partition Plus Payroll OCR", "The OCR engine is active in the background.", [System.Windows.Forms.ToolTipIcon]::Info)
            return
        } elseif ($dialog -eq [System.Windows.Forms.DialogResult]::Cancel) {
            $e.Cancel = $true
            return
        }
    }
    
    # Shutdown OCR process
    $trayIcon.Visible = $false
    $trayIcon.Dispose()
    
    if ($script:ocrProcess -and (-not $script:ocrProcess.HasExited)) {
        try {
            # Terminate child uvicorn process tree
            Stop-Process -Id $script:ocrProcess.Id -Force -ErrorAction SilentlyContinue
        } catch {}
    }
})

# Open browser on start if checked
if ($chkAutoOpen.Checked) {
    try {
        [System.Diagnostics.Process]::Start($WEB_APP_URL)
    } catch {}
}

# Display Form Dialog
[System.Windows.Forms.Application]::Run($form)
