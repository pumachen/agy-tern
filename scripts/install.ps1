[CmdletBinding()]
param(
  [switch]$Force,
  [switch]$Uninstall,
  [string]$Version = "",
  [string]$Repo = $(if ($env:AGY_TERN_REPO) { $env:AGY_TERN_REPO } else { "pumachen/agy-tern" }),
  [switch]$NoDoctor,
  [switch]$NoAutoBun,
  [switch]$NoTernPlugin,
  [switch]$ConfigureTern,
  [switch]$Help
)

$ErrorActionPreference = "Stop"

if ($Help) {
  @"
Usage:
  irm https://raw.githubusercontent.com/pumachen/agy-tern/main/scripts/install.ps1 | iex
  .\scripts\install.ps1 [-Force] [-Uninstall] [-Version TAG] [-Repo OWNER/REPO] [-NoAutoBun] [-NoDoctor] [-NoTernPlugin] [-ConfigureTern]

Installs agy-tern for native Windows into %LOCALAPPDATA%\agy-tern\bin\agy-tern.cmd:
  - Auto-detects Windows build/architecture and automatically installs or upgrades Bun (>= 1.2.22) if missing unless -NoAutoBun is passed.
  - When run remotely (via irm | iex), downloads the verified release archive from GitHub Releases into %LOCALAPPDATA%\agy-tern\data\current.
  - When run inside a local git clone, installs dependencies and builds dist\cli.js from source.
  - When Tern is detected, installs the optional agy-tern-bridge plugin into %APPDATA%\Tern\plugins\agy-tern-bridge unless -NoTernPlugin is passed.

Options:
  -Version TAG     Install a specific release tag from GitHub Releases (e.g. v3.1.3)
  -Repo REPO       Override GitHub repository (default: pumachen/agy-tern)
  -Force           Replace an existing non-agy-tern file at %LOCALAPPDATA%\agy-tern\bin\agy-tern.cmd
  -Uninstall       Remove agy-tern.cmd shim, standalone data directory, and Tern bridge plugin
  -NoAutoBun       Do not automatically install or upgrade Bun if missing or older than 1.2.22
  -NoDoctor        Skip running ``agy-tern --doctor`` after installation
  -NoTernPlugin    Skip installing the optional Tern bridge plugin
  -ConfigureTern   Safely merge agent_command ("agy-tern") into %APPDATA%\Tern\settings.json (creates settings.json.bak)
  -Help            Show this help message
"@ | Write-Host
  exit 0
}

if ($Repo -notmatch '^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$' -or $Repo -match '(^|/)\.\.?($|/)') {
  throw "Invalid GitHub repository '$Repo'. Expected OWNER/REPO."
}

$Utf8NoBom = [System.Text.UTF8Encoding]::new($false)
$LocalAppData = if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { Join-Path $HOME "AppData\Local" }
$AppData = if ($env:APPDATA) { $env:APPDATA } else { Join-Path $HOME "AppData\Roaming" }
$BinDir = if ($env:XDG_BIN_HOME -and [System.IO.Path]::IsPathRooted($env:XDG_BIN_HOME)) {
  $env:XDG_BIN_HOME
} else {
  Join-Path $LocalAppData "agy-tern\bin"
}
$DataDir = if ($env:XDG_DATA_HOME -and [System.IO.Path]::IsPathRooted($env:XDG_DATA_HOME)) {
  Join-Path $env:XDG_DATA_HOME "agy-tern"
} else {
  Join-Path $LocalAppData "agy-tern\data"
}
$CurrentDir = Join-Path $DataDir "current"
$ShimPath = Join-Path $BinDir "agy-tern.cmd"
$TernConfigDir = if ($env:TERN_CONFIG_DIR -and [System.IO.Path]::IsPathRooted($env:TERN_CONFIG_DIR)) {
  $env:TERN_CONFIG_DIR
} else {
  Join-Path $AppData "Tern"
}
$TernPluginDir = Join-Path $TernConfigDir "plugins\agy-tern-bridge"

if ($env:AGY_TERN_SKIP_TERN_PLUGIN -eq "1") {
  $NoTernPlugin = $true
}

if ($Uninstall) {
  if (Test-Path -LiteralPath $ShimPath) {
    Remove-Item -LiteralPath $ShimPath -Force
    Write-Host "Removed launcher shim: $ShimPath"
  } else {
    Write-Host "No launcher shim found at $ShimPath."
  }
  if (Test-Path -LiteralPath $DataDir) {
    Remove-Item -LiteralPath $DataDir -Recurse -Force
    Write-Host "Removed release directory: $DataDir"
  }
  if (Test-Path -LiteralPath $TernPluginDir) {
    Remove-Item -LiteralPath $TernPluginDir -Recurse -Force
    Write-Host "Removed Tern bridge plugin: $TernPluginDir"
  }
  exit 0
}

function Refresh-SessionPath {
  $machinePath = [Environment]::GetEnvironmentVariable("Path", "Machine")
  $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
  $combined = @($userPath, $machinePath) | Where-Object { $_ }
  if ($combined.Count -gt 0) {
    $env:Path = ($combined -join ';')
  }
}

function Show-DetectedPlatform {
  $arch = $env:PROCESSOR_ARCHITECTURE
  try {
    $runtimeArch = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture
    if ($runtimeArch) { $arch = "$runtimeArch" }
  } catch {
  }
  $build = [System.Environment]::OSVersion.Version.Build
  if ($build -ge 22000) {
    Write-Host "Detected platform: Windows 11 (Build $build, $arch)"
  } else {
    Write-Host "Detected platform: Windows (Build $build, $arch)"
    Write-Host "Note: Tern native ConPTY transport targets Windows 11."
  }
}

function Test-BunMinVersion([string]$RawVersion, [version]$MinVersion) {
  if (-not $RawVersion) { return $false }
  if ($RawVersion -match '([0-9]+\.[0-9]+\.[0-9]+)') {
    try {
      return ([version]$Matches[1]) -ge $MinVersion
    } catch {
      return $false
    }
  }
  return $false
}

Show-DetectedPlatform

$MinBunVersion = [version]"1.2.22"
$AutoInstallBun = -not $NoAutoBun
if ($env:AGY_TERN_AUTO_INSTALL_BUN -eq "0" -or $env:AGY_TERN_INSTALL_BUN -eq "0") {
  $AutoInstallBun = $false
} elseif ($env:AGY_TERN_INSTALL_BUN -eq "1" -and -not $NoAutoBun) {
  $AutoInstallBun = $true
}

$defaultBunExe = Join-Path $HOME ".bun\bin\bun.exe"
if (-not (Get-Command bun -ErrorAction SilentlyContinue) -and (Test-Path -LiteralPath $defaultBunExe)) {
  $env:Path = "$(Split-Path -Parent $defaultBunExe);$env:Path"
}

$currentBunVer = ""
$needsBunInstall = $true
if (Get-Command bun -ErrorAction SilentlyContinue) {
  $currentBunVer = (& bun --version 2>$null | Select-Object -First 1)
  if ($currentBunVer) { $currentBunVer = $currentBunVer.Trim() }
  if (Test-BunMinVersion $currentBunVer $MinBunVersion) {
    $needsBunInstall = $false
  }
}

if ($needsBunInstall) {
  if ($AutoInstallBun) {
    if ($currentBunVer) {
      Write-Host "Bun $currentBunVer is older than $MinBunVersion; upgrading Bun automatically..."
    } else {
      Write-Host "Bun (>= $MinBunVersion) not found; installing Bun automatically..."
    }
    powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://bun.sh/install.ps1 | iex"
    if ($LASTEXITCODE -ne 0) {
      throw "Automatic Bun installation failed with exit code $LASTEXITCODE."
    }
    Refresh-SessionPath
    if (Test-Path -LiteralPath $defaultBunExe) {
      $env:Path = "$(Split-Path -Parent $defaultBunExe);$env:Path"
    }
  } else {
    if ($currentBunVer) {
      Write-Error "Bun $currentBunVer is older than required $MinBunVersion. Upgrade Bun: powershell -c `"irm https://bun.sh/install.ps1 | iex`""
    } else {
      Write-Error "Bun (>= $MinBunVersion) is required. Install Bun first: powershell -c `"irm https://bun.sh/install.ps1 | iex`""
    }
    exit 1
  }
}

if (-not (Get-Command bun -ErrorAction SilentlyContinue)) {
  Write-Error "Bun installation completed, but 'bun' is still not on PATH."
  exit 1
}
$verifiedBunVer = (& bun --version 2>$null | Select-Object -First 1)
if ($verifiedBunVer) { $verifiedBunVer = $verifiedBunVer.Trim() }
if (-not (Test-BunMinVersion $verifiedBunVer $MinBunVersion)) {
  Write-Error "Bun $verifiedBunVer is still below required $MinBunVersion."
  exit 1
}
Write-Host "Using Bun $verifiedBunVer"

function Write-LauncherShim([string]$TargetCli) {
  if ($TargetCli -match '[\x00\r\n]') {
    throw "Unsafe newline or null byte in launcher target path."
  }
  New-Item -ItemType Directory -Path $BinDir -Force | Out-Null
  $escaped = $TargetCli.Replace('%', '%%').Replace('"', '""')
  $shimBody = "@echo off`r`nbun `"$escaped`" %*`r`n"
  if (Test-Path -LiteralPath $ShimPath) {
    $existing = [System.IO.File]::ReadAllText($ShimPath)
    if ($existing -eq $shimBody) {
      Write-Host "Launcher already up to date at $ShimPath"
      return
    }
    if (-not $Force -and ($existing -notmatch '(?i)["''][^"'']*cli\.js["'']\s+%\*')) {
      throw "$ShimPath already exists and does not look like an agy-tern launcher. Re-run with -Force to replace it."
    }
  }
  [System.IO.File]::WriteAllText($ShimPath, $shimBody, $Utf8NoBom)
  Write-Host "Installed launcher shim: $ShimPath -> $TargetCli"
}

function Add-BinDirToUserPath {
  $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
  $normBin = $BinDir.TrimEnd('\').ToLowerInvariant()
  $entries = @()
  if ($userPath) {
    $entries = $userPath -split ';' | Where-Object { $_ -and $_.Trim().Length -gt 0 }
  }
  $already = $false
  foreach ($entry in $entries) {
    if ($entry.Trim().TrimEnd('\').ToLowerInvariant() -eq $normBin) {
      $already = $true
      break
    }
  }
  if (-not $already) {
    $updated = @($entries + $BinDir) -join ';'
    [Environment]::SetEnvironmentVariable("Path", $updated, "User")
    Write-Host "Added $BinDir to User PATH."
  }
  $sessionAlready = ($env:Path -split ';') | Where-Object { $_.Trim().TrimEnd('\').ToLowerInvariant() -eq $normBin }
  if (-not $sessionAlready) {
    $env:Path = "$BinDir;$env:Path"
  }
}

function Install-TernBridgePlugin([string]$SourceRoot) {
  if ($NoTernPlugin) { return }
  $pluginSrc = Join-Path $SourceRoot "tern-plugin\agy-tern-bridge"
  $manifest = Join-Path $pluginSrc "plugin.toml"
  $windowLua = Join-Path $pluginSrc "window.luau"
  $hostLua = Join-Path $pluginSrc "host.luau"
  if (-not (Test-Path -LiteralPath $manifest) -or -not (Test-Path -LiteralPath $windowLua)) {
    return
  }
  $hasTern = (Test-Path -LiteralPath $TernConfigDir) -or (Get-Command tern -ErrorAction SilentlyContinue)
  if (-not $hasTern) {
    return
  }
  New-Item -ItemType Directory -Path $TernPluginDir -Force | Out-Null
  Copy-Item -LiteralPath $manifest -Destination (Join-Path $TernPluginDir "plugin.toml") -Force
  Copy-Item -LiteralPath $windowLua -Destination (Join-Path $TernPluginDir "window.luau") -Force
  if (Test-Path -LiteralPath $hostLua) {
    Copy-Item -LiteralPath $hostLua -Destination (Join-Path $TernPluginDir "host.luau") -Force
  }
  Write-Host "Installed Tern bridge plugin to $TernPluginDir"
}

function Update-TernSettings {
  if (-not $ConfigureTern) { return }
  New-Item -ItemType Directory -Path $TernConfigDir -Force | Out-Null
  $settingsFile = Join-Path $TernConfigDir "settings.json"
  if (Test-Path -LiteralPath $settingsFile) {
    Copy-Item -LiteralPath $settingsFile -Destination "$settingsFile.bak" -Force
    Write-Host "Backed up Tern settings to $settingsFile.bak"
  }
  & bun -e '
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const path = process.argv[1];
let data = {};
if (existsSync(path)) {
  const raw = readFileSync(path, "utf8").replace(/^\uFEFF/, "").trim();
  if (raw) data = JSON.parse(raw);
}
if (!data.agent_command) data.agent_command = "agy-tern";
if (!data.agents || typeof data.agents !== "object") data.agents = {};
if (!Array.isArray(data.agents.custom)) data.agents.custom = [];
if (!data.agents.custom.some(item => item && (item.id === "agy-acp" || item.command === "agy"))) {
  data.agents.custom.push({
    id: "agy-acp",
    name: "Antigravity (ACP)",
    command: "agy",
    args: ["acp", "--sandbox"],
  });
}
if (!data.keybinds || typeof data.keybinds !== "object") data.keybinds = {};
if (!Object.prototype.hasOwnProperty.call(data.keybinds, "ctrl+a")) {
  data.keybinds["ctrl+a"] = "agy-tern-bridge.ctrl-a";
}
writeFileSync(path, JSON.stringify(data, null, 2) + "\n", "utf8");
' $settingsFile
  if ($LASTEXITCODE -ne 0) {
    throw "Failed to update Tern settings at $settingsFile"
  }
  Write-Host "Updated Tern settings at $settingsFile (reload settings or restart Tern to apply)"
}

function Assert-TarSafety([string]$ArchivePath, [string]$TarExe) {
  $paths = & $TarExe -tzf $ArchivePath
  if ($LASTEXITCODE -ne 0) {
    throw "Failed to inspect archive paths in $ArchivePath"
  }
  foreach ($entry in $paths) {
    if (-not $entry) { continue }
    if ($entry.StartsWith('/') -or $entry.StartsWith('\') -or $entry -match '^[A-Za-z]:' -or $entry -match '(^|[/\\])\.\.($|[/\\])') {
      throw "Unsafe archive path rejected: $entry"
    }
  }

  $verbose = & $TarExe -tvzf $ArchivePath
  if ($LASTEXITCODE -ne 0) {
    throw "Failed to inspect archive entry types in $ArchivePath"
  }
  foreach ($line in $verbose) {
    if (-not $line) { continue }
    $modeChar = $line.Substring(0, 1)
    if ($modeChar -ne '-' -and $modeChar -ne 'd') {
      throw "Unsafe archive entry type ($modeChar) rejected: $line"
    }
  }
}

$ScriptPath = $PSCommandPath
if (-not $ScriptPath) { $ScriptPath = $MyInvocation.MyCommand.Path }
$LocalRoot = $null
if (-not $Version -and $ScriptPath -and (Test-Path -LiteralPath $ScriptPath)) {
  $candidateRoot = Split-Path -Parent (Split-Path -Parent $ScriptPath)
  if ((Test-Path -LiteralPath (Join-Path $candidateRoot "src\cli.tsx")) -and (Test-Path -LiteralPath (Join-Path $candidateRoot "package.json"))) {
    $LocalRoot = (Resolve-Path -LiteralPath $candidateRoot).Path
  }
}

$InstallSourceRoot = $null

if ($LocalRoot) {
  Write-Host "Installing agy-tern from local checkout ($LocalRoot)..."
  Push-Location $LocalRoot
  try {
    & bun install --frozen-lockfile
    if ($LASTEXITCODE -ne 0) { throw "bun install failed." }
    & bun run build
    if ($LASTEXITCODE -ne 0) { throw "bun run build failed." }
  } finally {
    Pop-Location
  }
  Write-LauncherShim (Join-Path $LocalRoot "dist\cli.js")
  $InstallSourceRoot = $LocalRoot
} else {
  $tarCmd = Get-Command tar.exe -ErrorAction SilentlyContinue
  if (-not $tarCmd) { $tarCmd = Get-Command tar -ErrorAction SilentlyContinue }
  if (-not $tarCmd) {
    throw "tar.exe is required for standalone Windows installation."
  }
  $TarExe = $tarCmd.Source

  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

  $Tag = $Version
  if (-not $Tag) {
    Write-Host "Checking latest agy-tern release from $Repo..."
    $releaseMeta = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/latest" -Headers @{ "User-Agent" = "agy-tern-installer" }
    $Tag = [string]$releaseMeta.tag_name
  }
  if (-not $Tag -or $Tag -notmatch '^v?[0-9]+\.[0-9]+\.[0-9]+([-.][0-9A-Za-z.]+)?$') {
    throw "Could not determine a valid release tag ('$Tag')."
  }
  if (-not $Tag.StartsWith('v')) { $Tag = "v$Tag" }

  $ArchiveName = "agy-tern-$Tag.tar.gz"
  $BaseUrl = "https://github.com/$Repo/releases/download/$Tag"

  New-Item -ItemType Directory -Path $DataDir -Force | Out-Null
  $TmpDir = Join-Path $DataDir (".install-" + [guid]::NewGuid().ToString("N").Substring(0, 8))
  New-Item -ItemType Directory -Path $TmpDir -Force | Out-Null

  try {
    $ArchivePath = Join-Path $TmpDir $ArchiveName
    $SumsPath = Join-Path $TmpDir "SHA256SUMS.txt"

    Write-Host "Downloading $ArchiveName..."
    Invoke-WebRequest -Uri "$BaseUrl/$ArchiveName" -OutFile $ArchivePath -UseBasicParsing -Headers @{ "User-Agent" = "agy-tern-installer" }
    Invoke-WebRequest -Uri "$BaseUrl/SHA256SUMS.txt" -OutFile $SumsPath -UseBasicParsing -Headers @{ "User-Agent" = "agy-tern-installer" }

    Write-Host "Verifying SHA-256 checksum..."
    $ExpectedHash = $null
    foreach ($line in (Get-Content -LiteralPath $SumsPath)) {
      if ($line -match '^([0-9a-fA-F]{64})\s+[*]?(.+)$') {
        $digest = $Matches[1].ToLowerInvariant()
        $fileEntry = $Matches[2].Trim()
        if ($fileEntry -eq $ArchiveName -or $fileEntry.EndsWith("/$ArchiveName") -or $fileEntry.EndsWith("\$ArchiveName")) {
          $ExpectedHash = $digest
          break
        }
      }
    }
    if (-not $ExpectedHash) {
      throw "Archive $ArchiveName missing from SHA256SUMS.txt"
    }
    $ActualHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $ArchivePath).Hash.ToLowerInvariant()
    if ($ActualHash -ne $ExpectedHash) {
      throw "SHA-256 checksum mismatch for $ArchiveName (expected $ExpectedHash, got $ActualHash)."
    }

    Assert-TarSafety -ArchivePath $ArchivePath -TarExe $TarExe

    $ExtractDir = Join-Path $TmpDir "extract"
    New-Item -ItemType Directory -Path $ExtractDir -Force | Out-Null
    & $TarExe -xzf $ArchivePath -C $ExtractDir
    if ($LASTEXITCODE -ne 0) {
      throw "Failed to extract $ArchiveName"
    }

    $ExtractedRoot = $null
    if ((Test-Path -LiteralPath (Join-Path $ExtractDir "dist\cli.js")) -and (Test-Path -LiteralPath (Join-Path $ExtractDir "package.json"))) {
      $ExtractedRoot = $ExtractDir
    } else {
      foreach ($dir in (Get-ChildItem -LiteralPath $ExtractDir -Directory)) {
        if ((Test-Path -LiteralPath (Join-Path $dir.FullName "dist\cli.js")) -and (Test-Path -LiteralPath (Join-Path $dir.FullName "package.json"))) {
          $ExtractedRoot = $dir.FullName
          break
        }
      }
    }
    if (-not $ExtractedRoot) {
      throw "Release archive $ArchiveName is missing pre-built dist\cli.js."
    }

    $BackupDir = Join-Path $TmpDir "backup-current"
    if (Test-Path -LiteralPath $CurrentDir) {
      Move-Item -LiteralPath $CurrentDir -Destination $BackupDir
    }
    try {
      Move-Item -LiteralPath $ExtractedRoot -Destination $CurrentDir
    } catch {
      if ((Test-Path -LiteralPath $BackupDir) -and -not (Test-Path -LiteralPath $CurrentDir)) {
        Move-Item -LiteralPath $BackupDir -Destination $CurrentDir
      }
      throw
    }

    Write-LauncherShim (Join-Path $CurrentDir "dist\cli.js")
    $InstallSourceRoot = $CurrentDir
    Write-Host "Installed agy-tern $Tag to $CurrentDir"
  } finally {
    if (Test-Path -LiteralPath $TmpDir) {
      Remove-Item -LiteralPath $TmpDir -Recurse -Force -ErrorAction SilentlyContinue
    }
  }
}

Add-BinDirToUserPath
Install-TernBridgePlugin $InstallSourceRoot
Update-TernSettings

if (-not $NoDoctor) {
  Write-Host "`nRunning environment check (agy-tern --doctor)..."
  & $ShimPath --doctor
  if ($LASTEXITCODE -ne 0) {
    if ($LocalRoot) {
      Write-Warning "Setup linked, but agy was not detected or needs login. Fix the check above and run 'agy-tern --doctor'."
      exit 1
    } else {
      Write-Warning "Installed $ShimPath cleanly. Install or authenticate 'agy', then run 'agy-tern --doctor'."
    }
  }
}

Write-Host "`nReady! Open a new terminal (or run directly now) and run 'agy-tern' inside any project directory (upgrade later with 'agy-tern update')."
