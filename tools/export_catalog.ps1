# Export every table of an AutoCAD Electrical catalog .mdb to UTF-8 CSV (read-only).
# Usage: powershell -File export_catalog.ps1 <out dir> <path to default_cat.mdb>
$dst = $args[0]; New-Item -ItemType Directory -Force $dst | Out-Null
$c = New-Object System.Data.Odbc.OdbcConnection("Driver={Microsoft Access Driver (*.mdb, *.accdb)};Dbq=$PSScriptRoot\cat.mdb;ReadOnly=1")
$c.Open()
$enc = [Text.UTF8Encoding]::new($false)
foreach ($r in ($c.GetSchema("Tables") | Where-Object TABLE_TYPE -eq "TABLE")) {
  $n = $r.TABLE_NAME
  $cmd = $c.CreateCommand(); $cmd.CommandText = "SELECT * FROM [$n]"; $rd = $cmd.ExecuteReader()
  $w = [IO.StreamWriter]::new("$dst\$n.csv", $false, $enc)
  $q = { param($v) if ($v -is [DBNull]) { '' } else { $s = [string]$v; if ($s -match '[",\r\n]') { '"' + $s.Replace('"','""') + '"' } else { $s } } }
  $w.WriteLine(((0..($rd.FieldCount-1)) | ForEach-Object { & $q $rd.GetName($_) }) -join ',')
  while ($rd.Read()) { $w.WriteLine(((0..($rd.FieldCount-1)) | ForEach-Object { & $q $rd.GetValue($_) }) -join ',') }
  $w.Close(); $rd.Close()
}
$c.Close()
