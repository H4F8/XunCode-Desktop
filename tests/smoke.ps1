$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
$baseDir=(Resolve-Path 'build').Path
$env:TEMP=$env:TMP=$baseDir
$testDir=Join-Path $baseDir ('run-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $testDir | Out-Null
Copy-Item 'build/XunCode-Windows/*' $testDir -Recurse -Exclude Profile
Set-Content "$baseDir\latest.txt" $testDir
$src=Get-Content 'desktop/XunCode.cs' -Raw
$src=$src.Replace('Text = "XunCode";','Text = "XunCode"; Opacity=0; ShowInTaskbar=false;')
$src=$src.Replace('switch((string)msg["action"]) {','switch((string)msg["action"]) {
            case "windowSnapshot":
                using(var bitmap=new Bitmap(Width,Height))
                using(var graphics=Graphics.FromImage(bitmap)) {
                    var dc=graphics.GetHdc();
                    try { PrintWindow(Handle,dc,2); }
                    finally {graphics.ReleaseHdc(dc);}
                    bitmap.Save(Path.Combine(root,(string)msg["name"]+".png"),System.Drawing.Imaging.ImageFormat.Png);
                    return new {edge=bitmap.GetPixel(300,2).ToArgb(),bar=bitmap.GetPixel(300,12).ToArgb(),
                        background=BackColor.ToArgb(),webTop=web.Top};
                }
            case "resizeProbe":
                Size=new Size(850,590);
                return Width==850 && Height==590;
            case "resetProbe": Size=new Size(1220,820);return null;
            case "restoreProbe": WindowState=FormWindowState.Normal; return null;
            case "windowInfo": return new {title=Text,width=Width,height=Height,frame=customFrame,
                state=WindowState.ToString(),top=PointToScreen(Point.Empty).Y-Top,side=PointToScreen(Point.Empty).X-Left};
            case "fixture": folder=Path.Combine(root,"Orchid"); return ListFolder(folder);
            case "capture": TakeSnapshot(); return null;
            case "finish": File.WriteAllText(Path.Combine(root,"result.txt"),(string)msg["report"]); dirty=false; BeginInvoke(new Action(Close)); return null;')
$src=$src.Replace('object Run(Dictionary<string,object> msg)', '[DllImport("user32.dll")] static extern bool PrintWindow(IntPtr hwnd,IntPtr dc,uint flags);
    int counter; async void TakeSnapshot() {
        using(var file=File.Create(Path.Combine(root,"preview"+(++counter)+".png"))) {
            await web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,file);
        }
    }
    object Run(Dictionary<string,object> msg)')
$src=$src.Replace('MessageBox.Show("Не удалось запустить WebView2. " + ex.Message,"XunCode");','File.WriteAllText(Path.Combine(root,"result.txt"),ex.ToString());')
Set-Content "$testDir\probe.cs" $src -Encoding utf8BOM
New-Item -ItemType Directory "$testDir\Orchid" | Out-Null
[IO.File]::WriteAllText("$testDir\Orchid\пример.js","const title = 'Привет';`r`nconsole.log(title);`r`n",[Text.UTF8Encoding]::new($true))
foreach($dir in @('assets','src','test')){
    New-Item -ItemType Directory "$testDir\Orchid\$dir" | Out-Null
}
@"
export const habits = [
  { name: 'Чтение', days: 12 },
  { name: 'Бег', days: 8 },
  { name: 'Рисование', days: 5 }
];

export function progress(days, goal = 14) {
  return Math.min(Math.round(days / goal * 100), 100);
}

for (const habit of habits) {
  const percent = progress(habit.days);
  console.log(habit.name + ' · ' + percent + '%');
}
"@ | Set-Content "$testDir\Orchid\src\habits.mjs" -Encoding utf8
'{"name":"orchid","private":true}' | Set-Content "$testDir\Orchid\package.json"
'# Orchid' | Set-Content "$testDir\Orchid\README.md"
'body { margin: 0; }' | Set-Content "$testDir\Orchid\src\style.css"
Copy-Item icon.png "$testDir\Orchid\фото.png"
Copy-Item icon.png "$testDir\Orchid\no-extension"
Add-Type -AssemblyName System.Drawing
$img=[Drawing.Image]::FromFile("$testDir\Orchid\фото.png")
$img.Save("$testDir\Orchid\sample.jpg",[Drawing.Imaging.ImageFormat]::Jpeg)
$img.Dispose()
Add-Content "$testDir\ui\app.js" -Value (Get-Content "$PSScriptRoot\smoke.js" -Raw) -Encoding utf8
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 "/out:$testDir\probe.exe" /r:System.Web.Extensions.dll "/r:$testDir\Microsoft.Web.WebView2.Core.dll" "/r:$testDir\Microsoft.Web.WebView2.WinForms.dll" "$testDir\probe.cs" "desktop\ConsoleSession.cs"
$env:PSModulePath=[Environment]::GetEnvironmentVariable('PSModulePath','Machine')
$proc=Start-Process -FilePath "$testDir\probe.exe" -WindowStyle Hidden -PassThru
[void]$proc.WaitForExit(24000)

if(!(Test-Path "$testDir\result.txt")){throw 'WebView2 test timeout'}
$report=Get-Content "$testDir\result.txt" -Raw
Write-Output $report
if($report.Contains('FAIL') -or !$report.Contains('languages passed')){throw 'Smoke tests failed'}
