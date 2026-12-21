Get-CimInstance Win32_Process -Filter "Name='node.exe'" | ForEach-Object {
  $cmd = $_.CommandLine
  if ($cmd -and $cmd.Length -gt 110) { $cmd = $cmd.Substring(0, 110) }
  $_.ProcessId.ToString() + ' ' + $cmd
}
