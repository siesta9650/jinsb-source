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
  // Read only the image delivered by this screenshot request. On recent iOS
  // versions it can have an SDR/HDR surface but neither a CGImage nor a CIImage.
  function optional(obj, selector, ...args) {
    try {
      if (obj && obj.respondsToSelector_(selector)) return obj.call(selector, ...args);
    } catch (_) { /* Another image representation may still work. */ }
    return null;
  }
  function imageSource(input, live) {
    const ci = cls('CIImage'), ui = cls('UIImage');
    if (!ci || !input) return null;
    function oriented(source, image, kind) {
      if (!source) return null;
      const orientation = [1,3,8,6,2,4,5,7][Number(image.imageOrientation())];
      if (orientation && orientation !== 1) source = source.imageByApplyingOrientation_(orientation);
      return source ? {source, kind} : null;
    }
    function standard(image, kind) {
      if (!image) return null;
      let source = optional(image, 'CIImage');
      let bitmap = null;
      if (!source) {
        const pixels = optional(image, 'CGImage');
        if (pixels) {
          source = optional(ci, 'imageWithCGImage:', pixels);
          if (source) bitmap = image;
        }
      }
      if (!source) {
        try { source = ci.alloc().initWithImage_(image); } catch (_) { return null; }
      }
      const result = oriented(source, image, kind);
      if (result) result.bitmap = bitmap;
      return result;
    }
    const regular = standard(input, 'UIImage');
    if (regular) return regular;
    if (live) {
      const backed = standard(optional(input, 'ss_CGImageBacked'), 'SS-CG');
      if (backed) return backed;
      // Prefer the SDR rendition for an 8-bit PNG. Keep the original UIImage
      // alive until Core Image has finished rendering its borrowed surface.
      const cg = optional(input, 'ss_sdrSurfaceCGImage');
      const sdr = cg && optional(ci, 'imageWithCGImage:', cg);
      if (sdr) return oriented(sdr, input, 'SS-SDR-CG');
      const surface = optional(input, 'sdrSurface') || optional(input, 'ioSurface');
      const pixels = surface && optional(ci, 'imageWithIOSurface:', surface);
      if (pixels) return oriented(pixels, input, 'SS-SDR');
      const snapshot = optional(input, 'ss_imageSurfaceFromImage');
      const flat = snapshot && optional(ui, 'ss_cgImageBackedImageFromImageSurface:', snapshot);
      const converted = standard(flat, 'SS-surface');
      if (converted) return converted;
      const data = optional(input, 'ss_pngDataWithImageDescription:', null);
      if (data && data.length()) {
        const decoded = standard(ui.imageWithData_scale_(data, 1), 'SS-PNG');
        if (decoded) return decoded;
      }
    }
    return standard(optional(input, 'imageByPreparingForDisplay'), 'display');
  }

  // The resident engine can supply a native drawing callback. It holds onto
  // callbacks, so reuse one and only keep the source during synchronous drawing.
  const canDraw = typeof callback === 'function' && !!cls('UIGraphicsImageRenderer') &&
    !!cls('UIGraphicsImageRendererFormat');
  let drawAction = null, drawing = null;
  function drawSelection() {
    const d = drawing;
    if (!d || d.done) return;
    d.image.drawInRect_(d.rect);
    d.done = true;
  }
  function drawBitmap(decoded, rect, width, height, scale) {
    if (!canDraw || drawing) return null;
    const ui = cls('UIImage');
    const image = decoded.bitmap || optional(ui, 'imageWithCIImage:', decoded.source);
    if (!image) return null;
    if (!drawAction) drawAction = callback(drawSelection);
    if (!drawAction) return null;
    const format = cls('UIGraphicsImageRendererFormat').preferredFormat();
    format.setScale_(1); // Integer pixel edges, including nonmultiples of the display scale.
    format.setOpaque_(false);
    optional(format, 'setPreferredRange:', 2); // Standard dynamic range.
    const renderer = cls('UIGraphicsImageRenderer').alloc().initWithSize_format_([width,height], format);
    if (!renderer) return null;
    const d = drawing = {image, rect, done:false};
    try {
      const rendered = renderer.imageWithActions_(drawAction);
      const pixels = d.done && optional(rendered, 'CGImage');
      if (!pixels) return null;
      return optional(ui, 'imageWithCGImage:scale:orientation:', pixels, scale, 0) || rendered;
    } finally { drawing = null; }
  }

  // The nonresident bridge cannot pass a drawing callback. Use an RGB output
  // space independent of the screen's HDR profile, and never encode the source.
  function encodeCrop(source, rect, scale, live) {
    let crop = source.imageByCroppingToRect_(rect);
    if (!crop) throw Error('無法裁切影像');
    crop = optional(crop, 'imageBySettingProperties:', {}) || crop;
    const ctx = cls('CIContext'), ui = cls('UIImage');
    const context = ctx.contextWithOptions_(null);
    const space = optional(ctx, 'defaultRGBColorSpace') ||
      cls('CIColor').colorWithRed_green_blue_alpha_(0,0,0,1).colorSpace();
    if (!space || !context) throw Error('無法建立 RGB 繪圖環境');
    function decode(data, path) {
      if (!data || !data.length()) return null;
      const image = ui.imageWithData_scale_(data, scale);
      return image ? {image, path} : null;
    }
    const png = decode(optional(context, 'PNGRepresentationOfImage:format:colorSpace:options:',
      crop, 24, space, {}), 'PNG');
    if (png) return png;
    // A lossless alternative using the context's own pixel format.
    const format = optional(context, 'workingFormat');
    const tiff = format && decode(optional(context, 'TIFFRepresentationOfImage:format:colorSpace:options:',
      crop, format, space, {}), 'TIFF');
    if (tiff) return tiff;
    // Only an opaque live screenshot may use JPEG. Preserve alpha on imports.
    if (live) return decode(optional(context, 'JPEGRepresentationOfImage:colorSpace:options:',
      crop, space, {kCGImageDestinationLossyCompressionQuality:1}), 'JPEG');
    return null;
  }
  function render(input, job) {
    const decoded = imageSource(input, job.live);
    if (!decoded) {
      const selectors = ['ss_CGImageBacked','ss_sdrSurfaceCGImage','sdrSurface','ioSurface',
        'ss_imageSurfaceFromImage','ss_pngDataWithImageDescription:'];
      const support = selectors.map(key => Number(!!input.respondsToSelector_(key))).join('');
      throw Error('無法解碼截圖 · 可用介面 ' + support);
    }
    const {source, kind} = decoded;
    const [ox,oy,w,h] = source.extent(), [sw,sh] = job.size;
    if (![ox,oy,w,h].every(Number.isFinite) || w <= 0 || h <= 0 || w*h > 16000000 ||
        Math.abs(w*sh - h*sw) > Math.max(w,h,sw,sh)) throw Error('截圖方向或比例已變更');
    // Map both edges, not just the width, so display zoom and rounding stay aligned.
    const [x,y,rw,rh] = job.rect;
    const left = Math.round(x*w/sw), top = Math.round(y*h/sh);
    const right = Math.round((x+rw)*w/sw), bottom = Math.round((y+rh)*h/sh);
    const width = right-left, height = bottom-top;
    if (width <= 0 || height <= 0 || (width === w && height === h && (rw !== sw || rh !== sh))) {
      throw Error('選取範圍無法對應到截圖');
    }
    // UIKit draws from the top left, Core Image crops from the bottom left.
    const inputScale = Number(input.scale()) || 1;
    let image, path = 'UIKit';
    try { image = drawBitmap(decoded, [-left,-top,w,h], width, height, inputScale); }
    catch (_) { log('Snip · UIKit 繪圖不可用'); }
    if (!image) {
      const fallback = encodeCrop(source, [ox+left,oy+h-bottom,width,height], inputScale, job.live);
      if (!fallback) throw Error(kind + ' 選區輸出失敗，繪圖 ' + Number(canDraw));
      ({image, path} = fallback);
    }
    const scale = Number(image.scale()), size = image.size();
    if (Math.round(size[0]*scale) !== width || Math.round(size[1]*scale) !== height) {
      throw Error('輸出尺寸與選區不符');
    }
    log('Snip · ' + kind + '/' + path + ' ' + job.action + ' ' + w + '×' + h + ' → ' + width + '×' + height);
    return {image};
  }
  function finish(job, result) {
    if (!enabled || locked()) return;
    if (job.action === 'copy') {
      cls('UIPasteboard').generalPasteboard().setImage_(result.image);
      log('Snip · 已送到剪貼板');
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
    const job = {action, rect, size:s.size, frame:s.frame, live:!!s.button, phase:'hide'};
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
        if (s.root.presentedViewController()) {
          if (!s.didPresent) log('Snip · 已開啟儲存選單');
          s.didPresent = true;
        } else if (s.didPresent || now() - s.presentedAt > 1500) {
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
  // iOS can pass the original UIImage separately from the preview. Associate
  // only the exact environment returned for our request, never the next save.
  const recent = new Set();
  function track(environment, image) {
    if (!environment) return;
    const entry = {environment, image};
    recent.add(entry);
    after(5, () => recent.delete(entry));
  }
  function matching(environment) {
    if (!environment || !recent.size) return null;
    for (const entry of recent) {
      if (entry.environment === environment || optional(entry.environment, 'isEqual:', environment)) return entry;
    }
    return null;
  }
  function sending(self, orig, environment, image) {
    const entry = matching(environment);
    if (!entry) return orig();
    if (!optional(image, 'isKindOfClass:', cls('UIImage'))) {
      log('Snip · 系統傳送未另附 UIImage');
      return orig();
    }
    // Keep the environment and completion block. On failure there is no
    // separate image to save to Photos.
    log('Snip · 系統傳送' + (entry.image ? '使用選區' : '略過原圖'));
    return orig(environment, entry.image);
  }
  function saving(self, orig, image, environment) {
    const entry = matching(environment);
    if (!entry) return orig();
    if (!entry.image) return; // No automatic full-size save on a failed crop.
    log('Snip · 系統儲存使用選區');
    return orig(entry.image, environment);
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
      // iOS still needs a valid environment. Keep its preview available, but
      // don't export the original to the clipboard, share sheet or photo save.
      const value = orig();
      track(value, null);
      after(0.2, () => { if (enabled && !session && !pending) fail('裁切失敗，請取消系統預覽'); });
      return value;
    }
    const value = orig(result.image);
    track(value, result.image);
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
  const send = ready && listen('SSScreenCapturer', '_sendEnvironmentDescription:savingImageToPhotos:withCompletion:', sending);
  const save = ready && listen('SSScreenCapturer', '_saveImageToPhotoLibrary:environmentDescription:', saving);
  log('Snip · __VERSION__ 截圖鍵 ' + Number(!!ready) + ' 影像 ' + Number(output) +
    ' 傳送 ' + Number(!!send) + ' 儲存 ' + Number(!!save) + ' 繪圖 ' + Number(canDraw));
  onPrefs(() => {
    if (!active()) { pending = null; recent.clear(); close(); }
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
    if (!enabled) { pending = null; recent.clear(); close(); }
  }
  onSwitch(enable);
  enable(true);
})();
