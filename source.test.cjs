// node source.test.cjs           check the checkout
// node source.test.cjs --remote  also check what jinsb downloads from main
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { Script } = require('node:vm');
const indexURL = new URL('https://raw.githubusercontent.com/siesta9650/jinsb-source/main/source.json');

async function read(file, limit) {
  const local = fs.readFileSync(path.join(__dirname, file));
  assert(local.length <= limit, file + ' exceeds the jinsb download limit');
  if (!process.argv.includes('--remote')) return local;
  const url = new URL(file, indexURL);
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  assert.equal(response.status, 200, url.href);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert(local.equals(bytes), url.href + ' differs from the checkout');
  return bytes;
}

async function checkIcon(file, expected) {
  assert.equal(file, expected);
  const png = await read(file, 4 * 1024 * 1024 - 1);
  assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a', file);
  assert.equal(png.toString('ascii', 12, 16), 'IHDR', file);
  assert(png.readUInt32BE(16) > 0 && png.readUInt32BE(16) === png.readUInt32BE(20), file);
  console.log('PASS', file, png.length, 'bytes');
}

async function check() {
  const index = JSON.parse(await read('source.json', 8 * 1024 * 1024));
  await checkIcon(index.icon, 'icon.png');
  assert(index.packages.length > 0);
  const ids = new Set();
  for (const { file, sha256, ...entry } of index.packages) {
    assert.match(entry.id, /^[\w-][\w.-]{0,99}$/);
    assert.match(entry.version, /^[\w.+-]+$/);
    assert(!ids.has(entry.id), 'Duplicate ID: ' + entry.id);
    ids.add(entry.id);
    await checkIcon(entry.icon, 'icons/' + entry.id + '.png');
    assert.equal(file, 'packages/' + entry.id + '-' + entry.version + '.json');
    assert(!('prefs' in entry || 'script' in entry), 'Inline package: ' + entry.id);
    const bytes = await read(file, 2 * 1024 * 1024);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), sha256, file);
    const { script, prefs, ...metadata } = JSON.parse(bytes);
    assert.deepEqual({ icon: entry.icon, ...metadata }, entry);
    assert(prefs === undefined || Array.isArray(prefs));
    assert(typeof script === 'string' && script.trim());
    new Script(script, { filename: file });
    console.log('PASS', file, bytes.length, 'bytes');
  }
}

check().catch(error => { console.error(error); process.exitCode = 1; });
