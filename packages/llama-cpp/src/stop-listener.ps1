param(
    [Parameter(Mandatory = $true)][ValidateRange(1, 65535)][int]$Port,
    [Parameter(Mandatory = $true)][string]$ExecutablePath
)
$ErrorActionPreference = 'Stop'
$expected = (Get-Item -LiteralPath $ExecutablePath -ErrorAction Stop).FullName
$listeners = @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
$processes = @()
foreach ($processId in @($listeners.OwningProcess | Sort-Object -Unique)) {
    $process = Get-Process -Id $processId -ErrorAction Stop
    $null = $process.Handle
    if (-not [string]::Equals($process.Path, $expected, [StringComparison]::OrdinalIgnoreCase)) {
        throw "Port $Port belongs to a different executable; no shutdown was performed."
    }
    $processes += $process
}
foreach ($process in $processes) {
    $process.Kill()
    if (-not $process.WaitForExit(10000)) { throw "Selected server did not exit within ten seconds." }
}
