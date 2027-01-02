// Keep the image passed to Photos identical to the verified clipboard image.
// This bridge exposes Objective-C selectors, not UIImageWriteToSavedPhotosAlbum.
const photoSelectors = [
  'legacySaveImageToCameraRoll:completionTarget:completionSelector:contextInfo:',
  'legacySaveScreenshotToCameraRoll:completionTarget:completionSelector:contextInfo:'
];
const photoReply = 'snipImage:didFinishSavingWithError:contextInfo:';

// Use the local system sound. No screenshot hooks, volume changes or audio
// session configuration are needed to play this one confirmation.
function playSaveSound() {
  if (!(pref('saveSound') ?? true)) return;
  try {
    const capturer=cls('SSScreenCapturer');
    if (capturer && capturer.respondsToSelector_('playScreenshotSound')) {
      capturer.playScreenshotSound();
      return;
    }
    optional(optional(cls('UIDevice'),'currentDevice'),'_playSystemSound:',1108);
  } catch (_) { log('Snip · 截圖音效不可用'); }
}

function photoCompleted(owner, orig, image, error) {
  const s = session;
  if (!s || !s.saving || (owner!==s.root && !optional(owner,'isEqual:',s.root))) return;
  const job = s.saving;
  s.saving = null;
  if (!stillEditing(s)) return;
  if (error) {
    // Never log image data, OCR text, filenames or userInfo.
    log('Snip · 照片寫入失敗 ' + Number(optional(error,'code')));
    resume(s, job.copied?'已複製，儲存失敗':'儲存失敗，請檢查照片權限與空間');
    return;
  }
  const message = job.action==='save' ? '已儲存到照片' :
    job.copied ? '已儲存並複製' : '已儲存，複製失敗';
  playSaveSound();
  log('Snip · ' + message + ' ' + job.rect.slice(2).join('×'));
  // Pass the verified output, not the host's callback parameter or the
  // original input. Dismissal releases the full editor before the preview.
  const output=job.savedImage,isLong=!!s.isLong;
  dismiss(s,()=>previewAfterSave(output,message,job.action==='both'&&!job.copied,isLong));
}

function savePhoto(s, job, image) {
  if (s.saving || !stillEditing(s)) return;
  try {
    const size = image.size(), scale = Number(image.scale());
    if ((!job.full && image===s.input) || Math.round(size[0]*scale)!==job.rect[2] ||
        Math.round(size[1]*scale)!==job.rect[3]) {
      resume(s,'輸出尺寸不符，請重新框選');
      return;
    }
    if (job.action==='both') {
      try {
        const pasteboard = cls('UIPasteboard').generalPasteboard();
        pasteboard.setImage_(image);
        job.copied = true;
      } catch (_) { job.copied = false; }
    }

    if (!cls('PHPhotoLibrary')) {
      const bundle = optional(cls('NSBundle'),'bundleWithPath:','/System/Library/Frameworks/Photos.framework');
      optional(bundle,'load');
    }
    // PHAccessLevelAddOnly. Never request read access or query existing photos.
    const Photos = cls('PHPhotoLibrary');
    const status = optional(Photos,'authorizationStatusForAccessLevel:',1);
    const bundle = optional(cls('NSBundle'),'mainBundle');
    const canPrompt = status===0 && !!optional(bundle,'objectForInfoDictionaryKey:','NSPhotoLibraryAddUsageDescription');
    if (status===1 || status===2) {
      log('Snip · 新增照片權限未允許');
      resume(s, job.copied?'已複製，沒有新增照片權限':'沒有新增照片權限');
      return;
    }
    const library = (status===3 || status===4 || canPrompt) && optional(Photos,'sharedPhotoLibrary');
    const selector = library && photoSelectors.find(name=>library.respondsToSelector_(name));
    if (!EditorController || !selector || !s.root.respondsToSelector_(photoReply)) {
      // A nonresident host may not be able to install a completion target.
      // Only offer the user the system save action, never claim it succeeded.
      log('Snip · 改由系統選單儲存，授權 ' + (status==null?'-':status));
      const prefix = job.action==='both' ? tr(job.copied?'已複製，':'複製失敗，') : '';
      s.web.evaluateJavaScript_completionHandler_('window.savingHint('+
        JSON.stringify(prefix+tr('請選「儲存影像」'))+')',null);
      after(0.85,()=>{
        if (!stillEditing(s)) return;
        dismiss(s,()=>{
          try { finish({action:'share'},{image}); } catch (_) { fail('無法開啟儲存選單'); }
        });
      });
      return;
    }

    if (!stillEditing(s)) return;
    job.deadline = now()+20000;
    job.savedImage = image;
    s.saving = job;
    log('Snip · 請求儲存 ' + job.rect.slice(2).join('×'));
    library.call(selector,image,s.root,photoReply,null);
  } catch (_) {
    s.saving = null;
    log('Snip · 儲存呼叫失敗');
    resume(s,job.copied?'已複製，無法儲存':'無法儲存，請再試一次');
  }
}

function checkSaveDeadline(s) {
  if (!s.saving || now()<s.saving.deadline) return;
  // A late callback must not acknowledge a second save on the same target.
  const copied = s.saving.copied;
  s.saving = null;
  log('Snip · 未收到照片儲存結果');
  dismiss(s,()=>toast(copied?'已複製，請到照片確認儲存結果':'請到照片確認儲存結果'));
}
