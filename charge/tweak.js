// build.cjs replaces this single marker with PNG frames and their playback order.
(() => {
  const clip = __MYGO_CLIP__;
  let active = false, watching = false, pending = null;
  let previous = null, preview = false, lastError = '';
  let overlay = null, player = null, playing = false, generation = 0, deadline = 0;

  function number(key, fallback, low, high) {
    const n = Number(pref(key) ?? fallback);
    return Number.isFinite(n) ? Math.max(low, Math.min(high, n)) : fallback;
  }
  function warn(error) {
    const message = String(error);
    if (message !== lastError) log('MyGO Charge: ' + message);
    lastError = message;
  }
  function stop() {
    generation++;
    playing = false;
    deadline = 0;
    if (overlay) try { overlay.setHidden_(true); } catch (_) {}
    if (!player) return;
    try { player.setHidden_(true); } catch (_) {}
    try { player.stopAnimating(); } catch (_) {}
    try { player.setAnimationImages_(null); } catch (_) {}
    try { player.removeFromSuperview(); } catch (_) {}
  }

  // Use the clock's existing window when locked. Never replace the date or clock.
  function lockWindow() {
    try {
      const manager = cls('SBLockScreenManager');
      if (!manager || !manager.sharedInstance().isUILocked()) return null;
      for (const name of ['SBFLockScreenDateView', 'CSProminentTimeView']) {
        for (const view of views(name)) {
          const win = view.window();
          if (win && !win.isHidden() && win.alpha() > 0.01) return win;
        }
      }
    } catch (_) {}
    return null;
  }

  // A non-key, non-interactive window for the Home Screen and the settings preview.
  function displayWindow() {
    if (overlay) return overlay;
    const app = cls('UIApplication').sharedApplication();
    const screen = cls('UIScreen').mainScreen();
    let scene = null;
    try {
      for (const candidate of app.connectedScenes().allObjects()) {
        if (!candidate.respondsToSelector_('screen') || !candidate.screen().isEqual_(screen)) continue;
        const state = Number(candidate.activationState());
        if (state === 0 || state === 1) scene = candidate;
        if (state === 0) break;
      }
    } catch (_) {}
    const windowClass = cls('UIWindow');
    const win = scene ? windowClass.alloc().initWithWindowScene_(scene)
                      : windowClass.alloc().initWithFrame_(screen.bounds());
    if (!win) throw Error('Unable to create the preview window');
    const clear = cls('UIColor').clearColor();
    win.setHidden_(true);
    win.setUserInteractionEnabled_(false);
    win.setBackgroundColor_(clear);
    win.setOpaque_(false);
    win.setWindowLevel_(2001);
    const controller = cls('UIViewController').alloc().init();
    controller.view().setBackgroundColor_(clear);
    win.setRootViewController_(controller);
    whenGone(win, 'setHidden:', 1);
    overlay = win;
    return win;
  }

  function frames() {
    const ns = cls('NSData'), images = cls('UIImage');
    const distinct = clip.png.map((encoded, i) => {
      const bytes = ns.alloc().initWithBase64EncodedString_options_(encoded, 0);
      const frame = bytes && images.imageWithData_scale_(bytes, 1);
      if (!frame) throw Error('Invalid frame ' + i);
      return frame;
    });
    return clip.order.map(index => distinct[index]);
  }

  function play() {
    if (!active) return;
    stop();
    const token = generation;
    try {
      const host = lockWindow() || displayWindow();
      const [, , width, height] = host.bounds();
      if (!(width > 0 && height > 0)) throw Error('Empty screen bounds');
      const w = Math.min(width, height) * number('width', 70, 30, 100) / 100;
      const h = w * clip.height / clip.width;
      const center = height * number('position', 54, 10, 90) / 100;
      const y = Math.max(0, Math.min(height - h, center - h / 2));
      const duration = clip.seconds * 100 / number('speed', 100, 50, 200);
      if (!player) {
        const view = cls('UIImageView').alloc().initWithFrame_([0, 0, 1, 1]);
        view.setUserInteractionEnabled_(false);
        view.setContentMode_(1);
        view.setOpaque_(false);
        whenGone(view, 'setHidden:', 1);
        player = view;
      }
      player.setFrame_([(width - w) / 2, y, w, h]);
      player.setAnimationImages_(frames());
      player.setAnimationDuration_(duration);
      player.setAnimationRepeatCount_(1);
      host.addSubview_(player);
      player.setHidden_(false);
      if (host === overlay) host.setHidden_(false);
      player.startAnimating();
      playing = true;
      deadline = Date.now() + Math.round(duration * 1000);
      after(duration, () => { if (generation === token) stop(); });
      lastError = '';
    } catch (e) {
      stop();
      warn(e);
    }
  }

  // SpringBoard updates its own AC state on connection and battery changes.
  // The first valid sample establishes a baseline, including on re-enable.
  function sample(controller) {
    try {
      if (!controller || !controller.respondsToSelector_('isOnAC')) return;
      const state = controller.isOnAC();
      if (state !== true && state !== false && state !== 0 && state !== 1) return;
      const connected = !!state;
      const before = previous;
      previous = connected;
      if (before === null || connected === before) return;
      log('MyGO Charge: ' + (connected ? '已接上電源' : '已拔除電源'));
      if (connected) play();
      else if (playing) stop();
    } catch (e) { warn(e); }
  }

  function changed(controller, original) {
    const result = original();
    if (!active || !watching || pending) return result;
    // Leave the system callback before touching the animation. A burst of
    // notifications should read only the settled state. Disable invalidates it.
    const ticket = {};
    pending = ticket;
    try {
      after(0.05, () => {
        if (!active || pending !== ticket) return;
        pending = null;
        if (playing && Date.now() >= deadline) stop();
        sample(controller);
      });
    } catch (e) {
      pending = null;
      warn(e);
    }
    return result;
  }

  function install() {
    const name = 'SBChargingController', event = 'connectedDevicesDidChange:';
    try {
      const type = cls(name);
      if (typeof hook === 'function' && type &&
          type.instancesRespondToSelector_(event) && type.instancesRespondToSelector_('isOnAC') &&
          hook(name, event, changed) !== false) return true;
    } catch (e) { warn(e); }
    warn('無法使用系統電源事件，僅提供手動預覽。');
    return false;
  }

  function enable(on) {
    on = !!on;
    if (active === on) return;
    active = on;
    pending = null;
    previous = null;
    preview = !!pref('preview');
    if (!active) { stop(); return; }
    if (!watching) return;
    try {
      const app = cls('UIApplication').sharedApplication();
      if (app && app.respondsToSelector_('chargingController')) sample(app.chargingController());
      log('MyGO Charge: ' + (previous === null ? '等待首次有效電源狀態' : '已啟用電源事件監測'));
    } catch (e) { warn(e); }
  }

  onPrefs(() => {
    const next = !!pref('preview');
    if (preview === next) return;
    preview = next;
    if (active) play();
  });
  watching = install();
  onSwitch(enable);
  enable(true);
})();
