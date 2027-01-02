// Photos has already accepted the final UIImage. Neither path captures a display,
// writes to Photos, or asks Photos to read an existing asset.
let presentationCompletion=null;
function screenshotWindow(h) {
  const own=optional(h.capturer,'screenshotsWindow');
  if (own) return own;
  const type=cls('SSScreenshotsWindow');
  if (!type) return null;
  const windows=optional(cls('UIWindow'),'allWindowsIncludingInternalWindows:onlyVisibleWindows:',true,false);
  return Array.isArray(windows) ? windows.find(w=>optional(w,'isKindOfClass:',type)) : null;
}
function showingScreenshot(win) {
  const hidden=optional(win,'isHidden');
  if (hidden==null || hidden) return false;
  const opacity=optional(win,'alpha'), remote=optional(win,'hasRemoteViewController');
  return (opacity==null || opacity>0.01) && (remote==null || !!remote);
}
function currentCapturer(win) {
  const type=cls('SSScreenCapturer');
  if (!type) return null;
  const app=cls('UIApplication').sharedApplication();
  // Reuse the running system presenter. Creating a second capturer would
  // register a second service. Only the resident bridge can catch KVC errors.
  const presenter=optional(app,'screenCapturer') || optional(app,'_screenCapturer') ||
    optional(win,'delegate') || (typeof callback==='function' && optional(app,'valueForKey:','screenCapturer'));
  return optional(presenter,'isKindOfClass:',type) ? presenter : null;
}
// A visible screenshot window alone does not prove that a tall image made
// the round trip. Check the full pixel dimensions and a bounded render of
// the actual surface before handing it to the system screenshot editor.
function checkLongSurface(env,image,size) {
  const scale=Number(image.scale());
  const [w,h]=size;
  if (!(scale>0 && w>0 && h>0 && w*h<=16000000)) return '無效尺寸';
  optional(env,'setImagePixelSize:',size);
  optional(env,'setImageScale:',scale);
  const metadata=optional(env,'imagePixelSize');
  if (!Array.isArray(metadata) || metadata.join()!==size.join() ||
      Number(optional(env,'imageScale'))!==scale) return '尺寸或比例不符';
  const surface=optional(env,'imageSurface'),ui=cls('UIImage');
  if (!surface) return '無影像表面';
  optional(surface,'setScale:',scale);
  const decoded=optional(ui,'ss_imageFromImageSurface:',surface) ||
    optional(ui,'ss_cgImageBackedImageFromImageSurface:',surface);
  const points=optional(decoded,'size'),ratio=Number(optional(decoded,'scale'));
  if (!Array.isArray(points) || !(ratio>0)) return '無法讀回影像';
  const actual=points.map(n=>Math.round(n*ratio));
  if (actual.join()!==size.join()) return '讀回尺寸不符 '+actual.join('×');
  const k=Math.min(1,96/w,288/h),pw=Math.max(1,Math.round(w*k)),ph=Math.max(1,Math.round(h*k));
  const sample=bitmap=>drawBitmap({bitmap},[0,0,pw,ph],pw,ph,1,null,true);
  const source=sample(image),received=sample(decoded);
  if (!source || !received || !source.length() || !received.length()) return '無法取樣';
  if (!optional(source,'isEqualToData:',received)) return '取樣不符';
  return null;
}
function previewEnvironment(presenter,image,isLong) {
  const env=optional(presenter,'_environmentDescriptionFromImage:',image);
  if (env && !optional(env,'imageSurface')) {
    const surface=optional(image,'ss_imageSurfaceFromImage');
    if (surface) optional(env,'setImageSurface:',surface);
  }
  if (!isLong) return optional(env,'imageSurface') ? env : null;
  const size=image.size().map(n=>Math.round(n*image.scale()));
  let issue;
  try { issue=env ? checkLongSurface(env,image,size) : '無法建立預覽'; }
  catch (_) { issue='取樣失敗'; }
  log('Snip · 長圖系統預覽'+(issue || '尺寸與取樣相符')+' '+size.join('×'));
  return issue ? null : env;
}
// A full-size surface can fail to round-trip on a tall stitch. Bound just
// the editor copy to a size below the working 1179 x 5881 sample. This is
// a retry budget, not a hard iOS limit. Never replace the saved bitmap.
function scaledEditorImage(image) {
  const scale=Number(image.scale()),[w,h]=image.size().map(n=>Math.round(n*scale));
  const k=Math.min(5760/Math.max(w,h),Math.sqrt(6500000/(w*h)));
  if (!(k>0 && k<1)) return null;
  const width=Math.max(1,Math.round(w*k)),height=Math.max(1,Math.round(h*k));
  const copy=drawBitmap({bitmap:image},[0,0,width,height],width,height,scale,null);
  if (!copy || copy.size().map(n=>Math.round(n*copy.scale())).join()!==[width,height].join()) return null;
  log('Snip · 長圖僅縮放原生編輯副本 '+w+'×'+h+' → '+width+'×'+height);
  return copy;
}
function presentSavedImage(h) {
  const presenter=h.capturer, send='_sendEnvironmentDescription:withCompletion:';
  if (!presenter || typeof callback!=='function' || !presenter.respondsToSelector_(send)) return false;
  let env=previewEnvironment(presenter,h.image,h.isLong);
  if (!env && h.isLong) {
    const copy=scaledEditorImage(h.image);
    if (copy) {
      env=previewEnvironment(presenter,copy,true);
      if (env) h.editorImage=copy;
    }
  }
  if (!env) {
    if (h.isLong) log('Snip · 長圖系統預覽無法驗證，保留原圖');
    return false;
  }
  const options=cls('SSScreenCapturerPresentationOptions')?.alloc().init();
  if (!options) return false;
  const mode=optional(options,'effectivePresentationMode');
  if (mode!=null) optional(env,'setPresentationMode:',mode);
  optional(env,'setSkipShutterSound:',true);
  optional(env,'setCanAutosaveToFiles:',false);
  // The host retains blocks. Reuse a single stateless completion and verify
  // presentation separately, since completion alone says nothing about UI.
  if (!presentationCompletion) presentationCompletion=callback(()=>{});
  if (!presentationCompletion) return false;
  h.environment=env;
  optional(presenter,'preheatWithPresentationOptions:',options);
  presenter.call(send,env,presentationCompletion);
  return true;
}
// Send only one verified presentation, at save time. Its own preview and its
// editor belong to the same presentation. A tap never starts a second one.
function previewAfterSave(image,message,copyFailed,isLong=false) {
  if (!enabled || locked()) return;
  const h={image,message,copyFailed,isLong};
  try {
    const win=screenshotWindow(h);
    h.capturer=currentCapturer(win);
    if (h.capturer && !copyFailed && !showingScreenshot(win || screenshotWindow(h))) {
      if (presentSavedImage(h)) {
        const s=createWindow([0,0,1,1],2500);
        s.handoff=h;
        h.start=now();
        log('Snip · 儲存後已傳送成品給系統預覽');
        checkHandoff(s);
        return;
      }
    }
  } catch (_) {
    log('Snip · 系統預覽無法接收成品');
  }
  showSavedPreview(image,message,copyFailed,null,isLong);
}
function checkHandoff(s) {
  const h=s.handoff;
  if (showingScreenshot(screenshotWindow(h))) {
    log('Snip · 系統預覽已顯示 '+(now()-h.start)+' ms');
    close();
  } else if (now()-h.start>=900) {
    // A local thumbnail must always keep the original, even after scaling.
    log('Snip · 系統無預覽視窗，改用本機縮圖');
    showSavedPreview(h.image,h.message,h.copyFailed,h.capturer,h.isLong);
  }
}

// MarkupUI is the iOS annotation controller. Keep the image in memory and
// offer the rendered result only through an explicit system share action.
function markupUnavailable() {
  if (!enabled || locked()) { close();return; }
  fail('已儲存，無法開啟系統編輯器');
}
function openMarkup(image) {
  if (!enabled || locked()) return;
  let stage='framework';
  try {
    if (!cls('MarkupViewController')) {
      optional(optional(cls('NSBundle'),'bundleWithPath:','/System/Library/PrivateFrameworks/MarkupUI.framework'),'load');
    }
    const type=cls('MarkupViewController');
    if (!type || !type.instancesRespondToSelector_('setImage:') ||
        !type.instancesRespondToSelector_('dataRepresentationEmbeddingSourceImageAndEditModel:error:')) throw Error();
    stage='image';
    const controller=type.alloc().init();
    optional(controller,'setShowShareButtonInToolbar:',false);
    optional(controller,'setAllEditingDisabled:',false);
    controller.setImage_(image);
    controller.view();
    stage='navigation';
    const target=EditorController.alloc().init();
    const item=cls('UIBarButtonItem');
    const cancel=item.alloc().initWithBarButtonSystemItem_target_action_(1,target,'snipCloseMarkup:');
    const share=item.alloc().initWithBarButtonSystemItem_target_action_(9,target,'snipShareMarkup:');
    const bar=optional(controller,'navBar');
    const existing=bar && !optional(bar,'isHidden') && optional(controller,'navItem');
    const root=existing?controller:cls('UINavigationController').alloc().initWithRootViewController_(controller);
    const nav=existing || controller.navigationItem();
    if (!cancel || !share || !nav || !root) throw Error();
    nav.setLeftBarButtonItem_(cancel);
    nav.setRightBarButtonItem_(share);
    stage='window';
    const s=createWindow(screen.bounds(),Infinity,'markup');
    s.markup={controller,target,cancel,share,nav,scale:image.scale(),deadline:now()+3000};
    s.root=root;
    s.win.setWindowLevel_(0);
    s.win.setRootViewController_(root);
    s.win.makeKeyAndVisible();
    log('Snip · 開啟 iOS 標示');
  } catch (_) {
    log('Snip · 標示無法開啟 '+stage);
    markupUnavailable();
  }
}
function checkMarkup(s) {
  const m=s.markup;
  const frame=screen.bounds();
  if (frame[2]>0 && frame[3]>0 && frame.join()!==s.frame.join()) {
    s.frame=frame;s.win.setFrame_(frame);
  }
  if (m.ready) return;
  const view=optional(m.controller,'viewIfLoaded');
  if (optional(view,'window') && optional(m.controller,'contentViewController')) {
    m.ready=true;
    optional(m.controller,'setAnnotationEditingEnabled:',true);
    optional(m.controller,'setToolbarHidden:',false);
    optional(m.controller,'setNeedsToolPickerVisibleWhenAnnotationControllerIsAvailable:',true);
    log('Snip · iOS 標示已顯示');
  } else if (now()>=m.deadline) {
    log('Snip · 標示載入逾時');
    markupUnavailable();
  }
}
function markupAction(owner,item,key) {
  const m=session?.markup;
  return m && optional(owner,'isEqual:',m.target) && optional(item,'isEqual:',m[key]) &&
    enabled && !locked() ? m : null;
}
function closeMarkup(owner,orig,item) {
  if (markupAction(owner,item,'cancel')) close();
}
function shareMarkup(owner,orig,item) {
  const m=markupAction(owner,item,'share');
  if (!m || !m.ready || m.exporting || optional(m.controller,'presentedViewController')) return;
  m.exporting=true;
  try {
    m.nav.setTitle_('');
    optional(m.controller.view(),'endEditing:',true);
    const data=m.controller.dataRepresentationEmbeddingSourceImageAndEditModel_error_(false,null);
    const image=data && cls('UIImage').imageWithData_scale_(data,m.scale);
    if (!image || !image.CGImage()) throw Error();
    const sheet=cls('UIActivityViewController').alloc().initWithActivityItems_applicationActivities_([image],null);
    optional(sheet.popoverPresentationController(),'setBarButtonItem:',item);
    m.controller.presentViewController_animated_completion_(sheet,true,null);
    log('Snip · 分享標示成品');
  } catch (_) {
    optional(m.nav,'setTitle:',tr('無法輸出標註，請再試一次'));
    log('Snip · 標示輸出失敗');
  } finally { m.exporting=false; }
}
