// iPhone Duo has two displays. UIScreen.mainScreen and the lock screen manager
// only know the outer one, so follow the display that is in use. On every
// other device nothing here changes the behaviour.
const duo = typeof device !== 'undefined' &&
  (!!device?.duo || /^iPhone19,4$/.test(String(device?.model || '')));
let screen = cls('UIScreen').mainScreen();
function activeScene() {
  if (!duo) return null;
  const app = cls('UIApplication').sharedApplication();
  return optional(optional(app,'windowSceneManager'),'activeDisplayWindowScene');
}
function activeScreen() { return optional(activeScene(),'screen'); }
// A capture stays on the display where it began. Look again only before a new one.
function followDisplay() {
  const current = activeScreen();
  if (current && !current.isEqual_(screen)) {
    screen = current;
    log('Snip · 使用中的螢幕 ' + screen.bounds().slice(2).join('×'));
  }
}
// The phone was folded or opened.
function displayMoved() {
  const current = activeScreen();
  return !!current && !current.isEqual_(screen);
}
function turnedTo() {
  const value = duo ? Number(optional(cls('UIApplication').sharedApplication(),'activeInterfaceOrientation')) : 1;
  return value>=1 && value<=4 ? value : 1;
}

// Plain C calls exist only in the resident engine (Stay without jinsb).
const native = duo && typeof __jinsb !== 'undefined' && typeof callback === 'function' ? __jinsb.tools : null;
const Pointer = native ? callback(()=>{}).constructor : null;

// After a respring the outer display stays locked while the phone is used
// open. Ask for the state of the whole phone: 0 is unlocked. Anything that
// cannot be read counts as locked.
let lockToken = null;
function threeBytes(address) {
  const data = native.wrap(native.nativeAt(native.mo(native.CLASS('NSData'),'dataWithBytes:length:',address,3n).p));
  const digits = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const bits = [...String(data.base64EncodedStringWithOptions_(0))].reduce((n,c)=>n<<6|digits.indexOf(c),0);
  return bits>>16&255 | bits&0xff00 | (bits&255)<<16;
}
function phoneUnlocked() {
  if (!native) return false;
  let room = 0n;
  try {
    room = native.C('calloc',2n,8n);
    // A token of 0 cannot be passed on. Register again for another one.
    for (let i=0;i<3 && !lockToken;i++) {
      if (native.C('notify_register_check',native.mem('com.apple.springboard.lockstate'),room) & 0xffffffffn) return false;
      lockToken = threeBytes(room);
    }
    if (!lockToken) return false;
    native.C('memset',room,0n,16n);
    if (native.C('notify_get_state',BigInt(lockToken),room) & 0xffffffffn) return false;
    return !(native.C('memcmp',room,room+8n,8n) & 0xffffffffn);
  } catch (_) { return false; }
  finally { if (room) native.C('free',room); }
}

// The screenshot service may return the outer display. Read the one in use,
// only after captureAllowed() has agreed. The pixels do not turn with the
// interface, so the image carries its orientation.
function duoSnapshot() {
  if (!native) return null;
  let surface = 0n, pixels = 0n;
  try {
    const made = cls('UIWindow').createIOSurfaceFromScreen_(screen);
    surface = made instanceof Pointer ? made.p : BigInt(made || 0);
    if (!surface) return null;
    pixels = native.C('UICreateCGImageFromIOSurface',surface);
    if (!pixels) return null;
    const w = Number(native.C('CGImageGetWidth',pixels)), h = Number(native.C('CGImageGetHeight',pixels));
    const [, , sw,sh] = screen.bounds(), turn = turnedTo();
    const upright = turn>=3 && (w>h)===(sw>sh);
    log('Snip · 擷取 '+w+'×'+h+' 介面 '+sw+'×'+sh+' 方向 '+turn);
    return cls('UIImage').alloc().initWithCGImage_scale_orientation_(
      new Pointer(pixels),Number(screen.scale()) || 1,upright?0:[0,0,1,2,3][turn]);
  } catch (_) {
    log('Snip · 無法讀取使用中的螢幕');
    return null;
  } finally {
    if (pixels) native.C('CGImageRelease',pixels);
    if (surface) native.C('CFRelease',surface);
  }
}

// A window made here does not turn with the interface on the Duo. Keep the
// window upright and turn its content. frame is always in interface points.
function placeWindow(s,frame) {
  s.frame = frame;
  if (!s.upright) { s.win.setFrame_(frame); return; }
  const turn = s.turn = turnedTo(), side = turn>=3;
  const [, , sw,sh] = screen.bounds(), [x,y,w,h] = frame;
  const dx = x+w/2-sw/2, dy = y+h/2-sh/2;
  const [cx,cy] = [[dx,dy],[dx,dy],[-dx,-dy],[-dy,dx],[dy,-dx]][turn];
  const [W,H] = side?[sh,sw]:[sw,sh], [a,b] = side?[h,w]:[w,h];
  const angle = [0,0,Math.PI,Math.PI/2,-Math.PI/2][turn];
  const c = Math.round(Math.cos(angle)), n = Math.round(Math.sin(angle));
  s.win.setFrame_([W/2+cx-a/2,H/2+cy-b/2,a,b]);
  s.stage.setTransform_([1,0,0,1,0,0]);
  s.stage.setBounds_([0,0,w,h]);
  s.stage.setCenter_([a/2,b/2]);
  s.stage.setTransform_([c,n,-n,c,0,0]);
}
// Keep UIKit from turning these windows a second time.
const uprightOnly = duo ? {
  'shouldAutorotate':['B16@0:8',()=>false],
  'supportedInterfaceOrientations':['Q16@0:8',()=>2]
} : {};
let UprightController = null;
if (duo && typeof newClass === 'function') {
  try { UprightController = newClass('TingSnipUprightController','UIViewController',uprightOnly); } catch (_) {}
}
