// Each pin owns a non-key window and a full-resolution, flattened UIImage.
// Nothing from the editor, its source screenshot or the Photos preview is retained.
const pins=new Set();
let pinTimer=null;
function activeScene() {
  const scenes=cls('UIApplication').sharedApplication().connectedScenes().allObjects()
    .filter(s=>s.respondsToSelector_('screen') && s.screen().isEqual_(screen) && Number(s.activationState())===0);
  const scene=scenes.find(s=>optional(optional(s,'keyWindow'),'isKeyWindow')) ||
    scenes.find(s=>optional(s,'keyWindow')) || scenes[0];
  if (!scene) throw Error('沒有可用的螢幕視窗');
  return scene;
}
function removePin(p) {
  pins.delete(p);
  optional(p.win,'setHidden:',true);
  optional(p.photo,'setImage:',null);
  optional(p.win,'setRootViewController:',null);
  p.image=null;
  if (!pins.size && pinTimer) { pinTimer();pinTimer=null; }
}
function hidePins() {
  for (const p of pins) {
    p.win.setHidden_(true);p.visible=false;
  }
}
function refreshPins(settings=false) {
  if (!pins.size) return;
  if (!enabled || locked()) { hidePins();return; }
  const bounds=screen.bounds().join();
  for (const p of pins) {
    if (settings) stylePin(p);
    if (bounds!==p.bounds) layoutPin(p);
    if (!p.visible && (!session || p.ready)) showPin(p);
  }
}
function showPin(p) {
  if (!pins.has(p)) return;
  p.ready=true;
  if (!enabled || locked()) return;
  p.win.setHidden_(false);
  p.visible=true;
  if (!p.anchored && !reducedMotion) animate(p.card,'transform.scale',.92,1,.18);
}
function stylePin(p) {
  const tap=pref('pinGesture')==='雙擊 / Double tap';
  p.tap.setEnabled_(tap);p.hold.setEnabled_(!tap);
  for (const band of p.bands) band.removeFromSuperview();
  p.bands=[];
  const palette={
    '呼吸 / Pulse':[[.14,.64,1]],
    '霓虹 / Neon':[[.03,.96,1],[1,.14,.78]],
    '彩虹 / Rainbow':[[1,.21,.35],[1,.74,.12],[.09,.9,.51],[.05,.6,1],[.69,.32,1]]
  }[pref('pinStyle')];
  if (!palette) return;
  // Animate border views only. Neither the image nor its hit area pulses.
  const cycle=palette.length===1?2.1:palette.length*1.05;
  for (let i=0;i<palette.length;i++) {
    const band=cls('UIView').alloc().initWithFrame_(p.card.bounds());
    band.setBackgroundColor_(cls('UIColor').colorWithRed_green_blue_alpha_(...palette[i],1));
    band.setUserInteractionEnabled_(false);
    p.card.insertSubview_belowSubview_(band,p.clip);
    p.bands.push(band);
    if (reducedMotion) break;
    const a=optional(cls('CAKeyframeAnimation'),'animationWithKeyPath:','opacity');
    if (!a) break;
    const n=Math.max(2,palette.length),values=Array.from({length:n+1},(_,k)=>Number(k%n===i));
    a.setValues_(values);a.setDuration_(cycle);a.setRepeatCount_(1e8);
    band.layer().addAnimation_forKey_(a,'snip.pin');
  }
}
const pinClamp=(v,min,max)=>Math.max(min,Math.min(max,v));
function layoutPin(p) {
  const bounds=screen.bounds(),[,,W,H]=bounds;
  if (!(W>0 && H>0)) return;
  p.bounds=bounds.join();
  const [iw,ih]=p.size;
  const fit=Math.min((W-20)/iw,(H-32)/ih);
  const min=Math.min(fit,p.initialZoom,96/Math.max(iw,ih));
  // Let long images grow to a readable width and pan through the clipped
  // photo. Never allocate a screen-sized hit shield or a 15000pt window.
  const readable=Math.min(1,2*W/iw,24*H/ih);
  p.zoom=pinClamp(p.zoom,min,Math.max(3*fit,readable));
  const w=iw*p.zoom,h=ih*p.zoom;
  const cw=Math.min(w+6,p.anchored?W:W-12),ch=Math.min(h+6,p.anchored?H:H-18);
  // Leave room for two fingers even when a long page looks like a strip.
  const ww=Math.max(68,cw),wh=Math.max(68,ch);
  // Keep the photo's center independent of the border and minimum touch
  // target. At the edges let the border extend inward instead of shifting pixels.
  const mx=Math.min(w/2,W-w/2),my=Math.min(h/2,H-h/2);
  p.x=pinClamp(p.x,mx,W-mx);
  p.y=pinClamp(p.y,my,H-my);
  const x=pinClamp(p.x-ww/2,0,W-ww),y=pinClamp(p.y-wh/2,0,H-wh);
  p.frame=[x,y,ww,wh];
  p.win.setFrame_(p.frame);
  const left=pinClamp(p.x-x-cw/2,0,ww-cw),top=pinClamp(p.y-y-ch/2,0,wh-ch);
  p.card.setFrame_([left,top,cw,ch]);
  for (const band of p.bands) band.setFrame_([0,0,cw,ch]);
  p.clip.setFrame_([3,3,cw-6,ch-6]);
  p.photo.setFrame_([p.x-x-left-3-w/2,p.y-y-top-3-h/2,w,h]);
  const radius=Math.min(15,cw/4,ch/4);
  p.card.layer().setCornerRadius_(radius);
  p.clip.layer().setCornerRadius_(Math.max(0,radius-3));
}
function pinFor(gesture) {
  if (!enabled || locked() || pendingShot || session?.web || session?.share || session?.roll) return;
  for (const p of pins) if (p.visible && p.gestures.some(g=>g===gesture || optional(g,'isEqual:',gesture))) return p;
}
function movePin(owner,orig,g) {
  const p=pinFor(g);
  if (!p || ![1,2,3].includes(Number(g.state()))) return;
  const [x,y]=g.translationInView_(null);
  g.setTranslation_inView_([0,0],null);
  if (!Number.isFinite(x+y)) return;
  p.x+=x;p.y+=y;layoutPin(p);
}
function scalePin(owner,orig,g) {
  const p=pinFor(g);
  if (!p || ![1,2,3].includes(Number(g.state()))) return;
  const factor=Number(g.scale());
  if (!(factor>0 && Number.isFinite(factor))) return;
  g.setScale_(1);
  p.zoom*=factor;layoutPin(p);
}
function menuPin(owner,orig,g) {
  const p=pinFor(g);
  if (!p || (session && (session.markup || session.handoff))) return;
  const tap=pref('pinGesture')==='雙擊 / Double tap';
  const expected=tap?p.tap:p.hold;
  if ((g!==expected && !optional(g,'isEqual:',expected)) || Number(g.state())!==(tap?3:1)) return;
  try { edit(p.image,p.isLong,true,p); } catch (_) { fail('無法開啟釘選選單'); }
}
function placePin(s,image,job) {
  if (s.pin) {
    if (!pins.has(s.pin) || !job.full) throw Error();
    s.pin.photo.setImage_(image);
    s.pin.image=image;
    return s.pin;
  }
  const size=job.rect.slice(2),pixels=size[0]*size[1];
  if (pins.size>=4 || [...pins].reduce((sum,p)=>sum+p.pixels,pixels)>24000000) throw Error('limit');
  if (!EditorController) throw Error();
  const [,,W,H]=screen.bounds(),[w,h]=size;
  const anchored=!job.full;
  const [sw,sh]=job.size;
  const zoom=anchored?Math.min(W/sw,H/sh):Math.min(1/Number(image.scale()),W*.58/w,H*.46/h);
  const x=anchored?(W-sw*zoom)/2+(job.rect[0]+w/2)*zoom:W/2+16*pins.size;
  const y=anchored?(H-sh*zoom)/2+(job.rect[1]+h/2)*zoom:H*.42+24*pins.size;
  const p={size,pixels,image,isLong:s.isLong,anchored,zoom,initialZoom:zoom,x,y,
    bands:[],gestures:[],ready:false,visible:false};
  try {
    p.win=cls('UIWindow').alloc().initWithWindowScene_(activeScene());
    p.win.setHidden_(true);p.win.setOpaque_(false);p.win.setBackgroundColor_(clear());
    p.win.setWindowLevel_(1998);
    whenGone(p.win,'setHidden:',1);
    p.root=cls('UIViewController').alloc().init();
    p.target=EditorController.alloc().init();
    p.win.setRootViewController_(p.root);
    const view=p.root.view();
    view.setBackgroundColor_(clear());
    p.card=cls('UIView').alloc().initWithFrame_([0,0,1,1]);
    p.card.setClipsToBounds_(true);p.card.setBackgroundColor_(cls('UIColor').whiteColor());
    p.clip=cls('UIView').alloc().initWithFrame_([0,0,1,1]);
    p.clip.setClipsToBounds_(true);
    p.photo=cls('UIImageView').alloc().initWithImage_(image);
    p.photo.setUserInteractionEnabled_(false);
    view.addSubview_(p.card);p.card.addSubview_(p.clip);p.clip.addSubview_(p.photo);
    function gesture(name,action) {
      const g=cls(name).alloc().initWithTarget_action_(p.target,action);
      view.addGestureRecognizer_(g);p.gestures.push(g);return g;
    }
    const pan=gesture('UIPanGestureRecognizer','snipMovePin:');
    pan.setMaximumNumberOfTouches_(1);
    gesture('UIPinchGestureRecognizer','snipScalePin:');
    p.tap=gesture('UITapGestureRecognizer','snipMenuPin:');
    p.tap.setNumberOfTapsRequired_(2);
    p.hold=gesture('UILongPressGestureRecognizer','snipMenuPin:');
    p.hold.setMinimumPressDuration_(.46);
    layoutPin(p);stylePin(p);
    pins.add(p);
    if (!pinTimer) pinTimer=every(.3,()=>refreshPins());
    return p;
  } catch (e) { removePin(p);throw e; }
}
