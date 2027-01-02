// Vision uses normalized, bottom-left coordinates within the materialized crop.
// Store integer, top-left image pixels, just like the other annotations.
function translationBox([x,y,w,h],[left,top,width,height]){
  const pad=Math.max(1,Math.round(h*height*.075));
  const x0=clamp(Math.floor(x*width)-pad,0,width), y0=clamp(Math.floor((1-y-h)*height)-pad,0,height);
  const x1=clamp(Math.ceil((x+w)*width)+pad,0,width), y1=clamp(Math.ceil((1-y)*height)+pad,0,height);
  return {x:left+x0,y:top+y0,w:x1-x0,h:y1-y0};
}
async function translationColors(src,rect){
  if(!src)return null;
  try {
    const img=new Image();img.src=src;await img.decode();
    const canvas=document.createElement('canvas');
    const w=canvas.width=img.naturalWidth,h=canvas.height=img.naturalHeight;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(img,0,0);
    const data=ctx.getImageData(0,0,w,h).data;
    canvas.width=canvas.height=1;
    // The most common color along the border is usually the background.
    return (box,boxes)=>{
      const bins=new Map();
      let best=null;
      function add(x,y){
        const i=4*(clamp(Math.floor((y-rect[1])*h/rect[3]),0,h-1)*w+
          clamp(Math.floor((x-rect[0])*w/rect[2]),0,w-1));
        const r=data[i],g=data[i+1],b=data[i+2],key=(r>>4)*256+(g>>4)*16+(b>>4);
        if(!bins.has(key))bins.set(key,[0,0,0,0]);
        const v=bins.get(key);v[0]+=r;v[1]+=g;v[2]+=b;v[3]++;
        if(!best||best[3]<v[3])best=v;
      }
      for(let i=0;i<=16;i++){
        const x=box.x+i*box.w/16;
        add(x,box.y);add(x,box.y+box.h-1);
      }
      const background=best.slice(0,3).map(n=>Math.round(n/best[3]));
      // Borrow a short stretch of blank space for longer translations. Stop
      // at the next observation, a color change or the edge of this crop.
      const end=box.x+box.w;
      let right=Math.min(rect[0]+rect[2],end+box.h*5);
      for(const b of boxes){
        if(b!==box && b.x>box.x && b.y<box.y+box.h && b.y+b.h>box.y)
          right=Math.min(right,b.x-2);
      }
      const x0=Math.floor((end-rect[0])*w/rect[2]),x1=Math.floor((right-rect[0])*w/rect[2]);
      const y0=Math.floor((box.y-rect[1])*h/rect[3]),y1=Math.ceil((box.y+box.h-rect[1])*h/rect[3]);
      let extra=0;
      scan:for(let x=x0;x<x1;x++){
        for(let y=y0;y<y1;y++){
          const i=4*(y*w+x);
          if(Math.abs(data[i]-background[0])+Math.abs(data[i+1]-background[1])+
             Math.abs(data[i+2]-background[2])>36)break scan;
        }
        extra=Math.max(0,Math.floor(x*rect[2]/w+rect[0]-end));
      }
      return {background,extra};
    };
  } catch(_){return null}
}
(()=>{
  const panel=$('#googlePanel'),select=$('#googleTarget'),status=$('#googleStatus');
  const source=$('#googleSource'),original=$('#googleOriginal'),count=$('#googleCount');
  const apply=$('#googleApply'),remove=$('#googleUndo');
  let job=null,lastTarget='';
  const report=(text,error=false)=>{status.textContent=tr(text);status.classList.toggle('error',error)};
  const notify=action=>announce('google:'+job.id+':'+action);
  function running(active){
    source.disabled=select.disabled=remove.disabled=active;
    apply.disabled=active||!job.blocks.length;
    apply.setAttribute('aria-busy',String(active));
    apply.textContent=tr(active?(job.awaiting?'正在辨識文字…':'正在翻譯…'):'翻譯');
  }
  function ready(){
    running(false);notify('ready');
  }
  function preview(rows){
    job.boxes=rows.map(row=>({text:row.text.replace(/[\r\n\u2028\u2029]+/g,' ').trim(),
      ...translationBox(row.box,job.rect)}));
    job.blocks=translationBlocks(job.boxes);
    original.textContent=rows.map(row=>row.text).join('\n')||tr('未辨識到文字，請切換來源語言或重新框選。');
    original.scrollTop=0;
    const n=rows.length,p=job.blocks.length;
    count.textContent=document.documentElement.lang==='en'?
      n+(n===1?' line':' lines')+' · '+p+(p===1?' paragraph':' paragraphs'):n+' 行 · '+p+' 段';
    report(!p?'找不到可翻譯的文字':job.cloud?'只傳辨識文字給 Google Cloud，使用你的金鑰，可能計費。':'只將辨識出的文字傳給 Google。圖片留在裝置上。',!p);
    ready();
  }
  window.stopGoogle=()=>{
    job?.request?.abort();
    job=null;panel.hidden=true;original.textContent='';count.textContent='';
    document.documentElement.classList.remove('translating');
  };
  function close(){
    if(!job)return;
    notify('close');window.stopGoogle();
  }
  $('#googleClose').onclick=close;
  remove.onclick=()=>{if(job&&!remove.disabled){markup.applyTranslation([]);close()}};
  window.offerGoogle=data=>{
    if(!busy||leaving||job||!sel||data.rect.join()!==[sel.x,sel.y,sel.w,sel.h].join())return;
    markup.clearTransfer();
    job=data;
    $('#googleTitle').textContent=job.cloud?'Google Cloud':tr('Google 翻譯');
    $('#targetLabel').textContent=tr('目標語言');
    $('#sourceLabel').textContent=tr('來源語言');
    $('#originalLabel').textContent=tr('OCR 原文預覽');
    source.replaceChildren(new Option(tr('自動偵測'),'auto'));
    select.replaceChildren();
    for(const [name,code] of Object.entries(data.targets)){
      select.add(new Option(tr(name),code));source.add(new Option(tr(name),code));
    }
    source.value=data.source;
    select.value=lastTarget||data.target;
    remove.hidden=!markup.hasTranslation();
    document.documentElement.classList.add('translating');
    panel.hidden=false;
    preview(data.rows);
  };
  source.onchange=()=>{
    if(!job||source.disabled||job.source===source.value)return;
    job.awaiting=source.value;
    running(true);report('正在辨識文字…');
    notify('source:'+job.awaiting);
  };
  window.updateGoogleSource=({id,source:code,rows,error})=>{
    if(!job||job.id!==id||job.awaiting!==code)return;
    job.awaiting=null;
    if(error){source.value=job.source;report(error,true);ready();return}
    job.source=code;
    preview(rows);
  };
  apply.onclick=()=>{
    if(!job||apply.disabled||!Object.values(job.targets).includes(select.value))return;
    job.target=lastTarget=select.value;
    running(true);report('正在翻譯…');notify('start');
  };

  // Every input is a paragraph. A response may contain multiple sentences or
  // embedded newlines. Match echoed source fragments first, as an extra
  // newline inside a paragraph can coincide with a lost one between blocks.
  function freeResults(json,paragraphs){
    const pairs=json?.[0]?.filter(p=>p&&typeof p[0]==='string');
    if(!pairs?.length)return null;
    const text=pairs.map(p=>p[0]).join('').trim();
    if(paragraphs.length===1)return [text];
    const flat=s=>s.replace(/\s/g,'');
    let input='',output='';
    const results=[];
    for(const [translated,echo] of pairs){
      if(typeof echo!=='string'||results.length===paragraphs.length)break;
      input+=flat(echo);output+=translated;
      if(input===flat(paragraphs[results.length])){
        results.push(output);input='';output='';
      }
    }
    if(results.length===paragraphs.length && results.join('').trim()===text)return results;
    return text.split(/\r?\n/);
  }
  // These requests carry text only. No screenshots, API keys in URLs, cookies,
  // third-party proxies, automatic retries or paid fallback on a free request.
  async function request(paragraphs,from,target,key,signal){
    const cloud=!!key;
    const url=cloud?'https://translation.googleapis.com/language/translate/v2':
      'https://translate.googleapis.com/translate_a/single?client=gtx&sl='+encodeURIComponent(from)+'&dt=t&tl='+encodeURIComponent(target);
    const body=cloud?JSON.stringify({q:paragraphs,target,format:'text',source:from==='auto'?undefined:from}):
      new URLSearchParams({q:paragraphs.join('\n')});
    const headers=cloud?{'Content-Type':'application/json','X-Goog-Api-Key':key}:{};
    const res=await fetch(url,{method:'POST',body,headers,signal,credentials:'omit',
      redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'});
    if(res.status===429)throw Error('limited');
    if(cloud&&[400,401,403].includes(res.status))throw Error('key');
    if(!res.ok)throw Error('network');
    const json=await res.json();
    const output=cloud?json?.data?.translations?.map(t=>t.translatedText):freeResults(json,paragraphs);
    if(output?.length!==paragraphs.length || output.some(t=>typeof t!=='string'||!t.trim()||t.length>12000))
      throw Error('mismatch');
    return output.map(t=>t.trim().replace(/\r\n?/g,'\n').replace(/\n+/g,'\n').replace(/[^\S\n]+/g,' '));
  }
  function batches(blocks){
    const groups=[],seen=new Set();
    let size=0;
    for(const block of blocks){
      const line=block.text;
      if(seen.has(line))continue;
      if(line.length>4000)throw Error('large');
      if(!groups.length||size+line.length>4000||groups.at(-1).length>=96){
        groups.push([]);size=0;
      }
      groups.at(-1).push(line);size+=line.length+1;seen.add(line);
    }
    return groups;
  }
  window.runGoogle=async({id,key})=>{
    const data=job;
    if(!data||data.id!==id||data.awaiting||data.request||data.cloud!==!!key||!apply.disabled)return;
    const controller=data.request=new AbortController();
    const timer=setTimeout(()=>controller.abort(),40000);
    try {
      const {boxes,blocks}=data;
      if(!blocks.length)throw Error('empty');
      const groups=batches(blocks),translated=new Map();
      for(let i=0;i<groups.length;i++){
        if(data!==job||controller.signal.aborted)throw Error();
        if(groups.length>1)report(tr('正在翻譯…')+' '+(i+1)+' / '+groups.length);
        const values=await request(groups[i],data.source,data.target,key,controller.signal);
        groups[i].forEach((source,j)=>translated.set(source,values[j]));
      }
      const colors=await translationColors(data.swatch,data.rect);
      if(data!==job||leaving||controller.signal.aborted)throw Error();
      const ctx=document.createElement('canvas').getContext('2d');
      const overlay=blocks.flatMap(block=>{
        const strips=block.rows.map(({x,y,w,h})=>({x,y,w,h,
          ...(colors?colors({x,y,w,h},boxes):{background:[32,37,47],extra:0})}));
        return layoutTranslation(ctx,strips,translated.get(block.text));
      });
      try {markup.applyTranslation(overlay)}catch(_){throw Error('draw')}
      close();
    } catch(e) {
      if(data!==job||leaving)return;
      data.request=null;
      const reason=controller.signal.aborted?'翻譯逾時，請再試一次':({
        limited:'Google 暫時限制請求，請稍後再試或在設定切換翻譯服務。',
        key:'請檢查 Cloud 金鑰、API 權限與帳單設定。',
        mismatch:'無法對應譯文段落，請縮小選區再試。',
        large:'文字過多，請縮小選區',
        empty:'找不到可翻譯的文字',
        draw:'無法套用譯文，請縮小選區'
      })[e.message];
      report(reason||(data.cloud?'翻譯失敗，請檢查網路或稍後重試。':
        '無法連上 Google 翻譯，可能已限流。請稍後再試或在設定切換服務。'),true);
      ready();
    } finally {clearTimeout(timer)}
  };
  window.addEventListener('pagehide',window.stopGoogle);
})();
