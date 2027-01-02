// An old choice stored by jinsb must never start a network request by itself
// or switch a free request to a paid key.
const assert=require('node:assert/strict');
const simulate=require('./test.cjs');
const pkg=require('./build.cjs')();
const engines=pkg.prefs.find(p=>p.key==='translateEngine');
assert.deepEqual(engines.options,['Google Translate','Google Cloud','DeepL','有道 / Youdao · 咸魚 API','DeepSeek','Microsoft Translator','OpenAI']);
assert.equal(pkg.prefs.find(p=>p.key==='askTranslateTarget').default,true);
assert.equal(pkg.prefs.find(p=>p.key==='deeplKey').default,'');
assert.equal(engines.default,'Google Translate');
assert(!/LTUITranslation|TranslationUIServices|iOS Translate|presentTranslation|snipCloseTranslation/.test(JSON.stringify(pkg)));
const key='unused-cloud-key';
for(const translateEngine of ['iOS Translate','Google Translate','']){
  const s=simulate({translateEngine,googleCloudKey:key,translateTarget:'日本語'});
  s.begin();s.action('translate:120,540,900,1110');
  assert.equal(s.ocr.length,1);
  assert.deepEqual(s.ocr[0].first,[120,540]);
  assert(!s.presented);assert(!s.html.includes(key));
  const offer=s.returns.at(-1);
  assert.match(offer,/window.offerGoogle.*"target":"ja","cloud":false/);
  assert.match(s.html,/connect-src https:\/\/translate.googleapis.com\/translate_a\/single;/);
  s.action('google:1:ready');s.tick(12000);
  assert.equal(s.returns.length,1);
  s.action('google:1:close');
  assert.equal(s.returns.at(-1),'window.resumeEditor("")');
  assert(!s.returns.join('').includes(key));
  assert.equal(s.reads+s.writes.length+s.strings.length+s.photos.length,0);
  s.action('ocr:120,540,900,1110');
  assert.deepEqual(s.strings,['第一行\nLine two']);assert.equal(s.captures,1);
}
for(const opts of [{lines:[]},{lines:[' ']},{vision:'failed'},{vision:false}]) {
  const s=simulate(opts);s.begin();s.action('translate:10,20,450,220');
  assert(!s.presented&&s.visible);assert.match(s.returns.at(-1),/找不到文字|辨識失敗/);
  assert.equal(s.reads+s.writes.length+s.strings.length+s.photos.length,0);
}
console.log('PASS translator choices, previous preference, explicit confirmation, no implicit Cloud and OCR recovery');
