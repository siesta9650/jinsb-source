const assert=require('node:assert/strict');
const simulate=require('./test.cjs'),install=require('./deepl.test.cjs');
const youdao='有道 / Youdao · 咸魚 API';
const settings={deepseekKey:'sk-private-deep',openAIKey:'sk-private-open',azureKey:'private-ms',azureRegion:'eastasia'};
const lines=['Good morning.','Have a nice day.'];
function create(translateEngine,opts={}) {
  const s=simulate({lines,translateEngine,renderer:'ok',boxes:[[.1,.82,.5,.04],[.1,.77,.5,.04]],
    setup(s,...args){Object.assign(s,settings,opts);install(s,...args)}});
  s.begin();s.action('translate:0,0,1179,2556');s.action('google:1:ready');
  assert.equal(s.calls.length,0);assert.match(s.html,/connect-src 'none'/);
  s.action('google:1:start:zh-CN');
  return s;
}
const answer=['早上好。','祝你过得愉快。'];
for (const engine of [youdao,'Microsoft Translator','DeepSeek','OpenAI']) {
  const s=create(engine);
  assert.equal(s.calls.length,1);
  const {request:r,finish}=s.calls[0];
  assert.equal(r.method,'POST');
  let data;
  if(engine===youdao) {
    assert.deepEqual(r.headers,{'Content-Type':'application/json'});
    assert.equal(r.url,'https://apii.xianyuw.cn/api/v1/youdao-translate');
    assert.deepEqual(r.body,{text:lines.join('\n'),from:'auto',to:'zh-CHS'});
    data={code:200,data:{result:answer[0],detail:{translateResult:lines.map((src,i)=>[{src,tgt:answer[i]}])}}};
  } else if(engine==='Microsoft Translator'){
    assert.equal(r.headers['Ocp-Apim-Subscription-Key'],settings.azureKey);
    assert.equal(r.headers['Ocp-Apim-Subscription-Region'],'eastasia');
    assert.match(r.url,/to=zh-Hans$/);
    assert.deepEqual(r.body,[{Text:lines.join('\n')}]);
    data=[{translations:[{text:answer.join('\n')}]}];
  } else {
    assert.equal(r.headers.Authorization,'Bearer '+(engine==='DeepSeek'?settings.deepseekKey:settings.openAIKey));
    assert.equal(r.body.model,engine==='DeepSeek'?'deepseek-flash':'gpt-4.1-mini');
    assert.equal(JSON.parse(r.body.messages[1].content).context,lines.join(' '));
    data={choices:[{finish_reason:'stop',message:{content:JSON.stringify({1:answer[1],0:answer[0]})}}]};
  }
  finish([],200,null,data);
  const last=s.returns.at(-1);
  assert.deepEqual(JSON.parse(last.slice(last.indexOf('(')+1,-1)).values,answer);
  assert(!/private-|eastasia/.test([s.html,s.title,...s.returns,...s.log].join('')));
  const bad=create(engine);
  bad.calls[0].finish([],200,null,{});assert.match(bad.returns.at(-1),/行數/);
  assert.equal(bad.calls.length,1);
  const denied=create(engine);
  denied.calls[0].finish([],429);assert.equal(denied.calls.length,1);
  assert.match(denied.returns.at(-1),/受限/);
}
const empty=create('DeepSeek',{deepseekKey:''});
assert.equal(empty.calls.length,0);
const cancelled=create(youdao);cancelled.action('google:1:close');
assert(cancelled.calls[0].task.cancelled);
console.log('PASS Youdao keyless multiline, Microsoft, DeepSeek, OpenAI, key isolation, no paid fallback, cancellation and incomplete responses');
