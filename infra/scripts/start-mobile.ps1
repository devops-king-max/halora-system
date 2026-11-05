param(
    [string]$LanIp,
    [switch]$Build,
    [switch]$BackendOnly,
    [switch]$CheckOnly
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$OutputEncoding = [Console]::OutputEncoding
$workspaceRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$networkInterfaces = @([Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() |
    Where-Object { $_.OperationalStatus -eq 'Up' })
if ([string]::IsNullOrWhiteSpace($LanIp)) {
    # Prefer Wi-Fi for Expo Go, then Ethernet. A default IPv4 gateway excludes
    # loopback, disconnected adapters and the usual Docker/WSL virtual adapters.
    $candidates = @(foreach ($networkInterface in $networkInterfaces) {
        $kind = $networkInterface.NetworkInterfaceType
        if ($kind -notin @([Net.NetworkInformation.NetworkInterfaceType]::Wireless80211,
                [Net.NetworkInformation.NetworkInterfaceType]::Ethernet)) { continue }
        $properties = $networkInterface.GetIPProperties()
        $gateways = @($properties.GatewayAddresses | Where-Object {
            $_.Address.AddressFamily -eq [Net.Sockets.AddressFamily]::InterNetwork -and
            $_.Address.ToString() -ne '0.0.0.0'
        })
        if ($gateways.Count -eq 0) { continue }
        foreach ($unicast in $properties.UnicastAddresses) {
            $address = $unicast.Address
            if ($address.AddressFamily -ne [Net.Sockets.AddressFamily]::InterNetwork -or
                [Net.IPAddress]::IsLoopback($address) -or $address.ToString().StartsWith('169.254.')) { continue }
            [PSCustomObject]@{
                Address = $address.ToString()
                Priority = if ($kind -eq [Net.NetworkInformation.NetworkInterfaceType]::Wireless80211) { 0 } else { 1 }
                InterfaceName = $networkInterface.Name
            }
        }
    })
    $selected = $candidates | Sort-Object Priority, InterfaceName, Address | Select-Object -First 1
    if (-not $selected) { throw 'Không tìm thấy IPv4 Wi-Fi/Ethernet có gateway. Kết nối mạng rồi chạy lại cùng lệnh.' }
    $LanIp = $selected.Address
    Write-Host "Mạng sử dụng: $($selected.InterfaceName) ($LanIp)"
}
$parsedIp = $null
if (-not [Net.IPAddress]::TryParse($LanIp, [ref]$parsedIp) -or
    $parsedIp.AddressFamily -ne [Net.Sockets.AddressFamily]::InterNetwork -or
    [Net.IPAddress]::IsLoopback($parsedIp) -or $LanIp -eq '0.0.0.0') {
    throw 'LanIp phải là IPv4 của máy backend mà điện thoại truy cập được.'
}
$localIps = $networkInterfaces |
    ForEach-Object { $_.GetIPProperties().UnicastAddresses } |
    ForEach-Object { $_.Address.ToString() }
if ($LanIp -notin $localIps) { throw 'LanIp không thuộc card mạng đang hoạt động trên máy này. Kiểm tra lại bằng ipconfig.' }

function Get-DockerEngineType {
    # Windows PowerShell 5.1 biến stderr của lệnh native thành lỗi chặn khi
    # ErrorActionPreference = Stop; tạm hạ mức để chỉ dựa vào mã thoát.
    $previousPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & docker info --format '{{.OSType}}' 2>$null
        if ($LASTEXITCODE -ne 0) { return $null }
        return ($output | Select-Object -First 1)
    } catch {
        return $null
    } finally {
        $ErrorActionPreference = $previousPreference
    }
}

$engine = Get-DockerEngineType
if (-not $engine) {
    # Docker Desktop có thể cài cho toàn máy hoặc riêng người dùng.
    $desktopCandidates = @(
        (Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'),
        (Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\Docker Desktop.exe'),
        (Join-Path $env:LOCALAPPDATA 'Docker\Docker Desktop.exe')
    )
    $dockerCli = Get-Command docker -ErrorAction SilentlyContinue
    if ($dockerCli) {
        # ...\resources\bin\docker.exe -> ...\Docker Desktop.exe
        $desktopCandidates += Join-Path (Split-Path (Split-Path (Split-Path $dockerCli.Source))) 'Docker Desktop.exe'
    }
    $dockerDesktop = $desktopCandidates | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
    if (-not (Get-Process -Name 'Docker Desktop' -ErrorAction SilentlyContinue)) {
        if (-not $dockerDesktop) {
            throw 'Không tìm thấy Docker Desktop. Mở Docker Desktop và chờ Linux Engine sẵn sàng, rồi chạy lại cùng lệnh.'
        }
        Write-Host 'Docker Desktop chưa chạy, đang khởi động...'
        Start-Process -FilePath $dockerDesktop | Out-Null
    } else {
        Write-Host 'Đang chờ Docker Engine sẵn sàng...'
    }
    $deadline = (Get-Date).AddSeconds(180)
    while (-not $engine -and (Get-Date) -lt $deadline) {
        Start-Sleep -Seconds 3
        $engine = Get-DockerEngineType
    }
}
if ($engine -ne 'linux') {
    throw 'Mở Docker Desktop và chờ Linux Engine sẵn sàng, rồi chạy lại cùng lệnh.'
}

$sessionFile = Join-Path ([Environment]::GetFolderPath('UserProfile')) '.expo/state.json'
if (-not $BackendOnly) {
    if (-not (Test-Path -LiteralPath $sessionFile -PathType Leaf)) {
        throw 'Chưa đăng nhập Expo. Chạy npx.cmd expo login --browser trong halora-mobile trước.'
    }
    $sessionState = Get-Content -LiteralPath $sessionFile -Raw | ConvertFrom-Json
    if (-not $sessionState.auth) { throw 'Phiên Expo chưa có. Hoàn tất npx.cmd expo login --browser trước.' }
}

if ($CheckOnly) {
    # Check the exact Compose overlays with temporary process-only settings.
    # Do not write .env/mobile.env, rebuild images or change containers here.
    $previousLanIp = $env:HALORA_LAN_IP
    $previousSessionFile = $env:EXPO_SESSION_FILE
    Push-Location $workspaceRoot
    try {
        $env:HALORA_LAN_IP = $LanIp
        $env:EXPO_SESSION_FILE = $sessionFile.Replace('\', '/')
        $checkArgs = @('compose', '--env-file', '.env', '-f', 'compose.yaml', '-f', 'compose.mobile.yaml')
        if (-not $BackendOnly) { $checkArgs += @('--profile', 'mobile') }
        & docker @checkArgs config --quiet
        if ($LASTEXITCODE -ne 0) { throw 'Cấu hình Docker không hợp lệ.' }
        Write-Host 'Kiểm tra đạt: IP, Docker Linux, phiên Expo và cấu hình Compose. Chưa rebuild hoặc thay đổi container.'
    } finally {
        $env:HALORA_LAN_IP = $previousLanIp
        $env:EXPO_SESSION_FILE = $previousSessionFile
        Pop-Location
    }
    return
}

$localFolder = Join-Path $workspaceRoot '.local'
New-Item -ItemType Directory -Path $localFolder -Force | Out-Null
$mobileEnv = Join-Path $localFolder 'mobile.env'
$sessionPath = $sessionFile.Replace('\', '/')
@(
    "HALORA_LAN_IP=$LanIp"
    "EXPO_SESSION_FILE='$sessionPath'"
) | Set-Content -LiteralPath $mobileEnv -Encoding utf8

# Chỉ thay địa chỉ API; giữ nguyên các biến cục bộ khác.
$appEnv = Join-Path $workspaceRoot 'halora-mobile/.env'
$appLines = if (Test-Path -LiteralPath $appEnv) { @(Get-Content -LiteralPath $appEnv) } else { @() }
$apiSetting = "EXPO_PUBLIC_API_URL=http://${LanIp}:3000/api/v1"
$hasApiSetting = $false
$appLines = @($appLines | ForEach-Object {
    if ($_ -match '^\s*EXPO_PUBLIC_API_URL=') { $hasApiSetting = $true; $apiSetting } else { $_ }
})
if (-not $hasApiSetting) { $appLines += $apiSetting }
$appLines | Set-Content -LiteralPath $appEnv -Encoding utf8

Push-Location $workspaceRoot
try {
    # File gốc giữ secret; mobile.env chỉ chứa IP và đường dẫn phiên trên máy.
    $composeArgs = @('compose', '--env-file', '.env', '--env-file', '.local/mobile.env', '-f', 'compose.yaml', '-f', 'compose.mobile.yaml')
    if (-not $BackendOnly) { $composeArgs += @('--profile', 'mobile') }
    & docker @composeArgs config --quiet
    if ($LASTEXITCODE -ne 0) { throw 'Cấu hình Docker không hợp lệ.' }
    $upArgs = @('up', '-d', '--wait', '--wait-timeout', '180')
    if ($Build) { $upArgs += '--build' }
    $services = @('api', 'admin', 'storefront')
    if (-not $BackendOnly) { $services += 'mobile' }
    & docker @composeArgs @upArgs @services
    if ($LASTEXITCODE -ne 0) { throw 'Docker chưa sẵn sàng. Xem docker compose ps/logs; không xóa volume.' }
    $readiness = Invoke-RestMethod -Uri "http://${LanIp}:3000/api/v1/ready" -TimeoutSec 15
    if ($readiness.data.status -ne 'ready') { throw 'API chưa báo ready.' }
    Write-Host "API: http://${LanIp}:3000/api/v1"
    if (-not $BackendOnly) { Write-Host "Expo Go: exp://${LanIp}:8084 (đăng nhập Expo Go cùng tài khoản Expo CLI)" }
} finally {
    Pop-Location
}
