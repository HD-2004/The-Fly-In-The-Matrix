# Start camwatch at logon with Windows Task Scheduler (plan task 9.5). Not run automatically:
# installing a scheduled task changes the system, so the owner runs this by hand.
#
#   powershell -ExecutionPolicy Bypass -File tools\autostart.ps1 install     # add the task
#   powershell -ExecutionPolicy Bypass -File tools\autostart.ps1 status
#   powershell -ExecutionPolicy Bypass -File tools\autostart.ps1 uninstall   # undo
#
# Runs as the logged-in user, so config.yaml, .env and the venv next to this folder are found.
# Restarts every minute after a crash, no time limit. Same commands as README "Run at boot".
param([Parameter(Mandatory = $true)][ValidateSet("install", "uninstall", "status")][string]$Action,
      [string]$Config = "config.yaml", [string]$TaskName = "camwatch")

$root = Split-Path -Parent $PSScriptRoot
$py = Join-Path $root ".venv\Scripts\python.exe"
switch ($Action) {
  "install" {
    if (-not (Test-Path $py)) { throw "venv not found: $py" }
    if (-not (Test-Path (Join-Path $root $Config))) { throw "config not found: $(Join-Path $root $Config)" }
    $a = New-ScheduledTaskAction -Execute $py -Argument "-m camwatch run -c $Config" -WorkingDirectory $root
    $t = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
    $s = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit 0 `
         -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
    Register-ScheduledTask -TaskName $TaskName -Action $a -Trigger $t -Settings $s | Out-Null
    Write-Output "installed task '$TaskName'. Undo: tools\autostart.ps1 uninstall"
  }
  "uninstall" {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    Write-Output "removed task '$TaskName' (if it existed)"
  }
  "status" {
    $x = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    if ($x) { Write-Output "$TaskName : $($x.State)" } else { Write-Output "$TaskName : not installed" }
  }
}
