// Keep editing local to this image. Native and on-screen keyboards exchange
// a draft only on explicit transitions, never on individual keystrokes.
const textInput=(()=>{
  const modal=$('#compose'), draft=$('#draft'), pad=$('#pad'), toggle=$('#switchKeys');
  const apply=$('#applyText'), warning=$('#textWarning');
  const native=document.documentElement.dataset.input==='native';
  let session=null, pending='', retry, deadline, useTitle=false;
  function warn(message=''){
    warning.textContent=message;warning.hidden=!message;
  }
  function wait(op=''){
    clearTimeout(retry);clearTimeout(deadline);
    pending=op;toggle.disabled=apply.disabled=!!op;
  }
  function frame(){
    const r=draft.getBoundingClientRect();
    return [r.x,r.y,r.width,r.height].map(Math.round);
  }
  function send(op,extra={}){
    const data=JSON.stringify({op,id:session.id,...extra});
    const fallback=()=>{
      if(op!=='paste')useTitle=true;
      announce('input:'+encodeURIComponent(data));
    };
    const handler=window.webkit?.messageHandlers?.snipInk;
    if(handler&&!useTitle&&op!=='paste'){
      try{
        if(pending===op)retry=setTimeout(fallback,550);
        handler.postMessage('input:'+data);
        return;
      }catch(_){clearTimeout(retry)}
    }
    fallback();
  }
  function request(op,extra){
    wait(op);warn();
    deadline=setTimeout(()=>{
      wait();
      if(op==='open'){
        send('cancel');session.field=false;usePad();
      }else warn('沒有收到回應，請再試一次');
    },1800);
    send(op,extra);
  }
  function placeField(){
    if(session?.field&&!pending)send('place',{frame:frame()});
  }
  function system(){
    pad.hidden=true;toggle.textContent='備用鍵盤';
    modal.classList.remove('padMode');
    draft.readOnly=false;
    session.id=++seq;
    if(native){
      session.field=true;draft.blur();draft.style.visibility='hidden';
      request('open',{frame:frame(),value:draft.value});
    }else webField();
  }
  function webField(){
    session.field=false;draft.style.visibility='';
    draft.focus({preventScroll:true});
    draft.setSelectionRange(draft.value.length,draft.value.length);
  }
  function usePad(){
    session.field=false;draft.blur();draft.readOnly=true;draft.style.visibility='';
    draft.setSelectionRange(draft.value.length,draft.value.length);
    draft.scrollTop=draft.scrollHeight;
    modal.classList.add('padMode');
    pad.hidden=false;toggle.textContent='系統鍵盤';
    numeric=upper=false;labels();
  }
  function finish(save){
    const done=session.done, value=save?draft.value.trim():'';
    wait();session=null;draft.blur();draft.value='';
    modal.hidden=pad.hidden=true;
    done(value);
    if(save)sync(true);
  }
  window.textReply=(id,op,value)=>{
    if(!session||id!==session.id||leaving)return;
    if(op==='unfocused'&&!pending&&session.field){request('pad');return}
    if(!pending)return;
    if(op==='ready'&&pending==='open'){wait();placeField()}
    else if(op==='web'&&pending==='open'){wait();webField()}
    else if(op==='limit'){wait();warn('文字最多 240 字，請縮短後再試')}
    else if(op==='retry'){wait();warn('無法取得文字，請再試一次')}
    else if(op===pending&&op==='paste'){
      wait();if(value)insert(value);else warn('剪貼板沒有可貼上的文字');
    }else if(op===pending&&(op==='apply'||op==='pad')){
      wait();draft.value=value;
      if(op==='apply')finish(true);else usePad();
    }
  };
  $('#discardText').onclick=()=>{
    if(!session)return;
    wait();
    if(session.field)send('cancel');
    // If the title bridge is in use, leave the cancel command intact.
    finish(false);
  };
  apply.onclick=()=>{
    if(!session||pending)return;
    if(session.field)request('apply');else finish(true);
  };
  toggle.onclick=()=>{
    if(!session||pending)return;
    warn();
    if(!pad.hidden)system();
    else if(session.field)request('pad');
    else usePad();
  };
  document.addEventListener('mousedown',e=>{
    if(session&&e.target!==draft)e.preventDefault();
  },true);

  // A user-selectable local keyboard stays usable even if the host cannot
  // present the system input view. No network or external keyboard is needed.
  let numeric=false,upper=false;
  const pages=[['qwertyuiop','asdfghjkl','zxcvbnm'],['1234567890','-/:;()$&@','.,?!+#%']];
  const keys=[];
  function insert(value){
    let start=draft.selectionStart, end=draft.selectionEnd;
    if(value==='⌫'){
      if(start===end&&start){
        const left=draft.value.slice(0,start);
        const last=typeof Intl.Segmenter==='function'?
          [...new Intl.Segmenter().segment(left)].pop().segment:Array.from(left).pop();
        start-=last.length;
      }
      value='';
    }
    if(draft.value.length-end+start+value.length>draft.maxLength){warn('文字最多 240 字');return}
    warn();draft.setRangeText(value,start,end,'end');draft.scrollTop=draft.scrollHeight;
  }
  function labels(){
    for(const [b,i,j] of keys){
      const c=pages[+numeric][i][j];
      b.textContent=upper?c.toUpperCase():c;
    }
    shift.disabled=numeric;shift.setAttribute('aria-pressed',String(upper));
    symbols.textContent=numeric?'ABC':'123';
  }
  function row(){
    const el=document.createElement('div');pad.append(el);return el;
  }
  function key(parent,label,fn,special=true){
    const b=document.createElement('button');
    b.textContent=label;if(special)b.className='special';
    b.onclick=()=>{if(session&&!pending&&!pad.hidden)fn(b.textContent)};
    parent.append(b);return b;
  }
  let shift;
  pages[0].forEach((line,i)=>{
    const el=row();
    if(i===2)shift=key(el,'⇧',()=>{upper=!upper;labels()});
    [...line].forEach((c,j)=>keys.push([key(el,c,insert,false),i,j]));
    if(i===2)key(el,'⌫',insert).setAttribute('aria-label','退格');
  });
  const bottom=row();
  const symbols=key(bottom,'123',()=>{numeric=!numeric;upper=false;labels()});
  if(native)key(bottom,'貼上',()=>request('paste'));
  key(bottom,'空白',()=>insert(' ')).classList.add('space');
  key(bottom,'換行',()=>insert('\n'));
  return {
    pending:()=>!!pending, placeField,
    show(value,done){
      session={done};draft.value=value;modal.hidden=false;
      warn();system();
    }
  };
})();
