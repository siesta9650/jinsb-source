// Drive the installed package with the paired button callbacks and the
// recognizer fallback. Any native callback here could launch the Camera app.
const assert=require('node:assert/strict');
const simulate=require('./test.cjs');
const camera='相機控制 / Camera Control';
const run=options=>simulate({model:'iPhone17,3',trigger:camera,...options});
for(const cameraPath of ['click','gesture']){
  const count=cameraPath==='click'?2:1;
  for(const trigger of [undefined,'動作按鈕 / Action Button','三按側鍵 / Triple-click']){
    const s=run({trigger,cameraPath});s.clickCamera();
    assert.equal(s.nativeCamera.length,count);assert.equal(s.captures,0);
    s.trigger=camera;s.change();
    assert(s.log.at(-1).includes('相機控制 · '+cameraPath));
    assert.equal(s.press(),57);assert.equal(s.triple(),43);assert.equal(s.hold(),72);
    s.clickCamera();s.clickCamera();s.tick(500);
    assert.equal(s.captures,1);assert(s.visible);assert.equal(s.nativeCamera.length,count);
    s.action('copy:120,540,900,1110');
    assert.equal(s.writes.length,1);assert.equal(s.photos.length,0);
    s.enable(false);s.clickCamera();assert.equal(s.nativeCamera.length,2*count);
  }
  for(const test of ['lock','sos','guided','unknown','denied','profile','failure']){
    const s=run({cameraPath,allowed:test!=='denied',profileAllowed:test!=='profile',
      guided:test==='unknown'?null:test==='guided',snapshotKind:test==='failure'?'nil':'wrapper'});
    s.locked=test==='lock';s.sos=test==='sos';s.clickCamera();s.tick(500);
    assert.deepEqual(s.nativeCamera,[],test);
    assert.equal(s.captures,test==='failure'?1:0);
    assert.equal(s.photos.length+s.writes.length+s.shares.length,0);
  }
}
{
  const s=run();s.cameraDown();s.trigger='截圖鍵 / Screenshot';s.change();s.cameraUp();
  assert.deepEqual(s.nativeCamera,[]);assert.equal(s.captures,1);
  s.clickCamera();assert.equal(s.nativeCamera.length,2);
}
{
  const s=run();s.cameraDown(true);s.cameraUp(true);
  assert.equal(s.nativeCamera.length,2);assert.equal(s.captures,0);
}
{
  const s=run();s.cameraDown();s.cameraUp(false,{});
  assert.equal(s.nativeCamera.length,1);
  s.cameraUp(false,s.cameraControl,0.001);
  assert.equal(s.nativeCamera.length,1);assert.equal(s.captures,1);
  s.cameraUp();assert.equal(s.nativeCamera.length,2);
}
{
  const s=run({cameraPath:'gesture'});
  s.cameraGesture(3,false);s.cameraGesture(3,true,{}); // light touch and another tweak's target
  assert.equal(s.nativeCamera.length,2);assert.equal(s.captures,0);
  s.cameraGesture(1);s.cameraGesture(2);s.cameraGesture(3);
  assert.equal(s.captures,1);assert.equal(s.nativeCamera.length,2);
  assert.equal(s.log.filter(line=>line.includes('已接手相機控制')).length,1);
}
for(const opts of [{model:'iPhone15,4'},{model:'iPhone16,1'},{cameraPath:'absent'},{cameraPath:'partial'},{cameraPath:'missing'}]){
  const s=run(opts);assert(s.log.some(line=>line.includes('無法使用相機控制')));
  s.clickCamera();s.tick(500);
  assert.equal(s.captures,0);assert.equal(s.nativeCamera.length,2);assert.equal(s.press(),57);
}
console.log('PASS Camera Control trigger isolation, press/release pairing, no Camera fallback on failure, lock and policy, shared gesture targets and unsupported devices');
