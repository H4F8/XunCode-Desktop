;(async()=>{
 const log=[];
 const check=(v,name)=>{if(!v)throw Error(name);log.push(name)};
 try{
  await new Promise(r=>setTimeout(r,500));

  check(!$('holiday').checked && !$('welcome').hidden, 'standard home');
  const delay=ms=>new Promise(r=>setTimeout(r,ms));
  const frame=await request('windowInfo');
  async function checkEdge(name){
    await delay(200);
    const colors=await request('windowSnapshot',{name});
    log.push(JSON.stringify(colors));
    check(colors.edge===colors.bar && colors.edge===colors.background,name+' top edge');
  }
  await checkEdge('outer');

  check(frame.frame&&!$('titlebar').hidden && frame.top===0,'native caption replaced');
  check(getComputedStyle($('titlebar')).getPropertyValue('app-region')==='drag' &&
    getComputedStyle($('minimize')).getPropertyValue('app-region')==='no-drag','drag region and controls');
  $('maximize').click();await delay(400);
  check((await request('windowInfo')).state==='Maximized' && $('maximize').title==='Восстановить','maximize');
  $('maximize').click();await delay(400);
  const restored=await request('windowInfo');


  check(restored.state==='Normal' && restored.width===frame.width && restored.height===frame.height,'restore');
  check(await request('resizeProbe'),'resize');
  for(let i=0;i<2;i++){
    await request('maximize');await delay(200);
    await request('maximize');await delay(200);
    const info=await request('windowInfo');
    check(info.width===850 && info.height===590,'repeat restore');
  }
  await request('minimize');
  check((await request('windowInfo')).state==='Minimized','minimize');
  await request('restoreProbe');
  await request('resetProbe');
  $('customFrame').click();await delay(250);
  check($('titlebar').hidden && !(await request('windowInfo')).frame,'system frame');
  $('customFrame').click();await delay(250);
  check(!$('titlebar').hidden && (await request('windowInfo')).frame,'custom frame');
  $('settings').click(); $('holiday').click(); $('snow').click(); $('done').click();
  check(document.body.classList.contains('winter') && localStorage.snow==='false','settings');
  await checkEdge('winter');
  $('holiday').click();
  const data=await request('fixture');
  setProject(data);
  const src=await request('list',{id:data.entries.find(e=>e.name==='src').id});
  const read=async name=>request('read',{id:[...data.entries,...src.entries].find(e=>e.name===name).id});
  for(const name of ['README.md','style.css','package.json','habits.mjs']){
    const fixture=await read(name);
    await request('release',{id:fixture.id});
  }
  await loadRecents();
  await $('tree').querySelector('[title="src"]').onclick();
  check($('recent').childElementCount===4,'recent files');
  await request('capture');
  await new Promise(r=>setTimeout(r,500));
  add(await read('пример.js'));
  check(current.name==='пример.js' && current.bom && current.eol==='\r\n', 'UTF8 BOM CRLF');
  $('find').click();$('needle').value='Привет';findNext();
  $('replacement').value='Зима';$('replace').click();
  check(current.changed && dirty,'edit');
  await delay(100);
  check((await request('windowInfo')).title==='● пример.js — Orchid — XunCode','taskbar title');
  check(!$('unsaved').hidden && $('fileName').textContent==='пример.js' && $('projectName').textContent==='Orchid','caption and unsaved indicator');
  $('new').click();check(tabs.length===2,'new tab');await closeTab(current);
  check(editor.state.doc.toString().includes('Зима'),'switch');
  for(const name of ['фото.png','sample.jpg','no-extension']){
    add(await read(name));
    await $('photo').decode();
    check($('photo').naturalWidth>0 && $('editor').hidden && $('save').disabled,'image '+name);
    $('larger').click();
    check(current.zoom>0,'zoom');
    $('fit').click();
    check(current.zoom===null,'fit');
    let refused=false;
    try{await request('save',{id:current.id,asNew:false,text:'',bom:false})}catch{refused=true}
    check(refused,'image write refused');
    if(name==='фото.png'){await request('capture');await new Promise(r=>setTimeout(r,350))}
    await closeTab(current);
    check(current.changed && editor.state.doc.toString().includes('Зима'),'dirty text preserved');
  }
  await save(false);
  check(!dirty && !current.changed && $('unsaved').hidden,'save and caption');
  const after=await request('read',{id:current.id});
  check(after.bom && after.text==="const title = 'Зима';\r\nconsole.log(title);\r\n",'readback');
  $('dismiss').click();
  check(registry.get('desktop.tools')?.actions.size===2,'XunCode commands');
  const plugin=activatePlugin({id:'demo.test',name:'Demo',code:
    "acode.setPluginInit('demo.test',()=>editorManager.editor.commands.addCommand({name:'Demo',exec:ed=>ed.insert('OK')}));"});
  await new Promise(r=>setTimeout(r,500));
  check(plugin.ready&&plugin.actions.has('Demo'),'Acode activation');
  plugin.worker.postMessage({type:'run',name:'Demo'});
  await new Promise(r=>setTimeout(r,300));
  check(editor.state.doc.toString().includes('OK'),'Acode insertion');
  uninstall(plugin);
  check(!registry.has('demo.test'),'plugin removal');
  commands.undo(editor);
  check(!dirty,'undo');
  await closeTab(current);
  add(await read('habits.mjs'));
  add(await read('package.json'));
  add(await read('README.md'));
  select(tabs[0]);
  $('lookup').click();$('query').value='days';lookup();
  check($('results').childElementCount>=3,'search across tabs');
  $('explore').click();
  await $('sideTree').querySelector('[title="src"]').onclick();
  await request('capture');
  await new Promise(r=>setTimeout(r,400));
  $('terminalBtn').click();
  await new Promise(r=>setTimeout(r,2000));
  check(running,'PowerShell running');
  await request('terminalWrite',{data:"function prompt { 'PS ' + (Split-Path -Leaf $pwd) + '> ' }; Clear-Host\r"});
  await new Promise(r=>setTimeout(r,600));
  await request('terminalWrite',{data:"Write-Output (12 * 37)\r"});
  await new Promise(r=>setTimeout(r,1200));
  const lines=Array.from({length:term.buffer.active.length},(_,i)=>term.buffer.active.getLine(i).translateToString(true));
  await request('terminalWrite',{data:'node .\\src\\habits.mjs\r'});
  await new Promise(r=>setTimeout(r,850));
  const output=Array.from({length:term.buffer.active.length},(_,i)=>term.buffer.active.getLine(i).translateToString(true));
  log.push(output.join('\n'));
  check(output.some(line=>line.includes('86%')),'Node example');
  await request('capture');
  await new Promise(r=>setTimeout(r,500));
  check(lines.some(l=>l.trim()==='444'),'terminal output');
  $('hide').click();
  while(current)await closeTab(current);check(!$('welcome').hidden,'close');
  for(const ext of Object.keys(languages)) extension('x.'+ext);
  log.push('languages passed');
 }catch(e){log.push('FAIL '+e.stack)}
 await request('finish',{report:log.join('\n')});
})();
