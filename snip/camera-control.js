// Use the physical full click, never the light touch or a volume key.
// A button may be present as a class on devices without the actual control.
function captureButton() {
  return optional(cls('UIApplication').sharedApplication(),'captureHardwareButton');
}
function isCameraControl(button) {
  const actual=captureButton();
  return !!actual && (actual===button || !!optional(button,'isEqual:',actual));
}
function takeCameraClick(button) {
  // Once claimed, never fall through to camera launch, even on failure.
  try {
    if (locked() || optional(button,'_isSOSActive')) return;
    if (guidedAccessActive()!==false) {
      log('Snip · 相機控制未擷取 · 引導使用中或無法確認狀態');
      return;
    }
    const accepted=openEditor();
    log('Snip · 已接手相機控制 · '+(accepted?'已處理':'未擷取'));
  } catch (_) { log('Snip · 相機控制擷取失敗'); }
}

// Own both edges or neither. The owner of a physical press also gets its
// release if the user switches triggers while the button is held.
let cameraPress=null;
function cameraDown(button,orig,stamp,accessibility) {
  if (cameraRoute!=='click' || accessibility || !isCameraControl(button)) return orig();
  if (cameraPress && cameraPress.stamp===stamp) return;
  // A fresh down also recovers from a release lost while disabled.
  cameraPress=null;
  if (!enabled || triggerMode()!=='camera') return orig();
  cameraPress={button,stamp};
  takeCameraClick(button);
}
function cameraUp(button,orig,stamp,downStamp,accessibility) {
  // A single physical control cannot have overlapping clicks. Match its
  // receiver even if the recognizer rounded the down timestamp on release.
  if (cameraRoute!=='click' || accessibility || !cameraPress ||
      (button!==cameraPress.button && !optional(button,'isEqual:',cameraPress.button))) return orig();
  cameraPress=null;
}

// Some tweaks use a separate instance of this class as their own gesture
// target. Never consume those gestures or a half press.
let cameraGestureActive=false;
function cameraGesture(button,orig,recognizer) {
  if (!isCameraControl(button)) return orig();
  const full=cls('SBCaptureHardwareButtonFullPressRecognizer');
  if (!full || !optional(recognizer,'isKindOfClass:',full)) return orig();
  const state=Number(optional(recognizer,'state'));
  if (cameraGestureActive && state!==1) {
    if (state>=3) cameraGestureActive=false;
    return;
  }
  if (!enabled || triggerMode()!=='camera') return orig();
  cameraGestureActive=state===1;
  if (state===1 || state===3) takeCameraClick(button);
}
function installCameraControl() {
  const name='SBCaptureHardwareButton',type=cls(name);
  const down='_handleButtonDownAtTimestamp:isAccessibilityEvent:';
  const up='_handleButtonUpAtTimestamp:forDownTimestamp:isAccessibilityEvent:';
  if (!type) return null;
  if (listen(name,up,cameraUp) && listen(name,down,cameraDown)) return 'click';
  if (cls('SBCaptureHardwareButtonFullPressRecognizer') &&
      listen(name,'_captureButtonGestureRecognizerAction:',cameraGesture)) return 'gesture';
  return null;
}
