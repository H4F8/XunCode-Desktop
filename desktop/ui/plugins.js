'use strict';
// Executed inside a dedicated Worker. Only the RPC methods explicitly handled
// below are forwarded to the editor. There is no native command forwarding.
function pluginRuntime(){
  const hooks=new Map(), actions=new Map(), pending=new Map(), modules=new Map();
  let next=0, init, dispose;
  function rpc(method,value){
    const id=++next;
    return new Promise((resolve,reject)=>{
      pending.set(id,{resolve,reject});
      postMessage({type:'call',id,method,value});
    });
  }
  function on(event,fn){
    if(!hooks.has(event))hooks.set(event,new Set());
    hooks.get(event).add(fn);
    return ()=>hooks.get(event).delete(fn);
  }
  function registerCommand(name,fn){
    if(typeof name!=='string'||!name||typeof fn!=='function')throw Error('Некорректная команда');
    actions.set(name,fn);
    postMessage({type:'register',name});
    return {dispose:()=>remove(name)};
  }
  function remove(command){
    const name=typeof command==='string'?command:command.name;
    actions.delete(name);postMessage({type:'remove',name});
  }
  function add(command,fn){
    if(Array.isArray(command))return command.forEach(item=>add(item));
    if(typeof command==='string')return registerCommand(command,fn);
    return registerCommand(command.name,(...args)=>(command.exec||command.run).call(command,api.editor,...args));
  }
  const commands={registerCommand,add,addCommand:add,remove,removeCommand:remove,
    executeCommand:(name,...args)=>actions.get(name)?.(...args)};
  commands.exec=commands.execute=commands.executeCommand;
  const manager={activeFile:null,on,off:(event,fn)=>hooks.get(event)?.delete(fn),
    addCommand:add,removeCommand:remove};
  const editor={
    getText:()=>rpc('getText'),setText:value=>rpc('setText',String(value)),
    insertText:value=>rpc('insert',String(value)),getSelection:()=>rpc('getSelection'),
    getLanguage:()=>manager.activeFile?.language||'text',commands
  };
  editor.getValue=editor.getText;editor.setValue=editor.setText;
  editor.insert=editor.replaceSelection=editor.insertText;
  editor.getSelectedText=editor.getSelection;
  manager.editor=editor;
  const toast=text=>rpc('message',String(text));
  const api={editor,commands,ui:{showMessage:toast,showError:toast,showWarning:toast},
    hooks:{onSave:fn=>on('save-file',()=>fn(manager.activeFile?.path)),
      onFileOpen:fn=>on('switch-file',()=>fn(manager.activeFile?.path)),
      onEditorChange:fn=>on('change',async()=>fn(await editor.getText()))}};
  const acode={
    setPluginInit:(_,fn)=>{init=fn},setPluginUnmount:(_,fn)=>{dispose=fn},
    define:(key,value)=>modules.set(key.toLowerCase(),value),
    require:key=>modules.get(key.toLowerCase()),exec:commands.exec,
    addCommand:add,removeCommand:remove,execCommand:commands.exec
  };
  acode.define('commands',commands);acode.define('editorManager',manager);acode.define('toast',toast);
  Object.assign(self,{window:self,acode,Acode:acode,editorManager:manager,xuncode:api,vscode:api});
  self.onmessage=async({data})=>{
    try {
      if(data.type==='response'){
        const cb=pending.get(data.id);pending.delete(data.id);
        if(data.error)cb?.reject(Error(data.error));else cb?.resolve(data.result);
      }else if(data.type==='run'){
        await actions.get(data.name)?.();
      }else if(data.type==='event'){
        manager.activeFile=data.file;
        for(const fn of hooks.get(data.event)||[])await fn(data.file);
      }else if(data.type==='start'){
        manager.activeFile=data.file;
        const module={exports:{}};
        await loadPlugin(module,module.exports);
        dispose=module.exports.deactivate||dispose;
        if(module.exports.activate)await module.exports.activate(api);
        else if(init)await init('',null,{});
        postMessage({type:'ready'});
      }else if(data.type==='stop'){
        await dispose?.();
        postMessage({type:'stopped'});
      }
    }catch(error){postMessage({type:'error',message:String(error)})}
  };
}
const registry=new Map();
const pluginDialog=$('plugins');
const activeInfo=()=>current&&!current.image?{name:current.name,path:current.path||current.name,language:mode(current.name)}:null;
window.pluginEvent=event=>{
  const message={type:'event',event,file:activeInfo()};
  for(const entry of registry.values())entry.worker.postMessage(message);
};
function invokeEditor(method,value){
  if(method==='message'){$('status').textContent=String(value).slice(0,300);return}
  if(!current||current.image)throw Error('Откройте файл для выполнения команды');
  const doc=editor.state.doc;
  switch(method){
    case 'getText':return doc.toString();
    case 'getSelection':return editor.state.sliceDoc(editor.state.selection.main.from,editor.state.selection.main.to);
    case 'insert':editor.dispatch(editor.state.replaceSelection(String(value)));return;
    case 'setText':editor.dispatch({changes:{from:0,to:doc.length,insert:String(value)}});return;
    default:throw Error('Метод недоступен');
  }
}
function persistPlugins(){
  const list=Array.from(registry.values()).filter(e=>!e.builtin).map(e=>e.spec);
  try{localStorage.setItem('plugins.v1',JSON.stringify(list))}
  catch{alert('Недостаточно места для сохранения списка плагинов.')}
}
function uninstall(entry){
  registry.delete(entry.spec.id);
  entry.worker.postMessage({type:'stop'});
  setTimeout(()=>entry.worker.terminate(),800);
  persistPlugins();renderPlugins();
}
function renderPlugins(){
  $('commands').replaceChildren();
  for(const entry of registry.values()){
    const row=document.createElement('div');
    row.className='pluginRow';
    row.textContent=entry.spec.name;
    if(!entry.builtin){
      const remove=document.createElement('button');remove.textContent='Удалить';
      remove.onclick=()=>uninstall(entry);row.append(remove);
    }
    $('commands').append(row);
    if(entry.error){
      const error=document.createElement('div');error.textContent=entry.error;
      $('commands').append(error);
    }
    for(const name of entry.actions){
      const button=document.createElement('button');
      button.className='command';button.textContent='›  '+name;
      button.onclick=()=>{
        pluginDialog.close();
        entry.worker.postMessage({type:'run',name});
        if(current)editor.focus();
      };
      $('commands').append(button);
    }
  }
}
function activatePlugin(spec,builtin=false){
  if(!spec||typeof spec.code!=='string'||typeof spec.id!=='string'||!spec.name||!spec.id)throw Error('Проверьте id, name и main в plugin.json');
  if(registry.has(spec.id))throw Error('Плагин с таким id уже установлен');
  const script='('+pluginRuntime.toString()+')();\nasync function loadPlugin(module,exports){\n'+spec.code+'\n}';
  const url=URL.createObjectURL(new Blob([script],{type:'text/javascript'}));
  const worker=new Worker(url); URL.revokeObjectURL(url);
  const entry={spec,builtin,worker,actions:new Set()};
  registry.set(spec.id,entry);
  worker.onerror=e=>{entry.error=e.message;renderPlugins()};
  worker.onmessage=({data})=>{
    if(data?.type==='stopped'){worker.terminate();return}
    if(registry.get(spec.id)!==entry)return;
    switch(data?.type){
      case 'register':if(typeof data.name==='string')entry.actions.add(data.name);break;
      case 'remove':entry.actions.delete(data.name);break;
      case 'ready':entry.ready=true;break;
      case 'error':entry.error=data.message;$('status').textContent=entry.error;break;
      case 'call':{
        const reply={type:'response',id:data.id};
        try{reply.result=invokeEditor(data.method,data.value)}
        catch(e){reply.error=e.message}
        worker.postMessage(reply);return;
      }
    }
    renderPlugins();
  };
  worker.postMessage({type:'start',file:activeInfo()});
  return entry;
}
$('pluginsBtn').onclick=()=>{renderPlugins();pluginDialog.showModal()};
$('dismissPlugins').onclick=()=>pluginDialog.close();
$('install').onclick=async()=>{
  const spec=await request('plugin');
  if(!spec||!confirm('Добавить «'+spec.name+'»? Плагин получит доступ к тексту активного файла.'))return;
  activatePlugin(spec);persistPlugins();renderPlugins();
};
activatePlugin({id:'desktop.tools',name:'XunCode · Текст',code:
  "exports.activate=({commands,editor})=>{"+
  "commands.registerCommand('Вставить дату и время',()=>editor.insertText(new Date().toLocaleString()));"+
  "commands.registerCommand('Верхний регистр',async()=>{const text=await editor.getSelection();if(text)await editor.insertText(text.toUpperCase())});}"},true);
for(const spec of JSON.parse(localStorage.getItem('plugins.v1')||'[]')){
  try{activatePlugin(spec)}catch(e){$('status').textContent=e.message}
}
