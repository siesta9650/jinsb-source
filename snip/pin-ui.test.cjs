const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const {run,open,pin}=require('./pins.test.cjs');
const webkitMode=process.argv.includes('--webkit');
(async()=>{
  const browser=await (webkitMode?webkit:chromium).launch(webkitMode?{}:{executablePath:process.env.CHROME_PATH});
  try{
    for(const [width,height,language,locale] of [[320,568,'English'],[393,852,'繁體中文'],[375,812,'简体中文'],[852,393,'English'],[320,568,undefined,'ja-JP'],[320,568,undefined,'ko-KR'],[320,568,undefined,'es-ES']]){
      const s=run({language,locale,translateEngine:'有道 / Youdao · 咸魚 API',lines:['Good morning.','Nice day.'],
        boxes:[[.1,.8,.5,.12],[.1,.65,.5,.12]]});
      s.begin();
      const page=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
      page.setDefaultTimeout(2500);
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('request',req=>errors.push(req.url()));
      await page.setContent(s.html);
      const tap=id=>page.locator('#'+id).tap();
      // Compare real computed styles with the corresponding capture strip.
      async function appearance(){
        return page.locator('#actions, #actions button:visible, #actions button:visible svg').evaluateAll(els=>
          els.map(el=>{
            const cs=getComputedStyle(el);
            return ['background','color','font','width','height','backdropFilter','borderRadius',
              'boxShadow','padding','gap','transition','animationName','strokeWidth'].map(k=>cs[k]);
          }));
      }
      await tap('full');
      const expected=await appearance();
      assert.equal(await page.locator('#pin + #ocr').textContent(),'OCR');
      await tap('pin');assert.match(await page.title(),/:pin:0,0,1179,2556$/);
      if(language==='简体中文'){
        assert.equal(await page.locator('#pin').textContent(),'钉图');
        assert.equal(await page.locator('#full').textContent(),'全屏');
        assert.equal(await page.locator('#translate').textContent(),'翻译');
        assert.equal(await page.locator('#both').textContent(),'保存并复制');
      }
      const p=pin(s),before=p.photo.image;
      open(s,p);
      await page.goto('about:blank');await page.setContent(s.html);
      assert(!await page.locator('#tools').isVisible()&&!await page.locator('#modes').isVisible());
      const actual=await appearance();
      assert.equal(await page.locator('#actions button:visible').first().getAttribute('id'),'pin');
      assert.equal(await page.locator('#reset').count(),0);
      assert.equal(actual[1][0].includes('rgb(255, 59, 48)'),true);
      for(const [element,style] of [[1,0],[1,1],[1,7],[2,1]])actual[element][style]=expected[element][style];
      assert.deepEqual(actual,expected,'other styles match the full screenshot strip');
      await page.evaluate(()=>window.movePinMenu([60,60,110,65]));
      assert.equal((await page.locator('#actions').boundingBox()).y,139);
      await page.evaluate(h=>window.movePinMenu([60,h-120,110,64]),height);
      assert.equal((await page.locator('#actions').boundingBox()).y,height-120-14-64);
      await page.evaluate(frame=>window.movePinMenu(frame),p.frame);
      const buttons=await page.locator('#actions button:visible').evaluateAll(els=>els.map(b=>{
        const {x,y,right,bottom,width,height}=b.getBoundingClientRect();
        return {id:b.id,y,ok:x>=0&&y>=0&&right<=innerWidth&&bottom<=innerHeight&&width>=44&&height>=44&&
          b.scrollWidth<=width+1&&b.scrollHeight<=height+1};
      }));
      assert.equal(new Set(buttons.map(b=>b.y)).size,1,'menu must be a single row');
      assert.equal(buttons.length,7);assert(buttons.every(b=>b.ok),JSON.stringify(buttons));
      assert.equal(await page.locator('#pin').textContent(),locale?require('./'+locale.slice(0,2)+'.json')['刪除']:language==='English'?'Delete':language==='简体中文'?'删除':'刪除');
      if(process.env.SNIP_SHOT)await page.screenshot({path:'../pin-'+width+'.png'});
      await tap('translate');
      assert.match(await page.title(),/:translate:0,0,318,133$/);
      s.action('translate:0,0,318,133');
      await page.evaluate(s.returns.at(-1));
      assert.match(await page.locator('#googleTitle').textContent(),/Youdao|有道/);
      await page.locator('#googleTarget').selectOption('zh-CN');
      await tap('googleApply');
      assert.match(await page.title(),/google:1:start:zh-CN/);
      s.action('google:1:start:zh-CN');
      s.calls[0].finish([],200,null,{code:200,data:{detail:{translateResult:s.lines.map((src,i)=>[{src,tgt:['早上好','好天气'][i]}])}}});
      await page.evaluate(s.returns.at(-1));
      await page.waitForFunction(()=>document.title.endsWith(':close'));
      s.action('google:1:close');
      await page.evaluate(s.returns.at(-1));
      const chunk=await page.title();assert.match(chunk,/:ink:.*:pin:0,0,318,133:iVBOR/);
      s.action(chunk.split(':').slice(2).join(':'));
      assert(!p.hidden);assert.notEqual(p.photo.image,before);assert.equal(p.photo.image.data.ink,'flattened');
      assert.equal(s.photos.length+s.writes.length+s.shares.length+s.strings.length,0);
      assert.equal(s.pinWindows.length,1);assert.deepEqual(errors,[]);
      await page.goto('about:blank');await page.setContent(s.html);
      await page.touchscreen.tap(width-10,height-14);
      await page.waitForFunction(()=>document.title.endsWith(':cancel'));
      if(language==='简体中文'){
        const {start}=require('./scroll-host.test.cjs');
        const roll=start({captureMode:'長截圖 / Scroll',language});
        await page.goto('about:blank');await page.setContent(roll.html);
        await page.evaluate(()=>window.scrollState(0,0,'position'));
        assert.equal(await page.locator('#add span').textContent(),'开始');
        assert.equal(await page.locator('output').textContent(),'滚动到想开始的位置');
        await page.evaluate(()=>window.scrollState(1,2556,'ready'));
        assert.equal(await page.locator('#add span').textContent(),'接图');
      }
      await page.close();
      console.log('PASS pin menu, translation round-trip and in-place update',width,height);
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
