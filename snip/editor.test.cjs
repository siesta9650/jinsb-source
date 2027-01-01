// Run with Playwright using CHROME_PATH for an external Chromium build.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const editor = fs.readFileSync(__dirname+'/editor.html','utf8');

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
        for (const selector of ['#modes','#actions','output']) {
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
      await drag(40,113,220,187);
      assert.deepEqual(await rect(),{x:0,y:0,width,height});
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
      await tap('full');await tap('region');
      assert.deepEqual(await rect(),{x:38,y:119,width:229,height:149});
      await tap('ocr');
      assert.match(await page.title(),/:ocr:114,357,687,447$/);
      await page.evaluate(()=>window.resumeEditor(''));
      await tap('copy');
      assert.match(await page.title(),/:copy:114,357,687,447$/);
      await page.evaluate(()=>window.resumeEditor(''));
      await tap('share');
      assert.match(await page.title(),/:share:114,357,687,447$/);
      await page.evaluate(()=>window.resumeEditor(''));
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
      console.log('PASS',width,height,'region/full, move, resize, copy, share, OCR, bounds, touch, rotation and explicit cancel');
    }
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e);process.exitCode=1; });
