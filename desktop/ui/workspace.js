'use strict';
let project=null;
const glyphs={
  folder:'M3 5h7l2 2h9v12H3Z',
  search:'M18 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M16 15l5 6',
  plugin:'M4 4h6a2.5 2.5 0 1 1 5 0h5v6a2.5 2.5 0 1 0 0 5v5h-6a2.5 2.5 0 1 0-5 0H4v-5a2.5 2.5 0 1 1 0-5Z',
  terminal:'M2 4h20v16H2ZM6 9l3 3-3 3M12 15h5',
  settings:'M10 2h4l.7 2.7 2 .9 2.6-.9 2 3.5-2 2v3.6l2 2-2 3.5-2.6-.9-2 .9L14 22h-4l-.7-2.7-2-.9-2.6.9-2-3.5 2-2v-3.6l-2-2 2-3.5 2.6.9 2-.9ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  new:'M13 21H5V3h9l5 5v4M14 3v6h5M18 14v8M14 18h8',
  refresh:'M20 5v6h-6M20 11a8 8 0 1 0-2 7',
  clear:'M4 6h15M4 11h11M4 16h6M14 16l2 2 5-6',
  recent:'M3 5v5h5M3 10a9 9 0 1 1 2 8M12 7v5l4 2',
  file:'M6 3h8l5 5v13H6ZM14 3v6h5M9 13h7M9 17h5',
  undo:'M3 11l5-5M3 11l5 5M3 11h10q7 0 8 7',
  redo:'M21 11l-5-5M21 11l-5 5M21 11h-10q-7 0-8 7',
  save:'M4 3h13l4 4v14H4ZM8 3v6h8V3M8 21v-8h9v8',
  saveAs:'M11 21H4V3h13l4 4v4M8 3v6h8V3M14 18l6-6 2 2-6 6-3 1Z',
  bolt:'M14 2L5 14h6l-1 8 9-12h-6Z'
};
function icon(name){
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.classList.add('icon');
  path.setAttribute('d',glyphs[name]);svg.append(path);
  return svg;
}
function item(label,detail,kind,action){
  const el=document.createElement('button'),text=document.createElement('span');
  el.className='item '+kind;
  el.title=detail||label;
  text.textContent=label;
  if(detail){
    const sub=document.createElement('small');sub.textContent=detail;text.append(sub);
  }
  el.append(icon(kind==='dir'?'folder':kind),text);el.onclick=action;
  return el;
}
function empty(parent,text){
  const el=document.createElement('div');el.className='empty';el.textContent=text;parent.append(el);
}
async function loadRecents(){
  const files=await request('recents');
  $('recent').replaceChildren();
  if(!files.length)empty($('recent'),'Здесь появятся последние открытые файлы.');
  for(const file of files){
    const parts=file.path.split(/[\\/]/);
    const start=project ? parts.lastIndexOf(project.name) : -1;
    const detail=parts.slice(start<0?-2:start).join('/');
    const row=item(file.name,detail,'recent',async()=>add(await request('read',{id:file.id})));
    row.title=file.path;
    $('recent').append(row);
  }
}
function tree(parent,data){
  parent.replaceChildren();
  if(!data?.entries.length){
    empty(parent,data?'Папка пуста.':'Откройте папку, чтобы здесь появилось дерево файлов.');
    return;
  }
  for(const entry of data.entries){
    const row=item(entry.name,null,entry.dir?'dir':'file',async()=>add(await request('read',{id:entry.id})));
    parent.append(row);
    if(entry.dir){
      const group=document.createElement('div'),arrow=document.createElement('span');
      group.hidden=true;group.className='children';parent.append(group);
      row.classList.add('branch');arrow.className='arrow';arrow.textContent='›';row.prepend(arrow);
      row.onclick=async()=>{
        if(group.hidden)tree(group,await request('list',{id:entry.id}));
        group.hidden=!group.hidden;arrow.textContent=group.hidden?'›':'⌄';
      };
    }
  }
}
function setProject(data){
  project=data;
  updateCaption();
  if(!current && data)loadRecents();
  for(const id of ['tree','sideTree'])tree($(id),data);
  if(current&&data)showPane('files');
}
function showPane(name){
  $('side').hidden=!name;
  $('files').hidden=name!=='files';
  $('matches').hidden=name!=='matches';
  $('explore').classList.toggle('selected',name==='files'||(!name&&!current));
  $('lookup').classList.toggle('selected',name==='matches');
  if(name==='matches'){$('query').focus();lookup()}
}
function lookup(){
  const q=$('query').value.toLowerCase(),results=$('results');
  results.replaceChildren();
  if(!q||!tabs.length)return empty(results,tabs.length?'Введите текст для поиска.':'Сначала откройте файл.');
  for(const tab of tabs){
    if(tab.image)continue;
    const doc=(tab===current?editor.state:tab.state).doc;
    for(let i=1;i<=doc.lines;i++){
      const line=doc.line(i),found=line.text.toLowerCase().indexOf(q);
      if(found===-1)continue;
      results.append(item(tab.name+' · '+i,line.text.trim(),'search',()=>{
        select(tab);
        const pos=Math.min(editor.state.doc.length,line.from+found);
        editor.dispatch({selection:{anchor:pos,head:Math.min(editor.state.doc.length,pos+q.length)},scrollIntoView:true});
      }));
      if(results.childElementCount>=100)return;
    }
  }
  if(!results.childElementCount)empty(results,'Нет совпадений.');
}
function initializeWorkspace(){
  document.querySelectorAll('[data-icon]').forEach(button=>{
    button.prepend(icon(button.dataset.icon));
    if(button.title)button.setAttribute('aria-label',button.title);
  });
  setProject(null);showPane(null);
  $('query').oninput=lookup;
  $('clear').onclick=async()=>{await request('clearRecents');loadRecents()};
  $('reload').onclick=async()=>{loadRecents();setProject(await request('refresh'))};
  $('explore').onclick=()=>{
    if(!current && !project)return $('folder').click();
    if(!current){showPane(null);$('tree').scrollIntoView({block:'nearest'});return}
    showPane($('files').hidden?'files':null);
  };
  $('lookup').onclick=()=>showPane($('matches').hidden?'matches':null);
  $('undo').onclick=()=>commands.undo(editor);
  $('redo').onclick=()=>commands.redo(editor);
}
