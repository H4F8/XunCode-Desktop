'use strict';

function showPicture(tab) {
  const box=$('picture'), img=$('photo');
  img.onload=img.onerror=null;
  img.removeAttribute('src');
  box.onwheel=box.ondblclick=null;
  if(!tab?.image)return;
  $('imageError').hidden=true;
  $('position').textContent='';
  img.alt=tab.name;
  img.hidden=true;
  const controls=[$('fit'),$('scale'),$('larger'),$('smaller')];
  controls.forEach(button=>button.disabled=true);
  img.onerror=()=>{if(current===tab)$('imageError').hidden=false};
  img.onload=()=>{
    if(current!==tab)return;
    const w=img.naturalWidth,h=img.naturalHeight;
    $('position').textContent=w+' × '+h;
    img.hidden=false;
    controls.forEach(button=>button.disabled=false);
    function zoom(factor,x=box.clientWidth/2,y=box.clientHeight/2){
      const old=img.getBoundingClientRect(), bounds=box.getBoundingClientRect();
      const u=(bounds.left+x-old.left)/old.width;
      const v=(bounds.top+y-old.top)/old.height;
      tab.zoom=factor===null?null:Math.min(16,Math.max(.001,factor));
      img.style.width=tab.zoom===null?'auto':w*tab.zoom+'px';
      img.classList.toggle('fit',tab.zoom===null);
      const rect=img.getBoundingClientRect();
      $('scale').textContent=Math.round(rect.width/w*100)+'%';
      box.scrollLeft=rect.width*u-x;
      box.scrollTop=rect.height*v-y;
    }
    const scale=()=>img.getBoundingClientRect().width/w;
    $('smaller').onclick=()=>zoom(scale()/1.25);
    $('larger').onclick=()=>zoom(scale()*1.25);
    $('fit').onclick=()=>zoom(null);
    $('scale').onclick=()=>zoom(1);
    box.ondblclick=()=>zoom(tab.zoom===null?1:null);
    box.onwheel=e=>{
      e.preventDefault();
      const bounds=box.getBoundingClientRect();
      zoom(scale()*(e.deltaY<0?1.15:1/1.15),e.clientX-bounds.left,e.clientY-bounds.top);
    };
    zoom(tab.zoom??null);
  };
  img.src=tab.image;
}

const viewport=document.getElementById('picture');
viewport.onpointerdown=e=>{
  if(e.button!==0)return;
  viewport.setPointerCapture(e.pointerId);
  const x=e.clientX+viewport.scrollLeft,y=e.clientY+viewport.scrollTop;
  viewport.onpointermove=event=>{
    viewport.scrollLeft=x-event.clientX;
    viewport.scrollTop=y-event.clientY;
  };
};
viewport.onlostpointercapture=()=>viewport.onpointermove=null;
new ResizeObserver(()=>{
  const img=document.getElementById('photo');
  if(img.naturalWidth && img.clientWidth)
    document.getElementById('scale').textContent=Math.round(100*img.clientWidth/img.naturalWidth)+'%';
}).observe(document.getElementById('photo'));
