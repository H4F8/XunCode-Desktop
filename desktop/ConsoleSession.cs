using System;
using System.IO;
using System.Text;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.Win32.SafeHandles;

// A Windows pseudoconsole owns the shell and both ends of its terminal session.
sealed class ConsoleSession : IDisposable {
    [StructLayout(LayoutKind.Sequential)]
    struct Size { public short x,y; }
    [StructLayout(LayoutKind.Sequential)]
    struct Startup {
        public int cb;
        public IntPtr reserved,desktop,title;
        public int x,y,width,height,columns,lines,fill,flags;
        public short show,reservedSize;
        public IntPtr reservedBytes,input,output,error,attributes;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct ProcessInfo { public IntPtr process,thread; public int pid,tid; }

    const string Kernel = "kernel32.dll";
    [DllImport(Kernel, SetLastError=true)]
    static extern bool CreatePipe(out SafeFileHandle read,out SafeFileHandle write,IntPtr security,int size);
    [DllImport(Kernel)] static extern int CreatePseudoConsole(Size size,SafeFileHandle input,SafeFileHandle output,int flags,out IntPtr console);
    [DllImport(Kernel)] static extern int ResizePseudoConsole(IntPtr console,Size size);
    [DllImport(Kernel)] static extern void ClosePseudoConsole(IntPtr console);
    [DllImport(Kernel, SetLastError=true)] static extern bool InitializeProcThreadAttributeList(IntPtr list,int count,int flags,ref IntPtr size);
    [DllImport(Kernel, SetLastError=true)] static extern bool UpdateProcThreadAttribute(IntPtr list,int flags,IntPtr key,IntPtr value,IntPtr size,IntPtr previous,IntPtr returned);
    [DllImport(Kernel)] static extern void DeleteProcThreadAttributeList(IntPtr list);
    [DllImport(Kernel, CharSet=CharSet.Unicode,SetLastError=true)]
    static extern bool CreateProcess(string application,StringBuilder command,IntPtr processAttr,IntPtr threadAttr,bool inherit,int flags,IntPtr environment,string directory,ref Startup startup,out ProcessInfo info);
    [DllImport(Kernel)] static extern bool CloseHandle(IntPtr handle);
    [DllImport(Kernel)] static extern uint WaitForSingleObject(IntPtr handle,uint milliseconds);

    IntPtr console;
    FileStream input;
    static void Check(bool success) { if(!success) throw new Win32Exception(Marshal.GetLastWin32Error()); }
    static Size Dimensions(int cols,int rows) {
        return new Size{x=(short)Math.Min(500,Math.Max(10,cols)),y=(short)Math.Min(250,Math.Max(2,rows))};
    }
    public ConsoleSession(string directory,int cols,int rows,Action<string> output,Action exited) {
        SafeFileHandle readIn=null,writeIn=null,readOut=null,writeOut=null;
        try {
            Check(CreatePipe(out readIn,out writeIn,IntPtr.Zero,0));
            Check(CreatePipe(out readOut,out writeOut,IntPtr.Zero,0));
            Marshal.ThrowExceptionForHR(CreatePseudoConsole(Dimensions(cols,rows),readIn,writeOut,0,out console));
            readIn.Dispose();writeOut.Dispose();
            input=new FileStream(writeIn,FileAccess.Write);writeIn=null;
            var shell=StartShell(directory);
            var reader=new StreamReader(new FileStream(readOut,FileAccess.Read),Encoding.UTF8);
            readOut=null;
            var pump=new Thread(delegate() {
                using(reader) {
                    var buffer=new char[8192];
                    try {
                        int n;
                        while((n=reader.Read(buffer,0,buffer.Length))>0) output(new string(buffer,0,n));
                    } catch(IOException) {}
                }
            });
            pump.IsBackground=true;pump.Start();
            ThreadPool.QueueUserWorkItem(delegate {
                WaitForSingleObject(shell,0xffffffff);
                CloseHandle(shell);
                exited();
            });
        } catch { Dispose();throw; }
        finally {
            foreach(var h in new[]{readIn,writeIn,readOut,writeOut}) if(h!=null)h.Dispose();
        }
    }
    IntPtr StartShell(string directory) {
        IntPtr bytes=IntPtr.Zero;
        InitializeProcThreadAttributeList(IntPtr.Zero,1,0,ref bytes);
        var si=new Startup{cb=Marshal.SizeOf(typeof(Startup)),attributes=Marshal.AllocHGlobal(bytes)};
        bool initialized=false;
        try {
            Check(InitializeProcThreadAttributeList(si.attributes,1,0,ref bytes));
            initialized=true;
            Check(UpdateProcThreadAttribute(si.attributes,0,new IntPtr(0x20016),console,new IntPtr(IntPtr.Size),IntPtr.Zero,IntPtr.Zero));
            string exe=Path.Combine(Environment.SystemDirectory,@"WindowsPowerShell\v1.0\powershell.exe");
            ProcessInfo pi;
            Check(CreateProcess(exe,new StringBuilder("\""+exe+"\" -NoLogo -NoProfile"),IntPtr.Zero,IntPtr.Zero,false,0x80000,IntPtr.Zero,directory,ref si,out pi));
            CloseHandle(pi.thread);
            return pi.process;
        } finally {
            if(initialized)DeleteProcThreadAttributeList(si.attributes);
            Marshal.FreeHGlobal(si.attributes);
        }
    }
    public void Resize(int cols,int rows) {Marshal.ThrowExceptionForHR(ResizePseudoConsole(console,Dimensions(cols,rows)));}
    public void Write(string data) {
        var bytes=Encoding.UTF8.GetBytes(data);
        input.Write(bytes,0,bytes.Length);
        input.Flush();
    }
    public void Dispose() {
        var handle=Interlocked.Exchange(ref console,IntPtr.Zero);
        if(handle!=IntPtr.Zero) {
            if(input!=null)input.Dispose();
            // The output pump must keep draining while ConPTY shuts down.
            ClosePseudoConsole(handle);
        }
    }
}
