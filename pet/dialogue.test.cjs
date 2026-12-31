// Run with Playwright and Chromium. All audio, network and model calls are mocked.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const simulate=require('./test.cjs');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try {
    const stub=simulate();
    const size=()=>({width:stub.rect[2],height:stub.rect[3]});
    stub.tick();
    const resting=stub.rect;
    const page=await browser.newPage({viewport:size(),deviceScaleFactor:2,hasTouch:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>r.abort());
    await page.clock.install({time:new Date('2026-01-01T00:00:00Z')});
    await page.clock.pauseAt(new Date('2026-01-01T00:00:02Z'));
    await page.setContent(stub.loads[0].replace('"pendingZip":true','"pendingZip":false'));
    await page.evaluate(()=>{
      avatar={motion(){},expression(){}};
      window.sources=[];
      window.resumes=[];
      for(const event of ['pointerdown','pointerup']){
        document.addEventListener(event,e=>window.lastPointer=e.pointerType+':'+event,true);
      }
      window.AudioContext=class {
        state='suspended';
        async resume(){
          resumes.push(window.lastPointer);
          this.state='running';
        }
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
      const start=stub.loads.length;
      stub.tick();
      assert.equal(stub.loads.length,start);
      assert.deepEqual(stub.rect,resting);
    };
    await page.evaluate(()=>{window.petBag=[longest]});
    await page.touchscreen.tap(60,70);await sync();
    assert.deepEqual(await page.evaluate(()=>resumes),['touch:pointerup']);
    assert.equal(await page.evaluate(()=>sources.length),1);
    assert.equal(await count(),1);
    assert.equal(await page.title(),'Pet:guide');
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

    await page.evaluate(()=>{petCtx.state='interrupted'});
    await page.touchscreen.tap(60,70);
    assert.deepEqual(await page.evaluate(()=>resumes),['touch:pointerup','touch:pointerup']);
    assert.equal(await page.evaluate(()=>sources.length),2);
    await page.evaluate(()=>{sources.pop().onended()});
    await tick(6000);
    console.log('PASS: one touch starts one voice on release, including after audio interruption');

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
        if(bubble.getBoundingClientRect().top<innerHeight*.51 ||
           bubble.getBoundingClientRect().bottom>innerHeight ||
           textBox.scrollHeight>textBox.clientHeight || textBox.scrollWidth>textBox.clientWidth)
          failed.push(i);
      });
      return failed;
    });
    assert.deepEqual(overflow,[]);
    const soyoRun=await page.evaluate(()=>{
      petLines=soyoLines;
      window.petBag=[];
      const seen=new Set(),bad=[];
      let previous;
      for(let i=0;i<petLines.length;i++){
        window.petTap();
        const text=textBox.textContent;
        seen.add(text);
        if(current.silent || !current.loading || !petLines[lastLine][1] ||
           textBox.scrollHeight>textBox.clientHeight ||
           textBox.scrollWidth>textBox.clientWidth || bubble.offsetTop<layer.clientHeight*.51)
          bad.push(i);
        previous=text;
      }
      window.petTap();
      return {unique:seen.size,repeated:previous===textBox.textContent,bad};
    });
    assert.deepEqual(soyoRun,{unique:require('./soyo.json').length,repeated:false,bad:[]});
    console.log('PASS: Soyo lines, layout, voice requests, shuffle and no boundary repeat');
    const localRun=await page.evaluate(async()=>{
      const seen=[],files=new Map(),requested=[],originalFetch=window.fetch;
      const clip=name=>({name,_data:{uncompressedSize:8},async:async()=>new Uint8Array(8)});
      for(const path of ['voices/001.mp3','voices/022.m4a','voices/121.wav','voices/004.js','other/005.wav'])
        files.set(path,clip(path));
      indexSoyoVoices(files);
      window.fetch=async url=>{requested.push(url.startsWith('blob:'));return response};
      for(const index of [0,21,120,52]){
        window.petBag=[index];
        window.petTap();seen.push(lastLine);
        for(let j=0;j<16 && !current.source;j++) await Promise.resolve();
        if(!current.source) throw Error('no local voice');
        current.source.onended();
      }
      indexSoyoVoices(new Map());
      window.fetch=originalFetch;
      return {seen,requested};
    });
    assert.deepEqual(localRun,{seen:[0,21,120,52],requested:[true,true,true,false]});
    console.log('PASS: numbered Soyo files take precedence, other lines retain their URLs');
    await page.evaluate(()=>{petLines=soyoLines;window.petBag=[0];window.petTap()});
    await tick(240);
    let baseline;
    for(const percent of [15,36,80]){
      stub.prefs.size=percent;stub.apply();
      await page.setViewportSize(size());
      await page.waitForFunction(()=>Math.abs(layer.getBoundingClientRect().width-innerWidth)<2,
        null,{timeout:3000,polling:25});
      await tick(120);
      const shape=await page.evaluate(()=>{
        const r=bubble.getBoundingClientRect();
        return [r.width/innerWidth,r.height/innerHeight,r.top/innerHeight,
          textBox.getBoundingClientRect().height/innerHeight];
      });
      baseline ||= shape;
      assert(Math.abs(shape[0] - .75 * 136 / 140) < .015);
      assert(shape.every((v,i)=>Math.abs(v-baseline[i])<0.018));
      assert(shape[2]>.51 && shape[2]+shape[1]<1);
    }
    await page.evaluate(()=>{petLines=anonLines;window.petBag=[]});
    stub.prefs.size=36;stub.apply();
    await page.setViewportSize(size());await tick(120);
    console.log('PASS: proportional bubble, type and position at widths 15%, 36% and 80%');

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
    // A pending resume must neither eat a tap nor start stale audio later.
    await page.evaluate(()=>{
      window.media=null;
      window.fetch=async()=>response;
      petCtx.state='suspended';
      petCtx.resume=()=>new Promise(resolve=>{
        window.unblock=()=>{petCtx.state='running';resolve()};
      });
      window.beforeResume=sources.length;
    });
    await page.touchscreen.tap(60,70);await tick(2000);
    assert(await page.evaluate(()=>!!media && current.audio===media));
    await page.evaluate(()=>unblock());await tick(200);
    assert(await page.evaluate(()=>sources.length===beforeResume));
    await page.mouse.click(60,70);
    assert(await page.evaluate(()=>sources.length===beforeResume+1));
    console.log('PASS: stalled resume falls back on the same line without duplicate playback');
    // Use the same player and a simulated native resize. Keep the actual
    // two-turn scripts and bubble DOM, but never contact a media server.
    await page.evaluate(()=>{
      const actor=()=>({model:{scale:{set(){}},motion(){},expression(){},update(){}},w:140,h:187});
      homeActor=actor();avatar=homeActor.model;
      visitor=actor();visitor.model.visible=false;
      options.watch=false;options.chance=0;
      window.urls=[];
      window.fetch=async url=>{urls.push(url);return response};
      window.petTap();
    });
    assert(await page.evaluate(()=>!scene && !current.turn));
    await page.evaluate(()=>{
      options.chance=100;
      window.urls=[];
      window.available=scenes.slice();
      window.petVisible(true);
    });
    for(const [i,id] of [10129,10130,10131,10152,10153,10154].entries()){
      const left=i<3;
      await page.evaluate(({i,left})=>{
        options.space={width:innerWidth,span:innerWidth*2,home:left?innerWidth:0,fromLeft:left};
        scenes.splice(0,scenes.length,available[i]);
        window.petTap();
      },{i,left});
      assert.equal(await page.title(),'Pet:duo');
      await page.setViewportSize({...size(),width:size().width*2});
      await page.evaluate(()=>updateScene(100));
      assert(await page.evaluate(()=>scene.phase==='enter' && visitor.model.visible &&
        (options.space.fromLeft?visitor.model.x<0:visitor.model.x>innerWidth/2)));
      await page.evaluate(()=>updateScene(500));
      await tick(4500);
      const name=()=>page.locator('#speaker').textContent();
      const box=()=>page.locator('#bubble').boundingBox();
      const first=await box();
      assert.equal(await name(),left?'千早愛音':'長崎爽世');
      assert.equal(await page.evaluate(()=>scene.story.id),id);
      assert(await page.evaluate(()=>current.typed && !current.spoken && textBox.scrollHeight<=textBox.clientHeight));
      await page.evaluate(()=>{window.petTap();current.source.onended()});
      await tick(1200);
      assert.equal(await name(),left?'長崎爽世':'千早愛音');
      assert.deepEqual(await box(),first);
      assert.equal(await page.locator('#bubble').count(),1);
      await page.evaluate(()=>current.source.onended());
      await tick(5000);
      assert(await page.evaluate(()=>scene.phase==='exit' && !current));
      await page.evaluate(()=>updateScene(500));
      assert(await page.evaluate(()=>!scene && bubble.hidden && !visitor.model.visible));
      await page.setViewportSize(size());
      const pair=await page.evaluate(()=>urls.splice(0));
      assert.equal(pair.length,2);
      assert(pair[0].endsWith('_Call_0'+(i%3+1)+'.mp3'));
      assert(pair[1].endsWith('_Res_0'+(i%3+1)+'.mp3'));
    }
    await page.evaluate(()=>{window.petTap();window.petVisible(false)});
    assert(await page.evaluate(()=>!scene && !current && !visitor.model.visible));
    console.log('PASS: six duets, both edges, speaker tags, shared bubble, voice order, exit and hide');
    await page.clock.resume();
    const menu=simulate();
    menu.prefs.sourceMode='長崎爽世';menu.apply();
    await page.goto('about:blank');
    await page.setContent(menu.loads.at(-1));
    assert(await page.locator('#loadPanel').isVisible());
    await page.evaluate(()=>window.petZipChunk('AAAA',6));
    assert.equal(await page.locator('#loadCount').textContent(),'50%');
    await page.evaluate(()=>window.petZipChunk('AAAA',6));
    assert.equal(await page.locator('#loadCount').textContent(),'100%');
    await page.evaluate(()=>window.petZipDone());
    assert.equal(await page.title(),'Pet:error-zip-header');
    assert(await page.locator('#loadPanel').isVisible());
    assert.deepEqual(errors,[]);
    console.log('PASS: character reveal, layout, long playback, rapid taps, delayed fetch, fallback and failed audio');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
