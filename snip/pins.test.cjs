const assert=require('node:assert/strict');
const simulate=require('./test.cjs'),{start}=require('./scroll-host.test.cjs');
const installNetwork=require('./deepl.test.cjs');
const noop=()=>{};
const packet='iVBORw0KGgoA'+'a'.repeat(120);
function install(s,c,objc){
  installNetwork(s,c,objc);
  s.pinWindows=[];
  const ci=c.CIImage.imageWithCGImage_;
  c.CIImage.imageWithCGImage_=img=>img?.width&&!img.ink?
    {...ci(img),extent:()=>[0,0,img.width,img.height]}:ci(img);
  const native=c.UIWindow.alloc().initWithWindowScene_;
  c.UIWindow.alloc().initWithWindowScene_=scene=>{
    const original=native(scene);
    let pin=false;
    const w=objc({hidden:true,opacity:1,gestures:{},alpha:()=>w.opacity,setAlpha_:n=>w.opacity=n,
      isHidden:()=>w.hidden,isKeyWindow:()=>false,setBackgroundColor_:noop,setOpaque_:noop,
      setWindowLevel_:n=>{if(n===1998){pin=true;s.pinWindows.push(w)}else original.setWindowLevel_(n)},
      setHidden_:v=>{w.hidden=v;if(!pin)original.setHidden_(v)},
      setRootViewController_:vc=>w.root=vc,
      setFrame_:v=>{w.frame=Array.from(v);if(!pin)original.setFrame_(v)},
      makeKeyWindow:noop,setUserInteractionEnabled_:noop});
    s.latestWindow=w;return w;
  };
  function view(){
    const layer=objc({setCornerRadius_:n=>v.radius=n,addAnimation_forKey_:noop});
    const v=objc({children:[],setFrame_:f=>v.frame=Array.from(f),bounds:()=>[0,0,...v.frame.slice(2)],
      setUserInteractionEnabled_:noop,setBackgroundColor_:noop,setClipsToBounds_:noop,
      addSubview_:child=>v.children.push(child),insertSubview_belowSubview_:(child,sibling)=>{
        assert(v.children.includes(sibling));v.children.unshift(child);
      },layer:()=>layer,removeFromSuperview:noop,addGestureRecognizer_:g=>s.latestWindow.gestures[g.name]=g});
    return v;
  }
  const vc=c.UIViewController;
  c.UIViewController={alloc:()=>({init:()=>{
    if(!s.pinWindows.includes(s.latestWindow))return vc.alloc().init();
    const v=view();return {view:()=>v}}})};
  c.UIView={alloc:()=>({initWithFrame_:()=>view()})};
  const init=c.UIImageView.alloc().initWithImage_;
  c.UIImageView.alloc().initWithImage_=image=>{
    if(!s.pinWindows.includes(s.latestWindow))return init(image);
    const photo=s.latestWindow.photo=view();photo.image=image;photo.setImage_=i=>photo.image=i;return photo;
  };
  for(const name of ['Pan','Pinch','Tap','LongPress'])c['UI'+name+'GestureRecognizer']={alloc:()=>({
    initWithTarget_action_:(owner,sel)=>{
      const g=objc({name,enabled:true,setEnabled_:v=>g.enabled=v,isEqual_:o=>o===g,
        setMaximumNumberOfTouches_:noop,setNumberOfTapsRequired_:n=>assert.equal(n,2),
        setMinimumPressDuration_:noop,state:()=>g.status,translationInView_:()=>g.value,setTranslation_inView_:noop,
        scale:()=>g.value,setScale_:noop,fire(status,value){g.status=status;g.value=value;s.methods[sel][1](owner,noop,g)}});
      return g;
    }
  })};
}
const run=(opts={})=>simulate({renderer:'ok',setup:install,decodeInk:()=>({width:318,height:133,ink:'flattened'}),...opts});
function pin(s,rect='31,75,318,133'){
  const before=s.photos.length+s.writes.length+s.shares.length+s.strings.length;
  s.action('pin:'+rect);
  assert.equal(s.photos.length+s.writes.length+s.shares.length+s.strings.length,before);
  const p=s.pinWindows.at(-1);assert(p&&!p.hidden,s.log.join(' / '));return p;
}
function open(s,p,tap=false){
  if(tap)p.gestures.Tap.fire(3);else p.gestures.LongPress.fire(1);
  s.tick(200);assert.match(s.html,/data-pinned="yes"/);assert.match(s.html,/data-tools="(web|native)"/);
}
if(require.main!==module){module.exports={run,open,pin,install};return}
{
  const s=run();s.begin();
  s.post('1:pin:31,75,318,133:'+packet);s.tick(500);
  const p=s.pinWindows[0];assert(p&&!p.hidden,s.log.join(','));
  assert.equal(p.photo.image.data.ink,'flattened');
  assert.equal(s.photos.length+s.writes.length,0);
  assert(!p.gestures.Tap.enabled&&p.gestures.LongPress.enabled);
  const [x,y,w]=p.frame;p.gestures.Pan.fire(2,[18,25]);
  assert(Math.abs(p.frame[0]-x-18)<.001);
  assert(Math.abs(p.frame[1]-y-25)<.001);
  p.gestures.Pinch.fire(2,1.8);assert(p.frame[2]>w);
  s.pinStyle='彩虹 / Rainbow';s.pinGesture='雙擊 / Double tap';s.change();
  assert(p.gestures.Tap.enabled&&!p.gestures.LongPress.enabled);
  p.gestures.LongPress.fire(1);assert(!s.visible);
  open(s,p,true);s.action('copy:0,0,318,133');assert.equal(s.writes[0],p.photo.image);
  assert.equal(s.captures,1);assert.equal(s.photos.length,0);
  s.locked=true;s.lockComplete();assert(p.hidden);s.locked=false;s.tick(500);assert(!p.hidden);
  open(s,p,true);s.action('removePin');assert(p.hidden&&!p.photo.image&&!p.root);
}
for (const [screen,rect] of [[[393,852],[0,0,90,72]],[[393,852],[1080,2502,99,54]],
  [[393,852],[50,100,1000,2250]],[[852,393],[39,131,615,510]],[[393,852],[150,630,840,570]]]) {
  const s=run();s.screen=[0,0,...screen];s.begin();
  const p=pin(s,rect.join(','));
  const card=p.root.view().children[0],clip=card.children[0];
  const scale=Math.min(screen[0]/1179,screen[1]/2556);
  for(let i=0;i<2;i++){
    const pos=p.frame[i]+card.frame[i]+clip.frame[i]+p.photo.frame[i];
    assert(Math.abs(pos-((screen[i]-[1179,2556][i]*scale)/2+rect[i]*scale))<.001);
    assert(Math.abs(p.photo.frame[i+2]-rect[i+2]*scale)<.001);
  }
}
for(const action of ['ocr','share','save','both','cancel']){
  const s=run({captureMode:'全螢幕 / Full screen'});s.begin();
  const p=pin(s,'0,0,1179,2556');
  assert(p.frame[2]<240&&p.frame[3]<415);
  open(s,p);s.action(action==='cancel'?action:action+':0,0,1179,2556');
  assert.equal(s.captures,1);assert(!p.hidden);
  assert.equal(s.photos.length,Number(action==='save'||action==='both'));
  assert.equal(s.writes.length,Number(action==='both'));assert.equal(s.strings.length,Number(action==='ocr'));
  assert.equal(s.shares.length,Number(action==='share'));
  if(action==='ocr')assert.equal(s.ocr[0],p.photo.image.data);
  for(const image of [...s.photos,...s.writes,...s.shares])assert.equal(image,p.photo.image);
  s.enable(false);assert(p.hidden&&!p.root);
}
{
  const s=start({captureMode:'長截圖 / Scroll'},install);
  s.first();s.add(914);s.command('done',350);
  const p=pin(s,'0,0,1179,3470');
  assert(p.frame[3]<415);p.gestures.Pinch.fire(2,4);
  assert(p.frame[3]<852&&p.photo.frame[3]>852);
  open(s,p);s.action('copy:0,0,1179,3470');assert.equal(s.writes[0].data.height,3470);
}
{
  const s=run({scrollOverlays:'全部隱藏 / Always hide'});
  s.begin();const a=pin(s);s.press();assert.equal(a.opacity,0);s.tick(500);assert.equal(a.opacity,1);
  const b=pin(s);open(s,a);s.action('removePin');assert(a.hidden&&!b.hidden);
  s.enable(false);assert(b.hidden);
}
{
  const s=run();s.begin();const p=pin(s);
  s.screen=[0,0,852,393];s.tick(400);
  p.gestures.Pan.fire(2,[900,900]);
  assert(p.frame[0]+p.frame[2]<=852&&p.frame[1]+p.frame[3]<=393);
  for(let i=0;i<3;i++){s.begin();pin(s)}
  s.begin();s.action('pin:0,0,1179,2556');
  assert.equal(s.pinWindows.length,4);assert.match(s.returns.at(-1),/請先刪除/);
  s.action('copy:0,0,1179,2556');assert.equal(s.writes.length,1);
  s.enable(false);assert(s.pinWindows.every(w=>w.hidden&&!w.root));
}
{
  const s=run({classesAvailable:false});s.begin();s.action('pin:10,20,601,307');
  assert.equal(s.pinWindows.length,0);assert.match(s.returns.at(-1),/Stay without jinsb/);
  assert(!s.photos.length&&!s.writes.length);s.action('copy:10,20,601,307');assert.equal(s.writes.length,1);
}
for(const material of ['glass','blur']){
  const s=run({material,locale:'zh-Hans-CN'});s.begin();
  assert.equal(s.buttons[6].label,'钉图');
  s.action('layout:0,0,393,852,75,60,243,54,12,358,350,64,1,1');
  const frames=s.buttons.slice(-7).map(b=>b.frame);
  const p=pin(s);open(s,p);assert.match(s.html,/data-tools="native"/);
  s.action('layout:0,0,393,852,0,0,0,0,12,358,350,64,1,1');
  const buttons=s.buttons.slice(-7);
  assert.equal(s.panels.at(-1).effect,material);assert(!s.panels.at(-1).hidden);
  assert.deepEqual(buttons.map(b=>b.label),['删除','分享','OCR 识别文字','翻译','复制','保存','保存并复制']);
  assert.deepEqual(buttons.map(b=>b.frame),frames);
  assert.equal(new Set(buttons.map(b=>b.frame[1])).size,1);
  for(const b of buttons)assert(b.frame[2]>=44&&b.frame[3]>=44);
  s.action('layout:0,0,320,568,0,0,0,0,1,252,318,64,1,1');
  assert(!buttons.some(b=>b.hidden));
  for(const b of buttons)assert(b.frame[2]>=44 && b.frame[1]===5 && b.frame[0]+b.frame[2]<=313);
  s.action('layout:0,0,393,852,0,0,0,0,12,358,350,64,1,1');
  assert(!buttons[0].hidden);
  buttons[4].tap();assert.equal(s.returns.at(-1),'window.tool("copy")');
  s.action('layout:0,0,393,852,0,0,0,0,12,358,350,64,1,0');
  const animations=s.animations.length;
  s.title='Snip:55:cancel';s.tick(55);
  assert(!s.visible&&!p.hidden);
  assert.equal(s.animations.length,animations);
  assert(!s.returns.at(-1).includes('dismissEditor'));
  s.tick(500);assert(!s.visible&&!p.hidden);
}
console.log('PASS multiple pins, drag, pinch, gesture settings, markup, original pixels, full/long sizing, menu exports, cleanup and overlay hiding');
