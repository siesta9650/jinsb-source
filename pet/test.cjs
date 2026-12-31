// Test the exact feed as an independent script, with mocked UIKit and timers.
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const assert = require('node:assert/strict');
const pkg = require('./build.cjs')();
const feed = JSON.parse(fs.readFileSync(path.join(__dirname,'../source.json'), 'utf8'));
assert.deepEqual(feed.packages.find(x=>x.id===pkg.id),pkg);
assert.equal(new Set(feed.packages.map(x=>x.id)).size, feed.packages.length);
function simulate(opts={}) {
  const prefs=Object.fromEntries(pkg.prefs.map(p=>[p.key,p.default]));
  const state={prefs, time:0, attached:false, loads:[], activity:[], logs:[], locked:false, app:false,
    cover:false, screen:[0,0,390,844], missing:false, windowHidden:false};
  const wrap=func=>({respondsToSelector_:()=>true,call:func});
  const shared=func=>wrap(()=>wrap(func));
  const host=Object.assign(wrap(()=>[45,0,34,0]),{
    window:()=>({isHidden:()=>state.windowHidden,alpha:()=>1}),isHidden:()=>false,alpha:()=>1,
    bounds:()=>state.screen,addSubview_:v=>{assert.equal(v,web);state.attached=true}
  });
  const web=Object.assign(wrap(()=>state.title||'Pet:guide'),{
    setFrame_:frame=>state.rect=Array.from(frame),setHidden_:v=>state.hidden=v,
    setOpaque_:v=>state.opaque=v,setUserInteractionEnabled_:v=>state.events=v,
    setUnderPageBackgroundColor_:v=>state.under=v,setBackgroundColor_:v=>state.bg=v,
    setAccessibilityElementsHidden_:v=>state.a11yHidden=v,
    scrollView:()=>({setBounces_(){},setScrollEnabled_(){},setBackgroundColor_(){}}),
    loadHTMLString_baseURL_:text=>state.loads.push(text), stopLoading(){},
    removeFromSuperview:()=>state.attached=false, superview:()=>state.attached?host:null,
    evaluateJavaScript_completionHandler_:q=>state.activity.push(q)
  });
  const classes={
    NSFileManager:{defaultManager:()=>({attributesOfItemAtPath_error_:file=>{
      state.readPath=file;
      return {NSFileType:'NSFileTypeRegular',NSFileSize:opts.tooLarge?20000000:5000};
    }})},
    NSData:{dataWithContentsOfFile_:()=>({base64EncodedStringWithOptions_:()=>opts.zip || 'UEsFBg=='})},
    SBLockScreenManager:shared(()=>state.locked), SBCoverSheetPresentationManager:shared(()=>state.cover),
    UIApplication:shared(()=>state.app?{}:null),UIColor:{clearColor:()=>0},
    WKWebViewConfiguration:{alloc:()=>({init:()=>({setWebsiteDataStore_(){}})})},
    WKWebsiteDataStore:{nonPersistentDataStore:()=>({})},
    WKWebView:opts.noWebkit?null:{alloc:()=>({initWithFrame_configuration_:()=>web})}
  };
  vm.runInNewContext(pkg.script,{
    __send:() => '/test/Documents',
    cls:k=>classes[k],views:()=>state.missing?[]:[host],log:m=>state.logs.push(m),pref:k=>prefs[k],
    whenGone:(obj,sel,val)=>{assert.equal(sel,'setHidden:');assert.equal(val,1)},
    onSwitch:fn=>state.toggle=fn,onPrefs:fn=>state.apply=fn,Date:{now:()=>state.time},
    every:(sec,fn)=>{assert(!state.tick);state.tick=()=>{state.time+=sec*1000; fn()};return ()=>{state.tick=null}}
  },{timeout:1000});
  return state;
}
function test(){
  const p=simulate();
  assert(p.attached&&!p.hidden&&!p.events&&!p.opaque&&p.a11yHidden);
  assert.equal(p.bg,0);assert.equal(p.under,0);
  assert(!p.loads[0].includes('__LIBRARIES__'));
  new vm.Script(p.loads[0].match(/<script nonce="petview">([\s\S]*?)<\/script>/)[1]);
  const old=p.rect; p.prefs.x=0;p.prefs.y=0;p.apply();
  assert.notDeepEqual(p.rect,old);assert.equal(p.rect[0],0);assert.equal(p.rect[1],45);
  p.screen=[0,0,844,390]; p.prefs.size=80;p.prefs.y=100;p.apply();
  assert(p.rect[1]+p.rect[3]<=357);assert.equal(p.loads.length,1);
  for (const name of ['locked','cover','app','windowHidden']){
    p[name]=true;p.tick();assert(p.hidden&&p.activity.at(-1).endsWith('(false)'));
    p[name]=false;p.tick();assert(!p.hidden);
  }
  p.prefs.model='https://sample.example/path/hat.model3.json?value=$&';p.apply();
  assert.equal(p.loads.length,2);assert(p.loads.at(-1).includes('value=$&'));
  assert(p.loads.at(-1).includes('connect-src blob: https://sample.example;'));
  p.prefs.reload=true;p.apply();assert.equal(p.loads.length,3);
  p.toggle(false);assert(!p.tick&&p.hidden&&!p.attached);
  p.missing=true;p.toggle(true);assert(!p.attached);p.missing=false;p.tick();assert(p.attached);
  for(const url of ['file:///private/example.json','javascript:alert(1)','https://a.com/x.svg','https://a.com/<img>.json','https://bad@example.com/model.json']){
    p.prefs.model=url;p.apply();assert(!p.attached);assert(p.logs.at(-1).includes('HTTPS'));
  }
  p.prefs.model='';p.apply();assert(p.attached);
  p.prefs.file='../test.zip';p.apply();assert(!p.attached && !p.readPath);
  p.prefs.file='測試.zip';p.apply();
  assert.equal(p.readPath,'/test/Documents/測試.zip');
  assert(p.loads.at(-1).includes('"zip":"UEsFBg=="')&&!p.loads.at(-1).includes('測試.zip'));
  const tooLarge=simulate({tooLarge:true});tooLarge.prefs.file='big.zip';tooLarge.apply();
  assert(!tooLarge.attached && tooLarge.logs.at(-1).includes('16 MB'));
  const missing=simulate({noWebkit:true});assert(!missing.attached&&missing.logs[0].includes('WKWebView'));
  console.log('PASS: exact package, transparent background, touch passthrough, layout, lock, cover, app, return, no window, reload, disable, invalid URL and unavailable WebKit');
}
module.exports=simulate;
if(require.main===module)test();
