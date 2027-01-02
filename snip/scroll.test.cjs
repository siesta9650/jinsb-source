// Run the shipped scroll UI and matcher on real decoded PNG probes.
const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict');
const build=require('./build.cjs');
const {start}=require('./scroll-host.test.cjs');
const simulate=require('./test.cjs');
const useWebKit=process.argv.includes('--webkit');

function samplePages(){
  const sheet=document.createElement('canvas');
  const H=2556,W=1179;
  sheet.width=W;sheet.height=H*3;
  const c=sheet.getContext('2d');
  c.fillStyle='#fff';c.fillRect(0,0,W,sheet.height);
  for(let n=0,y=0;y<sheet.height-20;n++){
    c.fillStyle=['#353f6d','#2aabb3','#af3879','#496a53'][n%4];
    c.fillRect(42,y+34,139,125);
    c.fillStyle='#212940';c.font='bold 58px sans-serif';
    c.fillText('Page '+(n+1)+' · '+['Heading','Example','Details','Another topic','Notes'][n%5],219,y+85);
    c.font='41px sans-serif';c.fillStyle='#434b5d';
    c.fillText('A sentence with '+(n*53)+' words. '+('Example '.repeat(n%4)),220,y+151);
    if(n%5===2){
      const g=c.createLinearGradient(64,y+160,W-64,y+509);
      g.addColorStop(0,'#5a62ff');g.addColorStop(1,'#9bfffe');
      c.fillStyle=g;c.fillRect(75,y+209,W-148,286);y+=340;
    }
    y+=212+(n*73%79);
  }
  function frame(offset,style='normal'){
    const src=document.createElement('canvas');
    src.width=W;src.height=H;
    const ctx=src.getContext('2d');
    ctx.drawImage(sheet,0,-offset);
    if(style==='repeat'){
      ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);
      ctx.fillStyle='#212529';
      for(let i=-offset%300;i<H;i+=300)ctx.fillRect(130,i,900,119);
    }
    if(style==='blank'){ctx.fillStyle='#eee';ctx.fillRect(0,0,W,H)}
    ctx.fillStyle='#11223b';ctx.fillRect(0,0,W,style==='bar'?120:274);
    ctx.fillStyle='#d2d4d9';ctx.fillRect(0,H-207,W,207);
    ctx.font='47px system-ui';ctx.fillText('9:4'+(offset?2:1),54,87);
    if(offset){ctx.fillStyle='#999';ctx.fillRect(W-11,600+offset/2,8,210)}

    const probe=document.createElement('canvas');
    probe.width=64;probe.height=H;
    const out=probe.getContext('2d');
    out.drawImage(src,0,0,64,H);
    return probe.toDataURL('image/png').split(',')[1];
  }
  window.framePNG=frame;
}

// Pass the packaged plugin's actual WK calls to the toolbar and relay its
// document titles back. Supply the test page at the simulated app's offset
// instead of the native mock's placeholder PNGs.
async function scrollFlow(browser,mode){
  const s=mode==='unavailable'?start({},s=>s.app=null):start();
  const page=await browser.newPage({viewport:{width:356,height:96},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(4000);
  await page.setContent(s.html);
  await page.evaluate(samplePages);
  const initial=507;
  let i=s.returns.length-1,base=initial,id=0;
  async function deliver(){
    while(i<s.returns.length){
      const [,name,json]=/^window\.(\w+)\((.*)\)$/.exec(s.returns[i++]);
      const args=JSON.parse('['+json+']');
      const title=await page.evaluate(async({name,args,base,offset})=>{
        if(name==='comparePages'){
          args.splice(-2,2,framePNG(base),framePNG(offset));
        }
        await window[name](...args);
        return document.title;
      },{name,args,base,offset:s.offset});
      if(name==='comparePages'){s.title=title;s.tick(100)}
    }
  }
  await deliver();
  assert(await page.locator('#done').isHidden());
  assert.equal(await page.locator('#auto').count(),0);
  assert.equal(await page.locator('#add').textContent(),'開始');
  s.offset=initial;s.tick(3100);assert.equal(s.captures,1);
  await page.locator('#add').tap();
  s.title=await page.title();s.tick(450);await deliver();
  assert.equal(s.captures,2);assert(await page.locator('#done').isVisible());
  assert(s.visible);
  assert(await page.locator('#add').isEnabled());
  for(const distance of [920,809]){
    s.offset+=distance;s.tick(5000);
    assert.equal(s.captures,id+2);
    await page.locator('#add').tap();s.title=await page.title();s.tick(260);
    assert(s.returns.at(-1).includes('comparePages('+(++id)+','));
    await deliver();
    base+=distance;
    assert.equal(await page.locator('output').textContent(),'往下捲半頁，停穩後點接圖');
    assert((await page.locator('output').boundingBox()).width>100);
    assert.match(await page.locator('strong').textContent(),new RegExp((2556+base-initial)+' px$'));
  }
  await page.locator('#done').tap();
  s.title=await page.title();s.tick(400);
  assert.equal(s.displayed.data.height,4285);
  assert(s.displayed.data.rows.every((value,y)=>value===(y<172?'header':y>=4285-150?'footer':initial+y)));
  assert.equal(s.photos.length+s.writes.length+s.sounds.length,0);
  await page.close();
  console.log('PASS Pick start → '+mode+' → real PNG joins → Done, every output row');
}

(async()=>{
  const browser=useWebKit?await webkit.launch():await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try{
    for(const mode of ['manual','unavailable'])await scrollFlow(browser,mode);
    // Verify the actual packaged pages received on a shortcut, not just
    // manually toggling Full screen after the region editor has opened.
    for(const [width,language] of [[296,'English'],[356,'繁體中文']]){
      const s=start({captureMode:'長截圖 / Scroll',language});
      const direct=await browser.newPage({viewport:{width,height:96},hasTouch:true,isMobile:true});
      direct.setDefaultTimeout(3000);
      await direct.setContent(s.html);
      assert(await direct.locator('#full').isDisabled());
      for(const choice of ['region','full']){
        await direct.evaluate(()=>scrollState(0,0,'position'));
        assert(await direct.locator('#'+choice).isVisible());
        assert(await direct.evaluate(()=>document.body.scrollWidth<=innerWidth &&
          [...document.querySelectorAll('button:not([hidden])')].every(el=>
            el.clientWidth>=44 && el.clientHeight>=44 && el.scrollWidth<=el.clientWidth+1)));
        await direct.locator('#'+choice).tap();
        assert((await direct.title()).endsWith(':'+choice));
      }
      await direct.evaluate(()=>scrollState(1,2556,'ready'));
      assert(await direct.locator('#region').isHidden()&&await direct.locator('#full').isHidden());
      await direct.close();
      const host=simulate({captureMode:'全螢幕 / Full screen',language});host.begin();
      const p=await browser.newPage({viewport:{width:393,height:852},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
      await p.setContent(host.html);
      assert.equal(await p.locator('#full').getAttribute('aria-pressed'),'true');
      assert(await p.locator('#actions').isVisible()&&await p.locator('#long').isVisible());
      assert.equal(await p.locator('output').textContent(),'1179 × 2556');
      await p.locator('#region').tap();
      assert(await p.locator('#actions').isHidden());
      await p.locator('#full').tap();await p.locator('#copy').tap();
      assert.match(await p.title(),/:copy:0,0,1179,2556$/);
      await p.close();
    }
    console.log('PASS direct Scroll and Full screen defaults, short toolbars and switching before capture');
    for(const [width,lang] of [[296,'en'],[356,'zh-Hant'],[296,'ja'],[296,'ko'],[296,'es'],[296,'zh-Hans']]){
      const page=await browser.newPage({viewport:{width,height:96},hasTouch:true,isMobile:true});
      page.setDefaultTimeout(4500);
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      const labels=lang==='zh-Hant'?{}:require('./'+lang+'.json');
      await page.setContent(build.scrollHTML().replace('/*__WORDS__*/{}',()=>JSON.stringify(labels)).replace('lang="zh-Hant"','lang="'+lang+'"'));
      assert.match(await page.title(),/Scroll:1:ready/);
      for(const key of ['position','starting','busy','ready','same','overlap','ambiguous','denied','limit','undo','retry','finish','finishFailed']){
        const fits=await page.evaluate(key=>{
          const initial=['position','starting'].includes(key);
          scrollState(initial?0:10,initial?0:14526,key,key==='limit');
          const header=document.querySelector('header');
          return header.scrollWidth<=header.clientWidth+1&&document.body.scrollWidth<=innerWidth&&
            [...document.querySelectorAll('button:not([hidden])')].every(b=>b.clientWidth>=44&&b.clientHeight>=44&&b.scrollWidth<=b.clientWidth+1);
        },key);
        assert(fits,lang+' layout '+key);
        const warning=['same','overlap','ambiguous','denied','limit','retry','finishFailed'].includes(key);
        const output=page.locator('output');
        assert((await output.boundingBox()).width>100);
        assert.equal(await output.evaluate(el=>getComputedStyle(el).color),warning?'rgb(255, 210, 145)':'rgb(255, 255, 255)');
        if(key==='overlap')assert.equal(await output.textContent(),labels['重疊太少，往回捲一些']||'重疊太少，往回捲一些');
        if(!['position','starting'].includes(key))assert.match(await page.locator('strong').textContent(),/^10.*14526 px$/);
      }
      await page.evaluate(()=>window.scrollState(0,0,'position'));
      assert(await page.locator('#undo').isHidden()&&await page.locator('#done').isHidden());
      assert.equal(await page.locator('#add').textContent(),labels['開始']||'開始');
      await page.locator('#add').tap();assert.match(await page.title(),/:add$/);
      await page.evaluate(()=>window.scrollState(0,0,'starting'));
      assert(await page.locator('#add').isDisabled());
      await page.evaluate(()=>window.scrollState(1,2556,'ready'));
      assert(await page.locator('#undo').isDisabled());
      assert((await page.locator('output').boundingBox()).width>1);
      await page.locator('#add').tap();
      assert.match(await page.title(),/:add$/);assert(await page.locator('#add').isDisabled());
      await page.evaluate(samplePages);
      await page.evaluate(()=>window.scrollState(1,2556,'ready'));
      assert.equal(await page.locator('#auto').count(),0);
      await page.evaluate(()=>scrollState(10,12155,'limit',true));
      assert(await page.locator('#add').isDisabled());
      assert(await page.locator('#done').isEnabled());
      await page.evaluate(()=>scrollState(1,2556,'ready'));
      const trials=[[1331,'normal'],[100,'normal'],[774,'normal'],[1264,'bar'],[0,'normal'],[2512,'normal'],[749,'repeat'],[940,'blank']];
      for(const [d,style] of trials){
        const match=await page.evaluate(async([d,style])=>{
          const a=framePNG(0,style==='bar'?'normal':style),b=framePNG(d,style);
          await comparePages(8,2556,a,b);
          return document.title.split(':').pop();
        },[d,style]);
        if(!d||d>2400||['repeat','blank'].includes(style)){
          assert.match(match,/^(same|overlap|ambiguous)$/,lang+' '+style+' '+d+': '+match);
        }else{
          const [shift,cut]=match.split(',').map(Number);
          assert.equal(shift,d,lang+' '+style+' '+match);
          assert(cut>=120&&cut+d<2556-207,'cut touches a fixed bar');
        }
      }
      await page.evaluate(()=>window.scrollState(2,3887,'ready'));
      await page.locator('#undo').tap();assert.match(await page.title(),/:undo$/);
      await page.evaluate(()=>window.scrollState(2,3887,'ready'));
      await page.locator('#done').tap();assert.match(await page.title(),/:done$/);
      await page.evaluate(async()=>{
        scrollState(2,3887,'busy');
        const a=framePNG(0),b=framePNG(950);
        const job=comparePages(15,2556,a,b);
        document.querySelector('#cancel').click();
        await job;await comparePages(16,2556,a,b);
      });
      assert.match(await page.title(),/:cancel$/);
      assert.deepEqual(errors,[]);
      await page.close();
      console.log('PASS real PNG matching, stationary bars, short moves, repeated rows, blank and overscroll',lang,width);
    }
    const page=await browser.newPage({viewport:{width:393,height:852}});
    const html=build.editorHTML().replace('__TOOLS__','web');
    await page.setContent(html.replace('__SIZE__','[1179,2556]'));
    await page.locator('#long').click();
    assert.match(await page.title(),/:long$/);
    await page.goto('about:blank');
    await page.setContent(html.replace('__LONG__','yes').replace('__SIZE__','[1179,6162]'));
    assert(await page.locator('#long').isHidden());
    assert(await page.locator('#region').isVisible());
    assert(await page.locator('#full').isVisible());
    assert.equal((await page.locator('#full').textContent()).trim(),'長圖');
    assert.equal(await page.locator('#full').getAttribute('aria-pressed'),'true');
    await page.locator('#translate').click();
    assert.match(await page.title(),/translate:0,0,1179,6162$/);
    await page.evaluate(()=>window.resumeEditor(''));
    await page.locator('#region').click();
    assert.equal(await page.locator('#region').getAttribute('aria-pressed'),'true');
    await page.locator('#full').click();
    await page.locator('#save').click();
    assert.match(await page.title(),/save:0,0,1179,6162$/);
    console.log('PASS long-image review defaults to the entire stitched output');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
