# يشغّل بوت مدرستي مرة وحدة (المجدول يناديه)
param([switch]$Show)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$Dir = $PSScriptRoot
$Log = Join-Path $Dir 'bot.log'

$s = Import-Clixml (Join-Path $Dir 'secrets.xml')
function Plain($enc) { [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR(($enc | ConvertTo-SecureString))) }
$env:MADRASATI_EMAIL    = $s.Email
$env:MADRASATI_PASSWORD = Plain $s.Password
$env:BOT_TOKEN          = Plain $s.Token
$env:BOT_PROFILE_DIR    = Join-Path $Dir 'profile'
$env:BOT_BROWSER_CHANNEL = 'msedge'

$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')
# تحديث تلقائي لملفات البوت من GitHub (لو ما فيه نت يكمل بالنسخة الموجودة)
foreach ($f in 'lib.mjs','parse.mjs','madrasati.mjs') {
  try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 20 "https://raw.githubusercontent.com/goalalshghl-glitch/homework/main/bot/$f" -OutFile (Join-Path $Dir "$f.new"); Move-Item -Force (Join-Path $Dir "$f.new") (Join-Path $Dir $f) } catch { Remove-Item (Join-Path $Dir "$f.new") -ErrorAction SilentlyContinue }
}
$ErrorActionPreference = 'Continue'   # node يكتب على stderr، وهذا مو خطأ
Push-Location $Dir
$out = & node madrasati.mjs 2>&1 | ForEach-Object { "$_" }
$code = $LASTEXITCODE
Pop-Location
Remove-Item Env:MADRASATI_PASSWORD, Env:BOT_TOKEN -ErrorAction SilentlyContinue

$stamp = Get-Date -Format 'yyyy-MM-dd HH:mm'
Add-Content -Path $Log -Encoding UTF8 -Value (@("--- $stamp (exit $code)") + $out)
# نخلي السجل صغير
$lines = Get-Content $Log -Encoding UTF8
if ($lines.Count -gt 600) { $lines | Select-Object -Last 400 | Set-Content $Log -Encoding UTF8 }
if ($Show) { $out | ForEach-Object { Write-Host $_ } }
exit $code
