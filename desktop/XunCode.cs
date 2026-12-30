using System;
using System.IO;
using System.Drawing;
using System.Linq;
using System.Text;
using System.Windows.Forms;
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
    bool dirty;
    ConsoleSession terminal;
    int session;

    string folder;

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
        BackColor = Color.FromArgb(12,21,33);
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
            core.SetVirtualHostNameToFolderMapping("xuncode.local",Path.Combine(root,"ui"),CoreWebView2HostResourceAccessKind.Deny);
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
    object ReadFile(string path) {
        var info = new FileInfo(path);
        if(info.Length > 8000000) throw new IOException("Файл больше 8 МБ.");
        var bytes = File.ReadAllBytes(path);
        bool bom = bytes.Length>=3 && bytes[0]==239 && bytes[1]==187 && bytes[2]==191;
        int offset = bom ? 3 : 0;
        var text = new UTF8Encoding(false,true).GetString(bytes,offset,bytes.Length-offset);
        if(text.IndexOf('\0')>=0) throw new IOException("Это не текстовый файл.");
        if(!versions.ContainsKey(path)) versions[path]=info.LastWriteTimeUtc;
        Remember(path);
        return new {id=Token(path),name=info.Name,path=path,text=text,bom=bom};
    }
    object Save(Dictionary<string,object> msg) {
        string id = (string)msg["id"];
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
            case "release": versions.Remove(files[(string)msg["id"]]); return null;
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
