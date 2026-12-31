// Only attach to a Home Screen view. Never add a floating system window.
(() => {
  const page = __PAGE__;
  const libraries = __LIBS__;
  let enabled = false, timer = null, web = null, host = null, shown = false;
  let contentKey = '', lastFrame = '', reported = '', snoozeUntil = 0, nextCheck = 0;
  const bounded = (key, def, lo, hi) => {
    const v = Number(pref(key) ?? def);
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
    const width = Math.min(usableW, usableH * 0.75, Math.min(w,h)*bounded('size',36,15,80)/100);
    const height = width * 4/3;
    return [left+l+(usableW-width)*bounded('x',96,0,100)/100,
            top+t+(usableH-height)*bounded('y',84,0,100)/100,width,height].map(Math.round);
  }
  function target() {
    const file = String(pref('file') || '').trim();
    if (file && (!/^[^\/\\:\x00-\x1f]+\.zip$/i.test(file) || file.startsWith('.')))
      throw Error('只接受 jinsb 資料夾內的 ZIP 檔名');
    const url = file ? '' : String(pref('model') || '').trim();
    let origin = '';
    if (url) {
      const m = /^(https:\/\/[a-z0-9.-]+(?::[0-9]{1,5})?)\/[^\s<>"'\\#?]+\.json(?:\?[^\s<>"'\\#]*)?$/i.exec(url);
      if (!m) throw Error('請使用 HTTPS 模型 JSON 網址');
      origin = m[1];
    }
    return {url,origin,file,slot:Math.round(bounded('slot',1,1,32)),watch:true,
            fps:bounded('fps',20,10,30),zoom:bounded('zoom',100,60,240),
            focus:bounded('focus',25,0,100),reload:!!pref('reload')};
  }
  // Only the chosen ZIP in jinsb's own Documents directory, never a URL or a subpath.
  function readZip(name) {
    if (typeof __send !== 'function') throw Error('此版本不支援本機 ZIP，請改用 HTTPS 模型網址');
    const folder = __send('~/Documents', 'stringByExpandingTildeInPath', []);
    if (!folder || !String(folder).endsWith('/Documents')) throw Error('找不到 jinsb 資料夾');
    const path = folder + '/' + name;
    const attrs = cls('NSFileManager').defaultManager().attributesOfItemAtPath_error_(path,null);
    if (!attrs || attrs.NSFileType !== 'NSFileTypeRegular') throw Error('請確認 ZIP 位於「我的 iPhone」的 jinsb 資料夾');
    if (!(Number(attrs.NSFileSize)>0 && Number(attrs.NSFileSize)<=16777216)) throw Error('ZIP 必須小於或等於 16 MB');
    const data = cls('NSData').dataWithContentsOfFile_(path);
    if (!data) throw Error('無法讀取 ZIP，請確認檔案已下載到手機');
    return data.base64EncodedStringWithOptions_(0);
  }
  function html(data) {
    const {file,...config}=data;
    if (file) config.zip=readZip(file);
    const vars = JSON.stringify(config).replace(/</g,'\\u003c');
    return page.replaceAll('__ORIGIN__', () => data.origin)
      .replace('__LIBRARIES__', () => JSON.stringify(libraries))
      .replace('__OPTIONS__', () => vars);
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
    if (web) {
      try { visibility(false); } catch (_) {}
      try { web.stopLoading(); } catch (_) {}
      try { web.removeFromSuperview(); } catch (_) {}
      try { web.loadHTMLString_baseURL_('<title>Stopped</title>', null); } catch (_) {}
    }
    web = host = null;
    lastFrame = contentKey = '';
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
    v.setUserInteractionEnabled_(false);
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
  function update() {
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
      const settings = target(), key = JSON.stringify(settings);
      const frame = position(host);
      if (!web) web = create(frame);
      if (frame.join('/') !== lastFrame) {
        web.setFrame_(frame);
        lastFrame = frame.join('/');
      }
      if (!web.superview()) host.addSubview_(web);
      if (contentKey !== key) {
        web.loadHTMLString_baseURL_(html(settings),null);
        contentKey = key;
        nextCheck = 0;
      }
      if (!shown || Date.now() >= nextCheck) {
        visibility(true);
        const title = safeCall(web,'title');
        if (typeof title === 'string' && title.startsWith('Pet:')) report(title);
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
      snoozeUntil = 0;
      update();
      timer = every(0.75, update);
    } else {
      if (typeof timer === 'function') timer();
      timer = null;
      release();
    }
  }
  onSwitch(switchPet);
  onPrefs(() => { snoozeUntil = 0; update(); });
  switchPet(true);
})();
