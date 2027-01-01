// Test the exact feed as an independent script, with mocked UIKit and timers.
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const assert = require('node:assert/strict');
const pkg = require('./build.cjs')();
const feed = JSON.parse(fs.readFileSync(path.join(__dirname,'../source.json'), 'utf8'));
assert.deepEqual(feed.packages.find(x=>x.id===pkg.id),pkg);
assert.equal(pkg.id, 'com.ting.live2dpet');
assert.equal(feed.description.split(pkg.name).length, 2);
assert.equal(new Set(feed.packages.map(x=>x.id)).size, feed.packages.length);
function simulate(opts={}) {
  const prefs=Object.fromEntries(pkg.prefs.map(p=>[p.key,p.default]));
  const state={prefs, time:0, attached:false, loads:[], activity:[], logs:[], locked:false, app:false,
    cover:false, screen:[0,0,390,844], missing:false, windowHidden:false, maxText:0};
  const wrap=func=>({respondsToSelector_:()=>true,call:func});
  const shared=func=>wrap(()=>wrap(func));
  const host=Object.assign(wrap(()=>[45,0,34,0]),{
    window:()=>({isHidden:()=>state.windowHidden,alpha:()=>1}),isHidden:()=>false,alpha:()=>1,
    bounds:()=>state.screen,addSubview_:v=>{assert.equal(v,touchView);state.attached=true}
  });
  const touchView={
    setFrame_:frame=>state.rect=Array.from(frame),setHidden_:v=>state.hidden=v,
    setBackgroundColor_(){},setClipsToBounds_:v=>state.clipped=v,
    addSubview_:v=>assert.equal(v,web),
    superview:()=>state.attached?host:null,removeFromSuperview:()=>state.attached=false
  };
  state.stageChanges=0;
  const web=Object.assign(wrap(()=>state.title||'Pet:guide'),{
    setFrame_(frame){state.stageChanges++;state.stage=Array.from(frame)},
    setOpaque_:v=>state.opaque=v,setUserInteractionEnabled_:v=>state.events=v,
    setUnderPageBackgroundColor_:v=>state.under=v,setBackgroundColor_:v=>state.bg=v,
    setAccessibilityElementsHidden_:v=>state.a11yHidden=v,
    scrollView:()=>({setBounces_(){},setScrollEnabled_(){},setBackgroundColor_(){}}),
    loadHTMLString_baseURL_(text,origin){state.origin=origin;state.maxText=Math.max(state.maxText,text.length);state.loads.push(text);},
    stopLoading(){},
    removeFromSuperview(){},
    evaluateJavaScript_completionHandler_:q=>state.activity.push(q)
  });
  const classes={
    SBLockScreenManager:shared(()=>state.locked), SBCoverSheetPresentationManager:shared(()=>state.cover),
    UIApplication:shared(()=>state.app?{}:null),UIColor:{clearColor:()=>0},
    WKWebViewConfiguration:{alloc:()=>({init:()=>({setWebsiteDataStore_(){}})})},
    NSURL:{URLWithString_:s=>s},
    UIView:{alloc:()=>({initWithFrame_:frame=>{touchView.setFrame_(frame);return touchView}})},
    WKWebView:opts.noWebkit?null:{alloc:()=>({initWithFrame_configuration_:frame=>{web.setFrame_(frame);return web}})}
  };
  vm.runInNewContext(pkg.script,{
    cls:k=>classes[k],views:()=>state.missing?[]:[host],log:m=>state.logs.push(m),pref:k=>prefs[k],
    whenGone:(obj,sel,val)=>{assert.equal(sel,'setHidden:');assert.equal(val,1)},
    onSwitch:fn=>state.toggle=fn,onPrefs:fn=>state.edit=fn,Date:{now:()=>state.time},
    every:(sec,fn)=>{
      assert(!state.tick);state.tick=()=>{state.time+=sec*1000; fn()};return ()=>{state.tick=null}
    }
  },{timeout:1000});
  state.apply=()=>{state.edit();state.tick();};
  return state;
}
function test(){
  assert(!pkg.prefs.some(p=>p.key==='rescan'));
  assert(!pkg.script.includes('__send') && !pkg.script.includes('type="file"'));
  const p=simulate();
  const config=s=>JSON.parse(s.loads.at(-1).match(/const options=(.*);/)[1]);
  assert.equal(config(p).file,'anon.zip');
  assert.equal(config(p).guest.file,'soyo.zip');
  assert.equal(config(p).language,'zh-Hant');
  assert.equal(p.origin,'https://ting-live2d.invalid/');
  assert(!pkg.script.includes('nonPersistentDataStore'));
  assert(p.attached&&!p.hidden&&p.events&&!p.opaque&&p.a11yHidden);
  assert.equal(p.bg,0);assert.equal(p.under,0);
  assert(!p.loads[0].includes('__LIBRARIES__'));
  const player=p.loads[0].match(/<script nonce="petview">([\s\S]*?)<\/script>/)[1];
  new vm.Script(player);
  // Verify both layers of JSON escaping after the host constructs the actual web page.
  const packed=JSON.parse(player.match(/, soyoLines=(\[.*\]);\nlet petLines/)[1]);
  assert.deepEqual(packed,require('./soyo.json'));
  assert(packed.some(([text])=>text.includes('\n')));
  const old=p.rect; p.prefs.x=0;p.prefs.y=0;p.apply();
  assert.notDeepEqual(p.rect,old);assert.equal(p.rect[0],0);assert.equal(p.rect[1],45);
  p.screen=[0,0,844,390]; p.prefs.size=80;p.prefs.y=100;p.apply();
  assert(p.rect[1]+p.rect[3]<=357);assert.equal(p.loads.length,1);
  for (const name of ['locked','cover','app','windowHidden']){
    p[name]=true;p.tick();assert(p.hidden&&p.activity.at(-1).endsWith('(false)'));
    p[name]=false;p.tick();assert(!p.hidden);
  }
  for(const [input,output] of [[35,35],[71,71],[100,100],[12,35],[120,100]]){
    p.prefs.duoSpacing=input;p.apply();
    assert(p.activity.findLast(q=>q.includes('petTune')).includes('"duoSpacing":'+output+','));
  }
  p.prefs.language='English';p.prefs.duoScript='自訂劇本 / Custom';p.apply();
  const tuning=p.activity.findLast(q=>q.includes('petTune'));
  assert(tuning.includes('"language":"en"')&&tuning.includes('"custom":true'));
  p.prefs.language='日本語';p.apply();
  assert(p.activity.findLast(q=>q.includes('petTune')).includes('"language":"ja"'));
  assert.equal(p.loads.length,1);
  p.prefs.sourceMode='長崎爽世 / Soyo';p.prefs.slot='造型 / Outfit 15';p.apply();
  assert.equal(config(p).file,'soyo.zip');assert.equal(config(p).slot,1);
  assert.equal(config(p).guest.file,'anon.zip');
  p.prefs.preloadAnon=false;p.apply();assert.equal(config(p).guest,null);
  p.prefs.sourceMode='千早愛音';p.prefs.slot='模型 5';p.apply();
  assert.equal(config(p).slot,5);
  const before=p.loads.length;p.title='Pet:retry';
  for(let j=0;j<5;j++) p.tick();
  assert.equal(p.loads.length,before+1);
  assert(p.maxText<262144);
  p.toggle(false);assert(!p.attached);
  const missing=simulate({noWebkit:true});assert(!missing.attached&&missing.logs.some(m=>m.includes('WKWebView')));
  console.log('PASS: exact package, transparency, touch, layout, lock, cover, app, return, outfits, live language, retry and unavailable WebKit');
}
module.exports=simulate;
if(require.main===module)test();
