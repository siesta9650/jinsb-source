// The toolbar is always excluded. The overlay preference applies only to stitched pages.
// Each press of Start or Add requests one capture.
const scrollHTML=__SCROLL_HTML__;
const scrollBytes=32*1024*1024;
function scrollFrame(frame) {
  const [,,w,h]=frame;
  const width=Math.min(w-24,356);
  return [Math.floor((w-width)/2),h-96-(h>w?46:26),width,96];
}
function startScroll(editorSession=null) {
  const screenFrame=screen.bounds();
  if (editorSession && (screenFrame.join()!==editorSession.origin || !captureAllowed())) {
    resume(editorSession,'無法啟動長截圖');return;
  }
  const open=()=>{
    try {
      if (!enabled || locked()) return;
      english=wantsEnglish();
      const frame=scrollFrame(screenFrame);
      const s=createWindow(frame,Infinity,'scroll');
      const config=cls('WKWebViewConfiguration').alloc().init();
      const store=cls('WKWebsiteDataStore');
      if (store) config.setWebsiteDataStore_(store.nonPersistentDataStore());
      const web=cls('WKWebView').alloc().initWithFrame_configuration_([0,0,frame[2],frame[3]],config);
      // Direct entry has no initial screenshot. Size the stitch from the first
      // clean image after Start, including on devices with display zoom.
      s.roll={web,app:null,screenFrame,direct:!editorSession,width:0,height:0,total:0,seq:0,serial:0,
        bytes:0,started:now(),pages:[],maxHeight:0};
      web.setOpaque_(false);
      web.setBackgroundColor_(clear());
      optional(web,'setUnderPageBackgroundColor:',clear());
      const scroll=web.scrollView();
      scroll.setBackgroundColor_(clear());scroll.setContentInsetAdjustmentBehavior_(2);
      scroll.setScrollEnabled_(false);scroll.setBounces_(false);
      s.root.view().addSubview_(web);
      const html=scrollHTML.replace('__DIRECT__',editorSession?'no':'yes');
      web.loadHTMLString_baseURL_(english?html.replace('lang="zh-Hant"','lang="en"'):html,null);
      s.win.setHidden_(false);
      log('Snip · 長截圖等待選擇起點');
    } catch (_) { fail('無法啟動長截圖'); }
  };
  if (editorSession) dismiss(editorSession,open);
  else open();
}
function currentScroll(s) {
  if (session!==s || !s.roll) return false;
  if (!enabled || locked()) { close();return false; }
  if (s.roll.screenFrame.join()!==screen.bounds().join() ||
      (s.roll.app && scrollApp()!==s.roll.app)) {
    fail('畫面已變更，已取消長截圖');return false;
  }
  return true;
}
function scrollLimit(r) {
  return r.pages.length>=10 || r.total+Math.floor(r.height*.018)>r.maxHeight || !!r.limit;
}
function scrollState(s,key) {
  if (session!==s || !s.roll) return;
  const r=s.roll;
  const maxed=scrollLimit(r);
  if (key==='ready' && maxed) key='limit';
  if (!['busy','starting','finish'].includes(key)) r.pending=null;
  if (!r.pages.length && !r.pending) r.app=null;
  r.web.evaluateJavaScript_completionHandler_('window.scrollState('+
    [r.pages.length,r.total,JSON.stringify(key),maxed].join(',')+')',null);
}
function scrollPNG(image,width,height) {
  let data=null;
  try { data=drawBitmap({bitmap:image},[0,0,width,height],width,height,1,null,true); } catch (_) {}
  if (!data) {
    const ci=imageSource(image,true)?.source;
    if (!ci) throw Error();
    const [x,y,w,h]=ci.extent(),kx=width/w,ky=height/h;
    const layer=ci.imageByApplyingTransform_([kx,0,0,ky,-x*kx,-y*ky]);
    const context=cls('CIContext');
    const color=optional(context,'defaultRGBColorSpace') || cls('CIColor').colorWithRed_green_blue_alpha_(0,0,0,1).colorSpace();
    data=context.contextWithOptions_(null).PNGRepresentationOfImage_format_colorSpace_options_(
      layer.imageByCroppingToRect_([0,0,width,height]),24,color,{});
  }
  if (!data || !data.length()) throw Error();
  return data;
}
function scrollProbe(page,height) {
  if (page.probe) return page.probe;
  const data=scrollPNG(page.image,64,height);
  if (data.length()>2*1024*1024) throw Error();
  const probe=data.base64EncodedStringWithOptions_(0);
  if (!probe) throw Error();
  return page.probe=probe;
}
// PullOver uses a screen-sized pass-through window even when only its edge
// handle is visible. Confirm the name or the handle inside its slider. Other
// system windows also use this class and must remain visible.
function isPullOver(win,level) {
  if (level!==1999) return false;
  if (optional(win,'debugName')==='PullOver') return true;
  const views=optional(win,'subviews');
  return Array.isArray(views) && views.some(view=>{
    const children=optional(view,'subviews');
    return Array.isArray(children) && children.some(v=>optional(v,'accessibilityLabel')==='PullOver');
  });
}
function scrollOverlay(win,s,plain,pass) {
  if (!win || win===s.win || optional(win,'isEqual:',s.win)) return false;
  const plainWindow=optional(win,'isMemberOfClass:',plain);
  if (!plainWindow && !(pass && optional(win,'isKindOfClass:',pass))) return false;
  const level=Number(optional(win,'windowLevel'));
  if (!(level>=1000) || optional(win,'isHidden') || optional(win,'isKeyWindow')) return false;
  const display=optional(win,'screen') || optional(optional(win,'windowScene'),'screen');
  if (!optional(display,'isEqual:',screen)) return false;
  if (!plainWindow) return isPullOver(win,level);

  // Limit generic matches to clear, raised UIWindows with a plain or absent
  // controller and either a compact frame or disabled interaction (NetHUD).
  const controller=optional(win,'rootViewController');
  if (controller && (!optional(controller,'isMemberOfClass:',cls('UIViewController')) ||
      optional(controller,'presentedViewController'))) return false;
  const color=optional(win,'backgroundColor');
  if (color && !optional(color,'isEqual:',clear())) return false;
  const interactive=optional(win,'isUserInteractionEnabled');
  if (interactive!=null && !interactive) return true;
  const frame=optional(win,'frame'),[,,w,h]=s.roll.screenFrame;
  return Array.isArray(frame) && frame[2]>0 && frame[3]>0 && frame[2]*frame[3]<w*h*.45;
}
function suppressScrollOverlays(s,pending) {
  const plain=cls('UIWindow'),pass=cls('SBFTouchPassThroughWindow');
  const visible=optional(plain,'allWindowsIncludingInternalWindows:onlyVisibleWindows:',true,true);
  const app=cls('UIApplication').sharedApplication();
  const embedded=optional(optional(app,'windowSceneManager'),'embeddedDisplayWindowScene');
  const local=optional(embedded,'windows') || optional(optional(s.win,'windowScene'),'windows');
  const windows=new Set([...(Array.isArray(visible)?visible:[]),...(Array.isArray(local)?local:[])]);
  const saved=pending.overlays=[];
  for (const win of windows) {
    if (!scrollOverlay(win,s,plain,pass)) continue;
    const alpha=optional(win,'alpha');
    if (!(alpha>0 && alpha<=1)) continue;
    // Leave isHidden untouched. HUDs can automatically unhide themselves,
    // and a plugin may legitimately hide its own window during the capture.
    saved.push({win,alpha});
    win.setAlpha_(0);
  }
  if (saved.length) log('Snip · 長截圖暫隱懸浮視窗 '+saved.length);
}
function restoreScrollOverlays(pending) {
  if (!pending?.overlays) return;
  const saved=pending.overlays;
  pending.overlays=null;
  for (const {win,alpha} of saved) {
    if (optional(win,'alpha')===0) optional(win,'setAlpha:',alpha);
  }
}
function hideScrollOverlays(first) {
  switch (pref('scrollOverlays')) {
    case '不隱藏 / Always show': return false;
    case '全部隱藏 / Always hide': return true;
    // Existing installs may not yet have a stored preference.
    default: return !first;
  }
}
function nextPage(s,mode='add') {
  const r=s.roll;
  if (scrollLimit(r)) { scrollState(s,'limit');return; }
  const first=!r.pages.length;
  const requested=now();
  if (first) {
    log('Snip · 長截圖開始');
    r.app=scrollApp();
  }
  const id=first?0:++r.serial;
  const pending=r.pending={id};
  scrollState(s,first?'starting':'busy');
  if (mode==='add' && hideScrollOverlays(first)) {
    try { suppressScrollOverlays(s,pending); }
    catch (_) {
      restoreScrollOverlays(pending);
      log('Snip · 長截圖暫隱懸浮視窗失敗');
      scrollState(s,'retry');return;
    }
  }
  const hiddenAt=now();
  pending.deadline=hiddenAt+850;
  s.win.setHidden_(true);
  after(.14,()=>{
    if (session!==s || s.roll?.pending!==pending) return;
    let image;
    try {
      // Only the clean capture belongs in the hidden interval. In particular,
      // restore the controls before encoding or comparing the images.
      try {
        if (now()>pending.deadline) { scrollState(s,'retry');return; }
        if (!currentScroll(s)) return;
        if (!captureAllowed()) { scrollState(s,'denied');return; }
        // A plugin that has just refreshed can undo the fade. Keep the
        // previous pages and let the user retry instead of baking it in.
        if (pending.overlays?.some(({win})=>optional(win,'alpha')>0 && !optional(win,'isHidden'))) {
          scrollState(s,'retry');return;
        }
        image=snapshot();
      } finally {
        restoreScrollOverlays(pending);
        if (session===s) s.win.setHidden_(false);
      }
      if (!currentScroll(s)) return;
      if (first && (mode==='region'||mode==='full')) {
        edit(image,false,mode==='full');return;
      }
      const size=image.size().map(v=>Math.round(v*image.scale()));
      if (first) {
        if (size.length!==2 || !size.every(v=>Number.isInteger(v)&&v>0)) throw Error();
        [r.width,r.height]=size;
        r.maxHeight=Math.min(15500,Math.floor(15000000/r.width));
        r.scale=image.scale();r.total=r.height;
        r.pages.push({image,delta:0,cut:0});
        r.pending=null;
        log('Snip · 已擷取長截圖起點 '+size.join('×')+' · 前景 '+Number(!!r.app)+
          ' · 準備 '+(hiddenAt-requested)+' ms · 工具列恢復 '+(now()-hiddenAt)+' ms');
        scrollState(s,'ready');
        return;
      }
      if (size[0]!==r.width || size[1]!==r.height) { scrollState(s,'retry');return; }
      const previous=r.pages[r.pages.length-1];
      const page={image};
      r.pending.page=page;
      pending.deadline=now()+5500;
      const a=scrollProbe(previous,r.height),b=scrollProbe(page,r.height);
      r.web.evaluateJavaScript_completionHandler_('window.comparePages('+
        [id,r.height,JSON.stringify(a),JSON.stringify(b)].join(',')+')',null);
    } catch (_) {
      if (first && !r.pages.length) r.app=null;
      log('Snip · 接圖取樣失敗');scrollState(s,'retry');
    }
  });
}
function appendPage(s,id,result) {
  const r=s.roll, pending=r.pending;
  if (!pending || pending.id!==id || !pending.page) return;
  if (['same','ambiguous','overlap','retry'].includes(result)) {
    log('Snip · 接圖保留原進度 '+result);
    scrollState(s,result);return;
  }
  const [delta,cut]=result.split(',').map(Number);
  const prior=r.pages[r.pages.length-1];
  if (!Number.isSafeInteger(delta) || !Number.isSafeInteger(cut) ||
      delta<=0 || delta>r.height*.85 || cut<1 || cut+delta>=r.height || cut+delta<=prior.cut) {
    scrollState(s,'overlap');return;
  }
  if (r.total+delta>r.maxHeight) { r.limit=true;scrollState(s,'limit');return; }
  try {
    // Store older pages as lossless data in memory. Keep a single uncompressed
    // page while scrolling, plus the candidate only until it is accepted.
    if (!prior.data) {
      const data=scrollPNG(prior.image,r.width,r.height);
      if (r.bytes+data.length()>scrollBytes) { r.limit=true;scrollState(s,'limit');return; }
      r.bytes+=data.length();prior.data=data;
    }
    prior.image=null;
    r.pages.push({...pending.page,delta,cut});
    r.total+=delta;
    log('Snip · 接圖 '+r.pages.length+' 張 +'+delta+' px → '+r.total);
    scrollState(s,'ready');
  } catch (_) { scrollState(s,'retry'); }
}
function undoPage(s) {
  const r=s.roll;
  if (r.pages.length<2) { scrollState(s,'ready');return; }
  const page=r.pages.pop();
  if (page.data)r.bytes-=page.data.length();
  r.total-=page.delta;
  r.limit=false;
  scrollState(s,'undo');
}
// cut is the first visible row of this page. The previous page ends at
// cut + delta. Core Image uses bottom-up coordinates. Each pixel is included
// once and only the original full-resolution pages enter the final render.
function stitch(r) {
  if (r.pages.length===1 && r.pages[0].image) return r.pages[0].image;
  const {width:w,height:h,total}=r;
  if (total>r.maxHeight || total<h) throw Error();
  const ci=cls('CIImage');
  let result=null,remaining=total;
  for (let i=0;i<r.pages.length;i++){
    const page=r.pages[i],next=r.pages[i+1];
    const end=next?next.cut+next.delta:h,len=end-page.cut;
    const source=page.data?ci.imageWithData_(page.data):ci.imageWithCGImage_(page.image.CGImage());
    if (!source || source.extent().join()!==[0,0,w,h].join() || len<=0 || len>remaining) throw Error();
    remaining-=len;
    const y=h-end;
    const band=source.imageByCroppingToRect_([0,y,w,len])
      .imageByApplyingTransform_([1,0,0,1,0,remaining-y]);
    result=result?band.imageByCompositingOverImage_(result):band;
  }
  if (remaining!==0 || result.extent().join()!==[0,0,w,total].join()) throw Error();
  const rect=[0,0,w,total];
  let image=null;
  try { image=drawBitmap({source:result},rect,w,total,r.scale,null); } catch (_) {}
  if (!image) image=encodeCrop(result,rect,r.scale,false,null).image;
  if (image.size().map(v=>Math.round(v*image.scale())).join()!==[w,total].join()) throw Error();
  return image;
}
function finishScroll(s) {
  const r=s.roll;
  const pending=r.pending={finishing:true,deadline:now()+6000};
  scrollState(s,'finish');
  after(.04,()=>{
    if (r.pending!==pending || !currentScroll(s)) return;
    try {
      const image=stitch(r);
      if (!currentScroll(s)) return;
      log('Snip · 長截圖預覽 '+r.width+'×'+r.total);
      edit(image,true);
    } catch (_) {
      log('Snip · 長截圖合成失敗，保留進度');
      if (session===s) scrollState(s,'finishFailed'); else fail('無法啟動長截圖');
    }
  });
}
function checkScroll(s) {
  const r=s.roll;
  if (r.screenFrame.join()!==screen.bounds().join()) { fail('畫面已變更，已取消長截圖');return; }
  if (!r.ready && now()-r.started>6000) { fail('無法啟動長截圖');return; }
  if (r.pending && now()>r.pending.deadline) {
    restoreScrollOverlays(r.pending);
    s.win.setHidden_(false);
    log('Snip · 長截圖逾時，已恢復工具列');
    optional(r.web,'evaluateJavaScript:completionHandler:','window.clearJob()',null);
    scrollState(s,r.pending.finishing?'finishFailed':'retry');
  }
  const title=r.web.title()||'';
  const cmd=/^Scroll:(\d+):(ready|cancel|region|full|add|undo|done|join:(\d+):(\d+,\d+|same|ambiguous|overlap|retry))$/.exec(title);
  if (!cmd || +cmd[1]<=r.seq) return;
  r.seq=+cmd[1];
  const op=cmd[2];
  if (op==='cancel') { close();return; }
  if (!currentScroll(s)) return;
  if (op==='ready' && !r.ready) { r.ready=true;scrollState(s,'position');return; }
  if (!r.ready) return;
  if (cmd[3]) { appendPage(s,+cmd[3],cmd[4]);return; }
  if (r.pending) return;
  if (op==='add') { nextPage(s);return; }
  if (r.direct && !r.pages.length && (op==='region'||op==='full')) { nextPage(s,op);return; }
  if (!r.pages.length) return;
  if (op==='undo') undoPage(s);
  if (op==='done') finishScroll(s);
}
