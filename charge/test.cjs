// Exercises the published script with a small UIKit model. No device or network needed.
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const feed = JSON.parse(fs.readFileSync(path.join(__dirname, '../source.json'), 'utf8'));
const config = require('./package.json');
assert.equal(new Set(feed.packages.map(p => p.id)).size, feed.packages.length);
assert(feed.packages.some(p => p.id === 'com.ting.mygotime'));
const pkg = feed.packages.find(p => p.id === config.id);
const { script, ...manifest } = pkg;
assert.deepEqual(manifest, config);
assert(!script.includes('__MYGO_CLIP__'));
const source = fs.readFileSync(path.join(__dirname, 'tweak.js'), 'utf8').replace(/\r\n/g, '\n');
const encoded = script.match(/const clip = (.*);/)[1];
assert.equal(script, source.replace('__MYGO_CLIP__', encoded));
const clip = JSON.parse(encoded);
assert.equal(clip.order.length, 70);
assert.equal(clip.seconds, 2.8);
assert(clip.order.every(index => !!clip.png[index]));
for (const str of clip.png) {
  const b = Buffer.from(str, 'base64');
  assert.equal(b.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(b.readUInt32BE(16), clip.width);
  assert.equal(b.readUInt32BE(20), clip.height);
  assert.equal(b.subarray(-8, -4).toString(), 'IEND');
}

// A missing event source must never reactivate the old background poller.
assert.doesNotMatch(script, /\b(?:UIDevice|batteryState|setBatteryMonitoringEnabled_|every)\b/);

function simulate(initial, { locked = false, scene = true, unavailable = '' } = {}) {
  const options = Object.fromEntries(config.prefs.map(p => [p.key, p.default]));
  const sim = { state: initial, locked, plays: 0, windows: 0, pending: [], events: [],
    reads: 0, originals: 0, installs: 0, readError: false,
    errors: [], logs: [], now: 0, settings: options, gone: [], badImage: false };
  const view = () => ({
    hidden: true, interaction: true, frames: null, parent: null,
    setContentMode_() {}, setOpaque_() {}, setWindowLevel_() {}, setBackgroundColor_() {},
    setUserInteractionEnabled_(v) { this.interaction = v; },
    setFrame_(v) { this.rect = Array.from(v); },
    setRootViewController_(v) { this.controller = v; },
    bounds: () => [0, 0, 390, 844], isHidden() { return this.hidden; }, alpha: () => 1,
    setHidden_(v) { this.hidden = v; }, addSubview_(v) { v.parent = this; },
    removeFromSuperview() { this.parent = null; },
    setAnimationImages_(v) { this.frames = v; },
    setAnimationDuration_(v) { this.duration = v; },
    setAnimationRepeatCount_(v) { this.repeat = v; },
    startAnimating() { assert(this.parent && !this.hidden && !this.parent.hidden); sim.plays++; },
    stopAnimating() {}
  });
  function makeWindow() { sim.windows++; return sim.overlay = view(); }
  sim.lock = view();
  sim.lock.hidden = false;
  const screen = { bounds: sim.lock.bounds, isEqual_: other => other === screen };
  const activeScene = { respondsToSelector_: () => true, screen: () => screen, activationState: () => 0 };
  const controller = {
    respondsToSelector_: selector => selector === 'isOnAC',
    isOnAC() {
      sim.reads++;
      if (sim.readError) throw Error('No reading');
      return sim.state;
    }
  };
  const classes = {
    SBChargingController: unavailable === 'class' ? null : {
      instancesRespondToSelector_: sel => sel !== unavailable &&
        ['isOnAC', 'connectedDevicesDidChange:'].includes(sel)
    },
    SBLockScreenManager: { sharedInstance: () => ({ isUILocked: () => sim.locked }) },
    UIScreen: { mainScreen: () => screen },
    UIApplication: { sharedApplication: () => ({
      respondsToSelector_: sel => sel === 'chargingController' && unavailable !== 'initial',
      chargingController: () => controller,
      connectedScenes: () => ({ allObjects: () => scene ? [activeScene] : [] })
    }) },
    UIWindow: { alloc: () => ({ initWithWindowScene_: makeWindow, initWithFrame_: makeWindow }) },
    UIViewController: { alloc: () => ({ init: () => ({ view }) }) },
    UIColor: { clearColor: () => null },
    UIImageView: { alloc: () => ({ initWithFrame_: () => sim.player = view() }) },
    NSData: { alloc: () => ({ initWithBase64EncodedString_options_: b => b }) },
    UIImage: { imageWithData_scale_: b => sim.badImage ? null : { b } }
  };
  vm.runInNewContext(script, {
    Date: { now: () => sim.now }, cls: name => classes[name], views: () => [{ window: () => sim.lock }],
    whenGone: (...args) => sim.gone.push(args), pref: key => options[key],
    log: m => {
      sim.logs.push(m);
      if (!/已啟用電源事件監測|等待首次有效電源狀態|已接上電源|已拔除電源/.test(m)) sim.errors.push(m);
    },
    onSwitch: f => { sim.enable = f; }, onPrefs: f => { sim.apply = f; },
    hook: unavailable === 'hook' ? undefined : (name, selector, fn) => {
      assert.equal(name, 'SBChargingController');
      assert.equal(selector, 'connectedDevicesDidChange:');
      sim.installs++;
      if (unavailable === 'refused') return false;
      if (unavailable === 'error') throw Error('Unsupported');
      sim.onChange = fn;
      return true;
    },
    after: (seconds, f) => {
      if (sim.failSchedule) throw Error('Cannot schedule');
      if (seconds === 0.05) sim.events.push(f);
      else sim.pending.push({ seconds, f });
    }
  }, { timeout: 1500 });
  sim.notify = state => {
    const before = sim.originals, result = {};
    assert.equal(sim.onChange(controller, () => {
      sim.originals++;
      sim.state = state;
      return result;
    }), result);
    assert.equal(sim.originals, before + 1);
  };
  sim.flush = () => sim.events.splice(0).forEach(f => f());
  sim.set = state => { sim.notify(state); sim.flush(); };
  sim.preview = () => { options.preview = !options.preview; sim.apply(); };
  return sim;
}

const s = simulate(false);
assert.equal(s.reads, 1);
assert.equal(s.events.length + s.pending.length, 0);
assert.equal(s.plays, 0);
s.set(null); s.set(true);
assert.equal(s.plays, 1);
assert.equal(s.player.frames.length, 70);
assert.equal(s.player.repeat, 1);
assert.equal(s.player.duration, 2.8);
assert.equal(s.player.frames[52], s.player.frames[69]);
assert(!s.overlay.interaction && !s.player.interaction);
assert.equal(s.pending[0].seconds, 2.8);
s.set(undefined); s.set(true); s.set(1); s.set(true);
assert.equal(s.plays, 1);
s.set(0);
assert(s.overlay.hidden && s.player.hidden && !s.player.parent && !s.player.frames);
s.set(1);
assert.equal(s.plays, 2);
assert.equal(s.windows, 1);
s.pending.shift().f(); // Stale callback must not cancel the new animation.
assert(!s.player.hidden);
s.pending.shift().f();
assert(!s.player.frames && s.overlay.hidden);
s.set(true);
assert.equal(s.plays, 2);
s.locked = true; s.set(false); s.set(true);
assert.equal(s.player.parent, s.lock);
assert.equal(s.windows, 1);
s.now = 3000; s.set(true);
assert(s.player.hidden && !s.lock.hidden);
s.enable(false);
const reads = s.reads;
s.set(false);
assert.equal(s.reads, reads);
s.preview();
assert.equal(s.plays, 3);
s.enable(true); s.enable(true);
assert.equal(s.installs, 1);
assert.equal(s.plays, 3);
s.locked = false;
s.settings.speed = 200; s.settings.width = 100; s.settings.position = 90; s.apply();
assert.equal(s.plays, 3);
s.preview();
assert.equal(s.plays, 4);
assert.equal(s.player.duration, 1.4);
assert.equal(s.player.rect[2], 390);
assert(s.player.rect[1] + s.player.rect[3] <= 844);
s.preview();
assert.equal(s.plays, 5);
s.enable(false); s.pending.forEach(t => t.f());
assert(s.overlay.hidden && !s.player.frames);
assert.deepEqual(s.errors, []);
const b = simulate(null, {scene: false});
b.set(1); b.set(true);
assert.equal(b.plays, 0); // No fake plug-in on first reading.
b.set(false); b.set(true);
assert.equal(b.plays, 1);
b.enable(false);
assert(b.overlay.hidden && !b.player.frames);
assert.deepEqual(b.errors, []);
const fail = simulate(false);
fail.badImage = true; fail.set(true);
assert(fail.overlay.hidden && !fail.player.frames && fail.errors.length === 1);
fail.badImage = false; fail.set(false); fail.set(true);
assert.equal(fail.plays, 1);

const burst = simulate(false);
for (let i = 0; i < 100; i++) burst.notify(true);
assert.equal(burst.originals, 100);
assert.equal(burst.events.length, 1);
assert.equal(burst.reads, 1);
assert.equal(burst.plays, 0);
burst.flush();
assert.equal(burst.reads, 2);
assert.equal(burst.plays, 1);
assert.equal(burst.logs.filter(m => m.includes('已接上電源')).length, 1);
burst.set(false);
burst.notify(true); burst.notify(false); burst.flush();
assert.equal(burst.plays, 1);

const stale = simulate(false);
stale.notify(true);
stale.enable(false);
stale.enable(true); // Already plugged in: no replay.
stale.notify(false);
const old = stale.events.shift();
old();
assert.equal(stale.reads, 2);
stale.flush();
stale.set(true);
assert.equal(stale.plays, 1);
stale.notify(false); stale.enable(false);
const offReads = stale.reads;
stale.flush();
assert.equal(stale.reads, offReads);
assert(stale.overlay.hidden && !stale.player.frames);

const unknown = simulate(false, {unavailable: 'initial'});
assert.match(unknown.logs[0], /等待首次有效電源狀態/);
unknown.set(true);
assert.equal(unknown.plays, 0);
unknown.set(false);
unknown.readError = true;
unknown.set(true); unknown.set(true);
assert.equal(unknown.errors.length, 1);
unknown.readError = false;
unknown.set(2); unknown.set('false'); unknown.set(null);
assert.equal(unknown.plays, 0);
unknown.set(true);
assert.equal(unknown.plays, 1);
const retry = simulate(false);
retry.failSchedule = true;
retry.notify(true);
assert.equal(retry.errors.length, 1);
retry.failSchedule = false;
retry.set(true);
assert.equal(retry.plays, 1);
for (const unavailable of ['class','hook','isOnAC','connectedDevicesDidChange:','refused','error']) {
  const fallback = simulate(false, {unavailable});
  assert.equal(fallback.reads, 0);
  assert.equal(fallback.events.length + fallback.pending.length, 0);
  assert.match(fallback.errors.at(-1), /僅提供手動預覽/);
  fallback.preview();
  assert.equal(fallback.plays, 1);
  fallback.enable(false);
  assert(fallback.overlay.hidden && !fallback.player.frames);
}
console.log('PASS: PNG sequence, event-only monitoring, original call, burst coalescing, stale callbacks, unknown state, plug/unplug, manual fallback, preview, lock screen, suspension, cleanup, decode failure and retry');
