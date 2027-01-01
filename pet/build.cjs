const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const dir = __dirname;
const read = f => fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n');
// The host script embeds an HTML string. Its own syntax check cannot see a
// syntax error in the separate JavaScript that runs inside WKWebView.
function serializeLines(lines, file) {
  if (!Array.isArray(lines) || !lines.length ||
      !lines.every(row=>Array.isArray(row) && row.length===3 && row.every(x=>typeof x==='string')))
    throw Error('Invalid '+file);
  return JSON.stringify(lines).replace(/</g,'\\u003c')
    .replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
}
function renderPage(template, lines) {
  if (template.split('__PET_LINES__').length !== 2) throw Error('Missing or duplicate lines placeholder');
  const data = serializeLines(lines,'pet/lines.json');
  const html = template.replace('__PET_LINES__', () => data);
  const script = html.match(/<script nonce="petview">([\s\S]*?)<\/script>/);
  if (!script) throw Error('Missing player script');
  new vm.Script(script[1], {filename:'pet/view.html'});
  return html;
}
function compile() {
  const pkg = JSON.parse(read('package.json'));
  const anon=JSON.parse(read('lines.json')),soyo=JSON.parse(read('soyo.json'));
  const scenes=JSON.parse(read('scenes.json')).map(([id,lead,num,...motions])=>{
    if(!Number.isInteger(id) || !['anon','soyo'].includes(lead) || motions.length!==2)
      throw Error('Invalid pet/scenes.json');
    // Resolve existing call/response pairs by filename, independent of list order.
    const turns=motions.map((motion,i)=>{
      const isSoyo=(lead==='soyo') !== !!i;
      const pair=isSoyo?'Soyo_Talk_CP_Anon':'Anon_Talk_CP_Soyo';
      const suffix='_Result_'+pair+'_'+(i?'Res':'Call')+'_'+num+'.mp3';
      const lines=isSoyo?soyo:anon;
      const matches=lines.filter(row=>row[1].endsWith(suffix));
      if(matches.length!==1 || !/^[a-z]+\d{2}$/.test(motion)) throw Error('Invalid turn '+id+' '+suffix);
      return {soyo:isSoyo,index:lines.indexOf(matches[0]),motion};
    });
    return {id,turns};
  });
  if(!scenes.length || new Set(scenes.map(s=>s.id)).size!==scenes.length) throw Error('Invalid scenes');
  const japanese=JSON.parse(read('ja.json'));
  const custom=JSON.parse(read('custom.json')).map(({id,title,turns})=>{
    if(!Number.isInteger(id)||id<0||!title||!Array.isArray(turns)||turns.length<2)
      throw Error('Invalid custom story '+id);
    return {id:'custom-'+id,turns:turns.map(([soyo,motion,ja,text],i)=>{
      const clip=String(id).padStart(2,'0')+'-'+String(i).padStart(2,'0')+'.mp3';
      if(typeof soyo!=='boolean'||!/^[a-z]+\d{2}$/.test(motion)||!ja||!text||
          !fs.statSync(path.join(dir,'voices/v040',clip)).size)
        throw Error('Invalid custom line '+clip);
      japanese[clip]=ja;
      return {soyo,motion,text,clip};
    })};
  });
  if(!custom.length || new Set(custom.map(s=>s.id)).size!==custom.length) throw Error('Invalid custom scenes');
  const translations=JSON.parse(read('en.json'));
  const audio=[...anon,...soyo].map(row=>row[1].split('/').pop())
    .concat(custom.flatMap(s=>s.turns.map(t=>t.clip)));
  if(new Set(audio).size!==audio.length || audio.some(key=>typeof translations[key]!=='string'||!translations[key].trim()))
    throw Error('Missing English subtitle or duplicate audio name');
  if(audio.some(key=>typeof japanese[key]!=='string'||!japanese[key].trim()))
    throw Error('Missing Japanese subtitle');
  const models={};
  for(const file of ['anon.zip','soyo.zip']){
    const bytes=fs.readFileSync(path.join(dir,'../live2d',file));
    if(!bytes.length || bytes.length>16*1024*1024 || bytes.readUInt16LE(0)!==0x4b50)
      throw Error('Invalid model ZIP: '+file);
    models[file]={size:bytes.length,sha:require('node:crypto').createHash('sha256').update(bytes).digest('hex')};
  }
  const template = read('view.html')
    .replace('__MODEL_CACHE__',()=>read('model-cache.js'))
    .replace('__MODEL_FILES__',()=>JSON.stringify(models))
    .replace('__LANGUAGE__',()=>read('language.js'))
    .replace('__TRANSLATIONS__',()=>JSON.stringify(translations).replace(/</g,'\\u003c'))
    .replace('__JAPANESE__',()=>JSON.stringify(japanese).replace(/</g,'\\u003c'))
    .replace('__DIALOGUE__', () => read('dialogue.js'))
    .replace('__DUO__',()=>read('duo.js'))
    .replace('__CUSTOM_SCENES__',()=>JSON.stringify(custom).replace(/</g,'\\u003c'))
    .replace('__SCENES__',()=>JSON.stringify(scenes).replace(/</g,'\\u003c'));
  if (/__(?:CUSTOM_SCENES|SCENES|DUO|DIALOGUE|LANGUAGE|TRANSLATIONS|JAPANESE|MODEL_CACHE|MODEL_FILES)__/.test(template)) throw Error('Incomplete dialogue template');
  const soyoData=serializeLines(soyo,'pet/soyo.json');
  if(soyo.some(([text,audio,motion]) => !text ||
    !audio.startsWith('https://haneoka.org/runtime/intl/cri/sound/') ||
    !/^[a-z]+\d{2}$/.test(motion)))
    throw Error('Invalid pet/soyo.json');
  const html = renderPage(template.replace('__SOYO_LINES__',()=>soyoData), anon);
  const libs = JSON.parse(read('libraries.json'));
  pkg.script = read('tweak.js').replace('__VERSION__', () => JSON.stringify(pkg.version))
    .replace('__PAGE__', () => JSON.stringify(html))
    .replace('__LIBS__', () => JSON.stringify(libs));
  new vm.Script(pkg.script);
  return pkg;
}
if (require.main === module) {
  const pkg = compile(), source = JSON.parse(read('../source.json'));
  const n = source.packages.findIndex(p => p.id === pkg.id);
  const previousName = source.packages[n]?.name;
  if (n === -1) source.packages.push(pkg);
  else source.packages[n] = pkg;
  if (previousName && previousName !== pkg.name) {
    source.description = source.description.replace(previousName, () => pkg.name);
  }
  if (!source.description.includes(pkg.name)) source.description += '、' + pkg.name;
  fs.writeFileSync(path.join(dir, '../source.json'), JSON.stringify(source, null, 1) + '\n');
  console.log(source.packages.map(p => p.id + ' ' + p.version));
}
module.exports = compile;
module.exports.renderPage = renderPage;
