// Run with Playwright using CHROME_PATH for an external Chromium build.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const editor = fs.readFileSync(__dirname+'/editor.html','utf8');

(async () => {
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try {
    for (const [width,height] of [[393,852],[852,393],[320,568]]) {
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
        for (const selector of ['nav','output']) {
          const r=await page.locator(selector).boundingBox();
          assert(r.x>=0 && r.y>=0 && r.x+r.width<=width && r.y+r.height<=height,selector);
        }
      };
      assert.equal(await page.title(),'Snip:1:layout:0,0,'+width+','+height);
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
      await page.waitForFunction(()=>!document.querySelector('nav').hidden);
      assert.equal(await show(),'648 × 279');
      await tap('cancel');
      assert.match(await page.title(),/:cancel$/);
      assert.deepEqual(errors,[]);
      await page.close();
      console.log('PASS',width,height,'draw, resize, move, copy, share, reset, bounds, touch and cancel');
    }
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e);process.exitCode=1; });
