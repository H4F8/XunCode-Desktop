using System;
using System.IO;
using System.Drawing;
using System.Linq;
using System.Text;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using System.Collections.Generic;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

class XunCode : Form {
    readonly WebView2 web = new WebView2();
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 64000000 };
    readonly Dictionary<string,string> files = new Dictionary<string,string>();
    readonly Dictionary<string,DateTime> versions = new Dictionary<string,DateTime>(StringComparer.OrdinalIgnoreCase);
    readonly string root = AppDomain.CurrentDomain.BaseDirectory;
    const string home = "https://xuncode.local/index.html";
    readonly Dictionary<string,string> images = new Dictionary<string,string>();
    const string preview = "https://images.xuncode.invalid/";
    bool dirty;
    ConsoleSession terminal;
    int session;

    string folder;

    bool customFrame, dragSupported;
    const int WM_NCCALCSIZE=0x83, WM_NCHITTEST=0x84;
    const int HTTOP=12, HTTOPLEFT=13, HTTOPRIGHT=14;
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr hwnd);
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd,int attribute,ref int value,int size);

    // WinForms adds the removed top border back to the outer height when
    // restoring a client size. Windows has already restored the correct bounds.
    protected override void SetBoundsCore(int x,int y,int width,int height,BoundsSpecified specified) {
        if(customFrame && specified==BoundsSpecified.All && WindowState==FormWindowState.Normal
            && x==Left && y==Top && width==Width && height==Height+(Width-ClientSize.Width)/2
            && RestoreBounds==Bounds)
            height=Height;
        base.SetBoundsCore(x,y,width,height,specified);
    }

    protected override void WndProc(ref Message m) {
        if(customFrame && m.Msg==WM_NCCALCSIZE && m.LParam!=IntPtr.Zero && !IsZoomed(m.HWnd)) {
            // The top strip of WS_THICKFRAME is visible even without WS_CAPTION.
            // Keep the side and bottom resize borders, but paint the top ourselves.
            int top=Marshal.ReadInt32(m.LParam,4);
            base.WndProc(ref m);
            Marshal.WriteInt32(m.LParam,4,top);
            m.Result=IntPtr.Zero;
            return;
        }
        base.WndProc(ref m);
        if(customFrame && m.Msg==WM_NCHITTEST && !IsZoomed(m.HWnd)) {
            int packed=unchecked((int)m.LParam.ToInt64());
            var pt=PointToClient(new Point((short)packed,(short)(packed>>16)));
            if(pt.Y<Padding.Top)
                m.Result=new IntPtr(pt.X<12?HTTOPLEFT:pt.X>=ClientSize.Width-12?HTTOPRIGHT:HTTOP);
        }
    }

    void UpdateTopEdge() {
        int height=customFrame && WindowState==FormWindowState.Normal ? 5 : 0;
        if(Padding.Top!=height) Padding=new Padding(0,height,0,0);
    }

    const int WS_CAPTION=0x00C00000, GWL_STYLE=-16;
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd,int index);
    [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr hwnd,int index,int value);
    const uint SWP_FRAMECHANGED=0x20, SWP_NOMOVE=2, SWP_NOSIZE=1, SWP_NOZORDER=4, SWP_NOACTIVATE=16;

    [DllImport("user32.dll")]
    static extern bool SetWindowPos(IntPtr hwnd,IntPtr after,int x,int y,int width,int height,uint flags);

    // Keep WS_THICKFRAME and the system commands. WinForms uses CreateParams
    // to convert client dimensions to outer bounds during a restore.
    protected override CreateParams CreateParams {
        get {
            var cp=base.CreateParams;
            if(customFrame) cp.Style &= ~WS_CAPTION;
            return cp;
        }
    }

    [DllImport("user32.dll")]
    static extern IntPtr SendMessage(IntPtr hwnd,int message,IntPtr wParam,IntPtr lParam);
    const int WM_SYSCOMMAND=0x112, SC_MAXIMIZE=0xF030, SC_RESTORE=0xF120;
    bool SetCustomFrame(bool enabled) {
        enabled=enabled && dragSupported;
        if(enabled!=customFrame) {
            customFrame=enabled;
            int dark=enabled?1:0;
            if(DwmSetWindowAttribute(Handle,20,ref dark,sizeof(int))!=0)
                DwmSetWindowAttribute(Handle,19,ref dark,sizeof(int));
            UpdateTopEdge();
            int style=GetWindowLong(Handle,GWL_STYLE);
            SetWindowLong(Handle,GWL_STYLE,enabled ? style & ~WS_CAPTION : style | WS_CAPTION);
            SetWindowPos(Handle,IntPtr.Zero,0,0,0,0,
                SWP_FRAMECHANGED|SWP_NOMOVE|SWP_NOSIZE|SWP_NOZORDER|SWP_NOACTIVATE);
        }
        return customFrame;
    }
    void SendWindowState() {
        if(web.CoreWebView2!=null && !IsDisposed && !Disposing)
            web.CoreWebView2.PostWebMessageAsJson(json.Serialize(new {
                @event="windowState",maximized=WindowState==FormWindowState.Maximized
            }));
    }

    [STAThread] static void Main() {
        Application.EnableVisualStyles();
        Application.Run(new XunCode());
    }
    XunCode() {
        Text = "XunCode";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(1220,820);
        MinimumSize = new Size(720,460);
        BackColor = Color.FromArgb(32,33,36);
        web.DefaultBackgroundColor = BackColor;
        web.Dock = DockStyle.Fill;
        Controls.Add(web);
        FormClosing += (s,e) => {
            if (dirty && !Confirm("Закрыть XunCode и потерять несохранённые изменения?")) e.Cancel = true;
        };
        FormClosed += (s,e) => StopTerminal();
        Shown += Start;
    }
    bool Confirm(string message) {
        return MessageBox.Show(this,message,"XunCode",MessageBoxButtons.YesNo,
            MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2) == DialogResult.Yes;
    }
    async void Start(object sender, EventArgs args) {
        try {
            var profile = Path.Combine(root,"Profile");
            Directory.CreateDirectory(profile);
            var env = await CoreWebView2Environment.CreateAsync(null,profile);
            await web.EnsureCoreWebView2Async(env);
            var core = web.CoreWebView2;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            try {
                core.Settings.IsNonClientRegionSupportEnabled=true;
                dragSupported=core.Settings.IsNonClientRegionSupportEnabled;
            } catch(NotImplementedException) { dragSupported=false; }
            Resize += (s,e) => { UpdateTopEdge(); SendWindowState(); };
            core.DocumentTitleChanged += (s,e) => {
                if(core.Source==home && !String.IsNullOrEmpty(core.DocumentTitle)) Text=core.DocumentTitle;
            };
            core.ProcessFailed += (s,e) => {
                if(e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited)
                    SetCustomFrame(false);
            };
            core.SetVirtualHostNameToFolderMapping("xuncode.local",Path.Combine(root,"ui"),CoreWebView2HostResourceAccessKind.Deny);
            // Only already-open images get a URL. Never expose the project directory.
            core.AddWebResourceRequestedFilter(preview+"*",CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (s,e) => {
                if(!e.Request.Uri.StartsWith(preview,StringComparison.Ordinal))return;
                var key=new Uri(e.Request.Uri).AbsolutePath.TrimStart('/');
                string mime;
                if(images.TryGetValue(key,out mime) && e.ResourceContext==CoreWebView2WebResourceContext.Image) {
                    try {
                        var stream=new FileStream(files[key],FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete);
                        e.Response=env.CreateWebResourceResponse(stream,200,"OK","Content-Type: "+mime+"\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
                        return;
                    } catch(IOException) {} catch(UnauthorizedAccessException) {}
                }
                e.Response=env.CreateWebResourceResponse(null,404,"Not Found","");
            };
            core.NavigationStarting += (s,e) => { if (e.Uri != home || dirty) e.Cancel=true; };
            core.NewWindowRequested += (s,e) => e.Handled=true;
            core.WebMessageReceived += (s,e) => {
                if (e.Source != home) return;
                var raw = e.WebMessageAsJson;
                BeginInvoke(new Action(() => HandleRequest(raw)));
            };
            core.Navigate(home);
        } catch(Exception ex) {
            MessageBox.Show("Не удалось запустить WebView2. " + ex.Message,"XunCode");
            Close();
        }
    }
    string HistoryFile {get{return Path.Combine(root,"Profile","recent.txt");}}
    string[] History() {
        try {return File.ReadAllLines(HistoryFile).Take(12).ToArray();}
        catch(IOException){return new string[0];}
    }
    void Remember(string path) {
        try {
            var list=new[]{path}.Concat(History()).Distinct(StringComparer.OrdinalIgnoreCase).Take(12);
            File.WriteAllLines(HistoryFile,list);
        } catch(IOException) {}
    }
    readonly Dictionary<string,string> tokens=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
    string Token(string path) {
        string previous;
        if(tokens.TryGetValue(path,out previous))return previous;
        var id = Guid.NewGuid().ToString("N");
        files[id] = path;
        tokens[path]=id;
        return id;
    }
    object ListFolder(string path) {
        var dir = new DirectoryInfo(path);
        var entries = dir.EnumerateFileSystemInfos()
            .Where(x => (x.Attributes & (FileAttributes.ReparsePoint | FileAttributes.System | FileAttributes.Hidden)) == 0)
            .OrderBy(x => x is DirectoryInfo ? 0 : 1).ThenBy(x=>x.Name)
            .Select(x => new {name=x.Name, id=Token(x.FullName), dir=x is DirectoryInfo}).ToArray();
        return new {name=dir.Name,entries=entries};
    }
    static string ImageType(string path) {
        byte[] header=new byte[16];
        int n;
        using(var file=File.OpenRead(path)) n=file.Read(header,0,header.Length);
        string tag=Encoding.ASCII.GetString(header,0,n);
        if(n>=8 && header[0]==137 && tag.Substring(1,7)=="PNG\r\n\x1a\n") return "image/png";
        if(n>=3 && header[0]==255 && header[1]==216 && header[2]==255) return "image/jpeg";
        if(tag.StartsWith("GIF87a")||tag.StartsWith("GIF89a")) return "image/gif";
        if(tag.StartsWith("RIFF") && n>=12 && tag.Substring(8,4)=="WEBP") return "image/webp";
        if(n>=14 && tag.StartsWith("BM") && header[6]==0 && header[7]==0) return "image/bmp";
        if(n>=12 && (tag.Substring(4,8)=="ftypavif" || tag.Substring(4,8)=="ftypavis")) return "image/avif";
        switch(Path.GetExtension(path).ToLowerInvariant()) {
            case ".png": return "image/png";
            case ".jpg": case ".jpeg": case ".jfif": return "image/jpeg";
            case ".gif": return "image/gif";
            case ".webp": return "image/webp";
            case ".bmp": return "image/bmp";
            case ".ico": return "image/x-icon";
            case ".avif": return "image/avif";
            default: return null;
        }
    }
    object ReadFile(string path) {
        var info = new FileInfo(path);
        string mime=ImageType(path);
        if(mime!=null) {
            string key=Token(path);
            images[key]=mime;
            Remember(path);
            return new {id=key,name=info.Name,path=path,image=preview+key,size=info.Length};
        }
        if(info.Length > 8000000) throw new IOException("Файл больше 8 МБ.");
        var bytes = File.ReadAllBytes(path);
        bool bom = bytes.Length>=3 && bytes[0]==239 && bytes[1]==187 && bytes[2]==191;
        int offset = bom ? 3 : 0;
        string text;
        try {text=new UTF8Encoding(false,true).GetString(bytes,offset,bytes.Length-offset);}
        catch(DecoderFallbackException) {throw new IOException("Формат файла не поддерживается или текст не в UTF-8.");}
        if(text.IndexOf('\0')>=0) throw new IOException("Это не текстовый файл.");
        if(!versions.ContainsKey(path)) versions[path]=info.LastWriteTimeUtc;
        Remember(path);
        return new {id=Token(path),name=info.Name,path=path,text=text,bom=bom};
    }
    object Save(Dictionary<string,object> msg) {
        string id = (string)msg["id"];
        if(images.ContainsKey(id))throw new IOException("Изображение открыто только для просмотра.");
        string path;
        if(!files.TryGetValue(id,out path) || !versions.ContainsKey(path) || (bool)msg["asNew"]) {
            using(var dlg=new SaveFileDialog {FileName=(string)msg["name"],InitialDirectory=folder,Filter="Все файлы|*.*"}) {
                if(dlg.ShowDialog(this)!=DialogResult.OK) return null;
                path=dlg.FileName;
                if(versions.ContainsKey(path) && (!files.ContainsKey(id) || files[id]!=path))
                    throw new IOException("Файл открыт в другой вкладке.");
                id=Token(path);
            }
        } else if(File.GetLastWriteTimeUtc(path)!=versions[path] && !Confirm("Файл изменён вне редактора. Перезаписать?")) return null;
        if(File.Exists(path) && ImageType(path)!=null)
            throw new IOException("Нельзя заменить изображение текстом.");
        string tmp=Path.Combine(Path.GetDirectoryName(path),Path.GetRandomFileName());
        try {
            using(var stream=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write))
            using(var writer=new StreamWriter(stream,new UTF8Encoding((bool)msg["bom"],true)))
                writer.Write((string)msg["text"]);
            if(File.Exists(path)) File.Replace(tmp,path,null);
            else File.Move(tmp,path);
        } finally { if(File.Exists(tmp)) File.Delete(tmp); }
        versions[path]=File.GetLastWriteTimeUtc(path);
        Remember(path);
        return new {id=id,path=path,name=Path.GetFileName(path)};
    }
    void StopTerminal() {
        session++;
        if(terminal!=null) terminal.Dispose();
        terminal=null;
    }
    void TerminalEvent(int id,string data) {
        try {
            BeginInvoke(new Action(delegate {
                if(session!=id || IsDisposed) return;
                if(data==null) StopTerminal();
                web.CoreWebView2.PostWebMessageAsJson(json.Serialize(new { @event="terminal", data=data }));
            }));
        } catch(InvalidOperationException) {}
    }
    object ChoosePlugin() {
        using(var dlg=new OpenFileDialog {Filter="Манифест плагина|plugin.json"}) {
            if(dlg.ShowDialog(this)!=DialogResult.OK) return null;
            var manifest=new FileInfo(dlg.FileName);
            if(manifest.Length>65536) throw new IOException("Слишком большой манифест.");
            var meta=json.Deserialize<Dictionary<string,object>>(File.ReadAllText(manifest.FullName));
            string main=meta.ContainsKey("main")?(string)meta["main"]:"main.js";
            var rootDir=manifest.DirectoryName;
            foreach(string part in main.Split('/','\\')) {
                if(part=="." || part=="") continue;
                if(part==".." || part.IndexOfAny(Path.GetInvalidFileNameChars())>=0)
                    throw new IOException("Недопустимый путь в plugin.json.");
                rootDir=Path.Combine(rootDir,part);
                if((File.GetAttributes(rootDir)&FileAttributes.ReparsePoint)!=0)
                    throw new IOException("Ссылки на внешние файлы не поддерживаются.");
            }
            var script=new FileInfo(rootDir);
            if(script.Extension.ToLowerInvariant()!=".js" || script.Length>2000000)
                throw new IOException("Нужен файл JavaScript до 2 МБ.");
            return new {id=(string)meta["id"],name=(string)meta["name"],code=File.ReadAllText(script.FullName)};
        }
    }
    object Run(Dictionary<string,object> msg) {
        switch((string)msg["action"]) {
            case "frameColor":
                BackColor=(bool)msg["winter"]?Color.FromArgb(16,34,49):Color.FromArgb(32,33,36);
                web.DefaultBackgroundColor=BackColor;
                Invalidate();
                return null;
            case "frame":
                bool enabled=SetCustomFrame((bool)msg["enabled"]);
                SendWindowState();
                return new {enabled=enabled,supported=dragSupported};
            case "minimize": WindowState=FormWindowState.Minimized;return null;
            case "maximize":
                int command=WindowState==FormWindowState.Maximized ? SC_RESTORE : SC_MAXIMIZE;
                SendMessage(Handle,WM_SYSCOMMAND,new IntPtr(command),IntPtr.Zero);
                return null;
            case "closeWindow": BeginInvoke(new Action(Close)); return null;
            case "recents": return History().Select(path=>new {id=Token(path),name=Path.GetFileName(path),path=path}).ToArray();
            case "clearRecents": File.Delete(HistoryFile);return null;
            case "refresh": return folder==null ? null : ListFolder(folder);
            case "plugin": return ChoosePlugin();
            case "terminalStart":
                StopTerminal();
                int id=session;
                string dir=folder;
                string token=(string)msg["file"];
                if(dir==null && files.ContainsKey(token)) dir=Path.GetDirectoryName(files[token]);
                terminal=new ConsoleSession(dir??root,(int)msg["cols"],(int)msg["rows"],
                    text=>TerminalEvent(id,text),()=>TerminalEvent(id,null));
                return null;
            case "terminalWrite":
                if(terminal!=null)terminal.Write((string)msg["data"]);
                return null;
            case "terminalResize":
                if(terminal!=null)terminal.Resize((int)msg["cols"],(int)msg["rows"]);
                return null;
            case "open":
                using(var dlg=new OpenFileDialog {Filter="Все файлы|*.*",InitialDirectory=folder}) {
                    return dlg.ShowDialog(this)==DialogResult.OK ? ReadFile(dlg.FileName) : null;
                }
            case "folder":
                using(var dlg=new FolderBrowserDialog {Description="Выберите папку проекта"}) {
                    if(dlg.ShowDialog(this)!=DialogResult.OK) return null;
                    folder=dlg.SelectedPath;
                    return ListFolder(folder);
                }
            case "list": return ListFolder(files[(string)msg["id"]]);
            case "read": return ReadFile(files[(string)msg["id"]]);
            case "save": return Save(msg);
            case "release": images.Remove((string)msg["id"]);versions.Remove(files[(string)msg["id"]]); return null;
            case "dirty": dirty=(bool)msg["value"]; return null;
            case "confirm": return Confirm("Закрыть вкладку без сохранения?");
        }
        throw new InvalidOperationException();
    }
    void HandleRequest(string raw) {
        var msg=json.Deserialize<Dictionary<string,object>>(raw);
        object result=null;
        string error=null;
        try { result=Run(msg); }
        catch(Exception ex) {error=ex.Message;}
        web.CoreWebView2.PostWebMessageAsJson(json.Serialize(new {seq=msg["seq"],result=result,error=error}));
    }
}
