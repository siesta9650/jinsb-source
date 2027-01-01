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
function simulate({native=true,available=true}={}){
  const s={native,open:false,t:0,hook:{},log:[],reads:0,writes:[],shares:[],locked:false,
    timers:[],screen:[0,0,393,852],frames:[],returns:[],presented:null};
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
  const input={respondsToSelector_:()=>true,size:()=>[393,852],scale:()=>3,
    imageOrientation:()=>0,CGImage:()=>input};
  s.input=input;
  const scene={respondsToSelector_:()=>true,screen:()=>({isEqual_:()=>true}),activationState:()=>0};
  const source={colorSpace:()=>1,extent:()=>[0,0,1179,2556],
    imageByCroppingToRect_:rect=>({rect:Array.from(rect),respondsToSelector_:()=>false})};
  const context={PNGRepresentationOfImage_format_colorSpace_options_(crop,format){
    assert.equal(format,24);
    const [x,y,width,height]=crop.rect;
    return {length:()=>1,width,height,first:[x,2556-y-height],last:[x+width-1,2556-y-1]};
  }};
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
    SSScreenCapturer:{instancesRespondToSelector_:()=>available},
    _SSScreenCaptureResults:{instancesRespondToSelector_:()=>available},
    UIPasteboard:{generalPasteboard:()=>({hasImages:()=>true,
      image:()=>{s.reads++;return input},setData_forPasteboardType_:(png,format)=>s.writes.push({png,format})})},
    UIScreen:{mainScreen:()=>({bounds:()=>s.screen})},
    UIImage:{imageWithData_:data=>data},
    CIImage:{imageWithCGImage_:()=>source},
    CIContext:{contextWithOptions_:()=>context},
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
    onPrefs:cb=>s.change=cb,pref:key=>s[key],onSwitch:cb=>s.enable=cb,
    after:(sec,cb)=>timer(sec,cb),every:(sec,cb)=>timer(sec,cb,true),whenGone:noop,
    log:msg=>s.log.push(msg),Date:{now:()=>s.t}});
  s.request=()=>{
    let original=0;
    const result=s.hook.takeScreenshot({respondsToSelector_:()=>false},()=>{original++;return 57});
    assert.equal(result,57);assert.equal(original,1);
  };
  s.deliver=()=>assert.equal(s.hook.image({},()=>input),input);
  s.begin=()=>{s.request();s.deliver();s.tick(400)};
  s.action=action=>{s.title='Snip:2:'+action;s.tick(250)};
  return s;
}
{
  const s=simulate();
  s.deliver();s.tick(400);assert(!s.visible);
  s.request();s.deliver();
  assert.equal(s.hook['_environmentDescriptionFromImage:']({},()=>72,s.input),72);
  s.tick(440);assert(s.visible);
  assert.match(s.html,/const \[W,H\]=\[1179,2556\]/);
  assert.deepEqual(s.frames,[[0,0,393,852]]);
  assert.equal(s.reads,0);
  s.action('copy:31,75,318,133');
  const {png,format}=s.writes[0];
  assert.equal(format,'public.png');assert.deepEqual(png.first,[31,75]);assert.deepEqual(png.last,[348,207]);
  assert.deepEqual([png.width,png.height],[318,133]);
  s.tick(2000);assert.equal(s.writes.length,1);assert(!s.visible);
}
{
  const s=simulate();s.request();s.hook['_environmentDescriptionFromImage:']({},()=>42,s.input);s.tick(500);
  s.action('share:900,2400,279,156');
  assert.deepEqual(s.shares[0].last,[1178,2555]);assert.equal(s.writes.length,0);
  s.presented=null;s.tick(300);assert(!s.visible);
}
for(const mode of ['cancel','lock','disable','timeout','rotate','invalid']){
  const s=simulate();s.begin();
  if(mode==='cancel')s.action('cancel');
  if(mode==='lock')s.locked=true;
  if(mode==='disable')s.enable(false);
  if(mode==='timeout')s.tick(91000);
  if(mode==='rotate')s.screen=[0,0,852,393];
  if(mode==='invalid'){s.action('copy:0,0,1180,2556');assert.equal(s.returns.length,1);s.action('cancel')}
  s.tick(500);assert(!s.visible);assert(!s.writes.length&&!s.shares.length&&!s.reads);
}
{
  const s=simulate();s.request();s.tick(2200);s.deliver();s.tick(300);assert(!s.visible);
  s.locked=true;s.begin();assert(!s.visible);
  s.locked=false;s.request();s.deliver();s.enable(false);s.tick(400);assert(!s.visible);
  const off=simulate({native:false});off.begin();assert(!off.visible);
  const manual=simulate({available:false});manual.tick(3000);assert.equal(manual.reads,0);
  manual.open=true;manual.change();manual.tick(300);assert.equal(manual.reads,1);assert(manual.visible);
  manual.action('cancel');assert(!manual.visible);
}
console.log('PASS: original action, duplicate and late callbacks, exact pixels, share, copy, lock, rotation, timeout, cancel, invalid bounds and explicit manual import');
