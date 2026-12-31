// Inlined into view.html. Only the current line may change the text or audio.
const bubble=document.getElementById('bubble');
const textBox=document.getElementById('bubbleText');
const segmenter=typeof Intl.Segmenter==='function'
  ? new Intl.Segmenter('zh-Hant',{granularity:'grapheme'}) : null;
let current=null, stageRect=null, lastLine=-1;

function nextLine(){
  if(!window.petBag){
    try { window.petBag=JSON.parse(localStorage.getItem('petBag')||'null'); } catch(_) {}
  }
  const bag=window.petBag;
  if(!Array.isArray(bag) || !bag.length || !bag.every(i=>Number.isInteger(i) && petLines[i])){
    const order=petLines.map((_,i)=>i);
    for(let i=order.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [order[i],order[j]]=[order[j],order[i]];
    }
    const end=order.length-1;
    if(end>0 && order[end]===lastLine) [order[0],order[end]]=[order[end],order[0]];
    window.petBag=order;
  }
  lastLine=window.petBag.pop();
  try { localStorage.setItem('petBag',JSON.stringify(window.petBag)); } catch(_) {}
  return petLines[lastLine];
}

function dialogueStage(){
  if(!current && !stageRect) return [0,innerWidth,innerHeight];
  if(stageRect && innerHeight-stageRect[2]>=48 && innerWidth>=stageRect[0]+stageRect[1]-1)
    return stageRect;
  // Small viewport fallback while waiting for the host to resize the view.
  return [0,innerWidth,Math.max(1,innerHeight-Math.min(104,Math.floor(innerHeight*.48)))];
}
function fitDialogue(){
  const [left,w,h]=dialogueStage();
  bubble.style.top=(h+7)+'px';
  bubble.style.setProperty('--anchor',Math.max(12,Math.min(innerWidth-20,left+w/2-4))+'px');
  textBox.style.maxHeight=Math.max(14,innerHeight-h-35)+'px';
  for(const size of [14,13,12]){
    textBox.style.fontSize=size+'px';
    if(textBox.scrollHeight<=textBox.clientHeight) break;
  }
}
window.petLayout=function(rect){
  stageRect=rect;
  if(resizeModel) resizeModel();
  if(current){
    if(rect) current.show();
    fitDialogue();
  }
};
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
}
function retire(line){
  if(!line || current!==line) return;
  current=null;
  for(const timer of [line.layout,line.type,line.hold,line.fade]) clearTimeout(timer);
  releaseVoice(line);
  line.resolve();
}
function finishIfReady(line){
  if(current!==line || !line.spoken || !line.typed || line.hold) return;
  bubble.classList.add('done');
  const delay=line.silent ? Math.max(2400,line.chars.length*105) : 1400;
  line.hold=setTimeout(()=>{
    if(current!==line) return;
    bubble.classList.remove('open');
    line.fade=setTimeout(()=>{
      if(current!==line) return;
      retire(line);
      bubble.hidden=true;
      document.title='Pet:'+status;
      if(resizeModel) resizeModel();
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
  line.type=setTimeout(()=>reveal(line),64+pause);
}
function updateSpeechVolume(){
  const v=Math.max(0,Math.min(1,(options.volume??60)/100));
  if(current?.gain) current.gain.gain.value=v;
  if(current?.audio) current.audio.volume=v;
}
async function speak(line,url){
  // Guard only the wait for playback. Once started, even a very long clip
  // must finish naturally before the dialogue can disappear.
  line.loading=setTimeout(()=>voiceEnded(line,true),15000);
  try {
    const ctx=window.petCtx ||= new (window.AudioContext||window.webkitAudioContext)();
    if(ctx.state==='suspended') await ctx.resume();
    if(current!==line || line.spoken) return;
    const response=await fetch(url,{signal:line.abort.signal});
    if(!response.ok) throw Error('voice unavailable');
    const decoded=await ctx.decodeAudioData(await response.arrayBuffer());
    await line.ready;
    if(current!==line || line.spoken) return;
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
    await line.ready;
    if(current!==line || line.spoken) return;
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
  if(!avatar) return;
  retire(current);
  const [text,url,mood]=nextLine();
  const groups=tapMotions.filter(k=>k.startsWith(mood||'smile'));
  if(groups.length){
    const group=groups[Math.floor(Math.random()*groups.length)];
    try { avatar.motion(group,0,3); } catch(_) {}
    try { avatar.expression(group); } catch(_) {}
  }
  const chars=segmenter?Array.from(segmenter.segment(text),x=>x.segment):Array.from(text);
  const line=current={chars,index:0,abort:new AbortController()};
  line.ready=new Promise(resolve=>{line.resolve=resolve});
  document.title='Pet:dialogue';
  line.show=()=>{
    if(current!==line || line.shown) return;
    line.shown=true;
    clearTimeout(line.layout);
    // Lay out the complete sentence once so line breaks stay fixed while typing.
    textBox.replaceChildren(...chars.map(ch=>{
      const span=document.createElement('span');
      span.textContent=ch;
      return span;
    }));
    textBox.scrollTop=0;
    bubble.hidden=false;
    bubble.classList.remove('done');
    if(resizeModel) resizeModel();
    fitDialogue();
    bubble.classList.add('open');
    reveal(line);
    line.resolve();
  };
  if(stageRect) line.show();
  else line.layout=setTimeout(line.show,900);
  speak(line,url);
};
document.addEventListener('pointerdown',()=>window.petTap());
window.addEventListener('pagehide',()=>retire(current));
