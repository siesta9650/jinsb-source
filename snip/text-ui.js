// Only the system keyboard edits text. UIKit hosts the field when available.
const textInput=(()=>{
  const modal=$('#compose'), draft=$('#draft'), apply=$('#applyText'), warning=$('#textWarning');
  const native=document.documentElement.dataset.input==='native';
  let session=null, pending='', retry, deadline, useTitle=false;
  function warn(message=''){
    warning.textContent=tr(message);warning.hidden=!message;
  }
  function wait(op=''){
    clearTimeout(retry);clearTimeout(deadline);
    pending=op;apply.disabled=!!op;
  }
  function frame(){
    const r=draft.getBoundingClientRect();
    return [r.x,r.y,r.width,r.height].map(Math.round);
  }
  function send(op,extra={}){
    const data=JSON.stringify({op,id:session.id,...extra});
    const fallback=()=>{useTitle=true;announce('input:'+encodeURIComponent(data))};
    const handler=window.webkit?.messageHandlers?.snipInk;
    if(handler&&!useTitle){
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
      if(op==='open'){send('cancel');webField()}
      else warn('沒有收到回應，請再試一次');
    },1800);
    send(op,extra);
  }
  function placeField(){
    if(session?.field&&!pending)send('place',{frame:frame()});
  }
  function webField(){
    session.field=false;draft.style.visibility='';
    draft.focus({preventScroll:true});
    draft.setSelectionRange(draft.value.length,draft.value.length);
  }
  function finish(save){
    const done=session.done, value=save?draft.value.trim():'';
    wait();session=null;draft.blur();draft.value='';
    modal.hidden=true;modal.classList.remove('modalButtons');
    done(value);
    if(save)sync(true);
  }
  window.textReply=(id,op,value)=>{
    if(!session||id!==session.id||leaving)return;
    if(op==='missing'&&session.field&&!pending){warn('鍵盤尚未顯示，請輕點文字框');return}
    if(op==='visible'){warn();return}
    if(op==='cancel'){finish(false);return}
    if(op==='ready'&&pending==='open'){
      wait();modal.classList.toggle('modalButtons',value==='modal');placeField();
    }else if(op==='web'&&pending==='open'){wait();webField()}
    else if(op==='limit'){wait();warn('文字最多 240 字，請縮短後再試')}
    else if(op==='retry'){wait();warn('無法取得文字，請再試一次')}
    else if(op==='apply'&&session.field){draft.value=value;finish(true)}
  };
  $('#discardText').onclick=()=>{
    if(!session)return;
    wait();
    if(session.field)send('cancel');
    finish(false);
  };
  apply.onclick=()=>{
    if(!session||pending)return;
    if(session.field)request('apply');else finish(true);
  };
  document.addEventListener('mousedown',e=>{
    if(session&&e.target!==draft)e.preventDefault();
  },true);
  return {
    pending:()=>!!pending, placeField,
    show(value,done){
      session={id:++seq,done,field:native};
      draft.value=value;modal.hidden=false;warn();
      if(!native){webField();return}
      draft.blur();draft.style.visibility='hidden';
      request('open',{frame:frame(),value});
    }
  };
})();
