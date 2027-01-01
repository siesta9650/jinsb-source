// The tap already owns the final UIImage. Neither path captures a display,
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
function presentSavedImage(h) {
  const presenter=h.capturer, send='_sendEnvironmentDescription:withCompletion:';
  if (!presenter || typeof callback!=='function' || !presenter.respondsToSelector_(send)) return false;
  const env=optional(presenter,'_environmentDescriptionFromImage:',h.image);
  if (!env) return false;
  if (!optional(env,'imageSurface')) {
    const surface=optional(h.image,'ss_imageSurfaceFromImage');
    if (!surface) return false;
    optional(env,'setImageSurface:',surface);
    if (!optional(env,'imageSurface')) return false;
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
function startHandoff(s) {
  const h=s.handoff;
  if (session!==s || !h) return;
  if (!enabled || locked()) { close();return; }
  try {
    const win=screenshotWindow(h);
    h.capturer=currentCapturer(win);
    if (showingScreenshot(win || screenshotWindow(h))) {
      log('Snip · 已有系統截圖視窗，改用標示');
      openMarkup(s);return;
    }
    if (presentSavedImage(h)) {
      h.route='ScreenCapturer';
    } else {
      // Keep the client and its image alive through the asynchronous request.
      const service=cls('SSUIService')?.alloc().init();
      if (!service || !service.respondsToSelector_('showScreenshotUIForImage:options:')) throw Error();
      h.service=service;
      const options=cls('SSUIServiceOptions')?.alloc().init()||null;
      service.showScreenshotUIForImage_options_(h.image,options);
      h.route='SSUIService';
    }
    h.deadline=now()+1600;
    log('Snip · 等待系統截圖視窗 '+h.route);
  } catch (_) {
    log('Snip · 截圖介面無法接收圖片');
    openMarkup(s);
  }
}
function checkHandoff(s) {
  const h=s.handoff;
  if (h.route && showingScreenshot(screenshotWindow(h))) {
    // A service window can flash briefly and disconnect during startup.
    if (h.visibleSince==null) h.visibleSince=now();
    if (now()-h.visibleSince<150) return;
    log('Snip · 系統截圖視窗已顯示 '+h.route);
    close();return;
  }
  h.visibleSince=null;
  if (now()>=h.deadline) {
    log('Snip · 未顯示系統截圖視窗 '+(h.route||'-'));
    openMarkup(s);
  }
}

// MarkupUI is the iOS annotation controller. Keep the image in memory and
// offer the rendered result only through an explicit system share action.
function openMarkup(previous) {
  if (session!==previous || !previous.handoff) return;
  if (!enabled || locked()) { close();return; }
  const image=previous.handoff.image;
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
    fail('已儲存，無法開啟系統編輯器');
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
    fail('已儲存，無法開啟系統編輯器');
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
