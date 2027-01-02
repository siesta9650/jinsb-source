// Run with Playwright using CHROME_PATH for an external Chromium build.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const editor = require('./build.cjs').editorHTML();

(async () => {
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try {
    for (const [width,height] of [[393,852],[852,393],[320,568],[568,320]]) {
      const page=await browser.newPage({viewport:{width,height},hasTouch:true,deviceScaleFactor:3});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('request',req=>errors.push(req.url()));
      await page.setContent(editor.replace('__SIZE__',JSON.stringify([width*3,height*3])));
      const mouse=page.mouse;
      async function drag(x,y,X,Y) {
        await mouse.move(x,y);
        await mouse.down();
        await mouse.move(X,Y,{steps:3});
        await mouse.up();
      }
      const rect=async()=>page.locator('#box').boundingBox();
      const show=async()=>page.locator('output').textContent();
      const tap=id=>page.locator('#'+id).tap({timeout:1800});
      const checkTools=async()=>{
        const controls=[];
        assert(await page.locator('#actions button:visible').evaluateAll(items=>items.every(b=>
          b.clientWidth>=44&&b.clientHeight>=44&&b.scrollWidth<=b.clientWidth+1&&b.scrollHeight<=b.clientHeight+1)));
        for (const selector of ['#modes','#tools','#actions','output']) {
          const r=await page.locator(selector).boundingBox();
          assert(r.x>=0 && r.y>=0 && r.x+r.width<=width && r.y+r.height<=height,selector);
          for (const a of controls)assert(a.y+a.height<=r.y||r.y+r.height<=a.y||a.x+a.width<=r.x||r.x+r.width<=a.x,selector+' overlaps');
          controls.push(r);
        }
      };
      assert.equal(await page.title(),'Snip:1:layout:0,0,'+width+','+height);
      assert.equal(await page.locator('#region').getAttribute('aria-pressed'),'true');
      assert(!await page.locator('#actions').isVisible());
      await tap('full');
      await checkTools();
      assert.equal(await show(),width*3+' × '+height*3);
      assert(!await page.locator('#reset').isVisible());
      for(const name of ['pen','shape','text','mosaic']){
        await tap(name);
        if(name==='mosaic'){
          await page.evaluate(()=>window.loadMosaic(''));
          assert.match(await page.locator('#hint').textContent(),/重試/);
        }
        const panels=[];
        for(const id of ['#box','#history','#palette','#tools']){
          const p=await page.locator(id).boundingBox();
          assert(p.x>=0&&p.x+p.width<=width&&p.y>=0&&p.y+p.height<=height,id+' exceeds screen');
          for(const a of panels)assert(a.y+a.height<=p.y||p.y+p.height<=a.y||
            a.x+a.width<=p.x||p.x+p.width<=a.x,id+' obscures editing');
          panels.push(p);
        }
        assert(await page.locator('#palette').evaluate(el=>el.scrollWidth<=el.clientWidth));
        if(name==='pen'){
          const p=panels[0];
          await drag(p.x+8,p.y+8,p.x+p.width-8,p.y+p.height-8);
          assert(await page.locator('#ink').isVisible());
          await tap('undo');
        }
      }
      await tap('done');
      await drag(40,113,220,187);
      assert.deepEqual(await rect(),{x:0,y:0,width,height});
      assert.equal(await page.locator('#ocr + #translate').textContent(),'翻譯');
      await tap('translate');
      assert.match(await page.title(),new RegExp(':translate:0,0,'+width*3+','+height*3+'$'));
      assert(await page.locator('#ocr').isDisabled());
      await page.evaluate(()=>window.resumeEditor(''));
      await tap('ocr');
      assert.match(await page.title(),new RegExp(':ocr:0,0,'+width*3+','+height*3+'$'));
      assert(await page.locator('#copy').isDisabled());
      assert(!await page.locator('#cancel').isDisabled());
      await page.evaluate(()=>window.resumeEditor('找不到文字，請重新框選'));
      await checkTools();
      await tap('region');
      assert.equal(await rect(),null);
      await drag(4,4,45,26);
      await checkTools();
      await tap('reset');
      await drag(268,289,38,135);
      assert.deepEqual(await rect(),{x:38,y:135,width:230,height:154});
      assert.equal(await show(),'690 × 462');
      await checkTools();
      // Right edge handle, corner, then move without changing size.
      await drag(268,212,284,225);
      assert.deepEqual(await rect(),{x:38,y:135,width:246,height:154});
      await drag(38,135,55,140);
      await drag(160,210,143,189);
      assert.deepEqual(await rect(),{x:38,y:119,width:229,height:149});
      await tap('full');
      // On short/narrow screens the same touch can land over a newly
      // repositioned save button. It must not dispatch a second action.
      assert.doesNotMatch(await page.title(),/:(?:save|both):/);
      await tap('region');
      assert.deepEqual(await rect(),{x:38,y:119,width:229,height:149});
      await tap('ocr');
      assert.match(await page.title(),/:ocr:114,357,687,447$/);
      await page.evaluate(()=>window.resumeEditor(''));
      await tap('translate');
      assert.match(await page.title(),/:translate:114,357,687,447$/);
      await page.evaluate(()=>window.resumeEditor(''));
      assert.deepEqual(await rect(),{x:38,y:119,width:229,height:149});
      await tap('copy');
      assert.match(await page.title(),/:copy:114,357,687,447$/);
      await page.evaluate(()=>window.resumeEditor(''));
      await tap('share');
      assert.match(await page.title(),/:share:114,357,687,447$/);
      await page.evaluate(()=>window.resumeEditor(''));
      for(const action of ['save','both']){
        await tap(action);
        assert.match(await page.title(),new RegExp(':'+action+':114,357,687,447$'));
        assert(await page.locator('#'+action).isDisabled());
        await page.evaluate(()=>window.resumeEditor(''));
        await tap('full');
        await tap(action);
        assert.match(await page.title(),new RegExp(':'+action+':0,0,'+width*3+','+height*3+'$'));
        await page.evaluate(()=>window.resumeEditor(''));
        await tap('region');
      }
      await tap('reset');
      assert.equal(await rect(),null);
      await drag(5,6,width-2,height-2);
      await checkTools();
      await tap('reset');
      // Touch stream uses a real primary touch pointer.
      const client=await page.context().newCDPSession(page);
      const send=(type,touchPoints)=>client.send('Input.dispatchTouchEvent',{type,touchPoints});
      await send('touchStart',[{x:25,y:145}]);
      await send('touchMove',[{x:241,y:238}]);
      await send('touchEnd',[]);
      await page.waitForFunction(()=>!document.querySelector('#actions').hidden);
      assert.equal(await show(),'648 × 279');
      await page.keyboard.press('Escape');
      assert.doesNotMatch(await page.title(),/:cancel$/);
      await page.setViewportSize({width:height,height:width});
      await page.waitForFunction(()=>document.title.includes(':layout:'));
      assert.equal(await show(),'648 × 279');
      await tap('ocr');
      await tap('cancel');
      assert.match(await page.title(),/:cancel$/);
      assert.deepEqual(errors,[]);
      await page.close();
      console.log('PASS',width,height,'region/full, move, resize, copy, share, OCR, save, save+copy, bounds, touch, rotation and explicit cancel');
    }
    const native=await browser.newPage({viewport:{width:393,height:852},reducedMotion:'reduce'});
    await native.setContent(editor.replace('__SIZE__','[1179,2556]').replace('__TOOLS__','native'));
    assert.match(await native.title(),/^Snip:1:layout:0,0,393,852,\d+,\d+,\d+,54,0,0,0,0,0,1$/);
    const tool=id=>native.evaluate(value=>window.tool(value),id);
    await tool('full');
    assert.match(await native.title(),/:layout:.*?,350,64,1,1$/);
    assert(!await native.locator('#actions').isVisible());
    await tool('both');
    const once=await native.title();
    assert.match(once,/:both:0,0,1179,2556$/);
    await tool('save');assert.equal(await native.title(),once);
    await native.evaluate(()=>window.resumeEditor('儲存失敗'));
    await tool('region');
    await native.mouse.move(38,135);await native.mouse.down();
    assert.match(await native.title(),/,0,0,0,0,0,0,0,0,0,1$/);
    await native.mouse.move(268,289);await native.mouse.up();
    assert.match(await native.title(),/,373,64,0,1$/);
    await tool('translate');
    assert.match(await native.title(),/:translate:114,405,690,462$/);
    await native.evaluate(()=>window.resumeEditor(''));
    await tool('save');
    assert.match(await native.title(),/:save:114,405,690,462$/);
    await native.evaluate(()=>{window.resumeEditor('');window.showWebTools()});
    assert(await native.locator('#actions').isVisible());
    await native.close();
    console.log('PASS native toolbar geometry, reduced motion, bridge, repeat taps and fallback');
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e);process.exitCode=1; });
