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
    await page.setContent(stub.loads[0].replace('\ninit();','\nmark("guide");'));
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
    assert.equal(await page.locator('#speaker').textContent(),'千早愛音');
    assert(await page.locator('#speaker').isVisible());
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
    assert.equal(await page.locator('#speaker').textContent(),'長崎爽世');
    assert(await page.locator('#speaker').isVisible());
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
    // Use one fixed viewport for all six duets. The mock motion manager
    // models the expression restored at motionFinish in the Cubism bridge.
    await page.setViewportSize({...size(),width:size().width*2});
    await page.evaluate(()=>{
      const actor=()=>{
        const face={defaultExpression:'neutral',currentExpression:'neutral',
          resetExpression(){this.active=this.defaultExpression},stopAllExpressions(){this.active=null}};
        const manager={groups:{idle:'idle01'},definitions:{idle01:[{}]},state:{},
          expressionManager:face,stopAllMotions(){this.state.currentGroup=null}};
        return {model:{scale:{set(){}},internalModel:{motionManager:manager},
          async motion(group){manager.state.currentGroup=group},
          expression(group){face.currentExpression=face.active=group},update(){}},w:140,h:187,fade:{alpha:0}};
      };
      homeActor=actor();avatar=homeActor.model;
      resizeModel=layoutActors;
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
        options.space={width:innerWidth/2,span:innerWidth,home:left?innerWidth/2:0,fromLeft:left};
        layoutActors();
        window.originX=avatar.x;
        scenes.splice(0,scenes.length,available[i]);
        window.petTap();
      },{i,left});
      assert.equal(await page.title(),'Pet:duo');
      const early=await page.evaluate(()=>{
        updateScene(100);
        if(avatar.x!==originX)throw Error('resident moved during entry');
        const offset=visitor.model.x-(options.space.fromLeft ? .38 : .62)*innerWidth/2;
        return {offset,opacity:visitor.fade.alpha,visible:visitor.model.visible};
      });
      assert(early.visible && early.opacity>0 && early.opacity<.5);
      assert(Math.abs(early.offset)<24 && (left?early.offset<0:early.offset>0));
      await page.evaluate(()=>updateScene(500));
      for(const percent of [62,35,78,100,62]){
        const spacing=await page.evaluate(duoSpacing=>{
          const line=current;
          window.petTune({duoSpacing});
          const rect=bubble.getBoundingClientRect();
          return {gap:(avatar.x-visitor.model.x)/options.space.width,
            fixed:avatar.x===originX && current===line,
            fits:rect.left>=-1 && rect.right<=innerWidth+1 && speaker.offsetHeight===21};
        },percent);
        assert(Math.abs(spacing.gap-(left?1:-1)*percent/100)<.001);
        assert(spacing.fixed && spacing.fits);
      }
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
      assert(await page.evaluate(()=>scene.phase==='exit' && !current && visitor.fade.alpha===1));
      await page.evaluate(()=>updateScene(180));
      assert(await page.evaluate(()=>visitor.fade.alpha===.5 && visitor.model.visible && avatar.x===originX));
      await page.evaluate(()=>updateScene(500));
      assert(await page.evaluate(()=>!scene && bubble.hidden && !visitor.model.visible && visitor.fade.alpha===0));
      assert(await page.evaluate(()=>[homeActor,visitor].every(a=>{
        const m=a.model.internalModel.motionManager;
        return m.expressionManager.currentExpression==='neutral' && m.state.currentGroup==='idle01';
      })));
      const pair=await page.evaluate(()=>urls.splice(0));
      assert.equal(pair.length,2);
      assert(pair[0].endsWith('_Call_0'+(i%3+1)+'.mp3'));
      assert(pair[1].endsWith('_Res_0'+(i%3+1)+'.mp3'));
    }
    await page.evaluate(()=>{window.petTap();window.petVisible(false)});
    assert(await page.evaluate(()=>!scene && !current && !visitor.model.visible));
    console.log('PASS: six duets, both edges, speaker tags, shared bubble, voice order, exit and hide');
    await page.evaluate(()=>{
      window.petVisible(true);
      window.petTune({custom:true});
      window.urls=[];
    });
    const seen=new Set();
    for(let i=0;i<41;i++){
      const id=await page.evaluate(()=>{
        window.petTap();updateScene(500);
        return scene.story.id;
      });
      assert(!seen.has(id));seen.add(id);
      const turns=require('./custom.json').find(s=>'custom-'+s.id===id).turns;
      for(const [n,[soyo,motion,ja,text]] of turns.entries()){
        await tick(2800);
        const line=await page.evaluate(()=>({
          name:speaker.textContent, text:textBox.textContent, url:urls.shift(),
          fits:textBox.scrollHeight<=textBox.clientHeight, index:scene.index,
          complete:current.typed, group:current.turn.motion
        }));
        assert.equal(line.index,n);
        assert.equal(line.name,soyo?'長崎爽世':'千早愛音');
        assert.equal(line.text,text);
        assert.equal(line.group,motion);
        assert(line.complete && line.fits,text);
        assert(line.url.endsWith('/v040/'+id.slice(7).padStart(2,'0')+'-'+String(n).padStart(2,'0')+'.mp3'));
        await page.evaluate(()=>current.source.onended());
        await tick(400);
      }
      assert(await page.evaluate(()=>scene.phase==='exit' && !current));
      await page.evaluate(()=>updateScene(500));
    }
    assert.equal(seen.size,41);
    console.log('PASS: 41 distinct custom stories, all speakers, captions, motions and voice paths');
    await page.clock.resume();
    const checked=await page.evaluate(()=>{
      options.language='en';
      const all=[...anonLines,...soyoLines,...customScenes.flatMap(s=>s.turns.map(t=>[t.text,voiceRoot+t.clip]))];
      return all.map(([text,url])=>caption(text,url));
    });
    assert.equal(checked.length,430);
    assert(checked.every(t=>t && !/[\u4e00-\u9fff]/.test(t)));
    await page.evaluate(()=>{
      const path=new URL(anonLines[0][1]).pathname;
      acceptCatalog({'\x00page-data':[{playableUrl:path+'?asset=1'}],value:{aux:{voices:{entries:{
        test:{lines:[{text:['ja','Catalog line'],sound:{'\x00':0}}]}
      }}}}});
      if(caption(...anonLines[0])!=='Catalog line') throw Error('cue match');
      options.language='ja';
      if(caption(...anonLines[0])!=='ja') throw Error('Japanese cue match');
      options.language='zh-Hant';
      if(caption(...anonLines[0])!==anonLines[0][0]) throw Error('language');
    });
    const japaneseLines=await page.evaluate(()=>{
      options.language='ja';official.clear();
      const all=[...anonLines,...soyoLines,...customScenes.flatMap(s=>s.turns.map(t=>[t.text,voiceRoot+t.clip]))];
      return all.map(([text,url])=>caption(text,url));
    });
    assert.equal(japaneseLines.length,430);
    assert(japaneseLines.every(t=>t && !/[a-z]{6}/i.test(t)));
    assert.deepEqual(japaneseLines.slice(256),require('./custom.json').flatMap(s=>s.turns.map(t=>t[2])));
    console.log('PASS: 430 English and Japanese fallbacks, international cue priority and Chinese switching');
    await page.goto('about:blank');
    await page.setContent(simulate().loads[0]);
    await page.waitForFunction(()=>document.title.startsWith('Pet:error-'));
    assert(await page.locator('#loadPanel').isVisible());
    await page.locator('#loadPanel').click();
    assert.equal(await page.title(),'Pet:retry');
    assert.deepEqual(errors,[]);
    console.log('PASS: character reveal, layout, long playback, rapid taps, delayed fetch, fallback and failed audio');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
