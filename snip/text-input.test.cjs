// Run after build.cjs. Exercise both host transports with actual browser UI
// and simulated UIKit. A hardware check is still needed for keyboard visibility.
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const simulate=require('./test.cjs');

async function run(browser,bridge,mode){
  const s=simulate({renderer:'ok',textInput:mode,classesAvailable:bridge,material:bridge?'glass':null});
  s.begin();
  const page=await browser.newPage({viewport:{width:393,height:852},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  const errors=[];
  page.setDefaultTimeout(3000);
  page.on('pageerror',err=>errors.push(err.message));
  await page.setContent(s.html);
  await page.evaluate(useBridge=>{
    window.messages=[];
    if(useBridge)window.webkit={messageHandlers:{snipInk:{postMessage:v=>window.messages.push(v)}}};
  },bridge);
  const flush=async()=>{
    for(let i=0;i<3;i++){
      const messages=await page.evaluate(()=>window.messages.splice(0));
      s.title=await page.title();
      for(const msg of messages)s.post(msg);
      s.tick(65);
      if(!s.returns.length)break;
      for(const script of s.returns.splice(0))await page.evaluate(script);
    }
  };
  const el=id=>page.locator('#'+id);
  const tap=async id=>{await el(id).tap();await flush()};
  const checkFrame=async()=>{
    const rect=await el('draft').evaluate(f=>{
      const r=f.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round);
    });
    assert.deepEqual(s.field.frame,rect);
  };
  const finish=async save=>{
    if(!bridge){await tap(save?'applyText':'discardText');return}
    const pair=s.buttons.slice(-2);
    assert.deepEqual(pair.map(b=>b.title),['取消','確定']);
    assert(s.modal);
    pair[+save].tap();await flush();
  };
  assert(!/備用鍵盤|switchKeys|padMode|qwertyuiop|\.string\(\) \|\|/.test(s.html));
  await page.evaluate(()=>window.tool('full'));await flush();
  await tap('text');
  assert.equal(s.windowLevel,2001);
  await page.touchscreen.tap(143,240);await flush();
  if(mode==='unavailable'){
    assert(await el('draft').isVisible());
    await el('draft').fill('文字測試');await tap('applyText');
    assert(await el('textBox').isVisible());
    assert.equal(s.windowLevel,2001);
    assert.deepEqual(errors,[]);await page.close();return;
  }
  assert.equal(!!s.modal,bridge);
  assert.equal(s.windowLevel,0);
  assert(s.field.mounted);
  await checkFrame();
  assert.equal(s.field.value,'');
  s.tick(1900);await flush();
  assert.equal(s.field.focused,mode!=='denied');
  assert.equal(s.focusAttempts,mode==='ok'?1:2);
  assert.equal(s.reloads,mode==='ok'?0:1);
  if(mode==='hidden'||mode==='retry'){
    assert(s.log.some(v=>v.includes('焦點 1 鍵盤高度 34 底部 34')));
  }
  if(mode==='hidden'||mode==='denied'){
    assert.match(await el('textWarning').textContent(),/輕點文字框/);
    assert(s.field.mounted);
    s.field.value='直接輸入';s.tick(800);await flush();
    assert(!await el('textWarning').isVisible());
  }else{
    assert(s.log.some(v=>v.includes('鍵盤高度 325 底部 34')));
    assert(!await el('textWarning').isVisible());
  }
  const label='愛音 🎸\n");window.unexpected=1;//';
  s.field.value=label;s.field.composition='爽世';
  await finish(true);
  assert(!s.field.mounted&&!s.field.focused&&!s.modal);
  assert.equal(s.windowLevel,2001);
  assert(await el('textBox').isVisible());
  assert.equal(await page.evaluate(()=>window.unexpected),undefined);
  await tap('editText');
  assert.equal(s.field.value,label+'爽世');
  assert.deepEqual(s.field.range,[s.field.value.length,0]);
  s.field.value='取消的文字';
  await finish(false);assert(!s.field.mounted);assert.equal(s.windowLevel,2001);
  await tap('editText');assert.equal(s.field.value,label+'爽世');
  s.field.value='長'.repeat(241);
  await finish(true);assert(s.field.mounted);
  assert.match(await el('textWarning').textContent(),/240/);
  s.field.value='草稿\n中文';
  const attemptsBefore=s.focusAttempts;
  s.tick(1800);
  assert.equal(s.focusAttempts,attemptsBefore,'never interrupt ongoing typing');
  s.screen=[0,0,852,393];s.tick(65);
  await page.setViewportSize({width:852,height:393});
  await page.waitForFunction(()=>innerWidth===852);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await flush();await checkFrame();
  assert.equal(s.field.value,'草稿\n中文');
  await finish(true);assert(await el('textBox').isVisible());
  await tap('editText');assert.equal(s.field.value,'草稿\n中文');
  const attempts=s.focusAttempts;
  s.lockComplete();s.tick(2000);
  assert(!s.field.mounted&&!s.field.focused&&!s.visible&&!s.modal);
  assert.equal(s.windowLevel,2001);
  assert.equal(s.focusAttempts,attempts);
  assert.equal(s.photos.length+s.writes.length+s.reads,0);
  assert(!s.log.some(line=>/愛音|爽世|取消的文字|草稿|中文/.test(line)));
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS',bridge?'modal':'inline',mode,'system keyboard, safe-area check, composition, no custom keys, cancel, limit, rotation, lock cleanup');
}

(async()=>{
  const browser=process.argv.includes('--webkit')?await webkit.launch():await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try{
    await run(browser,true,'ok');
    await run(browser,true,'retry');
    await run(browser,true,'hidden');
    await run(browser,false,'denied');
    await run(browser,true,'unavailable');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
