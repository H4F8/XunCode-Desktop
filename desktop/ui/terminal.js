'use strict';
let term, fit, running=false;
const consolePanel=$('consolePanel');
function dimensions(){return {cols:term.cols,rows:term.rows}}
async function startConsole(){
  if(!term){
    term=new Terminal({fontSize:14,fontFamily:'Consolas, monospace',cursorBlink:true,
      theme:{background:'#11151b',foreground:'#e2ebf5',cursor:'#8fbfff'}});
    fit=new FitAddon.FitAddon();
    term.loadAddon(fit);
    term.open($('terminal'));
    term.onData(data=>{if(running)request('terminalWrite',{data})});
    term.onResize(()=>{if(running)request('terminalResize',dimensions())});
    term.attachCustomKeyEventHandler(event=>{
      if(event.ctrlKey && event.code==='Backquote'){
        if(event.type==='keydown')toggleConsole();
        return false;
      }
      return true;
    });
    new ResizeObserver(()=>{if(!consolePanel.hidden)fit.fit()}).observe($('terminal'));
  }
  running=false;
  term.reset();fit.fit();term.focus();
  await request('terminalStart',{...dimensions(),file:current?.id||''});
  running=true;
}
function toggleConsole(){
  consolePanel.hidden=!consolePanel.hidden;
  $('terminalBtn').classList.toggle('selected',!consolePanel.hidden);
  if(consolePanel.hidden){if(current)editor.focus();return}
  if(!running)startConsole();
  else {fit.fit();term.focus()}
}
bridge.addEventListener('message',({data})=>{
  if(data.event!=='terminal')return;
  if(data.data===null){
    running=false;
    term.writeln('\r\nСеанс завершён.');
  }else term.write(data.data);
});
$('terminalBtn').onclick=$('hide').onclick=toggleConsole;
$('restart').onclick=()=>{if(!running||confirm('Завершить текущий сеанс и запустить новый?'))startConsole()};
