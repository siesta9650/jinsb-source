// Inlined into view.html. Only the current line may change the text or audio.
const bubble=document.getElementById('bubble');
const layer=document.getElementById('dialogueLayer');
const textBox=document.getElementById('bubbleText');
const segmenter=typeof Intl.Segmenter==='function'
  ? new Intl.Segmenter('zh-Hant',{granularity:'grapheme'}) : null;
let current=null, lastLine=-1;
const soyoClips=new Map();

function indexSoyoVoices(entries){
  soyoClips.clear();
  const files=new Map();
  for(const [path,item] of entries){
    if(/^voices\/[\w-]+\.(mp3|wav|m4a)$/i.test(path) && item._data.uncompressedSize>0)
      files.set(path.toLowerCase(),item);
  }
  soyoLines.forEach(([,alias],i)=>{
    const base='voices/'+String(i+1).padStart(3,'0');
    const file=files.get(alias.toLowerCase()) || files.get(base+'.mp3') ||
      files.get(base+'.m4a') || files.get(base+'.wav');
    if(file) soyoClips.set(i,file);
  });
  window.petBag=null;
}

function nextLine(){
  const voicedIdx=petLines===soyoLines ? petLines.map((l,i)=>i).filter(i=>soyoClips.has(i)||String(petLines[i][1]||'').startsWith('http')) : [];
  const voiced=petLines===soyoLines && voicedIdx.length && !options.allSoyo;
  const bagKey=voiced ? 'petBag.soyo.voice.'+voicedIdx.join('-') :
    petLines===soyoLines ? 'petBag.soyo' : 'petBag';
  if(!window.petBag){
    try { window.petBag=JSON.parse(localStorage.getItem(bagKey)||'null'); } catch(_) {}
  }
  const bag=window.petBag;
  if(!Array.isArray(bag) || !bag.length ||
    !bag.every(i=>Number.isInteger(i) && petLines[i] && (!voiced || voicedIdx.includes(i)))){
    const order=voiced ? voicedIdx.slice() : petLines.map((_,i)=>i);
    for(let i=order.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [order[i],order[j]]=[order[j],order[i]];
    }
    const end=order.length-1;
    if(end>0 && order[end]===lastLine) [order[0],order[end]]=[order[end],order[0]];
    window.petBag=order;
  }
  lastLine=window.petBag.pop();
  try { localStorage.setItem(bagKey,JSON.stringify(window.petBag)); } catch(_) {}
  return petLines[lastLine];
}

// Only the overlay changes. Never resize the WebGL canvas for speech.
function fitDialogue(){
  if(scene) return fitSceneBubble();
  // Measure on the default 140 × 187 stage. A single scale includes text,
  // padding, borders and ornaments, even at the smallest size setting.
  const h=layer.clientHeight, w=layer.clientWidth;
  const r=homeSpace();
  layer.style.transform='translateX('+r.home+'px) scale('+Math.min(r.width/w,innerHeight/h)+')';
  const topLimit=Math.ceil(h*.52);
  const maxHeight=h-topLimit-5;
  const english=layer.classList.contains("en");
  for(let size=13;size>=(english?9:10);size--){
    const compact=size<13;
    const pad=compact ? 5 : 8;
    bubble.style.padding=pad+'px '+(pad+1)+'px';
    textBox.style.fontSize=size+'px';
    textBox.style.lineHeight=Math.ceil(size*(compact?(english?1.2:1.24):1.38))+'px';
    textBox.style.maxHeight=Math.max(13,maxHeight-2*pad-2)+'px';
    if(textBox.scrollHeight<=textBox.clientHeight && textBox.scrollWidth<=textBox.clientWidth) break;
  }
  const height=bubble.offsetHeight;
  bubble.style.top=Math.max(topLimit,Math.min(h-height-5,Math.round(h*.80-height/2)))+'px';
}
window.addEventListener('resize',()=>{if(current) fitDialogue()});

function releaseVoice(line){
  clearTimeout(line.loading);
  line.abort.abort();
  if(line.source){
    line.source.onended=null;
    try { line.source.stop(); } catch(_) {}
    line.source.disconnect();
    line.gain.disconnect();
    line.source=line.gain=null;
  }
  if(line.audio){
    line.audio.onended=line.audio.onerror=line.audio.onplaying=null;
    line.audio.pause();
    line.audio.removeAttribute('src');
    line.audio.load();
    line.audio=null;
  }
  if(line.localURL){
    URL.revokeObjectURL(line.localURL);
    line.localURL=null;
  }
}
function restActor(actor,hidden=false){
  const motions=actor?.internalModel?.motionManager;
  if(!motions) return;
  const face=motions.expressionManager;
  if(face){
    // resetExpression alone is temporary: motionFinish restores currentExpression.
    // Also invalidate a pending expression load from the previous line.
    face.reserveExpressionIndex=-1;
    face.currentExpression=face.defaultExpression;
    if(hidden) face.stopAllExpressions();
    else face.resetExpression();
  }
  const idle=motions.groups?.idle;
  if(hidden) motions.stopAllMotions();
  if(idle && motions.definitions?.[idle]?.length &&
      (motions.state.currentGroup!==idle || motions.state.reservedGroup)){
    actor.motion(idle,0,3).catch(()=>{});
  }
}
function retire(line){
  if(!line || current!==line) return;
  current=null;
  for(const timer of [line.type,line.hold,line.fade]) clearTimeout(timer);
  releaseVoice(line);
  restActor(line.actor);
}
function finishIfReady(line){
  if(current!==line || !line.spoken || !line.typed || line.hold) return;
  bubble.classList.add('done');
  if(line.turn){
    line.hold=setTimeout(()=>advanceScene(line),line.silent?2100:line.turn.clip?350:1050);
    return;
  }
  const delay=line.silent ? Math.max(2400,line.chars.length*(line.english?43:105)) : 1400;
  line.hold=setTimeout(()=>{
    if(current!==line) return;
    bubble.classList.remove('open');
    line.fade=setTimeout(()=>{
      if(current!==line) return;
      retire(line);
      bubble.hidden=true;
    },190);
  },delay);
}
function voiceEnded(line,silent=false){
  if(current!==line || line.spoken) return;
  line.spoken=true;
  line.silent=silent;
  releaseVoice(line);
  finishIfReady(line);
}
function reveal(line){
  if(current!==line) return;
  const glyph=textBox.children[line.index++];
  if(glyph){
    glyph.classList.add('lit');
    if(glyph.offsetTop+glyph.offsetHeight>textBox.offsetTop+textBox.clientHeight+textBox.scrollTop)
      textBox.scrollTop=glyph.offsetTop+glyph.offsetHeight-textBox.offsetTop-textBox.clientHeight;
  }
  if(line.index>=line.chars.length){
    line.typed=true;
    finishIfReady(line);
    return;
  }
  const pause=/[。！？…，、～\n]/.test(glyph.textContent)?105:0;
  line.type=setTimeout(()=>reveal(line),(line.english?28:64)+pause);
}
function updateSpeechVolume(){
  const v=Math.max(0,Math.min(1,(options.volume??60)/100));
  if(current?.gain) current.gain.gain.value=v;
  if(current?.audio) current.audio.volume=v;
}
async function resumeVoice(ctx){
  // WebKit may leave resume() pending after an interruption. Give the
  // same line a chance to use the media element before the load timeout.
  let timer;
  try {
    await Promise.race([
      ctx.resume(),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('audio resume timeout')),1500)})
    ]);
    if(ctx.state!=='running') throw Error('audio unavailable');
  } finally { clearTimeout(timer); }
}
async function speak(line,url,clip){
  // Guard only the wait for playback. Once started, even a very long clip
  // must finish naturally before the dialogue can disappear.
  line.loading=setTimeout(()=>voiceEnded(line,true),line.turn?6500:15000);
  const local=clip && clip.async('uint8array').then(bytes=>{
    if(current!==line || line.spoken) return null;
    const ext=clip.name.split('.').pop().toLowerCase();
    const type={mp3:'audio/mpeg',m4a:'audio/mp4',wav:'audio/wav'}[ext];
    return line.localURL=URL.createObjectURL(new Blob([bytes],{type}));
  }).catch(()=>null);
  try {
    if(!window.petCtx || window.petCtx.state==='closed')
      window.petCtx=new (window.AudioContext||window.webkitAudioContext)();
    const ctx=window.petCtx;
    if(ctx.state!=='running') await resumeVoice(ctx);
    if(local) url=await local;
    if(current!==line || line.spoken) return;
    if(!url) return voiceEnded(line,true);
    const response=await fetch(url,{signal:line.abort.signal});
    if(!response.ok) throw Error('voice unavailable');
    const decoded=await ctx.decodeAudioData(await response.arrayBuffer());
    if(current!==line || line.spoken) return;
    if(ctx.state!=='running') throw Error('audio interrupted');
    const gain=line.gain=ctx.createGain();
    const src=line.source=ctx.createBufferSource();
    src.buffer=decoded;
    updateSpeechVolume();
    src.connect(gain);
    gain.connect(ctx.destination);
    src.onended=()=>voiceEnded(line);
    src.start();
    clearTimeout(line.loading);
  } catch(_) {
    if(local) url=await local;
    if(current!==line || line.spoken) return;
    if(!url) return voiceEnded(line,true);
    // Some servers permit an audio element but do not grant fetch access.
    try {
      const audio=line.audio=new Audio(url);
      audio.onplaying=()=>clearTimeout(line.loading);
      audio.onended=()=>voiceEnded(line);
      audio.onerror=()=>voiceEnded(line,true);
      updateSpeechVolume();
      await audio.play();
      clearTimeout(line.loading);
    } catch(_) { voiceEnded(line,true); }
  }
}
window.petTap=function(){
  if(!avatar || scene) return;
  retire(current);
  if(tryScene()) return;
  showLine(nextLine(),avatar,null);
};
function showLine([text,url,mood],actor,turn){
  const soyo=turn?turn.soyo:petLines===soyoLines;
  layer.classList.toggle('soyo',soyo);
  text=caption(text,url);
  speaker.textContent=soyo?tr('長崎爽世','Soyo Nagasaki','長崎そよ'):tr('千早愛音','Anon Chihaya','千早愛音');
  layer.classList.toggle('en',options.language==='en');
  const groups=turn?[turn.motion]:tapMotions.filter(k=>k.startsWith(mood||'smile'));
  if(groups.length){
    const group=groups[Math.floor(Math.random()*groups.length)];
    try { actor.motion(group,0,3); } catch(_) {}
    try { actor.expression(group); } catch(_) {}
  }
  const chars=segmenter?Array.from(segmenter.segment(text),x=>x.segment):Array.from(text);
  const line=current={chars,index:0,turn,actor,english:options.language==='en',abort:new AbortController()};
  // Lay out the complete sentence once so line breaks stay fixed while typing.
  textBox.replaceChildren(...chars.map(ch=>{
    const span=document.createElement('span');
    span.textContent=ch;
    return span;
  }));
  textBox.scrollTop=0;
  bubble.hidden=false;
  bubble.classList.remove('done');
  fitDialogue();
  bubble.classList.add('open');
  reveal(line);
  const clip=turn ? !turn.clip && turn.soyo && soyoClips.get(turn.index) :
    petLines===soyoLines && soyoClips.get(lastLine);
  if(clip) speak(line,null,clip);
  else if(url && url.startsWith('http')) speak(line,url);
  else voiceEnded(line,true);
};
// Touch and pen grant user activation on release. A cancelled touch
// must not consume a line, and a tap must not also fire via click.
document.addEventListener('pointerup',e=>{
  if(e.isPrimary && e.pointerType!=='mouse' && e.button===0) window.petTap();
});
document.addEventListener('pointerdown',e=>{
  if(e.isPrimary && e.pointerType==='mouse' && e.button===0) window.petTap();
});
window.addEventListener('pagehide',()=>scene?closeScene():retire(current));
