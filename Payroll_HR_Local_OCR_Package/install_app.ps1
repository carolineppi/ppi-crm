# ==============================================================================
# Partition Plus Payroll - Automated One-Click Installer
# Installs application to %LOCALAPPDATA%\PartitionPlusPayrollOCR
# Creates desktop shortcut and launches app without command line.
# ==============================================================================

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$SourceDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
$InstallDir = Join-Path $env:LOCALAPPDATA "PartitionPlusPayrollOCR"

# 1. Create Destination Directory
if (-not (Test-Path $InstallDir)) {
    New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
}

# 2. Files to deploy
$filesToCopy = @(
    "main.py",
    "ocr_service.py",
    "email_ingestion.py",
    "imap_email_reader.py",
    "sync_tsheets_truth.py",
    "tsheets_api.py",
    "tsheets_parser.py",
    "webhook_email_processor.py",
    "wh347_generator.py",
    "wh347_template.pdf",
    ".env.local",
    "requirements.txt",
    "app_gui.ps1",
    "Launch_Payroll_OCR.vbs",
    "app_icon.ico",
    "README.txt"
)

foreach ($f in $filesToCopy) {
    $src = Join-Path $SourceDir $f
    if (Test-Path $src) {
        Copy-Item -Path $src -Destination (Join-Path $InstallDir $f) -Force
    }
}

# 3. Handle Python Runtime
$destPyRuntime = Join-Path $InstallDir "python_runtime"
$srcPyRuntime = Join-Path $SourceDir "python_runtime"

if (Test-Path (Join-Path $destPyRuntime "python.exe")) {
    # Runtime already in place
} elseif (Test-Path (Join-Path $srcPyRuntime "python.exe")) {
    # Copy pre-bundled runtime
    Copy-Item -Path $srcPyRuntime -Destination $InstallDir -Recurse -Force
} else {
    # Download embedded Python runtime
    $zipTarget = Join-Path $InstallDir "python_embed.zip"
    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        (New-Object Net.WebClient).DownloadFile("https://www.python.org/ftp/python/3.11.9/python-3.11.9-embed-amd64.zip", $zipTarget)
        Expand-Archive -Path $zipTarget -DestinationPath $destPyRuntime -Force
        Remove-Item $zipTarget -Force -ErrorAction SilentlyContinue

        # Enable site-packages
        $pthFile = Join-Path $destPyRuntime "python311._pth"
        if (Test-Path $pthFile) {
            (Get-Content $pthFile) -replace '#import site', 'import site' | Set-Content $pthFile
        }

        # Install pip & requirements
        $getPip = Join-Path $destPyRuntime "get-pip.py"
        (New-Object Net.WebClient).DownloadFile("https://bootstrap.pypa.io/get-pip.py", $getPip)
        & (Join-Path $destPyRuntime "python.exe") $getPip --no-warn-script-location
        Remove-Item $getPip -Force -ErrorAction SilentlyContinue

        $reqFile = Join-Path $InstallDir "requirements.txt"
        & (Join-Path $destPyRuntime "python.exe") -m pip install -r $reqFile --no-warn-script-location
    } catch {
        Write-Warning "Could not download portable Python runtime: $_"
    }
}

# 4. Create Desktop Shortcut
$desktopPath = [System.Environment]::GetFolderPath('Desktop')
if (-not $desktopPath -or -not (Test-Path $desktopPath)) {
    $desktopPath = Join-Path $env:USERPROFILE "Desktop"
}
if (-not (Test-Path $desktopPath)) {
    $desktopPath = Join-Path [System.Environment]::GetFolderPath('UserProfile') "Desktop"
}

if (Test-Path $desktopPath) {
    $shortcutPath = Join-Path $desktopPath "Partition Plus Payroll OCR.lnk"
    $wsh = New-Object -ComObject WScript.Shell
    $shortcut = $wsh.CreateShortcut($shortcutPath)
    $shortcut.TargetPath = "C:\Windows\System32\wscript.exe"
    $shortcut.Arguments = "`"$InstallDir\Launch_Payroll_OCR.vbs`""
    $shortcut.WorkingDirectory = $InstallDir
    $shortcut.Description = "Partition Plus Payroll - Local OCR Engine & Web App"

    $iconPath = Join-Path $InstallDir "app_icon.ico"
    if (Test-Path $iconPath) {
        $shortcut.IconLocation = "$iconPath,0"
    } else {
        $shortcut.IconLocation = "shell32.dll,275"
    }
    $shortcut.Save()
}

# Also create Start Menu shortcut
$startMenuPath = [System.Environment]::GetFolderPath('Programs')
if (-not $startMenuPath -or -not (Test-Path $startMenuPath)) {
    $startMenuPath = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"
}

if (Test-Path $startMenuPath) {
    $startShortcutPath = Join-Path $startMenuPath "Partition Plus Payroll OCR.lnk"
    $wsh = New-Object -ComObject WScript.Shell
    $startShortcut = $wsh.CreateShortcut($startShortcutPath)
    $startShortcut.TargetPath = "C:\Windows\System32\wscript.exe"
    $startShortcut.Arguments = "`"$InstallDir\Launch_Payroll_OCR.vbs`""
    $startShortcut.WorkingDirectory = $InstallDir
    $startShortcut.Description = "Partition Plus Payroll - Local OCR Engine & Web App"
    if (Test-Path $iconPath) {
        $startShortcut.IconLocation = "$iconPath,0"
    }
    $startShortcut.Save()
}

# 5. Success Dialog Prompt
$res = [System.Windows.Forms.MessageBox]::Show(
    "Partition Plus Payroll OCR Engine has been successfully installed!`n`nA shortcut has been created on your Desktop:`n'Partition Plus Payroll OCR'`n`nWould you like to launch the OCR Engine and open the Payroll Web App now?",
    "Installation Complete",
    [System.Windows.Forms.MessageBoxButtons]::YesNo,
    [System.Windows.Forms.MessageBoxIcon]::Information
)

if ($res -eq [System.Windows.Forms.DialogResult]::Yes) {
    $launchScript = Join-Path $InstallDir "Launch_Payroll_OCR.vbs"
    Start-Process -FilePath "wscript.exe" -ArgumentList "`"$launchScript`""
}
