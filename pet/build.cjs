const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const dir = __dirname;
const read = f => fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n');
// The host script embeds an HTML string. Its own syntax check cannot see a
// syntax error in the separate JavaScript that runs inside WKWebView.
function renderPage(template, lines) {
  if (!Array.isArray(lines) || !lines.length ||
      !lines.every(row=>Array.isArray(row) && row.length===3 && row.every(x=>typeof x==='string')))
    throw Error('Invalid pet/lines.json');
  if (template.split('__PET_LINES__').length !== 2) throw Error('Missing or duplicate lines placeholder');
  const data = JSON.stringify(lines).replace(/</g,'\\u003c')
    .replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
  const html = template.replace('__PET_LINES__', () => data);
  const script = html.match(/<script nonce="petview">([\s\S]*?)<\/script>/);
  if (!script) throw Error('Missing player script');
  new vm.Script(script[1], {filename:'pet/view.html'});
  return html;
}
function compile() {
  const pkg = JSON.parse(read('package.json'));
  const template = read('view.html').replace('__DIALOGUE__', () => read('dialogue.js'));
  const soyo=JSON.parse(read('soyo.json'));
  if(!soyo.length || soyo.some(([text,audio,motion]) => !text || audio!=='' || !/^[a-z]+\d{2}$/.test(motion)))
    throw Error('Invalid pet/soyo.json');
  const soyoData=JSON.stringify(soyo).replace(/</g,'\\u003c');
  const html = renderPage(template.replace('__SOYO_LINES__',()=>soyoData), JSON.parse(read('lines.json')));
  const picker = read('picker.html');
  new vm.Script(picker.match(/<script nonce="picker">([\s\S]*?)<\/script>/)[1], {filename:'pet/picker.html'});
  const libs = JSON.parse(read('libraries.json'));
  pkg.script = read('tweak.js').replace('__VERSION__', () => JSON.stringify(pkg.version))
    .replace('__PAGE__', () => JSON.stringify(html))
    .replace('__PICKER__', () => JSON.stringify(picker))
    .replace('__LIBS__', () => JSON.stringify(libs));
  new vm.Script(pkg.script);
  return pkg;
}
if (require.main === module) {
  const pkg = compile(), source = JSON.parse(read('../source.json'));
  const n = source.packages.findIndex(p => p.id === pkg.id);
  if (n === -1) source.packages.push(pkg);
  else source.packages[n] = pkg;
  const note = '、Live2D 透明桌寵';
  if (!source.description.includes(note)) source.description += note;
  fs.writeFileSync(path.join(dir, '../source.json'), JSON.stringify(source, null, 2) + '\n');
  console.log(source.packages.map(p => p.id + ' ' + p.version));
}
module.exports = compile;
module.exports.renderPage = renderPage;
