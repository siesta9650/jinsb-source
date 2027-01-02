// An old choice stored by jinsb must never start a network request by itself
// or switch a free request to a paid key.
const assert=require('node:assert/strict');
const simulate=require('./test.cjs');
const pkg=require('./build.cjs')();
const engines=pkg.prefs.find(p=>p.key==='translateEngine');
assert.deepEqual(engines.options,['Google Translate','Google Cloud']);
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
for(const opts of [{vision:'failed'},{vision:false}]) {
  const s=simulate(opts);s.begin();s.action('translate:10,20,450,220');
  assert(!s.presented&&s.visible);assert.match(s.returns.at(-1),/找不到文字|辨識失敗/);
  assert.equal(s.reads+s.writes.length+s.strings.length+s.photos.length,0);
}
const source=pkg.prefs.find(p=>p.key==='translateSource');
assert.equal(source.default,'自動偵測 / Auto');
assert.deepEqual(source.options,[source.default,...pkg.prefs.find(p=>p.key==='translateTarget').options]);
for(const [choice,code,lang] of [['日本語','ja','ja-JP'],['繁體中文','zh-TW','zh-Hant'],['English','en','en-US'],['舊值','auto'],['ไทย','th']]){
  const s=simulate({translateSource:choice,lines:[' ']});
  s.begin();s.action('translate:10,20,450,220');
  assert.match(s.returns.at(-1),/offerGoogle.*"rows":\[\]/);
  assert(s.returns.at(-1).includes('"source":"'+code+'"'));
  assert.equal(s.auto,!lang);
  if(lang)assert.deepEqual(s.langs,[lang]);
  s.action('google:1:ready');
  s.action('google:2:source:ja');s.action('google:1:source:bogus');
  assert.equal(s.ocr.length,1);
  s.lines=['新しい行'];s.action('google:1:source:ja');
  assert.match(s.returns.at(-1),/updateGoogleSource.*"source":"ja".*新しい行/);
  assert.equal(s.ocr[0],s.ocr[1]);assert.deepEqual(s.langs,['ja-JP']);assert(!s.auto);
  s.action('google:1:ready');s.action('google:1:source:auto');
  assert.equal(s.ocr[0],s.ocr[2]);assert(s.auto);assert.equal(s.captures,1);
  assert(!s.returns.join('').includes('runGoogle'));assert(!s.log.join('').includes('新しい行'));
  s.action('google:1:close');s.action('ocr:10,20,450,220');
  assert.deepEqual(s.strings,['新しい行']);assert(s.auto);
}
console.log('PASS translator choices, previous preference, explicit confirmation, no implicit Cloud and OCR recovery');
