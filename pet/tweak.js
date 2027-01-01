// Only attach to a Home Screen view. Never add a floating system window.
(() => {
  const page = __PAGE__;
  const libraries = __LIBS__;
  const version = __VERSION__;
  let enabled = false, timer = null, web = null, host = null, shown = false;
  let contentKey = '', lastFrame = '', reported = '', snoozeUntil = 0, nextCheck = 0;
  let pendingUntil=0, lastTuning='', touchView=null;
  const bounded = (key, def, lo, hi) => {
    const raw = pref(key) ?? def; const v = Number(raw) || parseInt(String(raw).replace(/[^0-9]/g,''),10);
    return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def;
  };
  function report(text) {
    if (reported !== text) log('Live2D Pet: ' + text);
    reported = text;
  }
  function safeCall(obj, selector) {
    try { if (obj && obj.respondsToSelector_(selector)) return obj.call(selector); }
    catch (_) {}
    return null;
  }
  function away() {
    const lock = safeCall(cls('SBLockScreenManager'), 'sharedInstance');
    if (safeCall(lock, 'isUILocked')) return true;
    const cover = safeCall(cls('SBCoverSheetPresentationManager'), 'sharedInstance');
    if (safeCall(cover, 'isPresented')) return true;
    const spring = safeCall(cls('UIApplication'), 'sharedApplication');
    return !!safeCall(spring, '_accessibilityFrontMostApplication');
  }
  function usable(v) {
    if (!v || v.isHidden() || v.alpha() < 0.05) return false;
    const win = v.window();
    if (!win || win.isHidden() || win.alpha() < 0.05) return false;
    const bounds = v.bounds();
    return bounds[2] > 120 && bounds[3] > 160;
  }
  function findHost() {
    for (const name of ['SBRootFolderView', 'SBIconContentView']) {
      for (const candidate of views(name)) if (usable(candidate)) return candidate;
    }
    return null;
  }
  function position(parent,duo) {
    const [left, top, w, h] = parent.bounds();
    const edges = safeCall(parent,'safeAreaInsets');
    const [t,l,b,r] = Array.isArray(edges) && edges.length === 4 ? edges : [0,0,0,0];
    const usableW = Math.max(1,w-l-r), usableH = Math.max(1,h-t-b);
    const width = Math.min(usableW,usableH*.75,Math.min(w,h)*bounded('size',36,15,80)/100);
    const height = width*4/3;
    const frame = [left+l+(usableW-width)*bounded('x',96,0,100)/100,
                   top+t+(usableH-height)*bounded('y',84,0,100)/100,width,height].map(Math.round);
    const minX=Math.round(left+l),maxX=Math.round(left+l+usableW);
    const [x,,px,py]=frame;
    const fromLeft=x-minX>=maxX-x-px;
    // One fixed viewport for both modes. The parent only accepts touches
    // over the resident, even while its child draws beyond that rectangle.
    const span=duo?Math.min(maxX-minX,2*px):px;
    const origin=duo?Math.max(minX,Math.min(maxX-span,fromLeft?x-px:x)):x;
    return {frame,stage:[origin-x,0,span,py],space:{fromLeft,home:x-origin,width:px,span}};
  }
  function target(){
    const soyo=String(pref('sourceMode')).startsWith('長崎爽世');
    const language=({'English':'en','日本語':'ja'})[pref('language')]||'zh-Hant';
    const file=soyo?'soyo.zip':'anon.zip';
    const slot=Math.round(bounded('slot',1,1,20));
    const guestSlot=Math.round(bounded('guestSlot',slot,1,15));
    const preload=Number(pref(soyo?'preloadAnon':'preloadSoyo')??1)===1;
    // The two costume lists have different lengths. Preserve the saved slot
    // for the other character and use the first costume if it is unavailable.
    return {file,soyo,slot:slot>(soyo?14:15)?1:slot,watch:true,
            guest:preload?{file:soyo?'anon.zip':'soyo.zip',slot:guestSlot>(soyo?15:14)?1:guestSlot}:null,
            chance:bounded('duoChance',30,0,100),
            duoSpacing:bounded('duoSpacing',62,35,100),
            custom:String(pref('duoScript')).startsWith('自訂劇本'),
            language,
            fps:bounded('fps',20,10,30),zoom:bounded('zoom',100,60,240),
            focus:bounded('focus',25,0,100),volume:bounded('volume',60,0,100)};
  }
  function html(data) {
    const vars=JSON.stringify(data).replace(/</g,'\\u003c');
    return page.replace('__LIBRARIES__',()=>JSON.stringify(libraries))
      .replace('__OPTIONS__',()=>vars);
  }
  function visibility(flag) {
    if (!web) return;
    if (shown !== flag) touchView.setHidden_(!flag);
    shown = flag;
    try { web.evaluateJavaScript_completionHandler_(flag ?
      'window.petVisible && window.petVisible(true)' : 'window.petVisible && window.petVisible(false)', null); }
    catch (_) {}
  }
  function hide() {
    if (shown) visibility(false);
  }
  function release() {
    if (web) {
      try { visibility(false); } catch (_) {}
      try { web.stopLoading(); } catch (_) {}
      try { web.removeFromSuperview(); } catch (_) {}
      try { web.loadHTMLString_baseURL_('<title>Stopped</title>', null); } catch (_) {}
    }
    if(touchView) touchView.removeFromSuperview();
    web = touchView = host = null;
    lastFrame = contentKey = lastTuning = '';
    shown = false;
  }
  function create(frame,stage) {
    const wk = cls('WKWebView'), cfg = cls('WKWebViewConfiguration');
    if (!wk || !cfg) throw Error('目前無可用的 WKWebView');
    const conf = cfg.alloc().init();
    // Keep WKWebViewConfiguration's default persistent website data store.
    const v = wk.alloc().initWithFrame_configuration_(stage, conf);
    if (!v) throw Error('無法建立 WebKit 視圖');
    const clear = cls('UIColor').clearColor();
    touchView=cls('UIView').alloc().initWithFrame_(frame);
    touchView.setBackgroundColor_(clear);
    touchView.setClipsToBounds_(false);
    touchView.setHidden_(true);
    v.setUserInteractionEnabled_(true);
    v.setAccessibilityElementsHidden_(true);
    v.setOpaque_(false);
    v.setBackgroundColor_(clear);
    if (v.respondsToSelector_('setUnderPageBackgroundColor:')) v.setUnderPageBackgroundColor_(clear);
    const scroll = v.scrollView();
    scroll.setBackgroundColor_(clear);
    scroll.setScrollEnabled_(false);
    scroll.setBounces_(false);
    touchView.addSubview_(v);
    whenGone(touchView,'setHidden:',1);
    return v;
  }
  function update() {
    if (!enabled || Date.now() < snoozeUntil) return;
    try {
      if (away()) { hide(); return; }
      if (!usable(host)) {
        const candidate = findHost();
        if (!candidate) { hide(); report('等待主畫面'); return; }
        host = candidate;
        if (touchView) touchView.removeFromSuperview();
        lastFrame = '';
      }
      if (Date.now() < pendingUntil) return;
      const settings=target();
      const {fps,zoom,focus,volume,chance,duoSpacing,custom,language,...source} = settings;
      const key = JSON.stringify(source);
      const {frame,stage,space}=position(host,!!settings.guest);
      const tuning = JSON.stringify({fps,zoom,focus,volume,chance,duoSpacing,custom,language,space});
      const changed = contentKey !== key;
      const geometry=frame.concat(stage).join('/');
      if (!web) web = create(frame,stage);
      else if (geometry!==lastFrame) {
        touchView.setFrame_(frame);
        web.setFrame_(stage);
      }
      lastFrame=geometry;
      if (!touchView.superview()) host.addSubview_(touchView);
      if (changed) {
        report(version+' · GitHub '+settings.file);
        // The base URL gives our inline page a stable, isolated storage origin.
        // This reserved host is never requested from the network.
        const origin=cls('NSURL').URLWithString_('https://ting-live2d.invalid/');
        web.loadHTMLString_baseURL_(html({...settings,space}),origin);
        contentKey = key;
        lastTuning = tuning;
        nextCheck = 0;
      } else if (lastTuning !== tuning) {
        web.evaluateJavaScript_completionHandler_('window.petTune && window.petTune('+tuning+')',null);
        lastTuning = tuning;
      }
      if (!shown || Date.now() >= nextCheck) {
        visibility(true);
        const title=changed?null:safeCall(web,'title');
        if(title==='Pet:retry') contentKey='';
        else if (typeof title === 'string' && title.startsWith('Pet:')) report(title);
        nextCheck = Date.now() + 3000;
      }
    } catch (e) {
      release();
      report(String(e.message || '主畫面載入失敗').slice(0,100));
      snoozeUntil = Date.now() + 10000;
    }
  }
  function switchPet(on) {
    if (enabled === !!on) return;
    enabled = !!on;
    if (enabled) {
      snoozeUntil = pendingUntil = 0;
      report(version + ' · ready');
      update();
      timer = every(0.75, () => update());
    } else {
      if (typeof timer === 'function') timer();
      timer = null;
      release();
    }
  }
  onSwitch(switchPet);
  onPrefs(() => {
    snoozeUntil = 0;
    pendingUntil = Date.now() + 400;
  });
  switchPet(true);
})();
