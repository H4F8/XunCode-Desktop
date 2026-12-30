'use strict';
const $ = id => document.getElementById(id);
const {view,state,commands,language,autocomplete,oneDark} = XunCodeCM;
const {EditorView} = view;
const options = new state.Compartment();
const syntax = new state.Compartment();
const dialogs = $('preferences');
const pending = new Map(), tabs = [];
let seq = 0, current, dirty = false, number = 0;
const bridge = window.chrome.webview;
function request(action, data = {}) {
  return new Promise((resolve,reject) => {
    pending.set(++seq,{resolve,reject});
    bridge.postMessage({action,seq,...data});
  });
}
bridge.addEventListener('message',({data}) => {
  if(data.event)return;
  const job = pending.get(data.seq);
  pending.delete(data.seq);
  if(data.error) job.reject(new Error(data.error));
  else job.resolve(data.result);
});
window.addEventListener('unhandledrejection', event => {
  $('status').textContent = event.reason.message;
  alert(event.reason.message);
});
const languages = {js:'javascript',jsx:'javascript',mjs:'javascript',ts:'typescript',tsx:'typescript',
  json:'json',html:'html',css:'css',py:'python',xml:'xml',svg:'xml',md:'markdown',
  yaml:'yaml',yml:'yaml',java:'java',c:'cpp',h:'cpp',cpp:'cpp',php:'php',rs:'rust',sql:'sql'};
function mode(name) {return languages[name.split('.').pop().toLowerCase()] || 'text'}
function extension(name) {
  const lang = mode(name);
  if(lang==='text') return [];
  if(lang==='javascript'||lang==='typescript') return XunCodeCM.langJs.javascript({typescript:lang==='typescript',jsx:true});
  const mod = XunCodeCM['lang'+lang[0].toUpperCase()+lang.slice(1)];
  return mod[lang]();
}
function updatePosition() {
  const pos=editor.state.selection.main.head, line=editor.state.doc.lineAt(pos);
  $('position').textContent='Стр '+line.number+'   Стлб '+(pos-line.from+1);
}
function wrapping(){return $('wrap').checked ? EditorView.lineWrapping : []}
function documentState(tab) {
  return state.EditorState.create({doc:tab.saved,extensions:[
    oneDark.oneDark, view.lineNumbers(), view.highlightActiveLineGutter(), view.highlightActiveLine(),
    language.foldGutter(), language.bracketMatching(), language.indentUnit.of('  '),
    autocomplete.closeBrackets(), commands.history(), view.drawSelection(),
    view.keymap.of([commands.indentWithTab,...autocomplete.closeBracketsKeymap,...commands.defaultKeymap,...commands.historyKeymap]),
    options.of(wrapping()),syntax.of(extension(tab.name)),
    EditorView.updateListener.of(u=>{
      if(u.docChanged && current && !current.image) {
        window.pluginEvent?.('change');
        const changed = !u.state.doc.eq(current.clean);
        if(current.changed!==changed){ current.changed=changed; drawTabs(); }
      }
      if(u.selectionSet||u.docChanged) updatePosition();
    })
  ]});
}
const editor=new EditorView({parent:$('editor')});
function updateCaption(){
  const name=current?.name || '';
  const folder=project?.name || '';
  $('projectName').textContent=folder;
  $('fileName').textContent=name;
  $('unsaved').hidden=!current?.changed;
  document.title=(current?.changed?'● ':'')+[name,folder,'XunCode'].filter(Boolean).join(' — ');
}

async function applyFrame(){
  const control=$('customFrame');
  const {enabled,supported}=await request('frame',{enabled:control.checked});
  control.checked=enabled;
  control.disabled=!supported;
  $('titlebar').hidden=!enabled;
}

$('customFrame').checked=localStorage.getItem('customFrame')!=='false';
$('customFrame').onchange=()=>{
  localStorage.setItem('customFrame',String($('customFrame').checked));
  applyFrame();
};
for(const action of ['minimize','maximize','closeWindow']){
  $(action).onclick=()=>request(action);
}
bridge.addEventListener('message',({data})=>{
  if(data.event!=='windowState')return;
  const control=$('maximize');
  control.title=data.maximized?'Восстановить':'Развернуть';
  control.setAttribute('aria-label',control.title);
  control.querySelector('path').setAttribute('d',data.maximized?
    'M1.5 3.5h7v7h-7ZM3.5 3.5v-2h7v7h-2':'M1.5 1.5h9v9h-9Z');
});

function drawTabs(){
  updateCaption();
  $('tabs').replaceChildren();
  for(const tab of tabs) {
    const button=document.createElement('button'), close=document.createElement('span');
    button.classList.toggle('active',tab===current);
    button.title=tab.path||tab.name;
    close.textContent='×'; close.title='Закрыть';
    button.append(close,(tab.changed?'●  ':'')+tab.name);
    button.onclick=e=>e.target===close ? closeTab(tab) : select(tab);
    $('tabs').append(button);
  }
  $('tabs').querySelector('.active')?.scrollIntoView({block:'nearest'});
  const next=tabs.some(t=>t.changed);
  if(dirty!==next){dirty=next;request('dirty',{value:dirty})}
  $('welcome').hidden=!!current;
  const image=!!current?.image;
  $('editor').hidden=!current||image;
  $('preview').hidden=!image;
  $('encoding').hidden=image;
  for(const id of ['save','saveAs','find']) $(id).disabled=!current||image;
  $('status').textContent=current?.name||'Готово';
  $('status').title=current?.path||'';
  $('mode').textContent=image?(current.size/1048576).toFixed(2)+' МБ':current?mode(current.name):'';
  if(!current||image)$('search').hidden=true;
  if(!current)$('position').textContent='';
  document.body.classList.toggle('editing',!!current);
  $('toolbar').hidden=!current||image;
  if(!current)loadRecents();
  animate();
}
function select(tab){
  if(current&&!current.image){current.state=editor.state;current.scroll=editor.scrollDOM.scrollTop}
  const hadTab=!!current;
  current=tab;
  if(!hadTab && tab)showPane(project && innerWidth>900?'files':null);
  if(!tab)showPane(null);
  queueMicrotask(()=>window.pluginEvent?.('switch-file'));
  if(tab && !tab.image && !tab.state){tab.state=documentState(tab);tab.clean=tab.state.doc}
  drawTabs();
  showPicture(tab);
  if(!tab||tab.image)return;
  editor.setState(tab.state);
  editor.dispatch({effects:options.reconfigure(wrapping())});
  editor.scrollDOM.scrollTop=tab.scroll||0;
  editor.focus();updatePosition();
}
function add(file){
  if(!file) return;
  const existing=file.path && tabs.find(t=>t.path?.toLowerCase()===file.path.toLowerCase());
  if(existing) return select(existing);
  const tab=file.image?file:{...file,saved:file.text,eol:file.text.includes('\r\n')?'\r\n':'\n',changed:false};
  tabs.push(tab);select(tab);
}
async function closeTab(tab){
  if(!tab || tab.saving || tab.closing) return;
  tab.closing=true;
  const discard=!tab.changed || await request('confirm');
  tab.closing=false;
  if(!discard) return;
  if(tab.id) request('release',{id:tab.id});
  const index=tabs.indexOf(tab);tabs.splice(index,1);
  if(tab===current) select(tabs[Math.min(index,tabs.length-1)]);
  else drawTabs();
}
async function save(asNew) {
  const tab=current;
  if(!tab||tab.image||tab.saving||tab.closing) return;
  tab.saving=true;
  try {
    const doc=editor.state.doc;
    const result=await request('save',{asNew,id:tab.id||'',name:tab.name,bom:!!tab.bom,text:doc.sliceString(0,doc.length,tab.eol)});
    if(!result) return;
    if(tab.id && tab.id!==result.id) request('release',{id:tab.id});
    Object.assign(tab,result,{clean:doc});
    if(tab===current)window.pluginEvent?.("save-file");
    const effects=syntax.reconfigure(extension(tab.name));
    if(tab===current) editor.dispatch({effects});
    else tab.state=tab.state.update({effects}).state;
    tab.changed=!(tab===current?editor.state:tab.state).doc.eq(doc);
    drawTabs();
  } finally {tab.saving=false}
}
function findNext(){
  const q=$('needle').value;
  if(!q||!current||current.image) return;
  const text=editor.state.doc.toString();
  let start=text.indexOf(q,editor.state.selection.main.to);
  if(start<0) start=text.indexOf(q);
  $('needle').style.outline=start<0?'1px solid salmon':'';
  if(start>=0) editor.dispatch({selection:{anchor:start,head:start+q.length},scrollIntoView:true});
}
$('new').onclick=()=>add({name:'Новый-'+(++number)+'.txt',text:''});
$('open').onclick=async()=>add(await request('open'));
$('folder').onclick=async()=>{const data=await request('folder');if(data)setProject(data)};
$('save').onclick=()=>save(false);
$('saveAs').onclick=()=>save(true);
$('find').onclick=()=>{$('search').hidden=false;$('needle').focus();$('needle').select()};
$('dismiss').onclick=()=>{$('search').hidden=true;editor.focus()};
$('next').onclick=findNext;
$('needle').onkeydown=e=>{if(e.key==='Enter')findNext()};
$('replace').onclick=()=>{
  const {from,to}=editor.state.selection.main;
  if(from!==to&&editor.state.sliceDoc(from,to)===$('needle').value)
    editor.dispatch({changes:{from,to,insert:$('replacement').value},selection:{anchor:from+$('replacement').value.length}});
  findNext();
};
$('settings').onclick=()=>dialogs.showModal();
$('done').onclick=()=>dialogs.close();
document.querySelectorAll('[data-for]').forEach(button=>button.onclick=()=>$(button.dataset.for).click());
document.addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]') || e.target.closest('#terminal'))return;
  if(e.key==='Escape') {if(!$('search').hidden)$('dismiss').click();else showPane(null)}
  if(!e.ctrlKey || e.altKey)return;
  const id={KeyB:'explore',Backquote:'terminalBtn',KeyP:e.shiftKey?'pluginsBtn':null,KeyN:'new',KeyO:'open',KeyK:'folder',KeyF:'find',KeyS:e.shiftKey?'saveAs':'save',Comma:'settings',KeyW:'close'}[e.code];
  if(id){e.preventDefault();e.stopPropagation();if(id==='close')closeTab(current);else $(id).click()}
},true);
const canvas=document.querySelector('canvas'), ctx=canvas.getContext('2d');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let frame;
function animate(){
  cancelAnimationFrame(frame);
  ctx.clearRect(0,0,canvas.width,canvas.height);
  if(current||!$('holiday').checked||!$('snow').checked||document.hidden)return;
  const w=canvas.clientWidth,h=canvas.clientHeight;
  canvas.width=w*devicePixelRatio;canvas.height=h*devicePixelRatio;
  ctx.scale(devicePixelRatio,devicePixelRatio);
  function paint(time){
    ctx.clearRect(0,0,w,h);
    for(let i=0;i<95;i++){
      ctx.fillStyle='rgba(255,255,255,'+(.18+i%3*.16)+')';
      ctx.beginPath();
      ctx.arc((i*.618%1)*w+6*Math.sin(i+time/1800),(i*83+time*(1+i%3)/58)%h,.7+i%3*.5,0,Math.PI*2);
      ctx.fill();
    }
    if(!reduced.matches)frame=requestAnimationFrame(paint);
  }
  paint(performance.now());
}
function configure(){
  document.body.classList.toggle('winter',$('holiday').checked);
  request('frameColor',{winter:$('holiday').checked});
  $('snow').disabled=!$('holiday').checked;
  document.body.style.setProperty('--font',$('font').value+'px');
  if(current&&!current.image) editor.dispatch({effects:options.reconfigure(wrapping())});
  animate();
}
for(const id of ['holiday','snow','font','wrap']){
  const input=$(id), prop=id==='font'?'value':'checked';
  input[prop]=JSON.parse(localStorage.getItem(id)??(id==='font'?'15':id==='holiday'?'false':'true'));
  input.oninput=()=>{localStorage.setItem(id,JSON.stringify(input[prop]));configure()};
}
window.onresize=animate;
document.onvisibilitychange=animate;
reduced.onchange=animate;
configure();drawTabs();initializeWorkspace();applyFrame();
