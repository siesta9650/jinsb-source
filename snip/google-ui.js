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
function paintTranslation(ctx,o){
  const {x,y,w,h,background:[r,g,b],value}=o;
  const rtl=/^[\s\d\p{P}]*[\u0590-\u08ff]/u.test(value);
  ctx.save();
  const room=w+(rtl?0:o.extra);
  ctx.beginPath();ctx.rect(x,y,room,h);ctx.clip();
  ctx.fillStyle='rgb('+[r,g,b].join(',')+')';
  ctx.fillRect(x,y,w,h);
  const lum=[r,g,b].map(n=>n<11?n/3294.6:((n/255+.055)/1.055)**2.4);
  ctx.fillStyle=lum[0]*.2126+lum[1]*.7152+lum[2]*.0722>.179?'#000':'#fff';
  ctx.textBaseline='middle';ctx.direction=rtl?'rtl':'ltr';ctx.textAlign=rtl?'right':'left';
  const inset=Math.min(Math.floor(w*.05),Math.max(1,Math.floor(h*.08))),width=room-2*inset;
  const font=px=>'500 '+px+'px -apple-system,BlinkMacSystemFont,"PingFang TC",sans-serif';
  // Choose the largest size that fits, trying a second line for long translations.
  let best=0,lines=[value];
  function fit(parts){
    ctx.font=font(40);
    const length=Math.max(1,...parts.map(t=>ctx.measureText(t).width));
    const size=Math.min(h/(parts.length*1.25),width*40/length);
    if(size>best){best=size;lines=parts}
  }
  fit([value]);
  if(best<h*.42&&h>12&&value.length>3){
    const chars=Array.from(value),middle=Math.floor(chars.length/2);
    let split=middle;
    for(let i=0;i<Math.ceil(middle*.45);i++){
      if(/\s/.test(chars[middle-i])){split=middle-i;break}
      if(/\s/.test(chars[middle+i])){split=middle+i;break}
    }
    fit([chars.slice(0,split).join('').trim(),chars.slice(split).join('').trim()]);
  }
  ctx.font=font(Math.max(1,best));
  lines.forEach((line,i)=>ctx.fillText(line,rtl?x+w-inset:x+inset,y+(i+.5)*h/lines.length,width));
  ctx.restore();
}

(()=>{
  const panel=$('#googlePanel'),select=$('#googleTarget'),status=$('#googleStatus');
  const apply=$('#googleApply'),remove=$('#googleUndo');
  let job=null,lastTarget='';
  const report=(text,error=false)=>{status.textContent=tr(text);status.classList.toggle('error',error)};
  const notify=action=>announce('google:'+job.id+':'+action);
  function running(active){
    select.disabled=remove.disabled=apply.disabled=active;
    apply.textContent=tr(active?'正在翻譯…':'翻譯');
  }
  function ready(){
    running(false);notify('ready');
  }
  window.stopGoogle=()=>{
    job?.request?.abort();
    job=null;panel.hidden=true;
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
    select.replaceChildren();
    for(const [name,code] of Object.entries(data.targets))select.add(new Option(tr(name),code));
    select.value=lastTarget||data.target;
    remove.hidden=!markup.hasTranslation();
    report(job.cloud?'只傳辨識文字給 Google Cloud，使用你的金鑰，可能計費。':'只將辨識出的文字傳給 Google。圖片留在裝置上。');
    document.documentElement.classList.add('translating');
    panel.hidden=false;ready();
  };
  apply.onclick=()=>{
    if(!job||apply.disabled||!Object.values(job.targets).includes(select.value))return;
    job.target=lastTarget=select.value;
    running(true);report('正在翻譯…');notify('start');
  };
  // These requests carry text only. No screenshots, API keys in URLs, cookies,
  // third-party proxies, automatic retries or paid fallback on a free request.
  async function request(lines,target,key,signal){
    const cloud=!!key;
    const url=cloud?'https://translation.googleapis.com/language/translate/v2':
      'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&dt=t&tl='+encodeURIComponent(target);
    const body=cloud?JSON.stringify({q:lines,target,format:'text'}):new URLSearchParams({q:lines.join('\n')});
    const headers=cloud?{'Content-Type':'application/json','X-Goog-Api-Key':key}:{};
    const res=await fetch(url,{method:'POST',body,headers,signal,credentials:'omit',
      redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'});
    if(res.status===429)throw Error('limited');
    if(cloud&&[400,401,403].includes(res.status))throw Error('key');
    if(!res.ok)throw Error('network');
    const json=await res.json();
    let output;
    if(cloud)output=json?.data?.translations?.map(t=>t.translatedText);
    else {
      const pairs=json?.[0]?.filter(p=>p&&typeof p[0]==='string');
      output=pairs?.map(p=>p[0]).join('').trim().split(/\r?\n/);
      if(output?.length!==lines.length && pairs?.length===lines.length &&
        pairs.every((p,i)=>p[1]?.trim()===lines[i]))output=pairs.map(p=>p[0]);
    }
    if(output?.length!==lines.length || output.some(t=>typeof t!=='string'||!t.trim()||t.length>12000))
      throw Error('mismatch');
    return output.map(t=>t.trim().replace(/\s+/g,' '));
  }
  function batches(rows){
    const groups=[],seen=new Set();
    let size=0;
    for(const row of rows){
      const line=row.text;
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
    if(!data||data.id!==id||data.request||data.cloud!==!!key||!apply.disabled)return;
    const controller=data.request=new AbortController();
    const timer=setTimeout(()=>controller.abort(),40000);
    try {
      const boxes=data.rows.map(row=>({text:row.text.replace(/[\r\n\u2028\u2029]+/g,' ').trim(),
        ...translationBox(row.box,data.rect)}));
      const rows=boxes.filter(o=>o.w>1&&o.h>1&&/\p{L}/u.test(o.text));
      if(!rows.length)throw Error('empty');
      const groups=batches(rows),translated=new Map();
      for(let i=0;i<groups.length;i++){
        if(data!==job||controller.signal.aborted)throw Error();
        if(groups.length>1)report(tr('正在翻譯…')+' '+(i+1)+' / '+groups.length);
        const values=await request(groups[i],data.target,key,controller.signal);
        groups[i].forEach((source,j)=>translated.set(source,values[j]));
      }
      const colors=await translationColors(data.swatch,data.rect);
      if(data!==job||leaving||controller.signal.aborted)throw Error();
      const overlay=rows.map(o=>({type:'translation',x:o.x,y:o.y,w:o.w,h:o.h,
        ...(colors?colors(o,boxes):{background:[32,37,47],extra:0}),value:translated.get(o.text)}));
      try {markup.applyTranslation(overlay)}catch(_){throw Error('draw')}
      close();
    } catch(e) {
      if(data!==job||leaving)return;
      data.request=null;
      const reason=controller.signal.aborted?'翻譯逾時，請再試一次':({
        limited:'Google 暫時限制請求，請稍後再試或在設定切換翻譯服務。',
        key:'請檢查 Cloud 金鑰、API 權限與帳單設定。',
        mismatch:'譯文與原文行數不符，請縮小選區再試。',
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
