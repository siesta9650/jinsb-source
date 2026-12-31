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

function simulate(initial, locked = false, monitored = false, scene = true) {
  const options = Object.fromEntries(config.prefs.map(p => [p.key, p.default]));
  const sim = { state: initial, locked, monitored, plays: 0, windows: 0, pending: [],
    errors: [], now: 0, settings: options, gone: [], badImage: false };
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
  const device = { batteryState: () => sim.state, isBatteryMonitoringEnabled: () => sim.monitored,
    setBatteryMonitoringEnabled_: enabled => { sim.monitored = enabled; } };
  const classes = {
    UIDevice: { currentDevice: () => device },
    SBLockScreenManager: { sharedInstance: () => ({ isUILocked: () => sim.locked }) },
    UIScreen: { mainScreen: () => screen },
    UIApplication: { sharedApplication: () => ({ connectedScenes: () => ({ allObjects: () => scene ? [activeScene] : [] }) }) },
    UIWindow: { alloc: () => ({ initWithWindowScene_: makeWindow, initWithFrame_: makeWindow }) },
    UIViewController: { alloc: () => ({ init: () => ({ view }) }) },
    UIColor: { clearColor: () => null },
    UIImageView: { alloc: () => ({ initWithFrame_: () => sim.player = view() }) },
    NSData: { alloc: () => ({ initWithBase64EncodedString_options_: b => b }) },
    UIImage: { imageWithData_scale_: b => sim.badImage ? null : { b } }
  };
  vm.runInNewContext(script, {
    Date: { now: () => sim.now }, cls: name => classes[name], views: () => [{ window: () => sim.lock }],
    whenGone: (...args) => sim.gone.push(args), log: m => sim.errors.push(m), pref: key => options[key],
    onSwitch: f => { sim.enable = f; }, onPrefs: f => { sim.apply = f; },
    every: (seconds, f) => { assert(!sim.tick); sim.tick = f; return () => { sim.tick = null; }; },
    after: (seconds, f) => sim.pending.push({ seconds, f })
  }, { timeout: 1500 });
  sim.set = state => { sim.state = state; sim.tick(); };
  sim.preview = () => { options.preview = !options.preview; sim.apply(); };
  return sim;
}

const s = simulate(1);
assert(s.monitored);
assert.equal(s.plays, 0);
s.set(0); s.set(2);
assert.equal(s.plays, 1);
assert.equal(s.player.frames.length, 70);
assert.equal(s.player.repeat, 1);
assert.equal(s.player.duration, 2.8);
assert.equal(s.player.frames[52], s.player.frames[69]);
assert(!s.overlay.interaction && !s.player.interaction);
assert.equal(s.pending[0].seconds, 2.8);
s.set(0); s.set(2); s.set(3); s.set(2);
assert.equal(s.plays, 1);
s.set(1);
assert(s.overlay.hidden && s.player.hidden && !s.player.parent && !s.player.frames);
s.set(3);
assert.equal(s.plays, 2);
assert.equal(s.windows, 1);
s.pending.shift().f(); // Stale callback must not cancel the new animation.
assert(!s.player.hidden);
s.pending.shift().f();
assert(!s.player.frames && s.overlay.hidden);
s.set(2);
assert.equal(s.plays, 2);
s.locked = true; s.set(1); s.set(2);
assert.equal(s.player.parent, s.lock);
assert.equal(s.windows, 1);
s.now = 3000; s.tick();
assert(s.player.hidden && !s.lock.hidden);
s.enable(false);
assert(!s.monitored && !s.tick);
s.preview();
assert.equal(s.plays, 3);
s.enable(true); s.enable(true);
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
const b = simulate(0, false, true, false);
b.set(2); b.set(3);
assert.equal(b.plays, 0); // No fake plug-in on first reading.
b.set(1); b.set(2);
assert.equal(b.plays, 1);
b.enable(false);
assert(b.monitored && !b.tick);
assert.deepEqual(b.errors, []);
const fail = simulate(1);
fail.badImage = true; fail.set(2);
assert(fail.overlay.hidden && !fail.player.frames && fail.errors.length === 1);
fail.badImage = false; fail.set(1); fail.set(2);
assert.equal(fail.plays, 1);
console.log('PASS: published PNG sequence, initial state, unknown/full transitions, single play, unplug, replug, preview, lock window, timer suspension, disable, restore, decode failure and retry');
