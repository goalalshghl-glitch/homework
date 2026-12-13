# تثبيت بوت مدرستي على الكمبيوتر
# يشتغل بأمر واحد في PowerShell:
#   irm https://raw.githubusercontent.com/goalalshghl-glitch/homework/main/bot/windows/setup.ps1 | iex
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$Dir  = Join-Path $env:LOCALAPPDATA 'MadrasatiBot'
$Raw  = 'https://raw.githubusercontent.com/goalalshghl-glitch/homework/main/bot'
$Task = 'Madrasati Bot'

function Say($t, $c = 'Cyan') { Write-Host $t -ForegroundColor $c }

Say "`n=== تثبيت بوت مدرستي ===`n"

# ١) Node.js
function Refresh-Path { $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User') }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Say '١) تثبيت Node.js من مايكروسوفت (winget)...'
  winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements --silent
  Refresh-Path
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'ما انثبت Node.js. سكّر PowerShell وافتحه من جديد وشغّل الأمر مرة ثانية.' }
} else { Say '١) Node.js موجود ✓' }
$Node = (Get-Command node).Source
$Npm  = Join-Path (Split-Path $Node) 'npm.cmd'
$Npx  = Join-Path (Split-Path $Node) 'npx.cmd'

# ٢) ملفات البوت
Say '٢) تنزيل ملفات البوت...'
New-Item -ItemType Directory -Force -Path $Dir | Out-Null
foreach ($f in 'package.json','lib.mjs','parse.mjs','madrasati.mjs','windows/run.ps1') {
  $out = Join-Path $Dir (Split-Path $f -Leaf)
  Invoke-WebRequest -UseBasicParsing "$Raw/$f" -OutFile $out
}
Push-Location $Dir
$ErrorActionPreference = 'Continue'
$env:PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = '1'   # نستخدم Edge الموجود في الجهاز، ما ننزّل متصفح
& $Npm install --no-audit --no-fund --silent
$ErrorActionPreference = 'Stop'
Pop-Location

# ٣) البيانات السرية: تنحفظ مشفّرة بحساب ويندوز حقك، وما تطلع من جهازك
Say "`n٣) بيانات الدخول (تنحفظ مشفّرة على جهازك بس)" 'Yellow'
$secFile = Join-Path $Dir 'secrets.xml'
if ((Test-Path $secFile) -and ((Read-Host 'فيه بيانات محفوظة من قبل. تبي تكتبها من جديد؟ (y/N)') -notmatch '^[yYنن]')) { $keep = $true } else { $keep = $false }
if (-not $keep) {
$defEmail = 'S5135426@jzb.moe.gov.sa'
$email = Read-Host "إيميل مدرستي [Enter = $defEmail]"
if ([string]::IsNullOrWhiteSpace($email)) { $email = $defEmail }
$pass  = Read-Host 'كلمة مرور مدرستي (ما بتطلع وأنت تكتب)' -AsSecureString
$tok   = Read-Host 'مفتاح البوت BOT_TOKEN (الصقه بزر الفارة اليمين، وما بيطلع)' -AsSecureString
[pscustomobject]@{
  Email    = $email
  Password = ($pass | ConvertFrom-SecureString)
  Token    = ($tok  | ConvertFrom-SecureString)
} | Export-Clixml -Path $secFile
}

# ٤) الجدولة: ٤ مرات في اليوم، ولو الجهاز كان مطفي يفحص أول ما يشتغل
Say "`n٤) جدولة البوت..."
$ps = (Get-Command powershell.exe).Source
$action = New-ScheduledTaskAction -Execute $ps -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$Dir\run.ps1`"" -WorkingDirectory $Dir
$triggers = @('06:47','13:47','19:47','22:47') | ForEach-Object { New-ScheduledTaskTrigger -Daily -At $_ }
$triggers += New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -WakeToRun -RunOnlyIfNetworkAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 15) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $Task -Action $action -Trigger $triggers -Settings $settings -Principal $principal -Description 'يفحص مدرستي ويضيف الواجبات والاختبارات الجديدة لدفتر الواجبات' -Force | Out-Null
Say '   تم ✓ (يشتغل ٦:٤٧ص، ١:٤٧م، ٧:٤٧م، ١٠:٤٧م، وأول ما تفتح الجهاز)'

# ٥) تجربة أولى الحين
Say "`n٥) تجربة أولى..." 'Yellow'
$ErrorActionPreference = 'Continue'
& $ps -NoProfile -ExecutionPolicy Bypass -File "$Dir\run.ps1" -Show
Say "`nخلصنا ✓ السجل في: $Dir\bot.log" 'Green'
Say 'لإلغاء البوت بعدين: Unregister-ScheduledTask -TaskName "Madrasati Bot"' 'DarkGray'
