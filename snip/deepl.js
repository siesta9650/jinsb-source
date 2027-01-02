// Native providers share an ephemeral session, scoped to the selected endpoint.
// All delegates use the main queue. The personal key stays out of WebKit.
const deepLUnavailable='目前環境無法使用此服務，請確認 jinsb 已開啟 Stay without jinsb。';
const deepLNetwork='無法連上翻譯服務，請稍後再試。';
const deepLMismatch='譯文與原文行數不符，請縮小選區再試。';
function deepLTarget(code) {
  return ({'zh-TW':'ZH-HANT','zh-CN':'ZH-HANS',en:'EN-US',pt:'PT-PT'})[code] || code.toUpperCase();
}
function cancelDeepL(g) {
  const d=g?.deepL;
  if (!d) return;
  g.deepL=null;
  optional(d.task,'cancel');
  optional(d.client,'invalidateAndCancel');
}
function deepLResult(s,error) {
  const g=s.google,d=g?.deepL;
  if (!d) return;
  const values=error?null:d.values;
  cancelDeepL(g);
  if (!stillEditing(s)) return;
  g.deadline=now()+6000;
  try { googleCall(s,'finishDeepL',{id:g.id,values,error}); }
  catch (_) { stopGoogle(s,'無法開啟翻譯，請再試一次'); }
}
function startDeepL(s,target) {
  const g=s.google;
  const engine=s.translator,key=providerKey(engine),region=azureRegion(engine);
  if ((providers[engine].key && !/^[A-Za-z0-9_-]+(:fx)?$/.test(key)) || !/^[a-z0-9-]{0,60}$/.test(region)) {
    stopGoogle(s,'金鑰或區域無效，請檢查設定。');return;
  }
  if (!EditorController || !cls('NSURLSession') || !cls('NSJSONSerialization')) {
    stopGoogle(s,deepLUnavailable);return;
  }
  const d=g.deepL={engine,key,region,target,index:0,values:g.plan.lines.map(()=>null)};
  try {
    const config=cls('NSURLSessionConfiguration').ephemeralSessionConfiguration();
    config.setHTTPShouldSetCookies_(false);
    config.setURLCache_(null);
    config.setTimeoutIntervalForRequest_(20);
    config.setTimeoutIntervalForResource_(40);
    d.client=cls('NSURLSession').sessionWithConfiguration_delegate_delegateQueue_(
      config,s.root,cls('NSOperationQueue').mainQueue());
    if (!d.client) throw Error();
    d.url=cls('NSURL').URLWithString_(providerURL(d));
    sendDeepLBatch(s);
  } catch (_) { deepLResult(s,deepLUnavailable); }
}
function sendDeepLBatch(s) {
  const g=s.google,d=g?.deepL;
  if (!stillEditing(s) || !d || g!==s.google) return;
  const plan=g.plan,batch=plan.batches[d.index];
  if (translator()!==d.engine || providerKey(d.engine)!==d.key || azureRegion(d.engine)!==d.region) {
    stopGoogle(s,'設定已變更，請重新截圖');return;
  }
  if (/:close$|:cancel$/.test(s.web.title())) { stopGoogle(s);return; }
  d.ids=batch.parts.flat();
  const {payload,headers}=providerRequest(d,plan,batch);
  const body=cls('NSJSONSerialization').dataWithJSONObject_options_error_(payload,0,null);
  if (!body || !body.length() || body.length()>128*1024) {
    deepLResult(s,'文字過多，請縮小選區');return;
  }
  const req=cls('NSMutableURLRequest').requestWithURL_(d.url);
  req.setHTTPMethod_('POST');
  req.setValue_forHTTPHeaderField_('application/json','Content-Type');
  for (const [name,value] of Object.entries(headers)) req.setValue_forHTTPHeaderField_(value,name);
  req.setHTTPBody_(body);
  d.data=cls('NSMutableData').data();
  d.task=d.client.dataTaskWithRequest_(req);
  if (!d.task || !d.data) throw Error();
  d.task.resume();
}
// Check both session and task identity. A late callback from a cancelled
// translation must not append bytes to a new batch or change its overlay.
function deepLOwner(owner,client,task) {
  const s=session,d=s?.google?.deepL;
  if (!d || !stillEditing(s) || !optional(owner,'isEqual:',s.root) ||
      !optional(client,'isEqual:',d.client) || !optional(task,'isEqual:',d.task)) return null;
  return s;
}
function deepLData(owner,orig,client,task,data) {
  const s=deepLOwner(owner,client,task);
  if (!s) return;
  try {
    const buffer=s.google.deepL.data;
    if (buffer.length()+data.length()>1024*1024) throw Error();
    buffer.appendData_(data);
  } catch (_) { deepLResult(s,deepLNetwork); }
}
function deepLComplete(owner,orig,client,task,error) {
  const s=deepLOwner(owner,client,task);
  if (!s) return;
  const g=s.google,d=g.deepL;
  d.task=null;
  try {
    if (error) { deepLResult(s,Number(optional(error,'code'))===-1001?'翻譯逾時，請再試一次':deepLNetwork);return; }
    const status=Number(task.response().statusCode());
    if (status!==200) {
      if(d.engine!=='deepl') {
        const denied=[401,403].includes(status),limited=[429,402].includes(status);
        deepLResult(s,limited?'請求受限或額度不足，請稍後再試。':
          denied&&d.key?'金鑰或區域無效，請檢查設定。':deepLNetwork);return;
      }
      const reason={400:'DeepL 無法處理這段文字或目標語言。',401:'DeepL 金鑰無效，請檢查設定。',
        403:'DeepL 金鑰無效，請檢查設定。',413:'文字過多，請縮小選區',
        429:'DeepL 暫時限制請求，請稍後再試。',456:'DeepL 翻譯額度已用完。'};
      deepLResult(s,reason[status]||deepLNetwork);return;
    }
    const result=cls('NSJSONSerialization').JSONObjectWithData_options_error_(d.data,0,null);
    const rows=providerLines(d,g.plan,g.plan.batches[d.index],result);
    if (!Array.isArray(rows) || rows.length!==d.ids.length ||
        rows.some(r=>typeof r!=='string'||!r.trim()||r.length>12000)) {
      deepLResult(s,deepLMismatch);return;
    }
    d.ids.forEach((id,i)=>{d.values[id]=rows[i].trim().replace(/\s+/g,' ');});
    if (++d.index<g.plan.batches.length) sendDeepLBatch(s);
    else deepLResult(s,null);
  } catch (_) { deepLResult(s,deepLNetwork); }
}
