// Intercept only the OS screenshot command. No capture until an explicit editor action.
(() => {
  'use strict';
  const editor = __EDITOR__;
  const screen = cls('UIScreen').mainScreen();
  const clear = () => cls('UIColor').clearColor();
  const black = () => cls('UIColor').colorWithRed_green_blue_alpha_(0.063, 0.082, 0.118, 1);
  const now = () => Date.now();
  let enabled = false, toggle, session = null, poll = null, pending = null, replaying = false;
  function active() { return enabled && !!(pref('native') ?? true); }
  function locked() {
    const manager = cls('SBLockScreenManager');
    if (!manager || !manager.respondsToSelector_('sharedInstance')) return true;
    const lock = manager.sharedInstance();
    return !lock || !lock.respondsToSelector_('isUILocked') || !!lock.isUILocked();
  }
  function close() {
    const s = session;
    session = null;
    if (poll) { poll(); poll = null; }
    if (!s) return;
    s.win.setHidden_(true);
    if (s.share) s.root.dismissViewControllerAnimated_completion_(false, null);
    if (s.image) s.image.setImage_(null);
    if (s.web) s.web.stopLoading();
    s.win.setRootViewController_(null);
  }
  function createWindow(frame, lifetime) {
    close();
    const scenes = cls('UIApplication').sharedApplication().connectedScenes().allObjects();
    const scene = scenes.find(s => s.respondsToSelector_('screen') &&
      s.screen().isEqual_(screen) && Number(s.activationState()) === 0);
    if (!scene) throw Error('沒有可用的螢幕視窗');
    const win = cls('UIWindow').alloc().initWithWindowScene_(scene);
    if (!win) throw Error('無法建立視窗');
    const root = cls('UIViewController').alloc().init();
    const s = session = { win, root, frame, end: now() + lifetime };
    win.setHidden_(true);
    win.setOpaque_(false);
    win.setBackgroundColor_(clear());
    win.setWindowLevel_(2001);
    root.view().setBackgroundColor_(clear());
    win.setRootViewController_(root);
    win.setFrame_(frame);
    whenGone(win, 'setHidden:', 1);
    poll = every(0.12, checkUI);
    return s;
  }
  function toast(message) {
    const [, , w, h] = screen.bounds();
    const width = Math.min(w - 24, 248);
    const s = createWindow([(w-width)/2, h-132, width, 46], 1800);
    s.win.setUserInteractionEnabled_(false);
    const label = cls('UILabel').alloc().initWithFrame_([0,0,width,46]);
    label.setText_(message);
    label.setTextAlignment_(1);
    label.setTextColor_(cls('UIColor').whiteColor());
    label.setFont_(cls('UIFont').boldSystemFontOfSize_(15));
    label.layer().setCornerRadius_(22);
    label.setClipsToBounds_(true);
    label.setBackgroundColor_(black());
    s.root.view().addSubview_(label);
    s.win.setHidden_(false);
  }
  function fail(message) {
    close();
    log('Snip · ' + message);
    try { if (enabled && !locked()) toast(message); } catch (_) { close(); }
  }

  // In live mode the WKWebView is transparent over the real screen. Only manual
  // mode has a UIImage underneath. Neither mode needs CGImage to open the UI.
  function edit(button, input) {
    close();
    if (!enabled || locked()) return;
    if (!button && !input) { fail('請先拷貝截圖'); return; }
    const frame = screen.bounds();
    const scale = Number(input ? input.scale() : screen.scale());
    const size = (input ? input.size() : frame.slice(2)).map(v => Math.round(v * scale));
    if (!size.every(v => Number.isFinite(v) && v > 0) || size[0]*size[1] > 16000000) {
      fail('圖片尺寸過大或無效'); return;
    }
    const wk = cls('WKWebView'), config = cls('WKWebViewConfiguration');
    if (!wk || !config) { fail('無法啟動框選介面'); return; }
    const s = createWindow(frame, 90000);
    s.started = now();
    s.button = button;
    s.input = input;
    s.size = size;
    const view = s.root.view();
    if (input) {
      view.setBackgroundColor_(black());
      s.image = cls('UIImageView').alloc().initWithImage_(input);
      s.image.setHidden_(true);
      s.image.setUserInteractionEnabled_(false);
      view.addSubview_(s.image);
    }
    const cfg = config.alloc().init();
    const store = cls('WKWebsiteDataStore');
    if (store) cfg.setWebsiteDataStore_(store.nonPersistentDataStore());
    const web = s.web = wk.alloc().initWithFrame_configuration_(frame, cfg);
    if (!web) { fail('無法建立框選介面'); return; }
    web.setOpaque_(false);
    web.setBackgroundColor_(clear());
    if (web.respondsToSelector_('setUnderPageBackgroundColor:')) web.setUnderPageBackgroundColor_(clear());
    const scroll = web.scrollView();
    scroll.setBackgroundColor_(clear());
    scroll.setContentInsetAdjustmentBehavior_(2);
    scroll.setScrollEnabled_(false);
    scroll.setBounces_(false);
    view.addSubview_(web);
    web.loadHTMLString_baseURL_(editor.replace('__SIZE__', JSON.stringify(size)), null);
    s.win.setHidden_(false);
  }

  function validRect(rect, size) {
    const [x,y,w,h] = rect;
    return rect.length === 4 && rect.every(Number.isInteger) && x >= 0 && y >= 0 &&
      w > 0 && h > 0 && x+w <= size[0] && y+h <= size[1];
  }
  function imageSource(input) {
    // UIImage may be backed by CIImage, CGImage or decoded only for display.
    const ci = cls('CIImage');
    if (!ci || !input) return null;
    let source = input.respondsToSelector_('CIImage') && input.CIImage();
    if (!source) source = ci.alloc().initWithImage_(input);
    if (!source && input.respondsToSelector_('CGImage')) {
      const pixels = input.CGImage();
      if (pixels) source = ci.imageWithCGImage_(pixels);
    }
    if (!source && input.respondsToSelector_('imageByPreparingForDisplay')) {
      const decoded = input.imageByPreparingForDisplay();
      if (decoded) {
        source = ci.alloc().initWithImage_(decoded);
        input = decoded;
      }
    }
    if (!source) return null;
    const orientation = [1,3,8,6,2,4,5,7][Number(input.imageOrientation())];
    return orientation && orientation !== 1 ? source.imageByApplyingOrientation_(orientation) : source;
  }
  function render(input, job) {
    const source = imageSource(input);
    if (!source) throw Error('無法解碼截圖');
    const [ox,oy,w,h] = source.extent(), [sw,sh] = job.size;
    if (![ox,oy,w,h].every(Number.isFinite) || w <= 0 || h <= 0 ||
        Math.abs(w*sh - h*sw) > Math.max(w,h,sw,sh)) throw Error('截圖方向或比例已變更');
    // Map both edges, not just the width, so display zoom and rounding stay aligned.
    const [x,y,rw,rh] = job.rect;
    const left = Math.round(x*w/sw), top = Math.round(y*h/sh);
    const right = Math.round((x+rw)*w/sw), bottom = Math.round((y+rh)*h/sh);
    if (left >= right || top >= bottom) throw Error('選取範圍太小');
    let crop = source.imageByCroppingToRect_([ox+left,oy+h-bottom,right-left,bottom-top]);
    if (!crop) throw Error('無法裁切影像');
    if (crop.respondsToSelector_('imageBySettingProperties:')) crop = crop.imageBySettingProperties_({});
    let space = source.colorSpace();
    if (!space) space = cls('CIColor').colorWithRed_green_blue_alpha_(0,0,0,1).colorSpace();
    if (!space) throw Error('無法轉換色彩空間');
    const context = cls('CIContext').contextWithOptions_(null);
    const rgba8 = 24; // kCIFormatRGBA8
    const png = context.PNGRepresentationOfImage_format_colorSpace_options_(crop, rgba8, space, {});
    if (!png || !png.length()) throw Error('無法輸出 PNG');
    const image = cls('UIImage').imageWithData_scale_(png, Number(input.scale()) || 1);
    if (!image) throw Error('無法建立選區影像');
    return {png, image};
  }
  function finish(job, result) {
    if (!enabled || locked()) return;
    if (job.action === 'copy') {
      cls('UIPasteboard').generalPasteboard().setData_forPasteboardType_(result.png, 'public.png');
      toast('已複製選取範圍');
      return;
    }
    const sheet = cls('UIActivityViewController').alloc()
      .initWithActivityItems_applicationActivities_([result.image], null);
    const s = createWindow(screen.bounds(), 90000);
    const pop = sheet.popoverPresentationController();
    if (pop) {
      pop.setSourceView_(s.root.view());
      pop.setSourceRect_([s.frame[2]/2, s.frame[3]-64, 1, 1]);
    }
    s.share = sheet;
    s.presentedAt = now();
    s.win.setHidden_(false);
    s.root.presentViewController_animated_completion_(sheet, true, null);
  }

  function sameScreen(frame) {
    return screen.bounds().slice(2).join() === frame.slice(2).join();
  }
  function commit(s, action, rect) {
    if (!validRect(rect, s.size)) {
      s.web.evaluateJavaScript_completionHandler_('window.resumeEditor("請重新框選")', null);
      return;
    }
    const job = {action, rect, size:s.size, frame:s.frame, phase:'hide'};
    close();
    if (s.input) {
      finish(job, render(s.input, job));
      return;
    }
    const button = s.button;
    pending = job;
    // Wait for the overlay removal to reach the display. Never keep orig() past
    // its callback, or retry a screenshot if the system does not return an image.
    after(0.10, () => {
      if (pending !== job) return;
      if (!active() || locked() || !sameScreen(job.frame)) { pending = null; return; }
      job.phase = 'capture';
      job.deadline = now() + 1800;
      after(1.9, () => {
        if (pending !== job || job.phase !== 'capture') return;
        pending = null;
        fail('未收到截圖，請檢查系統預覽');
      });
      try {
        replaying = true;
        button.performTakeScreenshotAction();
      } catch (_) {
        pending = null;
        fail('無法執行系統截圖');
      } finally { replaying = false; }
    });
  }
  function checkUI() {
    try {
      const s = session;
      if (!s) return;
      if (!enabled || now() > s.end || locked()) { close(); return; }
      if (s.share) {
        if (s.root.presentedViewController()) s.didPresent = true;
        else if (s.didPresent || now() - s.presentedAt > 1500) {
          s.share = null;
          if (s.didPresent) close();
          else fail('分享選單無法開啟');
        }
        return;
      }
      if (!s.web) return;
      if (!sameScreen(s.frame)) { close(); return; }
      if (!s.ready && now() - s.started > 5000) { fail('框選介面載入逾時'); return; }
      const title = s.web.title();
      if (!title || title === s.last) return;
      s.last = title;
      const match = /^Snip:\d+:(cancel|layout|copy|share)(?::([\d.,-]+))?$/.exec(title);
      if (!match) return;
      const action = match[1];
      if (action === 'cancel') { close(); return; }
      const rect = (match[2] || '').split(',').map(Number);
      if (action === 'layout') {
        if (rect.length !== 4 || !rect.every(Number.isFinite) || rect[2] <= 0 || rect[3] <= 0) return;
        if (s.image) {
          s.image.setFrame_(rect);
          s.image.setHidden_(false);
        }
        if (!s.ready) log('Snip · ' + (s.button ? '即時框選' : '手動框選') + '已就緒');
        s.ready = true;
      } else if (s.ready) commit(s, action, rect);
    } catch (_) { fail('框選失敗，請重試'); }
  }

  function pressed(button, orig) {
    if (replaying || !active() || locked() || (session && session.share)) return orig();
    if (pending || (session && session.web)) return;
    const opening = pending = {phase:'opening'};
    after(0.01, () => {
      if (pending !== opening) return;
      pending = null;
      if (!active() || locked()) return;
      try { edit(button, null); } catch (_) { fail('無法開啟即時框選'); }
    });
  }
  function captured(self, orig, image) {
    const job = pending;
    if (!job || job.phase !== 'capture' || !active() || now() > job.deadline ||
        !image || locked() || !sameScreen(job.frame)) return orig();
    job.phase = 'output';
    let result;
    try { result = render(image, job); }
    catch (e) {
      pending = null;
      log('Snip · 轉換失敗 ' + String(e.message || '').slice(0,60));
      after(0.2, () => { if (enabled && !session && !pending) fail('無法裁切，請檢查系統預覽'); });
      return orig();
    }
    // Supply the selection to the OS preview. iOS may save its own full-sized
    // original independently of that preview. Never delete anything in Photos.
    const value = orig(result.image);
    after(0.18, () => {
      if (pending !== job) return;
      pending = null;
      if (!active() || locked()) return;
      try { finish(job,result); }
      catch (_) { fail('無法輸出選區'); }
    });
    return value;
  }
  function listen(name, selector, callback) {
    try {
      const type = cls(name);
      return !!(type && type.instancesRespondToSelector_(selector) &&
        typeof hook === 'function' && hook(name, selector, callback) !== false);
    } catch (_) { return false; }
  }
  // Keep stock behavior when either endpoint isn't available. No raw volume,
  // lock, SOS or unrelated input handlers are changed.
  const output = listen('SSScreenCapturer', '_environmentDescriptionFromImage:', captured);
  const ready = output && cls('CIImage') && cls('CIContext') && cls('WKWebView') &&
    listen('SBCombinationHardwareButtonActions', 'performTakeScreenshotAction', pressed);
  log('Snip · 0.2.0 截圖鍵 ' + Number(!!ready) + ' 影像 ' + Number(output));
  onPrefs(() => {
    if (!active()) { pending = null; close(); }
    const flag = !!pref('open');
    if (!enabled || flag === toggle) return;
    toggle = flag;
    pending = null;
    if (locked()) return;
    try {
      const board = cls('UIPasteboard').generalPasteboard();
      edit(null, board.hasImages() ? board.image() : null);
    } catch (_) { fail('無法開啟目前圖片'); }
  });
  function enable(on) {
    enabled = !!on;
    toggle = !!pref('open');
    if (!enabled) { pending = null; close(); }
  }
  onSwitch(enable);
  enable(true);
})();
