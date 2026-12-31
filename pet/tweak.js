// Only attach to a Home Screen view. Never add a floating system window.
(() => {
  const page = __PAGE__;
  const libraries = __LIBS__;
  const version = __VERSION__;
  const zipLimit = 16 * 1024 * 1024;
  let enabled = false, timer = null, web = null, host = null, shown = false;
  let contentKey = '', lastFrame = '', reported = '', snoozeUntil = 0, nextCheck = 0;
  let pendingUntil = 0, lastTuning = '', failedKey = '', failure = '';
  let stopFeed=null;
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
  function position(parent) {
    const [left, top, w, h] = parent.bounds();
    const edges = safeCall(parent,'safeAreaInsets');
    const [t,l,b,r] = Array.isArray(edges) && edges.length === 4 ? edges : [0,0,0,0];
    const usableW = Math.max(1,w-l-r), usableH = Math.max(1,h-t-b);
    const width = Math.min(usableW,usableH*.75,Math.min(w,h)*bounded('size',36,15,80)/100);
    const height = width*4/3;
    const frame = [left+l+(usableW-width)*bounded('x',96,0,100)/100,
                   top+t+(usableH-height)*bounded('y',84,0,100)/100,width,height].map(Math.round);
    return {frame};
  }
  function target(){
    const soyo=pref('sourceMode')==='長崎爽世';
    const file=soyo?'soyo.zip':'anon.zip';
    const slot=Math.round(bounded('slot',1,1,20));
    // The two costume lists have different lengths. Preserve the saved slot
    // for the other character and use the first costume if it is unavailable.
    return {file,soyo,slot:slot>(soyo?14:15)?1:slot,watch:true,
            allSoyo:soyo && pref('soyoLines')==='全部台詞',
            fps:bounded('fps',20,10,30),zoom:bounded('zoom',100,60,240),
            focus:bounded('focus',25,0,100),volume:bounded('volume',60,0,100),
            reload:Number(pref('rescan'))===1};
  }
  function documents(){
    if (typeof __send !== 'function') throw Error('此版本不支援本機 ZIP');
    const folder = __send('~/Documents', 'stringByExpandingTildeInPath', []);
    if (!folder || !String(folder).endsWith('/Documents')) throw Error('找不到 jinsb 資料夾');
    return folder;
  }
  function fileInfo(path,dir=false){
    const url=cls('NSURL').fileURLWithPath_isDirectory_(path,dir);
    return cls('NSFileWrapper').alloc().initWithURL_options_error_(url,0,null);
  }
  function readZip(name) {
    const folder=documents();
    report('zip-folder');
    const sub=folder+'/live2d';
    const directory=fileInfo(sub,true);
    const dirs=directory && directory.isDirectory() && !directory.isSymbolicLink() ? [sub,folder] : [folder];
    let path='';
    for(const dir of dirs){
      const info=fileInfo(dir+'/'+name);
      if(info && info.isRegularFile() && !info.isSymbolicLink()){
        path=dir+'/'+name;
        break;
      }
    }
    if (!path)
      throw Error('請確認 ZIP 位於「我的 iPhone」的 jinsb/live2d 資料夾');
    report('zip-file');
    const handle = cls('NSFileHandle').fileHandleForReadingAtPath_(path);
    if (!handle) throw Error('無法開啟 ZIP，請確認檔案已下載到手機');
    try {
      report('zip-handle');
      // Read and base64-encode in 192 KiB chunks (a multiple of 3, so the
      // pieces join cleanly). Converting one huge NSString through the
      // bridge overflows the JS stack, and NSData cannot cross at all.
      const parts = [];
      let count = 0;
      for (;;) {
        const chunk = handle.readDataUpToLength_error_(196608,null);
        const n = chunk ? Number(chunk.length()) : 0;
        if (!Number.isInteger(n) || n <= 0) break;
        count += n;
        if (count > zipLimit) throw Error('ZIP 必須小於或等於 16 MB');
        parts.push(String(chunk.base64EncodedStringWithOptions_(0)));
        if (n < 196608) break;
      }
      if (count <= 0) throw Error('ZIP 空白或無法讀取');
      return { b64: parts.join(''), count };
    } finally {
      handle.closeAndReturnError_(null);
    }
  }
  function html(data) {
    const {file,...config}=data;
    config.zipBytes=0;
    config.pendingZip=!!file;
    const vars = JSON.stringify(config).replace(/</g,'\\u003c');
    return page.replaceAll('__ORIGIN__', () => '')
      .replace('__LIBRARIES__', () => JSON.stringify(libraries))
      .replace('__OPTIONS__', () => vars);
  }
  function cancelFeed(){
    if(typeof stopFeed==='function') stopFeed();
    stopFeed=null;
  }
  function load(data) {
    if (!data.file) {
      web.loadHTMLString_baseURL_(html(data),null);
      return;
    }
    const base=cls('NSURL').URLWithString_('about:blank');
    web.loadHTMLString_baseURL_(html(data),base);
    report('zip-open');
    const zip = readZip(data.file);
    const count = zip.count;
    report('zip-read ' + count + ' bytes');
    const payload = zip.b64;
    const expected = 4 * Math.ceil(count / 3);
    if (payload.length !== expected) throw Error('zip-encode');
    report('zip-encoded');
    let offset = 0, wait = 30;
    const feed = () => {
      try {
        if (wait > 0) { wait--; return; }
        if (offset >= payload.length) {
          cancelFeed();
          web.evaluateJavaScript_completionHandler_('window.petZipDone && window.petZipDone()', null);
          report('zip-sent');
          return;
        }
        const chunk = payload.slice(offset, offset + 262144);
        offset += chunk.length;
        web.evaluateJavaScript_completionHandler_(
          'window.petZipChunk && window.petZipChunk("' + chunk + '",'+count+')', null);
      } catch (e) {
        cancelFeed();
        report('zip-feed ' + (e && e.message || e));
      }
    };
    stopFeed = every(0.1, feed);
  }
  function visibility(flag) {
    if (!web) return;
    if (shown !== flag) web.setHidden_(!flag);
    shown = flag;
    try { web.evaluateJavaScript_completionHandler_(flag ?
      'window.petVisible && window.petVisible(true)' : 'window.petVisible && window.petVisible(false)', null); }
    catch (_) {}
  }
  function hide() {
    if (shown) visibility(false);
  }
  function release() {
    cancelFeed();
    if (web) {
      try { visibility(false); } catch (_) {}
      try { web.stopLoading(); } catch (_) {}
      try { web.removeFromSuperview(); } catch (_) {}
      try { web.loadHTMLString_baseURL_('<title>Stopped</title>', null); } catch (_) {}
    }
    web = host = null;
    lastFrame = contentKey = lastTuning = '';
    shown = false;
  }
  function create(frame) {
    const wk = cls('WKWebView'), cfg = cls('WKWebViewConfiguration');
    if (!wk || !cfg) throw Error('目前無可用的 WKWebView');
    const conf = cfg.alloc().init();
    const store = cls('WKWebsiteDataStore');
    if (store) conf.setWebsiteDataStore_(store.nonPersistentDataStore());
    const v = wk.alloc().initWithFrame_configuration_(frame, conf);
    if (!v) throw Error('無法建立 WebKit 視圖');
    const clear = cls('UIColor').clearColor();
    v.setHidden_(true);
    v.setUserInteractionEnabled_(true);
    v.setAccessibilityElementsHidden_(true);
    v.setOpaque_(false);
    v.setBackgroundColor_(clear);
    if (v.respondsToSelector_('setUnderPageBackgroundColor:')) v.setUnderPageBackgroundColor_(clear);
    const scroll = v.scrollView();
    scroll.setBackgroundColor_(clear);
    scroll.setScrollEnabled_(false);
    scroll.setBounces_(false);
    whenGone(v,'setHidden:',1);
    return v;
  }
  function update(starting = false) {
    if (!enabled || Date.now() < snoozeUntil) return;
    try {
      if (away()) { hide(); return; }
      if (!usable(host)) {
        const candidate = findHost();
        if (!candidate) { hide(); report('等待主畫面'); return; }
        host = candidate;
        if (web) web.removeFromSuperview();
        lastFrame = '';
      }
      if (Date.now() < pendingUntil) return;
      const settings=target();
      const {fps,zoom,focus,volume,...source} = settings;
      const key = JSON.stringify(source);
      const tuning = JSON.stringify({fps,zoom,focus,volume});
      const changed = contentKey !== key;
      const {frame}=position(host);
      if (!web) web = create(frame);
      if (frame.join('/')!==lastFrame) {
        web.setFrame_(frame);
        lastFrame=frame.join('/');
      }
      if (!web.superview()) host.addSubview_(web);
      if (starting === true && settings.file) {
        report(version + ' · ZIP queued');
        return;
      }
      if (changed) {
        cancelFeed();
        if (failedKey !== key) { failedKey = ''; failure = ''; }
        try {
          if (failedKey === key) throw Error(failure);
          load(settings);
        } catch (e) {
          failedKey = key;
          failure = String(e.message || 'zip-load').slice(0,100);
          report('回到預覽小貓 · ' + failure);
          web.loadHTMLString_baseURL_(html({watch:true,loadProblem:true,soyo:settings.soyo}), null);
        }
        contentKey = key;
        lastTuning = tuning;
        nextCheck = 0;
      } else if (lastTuning !== tuning && failedKey !== key) {
        web.evaluateJavaScript_completionHandler_('window.petTune && window.petTune('+tuning+')',null);
        lastTuning = tuning;
      }
      if (!shown || Date.now() >= nextCheck) {
        visibility(true);
        const title=changed?null:safeCall(web,'title');
        if (!failedKey && typeof title === 'string' && title.startsWith('Pet:')) report(title);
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
      failedKey = failure = '';
      report(version + ' · ready');
      update(true);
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
