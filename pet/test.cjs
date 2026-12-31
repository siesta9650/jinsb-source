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
    cover:false, screen:[0,0,390,844], missing:false, windowHidden:false, reads:0, readsJs:0,
    folderChecks:0, opens:0, closes:0, maxText:0};
  const payload=Buffer.from(opts.zip||'UEsFBg==','base64');
  if(opts.file)prefs.file=opts.file;
  function native(data) {
    return {data,length:()=>data.length,
      base64EncodedStringWithOptions_(){
        state.readsJs++;
        const s=data.toString('base64');
        state.maxText=Math.max(state.maxText,s.length);
        return s;
      }};
  }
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
    loadHTMLString_baseURL_(text){state.maxText=Math.max(state.maxText,text.length);state.loads.push(text);},
    stopLoading(){},
    removeFromSuperview:()=>state.attached=false, superview:()=>state.attached?host:null,
    evaluateJavaScript_completionHandler_:q=>state.activity.push(q)
  });
  const classes={
    NSFileManager:{defaultManager:()=>({contentsOfDirectoryAtPath_error_(dir,err){
      assert.equal(dir,'/test/Documents/live2d');assert.equal(err,null);
      return opts.names || [];
    }})},
    NSFileWrapper:{alloc:()=>({initWithURL_options_error_(file,flags,err){
      assert.equal(flags,0);assert.equal(err,null);
      if(file==='/test/Documents/live2d')return opts.legacy?null:{isDirectory:()=>true,isSymbolicLink:()=>!!opts.dirLink};
      state.readPath=file;
      if(opts.names && !opts.names.includes(file.split('/').at(-1)))return null;
      if(opts.missing || (opts.legacy && file.includes('/live2d/')))return null;
      return {isRegularFile:()=>!opts.directory,isSymbolicLink:()=>!!opts.symlink};
    }})},
    NSFileHandle:{fileHandleForReadingAtPath_(file){
      assert.equal(file,state.readPath);
      if(opts.cannotOpen)return null;
      state.opens++;
      let offset=0;
      const data=opts.tooLarge?Buffer.alloc(16777217):opts.empty?Buffer.alloc(0):payload;
      return {
        readDataUpToLength_error_(limit,err){
          state.reads++;assert.equal(limit,196608);assert.equal(err,null);
          if(opts.readError)throw Error('test error');
          if(opts.unreadable)return null;
          const part=data.subarray(offset,offset+limit);
          offset+=part.length;
          return native(part);
        },
        closeAndReturnError_(err){assert.equal(err,null);state.closes++;return true}
      };
    }},
    NSURL:{URLWithString_:s=>s,fileURLWithPath_isDirectory_:(s,dir)=>{assert.equal(dir,s==='/test/Documents/live2d');return s}},
    SBLockScreenManager:shared(()=>state.locked), SBCoverSheetPresentationManager:shared(()=>state.cover),
    UIApplication:shared(()=>state.app?{}:null),UIColor:{clearColor:()=>0},
    WKWebViewConfiguration:{alloc:()=>({init:()=>({setWebsiteDataStore_(){}})})},
    WKWebsiteDataStore:{nonPersistentDataStore:()=>({})},
    WKWebView:opts.noWebkit?null:{alloc:()=>({initWithFrame_configuration_:()=>web})}
  };
  vm.runInNewContext(pkg.script,{
    __send:(s,m)=>{
      state.folderChecks++;
      state.maxText=Math.max(state.maxText,s.length);
      assert.equal(m,'stringByExpandingTildeInPath');assert.equal(s,'~/Documents');
      return '/test/Documents';
    },
    cls:k=>classes[k],views:()=>state.missing?[]:[host],log:m=>state.logs.push(m),pref:k=>prefs[k],
    whenGone:(obj,sel,val)=>{assert.equal(sel,'setHidden:');assert.equal(val,1)},
    onSwitch:fn=>state.toggle=fn,onPrefs:fn=>state.edit=fn,Date:{now:()=>state.time},
    every:(sec,fn)=>{
      if(sec===0.1){assert(!state.feed);state.feed=fn;return ()=>{state.feed=null}}
      assert(!state.tick);state.tick=()=>{state.time+=sec*1000; fn()};return ()=>{state.tick=null}
    }
  },{timeout:1000});
  state.apply=()=>{state.edit();state.tick();};
  state.finish=()=>{
    assert(state.feed);
    const start=state.activity.length;
    for(let i=0;state.feed && i<160;i++)state.feed();
    assert(!state.feed);
    const calls=state.activity.slice(start);
    assert.equal(calls.pop(),'window.petZipDone && window.petZipDone()');
    const parts=calls.map(q=>q.match(/^window\.petZipChunk && window\.petZipChunk\("([A-Za-z0-9+/=]+)",\d+\)$/)[1]);
    assert(parts.every(x=>x.length<=262144));
    assert(Buffer.from(parts.join(''),'base64').equals(payload));
  };
  return state;
}
function test(){
  const p=simulate();
  assert(p.logs.includes('Live2D Pet: '+pkg.version+' · ready'));
  assert(!pkg.script.includes('attributesOfItemAtPath'));
  const {renderPage}=require('./build.cjs');
  const template='<script nonce="petview">const petLines=__PET_LINES__;</script>';
  const samples=[["A\nB\r\nC's \"test\" $& </script>\u2028", 'sample','idle']];
  const rendered=renderPage(template,samples);
  assert.deepEqual(JSON.parse(rendered.match(/const petLines=(.*);<\/script>/)[1]),samples);
  assert.throws(()=>renderPage(template.replace('const petLines=',"const broken='a\nb';const petLines="),samples),SyntaxError);
  for (const legacy of [true,false]) {
    const saved=simulate({file:'saved.zip',legacy});
    assert.equal(saved.folderChecks,0);
    saved.app=true;saved.tick();assert.equal(saved.folderChecks,0);
    saved.app=false;saved.tick();saved.finish();
    assert.equal(saved.readPath,'/test/Documents/'+(legacy?'':'live2d/')+'saved.zip');
    assert.equal(saved.opens,1);assert.equal(saved.closes,1);
    saved.prefs.file='next.zip';saved.apply();saved.finish();assert.equal(saved.reads,2);
  }
  console.log('PASS: inline script syntax, multiline text, saved ZIP, automatic load and legacy path');
  const menu=simulate({names:['anon1.zip','soyo.zip','自訂.zip','skip.txt','../bad.zip','.hidden.zip','bad/path.zip']});
  menu.prefs.file='舊版.zip';
  menu.prefs.sourceMode='千早愛音';menu.apply();
  assert.equal(menu.readPath,'/test/Documents/live2d/anon1.zip');
  menu.prefs.sourceMode='長崎爽世';menu.apply(); // cancels the previous transfer
  assert.equal(menu.readPath,'/test/Documents/live2d/soyo.zip');menu.finish();
  menu.prefs.sourceMode='從資料夾選擇';menu.apply();
  const payload=JSON.parse(menu.loads.at(-1).match(/const \{names,token\}=(.*);/)[1]);
  assert.deepEqual(payload.names,['anon1.zip','soyo.zip','自訂.zip']);
  assert.equal(menu.reads,2);
  menu.title='Pet:pick:'+payload.token+':2';menu.tick();menu.finish();
  assert.equal(menu.readPath,'/test/Documents/live2d/自訂.zip');
  menu.prefs.rescan=true;menu.apply();menu.tick();
  assert(!menu.feed && menu.loads.at(-1).includes('<title>Pet:picker</title>'));
  menu.prefs.sourceMode='小貓預覽';menu.apply();assert(menu.loads.at(-1).includes('"zipBytes":0'));
  menu.prefs.sourceMode='沿用檔名';menu.apply();assert.equal(menu.readPath,'/test/Documents/舊版.zip');
  const link=simulate({dirLink:true,names:['secret.zip']});
  link.prefs.sourceMode='從資料夾選擇';link.apply();
  assert(link.loads.at(-1).includes('"names":[]') && !link.readPath);
  console.log('PASS: presets, private ZIP menu, rescan, stale selection, legacy names and cancellation');
  assert(p.attached&&!p.hidden&&p.events&&!p.opaque&&p.a11yHidden);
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
  assert(p.loads.at(-1).includes('connect-src blob: https://sample.example '));
  p.toggle(false);assert(!p.tick&&p.hidden&&!p.attached);
  p.missing=true;p.toggle(true);assert(!p.attached);p.missing=false;p.tick();assert(p.attached);
  for(const url of ['file:///private/example.json','javascript:alert(1)','https://a.com/x.svg','https://a.com/<img>.json','https://bad@example.com/model.json']){
    p.prefs.model=url;p.apply();assert(p.attached && p.loads.at(-1).includes('"zipBytes":0'));assert(p.logs.at(-1).includes('HTTPS'));
  }
  p.prefs.model='';p.apply();assert(p.attached);
  p.prefs.file='../test.zip';p.apply();assert(p.attached && !p.readPath);
  p.prefs.file='測試.zip';p.edit();assert(!p.readPath);p.tick();
  p.finish();
  assert.equal(p.readPath,'/test/Documents/live2d/測試.zip');
  assert(p.loads.at(-1).includes('"pendingZip":true')&&!p.loads.at(-1).includes('測試.zip'));
  assert(p.loads.at(-1).includes('位置預覽小貓'));
  assert.equal(p.logs.at(-1),'Live2D Pet: zip-sent');
  p.title='Pet:cubism-2';
  for(let i=0;i<4;i++)p.tick();
  assert.equal(p.logs.at(-1),'Live2D Pet: Pet:cubism-2');
  const resting=p.rect;
  p.title='Pet:dialogue';p.tick();
  assert.deepEqual(p.rect,resting);
  p.title='Pet:cubism-2';p.tick();assert.deepEqual(p.rect,resting);
  assert(!p.logs.some(msg=>msg.includes('測試.zip')));
  assert.equal(p.readsJs,1);assert.equal(p.reads,1);
  p.prefs.volume=30;p.apply();assert.equal(p.reads,1);
  assert(p.activity.some(m=>m.includes('petTune')));
  p.prefs.slot='模型 4';p.edit();p.prefs.slot='模型 5';p.edit();p.tick();p.finish();
  assert.equal(p.reads,2);assert(p.loads.at(-1).includes('"slot":5'));
  for(const kind of ['missing','directory','symlink','cannotOpen','unreadable','empty','readError']) {
    const bad=simulate({file:'test.zip',[kind]:true});
    assert(!bad.readPath);bad.tick();assert(bad.attached && bad.loads.at(-1).includes('"zipBytes":0'));
    for(let j=0;j<20;j++)bad.tick();
    assert.equal(bad.reads,['unreadable','empty','readError'].includes(kind)?1:0);
    assert.equal(bad.closes,bad.opens);assert.equal(bad.loads.length,2);
  }
  for(const bytes of [9201274,16777216]){
    const data=Buffer.alloc(bytes,42);data[0]=80;data[1]=75;
    const big=simulate({file:'large.zip',zip:data.toString('base64')});
    assert.equal(big.reads,0);big.tick();big.finish();
    assert.equal(big.readsJs,Math.ceil(bytes/196608));assert(big.maxText<=262144);
    console.log('ZIP',bytes,'bytes, max JS text into native API',big.maxText,'chars');
  }
  const tooLarge=simulate({tooLarge:true});tooLarge.prefs.file='big.zip';tooLarge.apply();
  assert(tooLarge.attached && tooLarge.closes===1 && tooLarge.logs.at(-1).includes('16 MB'));
  const missing=simulate({noWebkit:true});assert(!missing.attached&&missing.logs.some(m=>m.includes('WKWebView')));
  console.log('PASS: exact package, transparency, touch, layout, lock, cover, app, return, slot changes, ZIP chunks, errors and unavailable WebKit');
}
module.exports=simulate;
if(require.main===module)test();
