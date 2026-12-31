// Only attach to a Home Screen view. Never add a floating system window.
(() => {
  const page = __PAGE__;
  const libraries = __LIBS__;
  const version = __VERSION__;
  const zipLimit = 16 * 1024 * 1024;
  let enabled = false, timer = null, web = null, host = null, shown = false;
  let contentKey = '', lastFrame = '', reported = '', snoozeUntil = 0, nextCheck = 0;
  let pendingUntil = 0, lastTuning = '', failedKey = '', failure = '';
  let allowedFile = '', reloadState = false;
  const selectedFile = () => String(pref('file') || '').trim();
  const switchOn = key => Number(pref(key)) === 1;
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
  function position(parent, speaking) {
    const [left, top, w, h] = parent.bounds();
    const edges = safeCall(parent,'safeAreaInsets');
    const [t,l,b,r] = Array.isArray(edges) && edges.length === 4 ? edges : [0,0,0,0];
    const usableW = Math.max(1,w-l-r), usableH = Math.max(1,h-t-b);
    const footer = speaking ? Math.min(104, Math.floor(usableH * 0.45)) : 0;
    const width = Math.min(usableW, (usableH-footer)*0.75, Math.min(w,h)*bounded('size',36,15,80)/100);
    const height = width * 4/3;
    const x = (usableW-width)*bounded('x',96,0,100)/100;
    const y = (usableH-height)*bounded('y',84,0,100)/100;
    // Make room only while speaking. Preserve the pet's original horizontal
    // position even if the dialogue box has to move in from the screen edge.
    const fullW = speaking ? Math.min(usableW,Math.max(254,width)) : width;
    const fullH = height + footer;
    const start = Math.max(0,Math.min(usableW-fullW,x-(fullW-width)/2));
    const frame = [left+l+start,top+t+Math.min(y,usableH-fullH),fullW,fullH].map(Math.round);
    const stage = speaking ? [x-start,width,height].map(Math.round) : null;
    return {frame,stage};
  }
  // A saved switch value (including "on" after an upgrade) is not a new request.
  function trackLoadRequest() {
    const file = selectedFile();
    if (file !== allowedFile) { allowedFile = file; if (file) report('zip-request'); }
  }
  function target() {
    const file = selectedFile();
    if (file && (!/^[^\/\\:\x00-\x1f]+\.zip$/i.test(file) || file.startsWith('.')))
      throw Error('只接受 jinsb 資料夾內的 ZIP 檔名');
    if (file && file !== allowedFile)
      return {url:'',origin:'',file:'',watch:true,waiting:true};
    const url = file ? '' : String(pref('model') || '').trim();
    let origin = '';
    if (url) {
      const m = /^(https:\/\/[a-z0-9.-]+(?::[0-9]{1,5})?)\/[^\s<>"'\\#?]+\.json(?:\?[^\s<>"'\\#]*)?$/i.exec(url);
      if (!m) throw Error('請使用 HTTPS 模型 JSON 網址');
      origin = m[1];
    }
    return {url,origin,file,slot:Math.round(bounded('slot',1,1,32)),watch:true,
            fps:bounded('fps',20,10,30),zoom:bounded('zoom',100,60,240),
            focus:bounded('focus',25,0,100),volume:bounded('volume',60,0,100),reload:reloadState};
  }
  // Only the chosen ZIP in jinsb's own Documents directory, never a URL or a subpath.
  function readZip(name) {
    if (typeof __send !== 'function') throw Error('此版本不支援本機 ZIP，請改用 HTTPS 模型網址');
    const folder = __send('~/Documents', 'stringByExpandingTildeInPath', []);
    if (!folder || !String(folder).endsWith('/Documents')) throw Error('找不到 jinsb 資料夾');
    report('zip-folder');
    let path = folder + '/live2d/' + name;
    // Keep the file metadata native. A full attributes dictionary also contains
    // dates and other non-primitive values that can be unsafe to copy to JS.
    let url = cls('NSURL').fileURLWithPath_isDirectory_(path,false);
    let info = cls('NSFileWrapper').alloc().initWithURL_options_error_(url,0,null);
    if (!info || !info.isRegularFile()) {
      path = folder + '/' + name;
      url = cls('NSURL').fileURLWithPath_isDirectory_(path,false);
      info = cls('NSFileWrapper').alloc().initWithURL_options_error_(url,0,null);
    }
    if (!info || !info.isRegularFile() || info.isSymbolicLink())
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
  function html(data, bytes = 0) {
    const {file,...config}=data;
    config.zipBytes=bytes;
    const vars = JSON.stringify(config).replace(/</g,'\\u003c');
    return page.replaceAll('__ORIGIN__', () => data.origin)
      .replace('__LIBRARIES__', () => JSON.stringify(libraries))
      .replace('__OPTIONS__', () => vars);
  }
  // Only encode the two small HTML fragments here. JavaScriptCore does not
  // guarantee a browser btoa(), and NSData is returned through the normal proxy.
  function htmlBytes(text) {
    const s = encodeURIComponent(text).replace(/%([0-9A-F]{2})/g,
      (_, hex) => String.fromCharCode(parseInt(hex,16)));
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let encoded = '';
    for (let i=0; i<s.length; i+=3) {
      const v = (s.charCodeAt(i)<<16) | (s.charCodeAt(i+1)<<8) | s.charCodeAt(i+2);
      encoded += alphabet[v>>18] + alphabet[(v>>12)&63] +
        (i+1<s.length ? alphabet[(v>>6)&63] : '=') + (i+2<s.length ? alphabet[v&63] : '=');
    }
    const bytes = cls('NSData').alloc().initWithBase64EncodedString_options_(encoded,0);
    if (!bytes || Number(bytes.length()) !== s.length) throw Error('zip-template');
    return bytes;
  }
  function load(data) {
    if (!data.file) {
      web.loadHTMLString_baseURL_(html(data),null);
      return;
    }
    // Keep ZIP data native throughout. The script bridge copies NSString values
    // in both directions, but passes NSData by reference.
    report('zip-open');
    const zip = readZip(data.file);
    const count = zip.count;
    report('zip-read ' + count + ' bytes');
    const parts = html(data,count).split('<!--ZIP_BYTES-->');
    if (parts.length !== 2) throw Error('zip-template');
    report('zip-template-ready');
    // The bridge cannot archive NSData into SpringBoard (nil is sent), so the
    // ZIP travels as a base64 NSString inside the HTML instead.
    const payload = zip.b64;
    const expected = 4 * Math.ceil(count / 3);
    if (payload.length !== expected) throw Error('zip-encode');
    report('zip-encoded');
    report('zip-webkit');
    const base = cls('NSURL').URLWithString_('about:blank');
    // One 12 MB HTML string kills the bridge process; load the small page
    // first, then feed the base64 in 256 KiB evaluateJavaScript chunks.
    web.loadHTMLString_baseURL_(parts[0] + parts[1], base);
    let offset = 0, wait = 30, stopFeed = null;
    const feed = () => {
      try {
        if (wait > 0) { wait--; return; }
        if (offset >= payload.length) {
          if (typeof stopFeed === 'function') stopFeed();
          web.evaluateJavaScript_completionHandler_('window.petZipDone && window.petZipDone()', null);
          report('zip-sent');
          return;
        }
        const chunk = payload.slice(offset, offset + 262144);
        offset += chunk.length;
        web.evaluateJavaScript_completionHandler_(
          'window.petZipChunk && window.petZipChunk("' + chunk + '")', null);
      } catch (e) {
        if (typeof stopFeed === 'function') stopFeed();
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
      trackLoadRequest();
      let settings;
      try { settings = target(); }
      catch (e) {
        settings = {url:'',file:'',origin:'',watch:true,problem:e.message};
      }
      const {fps,zoom,focus,volume,...source} = settings;
      const key = JSON.stringify(source);
      const tuning = JSON.stringify({fps,zoom,focus,volume});
      const changed = contentKey !== key;
      const title = changed ? null : safeCall(web,'title');
      const {frame,stage} = position(host,title === 'Pet:dialogue');
      const layoutKey = JSON.stringify([frame,stage]);
      if (!web) web = create(frame);
      if (layoutKey !== lastFrame) {
        web.setFrame_(frame);
        if (!changed) web.evaluateJavaScript_completionHandler_(
          'window.petLayout && window.petLayout('+JSON.stringify(stage)+')',null);
        lastFrame = layoutKey;
      }
      if (!web.superview()) host.addSubview_(web);
      if (starting === true && settings.file) {
        report(version + ' · ZIP queued');
        return;
      }
      if (changed) {
        if (failedKey !== key) { failedKey = ''; failure = ''; }
        try {
          if (settings.problem) throw Error(settings.problem);
          if (failedKey === key) throw Error(failure);
          if (settings.waiting) report('zip-wait');
          load(settings);
        } catch (e) {
          failedKey = key;
          failure = String(e.message || 'zip-load').slice(0,100);
          report('回到預覽小貓 · ' + failure);
          web.loadHTMLString_baseURL_(html({origin:'',url:'',watch:true}), null);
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
        if (!failedKey && !stage && typeof title === 'string' && title.startsWith('Pet:')) report(title);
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
      allowedFile = selectedFile();
      reloadState = switchOn('reload');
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
  // The text field's save callback must not synchronously load an archive.
  onPrefs(() => {
    if (enabled) trackLoadRequest();
    snoozeUntil = 0;
    pendingUntil = Date.now() + 400;
  });
  switchPet(true);
})();
