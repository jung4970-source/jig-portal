#requires -Version 5.1
Add-Type -AssemblyName PresentationFramework
Add-Type -AssemblyName PresentationCore
Add-Type -AssemblyName WindowsBase

$ErrorActionPreference = 'Continue'

$PortalDir      = Split-Path -Parent $PSScriptRoot
$ProjectsRoot   = Split-Path -Parent $PortalDir
$PortalCompose  = Join-Path $PortalDir 'docker-compose.yml'
$ImageCompose   = Join-Path $ProjectsRoot 'qwen-image-studio\docker-compose.yml'
$GisCompose     = Join-Path $ProjectsRoot 'gis-network-monitor\docker-compose.yml'
$CloudflaredExe = 'C:\Program Files (x86)\cloudflared\cloudflared.exe'
$CloudflaredCfg = Join-Path $env:USERPROFILE '.cloudflared\config.yml'

$VirtualAiContainers = @(
  'virtual-ai-postgres',
  'virtual-ai-backend',
  'virtual-ai-backend-admin-memory-step432',
  'virtual-ai-stt-428-r1',
  'virtual-ai-stt-small-451',
  'virtual-ai-tts-437',
  'virtual-ai-live2d-web',
  'virtual-ai-web',
  'virtual-ai-admin-integration-step417'
)

[xml]$xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Title="JIG Project 통합 컨트롤러 (Virtual AI · Image Studio · Portal)"
        Width="590" Height="700" MinWidth="540" MinHeight="640"
        WindowStartupLocation="CenterScreen"
        Background="#090C14" Foreground="#EEF2FF"
        FontFamily="Malgun Gothic, Segoe UI">
  <Window.Resources>
    <Style TargetType="Button" x:Key="BaseBtn">
      <Setter Property="Foreground" Value="#EEF2FF"/>
      <Setter Property="Background" Value="#182034"/>
      <Setter Property="BorderBrush" Value="#2D3956"/>
      <Setter Property="BorderThickness" Value="1"/>
      <Setter Property="Padding" Value="10,9"/>
      <Setter Property="FontSize" Value="12.5"/>
      <Setter Property="FontWeight" Value="SemiBold"/>
      <Setter Property="Cursor" Value="Hand"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="Button">
            <Border x:Name="Bd"
                    Background="{TemplateBinding Background}"
                    BorderBrush="{TemplateBinding BorderBrush}"
                    BorderThickness="{TemplateBinding BorderThickness}"
                    CornerRadius="8"
                    Padding="{TemplateBinding Padding}">
              <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsMouseOver" Value="True">
                <Setter TargetName="Bd" Property="Opacity" Value="0.88"/>
              </Trigger>
              <Trigger Property="IsEnabled" Value="False">
                <Setter TargetName="Bd" Property="Opacity" Value="0.45"/>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>
    <Style TargetType="Button" x:Key="OnBtn" BasedOn="{StaticResource BaseBtn}">
      <Setter Property="Background" Value="#16A34A"/>
      <Setter Property="BorderBrush" Value="#22C55E"/>
      <Setter Property="FontSize" Value="14"/>
      <Setter Property="FontWeight" Value="Bold"/>
      <Setter Property="Padding" Value="14,12"/>
    </Style>
    <Style TargetType="Button" x:Key="OffBtn" BasedOn="{StaticResource BaseBtn}">
      <Setter Property="Background" Value="#B91C1C"/>
      <Setter Property="BorderBrush" Value="#EF4444"/>
      <Setter Property="FontSize" Value="14"/>
      <Setter Property="FontWeight" Value="Bold"/>
      <Setter Property="Padding" Value="14,12"/>
    </Style>
    <Style TargetType="Button" x:Key="AccentBtn" BasedOn="{StaticResource BaseBtn}">
      <Setter Property="Background" Value="#4F46E5"/>
      <Setter Property="BorderBrush" Value="#6366F1"/>
    </Style>
  </Window.Resources>

  <Grid Margin="18">
    <Grid.RowDefinitions>
      <RowDefinition Height="Auto"/>
      <RowDefinition Height="Auto"/>
      <RowDefinition Height="Auto"/>
      <RowDefinition Height="Auto"/>
      <RowDefinition Height="Auto"/>
      <RowDefinition Height="*"/>
    </Grid.RowDefinitions>

    <!-- Header -->
    <DockPanel Grid.Row="0" Margin="0,0,0,14">
      <StackPanel DockPanel.Dock="Left">
        <TextBlock Text="JIG Project 통합 컨트롤러" FontSize="19" FontWeight="Bold" Foreground="#F8FAFC"/>
        <TextBlock Text="Virtual AI(9개) · Qwen-Image 2.1(2개) · 메인 포털 · Cloudflare 터널 일괄 제어" FontSize="11.5" Foreground="#94A3B8" Margin="0,2,0,0"/>
      </StackPanel>
      <Button x:Name="BtnRefresh" Content="새로고침" Style="{StaticResource BaseBtn}" DockPanel.Dock="Right" Padding="10,6" FontSize="12" VerticalAlignment="Center"/>
    </DockPanel>

    <!-- Live Status Card -->
    <Border Grid.Row="1" Background="#121726" BorderBrush="#25304A" BorderThickness="1" CornerRadius="10" Padding="14" Margin="0,0,0,14">
      <Grid>
        <Grid.ColumnDefinitions>
          <ColumnDefinition Width="*"/>
          <ColumnDefinition Width="Auto"/>
        </Grid.ColumnDefinitions>
        <Grid.RowDefinitions>
          <RowDefinition Height="Auto"/>
          <RowDefinition Height="Auto"/>
          <RowDefinition Height="Auto"/>
          <RowDefinition Height="Auto"/>
          <RowDefinition Height="Auto"/>
        </Grid.RowDefinitions>

        <TextBlock Grid.Row="0" Grid.Column="0" Text="메인 포털 &amp; 통합 어드민 (:18090)" FontSize="13" Margin="0,4"/>
        <StackPanel Grid.Row="0" Grid.Column="1" Orientation="Horizontal" VerticalAlignment="Center">
          <Ellipse x:Name="DotPortal" Width="10" Height="10" Fill="#64748B" Margin="0,0,7,0"/>
          <TextBlock x:Name="TxtPortal" Text="확인 중..." FontSize="12.5" FontWeight="SemiBold"/>
        </StackPanel>

        <TextBlock Grid.Row="1" Grid.Column="0" Text="Virtual AI 채팅 스택 (TTS·STT·Live2D·Backend·DB)" FontSize="13" Margin="0,4"/>
        <StackPanel Grid.Row="1" Grid.Column="1" Orientation="Horizontal" VerticalAlignment="Center">
          <Ellipse x:Name="DotVai" Width="10" Height="10" Fill="#64748B" Margin="0,0,7,0"/>
          <TextBlock x:Name="TxtVai" Text="확인 중..." FontSize="12.5" FontWeight="SemiBold"/>
        </StackPanel>

        <TextBlock Grid.Row="2" Grid.Column="0" Text="Qwen-Image 2.1 스튜디오 (Web :8787 + GPU :1234)" FontSize="13" Margin="0,4"/>
        <StackPanel Grid.Row="2" Grid.Column="1" Orientation="Horizontal" VerticalAlignment="Center">
          <Ellipse x:Name="DotImg" Width="10" Height="10" Fill="#64748B" Margin="0,0,7,0"/>
          <TextBlock x:Name="TxtImg" Text="확인 중..." FontSize="12.5" FontWeight="SemiBold"/>
        </StackPanel>

        <TextBlock Grid.Row="3" Grid.Column="0" Text="Cloudflare 외부 터널 (https://jig-project.xyz)" FontSize="13" Margin="0,4"/>
        <StackPanel Grid.Row="3" Grid.Column="1" Orientation="Horizontal" VerticalAlignment="Center">
          <Ellipse x:Name="DotTunnel" Width="10" Height="10" Fill="#64748B" Margin="0,0,7,0"/>
          <TextBlock x:Name="TxtTunnel" Text="확인 중..." FontSize="12.5" FontWeight="SemiBold"/>
        </StackPanel>

        <TextBlock Grid.Row="4" Grid.Column="0" Text="로컬 Ollama 런타임 (:11434)" FontSize="13" Margin="0,4"/>
        <StackPanel Grid.Row="4" Grid.Column="1" Orientation="Horizontal" VerticalAlignment="Center">
          <Ellipse x:Name="DotOllama" Width="10" Height="10" Fill="#64748B" Margin="0,0,7,0"/>
          <TextBlock x:Name="TxtOllama" Text="확인 중..." FontSize="12.5" FontWeight="SemiBold"/>
        </StackPanel>
      </Grid>
    </Border>

    <!-- Master ON / OFF -->
    <Grid Grid.Row="2" Margin="0,0,0,10">
      <Grid.ColumnDefinitions>
        <ColumnDefinition Width="*"/>
        <ColumnDefinition Width="10"/>
        <ColumnDefinition Width="*"/>
      </Grid.ColumnDefinitions>
      <Button x:Name="BtnAllOn" Grid.Column="0" Content="▶ 전체 프로젝트 켜기 (ALL ON)" Style="{StaticResource OnBtn}"/>
      <Button x:Name="BtnAllOff" Grid.Column="2" Content="■ 전체 프로젝트 끄기 (ALL OFF)" Style="{StaticResource OffBtn}"/>
    </Grid>

    <!-- Group Toggle Row -->
    <Grid Grid.Row="3" Margin="0,0,0,10">
      <Grid.ColumnDefinitions>
        <ColumnDefinition Width="*"/>
        <ColumnDefinition Width="8"/>
        <ColumnDefinition Width="*"/>
        <ColumnDefinition Width="8"/>
        <ColumnDefinition Width="*"/>
        <ColumnDefinition Width="8"/>
        <ColumnDefinition Width="*"/>
      </Grid.ColumnDefinitions>
      <Button x:Name="BtnToggleVai" Grid.Column="0" Content="Virtual AI 켜기/끄기" Style="{StaticResource BaseBtn}"/>
      <Button x:Name="BtnToggleImg" Grid.Column="2" Content="이미지 생성 켜기/끄기" Style="{StaticResource BaseBtn}"/>
      <Button x:Name="BtnToggleTunnel" Grid.Column="4" Content="터널 켜기/끄기" Style="{StaticResource BaseBtn}"/>
      <Button x:Name="BtnUnloadVram" Grid.Column="6" Content="VRAM 비우기" Style="{StaticResource AccentBtn}"/>
    </Grid>

    <!-- Quick Links Row -->
    <Grid Grid.Row="4" Margin="0,0,0,12">
      <Grid.ColumnDefinitions>
        <ColumnDefinition Width="*"/>
        <ColumnDefinition Width="8"/>
        <ColumnDefinition Width="*"/>
        <ColumnDefinition Width="8"/>
        <ColumnDefinition Width="*"/>
        <ColumnDefinition Width="8"/>
        <ColumnDefinition Width="*"/>
      </Grid.ColumnDefinitions>
      <Button x:Name="BtnOpenMain" Grid.Column="0" Content="🏠 메인 (/)" Style="{StaticResource BaseBtn}" FontSize="12"/>
      <Button x:Name="BtnOpenVai" Grid.Column="2" Content="💬 Virtual AI" Style="{StaticResource BaseBtn}" FontSize="12"/>
      <Button x:Name="BtnOpenImg" Grid.Column="4" Content="🎨 이미지 생성" Style="{StaticResource BaseBtn}" FontSize="12"/>
      <Button x:Name="BtnOpenAdmin" Grid.Column="6" Content="⚙ 통합 관리" Style="{StaticResource BaseBtn}" FontSize="12"/>
    </Grid>

    <!-- Log Box -->
    <Border Grid.Row="5" Background="#07090F" BorderBrush="#25304A" BorderThickness="1" CornerRadius="8" Padding="10">
      <DockPanel>
        <TextBlock DockPanel.Dock="Top" Text="실행 로그" FontSize="11.5" Foreground="#64748B" Margin="0,0,0,6"/>
        <TextBox x:Name="TxtLog" IsReadOnly="True" TextWrapping="Wrap" VerticalScrollBarVisibility="Auto"
                 Background="Transparent" Foreground="#CBD5E1" BorderThickness="0"
                 FontFamily="Consolas, Malgun Gothic" FontSize="11.5"/>
      </DockPanel>
    </Border>
  </Grid>
</Window>
'@

$reader = New-Object System.Xml.XmlNodeReader $xaml
$window = [Windows.Markup.XamlReader]::Load($reader)

$BtnRefresh      = $window.FindName('BtnRefresh')
$BtnAllOn        = $window.FindName('BtnAllOn')
$BtnAllOff       = $window.FindName('BtnAllOff')
$BtnToggleVai    = $window.FindName('BtnToggleVai')
$BtnToggleImg    = $window.FindName('BtnToggleImg')
$BtnToggleTunnel = $window.FindName('BtnToggleTunnel')
$BtnUnloadVram   = $window.FindName('BtnUnloadVram')
$BtnOpenMain     = $window.FindName('BtnOpenMain')
$BtnOpenVai      = $window.FindName('BtnOpenVai')
$BtnOpenImg      = $window.FindName('BtnOpenImg')
$BtnOpenAdmin    = $window.FindName('BtnOpenAdmin')

$DotPortal = $window.FindName('DotPortal'); $TxtPortal = $window.FindName('TxtPortal')
$DotVai    = $window.FindName('DotVai');    $TxtVai    = $window.FindName('TxtVai')
$DotImg    = $window.FindName('DotImg');    $TxtImg    = $window.FindName('TxtImg')
$DotTunnel = $window.FindName('DotTunnel'); $TxtTunnel = $window.FindName('TxtTunnel')
$DotOllama = $window.FindName('DotOllama'); $TxtOllama = $window.FindName('TxtOllama')
$TxtLog    = $window.FindName('TxtLog')

$script:IsBusy = $false
$script:ActiveJob = $null
$script:VaiRunning = $false
$script:ImgRunning = $false
$script:TunnelRunning = $false

function Write-UiLog([string]$Message) {
  $ts = (Get-Date).ToString('HH:mm:ss')
  $window.Dispatcher.Invoke([Action]{
    $TxtLog.AppendText("[$ts] $Message`r`n")
    $TxtLog.ScrollToEnd()
  })
}

function Set-ControlsEnabled([bool]$Enabled) {
  $script:IsBusy = -not $Enabled
  $window.Dispatcher.Invoke([Action]{
    foreach ($b in @($BtnAllOn, $BtnAllOff, $BtnToggleVai, $BtnToggleImg, $BtnToggleTunnel, $BtnUnloadVram, $BtnRefresh)) {
      $b.IsEnabled = $Enabled
    }
  })
}

function Set-Dot($Dot, $Txt, [bool]$Online, [string]$OnText, [string]$OffText, [string]$Color = '#22C55E') {
  $bc = New-Object System.Windows.Media.BrushConverter
  if ($Online) {
    $Dot.Fill = $bc.ConvertFromString($Color)
    $Txt.Text = $OnText
    $Txt.Foreground = $bc.ConvertFromString('#DCFCE7')
  } else {
    $Dot.Fill = $bc.ConvertFromString('#475569')
    $Txt.Text = $OffText
    $Txt.Foreground = $bc.ConvertFromString('#94A3B8')
  }
}

function Test-Port([int]$Port) {
  try {
    $c = New-Object System.Net.Sockets.TcpClient
    $ar = $c.BeginConnect('127.0.0.1', $Port, $null, $null)
    $ok = $ar.AsyncWaitHandle.WaitOne(350, $false)
    if ($ok -and $c.Connected) { $c.EndConnect($ar); $c.Close(); return $true }
    $c.Close()
  } catch {}
  return $false
}

function Get-TunnelRunning {
  if (Get-Process -Name 'cloudflared' -ErrorAction SilentlyContinue) { return $true }
  $svc = Get-Service -Name 'cloudflared' -ErrorAction SilentlyContinue
  return ($null -ne $svc -and $svc.Status -eq 'Running')
}

function Refresh-Status {
  if ($script:IsBusy) { return }
  $portalOn = Test-Port 18090
  $vaiWeb   = Test-Port 18080
  $vaiBe    = Test-Port 8000
  $imgWeb   = Test-Port 8787
  $imgGpu   = Test-Port 1234
  $ollamaOn = Test-Port 11434
  $tunOn    = Get-TunnelRunning

  $script:VaiRunning = ($vaiWeb -or $vaiBe)
  $script:ImgRunning = ($imgWeb -or $imgGpu)
  $script:TunnelRunning = $tunOn

  Set-Dot $DotPortal $TxtPortal $portalOn '실행 중 (ON)' '중지됨 (OFF)' '#22C55E'
  Set-Dot $DotVai $TxtVai ($vaiWeb -and $vaiBe) '실행 중 (전체 정상)' ($(if ($vaiWeb -or $vaiBe) { '일부 실행 중' } else { '중지됨 (OFF)' })) '#22C55E'
  Set-Dot $DotImg $TxtImg ($imgWeb -and $imgGpu) '실행 중 (Web + GPU)' ($(if ($imgWeb) { 'Web만 실행 중' } else { '중지됨 (OFF)' })) '#22C55E'
  Set-Dot $DotTunnel $TxtTunnel $tunOn '연결됨 (외부 공개 ON)' '중지됨 (로컬 전용)' '#22D3EE'
  Set-Dot $DotOllama $TxtOllama $ollamaOn '실행 중' '오프라인' '#38BDF8'

  $BtnToggleVai.Content = if ($script:VaiRunning) { 'Virtual AI 끄기' } else { 'Virtual AI 켜기' }
  $BtnToggleImg.Content = if ($script:ImgRunning) { '이미지 생성 끄기' } else { '이미지 생성 켜기' }
  $BtnToggleTunnel.Content = if ($tunOn) { '터널 끄기' } else { '터널 켜기' }
}

function Start-BgJob([string]$Label, [scriptblock]$Work) {
  if ($script:IsBusy) { return }
  Set-ControlsEnabled $false
  Write-UiLog "$Label 시작..."

  $iss = [System.Management.Automation.Runspaces.InitialSessionState]::CreateDefault()
  $rs = [System.Management.Automation.Runspaces.RunspaceFactory]::CreateRunspace($iss)
  $rs.Open()
  $ps = [PowerShell]::Create()
  $ps.Runspace = $rs

  $null = $ps.AddScript({
    param($WorkBlock, $PortalCompose, $ImageCompose, $VirtualAiContainers, $CloudflaredExe, $CloudflaredCfg)
    Import-Module Microsoft.PowerShell.Management -ErrorAction SilentlyContinue
    Import-Module Microsoft.PowerShell.Utility -ErrorAction SilentlyContinue
    $logs = New-Object System.Collections.Generic.List[string]
    try {
      & $WorkBlock $logs $PortalCompose $ImageCompose $VirtualAiContainers $CloudflaredExe $CloudflaredCfg
    } catch {
      $logs.Add("오류: $($_.Exception.Message)")
    }
    foreach ($l in $logs) { Write-Output $l }
  }).AddArgument($Work).AddArgument($PortalCompose).AddArgument($ImageCompose).AddArgument($VirtualAiContainers).AddArgument($CloudflaredExe).AddArgument($CloudflaredCfg)

  $handle = $ps.BeginInvoke()
  $poll = New-Object System.Windows.Threading.DispatcherTimer
  $poll.Interval = [TimeSpan]::FromMilliseconds(250)
  $script:ActiveJob = @{ Ps = $ps; Runspace = $rs; Handle = $handle; Poll = $poll }

  $poll.Add_Tick({
    $job = $script:ActiveJob
    if ($null -eq $job) { return }
    if ($job.Handle.IsCompleted) {
      $job.Poll.Stop()
      $script:ActiveJob = $null
      try {
        $result = $job.Ps.EndInvoke($job.Handle)
        foreach ($line in $result) {
          if ($null -ne $line -and "$line".Trim() -ne '') { Write-UiLog "$line" }
        }
      } catch {
        Write-UiLog "실행 예외: $($_.Exception.Message)"
      } finally {
        $job.Ps.Dispose()
        $job.Runspace.Close()
        $job.Runspace.Dispose()
        Set-ControlsEnabled $true
        Refresh-Status
      }
    }
  })
  $poll.Start()
}

$BtnRefresh.Add_Click({ Refresh-Status; Write-UiLog '상태를 새로고침했습니다.' })

$BtnAllOn.Add_Click({
  Start-BgJob '전체 프로젝트 켜기 (Portal + Virtual AI + Image Studio + Tunnel)' {
    param($logs, $PortalCompose, $ImageCompose, $VirtualAiContainers, $CloudflaredExe, $CloudflaredCfg)
    & docker compose -f $PortalCompose up -d 2>&1 | Out-Null
    $logs.Add('1/4 메인 포털 & 통합 어드민(:18090) 시작 완료')

    foreach ($c in $VirtualAiContainers) {
      & docker start $c 2>&1 | Out-Null
      if ($c -eq 'virtual-ai-postgres') { [System.Threading.Thread]::Sleep(3000) }
    }
    $logs.Add('2/4 Virtual AI 9개 컨테이너 시작 완료')

    & docker compose -f $ImageCompose --profile gpu up -d 2>&1 | Out-Null
    $logs.Add('3/5 Qwen-Image 2.1 스튜디오(Web + GPU) 시작 완료')

    $gisComposePath = Join-Path (Split-Path -Parent (Split-Path -Parent $PortalCompose)) 'gis-network-monitor\docker-compose.yml'
    if (Test-Path $gisComposePath) {
      & docker compose -f $gisComposePath up -d 2>&1 | Out-Null
      $logs.Add('4/5 GeoPulse GIS 네트워크 관제(:18095 + PostGIS) 시작 완료')
    }

    $svc = Get-Service -Name 'cloudflared' -ErrorAction SilentlyContinue
    if ($svc) {
      Get-Process -Name 'cloudflared' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
      if ($svc.Status -eq 'Running') {
        Restart-Service -Name 'cloudflared' -ErrorAction SilentlyContinue
      } else {
        Start-Service -Name 'cloudflared' -ErrorAction SilentlyContinue
      }
      [System.Threading.Thread]::Sleep(2000)
      $logs.Add('5/5 Cloudflare Windows 서비스 연결 완료 (https://jig-project.xyz/)')
    } elseif ((Test-Path $CloudflaredExe) -and -not (Get-Process -Name 'cloudflared' -ErrorAction SilentlyContinue)) {
      Start-Process -FilePath $CloudflaredExe -ArgumentList @('tunnel','--config',$CloudflaredCfg,'run') -WindowStyle Hidden
      [System.Threading.Thread]::Sleep(2000)
      $logs.Add('5/5 Cloudflare 터널 연결 완료 (https://jig-project.xyz/)')
    } else {
      $logs.Add('5/5 Cloudflare 터널 이미 실행 중 또는 바이너리 미발견')
    }
  }
})

$BtnAllOff.Add_Click({
  Start-BgJob '전체 프로젝트 끄기 (Tunnel + Image Studio + Virtual AI + Portal)' {
    param($logs, $PortalCompose, $ImageCompose, $VirtualAiContainers)
    $svc = Get-Service -Name 'cloudflared' -ErrorAction SilentlyContinue
    if ($svc -and $svc.Status -eq 'Running') {
      Stop-Service -Name 'cloudflared' -Force -ErrorAction SilentlyContinue
    }
    Get-Process -Name 'cloudflared' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    $logs.Add('1/4 Cloudflare 터널 중지 완료')

    & docker compose -f $ImageCompose --profile gpu stop 2>&1 | Out-Null
    $logs.Add('2/5 Qwen-Image 2.1 스튜디오 및 GPU 서버 중지 완료 (VRAM 해제)')

    $gisComposePath = Join-Path (Split-Path -Parent (Split-Path -Parent $PortalCompose)) 'gis-network-monitor\docker-compose.yml'
    if (Test-Path $gisComposePath) {
      & docker compose -f $gisComposePath stop 2>&1 | Out-Null
      $logs.Add('3/5 GeoPulse GIS 네트워크 관제 중지 완료')
    }

    $rev = @($VirtualAiContainers); [Array]::Reverse($rev)
    foreach ($c in $rev) { & docker stop -t 15 $c 2>&1 | Out-Null }
    $logs.Add('4/5 Virtual AI 9개 컨테이너 중지 완료')

    & docker compose -f $PortalCompose stop 2>&1 | Out-Null
    $logs.Add('5/5 메인 포털 게이트웨이 중지 완료')
  }
})

$BtnToggleVai.Add_Click({
  if ($script:VaiRunning) {
    Start-BgJob 'Virtual AI 9개 컨테이너 끄기' {
      param($logs, $PortalCompose, $ImageCompose, $VirtualAiContainers)
      $rev = @($VirtualAiContainers); [Array]::Reverse($rev)
      foreach ($c in $rev) { & docker stop -t 15 $c 2>&1 | Out-Null }
      $logs.Add('Virtual AI 9개 컨테이너를 모두 중지했습니다.')
    }
  } else {
    Start-BgJob 'Virtual AI 9개 컨테이너 켜기' {
      param($logs, $PortalCompose, $ImageCompose, $VirtualAiContainers)
      foreach ($c in $VirtualAiContainers) {
        & docker start $c 2>&1 | Out-Null
        if ($c -eq 'virtual-ai-postgres') { [System.Threading.Thread]::Sleep(3000) }
      }
      $logs.Add('Virtual AI 9개 컨테이너를 모두 시작했습니다.')
    }
  }
})

$BtnToggleImg.Add_Click({
  if ($script:ImgRunning) {
    Start-BgJob 'Qwen-Image 2.1 스튜디오 끄기' {
      param($logs, $PortalCompose, $ImageCompose)
      & docker compose -f $ImageCompose --profile gpu stop 2>&1 | Out-Null
      $logs.Add('Qwen-Image 2.1 웹 및 GPU 서버를 중지했습니다. (VRAM 해제)')
    }
  } else {
    Start-BgJob 'Qwen-Image 2.1 스튜디오 켜기' {
      param($logs, $PortalCompose, $ImageCompose)
      & docker compose -f $ImageCompose --profile gpu up -d 2>&1 | Out-Null
      $logs.Add('Qwen-Image 2.1 웹 및 GPU 서버를 시작했습니다.')
    }
  }
})

$BtnToggleTunnel.Add_Click({
  if ($script:TunnelRunning) {
    Start-BgJob 'Cloudflare 터널 끄기' {
      param($logs)
      $svc = Get-Service -Name 'cloudflared' -ErrorAction SilentlyContinue
      if ($svc -and $svc.Status -eq 'Running') { Stop-Service -Name 'cloudflared' -Force -ErrorAction SilentlyContinue }
      Get-Process -Name 'cloudflared' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
      $logs.Add('Cloudflare 터널을 중지했습니다.')
    }
  } else {
    Start-BgJob 'Cloudflare 터널 켜기' {
      param($logs, $PortalCompose, $ImageCompose, $VirtualAiContainers, $CloudflaredExe, $CloudflaredCfg)
      $svc = Get-Service -Name 'cloudflared' -ErrorAction SilentlyContinue
      if ($svc) {
        Start-Service -Name 'cloudflared' -ErrorAction SilentlyContinue
      } else {
        Start-Process -FilePath $CloudflaredExe -ArgumentList @('tunnel','--config',$CloudflaredCfg,'run') -WindowStyle Hidden
      }
      [System.Threading.Thread]::Sleep(2000)
      $logs.Add('Cloudflare 터널을 시작했습니다. (https://jig-project.xyz/)')
    }
  }
})

$BtnUnloadVram.Add_Click({
  Start-BgJob 'Ollama GPU VRAM 모델 언로드' {
    param($logs)
    try {
      $ps = Invoke-RestMethod 'http://127.0.0.1:11434/api/ps' -TimeoutSec 3
      $models = @($ps.models)
      if ($models.Count -eq 0) {
        $logs.Add('현재 Ollama에 로드된 모델이 없습니다.')
        return
      }
      foreach ($m in $models) {
        $body = "{`"model`":`"$($m.name)`",`"keep_alive`":0}"
        Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/generate' -Method Post -ContentType 'application/json' -Body $body -TimeoutSec 5 | Out-Null
        $logs.Add("언로드 완료: $($m.name)")
      }
    } catch {
      $logs.Add("Ollama 연결 실패: $($_.Exception.Message)")
    }
  }
})

$BtnOpenMain.Add_Click({ Start-Process 'https://jig-project.xyz/' })
$BtnOpenVai.Add_Click({ Start-Process 'https://jig-project.xyz/virtual-ai' })
$BtnOpenImg.Add_Click({ Start-Process 'https://jig-project.xyz/make-image/' })
$BtnOpenAdmin.Add_Click({ Start-Process 'https://jig-project.xyz/admin' })

$timer = New-Object System.Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromSeconds(3)
$timer.Add_Tick({ Refresh-Status })
$timer.Start()

$window.Add_Loaded({
  Refresh-Status
  Write-UiLog 'JIG Project 통합 컨트롤러가 준비되었습니다.'
})

$null = $window.ShowDialog()
