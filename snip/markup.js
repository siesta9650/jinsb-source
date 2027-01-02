// Objects live in frozen-image pixels. The canvas contains only the cropped
// transparent annotations. Selection outlines and controls stay in the DOM.
const markup=(()=>{
  const canvas=$('#ink'), ctx=canvas.getContext('2d',{willReadFrequently:true});
  const history=$('#history'), palette=$('#palette');
  const textBox=$('#textBox'), hint=$('#hint');
  const swatches=[['紅','#ff474c'],['黃','#ffcf38'],['綠','#39d883'],['藍','#26baff'],
    ['紫','#b584ff'],['白','#ffffff'],['黑','#101217']];
  const kinds=['rectangle','arrow','ellipse'];
  const unit=Math.max(1,Math.min(W/innerWidth,H/innerHeight));
  const sizes={pen:4,shape:3,text:22,mosaic:12};
  const limits={pen:[1,18,1],shape:[1,14,1],text:[8,96,2],mosaic:[6,32,2]};
  let mode='', kind='rectangle', color=swatches[0][1], selected=-1, stroke=null, editing=null;
  let items=[], undo=[], redo=[], bounds=null, thumbnail=null, pending=false, timeout, transfer;
  let previewFrame=0,painted=false;
  const grids=new Map();
  function keep(next,index=-1){
    undo.push(items);
    if(undo.length>64)undo.shift();
    items=next;redo=[];selected=index;
    refresh();
  }
  function replace(obj){
    const next=items.slice();
    next[selected]=obj;
    keep(next,selected);
  }
  function step(from,to){
    if(!from.length||stroke||editing)return;
    to.push(items);items=from.pop();selected=-1;refresh();
  }
  $('#undo').onclick=()=>step(undo,redo);
  $('#redo').onclick=()=>step(redo,undo);
  function pressed(el,on){el.setAttribute('aria-pressed',String(on))}
  function refresh(paint=true){
    $('#undo').disabled=!undo.length;$('#redo').disabled=!redo.length;
    for(const button of tools.children)pressed(button,mode===button.id);
    for(const id of kinds){
      $('#'+id).hidden=mode!=='shape';
      pressed($('#'+id),kind===id);
    }
    const text=mode==='text'&&selected>=0;
    $('#editText').hidden=$('#deleteText').hidden=!text;
    $('#colors').hidden=mode==='mosaic';
    for(const el of $('#colors').children)pressed(el,el.dataset.color===color);
    hint.hidden=mode==='shape'||text;
    hint.textContent=tr(mode==='text'?'點圖加入文字':mode==='pen'?'筆畫粗細':
      pending?'準備馬賽克…':thumbnail?'拖曳框選馬賽克':'載入失敗，點此重試');
    if(mode){
      const [min,max]=limits[mode];
      $('#smaller').disabled=sizes[mode]<=min;
      $('#larger').disabled=sizes[mode]>=max;
      $('#weight').textContent=sizes[mode];
    }
    if(paint)redraw();else highlight();
  }
  for(const [label,value] of swatches){
    const button=document.createElement('button');
    button.setAttribute('aria-label',tr(label+'色'));
    button.dataset.color=value;
    const sample=document.createElement('span');
    sample.style.background=value;
    button.append(sample);$('#colors').append(button);
    button.onclick=()=>{
      if(stroke||color===value)return;
      color=value;
      if(selected>=0)replace({...items[selected],color});else refresh();
    };
  }
  for(const id of kinds)$('#'+id).onclick=()=>{if(!stroke){kind=id;refresh()}};
  function resize(d){
    if(stroke||!mode)return;
    const [lo,hi,step]=limits[mode];
    sizes[mode]=clamp(sizes[mode]+d*step,lo,hi);
    if(selected>=0)replace(measure({...items[selected],size:sizes.text}));else refresh();
  }
  $('#smaller').onclick=()=>resize(-1);
  $('#larger').onclick=()=>resize(1);
  function choose(name){
    if(busy||drag||!sel||stroke||editing)return;
    message='';
    if(name!==mode)selected=-1;
    mode=name;
    document.documentElement.classList.toggle('marking',!!mode);
    history.hidden=palette.hidden=!mode;
    if(mode==='mosaic'&&!thumbnail&&!pending)requestMosaic();
    refresh(false);layout();
  }
  for(const button of tools.children)button.onclick=()=>choose(button.id);
  $('#done').onclick=()=>choose('');
  $('#exit').onclick=()=>$('#cancel').click();
  // Leave both endpoints of the selection reachable even on a full screen.
  function fit(safe,wide){
    const center=el=>safe.left+(safe.width-el.offsetWidth)/2;
    palette.classList.toggle('wide',wide);
    palette.style.width=Math.min(wide?(mode==='mosaic'?284:610):350,safe.width)+'px';
    const top=safe.top+2, bottom=safe.bottom-3;
    if(wide){
      const x=safe.left+(safe.width-history.offsetWidth-tools.offsetWidth-10)/2;
      place(history,x,top);place(tools,x+history.offsetWidth+10,top);
    }else{
      place(history,center(history),top);
      place(tools,center(tools),bottom-tools.offsetHeight);
    }
    const base=bottom-(wide?0:tools.offsetHeight+8);
    place(palette,center(palette),base-palette.offsetHeight);
    const y=top+history.offsetHeight+12;
    const height=Math.max(16,base-(wide?54:98)-12-y);
    const scale=Math.min((safe.width-10)/sel.w,height/sel.h,Math.max(2,innerWidth/W,innerHeight/H));
    position(stage,safe.left+(safe.width-sel.w*scale)/2-sel.x*scale,
      y+(height-sel.h*scale)/2-sel.y*scale,W*scale,H*scale);
  }
  function align(width,height){
    if(!drag&&(!bounds||bounds.x!==sel.x||bounds.y!==sel.y||bounds.w!==sel.w||bounds.h!==sel.h)){
      bounds={...sel};
      redraw();
    }
    if(!bounds)return;
    const sx=width/sel.w, sy=height/sel.h;
    position(canvas,(bounds.x-sel.x)*sx,(bounds.y-sel.y)*sy,bounds.w*sx,bounds.h*sy);
    highlight();
  }
  function highlight(){
    const t=stroke?.moving?stroke.object:items[selected];
    textBox.hidden=!t||mode!=='text'||!sel;
    if(!textBox.hidden){
      const r=stage.getBoundingClientRect();
      position(textBox,(t.x-sel.x)*r.width/W,(t.y-sel.y)*r.height/H,t.w*r.width/W,t.h*r.height/H);
    }
  }

  // Only a small thumbnail of the frozen frame enters the web view.
  function requestMosaic(){
    pending=true;
    clearTimeout(timeout);
    timeout=setTimeout(()=>window.loadMosaic(''),5000);
  }
  hint.onclick=()=>{if(mode==='mosaic'&&!pending&&!thumbnail)choose('mosaic')};
  window.loadMosaic=src=>{
    if(!pending)return;
    const image=new Image();
    function ready(value){
      clearTimeout(timeout);
      pending=false;thumbnail=value;
      if(!value&&stroke?.object?.type==='mosaic')stroke=null;
      refresh();sync();
    }
    if(!src){ready(null);return}
    image.onload=()=>ready(image);
    image.onerror=()=>ready(null);
    image.src=src;
  };
  function mask(o){
    // Render the same opaque pixels into the preview and the flattened output.
    // Integer edges avoid blending original details back into the perimeter.
    let grid=grids.get(o.size);
    if(!grid){
      grid=document.createElement('canvas');
      grid.width=Math.max(1,Math.round(W/(unit*o.size)));
      grid.height=Math.max(1,Math.round(H/(unit*o.size)));
      const g=grid.getContext('2d',{willReadFrequently:true});
      g.fillStyle='#1a202a';g.fillRect(0,0,grid.width,grid.height);
      if(thumbnail)g.drawImage(thumbnail,0,0,grid.width,grid.height);
      if(thumbnail)grids.set(o.size,grid);
    }
    ctx.save();
    ctx.beginPath();ctx.rect(o.x,o.y,o.w,o.h);ctx.clip();
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(grid,0,0,W,H);
    ctx.restore();
  }
  const font=px=>'600 '+px+'px -apple-system,BlinkMacSystemFont,"PingFang TC",sans-serif';
  function contain(t,x,y){
    return {...t,x:clamp(x,sel.x,sel.x+sel.w-t.w),y:clamp(y,sel.y,sel.y+sel.h-t.h)};
  }
  function measure(t){
    let px=Math.max(1,Math.round(t.size*unit)), w, h, lines;
    // Wrap CJK without requiring spaces. Preserve explicit newlines.
    do{
      ctx.font=font(px);w=0;lines=[];
      for(const line of t.value.split('\n')){
        let run='';
        for(const char of line){
          if(run&&ctx.measureText(run+char).width>sel.w){lines.push(run);run=''}
          run+=char;
        }
        lines.push(run);
      }
      for(const line of lines)w=Math.max(w,Math.ceil(ctx.measureText(line).width));
      h=Math.ceil(px*1.28)*lines.length;
      if((h<=sel.h&&w<=sel.w)||px===1)break;
      px=Math.max(1,Math.floor(px*.9));
    }while(true);
    return contain({...t,w,h,px,lines},t.x,t.y);
  }
  function write(t,index){
    editing=true;
    textInput.show(t.value,value=>{
      editing=false;
      if(value&&value!==t.value){
        const next=items.slice();
        next[index]=measure({...t,value});
        keep(next,index);
      }else refresh();
    });
  }
  $('#editText').onclick=()=>{if(selected>=0&&!stroke)write(items[selected],selected)};
  $('#deleteText').onclick=()=>{if(selected>=0&&!stroke)keep(items.filter((_,i)=>i!==selected))};
  function render(o){
    if(o.type==='translation'){paintTranslation(ctx,o);return}
    if(o.type==='mosaic'){mask(o);return}
    const line=o.size*unit;
    ctx.lineCap=ctx.lineJoin='round';
    ctx.strokeStyle=ctx.fillStyle=o.color;
    ctx.lineWidth=line;
    if(o.type==='text'){
      ctx.font=font(o.px);ctx.textBaseline='middle';
      const spacing=Math.ceil(o.px*1.28);
      o.lines.forEach((v,i)=>ctx.fillText(v,o.x,o.y+(i+.5)*spacing));
      return;
    }
    ctx.beginPath();
    if(o.type==='pen'){
      ctx.moveTo(o.x,o.y);
      if(o.path.length===1){ctx.arc(o.x,o.y,line/2,0,2*Math.PI);ctx.fill();return}
      for(const p of o.path)ctx.lineTo(p.x,p.y);
    }else if(o.type==='arrow'){
      const a=Math.atan2(o.dy,o.dx), dist=Math.hypot(o.dy,o.dx), head=Math.min(dist*.6,line*4.2);
      ctx.save();ctx.translate(o.x,o.y);ctx.rotate(a);
      ctx.moveTo(0,0);ctx.lineTo(dist-head*.65,0);ctx.stroke();
      ctx.beginPath();ctx.moveTo(dist,0);ctx.lineTo(dist-head,-head*.48);
      ctx.lineTo(dist-head,head*.48);ctx.closePath();ctx.fill();ctx.restore();return;
    }else if(o.type==='rectangle'){
      ctx.rect(o.x,o.y,o.w,o.h);
    }else ctx.ellipse(o.x+o.w/2,o.y+o.h/2,o.w/2,o.h/2,0,0,Math.PI*2);
    ctx.stroke();
  }
  function redraw(original=false){
    painted=false;
    if(previewFrame){cancelAnimationFrame(previewFrame);previewFrame=0}
    if(!bounds)return;
    const current=stroke?.object;
    canvas.hidden=!items.length&&!current;
    if(!canvas.hidden){
      if(canvas.width!==bounds.w||canvas.height!==bounds.h){
        canvas.width=bounds.w;canvas.height=bounds.h;
      }
      ctx.setTransform(1,0,0,1,-bounds.x,-bounds.y);
      ctx.clearRect(bounds.x,bounds.y,bounds.w,bounds.h);
      items.forEach((o,i)=>{
        if(original===true && o.type==='translation')return;
        render(stroke?.moving&&selected===i?current:o);
      });
      if(current&&!stroke.moving)render(current);
      painted=true;
    }
    highlight();
  }
  canvas.addEventListener('contextlost',()=>{painted=false});
  canvas.addEventListener('contextrestored',redraw);

  function start(e){
    if(busy||stroke||editing||!e.isPrimary||e.button!==0)return;
    const a=point(e);
    if(a.x<sel.x||a.y<sel.y||a.x>sel.x+sel.w||a.y>sel.y+sel.h)return;
    if(mode==='mosaic'&&!thumbnail&&!pending){choose('mosaic');return}
    if(mode==='text')e.preventDefault();
    stage.setPointerCapture(e.pointerId);
    stroke={id:e.pointerId,a};
    if(mode==='text'){
      const hit=6*W/stage.getBoundingClientRect().width;
      selected=items.findLastIndex(o=>o.type==='text'&&a.x>=o.x-hit&&a.x<=o.x+o.w+hit&&
        a.y>=o.y-hit&&a.y<=o.y+o.h+hit);
      if(selected>=0){
        const t=items[selected];
        stroke.object=t;stroke.moving=true;color=t.color;sizes.text=t.size;
      }
      refresh();
    }else if(mode==='pen'){
      stroke.object={...a,type:'pen',color,size:sizes.pen,path:[a]};redraw();
    }
  }
  function move(e){
    if(!stroke||stroke.id!==e.pointerId)return;
    const {a}=stroke,p=point(e);
    p.x=clamp(p.x,sel.x,sel.x+sel.w);p.y=clamp(p.y,sel.y,sel.y+sel.h);
    const dx=p.x-a.x,dy=p.y-a.y;
    if(mode==='text'){
      if(!stroke.moving)return;
      const o=items[selected];
      stroke.object=contain(o,o.x+dx,o.y+dy);
    }else if(mode==='pen'){
      const path=stroke.object.path,last=path[path.length-1];
      if(last.x!==p.x||last.y!==p.y)path.push(p);
    }else if(mode==='shape'&&kind==='arrow'){
      stroke.object={...a,type:'arrow',color,size:sizes.shape,dx,dy};
    }else{
      stroke.object={type:mode==='shape'?kind:'mosaic',color,size:sizes[mode],
        x:a.x+Math.min(0,dx),y:a.y+Math.min(0,dy),w:Math.abs(dx),h:Math.abs(dy)};
    }
    if(!previewFrame)previewFrame=requestAnimationFrame(redraw);
  }
  function end(e){
    if(!stroke||stroke.id!==e.pointerId)return;
    move(e);
    const {a,object:o,moving}=stroke;
    stroke=null;
    if(mode==='text'){
      if(!moving)write({...a,type:'text',color,size:sizes.text,value:''},items.length);
      else if(o.x!==items[selected].x||o.y!==items[selected].y)replace(o);
      else refresh();
    }else if(o&&(o.type==='pen'||o.w&&o.h||o.dx||o.dy))keep([...items,o]);
    else redraw();
  }
  function interrupt(e){
    if(!stroke||e&&stroke.id!==e.pointerId)return;
    stroke=null;redraw();
  }
  function reset(){
    items=[];undo=[];redo=[];selected=-1;bounds=null;
    canvas.hidden=textBox.hidden=true;canvas.width=canvas.height=1;
  }
  // A translation is one undo step. A new translation replaces only the
  // translated lines touched by this selection, preserving other annotations.
  function inSelection(o){
    return o.type==='translation' && o.x<sel.x+sel.w && o.x+o.w>sel.x &&
      o.y<sel.y+sel.h && o.y+o.h>sel.y;
  }
  function applyTranslation(lines){
    const before=items;
    const next=items.filter(o=>!inSelection(o)).concat(lines);
    try {
      items=next;
      redraw();
      if(lines.length && (!painted||ctx.isContextLost?.()))throw Error();
    } catch(err) {items=before;redraw();throw err}
    undo.push(before);if(undo.length>64)undo.shift();
    redo=[];selected=-1;refresh(false);
  }

  // Send pixels, never DOM or raw text. The native handler and polling bridge
  // consume the same packet. A failed transfer cannot fall back to a bare crop.
  function clearTransfer(){
    if(transfer){clearTimeout(transfer.timer);clearTimeout(transfer.retry)}
    transfer=null;
  }
  function watch(){
    clearTimeout(transfer.timer);
    transfer.timer=setTimeout(()=>window.resumeEditor('標註傳送逾時，請重試'),5000);
  }
  window.inkAccepted=id=>{
    if(transfer?.id===id)clearTransfer();
  };
  window.nextInk=(id,offset)=>{
    if(!transfer||transfer.id!==id||!busy||leaving||offset!==transfer.next)return;
    const data=transfer.packet.slice(offset,offset+12288);
    transfer.next+=data.length;
    watch();
    announce('ink:'+id+':'+offset+':'+transfer.packet.length+':'+data);
  };
  function send(action,rect){
    const header=action+':'+rect.join(',');
    // Re-translate the source text, retaining masks and all hand-drawn marks.
    const original=action==='translate' && items.some(o=>o.type==='translation');
    if(!items.length||(original && items.every(o=>o.type==='translation'))){announce(header);return}
    try{
      if(!thumbnail&&items.some(o=>o.type==='mosaic')){
        window.resumeEditor('請點馬賽克重新載入後再試');return;
      }
      if(!painted||ctx.isContextLost?.()||canvas.hidden||canvas.width!==sel.w||canvas.height!==sel.h)throw Error();
      let png;
      try {
        if(original)redraw(true);
        png=canvas.toDataURL('image/png');
      } finally {if(original)redraw()}
      if(!png.startsWith('data:image/png;base64,iVBOR')||png.length+header.length>8388608)throw Error();
      const id=++seq;
      transfer={id,packet:header+':'+png.slice(22),next:0};
      const handler=window.webkit?.messageHandlers?.snipInk;
      if(handler){
        // Some hosts expose a message handler but never deliver its callback.
        // Retry the same id through the poll. Native commit accepts it once.
        transfer.retry=setTimeout(()=>window.nextInk(id,0),800);
        try{handler.postMessage(id+':'+transfer.packet);return}catch(_){}
      }
      window.nextInk(id,0);
    }catch(_){window.resumeEditor('無法輸出標註，請再試一次')}
  }
  return {active:()=>!!mode,hasInk:()=>items.length>0,hasTranslation:()=>items.some(inSelection),
    applyTranslation,waiting:()=>pending,fit,align,start,move,end,interrupt,reset,send,clearTransfer};
})();
