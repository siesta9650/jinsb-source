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
  let payload=Buffer.from(opts.zip||'UEsFBg==','base64');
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
    loadHTMLString_baseURL_(text){state.maxText=Math.max(state.maxText,text.length);state.loads.push(text);},
    stopLoading(){},
    removeFromSuperview(){},
    evaluateJavaScript_completionHandler_:q=>state.activity.push(q)
  });
  const classes={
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
      if(opts.archives) payload=opts.archives[file.split('/').at(-1)];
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
    UIView:{alloc:()=>({initWithFrame_:frame=>{touchView.setFrame_(frame);return touchView}})},
    WKWebView:opts.noWebkit?null:{alloc:()=>({initWithFrame_configuration_:frame=>{web.setFrame_(frame);return web}})}
  };
  vm.runInNewContext(pkg.script,{
    __send:opts.resident?undefined:(s,m)=>{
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
  state.finish=(guest=false)=>{
    assert(state.feed);
    const start=state.activity.length;
    for(let i=0;state.feed && i<160;i++)state.feed();
    assert(!state.feed);
    const calls=state.activity.slice(start).map(q=>guest?q.replaceAll('petGuest','petZip'):q);
    assert.equal(calls.pop(),'window.petZipDone && window.petZipDone()');
    const parts=calls.map(q=>q.match(/^window\.petZipChunk && window\.petZipChunk\("([A-Za-z0-9+/=]+)",\d+\)$/)[1]);
    assert(parts.every(x=>x.length<=262144));
    assert(Buffer.from(parts.join(''),'base64').equals(payload));
  };
  return state;
}
function test(){
  const picker=simulate({resident:true});
  picker.tick();
  assert.equal(picker.folderChecks,0);
  assert.equal(picker.opens,0);
  assert(picker.loads[0].includes('"picker":true'));
  assert(picker.loads[0].includes('"pendingZip":false'));
  assert(picker.loads[0].includes('"custom":false'));
  assert(picker.loads[0].includes('"duoSpacing":62'));
  for(const [input,output] of [[35,35],[71,71],[100,100],[12,35],[120,100]]){
    picker.prefs.duoSpacing=input;picker.apply();
    assert(picker.activity.findLast(q=>q.includes('petTune')).includes('"duoSpacing":'+output+','));
  }
  picker.prefs.duoScript='自訂劇本';picker.apply();
  assert(picker.activity.some(q=>q.includes('"custom":true')));
  assert.equal(picker.loads.length,1);
  picker.toggle(false);
  const p=simulate();
  p.prefs.preloadSoyo=false;
  for(const soyo of [false,true]){
    const pair=simulate();
    pair.prefs.sourceMode=soyo?'長崎爽世':'千早愛音';
    pair.prefs.guestSlot='模型 15';
    pair.prefs.x=soyo?0:100;
    pair.apply();pair.finish();
    assert.equal(pair.opens,1);
    assert(pair.loads.at(-1).includes('"guest":{"file":"'+(soyo?'anon':'soyo')+'.zip","slot":'+(soyo?15:1)+'}'));
    pair.title='Pet:cubism-2';pair.tick();pair.finish(true);
    assert(pair.readPath.endsWith(soyo?'/anon.zip':'/soyo.zip'));
    const small=pair.rect,changes=pair.stageChanges;
    assert.equal(pair.clipped,false);
    assert.deepEqual(pair.stage,[soyo?0:-small[2],0,2*small[2],small[3]]);
    pair.title='Pet:duo';pair.tick();
    assert.deepEqual(pair.rect,small);
    pair.title='Pet:duo-ready';pair.tick();
    assert.equal(pair.stageChanges,changes);
    assert.deepEqual(pair.rect,small);
    pair.prefs.duoChance=0;pair.apply();
    assert.equal(pair.opens,2);
    assert(pair.activity.some(x=>x.includes('"chance":0,')));
    pair.title='Pet:duo';pair.tick();pair.locked=true;pair.tick();
    assert.deepEqual(pair.rect,small);
    pair.toggle(false);assert(!pair.feed && !pair.attached);
  }
  const solo=simulate({names:['anon.zip']});
  solo.tick();solo.finish();solo.title='Pet:cubism-2';solo.tick();
  assert.equal(solo.loads.length,1);
  assert(solo.activity.some(x=>x.includes('petGuestFailed')));
  console.log('PASS: optional guest, fallback, two directions, restoration and no reads on tap');
  assert(p.logs.includes('Live2D Pet: '+pkg.version+' · ready'));
  assert(!pkg.script.includes('attributesOfItemAtPath'));
  const {renderPage}=require('./build.cjs');
  const template='<script nonce="petview">const petLines=__PET_LINES__;</script>';
  const samples=[["A\nB\r\nC's \"test\" $& </script>\u2028", 'sample','idle']];
  const rendered=renderPage(template,samples);
  assert.deepEqual(JSON.parse(rendered.match(/const petLines=(.*);<\/script>/)[1]),samples);
  assert.throws(()=>renderPage(template.replace('const petLines=',"const broken='a\nb';const petLines="),samples),SyntaxError);
  assert.deepEqual(pkg.prefs.find(r=>r.key==='sourceMode').options,['千早愛音','長崎爽世']);
  assert(!pkg.prefs.some(r=>r.kind==='text'));
  assert(!pkg.script.includes('contentsOfDirectoryAtPath'));
  for (const legacy of [true,false]) {
    const saved=simulate({file:'ignore.zip',legacy});
    const base='/test/Documents/'+(legacy?'':'live2d/');
    assert.equal(saved.folderChecks,0);
    saved.app=true;saved.tick();assert.equal(saved.folderChecks,0);
    saved.app=false;saved.tick();
    assert.equal(saved.readPath,base+'anon.zip');
    saved.prefs.slot='模型 15';saved.prefs.sourceMode='長崎爽世';saved.apply();
    assert.equal(saved.readPath,base+'soyo.zip');saved.finish();
    assert(saved.loads.at(-1).includes('"slot":1,'));
    saved.prefs.sourceMode='千早愛音';saved.apply();saved.finish();
    assert(saved.loads.at(-1).includes('"slot":15,'));
    saved.prefs.rescan=true;saved.apply();saved.finish();
    assert.equal(saved.opens,4);assert.equal(saved.closes,4);
  }
  const aliases=simulate({names:['anon1.zip','Anon-Live2D-originals.zip','Soyo-Live2D-originals.zip']});
  aliases.tick();aliases.prefs.sourceMode='長崎爽世';aliases.apply();
  assert.equal(aliases.opens,0);
  console.log('PASS: two fixed filenames, reload, slot fallback and switching mid-transfer');
  p.tick();p.finish();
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
  assert.equal(p.readPath,'/test/Documents/live2d/anon.zip');
  assert(p.loads.at(-1).includes('"pendingZip":true'));
  assert(p.loads.at(-1).includes('位置預覽小貓'));
  assert(p.logs.includes('Live2D Pet: zip-sent'));
  p.title='Pet:cubism-2';
  for(let i=0;i<4;i++)p.tick();
  assert.equal(p.logs.at(-1),'Live2D Pet: Pet:cubism-2');
  const resting=p.rect;
  p.title='Pet:dialogue';p.tick();
  assert.deepEqual(p.rect,resting);
  p.title='Pet:cubism-2';p.tick();assert.deepEqual(p.rect,resting);
  assert(!p.logs.some(msg=>msg.includes('anon.zip')));
  assert.equal(p.readsJs,1);assert.equal(p.reads,1);
  p.prefs.volume=30;p.apply();assert.equal(p.reads,1);
  assert(p.activity.some(m=>m.includes('petTune')));
  p.prefs.slot='模型 4';p.edit();p.prefs.slot='模型 5';p.edit();p.tick();p.finish();
  assert.equal(p.reads,2);assert(p.loads.at(-1).includes('"slot":5'));
  p.toggle(false);assert(!p.tick&&p.hidden&&!p.attached);
  p.missing=true;p.toggle(true);assert(!p.attached);p.missing=false;p.tick();assert(p.attached);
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
