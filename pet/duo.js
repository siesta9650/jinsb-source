// Guest and resident share one renderer. A guest is eligible only after
// the model, textures and first offscreen frame are ready.
const scenes=__SCENES__;
const customScenes=__CUSTOM_SCENES__;
const voiceRoot='https://raw.githubusercontent.com/siesta9650/jinsb-source/main/pet/voices/v040/';
let remaining=[];
let homeActor=null, visitor=null, scene=null, previousScene=-1;
let pendingArchive=document.createElement('div'), guestBytes=0, receivedGuest=0;
let noticeTimer=null, guestState='waiting';
const speaker=document.getElementById('speaker');
function guestNote(text,ms=1200){
  const note=document.getElementById('guestNote');
  note.textContent=text;
  note.hidden=false;
  clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>{note.hidden=true},ms);
}
window.petGuestFailed=function(){
  if(visitor || guestState==='failed') return;
  guestState='failed';
  pendingArchive=null;
  document.title='Pet:guest-error';
  guestNote('預載失敗 · 單人模式',2600);
};
window.petGuestChunk=function(chunk,n){
  if(!options.guest || guestState!=='waiting') return;
  if(!Number.isInteger(n) || n<1 || n>16777216 || (guestBytes && guestBytes!==n) ||
      receivedGuest+chunk.length>4*Math.ceil(n/3)) return window.petGuestFailed();
  guestBytes=n;
  receivedGuest+=chunk.length;
  pendingArchive.appendChild(document.createTextNode(chunk));
  guestNote('預載'+(options.soyo?'愛音':'爽世')+' '+Math.floor(receivedGuest*100/(4*Math.ceil(n/3)))+'%',30000);
};
window.petGuestDone=async function(file){
  if(!options.guest || !avatar || guestState!=='waiting') return;
  guestState='loading';
  const timeout=setTimeout(window.petGuestFailed,30000);
  let model;
  try {
    const bytes=file?new Uint8Array(await file.arrayBuffer()):decodeZip(guestBytes,pendingArchive);
    pendingArchive=null;
    const bundle=await openZip(bytes,options.guest.slot);
    const files=bundle.spec.FileReferences || bundle.spec;
    const motions=files.Motions || files.motions || {};
    const idle=Object.keys(motions).find(k=>/^idle(\d+)?$/i.test(k));
    if(guestState!=='loading') return;
    const source=await zipSettings(bundle,true);
    if(guestState!=='loading') return;
    model=await PIXI.live2d.Live2DModel.from(source,{
      autoInteract:false,autoUpdate:false,idleMotionGroup:idle,motionPreload:'IDLE'
    });
    if(guestState!=='loading' || !(model.width>0 && model.height>0)) throw Error('guest');
    if(!options.soyo) indexSoyoVoices(bundle.map);
    // Cubism draws directly through WebGL and ignores Sprite.alpha. Fade
    // the composited guest so its overlapping parts remain opaque together.
    const fade=new PIXI.filters.AlphaFilter(0);
    fade.resolution=app.renderer.resolution;
    model.filters=[fade];
    model.filterArea=app.screen;
    const guest={model,w:model.width,h:model.height,fade};
    app.stage.addChildAt(model,0);
    place(guest,0,options.space.width,innerHeight);
    model.update(16);
    app.render();
    model.visible=false;
    visitor=guest;
    guestState='ready';
    document.title='Pet:duo-ready';
    guestNote((options.soyo?'愛音':'爽世')+'已就緒');
  } catch(e){
    if(model){ app.stage.removeChild(model);model.destroy(); }
    window.petGuestFailed();
  } finally {clearTimeout(timeout)}
};
function place(actor,x,w,h){
  const scale=Math.min(w/actor.w,h/actor.h)*options.zoom/100;
  actor.model.scale.set(scale);
  actor.model.x=x+(w-actor.w*scale)/2;
  const free=h-actor.h*scale;
  actor.model.y=innerHeight-h+(free<0?free*options.focus/100:free);
}
function layoutActors(){
  if(!homeActor) return;
  const r=options.space;
  if(!r || !scene){
    place(homeActor,r?.home??0,r?.width??innerWidth,innerHeight);
    if(visitor){
      visitor.model.visible=false;
      visitor.fade.alpha=0;
    }
    return;
  }
  const p=scene.progress;
  const w=Math.min(r.width,innerWidth/2);
  const h=innerHeight*w/r.width;
  const left=Math.max(0,Math.min(innerWidth-2*w,r.home-(r.fromLeft?w:0)));
  // Both archives include transparent side margins. Bring the two slots
  // inward symmetrically, without resizing the models or the WebGL stage.
  const inset=w*.19;
  const target=left+(r.fromLeft?w-inset:inset);
  const end=left+(r.fromLeft?inset:w-inset);
  const travel=Math.min(28,w*.16)*(r.fromLeft?-1:1);
  const mainW=r.width+(w-r.width)*p;
  place(homeActor,r.home+(target-r.home)*p,mainW,innerHeight*mainW/r.width);
  place(visitor,end+travel*(1-p),w,h);
  visitor.fade.alpha=p;
  visitor.model.visible=p>0;
  scene.box={left,w,h};
}
function tryScene(){
  if(!visitor || !running || document.hidden || !options.space ||
      Math.abs(innerWidth-options.space.span)>2 || !(Math.random()*100<options.chance)) return false;
  let story;
  if(options.custom){
    if(!remaining.length) remaining=customScenes.slice();
    const choices=remaining.filter(s=>s.id!==previousScene);
    story=choices[Math.floor(Math.random()*choices.length)] || remaining[0];
    remaining.splice(remaining.indexOf(story),1);
  } else {
    const choices=scenes.filter(s=>s.id!==previousScene);
    story=choices[Math.floor(Math.random()*choices.length)] || scenes[0];
  }
  bubble.hidden=true;
  bubble.classList.remove('open','done');
  bubble.removeAttribute('style');
  textBox.removeAttribute('style');
  document.getElementById('guestNote').hidden=true;
  scene={story,phase:'enter',progress:0,elapsed:0};
  // Begin Web Audio within the touch gesture, before the slide animation.
  try{
    if(!window.petCtx || window.petCtx.state==='closed')
      window.petCtx=new (window.AudioContext||window.webkitAudioContext)();
    if(window.petCtx.state!=='running') window.petCtx.resume().catch(()=>{});
  } catch(_){}
  document.title='Pet:duo';
  return true;
}
function updateScene(dt){
  const s=scene;
  visitor.model.update(dt);
  if(s.phase==='talk') return;
  const enter=s.phase==='enter';
  const t=Math.min(1,(s.elapsed+=dt)/(enter?440:360));
  const eased=t*t*(3-2*t);
  s.progress=enter?eased:1-eased;
  layoutActors();
  if(t===1){
    if(enter){
      previousScene=s.story.id;
      s.phase='talk';
      sayTurn(0);
    } else closeScene();
  }
}
function fitSceneBubble(){
  const box=scene.box;
  if(!box) return;
  const scale=Math.min(box.w/140,box.h/187);
  layer.style.transform='translate('+(box.left+box.w-140*scale)+'px,'+
    (innerHeight-187*scale)+'px) scale('+scale+')';
}
function sayTurn(index){
  const turn=scene.story.turns[index],isGuest=turn.soyo!==options.soyo;
  scene.index=index;
  layer.classList.add('duo');
  layer.classList.toggle('right',isGuest!==options.space.fromLeft);
  const data=turn.clip?[turn.text,voiceRoot+turn.clip,turn.motion]:(turn.soyo?soyoLines:anonLines)[turn.index];
  showLine(data,isGuest?visitor.model:avatar,turn);
}
function advanceScene(line){
  if(!scene || current!==line) return;
  retire(line);
  if(scene.index+1<scene.story.turns.length) return sayTurn(scene.index+1);
  bubble.classList.remove('open');
  scene.phase='exit';
  scene.elapsed=0;
}
function closeScene(){
  if(!scene) return;
  retire(current);
  scene=null;
  bubble.hidden=true;
  bubble.classList.remove('open','done');
  layer.classList.remove('duo','soyo','right');
  layer.style.transform='';
  speaker.textContent='';
  // A hidden guest stops ticking, so don't freeze halfway through a fade.
  restActor(visitor.model,true);
  visitor.model.visible=false;
  layoutActors();
  document.title='Pet:duo-ready';
}
