// Host integration with simulated UIKit and a coordinate-coded image.
// The real iOS screenshot callback sequence must also be checked on a device.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const build=require('./build.cjs');
const entry=require('../source.json').packages.find(p=>p.id==='com.ting.snip');
const pkg=require('../'+entry.file);
assert.deepEqual(pkg,build());
assert(!/shortcuts:|fetch\(|XMLHttpRequest|https?:\/\//i.test(pkg.script));
const noop=()=>{};
function simulate({native=true,available=true,backing='ci',missingSpace=false,ratio=1,
                   ignoreCrop=false,photoHooks=true,rotate=false,renderer='absent',
                   png='ok',tiff=false,jpeg=false,onDraw=null}={}){
  const s={native,open:false,t:0,hook:{},log:[],reads:0,writes:[],shares:[],locked:false,
    captures:0,conversions:0,triggerStates:[],previews:[],timers:[],screen:[0,0,393,852],frames:[],returns:[],presented:null,
    saves:[],sent:[],environments:[],orientation:0,attempts:[],draws:[],blocks:0};
  s.tick=ms=>{
    const end=s.t+ms;
    for(;;){
      const next=s.timers.filter(a=>a.at<=end).sort((a,b)=>a.at-b.at)[0];
      if(!next)break;
      s.t=next.at;
      next.at=next.repeat?next.at+next.repeat:Infinity;
      next.cb();
    }
    s.t=end;
  };
  function timer(sec,cb,repeating){
    const item={at:s.t+sec*1000,cb,repeat:repeating?sec*1000:0};
    s.timers.push(item);return ()=>{item.at=Infinity};
  }
  function color(){return 1}
  function objc(obj){
    const key=name=>name.replace(/:/g,'_');
    obj.respondsToSelector_=name=>typeof obj[key(name)]==='function';
    obj.call=(name,...args)=>obj[key(name)](...args);
    return obj;
  }
  const surface={},snapshot={},encoded={length:()=>35};
  function resultImage(data,scale){
    if(data===encoded)return bitmap;
    return objc({data,scale:()=>scale,size:()=>[data.width/scale,data.height/scale],
      CGImage:()=>data,isKindOfClass_:type=>type===classes.UIImage});
  }
  function tile(x,y,width,height){
    return {length:()=>1,width,height,first:[x,y],last:[x+width-1,y+height-1]};
  }
  let target;
  function draw(rect){
    if(renderer==='throw')throw Error('draw failed');
    const values=Array.from(rect,n=>n||0);
    s.draws.push(values);
    const [x,y]=values;
    target.data=ignoreCrop?tile(0,0,1179,2556):tile(-x||0,-y||0,...target.size);
    if(onDraw)onDraw(values,target.size,target.data);
  }
  const bitmap=objc({CIImage:()=>null,CGImage:()=>bitmap,imageOrientation:()=>0,drawInRect_:draw});
  const input=objc({size:()=>[393,852],scale:()=>3,isKindOfClass_:type=>type===classes.UIImage,
    drawInRect_:draw,
    imageOrientation:()=>rotate?3:0,CIImage:()=>backing==='ci'?source:null,CGImage:()=>backing==='cg'?input:null,
    imageByPreparingForDisplay:()=>backing==='prepared'?bitmap:null,
    ss_CGImageBacked:()=>{
      if(backing==='io')throw Error('representation unavailable');
      return backing==='ss'?bitmap:null;
    },
    ss_sdrSurfaceCGImage:()=>backing==='sdrCG'?bitmap:null,
    sdrSurface:()=>backing==='sdr'?surface:null,
    ioSurface:()=>backing==='io'?surface:null,
    ss_imageSurfaceFromImage:()=>backing==='snapshot'?snapshot:null,
    ss_pngDataWithImageDescription_:()=>backing==='encoded'?encoded:null
  });
  s.input=input;
  const scene={respondsToSelector_:()=>true,screen:()=>({isEqual_:()=>true}),activationState:()=>0};
  const source={colorSpace:()=>missingSpace?null:88,extent:()=>[0,0,1179*ratio,2556*ratio],
    imageByApplyingOrientation_:o=>{s.orientation=o;return source},
    imageByCroppingToRect_:rect=>({rect:Array.from(rect),respondsToSelector_:()=>false})};
  function encode(crop,space,type){
    s.attempts.push(type);
    assert.equal(space,1);
    assert.notEqual(crop,source);
    if(type==='PNG'&&png==='throw')throw Error('PNG failed');
    if(type==='PNG'&&png==='empty')return {length:()=>0};
    if(type==='PNG'&&png!=='ok'||type==='TIFF'&&!tiff||type==='JPEG'&&!jpeg)return null;
    s.conversions++;
    const [x,y,width,height]=ignoreCrop?[0,0,1179,2556]:crop.rect;
    return tile(x,2556*ratio-y-height,width,height);
  }
  const context=objc({
    workingFormat:()=>31,
    PNGRepresentationOfImage_format_colorSpace_options_(crop,format,space){
      assert.equal(format,24);return encode(crop,space,'PNG');
    },
    TIFFRepresentationOfImage_format_colorSpace_options_(crop,format,space){
      assert.equal(format,31);return encode(crop,space,'TIFF');
    },
    JPEGRepresentationOfImage_colorSpace_options_:(crop,space)=>encode(crop,space,'JPEG')
  });
  const alloc=methods=>({alloc:()=>methods});
  const view={setBackgroundColor_:noop,addSubview_:noop};
  const root={view:()=>view,presentedViewController:()=>s.presented,
    dismissViewControllerAnimated_completion_:()=>{s.presented=null},
    presentViewController_animated_completion_:sheet=>{s.presented=sheet;s.shares.push(sheet.image)}};
  const web={setOpaque_:noop,setBackgroundColor_:noop,respondsToSelector_:()=>false,
    scrollView:()=>({setBackgroundColor_:noop,setContentInsetAdjustmentBehavior_:noop,setBounces_:noop,setScrollEnabled_:noop}),
    stopLoading:noop,evaluateJavaScript_completionHandler_:code=>s.returns.push(code),
    title:()=>s.title,loadHTMLString_baseURL_:html=>{s.html=html;s.title='Snip:1:layout:0,0,393,852'}};
  const classes={
    SBCombinationHardwareButtonActions:{instancesRespondToSelector_:key=>key==='performTakeScreenshotAction'},
    SSScreenCapturer:{instancesRespondToSelector_:name=>available&&(name==='_environmentDescriptionFromImage:'||
      photoHooks===true||photoHooks==='send'&&name.startsWith('_send'))},
    UIPasteboard:{generalPasteboard:()=>({hasImages:()=>true,
      image:()=>{s.reads++;return input},setImage_:img=>s.writes.push(img)})},
    UIScreen:{mainScreen:()=>({bounds:()=>s.screen,scale:()=>3})},
    UIImage:objc({imageWithData_scale_:resultImage,
      imageWithCGImage_scale_orientation_:(pixels,scale,o)=>{assert.equal(o,0);return resultImage(pixels,scale)},
      imageWithCIImage_:ci=>ci===source?{drawInRect_:draw}:null,
      ss_cgImageBackedImageFromImageSurface_:value=>value===snapshot?bitmap:null}),
    UIGraphicsImageRendererFormat:{preferredFormat:()=>objc({
      setScale_:v=>s.renderScale=v,setOpaque_:v=>s.opaque=v,setPreferredRange_:v=>s.range=v
    })},
    UIGraphicsImageRenderer:alloc({initWithSize_format_:size=>({
      imageWithActions_:fn=>{
        target={size:Array.from(size)};
        if(renderer!=='silent')fn();
        if(renderer==='nil')return null;
        return resultImage(target.data||tile(0,0,...size),1);
      }
    })}),
    CIColor:{colorWithRed_green_blue_alpha_:()=>({colorSpace:()=>1})},
    CIImage:objc({imageWithCGImage_:img=>img===bitmap||backing==='cg'?source:null,
      imageWithIOSurface_:value=>value===surface?source:null,
      alloc:()=>({initWithImage_:()=>backing==='ui'?source:null})}),
    CIContext:objc({contextWithOptions_:()=>context,defaultRGBColorSpace:()=>missingSpace?null:1}),
    UIApplication:{sharedApplication:()=>({connectedScenes:()=>({allObjects:()=>[scene]})})},
    SBLockScreenManager:{respondsToSelector_:()=>true,
      sharedInstance:()=>({respondsToSelector_:()=>true,isUILocked:()=>s.locked})},
    UIColor:{clearColor:color,whiteColor:color,colorWithRed_green_blue_alpha_:color},
    UIWindow:alloc({initWithWindowScene_:()=>({setWindowLevel_:noop,setUserInteractionEnabled_:noop,
      setHidden_:v=>{s.visible=!v},setFrame_:noop,setRootViewController_:noop,setOpaque_:noop,setBackgroundColor_:noop})}),
    UILabel:alloc({initWithFrame_:()=>({setText_:v=>s.toast=v,setTextColor_:noop,setBackgroundColor_:noop,
      setClipsToBounds_:noop,setTextAlignment_:noop,layer:()=>({setCornerRadius_:noop}),setFont_:noop})}),
    UIFont:{boldSystemFontOfSize_:noop},
    UIViewController:alloc({init:()=>root}),
    UIActivityViewController:alloc({initWithActivityItems_applicationActivities_:items=>({
      image:items[0],popoverPresentationController:()=>null})}),
    UIImageView:alloc({initWithImage_:()=>({setHidden_:noop,setUserInteractionEnabled_:noop,
      setFrame_:r=>s.frames.push(Array.from(r)),setImage_:noop})}),
    WKWebViewConfiguration:alloc({init:()=>({})}),
    WKWebView:alloc({initWithFrame_configuration_:()=>web})
  };
  vm.runInNewContext(pkg.script,{cls:key=>classes[key]||null,hook:(c,k,cb)=>{s.hook[k]=cb;return true},
    callback:renderer==='absent'?undefined:fn=>{s.blocks++;return ()=>{try{fn()}catch(e){s.callbackError=e}}},
    onPrefs:cb=>s.change=cb,pref:key=>s[key],onSwitch:cb=>s.enable=cb,
    after:(sec,cb)=>timer(sec,cb),every:(sec,cb)=>timer(sec,cb,true),whenGone:noop,
    log:msg=>s.log.push(msg),Date:{now:()=>s.t}});
  const button={performTakeScreenshotAction:()=>s.press()};
  s.press=()=>{
    const orig=()=>{s.captures++;s.triggerStates.push(!!s.visible);return 57};
    return s.hook.performTakeScreenshotAction?s.hook.performTakeScreenshotAction(button,orig):orig();
  };
  s.deliver=()=>s.hook['_environmentDescriptionFromImage:']({},(shown=input)=>{
    const id=s.environments.length+1,env=objc({id,isEqual_:other=>other.id===id});
    s.environments.push(env);s.previews.push(shown);return env;
  },input);
  s.send=(env,img=input)=>{
    const fn=s.hook['_sendEnvironmentDescription:savingImageToPhotos:withCompletion:'];
    const orig=(e=env,v=img,cb=noop)=>s.sent.push({env:e,image:v,cb});
    return fn?fn({},orig,env,img,noop):orig();
  };
  s.save=(env,img=input)=>{
    const fn=s.hook['_saveImageToPhotoLibrary:environmentDescription:'];
    const orig=(v=img,e=env)=>s.saves.push({env:e,image:v});
    return fn?fn({},orig,img,env):orig();
  };
  s.begin=()=>{s.press();s.tick(400)};
  s.action=action=>{s.title='Snip:2:'+action;s.tick(250)};
  return s;
}
for (const backing of ['ci','ui','cg','prepared','ss','sdrCG','sdr','io','snapshot','encoded']) {
  // Match the log: the image callback exists, CGImage may return null.
  const s=simulate({backing,missingSpace:backing==='ci'});
  s.begin();assert(s.visible);assert.equal(s.captures,0);assert.equal(s.reads,0);
  assert.deepEqual(s.frames,[]);assert.equal(s.conversions,0);
  assert.match(s.html,/const \[W,H\]=\[1179,2556\]/);
  s.press();s.tick(1000);assert.equal(s.captures,0);
  s.action('copy:31,75,318,133');
  assert.equal(s.captures,1);assert.deepEqual(s.triggerStates,[false]);
  assert.equal(s.writes.length,0);
  const env=s.deliver();assert.equal(env,s.environments[0]);s.tick(250);
  const {data}=s.writes[0];
  assert.deepEqual(data.first,[31,75]);assert.deepEqual(data.last,[348,207]);
  assert.deepEqual([data.width,data.height],[318,133]);
  assert.equal(s.previews[0],s.writes[0]);
  s.send(env);s.save({id:env.id});
  assert.equal(s.sent[0].image,s.previews[0]);assert.equal(s.sent[0].cb,noop);
  assert.equal(s.saves[0].image,s.previews[0]);assert.notEqual(s.saves[0].image,s.input);
  assert(s.log.some(msg=>msg.includes('1179×2556 → 318×133')));
  assert(s.log[0].includes(pkg.version));
  s.deliver();s.tick(2300);
  assert.equal(s.previews[1],s.input);
  assert.equal(s.writes.length,1);assert(!s.visible);assert.equal(s.conversions,1);
}
{
  const s=simulate({backing:'sdr',rotate:true});s.begin();
  s.action('share:900,2400,279,156');
  assert.equal(s.captures,1);assert(!s.visible);
  const env=s.deliver();s.tick(500);s.send(env);s.save(env);
  assert.equal(s.orientation,6);
  assert.equal(s.shares[0],s.previews[0]);assert.equal(s.shares[0],s.saves[0].image);
  assert.deepEqual(s.shares[0].data.first,[900,2400]);assert.deepEqual(s.shares[0].data.last,[1178,2555]);
  assert.equal(s.writes.length,0);
  s.presented=null;s.tick(300);assert(!s.visible);
  const zoom=simulate({ratio:2/3});zoom.begin();zoom.action('copy:30,60,300,150');zoom.deliver();zoom.tick(500);
  assert.deepEqual(zoom.writes[0].data.first,[20,40]);assert.deepEqual(zoom.writes[0].data.last,[219,139]);
}
for(const mode of ['cancel','lock','disable','timeout','rotate','invalid']){
  const s=simulate();s.begin();
  if(mode==='cancel')s.action('cancel');
  if(mode==='lock')s.locked=true;
  if(mode==='disable')s.enable(false);
  if(mode==='timeout')s.tick(91000);
  if(mode==='rotate')s.screen=[0,0,852,393];
  if(mode==='invalid'){s.action('copy:0,0,1180,2556');assert.equal(s.returns.length,1);s.action('cancel')}
  s.tick(500);assert(!s.visible);assert(!s.writes.length&&!s.shares.length&&!s.reads&&!s.captures);
}
{
  const s=simulate();s.begin();s.action('copy:100,100,10,10');s.tick(2200);s.deliver();s.tick(300);
  assert.equal(s.captures,1);assert(!s.writes.length);assert.equal(s.previews[0],s.input);
  for(const opts of [{backing:'unknown'},{backing:'sdr',ignoreCrop:true}])for(const action of ['copy','share']){
    const bad=simulate(opts);bad.begin();bad.action(action+':100,100,10,10');const env=bad.deliver();
    bad.tick(400);bad.send(env);bad.save(env);
    assert.equal(bad.sent[0].image,null);assert.equal(bad.sent[0].cb,noop);
    assert(!bad.writes.length&&!bad.shares.length&&!bad.saves.length);
    assert.match(bad.toast,/裁切失敗/);
    if(opts.ignoreCrop)assert(bad.log.some(msg=>msg.includes('輸出尺寸與選區不符')));
  }
  const late=simulate();late.begin();late.title='Snip:2:copy:100,100,10,10';
  late.tick(120);assert(!late.visible);late.locked=true;late.tick(500);assert.equal(late.captures,0);
  const off=simulate({native:false});assert.equal(off.press(),57);assert(!off.visible);
  const manual=simulate({available:false});manual.tick(3000);assert.equal(manual.reads,0);
  assert.equal(manual.press(),57);assert.equal(manual.captures,1);
  manual.open=true;manual.change();manual.tick(300);assert.equal(manual.reads,1);assert(manual.visible);
  assert.deepEqual(manual.frames,[[0,0,393,852]]);
  manual.action('copy:100,100,10,10');assert.equal(manual.captures,1);
  assert.equal(manual.writes.length,1);
}
{
  const s=simulate({backing:'ss'});s.begin();s.action('copy:0,0,1,1');const env=s.deliver();s.tick(400);
  const next=s.deliver();s.send(next);s.save(next);
  assert.equal(s.sent[0].image,s.input);assert.equal(s.saves[0].image,s.input);
  s.send(env,null);assert.equal(s.sent[1].image,null);
  s.tick(5100);s.save(env);assert.equal(s.saves[1].image,s.input);
  const partial=simulate({photoHooks:false,backing:'io'});partial.begin();partial.action('share:8,9,130,200');
  partial.deliver();partial.tick(400);assert.deepEqual(partial.shares[0].data.first,[8,9]);
}
// Device log for 0.2.1: send=1, save=0, PNG encoder returned no data.
for(const backing of ['ss','sdr','cg','io','ci']){
  const s=simulate({backing,photoHooks:'send',png:'nil',renderer:'ok'});
  assert.match(s.log[0],/傳送 1 儲存 0 繪圖 1/);
  for(const action of ['copy','share']){
    s.begin();s.action(action+':31,75,318,133');
    const env=s.deliver();s.send(env);s.tick(500);
    const out=action==='copy'?s.writes[0]:s.shares[0];
    assert(out,s.log.join('\n'));
    assert.equal(out,s.previews.at(-1));assert.equal(out,s.sent.at(-1).image);
    assert.deepEqual(out.data.first,[31,75]);assert.deepEqual(out.data.last,[348,207]);
    assert.equal(out.scale(),3);assert.deepEqual([out.data.width,out.data.height],[318,133]);
    assert.deepEqual(s.draws.at(-1),[-31,-75,1179,2556]);assert.deepEqual(s.attempts,[]);
    assert.equal(s.renderScale,1);assert.equal(s.opaque,false);assert.equal(s.range,2);
    assert.equal(s.callbackError,undefined);assert.equal(s.blocks,1);
    assert(s.log.some(line=>line.includes('/UIKit '+action)));
    s.presented=null;s.tick(2000);
  }
  assert.equal(s.captures,2);assert.equal(s.reads,0);assert.equal(s.writes.length,1);assert.equal(s.shares.length,1);
}
for(const renderer of ['absent','nil','silent','throw'])for(const png of ['nil','empty','throw']){
  for(const tiff of [true,false]){
    const s=simulate({renderer,png,tiff,jpeg:true,backing:'ss',photoHooks:'send'});
    s.begin();s.action('copy:900,2400,279,156');const env=s.deliver();s.send(env);s.tick(500);
    assert.deepEqual(s.attempts,tiff?['PNG','TIFF']:['PNG','TIFF','JPEG']);
    assert.deepEqual(s.writes[0].data.first,[900,2400]);assert.deepEqual(s.writes[0].data.last,[1178,2555]);
    assert.equal(s.sent[0].image,s.writes[0]);assert.equal(s.writes[0],s.previews[0]);
  }
}
for(const opts of [{renderer:'ok',ignoreCrop:true},{renderer:'silent',png:'nil'}]){
  const s=simulate({...opts,backing:'ss',photoHooks:'send'});
  s.begin();s.action('share:100,20,50,45');const env=s.deliver();s.send(env);s.tick(500);
  assert(!s.writes.length&&!s.shares.length);assert.equal(s.sent[0].image,null);
  assert.match(s.toast,/裁切失敗/);
}
{
  const s=simulate({renderer:'ok',ratio:2/3});s.begin();s.action('copy:30,60,300,150');s.deliver();s.tick(500);
  assert.deepEqual(s.draws[0],[-20,-40,786,1704]);
  assert.deepEqual(s.writes[0].data.first,[20,40]);assert.deepEqual(s.writes[0].data.last,[219,139]);
  const manual=simulate({png:'nil',jpeg:true});
  manual.open=true;manual.change();manual.tick(300);manual.action('copy:10,15,80,93');
  assert.deepEqual(manual.attempts,['PNG','TIFF']);
  assert(!manual.writes.length&&!manual.shares.length&&!manual.captures);
}
console.log('PASS: live/manual selection, cancellation, CI/CG/SDR, rotation, zoom, native preview/save, UIKit copy/share with send=1 save=0, missing/failed PNG, fallback and failure paths');
