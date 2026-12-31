// Run with Playwright and Chromium. All audio, network and model calls are mocked.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const simulate=require('./test.cjs');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try {
    const stub=simulate();
    const size=()=>({width:stub.rect[2],height:stub.rect[3]});
    const resting=stub.rect;
    const page=await browser.newPage({viewport:size(),deviceScaleFactor:2});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>r.abort());
    await page.clock.install({time:new Date('2026-01-01T00:00:00Z')});
    await page.clock.pauseAt(new Date('2026-01-01T00:00:02Z'));
    await page.setContent(stub.loads[0]);
    await page.evaluate(()=>{
      avatar={motion(){},expression(){}};
      window.sources=[];
      window.AudioContext=class {
        createGain(){return {connect(){},disconnect(){},gain:{}}}
        createBufferSource(){
          return {connect(){},disconnect(){},start(){sources.push(this)},stop(){this.stopped=true}};
        }
        async decodeAudioData(){return {duration:25}}
      };
      window.response={ok:true,arrayBuffer:async()=>new ArrayBuffer(0)};
      window.fetch=async()=>response;
      window.Audio=class {
        async play(){if(window.failPlay)throw Error();window.media=this;this.onplaying()}
        load(){} pause(){} removeAttribute(){}
      };
      window.longest=petLines.reduce((best,[s],i)=>s.length>petLines[best][0].length?i:best,0);
    });
    const tick=ms=>page.clock.runFor(ms);
    const count=()=>page.locator('#bubbleText span.lit').count();
    const visible=()=>page.locator('#bubble').isVisible();
    const tap=()=>page.evaluate(()=>{window.petBag=[longest];window.petTap()});
    const sync=async()=>{
      stub.title=await page.title();
      const start=stub.activity.length;
      stub.tick();
      await page.setViewportSize(size());
      for(const cmd of stub.activity.slice(start)) if(cmd.includes('petLayout'))await page.evaluate(cmd);
    };
    await page.evaluate(()=>{window.petBag=[longest]});
    await page.mouse.click(60,70);await sync();
    assert.equal(await count(),1);
    assert.equal(await page.title(),'Pet:dialogue');
    await tick(400);
    assert(await count()>1 && await count()<30);
    await tick(20000);
    assert(await visible());
    assert.equal(await count(),await page.locator('#bubbleText span').count());
    assert.equal(await page.evaluate(()=>sources.length),1);
    await page.evaluate(()=>sources[0].onended());
    await tick(1000);assert(await visible());
    await tick(750);assert(!await visible());
    await sync();assert.deepEqual(stub.rect,resting);

    // The earlier network response and ended event cannot affect a newer line.
    await page.evaluate(()=>{window.fetch=()=>new Promise(r=>{window.sendOld=()=>r(response)})});
    await tap();await sync();
    await page.evaluate(()=>{window.fetch=async()=>response});
    await tap();await page.evaluate(()=>sendOld());await tick(100);
    assert.equal(await page.evaluate(()=>sources.length),2);
    await page.evaluate(()=>{window.oldEnd=sources.at(-1).onended});
    await tap();await page.evaluate(()=>oldEnd());await tick(5200);
    assert(await visible());
    assert(await page.evaluate(()=>sources[1].stopped && !sources[2].stopped));
    await page.evaluate(()=>sources.at(-1).onended());
    await tick(1450);await tap();await tick(500);
    assert(await visible());

    // Exercise every line, including explicit line breaks, with the real CSS.
    const overflow=await page.evaluate(()=>{
      const failed=[];
      petLines.forEach((_,i)=>{
        window.petBag=[i];window.petTap();
        if(bubble.getBoundingClientRect().top<stageRect[2] ||
           bubble.getBoundingClientRect().bottom>innerHeight ||
           textBox.scrollHeight>textBox.clientHeight || textBox.scrollWidth>textBox.clientWidth)
          failed.push(i);
      });
      return failed;
    });
    assert.deepEqual(overflow,[]);

    await page.evaluate(()=>{window.fetch=async()=>{throw Error()}});
    await tap();await tick(18000);assert(await visible());
    await page.evaluate(()=>media.onended());await tick(1800);assert(!await visible());
    await sync();
    await page.evaluate(()=>{window.failPlay=true});
    await tap();await sync();await tick(4000);assert(await visible());
    await tick(5200);assert(!await visible());
    // A short clip must not dismiss a line that is still being typed.
    await sync();
    await page.evaluate(()=>{window.failPlay=false});
    await tap();await sync();await tick(50);
    await page.evaluate(()=>media.onended());
    await tick(1850);assert(await visible());
    assert(await count()<await page.locator('#bubbleText span').count());
    await tick(4300);assert(!await visible());
    assert.deepEqual(errors,[]);
    console.log('PASS: character reveal, layout, long playback, rapid taps, delayed fetch, fallback and failed audio');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
