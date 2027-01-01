// Snip edits a screenshot the user just took. All system actions pass through.
(() => {
  'use strict';
  const editor = __EDITOR__;
  const pasteboard = () => cls('UIPasteboard').generalPasteboard();
  const screen = cls('UIScreen').mainScreen();
  const black = () => cls('UIColor').colorWithRed_green_blue_alpha_(0.063, 0.082, 0.118, 1);
  const clear = () => cls('UIColor').clearColor();
  const now = () => Date.now();
  let enabled = false, toggle, session = null, poll = null, request = null;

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
  function createWindow(frame, lifetime, preview) {
    close();
    const app = cls('UIApplication').sharedApplication();
    const scenes = app.connectedScenes().allObjects();
    const scene = scenes.find(s => s.respondsToSelector_('screen') &&
      s.screen().isEqual_(screen) && Number(s.activationState()) === 0) || (preview && preview.windowScene());
    if (!scene) throw Error('沒有可用的螢幕視窗');
    const win = cls('UIWindow').alloc().initWithWindowScene_(scene);
    if (!win) throw Error('無法建立視窗');
    const root = cls('UIViewController').alloc().init();
    const s = session = { win, root, frame, end: now() + lifetime };
    win.setHidden_(true);
    win.setOpaque_(false);
    win.setBackgroundColor_(clear());
    const level = preview && !preview.isHidden() ? Number(preview.windowLevel()) : 0;
    win.setWindowLevel_(Math.max(2001, level + 1));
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

  function edit(input, preview) {
    close();
    if (!enabled || locked()) return;
    if (!input) { fail('請先拷貝截圖'); return; }
    const size = input.size(), scale = Number(input.scale());
    if (!(size[0] > 0 && size[1] > 0 && scale > 0) || size[0]*size[1]*scale*scale > 16000000) {
      fail('圖片尺寸過大或無效'); return;
    }
    const ci = cls('CIImage'), wk = cls('WKWebView'), config = cls('WKWebViewConfiguration');
    if (!ci || !cls('CIContext') || !wk || !config) { fail('無法啟動圖片編輯器'); return; }
    const pixels = input.CGImage();
    if (!pixels) { fail('請改用一般截圖'); return; }
    let source = ci.imageWithCGImage_(pixels);
    // Match UIImageView's display orientation before mapping touch coordinates.
    const orientation = [1,3,8,6,2,4,5,7][Number(input.imageOrientation())];
    if (orientation && orientation !== 1) source = source.imageByApplyingOrientation_(orientation);
    const extent = source && source.extent();
    if (!extent || !extent.every(Number.isFinite) || !(extent[2] > 0 && extent[3] > 0)) {
      fail('無法讀取圖片尺寸'); return;
    }
    const frame = screen.bounds();
    const s = createWindow(frame, 90000, preview);
    s.started = now();
    s.source = source;
    s.extent = extent;
    const view = s.root.view();
    view.setBackgroundColor_(black());
    s.image = cls('UIImageView').alloc().initWithImage_(input);
    s.image.setHidden_(true);
    s.image.setUserInteractionEnabled_(false);
    view.addSubview_(s.image);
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
    const html = editor.replace('__SIZE__', JSON.stringify(extent.slice(2)));
    web.loadHTMLString_baseURL_(html, null);
    s.win.setHidden_(false);
  }
  function resume(s, message) {
    s.web.evaluateJavaScript_completionHandler_('window.resumeEditor('+JSON.stringify(message)+')',null);
  }
  function exportCrop(s, action, rect) {
    const [ox, oy, w, h] = s.extent;
    const [x, y, width, height] = rect;
    if (rect.length !== 4 || !rect.every(Number.isInteger) || x < 0 || y < 0 ||
        width < 1 || height < 1 || x + width > w || y + height > h) {
      resume(s, '請重新框選'); return;
    }
    // Core Image's origin is bottom left. Render only the chosen pixels, never the overlay.
    let crop = s.source.imageByCroppingToRect_([ox+x, oy+h-y-height, width, height]);
    if (crop && crop.respondsToSelector_('imageBySettingProperties:')) crop = crop.imageBySettingProperties_({});
    const space = s.source.colorSpace();
    if (!crop || !space) { resume(s, '無法轉換色彩空間'); return; }
    const context = cls('CIContext').contextWithOptions_(null);
    const rgba8 = 24; // kCIFormatRGBA8
    const png = context.PNGRepresentationOfImage_format_colorSpace_options_(crop, rgba8, space, {});
    if (!png || !png.length()) { resume(s, '無法輸出 PNG，請縮小範圍再試'); return; }
    if (locked()) { close(); return; }
    if (action === 'copy') {
      pasteboard().setData_forPasteboardType_(png, 'public.png');
      toast('已複製選取範圍');
      return;
    }
    const image = cls('UIImage').imageWithData_(png);
    if (!image) { resume(s, '無法建立分享影像'); return; }
    const sheet = cls('UIActivityViewController').alloc()
      .initWithActivityItems_applicationActivities_([image], null);
    const pop = sheet.popoverPresentationController();
    if (pop) {
      pop.setSourceView_(s.root.view());
      pop.setSourceRect_([s.frame[2]/2, s.frame[3]-64, 1, 1]);
    }
    s.share = sheet;
    s.presentedAt = now();
    s.root.presentViewController_animated_completion_(sheet, true, null);
  }
  function checkUI() {
    try {
      const s = session;
      if (!s) return;
      if (!enabled || now() > s.end || locked()) { close(); return; }
      if (!s.web) return;
      if (screen.bounds().slice(2).join() !== s.frame.slice(2).join()) { close(); return; }
      if (s.share) {
        if (s.root.presentedViewController()) s.didPresent = true;
        else if (s.didPresent || now() - s.presentedAt > 1200) {
          s.share = null;
          if (s.didPresent) close();
          else resume(s, '無法開啟分享選單，請改用複製');
        }
        return;
      }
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
        s.image.setFrame_(rect);
        s.image.setHidden_(false);
        s.ready = true;
      } else if (s.ready) exportCrop(s, action, rect);
    } catch (_) { fail('框選失敗，請重新截圖'); }
  }

  // Listen only during the short interval after the native screenshot command.
  // Do not change button handling, the OS preview, saving or protected-content rules.
  // No recording, file access, automatic pasteboard reads or network requests.
  function active() { return enabled && !!(pref('native') ?? true); }
  function start(sender) {
    if (!active() || locked()) return;
    if (session && !session.web) close();
    if (session) return;
    if (request) {
      if (sender.respondsToSelector_('screenshotsWindow')) request.sender = sender;
      return;
    }
    const token = request = {sender, until: now() + 1800, queued: false};
    after(1.9, () => {
      if (request !== token || token.queued) return;
      request = null;
      log('Snip · 系統截圖未提供可編輯的影像，請使用手動模式');
    });
  }
  function receive(image) {
    const token = request;
    if (!token || token.queued || now() > token.until || !image || !active()) return;
    if (!image.respondsToSelector_('CGImage') || !image.respondsToSelector_('imageOrientation')) return;
    token.queued = true;
    // Leave the native callback before presenting any UI.
    after(0.18, () => {
      if (request !== token) return;
      request = null;
      if (!active() || session || locked() || now() > token.until + 300) return;
      try {
        const preview = token.sender.respondsToSelector_('screenshotsWindow') ?
          token.sender.screenshotsWindow() : null;
        edit(image, preview);
      } catch (_) { fail('原生框選無法開啟'); }
    });
  }
  function listen(name, selector, callback) {
    try {
      const type = cls(name);
      return !!(type && type.instancesRespondToSelector_(selector) &&
        typeof hook === 'function' && hook(name, selector, callback) !== false);
    } catch (_) { return false; }
  }
  function install() {
    const capturer = 'SSScreenCapturer';
    const commands = [
      ['SpringBoard', 'takeScreenshot'],
      ['SBScreenshotManager', 'takeScreenshot'],
      [capturer, 'takeScreenshot'],
      [capturer, 'takeScreenshotWithPresentationOptions:'],
      [capturer, 'takeScreenshotWithOptionsCollection:presentationOptions:']
    ];
    const events = commands.map(([name,selector]) => listen(name, selector, (self, orig) => {
      try { start(self); } catch (_) { request = null; }
      return orig();
    }));
    const prepare = listen(capturer, '_environmentDescriptionFromImage:', (self, orig, image) => {
      const result = orig();
      try { receive(image); } catch (_) {}
      return result;
    });
    const result = listen('_SSScreenCaptureResults','image', (self, orig) => {
      const image = orig();
      try { receive(image); } catch (_) {}
      return image;
    });
    const ok = events.some(Boolean) && (prepare || result);
    log('Snip · 原生截圖介面 ' + events.map(Number).join('') + '/' +
      Number(prepare) + Number(result) + (ok ? '（待實機驗證）' : '，僅可手動框選'));
  }
  onPrefs(() => {
    if (!active()) { request = null; close(); }
    const flag = !!pref('open');
    if (!enabled || flag === toggle) return;
    toggle = flag;
    request = null;
    if (locked()) return;
    try {
      const board = pasteboard();
      edit(board.hasImages() ? board.image() : null, null);
    } catch (_) { fail('無法開啟目前圖片'); }
  });
  function enable(on) {
    enabled = !!on;
    toggle = !!pref('open');
    if (!enabled) { request = null; close(); }
  }
  onSwitch(enable);
  install();
  enable(true);
})();
