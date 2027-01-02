// One frozen frame per key press. Only the two explicit save actions add a photo.
(() => {
  'use strict';
  const editor = __EDITOR__;
__DISPLAY__
  const clear = () => cls('UIColor').clearColor();
  const black = () => cls('UIColor').colorWithRed_green_blue_alpha_(0.063, 0.082, 0.118, 1);
  const now = () => Date.now();
  let reducedMotion = false;
  let enabled = false, session = null, poll = null, opening = false;
  let pendingShot = null;
  // Existing installs can retain the exact choice string from 0.4.2.
  function triggerMode() {
    const value=pref('trigger');
    if (value==='Action button' || value==='動作按鈕 / Action Button') return 'action';
    if (value==='Side button, three presses' || value==='連按三下側邊鍵' || value==='三按側鍵 / Triple-click') return 'triple';
    return 'screenshot';
  }
  // Only a known style identifier is inserted into the editor HTML.
  const frameStyles = new Map([
    ['霓虹 / Neon','neon'], ['彩虹 / Rainbow','rainbow'], ['流星 / Comet','comet'],
    ['漣漪 / Ripple','ripple'], ['流動虛線 / Marching Ants','ants'],
    ['Neon','neon'], ['Rainbow','rainbow'], ['Comet','comet'], ['Ripple','ripple'], ['Marching ants','ants']
  ]);
  // The texts in the code are Traditional Chinese. The other languages are
  // tables from those texts, one file each.
  const table = __WORD_TABLE__;
  const words = {en:Object.fromEntries(table.map(t=>[t[0],t[1]])),
    'zh-Hans':Object.fromEntries(table.map(t=>[t[0],t[2]]))};
  function chosenLanguage() {
    const known={English:'en','繁體中文':'zh-Hant','简体中文':'zh-Hans'}[pref('language')];
    if (known) return known;
    const system=optional(cls('NSLocale'),'preferredLanguages');
    if (!system || !system[0]) return 'zh-Hant';
    if (!/^zh(?:[-_]|$)/i.test(system[0])) return 'en';
    return /Hans|[-_](CN|SG)\b/i.test(system[0])?'zh-Hans':'zh-Hant';
  }
  let language='zh-Hant', english=false;
  function readLanguage() { language=chosenLanguage(); english=language==='en'; }
  readLanguage();
  const tr=text=>words[language]?.[text]??text;
  function locked() {
    const manager = cls('SBLockScreenManager');
    if (!manager || !manager.respondsToSelector_('sharedInstance')) return true;
    const lock = manager.sharedInstance();
    if (!lock || !lock.respondsToSelector_('isUILocked')) return true;
    return !!lock.isUILocked() && !(duo && phoneUnlocked());
  }
__TOOLBAR__
__PHOTOS__
__PREVIEW__
__NATIVE_EDIT__
__SCROLL_APP__
__OVERLAYS__
__SCROLL__
__INK__
__TEXT_INPUT__
__TRANSLATION__
  // Scope edge priority to the full-screen editor. Toasts and the share sheet
  // keep their ordinary UIKit behavior.
  let EditorController = null;
  if (typeof newClass === 'function') {
    try {
      EditorController = newClass('TingSnipEditorController','UIViewController',{
        'preferredScreenEdgesDeferringSystemGestures':['Q16@0:8',()=>15],
        'prefersHomeIndicatorAutoHidden':['B16@0:8',()=>true],
        ...uprightOnly,
        'snipTool:':['v24@0:8@16',toolPressed],
        'snipFinishText:':['v24@0:8@16',finishNativeText],
        'snipOpenPreview:':['v24@0:8@16',openPreview],
        'snipHidePreview:':['v24@0:8@16',hidePreview],
        'snipCloseMarkup:':['v24@0:8@16',closeMarkup],
        'snipShareMarkup:':['v24@0:8@16',shareMarkup],
        'userContentController:didReceiveScriptMessage:':['v32@0:8@16@24',receiveInk],
        'URLSession:dataTask:didReceiveData:':['v40@0:8@16@24@32',deepLData],
        'URLSession:task:didCompleteWithError:':['v40@0:8@16@24@32',deepLComplete],
        'snipImage:didFinishSavingWithError:contextInfo:':['v40@0:8@16@24^v32',photoCompleted]
      });
    } catch (_) {}
  }
  function close() {
    clearPendingShot();
    const s = session;
    session = null;
    if (poll) { poll(); poll = null; }
    if (!s) return;
    if (s.google) stopGoogle(s);
    s.preview=null;
    s.handoff=null;
    if (s.roll) {
      restoreOverlays(s.roll.pending);
      s.roll.pending=null;
      optional(s.roll.web,'stopLoading');
      s.roll.pages.length=0;
      s.roll=null;
    }
    if (s.markup) {
      optional(s.markup.controller,'dismissViewControllerAnimated:completion:',false,null);
      s.markup=null;
    }
    const restore = s.previousKey && optional(s.win, 'isKeyWindow');
    removeTextField(s);
    s.win.setHidden_(true);
    if (s.share) s.root.dismissViewControllerAnimated_completion_(false, null);
    if (s.image) s.image.setImage_(null);
    detachInk(s);
    if (s.web) s.web.stopLoading();
    s.saving = null;
    s.bars = null;
    s.input = null;
    s.win.setRootViewController_(null);
    if (restore && !locked() && !optional(s.previousKey, 'isHidden')) optional(s.previousKey,'makeKeyWindow');
  }
  function createWindow(frame, lifetime, role = 'toast') {
    close();
    const scenes = cls('UIApplication').sharedApplication().connectedScenes().allObjects();
    const activeScenes = scenes.filter(s => s.respondsToSelector_('screen') &&
      s.screen().isEqual_(screen) && Number(s.activationState()) === 0);
    const scene = (!displayMoved() && activeScene()) || activeScenes.find(item=>optional(optional(item,'keyWindow'),'isKeyWindow')) ||
      activeScenes.find(item=>optional(item,'keyWindow')) || activeScenes[0];
    if (!scene) throw Error('沒有可用的螢幕視窗');
    const win = cls('UIWindow').alloc().initWithWindowScene_(scene);
    if (!win) throw Error('無法建立視窗');
    // System sheets and the system editor look after their own orientation.
    const own = role!=='share' && role!=='markup';
    const controller = (role === 'editor' && EditorController) || (own && UprightController) || cls('UIViewController');
    const root = controller.alloc().init();
    const s = session = { win, root, frame, end: now() + lifetime, stage:root.view(), upright:duo && own };
    win.setHidden_(true);
    win.setOpaque_(false);
    win.setBackgroundColor_(clear());
    win.setWindowLevel_(2001);
    root.view().setBackgroundColor_(clear());
    win.setRootViewController_(root);
    if (s.upright) {
      s.stage = cls('UIView').alloc().initWithFrame_([0,0,frame[2],frame[3]]);
      root.view().addSubview_(s.stage);
    }
    placeWindow(s,frame);
    if (role !== 'toast') s.previousKey = optional(scene,'keyWindow');
    if (role === 'editor') {
      optional(root, 'setModalInPresentation:', true);
      optional(root.view(), 'setExclusiveTouch:', true);
    }
    whenGone(win, 'setHidden:', 1);
    poll = every(role === 'editor' || role === 'scroll' ? 0.05 : 0.10, checkUI);
    return s;
  }
  function toast(message) {
    followDisplay();
    message=tr(message);
    const [, , w, h] = screen.bounds();
    const width = Math.min(w - 24, Math.max(180, message.length*(english?9:16)+42));
    const s = createWindow([(w-width)/2, h-132, width, 46], 1800);
    s.reduced = reducedMotion;
    s.win.setUserInteractionEnabled_(false);
    const label = cls('UILabel').alloc().initWithFrame_([0,0,width,46]);
    label.setText_(message);
    label.setTextAlignment_(1);
    label.setTextColor_(cls('UIColor').whiteColor());
    label.setFont_(cls('UIFont').boldSystemFontOfSize_(15));
    label.setAdjustsFontSizeToFitWidth_(true);
    label.setMinimumScaleFactor_(0.75);
    label.layer().setCornerRadius_(22);
    label.setClipsToBounds_(true);
    label.setBackgroundColor_(black());
    s.stage.addSubview_(label);
    s.win.setHidden_(false);
    if (!s.reduced) animate(label,'opacity',0,1,0.15);
    after(1.57,()=>{if(session===s && !s.reduced) animate(label,'opacity',1,0,0.25);});
  }
  function fail(message) {
    close();
    log('Snip · ' + message);
    try { if (enabled && !locked()) toast(message); } catch (_) { close(); }
  }

  function fitImage(s) {
    const [, , w, h] = s.frame, [iw,ih] = s.size;
    const k = Math.min(w/iw, h/ih);
    s.image.setFrame_([(w-iw*k)/2, (h-ih*k)/2, iw*k, ih*k]);
  }
  function edit(input,isLong=false,full=false) {
    close();
    readLanguage();
    if (!enabled || locked()) return;
    if (!input) { fail('無法取得畫面'); return; }
    const frame = screen.bounds();
    const scale = Number(input.scale());
    const size = input.size().map(v => Math.round(v * scale));
    if (size.length !== 2 || !size.every(v => Number.isFinite(v) && v > 0) || size[0]*size[1] > 16000000) {
      fail('圖片尺寸過大或無效'); return;
    }
    const wk = cls('WKWebView'), config = cls('WKWebViewConfiguration');
    if (!wk || !config) { fail('無法啟動框選介面'); return; }
    const s = createWindow(frame, Infinity, 'editor');
    s.translator=translator();
    s.isLong=isLong;
    s.origin=frame.join();
    s.started = now();
    s.input = input;
    s.size = size;
    const view = s.root.view();
    view.setBackgroundColor_(black());
    s.image = cls('UIImageView').alloc().initWithImage_(input);
    s.image.setUserInteractionEnabled_(false);
    fitImage(s);
    s.stage.addSubview_(s.image);
    s.win.setHidden_(false);
    optional(s.win,'makeKeyWindow');
    optional(s.root,'setNeedsUpdateOfScreenEdgesDeferringSystemGestures');
    optional(s.root,'setNeedsUpdateOfHomeIndicatorAutoHidden');
    const cfg = config.alloc().init();
    attachInk(s,cfg);
    const store = cls('WKWebsiteDataStore');
    if (store) cfg.setWebsiteDataStore_(store.nonPersistentDataStore());
    const web = s.web = wk.alloc().initWithFrame_configuration_(frame, cfg);
    if (!web) { fail('無法建立框選介面'); return; }
    web.setOpaque_(false);
    web.setBackgroundColor_(clear());
    optional(web,'setUnderPageBackgroundColor:',clear());
    optional(web,'setAllowsBackForwardNavigationGestures:',false);
    const scroll = web.scrollView();
    scroll.setBackgroundColor_(clear());
    scroll.setContentInsetAdjustmentBehavior_(2);
    scroll.setScrollEnabled_(false);
    scroll.setBounces_(false);
    s.stage.addSubview_(web);
    s.bars = makeBars(s);
    web.loadHTMLString_baseURL_(editor.replace('__SIZE__', JSON.stringify(size))
      .replace('__CONNECT__',googleOrigin(s.translator))
      .replace('__LONG__',isLong?'yes':'no')
      .replace('__FULL__',full?'yes':'no')
      .replace('__FRAME__',frameStyles.get(pref('frameStyle')) || 'default')
      .replace('lang="zh-Hant"','lang="'+language+'"')
      .replace('/*__WORDS__*/{}',()=>JSON.stringify(words[language]||{}))
      .replace('__INPUT__',cls('UITextView')?'native':'web')
      .replace('__TOOLS__',s.bars?'native':'web'), null);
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
    if (d.overlay) d.overlay.drawInRect_([0,0,d.width,d.height]);
    d.done = true;
  }
  function drawBitmap(decoded, rect, width, height, scale, overlay, asPNG=false) {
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
    const d = drawing = {image, rect, width, height, overlay, done:false};
    try {
      if (asPNG) {
        const data = renderer.PNGDataWithActions_(drawAction);
        return d.done ? data : null;
      }
      const rendered = renderer.imageWithActions_(drawAction);
      const pixels = d.done && optional(rendered, 'CGImage');
      if (!pixels) return null;
      return optional(ui, 'imageWithCGImage:scale:orientation:', pixels, scale, 0) || rendered;
    } finally { drawing = null; }
  }

  // The nonresident bridge cannot pass a drawing callback. Use an RGB output
  // space independent of the screen's HDR profile, and never encode the source.
  function encodeCrop(source, rect, scale, live, overlay) {
    let crop = source.imageByCroppingToRect_(rect);
    if (!crop) throw Error('無法裁切影像');
    if (overlay) crop = composite(crop,overlay,rect);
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
    if (job.turn>1) {
      const [, , pw,ph] = decoded.source.extent(), [, , iw,ih] = screen.bounds();
      if (job.turn===2 || (pw>ph)!==(iw>ih)) {
        decoded.source = decoded.source.imageByApplyingOrientation_([1,1,3,8,6][job.turn]);
        decoded.bitmap = null;
      }
    }
    const {source, kind} = decoded;
    const [ox,oy,w,h] = source.extent();
    const [sw,sh] = job.size || [w,h];
    if (![ox,oy,w,h].every(Number.isFinite) || w <= 0 || h <= 0 || w*h > 16000000 ||
        Math.abs(w*sh - h*sw) > Math.max(w,h,sw,sh)) throw Error('截圖方向或比例已變更');
    // Map both edges, not just the width, so display zoom and rounding stay aligned.
    const [x,y,rw,rh] = job.rect || [0,0,w,h];
    const left = Math.round(x*w/sw), top = Math.round(y*h/sh);
    const right = Math.round((x+rw)*w/sw), bottom = Math.round((y+rh)*h/sh);
    const width = right-left, height = bottom-top;
    if (width <= 0 || height <= 0 || (width === w && height === h && (rw !== sw || rh !== sh))) {
      throw Error('選取範圍無法對應到截圖');
    }
    // UIKit draws from the top left, Core Image crops from the bottom left.
    const inputScale = Number(input.scale()) || 1;
    let image, path = 'UIKit';
    try { image = drawBitmap(decoded, [-left,-top,w,h], width, height, inputScale, job.overlay); }
    catch (_) { log('Snip · UIKit 繪圖不可用'); }
    if (!image) {
      const fallback = encodeCrop(source, [ox+left,oy+h-bottom,width,height], inputScale, job.live, job.overlay);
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
      toast(job.full ? '已複製完整圖片' : '已複製選取範圍');
      return;
    }
    const sheet = cls('UIActivityViewController').alloc()
      .initWithActivityItems_applicationActivities_([result.image], null);
    if (!sheet) throw Error('無法建立分享選單');
    const s = createWindow(screen.bounds(), 90000, 'share');
    const pop = sheet.popoverPresentationController();
    if (pop) {
      pop.setSourceView_(s.root.view());
      pop.setSourceRect_([s.frame[2]/2, s.frame[3]-64, 1, 1]);
    }
    s.share = sheet;
    s.presentedAt = now();
    s.win.setHidden_(false);
    optional(s.win,'makeKeyWindow');
    s.root.presentViewController_animated_completion_(sheet, true, null);
  }

  // Vision receives only a materialized crop. Do not put the source or an
  // intermediate image on the pasteboard, even temporarily.
  function recognize(image,positioned=false) {
    if (!cls('VNRecognizeTextRequest') || !cls('VNImageRequestHandler')) {
      const bundle = optional(cls('NSBundle'),'bundleWithPath:','/System/Library/Frameworks/Vision.framework');
      optional(bundle,'load');
    }
    const Text = cls('VNRecognizeTextRequest'), Handler = cls('VNImageRequestHandler');
    if (!Text || !Handler) throw Error('此裝置無法使用 Vision');
    const pixels = optional(image,'CGImage');
    if (!pixels) throw Error('無法讀取選區像素');
    const request = Text.alloc().init();
    if (!request) throw Error('無法建立辨識要求');
    request.setRecognitionLevel_(0); // VNRequestTextRecognitionLevelAccurate
    optional(request,'setUsesLanguageCorrection:',true);
    optional(request,'setPreferBackgroundProcessing:',true);
    const supported = optional(request,'supportedRecognitionLanguagesAndReturnError:',null);
    if (Array.isArray(supported)) {
      const order=english?['en-US','zh-Hant','zh-Hans','ja-JP']:
        language==='zh-Hans'?['zh-Hans','zh-Hant','en-US','ja-JP']:['zh-Hant','zh-Hans','en-US','ja-JP'];
      const langs = order.filter(lang => supported.includes(lang));
      if (positioned) for (const lang of supported) if (!langs.includes(lang)) langs.push(lang);
      if (langs.length) optional(request,'setRecognitionLanguages:',langs);
    }
    optional(request,'setAutomaticallyDetectsLanguage:',true);
    const handler = Handler.alloc().initWithCGImage_options_(pixels,{});
    if (!handler || !handler.performRequests_error_([request],null)) throw Error('文字辨識未完成');
    const lines = [];
    for (const item of request.results() || []) {
      const candidates = item.topCandidates_(1);
      const text = candidates && candidates[0] && candidates[0].string();
      if (typeof text !== 'string' || !text.trim()) continue;
      if (!positioned) lines.push(text.trim());
      else {
        const box=optional(item,'boundingBox');
        if (Array.isArray(box) && box.length===4 && box.every(Number.isFinite) && box[2]>0 && box[3]>0)
          lines.push({text:text.trim(),box});
      }
    }
    return positioned?lines:lines.join('\n');
  }
  function resume(s, message) {
    if (session !== s || s.leaving) return;
    s.busy = false;
    s.web.evaluateJavaScript_completionHandler_('window.resumeEditor('+JSON.stringify(tr(message))+')',null);
  }
  function stillEditing(s) {
    if (session !== s || s.leaving) return false;
    if (!enabled || locked()) { close(); return false; }
    if (/:cancel$/.test(s.web.title() || '')) { dismiss(s); return false; }
    return true;
  }
  function commit(s, action, rect, overlay=null) {
    if (s.busy || s.leaving) return;
    if (!validRect(rect, s.size)) { resume(s,'請重新框選'); return; }
    s.busy = true;
    const full = rect[2] === s.size[0] && rect[3] === s.size[1];
    const job = {action,rect,size:s.size,live:true,full,overlay};
    // Give WebKit a frame for the progress label. Keep native calls on the
    // host thread and re-check cancel/lock before touching the pasteboard.
    after(0.03, () => {
      if (!stillEditing(s)) return;
      let result;
      try {
        result = full && !overlay ? {image:s.input} : render(s.input,job);
        if (full) log('Snip · 全螢幕 ' + action + ' ' + s.size.join('×'));
      } catch (_) {
        log('Snip · 選區繪製失敗');
        resume(s,overlay?'無法合併標註，請重試':'無法裁切，請重新框選');
        return;
      }
      if (action === 'ocr' || action === 'translate') {
        const google=action==='translate';
        let text;
        try { text = recognize(result.image,google); }
        catch (_) {
          log('Snip · Vision 辨識失敗');
          resume(s,'辨識失敗，請再試一次');
          return;
        }
        if (!text.length) { resume(s,'找不到文字，請重新框選'); return; }
        after(0.05, () => {
          if (!stillEditing(s)) return;
          if (google) { offerGoogle(s,text,rect,result.image); return; }
          try { cls('UIPasteboard').generalPasteboard().setString_(text); }
          catch (_) { resume(s,'無法複製文字'); return; }
          log('Snip · 已複製辨識文字');
          dismiss(s,()=>toast('已複製辨識文字'));
        });
        return;
      }
      if (!stillEditing(s)) return;
      if (action==='save' || action==='both') {
        savePhoto(s,job,result.image);
        return;
      }
      dismiss(s,()=>{
        try { finish(job,result); } catch (_) { fail('無法輸出選區'); }
      });
    });
  }
  function checkUI() {
    try {
      const s = session;
      if (!s) return;
      if (!enabled || now() > s.end || locked() || displayMoved()) { close(); return; }
      if (s.upright && s.turn!==turnedTo() && !s.text) placeWindow(s,s.frame);
      if (s.roll) { checkScroll(s);return; }
      if (s.handoff) { checkHandoff(s); return; }
      if (s.markup) { checkMarkup(s); return; }
      if (s.preview) { maintainPreview(s); return; }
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
      if (!s.web || s.leaving) return;
      if (s.text) checkTextRecovery(s);
      if (s.saving && now()>=s.saving.deadline) { checkSaveDeadline(s); return; }
      const frame = screen.bounds();
      if (frame[2]>0 && frame[3]>0 && frame.join() !== s.frame.join()) {
        placeWindow(s,frame);
        s.web.setFrame_(frame);
        fitImage(s);
      }
      if (s.google) { checkGoogle(s); return; }
      if (!s.ready && now() - s.started > 6000) { fail('框選介面載入逾時'); return; }
      const title = s.web.title();
      if (!title || title === s.last) return;
      s.last = title;
      if (/^Snip:\d+:long$/.test(title)) {
        if (!s.isLong && !s.busy && !s.text) startScroll(s);
        return;
      }
      const input = /^Snip:\d+:input:(.{1,8192})$/.exec(title);
      if (input) {
        try { textCommand(s,decodeURIComponent(input[1])); } catch (_) {}
        return;
      }
      if (/^Snip:\d+:ink:/.test(title)) { acceptChunk(s,title); return; }
      s.chunks = null;
      const match = /^Snip:\d+:(cancel|layout|mosaic|copy|share|ocr|translate|save|both)(?::([\d.,-]+))?$/.exec(title);
      if (!match) return;
      const action = match[1];
      if (action === 'cancel') { dismiss(s); return; }
      const rect = (match[2] || '').split(',').map(Number);
      if (action === 'layout' || action === 'mosaic') {
        if ((rect.length !== 4 && rect.length !== 14) || !rect.every(Number.isFinite) || rect[2] <= 0 || rect[3] <= 0) return;
        s.image.setFrame_(rect.slice(0,4));
        updateBars(s,rect);
        reducedMotion = !!s.reduced;
        if (!s.ready) log('Snip · 定格框選已就緒 · ' +
          (s.bars ? '原生工具列' : '網頁工具列'));
        s.ready = true;
        if (action === 'mosaic' && !s.busy) mosaicPreview(s);
      } else {
        // A quick tap can replace the layout title before the first poll.
        s.ready = true;
        commit(s, action, rect);
      }
    } catch (_) { fail('框選失敗，請重試'); }
  }

  function captureAllowed() {
    const check = optional(cls('SSScreenCaptureAbilityCheck'),'abilityCheck');
    const allowed = optional(check,'isAbleToTakeScreenshots');
    const profile = optional(cls('MCProfileConnection'),'sharedConnection');
    const permitted = optional(profile,'isScreenShotAllowed');
    // Respect screen capture policy. No raw display reads if the service is
    // unavailable or denies the request.
    return (allowed != null || permitted != null) && (allowed == null || !!allowed) &&
      (permitted == null || !!permitted);
  }
  function readSnapshot() {
    // ScreenshotServices returns a UIImage or a wrapper around it. Use its
    // main-display snapshot only, never the automatic save/presentation flow.
    const factory = cls('SSScreenSnapshotter');
    let taker = optional(factory,'snapshotterForScreen:',screen);
    const main = cls('SSMainScreenSnapshotter');
    if (!taker && main && main.instancesRespondToSelector_('initWithScreen:')) {
      taker = main.alloc().initWithScreen_(screen);
    }
    let result;
    if (taker && taker.respondsToSelector_('takeScreenshot')) {
      result = taker.takeScreenshot();
    } else {
      const Snap = cls('SSSnapshotter'), Options = cls('SSScreenCapturerScreenshotOptions');
      if (!Snap || !Options || !Snap.instancesRespondToSelector_('_captureScreen:withScreenshotOptions:')) {
        throw Error('沒有可用的單次快照介面');
      }
      result = Snap.alloc().init().call('_captureScreen:withScreenshotOptions:',screen,Options.alloc().init());
    }
    const display = optional(result,'screen');
    if (display && !display.isEqual_(screen)) throw Error('快照螢幕不符');
    const image = optional(result,'image') || result;
    if (!optional(image,'isKindOfClass:',cls('UIImage'))) throw Error('系統未回傳截圖');
    return image;
  }
  function snapshot() {
    // Materialize even a surface-backed screenshot before the editor opens.
    // Later edits and full-screen actions reuse only this frozen bitmap.
    const current = duo && duoSnapshot();
    // The screenshot service returns the pixels of the panel, also when turned.
    return render(current || readSnapshot(),{live:true,action:'freeze',turn:duo && !current?turnedTo():1}).image;
  }
  function clearPendingShot() {
    const pending=pendingShot;
    pendingShot=null;
    restoreOverlays(pending);
  }
  // Only wait for the compositor when a visible overlay actually changed.
  // The job identity also guards late timers after lock, disable or timeout.
  function finishSingleShot(job) {
    if (pendingShot!==job) return;
    try {
      let frozen;
      try {
        if (!enabled || locked() || now()>job.deadline ||
            screen.bounds().join()!==job.frame || scrollApp()!==job.app) return;
        if (!captureAllowed()) { fail('系統不允許截圖');return; }
        if (overlayReappeared(job)) throw Error('懸浮視窗重新顯示');
        frozen=snapshot();
      } finally { clearPendingShot(); }
      if (enabled && !locked()) edit(frozen,false,job.full);
    } catch (_) { fail('無法取得畫面，未儲存截圖'); }
  }
  function openEditor() {
    if (!enabled || locked()) return false;
    if (opening || pendingShot || (session && (session.web || session.share || session.markup || session.roll))) return true;
    opening = true;
    try {
      close();
      followDisplay();
      if (!captureAllowed()) { fail('系統不允許截圖'); return false; }
      const mode=pref('captureMode');
      if (mode==='Scroll' || mode==='長截圖 / Scroll') {
        startScroll();
        return !!session?.roll;
      }
      const full=mode==='Full screen' || mode==='全螢幕 / Full screen';
      if (shouldHideOverlays(true)) {
        const job=pendingShot={full,frame:screen.bounds().join(),app:scrollApp()};
        suppressOverlays(job);
        if (job.overlays.length) {
          job.deadline=now()+850;
          after(.85,()=>{if (pendingShot===job) clearPendingShot()});
          after(.06,()=>finishSingleShot(job));
          return true;
        }
        clearPendingShot();
      }
      const frozen = snapshot();
      if (enabled && !locked()) edit(frozen,false,full);
      return !!(session && session.web);
    } catch (e) {
      log('Snip · 定格失敗 ' + String(e.message || '').slice(0,70));
      fail('無法取得畫面，未儲存截圖');
      return false;
    } finally { opening = false; }
  }
  function pressed(button, orig) {
    if (session?.preview || session?.handoff) close();
    if (!enabled || triggerMode()!=='screenshot' || locked()) return orig();
    openEditor();
  }
  // Only handle a completed side-button triple press. Never change iOS's
  // press counts, the physical buttons, SOS gestures or accessibility prefs.
  function guidedAccessActive() {
    for (const name of ['AXBackBoardServer','AXSpringBoardServer']) {
      const value=optional(optional(cls(name),'server'),'isGuidedAccessActive');
      if (value!=null) return !!value;
    }
    return null;
  }
  function triplePressed(button, orig, recognizer) {
    if (!enabled || triggerMode()!=='triple' || locked()) return orig();
    if (recognizer && Number(optional(recognizer,'state'))!==3) return orig();
    const actions=optional(button,'buttonActions') || button;
    if (optional(actions,'_isSOSActive')) return orig();
    const guided=guidedAccessActive();
    if (guided!==false) {
      log('Snip · 三按交回系統 · '+(guided?'引導使用中':'無法確認引導使用狀態'));
      return orig();
    }
    if (!openEditor()) return orig();
    log('Snip · 已接手側邊鍵三按');
  }

  // Only consume a recognized hold. Leave down/up, short presses and the
  // user's system Action button assignment alone.
  function actionHeld(button,orig) {
    if (!enabled || triggerMode()!=='action' || locked() || optional(button,'_isSOSActive')) return orig();
    const guided=guidedAccessActive();
    if (guided!==false) {
      log('Snip · 動作按鈕交回系統 · '+(guided?'引導使用中':'無法確認引導使用狀態'));
      return orig();
    }
    if (!openEditor()) return orig();
    log('Snip · 已接手動作按鈕長按');
  }

  // Only match navigation gestures on the main display's system gesture
  // view while the editor is visible. Never disable a recognizer globally.
  function allowGesture(view, orig, recognizer) {
    if (!session || !session.web || !enabled || !recognizer) return orig();
    let block = false;
    try {
      const host = optional(view,'window') || view;
      const display = optional(host,'screen');
      if (display && display.isEqual_(screen) && !session.win.isHidden() && !locked()) {
        const name = [optional(recognizer,'class'),optional(recognizer,'name'),
          optional(optional(recognizer,'delegate'),'class')].join(' ');
        const edge = Number(optional(recognizer,'edges'));
        const navigation = /HomeGesture|HomeAffordance|FluidSwitcher|SwitcherEdge|NotificationCenter|CoverSheet(Presentation|Sliding|Pan)|ControlCenter.*(Pan|Pull|Gesture)/i;
        const screenPan = (edge === 1 || edge === 4) && /Pan|Swipe/i.test(name);
        block = (screenPan || navigation.test(name)) &&
          !/Accessibility|VoiceOver|Assistive|Emergency|SOS|LockButton/i.test(name);
        if (block && !session.edgeSeen) {
          session.edgeSeen = true;
          log('Snip · 框選中已攔下邊緣手勢');
        }
      }
    } catch (_) {}
    return block ? false : orig();
  }
  function listen(name, selector, callback) {
    try {
      const type = cls(name);
      return !!(type && type.instancesRespondToSelector_(selector) &&
        typeof hook === 'function' && hook(name, selector, callback) !== false);
    } catch (_) { return false; }
  }
  const available = !!cls('CIImage') && !!cls('CIContext') && !!cls('WKWebView');
  const screenshot = available && listen('SBCombinationHardwareButtonActions','performTakeScreenshotAction',pressed);
  // The recognizer normally invokes the action. Register just one of them
  // so a single press sequence can never reach our editor twice.
  const triple = available && (listen('SBLockHardwareButton','triplePress:',triplePressed) ?
    'gesture' : listen('SBLockHardwareButtonActions','performTriplePressActions',triplePressed) ? 'action' : null);
  // Some systems expose the class even on phones with a mute switch.
  // iPhone16,1 and iPhone16,2 are the first Pro models with this button.
  const model=typeof device==='undefined'?'':String(device?.model||'');
  const phone=/^iPhone(\d+),/.exec(model);
  const noActionButton=phone?Number(phone[1])<16:/^(iPad|iPod)/.test(model);
  const actionButton=available && !noActionButton &&
    listen('SBActionHardwareButton','performActionsForButtonLongPress:',actionHeld);
  const ready = screenshot || !!triple || actionButton;
  const edges = ['UISystemGestureView','_UISystemGestureWindow'].map(name =>
    ready && listen(name,'gestureRecognizerShouldBegin:',allowGesture));
  const shots = ['SSScreenSnapshotter','SSMainScreenSnapshotter','SSSnapshotter',
    'SSScreenCaptureAbilityCheck','MCProfileConnection'].map(name=>Number(!!cls(name))).join('');
  log('Snip · __VERSION__ 截圖鍵 ' + Number(screenshot) +
    ' 三按 ' + (triple||'無') + ' 快照 ' + shots +
    ' 手勢 ' + edges.map(Number).join('') + ' 繪圖 ' + Number(canDraw) +
    (duo?' Duo 原生呼叫 '+Number(!!native):''));
  if (typeof onPost === 'function') {
    try { onPost('com.apple.springboard.lockcomplete', close); } catch (_) {}
  }
  function reportMode() {
    if (!enabled) return;
    if (!session) readLanguage();
    const mode=triggerMode();
    if (mode!=='screenshot' && !cls('AXBackBoardServer') && !cls('AXSpringBoardServer')) {
      optional(optional(cls('NSBundle'),'bundleWithPath:',
        '/System/Library/PrivateFrameworks/AccessibilityUtilities.framework'),'load');
    }
    const [name,supported]={
      screenshot:['取代原生截圖',screenshot],
      triple:['連按三下側邊鍵',triple],
      action:['長按動作按鈕',actionButton]
    }[mode];
    const reason=mode==='action' && noActionButton?'此機型沒有動作按鈕，請改選其他觸發方式':'系統未提供對應事件';
    log('Snip · 觸發方式 '+name+(supported?'':' · '+reason));
  }
  onPrefs(reportMode);
  function enable(on) {
    enabled = !!on;
    if (!enabled) close();
    else reportMode();
  }
  onSwitch(enable);
  enable(true);
})();
