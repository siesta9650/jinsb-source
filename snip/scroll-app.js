// Keep the picker, manual captures, and review independent of the automatic
// scroll machinery. Use the existing SpringBoard foreground property only.
// Starting a display monitor or asking the system-wide accessibility service
// for a hit test here can block the host before it restores the toolbar.
const springID='com.apple.springboard';
function appID(app) {
  const value=typeof app==='string'?app:
    optional(app,'bundleIdentifier')||optional(app,'bundleId')||optional(app,'displayIdentifier');
  return typeof value==='string' && value.length?value:null;
}
function scrollApp() {
  const spring=cls('UIApplication').sharedApplication();
  const app=optional(spring,'_accessibilityFrontMostApplication');
  const id=appID(app)||appID(optional(app,'application'));
  return id && id!==springID?id:null;
}
