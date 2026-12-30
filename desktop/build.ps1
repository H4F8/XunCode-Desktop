$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$out = Join-Path $root 'build\XunCode-Windows'
$tools = Join-Path $root 'build\windows-tools'
$ui = Join-Path $out 'ui'
New-Item -ItemType Directory -Force $tools,$ui | Out-Null
$env:TEMP = $env:TMP = $tools
$env:npm_config_cache = Join-Path $tools 'npm'
$version = '1.0.2903.40'
$archive = Join-Path $tools 'wv.zip'
if (!(Test-Path $archive)) {
    curl.exe -fLsS "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -o $archive
}
if ((Get-FileHash $archive).Hash -ne 'EF128016DD1E51C59178C827ED5B8AA3322C57AFA8675D930F8109505542AD74') {
    throw 'Unexpected WebView2 SDK archive'
}
tar.exe -xf $archive -C $tools
if ($LASTEXITCODE) {throw 'WebView2 extraction failed'}
Copy-Item "$tools\lib\net462\Microsoft.Web.WebView2.Core.dll","$tools\lib\net462\Microsoft.Web.WebView2.WinForms.dll","$tools\runtimes\win-x64\native\WebView2Loader.dll" $out
Copy-Item "$tools\LICENSE.txt" "$out\WebView2-LICENSE.txt"
Copy-Item "$tools\NOTICE.txt" "$out\WebView2-NOTICE.txt"
Copy-Item "$root\LICENSE" $out
Copy-Item "$PSScriptRoot\ui\*" $ui
Push-Location $root
try {
    npm.cmd run build
    if ($LASTEXITCODE) {throw 'CodeMirror build failed'}
} finally { Pop-Location }
Copy-Item "$root\node_modules\@xterm\xterm\lib\xterm.js","$root\node_modules\@xterm\xterm\css\xterm.css","$root\node_modules\@xterm\addon-fit\lib\addon-fit.js" $ui
Add-Type -AssemblyName System.Drawing
$img = [Drawing.Image]::FromFile("$root\icon.png")
$bmp = [Drawing.Bitmap]::new($img,64,64)
$ico = [Drawing.Icon]::FromHandle($bmp.GetHicon())
$stream = [IO.File]::Create("$tools\app.ico")
$ico.Save($stream)
$stream.Dispose()
$bmp.Dispose()
$img.Dispose()
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ "/win32icon:$tools\app.ico" "/out:$out\XunCode.exe" /r:System.Web.Extensions.dll "/r:$out\Microsoft.Web.WebView2.Core.dll" "/r:$out\Microsoft.Web.WebView2.WinForms.dll" "$PSScriptRoot\XunCode.cs" "$PSScriptRoot\ConsoleSession.cs"
if ($LASTEXITCODE) {throw 'Windows compilation failed'}
Write-Output "$out\XunCode.exe"
Copy-Item "$root\README.md" $out
$licenses = foreach ($scope in @('@xterm','@codemirror','@lezer','@marijn','crelt','style-mod','w3c-keyname')) {
    Get-ChildItem "$root\node_modules\$scope" -File -Recurse -Filter 'LICENSE*' | ForEach-Object {
        $_.Directory.Name
        Get-Content -LiteralPath $_.FullName -Raw
    }
}
$licenses | Set-Content "$out\Editor-Licenses.txt" -Encoding utf8
Copy-Item "$root\docs","$root\examples" $out -Recurse -Force
