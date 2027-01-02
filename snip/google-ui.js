// Vision uses normalized, bottom-left coordinates within the materialized crop.
// Store integer, top-left image pixels, just like the other annotations.
function translationBoxes(rows,[left,top,width,height]){
  const boxes=rows.map(({box:[x,y,w,h]})=>{
    const pad=Math.max(1,Math.round(h*height*.075));
    const l=clamp(x*width,0,width),t=clamp((1-y-h)*height,0,height);
    const r=clamp((x+w)*width,0,width),b=clamp((1-y)*height,0,height);
    return {l,t,r,b,x0:Math.max(0,Math.floor(l)-pad),y0:Math.max(0,Math.floor(t)-pad),
      x1:Math.min(width,Math.ceil(r)+pad),y1:Math.min(height,Math.ceil(b)+pad)};
  });
  // Limit padding halfway across the gap to a neighbor, including numbers
  // that aren't being translated. Small OCR overlaps share a pixel boundary.
  for(let i=0;i<boxes.length;i++)for(let j=0;j<i;j++){
    const a=boxes[i],b=boxes[j];
    if(a.x0>=b.x1||b.x0>=a.x1||a.y0>=b.y1||b.y0>=a.y1)continue;
    const dx=Math.min(a.r,b.r)-Math.max(a.l,b.l);
    const dy=Math.min(a.b,b.b)-Math.max(a.t,b.t);
    if(dx<=dy && dx<=.3*Math.min(a.r-a.l,b.r-b.l)){
      const [p,q]=a.l<b.l?[a,b]:[b,a],mid=Math.round((p.r+q.l)/2);
      p.x1=Math.min(p.x1,mid);q.x0=Math.max(q.x0,mid);
    }else if(dy<=.3*Math.min(a.b-a.t,b.b-b.t)){
      const [p,q]=a.t<b.t?[a,b]:[b,a],mid=Math.round((p.b+q.t)/2);
      p.y1=Math.min(p.y1,mid);q.y0=Math.max(q.y0,mid);
    }
  }
  return boxes.map(({x0,y0,x1,y1})=>({x:left+x0,y:top+y0,w:x1-x0,h:y1-y0}));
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
    return box=>{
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
      return background;
    };
  } catch(_){return null}
}
function paintTranslation(ctx,o){
  const {x,y,w,h,background:[r,g,b],value}=o;
  const rtl=/^[\s\d\p{P}]*[\u0590-\u08ff]/u.test(value);
  ctx.save();
  ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
  ctx.fillStyle='rgb('+[r,g,b].join(',')+')';
  ctx.fillRect(x,y,w,h);
  const lum=[r,g,b].map(n=>n<11?n/3294.6:((n/255+.055)/1.055)**2.4);
  ctx.fillStyle=lum[0]*.2126+lum[1]*.7152+lum[2]*.0722>.179?'#000':'#fff';
  ctx.textBaseline='middle';ctx.direction=rtl?'rtl':'ltr';ctx.textAlign=rtl?'right':'left';
  const inset=Math.min(Math.floor(w*.05),Math.max(1,Math.floor(h*.08))),width=w-2*inset;
  const font=px=>'500 '+px+'px -apple-system,BlinkMacSystemFont,"PingFang TC",sans-serif';
  // Choose the largest size that fits, trying a second line for long translations.
  let best=0,lines=[value];
  function fit(parts){
    ctx.font=font(40);
    const length=Math.max(1,...parts.map(t=>ctx.measureText(t).width));
    // Use fillText's maxWidth for short labels. A little compression keeps
    // four-character translations of two-character labels on one line.
    const minScale=parts.length===1&&value.length<=12 ? .74 : 1;
    const size=Math.min(h/(parts.length*1.25),width*40/(length*minScale));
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
  // Only the explicit Translate action opens this flow. A disabled prompt
  // always uses the saved language, never a previous one-off choice.
  window.offerGoogle=data=>{
    if(!busy||leaving||job||!sel||data.rect.join()!==[sel.x,sel.y,sel.w,sel.h].join())return;
    markup.clearTransfer();
    job=data;
    $('#googleTitle').textContent=job.apple?tr('Apple 翻譯'):job.deepl?'DeepL':job.cloud?'Google Cloud':tr('Google 翻譯');
    $('#targetLabel').textContent=tr('目標語言');
    select.replaceChildren();
    for(const [name,code] of Object.entries(data.targets))select.add(new Option(tr(name),code));
    select.value=(data.ask&&lastTarget)||data.target;
    remove.hidden=!markup.hasTranslation();
    report(job.both?'先由 jinsb-Duo 在本機翻譯，翻不了的文字才傳給 Google。圖片留在裝置上。':job.apple?'由 jinsb-Duo 在本機翻譯，文字不會離開裝置。':job.deepl?'只將辨識文字和上下文傳給 DeepL，使用你的金鑰，可能計費。':
      job.cloud?'只傳辨識文字給 Google Cloud，使用你的金鑰，可能計費。':'只將辨識出的文字傳給 Google。圖片留在裝置上。');
    document.documentElement.classList.add('translating');
    select.closest('label').hidden=!data.ask;
    panel.classList.toggle('quick',!data.ask);
    panel.hidden=false;
    if(data.ask)ready();
    else {running(false);apply.click()}
  };
  apply.onclick=()=>{
    if(!job||apply.disabled||!Object.values(job.targets).includes(select.value))return;
    job.target=lastTarget=select.value;
    running(true);report('正在翻譯…');
    notify(job.deepl||job.apple?'start:'+job.target:'start');
  };
  function failed(message){
    panel.classList.remove('quick');
    job.request=null;
    report(message,true);ready();
  }
  // Both providers return one value per original OCR index. Repeated strings
  // may have different meanings. Never place the result by string equality.
  async function paint(data,values){
    const boxes=translationBoxes(data.rows,data.rect);
    const colors=await translationColors(data.swatch,data.rect);
    if(data!==job||leaving||data.request?.signal.aborted)return;
    const overlay=[];
    for(const group of data.groups)for(const part of group)for(const id of part){
      const o=boxes[id],value=values[id];
      if(o.w<=0||o.h<=0||typeof value!=='string'||!value.trim())throw Error('mismatch');
      overlay.push({type:'translation',x:o.x,y:o.y,w:o.w,h:o.h,
        background:colors?colors(o):[32,37,47],value});
    }
    try {markup.applyTranslation(overlay)}catch(_){throw Error('draw')}
    close();
  }
  window.finishDeepL=async({id,values,error})=>{
    const data=job;
    if(!(data?.deepl||data?.apple)||data.id!==id||!apply.disabled||leaving)return;
    if(error){failed(error);return}
    try{await paint(data,values)}
    catch(_){if(data===job&&!leaving)failed('無法套用譯文，請縮小選區')}
  };
  // Group Google Cloud inputs by paragraph, preserving physical breaks.
  // The free service receives all the lines in the same reading order.
  async function request(blocks,target,key,signal){
    const cloud=!!key,lines=blocks.flat();
    const url=cloud?'https://translation.googleapis.com/language/translate/v2':
      'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&dt=t&tl='+encodeURIComponent(target);
    const body=cloud?JSON.stringify({q:blocks.map(block=>block.join('\n')),target,format:'text'}):
      new URLSearchParams({q:lines.join('\n')});
    const headers=cloud?{'Content-Type':'application/json','X-Goog-Api-Key':key}:{};
    const res=await fetch(url,{method:'POST',body,headers,signal,credentials:'omit',
      redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'});
    if(res.status===429)throw Error('limited');
    if(cloud&&[400,401,403].includes(res.status))throw Error('key');
    if(!res.ok)throw Error('network');
    const json=await res.json();
    let output;
    if(cloud){
      const translations=json?.data?.translations;
      if(translations?.length!==blocks.length)throw Error('mismatch');
      output=translations.flatMap((t,i)=>{
        const rows=t?.translatedText?.trim().split(/\r?\n/);
        if(rows?.length!==blocks[i].length)throw Error('mismatch');
        return rows;
      });
    }else{
      const pairs=json?.[0]?.filter(p=>p&&typeof p[0]==='string');
      if(pairs?.length===lines.length && pairs.every((p,i)=>p[1]?.trim()===lines[i]))
        output=pairs.map(p=>p[0]);
      else {
        const compact=s=>s.replace(/\s+/g,'');
        const echoed=pairs?.map(p=>p[1]).join('');
        if(!echoed||compact(echoed)!==compact(lines.join('')))throw Error('mismatch');
        output=pairs.map(p=>p[0]).join('').trim().split(/\r?\n/);
      }
    }
    if(output?.length!==lines.length || output.some(t=>typeof t!=='string'||!t.trim()||t.length>12000))
      throw Error('mismatch');
    return output.map(t=>t.trim().replace(/\s+/g,' '));
  }
  window.runGoogle=async({id,key,groups:rest,known})=>{
    const data=job;
    if(!data||data.deepl||(data.apple&&!(data.both&&rest))||data.id!==id||data.request||data.cloud!==!!key||!apply.disabled)return;
    const controller=data.request=new AbortController();
    const timer=setTimeout(()=>controller.abort(),40000);
    try {
      const groups=rest||data.groups,translated=known||[];
      for(let i=0;i<groups.length;i++){
        if(data!==job||controller.signal.aborted)throw Error();
        if(groups.length>1)report(tr('正在翻譯…')+' '+(i+1)+' / '+groups.length);
        const blocks=groups[i].map(part=>part.map(id=>data.rows[id].text.replace(/[\r\n\u2028\u2029]+/g,' ').trim()));
        const values=await request(blocks,data.target,key,controller.signal);
        groups[i].flat().forEach((id,j)=>translated[id]=values[j]);
      }
      await paint(data,translated);
    } catch(e) {
      if(data!==job||leaving)return;
      const reason=controller.signal.aborted?'翻譯逾時，請再試一次':({
        limited:'Google 暫時限制請求，請稍後再試或在設定切換翻譯服務。',
        key:'請檢查 Cloud 金鑰、API 權限與帳單設定。',
        mismatch:'譯文與原文行數不符，請縮小選區再試。',
        draw:'無法套用譯文，請縮小選區'
      })[e.message];
      failed(reason||(data.cloud?'翻譯失敗，請檢查網路或稍後重試。':
        '無法連上 Google 翻譯，可能已限流。請稍後再試或在設定切換服務。'));
    } finally {clearTimeout(timer)}
  };
  window.addEventListener('pagehide',window.stopGoogle);
})();
