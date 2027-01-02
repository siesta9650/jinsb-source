// Simulate the full-screen transparent PullOver window, a floating HUD and
// a compact floating button. A visible overlay contaminates the source rows
// at the same screen position on each page, before alignment or encoding.
const assert=require('node:assert/strict');
const {start}=require('./scroll-host.test.cjs');
const direct={captureMode:'長截圖 / Scroll'};
const pref=require('./build.cjs')().prefs.find(p=>p.key==='scrollOverlays');
assert.equal(pref.kind,'choice');
assert.deepEqual(pref.options,['不隱藏 / Always show','不隱藏第一張 / Show on first only','全部隱藏 / Always hide']);
const [show,firstOnly,hide]=pref.options;
assert.equal(pref.default,firstOnly);
function overlays(s,classes,objc){
  const screen=classes.UIScreen.mainScreen(),spring=classes.UIApplication.sharedApplication();
  const scene=spring.connectedScenes().allObjects()[0],system={},pass=classes.SBFTouchPassThroughWindow={};
  const clear=objc({isEqual_:color=>color===clear});
  classes.UIColor.clearColor=()=>clear;
  const button=objc({accessibilityLabel:()=> 'PullOver'});
  const slider=objc({subviews:()=>[button]});
  const root=objc({isMemberOfClass_:t=>t===classes.UIViewController,presentedViewController:()=>null});
  function window(opts={}){
    const w=objc({type:classes.UIWindow,opacity:.85,hidden:false,level:2001,taps:true,children:[],changes:[],
      isMemberOfClass_:t=>t===w.type,isKindOfClass_:t=>w.type===t||t===classes.UIWindow,
      isEqual_:o=>o===w,screen:()=>w.display||screen,isKeyWindow:()=>!!w.key,isHidden:()=>w.hidden,
      windowLevel:()=>w.level,debugName:()=>w.name,subviews:()=>w.children,
      frame:()=>w.rect||[330,222,72,34],backgroundColor:()=>clear,
      rootViewController:()=>w.root,isUserInteractionEnabled:()=>w.taps,
      alpha:()=>w.opacity,setAlpha_:v=>{w.changes.push(v);w.opacity=v},
      root,...opts});
    return w;
  }
  const full=[0,0,393,852];
  s.pull=window({type:pass,name:'PullOver',level:1999,rect:full,root:null});
  s.hud=window({taps:false,level:1e8,rect:full,opacity:.61});
  s.float=window({opacity:1});
  s.skip=[window({type:system}),window({hidden:true}),window({opacity:0}),window({key:true}),
    window({level:0}),window({display:objc({isEqual_:()=>false})}),window({type:pass,level:1999,name:'System'}),
    window({rect:full}),window({root:objc({isMemberOfClass_:()=>false})}),
    window({root:objc({isMemberOfClass_:()=>true,presentedViewController:()=>({})})})];
  s.pluginWindows=[s.pull,s.hud,s.float];
  s.recreate=()=>s.pluginWindows[0]=s.pull=window({type:pass,level:1999,rect:full,root:null,children:[slider]});
  s.scans=0;
  scene.windows=()=>s.useScene?s.pluginWindows:[];
  spring.windowSceneManager=()=>objc({embeddedDisplayWindowScene:()=>scene});
  const list=classes.UIWindow.allWindowsIncludingInternalWindows_onlyVisibleWindows_;
  classes.UIWindow.allWindowsIncludingInternalWindows_onlyVisibleWindows_=(all,visible)=>{
    if(!visible)return list(all,visible);
    s.scans++;
    if(s.useScene)throw Error('no global list');
    return [...s.skip,...s.pluginWindows,s.pull];
  };
  const factory=classes.SSScreenSnapshotter,make=factory.snapshotterForScreen_;
  s.shots=[];
  const ui=classes.UIImage,makeImage=ui.imageWithCIImage_;
  ui.imageWithCIImage_=src=>{
    if(src.rows||!s.shots.at(-1))return makeImage(src);
    const rows=Array.from({length:2556},(_,i)=>i>=755&&i<857?'floating button':
      i<172?'header':i>=2556-150?'footer':s.offset+i);
    return {drawInRect_:rect=>s.input.drawInRect_(rect,{rows})};
  };
  factory.snapshotterForScreen_=display=>objc({takeScreenshot(){
    if(s.failShot)throw Error('snapshot failed');
    const visible=s.pluginWindows.filter(w=>!w.hidden&&w.opacity!==0);
    s.shots.push(visible.length);
    return make(display).takeScreenshot();
  }});
}
function restored(s){
  assert.equal(s.pull.opacity,.85);assert.equal(s.hud.opacity,.61);assert.equal(s.float.opacity,1);
  assert(s.skip.every(w=>w.changes.length===0),'a system, key, hidden or unrelated window changed');
}
for(const initial of [true,false])for(const scrollOverlays of [undefined,'unknown',show,firstOnly,hide]){
  const s=start({...(initial?direct:{}),scrollOverlays},overlays);
  const keepFirst=scrollOverlays!==hide,keepRest=scrollOverlays===show;
  s.tick(1200);assert.equal(s.scans,0);
  s.first();restored(s);assert.equal(s.shots.at(-1),keepFirst?3:0);
  assert.deepEqual(s.pull.changes,keepFirst?[]:[0,.85]);assert.deepEqual(s.hud.changes,keepFirst?[]:[0,.61]);
  s.useScene=true;s.recreate();s.add(815);restored(s);
  s.useScene=false;s.add(720);restored(s);
  assert.deepEqual(s.shots,[...(initial?[]:[3]),keepFirst?3:0,keepRest?3:0,keepRest?3:0]);
  assert(s.triggerStates.every(v=>!v));
  assert.equal(s.scans,Number(!keepFirst)+2*Number(!keepRest));
  assert.deepEqual(s.pull.changes,keepRest?[]:[0,.85,0,.85]);
  s.command('done',350);
  const h=2556+815+720;
  s.action('both:0,0,1179,'+h);
  for(const result of [s.photos[0],s.writes[0]]){
    assert.equal(result.data.height,h);
    const offsets=[...(keepFirst?[0]:[]),...(keepRest?[815,1535]:[])];
    assert(result.data.rows.every((v,i)=>{
      if(offsets.some(d=>i>=d+755&&i<d+857))return v==='floating button';
      return v===(i<172?'header':i>=h-150?'footer':i);
    }));
  }
  restored(s);
}
{
  // A failed first capture does not consume the first visible page.
  const s=start(direct,overlays);s.failShot=true;s.command('add',260);
  assert.match(s.returns.at(-1),/0,0,"retry"/);
  s.failShot=false;s.first();s.add(815);s.command('undo');s.offset=0;s.add(720);
  assert.deepEqual(s.shots,[3,0,0]);restored(s);
}
for(const command of ['full','region']){
  const s=start({...direct,scrollOverlays:hide},overlays);s.command(command,300);
  assert.deepEqual(s.shots,[3]);assert.equal(s.scans,0);restored(s);
  assert.equal(s.displayed.data.rows[800],'floating button');
}
for(const event of ['cancel','lock','switch','turn','disable','denied','lost','failure']){
  const s=start(direct,overlays);s.first();s.command('add',60);
  assert(s.pluginWindows.every(w=>w.opacity===0));
  const pending=s.timers.find(it=>it.at>s.t&&it.at<s.t+150&&!it.repeat);
  if(event==='cancel')s.command('cancel',60);
  if(event==='lock')s.lockComplete();
  if(event==='switch')s.app='different';
  if(event==='turn')s.screen=[0,0,852,393];
  if(event==='disable')s.enable(false);
  if(event==='denied')s.permitted=false;
  if(event==='lost')pending.at=Infinity;
  if(event==='failure')s.failShot=true;
  s.tick(1100);restored(s);assert.deepEqual(s.shots,[3]);
  if(event==='lost'){
    s.command('add',60);pending.cb();assert.equal(s.pull.opacity,0);
    s.command('cancel',60);restored(s);
  }
}
{
  const s=start({...direct,scrollOverlays:hide},overlays);s.command('add',60);
  s.pull.opacity=.48;s.float.hidden=true;s.command('cancel',60);
  assert.equal(s.pull.opacity,.48);assert(s.float.hidden);assert.equal(s.hud.opacity,.61);
}
{
  const s=start(direct,overlays);s.first();
  s.command('add',60);s.pull.opacity=.57;s.tick(200);
  assert.deepEqual(s.shots,[3]);assert.equal(s.pull.opacity,.57);
  assert.equal(s.hud.opacity,.61);assert.equal(s.float.opacity,1);
  assert.match(s.returns.at(-1),/1,2556,"retry"/);
  s.command('done',350);assert.equal(s.displayed.data.height,2556);
}
{
  const s=start({...direct,scrollOverlays:hide},overlays);
  const set=s.float.setAlpha_;
  s.float.setAlpha_=v=>{set(v);if(!v)throw Error('partial suppression')};
  s.command('add',260);restored(s);
  assert(s.visible);assert.equal(s.shots.length,0);
  assert.match(s.returns.at(-1),/0,0,"retry"/);
  s.float.setAlpha_=set;s.first();restored(s);
}
console.log('PASS all three scroll overlay preferences, first-page default, retry, undo, single shots, cleanup on cancellation, lock, error and timeout');
